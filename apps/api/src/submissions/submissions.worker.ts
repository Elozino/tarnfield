import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ActorType, SubmissionStatus } from '@tarnfield/shared';
import { and, eq, sql } from 'drizzle-orm';
import { ModelError } from '../ai/model-provider.js';
import type { Env } from '../config/env.js';
import { isBusy, stayBusy } from './job-queue.js';
import { type JobKind, JobStatus } from './job-queue.types.js';
import { type Database, InjectDb } from '../database/database.module.js';
import { jobs, submissions } from '../database/schema.js';
import { recordEvent } from '../audit/audit-log.js';
import { PipelineService } from './pipeline.service.js';

const MAX_ATTEMPTS = 4;
const LOCK_MINUTES = 10;
const AT_ONCE = 3;
/** With nothing to do it looks rarely, so a database that sleeps when idle can. */
const IDLE_MS = 15 * 60_000;
const RETRY_BASE_SECONDS = 5;
const RETRY_GROWTH = 4;

/**
 * A small job queue in Postgres. Jobs survive a restart, one submission is never worked on twice
 * at once, and passing problems (rate limits, outages) are retried with a growing wait.
 */
@Injectable()
export class SubmissionsWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SubmissionsWorker.name);
  private timer: NodeJS.Timeout | undefined;
  private readonly active = new Set<Promise<unknown>>();

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly pipeline: PipelineService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap() {
    if (this.config.get('WORKER', { infer: true }))
      this.timer = setInterval(() => this.pump(), 1000);
  }
  async onApplicationShutdown() {
    clearInterval(this.timer);
    await Promise.allSettled(this.active);
  }

  private lastLook = 0;
  private pump() {
    const now = Date.now();
    if (!isBusy() && now - this.lastLook < IDLE_MS && this.active.size === 0) return;
    this.lastLook = now;
    while (this.active.size < AT_ONCE) {
      const slot = this.runNext()
        .catch((e) => this.logger.error(e))
        .finally(() => this.active.delete(slot));
      this.active.add(slot);
    }
  }

  /** Runs one job if there is one. Returns whether it did. */
  async runNext(): Promise<boolean> {
    const [job] = await this.db.execute<{
      id: string;
      submission_id: string;
      kind: JobKind;
      attempts: number;
    }>(sql`
      update jobs set status = 'running', attempts = attempts + 1, locked_until = now() + ${`${LOCK_MINUTES} minutes`}::interval
      where id = (
        select j.id from jobs j join submissions s on s.id = j.submission_id
        where ((j.status = 'queued' and j.run_after <= now()) or (j.status = 'running' and j.locked_until < now()))
          and not exists (select 1 from jobs r where r.submission_id = j.submission_id and r.id <> j.id and r.status = 'running' and r.locked_until >= now())
        order by j.run_after, j.created_at limit 1 for update of j, s skip locked)
      returning id, submission_id, kind, attempts`);
    if (!job) return false;
    try {
      await this.pipeline.run(job.submission_id, job.kind);
      await this.db
        .update(jobs)
        .set({ status: JobStatus.done, lockedUntil: null })
        .where(eq(jobs.id, job.id));
    } catch (error) {
      await this.failed(job, error as Error);
    }
    return true;
  }

  private async failed(job: { id: string; submission_id: string; attempts: number }, error: Error) {
    const known = error instanceof ModelError;
    if (!known) this.logger.error(error);
    const lastError = known
      ? error.message
      : 'Something went wrong while preparing this submission.';
    if ((!known || error.retryable) && job.attempts < MAX_ATTEMPTS) {
      const wait = RETRY_BASE_SECONDS * RETRY_GROWTH ** (job.attempts - 1);
      stayBusy();
      await this.db
        .update(jobs)
        .set({
          status: JobStatus.queued,
          lockedUntil: null,
          lastError,
          runAfter: new Date(Date.now() + wait * 1000),
        })
        .where(eq(jobs.id, job.id));
      return;
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(jobs)
        .set({ status: JobStatus.failed, lockedUntil: null, lastError })
        .where(eq(jobs.id, job.id));
      await tx
        .select()
        .from(submissions)
        .where(eq(submissions.id, job.submission_id))
        .for('update');
      // A reply or fix that arrived meanwhile has its own job, which should still run.
      const [newer] = await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(and(eq(jobs.submissionId, job.submission_id), eq(jobs.status, JobStatus.queued)))
        .limit(1);
      if (newer) return;
      await tx
        .update(submissions)
        .set({
          status: SubmissionStatus.failed,
          failure: lastError,
          headline: 'The agents could not finish',
        })
        .where(eq(submissions.id, job.submission_id));
      await recordEvent(tx, {
        submissionId: job.submission_id,
        actorType: ActorType.system,
        actor: 'Tarnfield',
        action: 'Preparation failed',
        detail: { attempts: job.attempts, error: lastError },
      });
    });
  }
}

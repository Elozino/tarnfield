import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, count, desc, eq, gte, isNull } from 'drizzle-orm';
import { PROMPT_VERSION } from '../agents/agent-prompt.js';
import {
  MODEL_PROVIDER,
  type ModelAnswer,
  ModelError,
  type ModelProvider,
  type ModelRequest,
} from '../ai/model-provider.js';
import type { Env } from '../config/env.js';
import { type Database, InjectDb } from '../database/database.module.js';
import { agentRuns } from '../database/schema.js';

const DAY_MS = 86_400_000;
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

/** What an agent works on. */
interface Subject {
  submissionId: string;
  documentIds: string[];
}

/**
 * Stands between the agents and the model. It keeps every answer for the record, holds the daily
 * limit, and never pays for the same question about a submission twice: when a later agent fails,
 * trying again picks up from there.
 */
@Injectable()
export class AgentRunsService {
  constructor(
    @InjectDb() private readonly db: Database,
    @Inject(MODEL_PROVIDER) private readonly model: ModelProvider,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** The model, as the agents working on one submission see it. */
  modelFor(subject: Subject): ModelProvider {
    return {
      name: this.model.name,
      ask: (request) => this.ask(subject, request),
    };
  }

  private async ask<T>(subject: Subject, request: ModelRequest<T>): Promise<ModelAnswer<T>> {
    const requestHash = this.hashOf(request);
    const earlier = await this.earlierAnswer(subject.submissionId, requestHash, request);
    if (earlier) return earlier;

    await this.checkDailyLimit();
    const run = {
      ...subject,
      requestHash,
      agent: request.agent,
      promptVersion: PROMPT_VERSION,
      startedAt: new Date(),
    };
    try {
      const answer = await this.model.ask(request);
      await this.db.insert(agentRuns).values({
        ...run,
        model: answer.model,
        output: answer.data,
        steps: answer.steps,
        ...answer.usage,
        finishedAt: new Date(),
      });
      return answer;
    } catch (error) {
      await this.db.insert(agentRuns).values({
        ...run,
        model: this.model.name,
        error: error instanceof Error ? error.message : String(error),
        finishedAt: new Date(),
      });
      throw error;
    }
  }

  /** Everything that shapes an answer: the model, the instructions and the material. */
  private hashOf({ agent, system, user, pdf }: ModelRequest<unknown>) {
    const material = [this.model.name, agent, system, user, ...(pdf ? [sha256(pdf)] : [])];
    return sha256(JSON.stringify(material));
  }

  private async earlierAnswer<T>(
    submissionId: string,
    requestHash: string,
    { schema }: ModelRequest<T>,
  ): Promise<ModelAnswer<T> | null> {
    const [run] = await this.db
      .select()
      .from(agentRuns)
      .where(
        and(
          eq(agentRuns.submissionId, submissionId),
          eq(agentRuns.requestHash, requestHash),
          isNull(agentRuns.error),
        ),
      )
      .orderBy(desc(agentRuns.startedAt))
      .limit(1);
    const parsed = schema.safeParse(run?.output);
    if (!run || !parsed.success) return null;
    return {
      data: parsed.data,
      model: run.model,
      steps: run.steps,
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  }

  private async checkDailyLimit() {
    const [today] = await this.db
      .select({ runs: count() })
      .from(agentRuns)
      .where(gte(agentRuns.startedAt, new Date(Date.now() - DAY_MS)));
    if ((today?.runs ?? 0) >= this.config.get('AGENT_RUNS_PER_DAY', { infer: true })) {
      throw new ModelError(
        'The daily limit on agent work has been reached. Try again tomorrow.',
        false,
      );
    }
  }
}

import { Module, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { count } from 'drizzle-orm';
import type { Env } from '../config/env.js';
import { type Database, InjectDb } from '../database/database.module.js';
import { submissions } from '../database/schema.js';
import { SubmissionsModule } from '../submissions/submissions.module.js';
import { SubmissionsService } from '../submissions/submissions.service.js';
import { SamplesController } from './samples.controller.js';
import { QUEUE_SAMPLES } from './queue-samples.js';

@Module({ imports: [SubmissionsModule], controllers: [SamplesController] })
export class SamplesModule implements OnApplicationBootstrap {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly received: SubmissionsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Gives an empty database a queue to work on, when `SEED_SAMPLES` is on. */
  async onApplicationBootstrap() {
    if (!this.config.get('SEED_SAMPLES', { infer: true })) return;
    const [existing] = await this.db.select({ n: count() }).from(submissions);
    if (existing?.n) return;
    for (const sample of QUEUE_SAMPLES) await this.received.receiveSample(sample, 'Shared inbox');
  }
}

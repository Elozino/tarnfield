import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { RulesModule } from '../rules/rules.module.js';
import { AgentRunsService } from './agent-runs.service.js';
import { DecisionsService } from './decisions.service.js';
import { PipelineService } from './pipeline.service.js';
import { PreparationsService } from './preparations.service.js';
import { ScansService } from './scans.service.js';
import { SubmissionQueriesService } from './submission-queries.service.js';
import { SubmissionsController } from './submissions.controller.js';
import { SubmissionsService } from './submissions.service.js';
import { SubmissionsWorker } from './submissions.worker.js';

@Module({
  imports: [AiModule, RulesModule],
  controllers: [SubmissionsController],
  providers: [
    SubmissionsService,
    SubmissionQueriesService,
    DecisionsService,
    AgentRunsService,
    PreparationsService,
    ScansService,
    PipelineService,
    SubmissionsWorker,
  ],
  exports: [SubmissionsService, SubmissionQueriesService],
})
export class SubmissionsModule {}

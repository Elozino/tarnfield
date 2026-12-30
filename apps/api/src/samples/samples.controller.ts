import { Controller, Get, HttpCode, NotFoundException, Param, Post } from '@nestjs/common';
import { IdSchema, can, Permission, type Person, type SampleView } from '@tarnfield/shared';
import { CurrentPerson, Needs } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { SubmissionQueriesService } from '../submissions/submission-queries.service.js';
import { SubmissionsService } from '../submissions/submissions.service.js';
import { SAMPLES } from './samples.js';

/** Stands in for brokers, so the product can be tried without a real mailbox. */
@Controller('samples')
export class SamplesController {
  constructor(
    private readonly submissions: SubmissionsService,
    private readonly queries: SubmissionQueriesService,
  ) {}

  @Get()
  async list(@CurrentPerson() { role }: Person): Promise<SampleView[]> {
    const lastRuns = await this.queries.lastSampleRuns();
    return SAMPLES.map(({ id, shows, brokerName, subject, expected }) => ({
      id,
      shows,
      brokerName,
      subject,
      test: can(role, Permission.seeAdvice) ? { expected, last: lastRuns.get(id) ?? null } : null,
    }));
  }

  @Post(':sampleId')
  @Needs(Permission.workFiles)
  async send(@CurrentPerson() person: Person, @Param('sampleId') sampleId: string) {
    const sample = SAMPLES.find((s) => s.id === sampleId);
    if (!sample) throw new NotFoundException('There is no such sample.');
    return { id: await this.submissions.receiveSample(sample, `Added by ${person.name}`) };
  }

  @Post('replies/:id')
  @HttpCode(204)
  @Needs(Permission.workFiles)
  reply(@CurrentPerson() person: Person, @Param('id', new ZodValidationPipe(IdSchema)) id: string) {
    return this.submissions.reply(id, null, `Added by ${person.name}`);
  }
}

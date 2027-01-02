import { Controller, Get, HttpCode, NotFoundException, Param, Post, Res } from '@nestjs/common';
import { IdSchema, can, Permission, type Person, type SampleView } from '@tarnfield/shared';
import { CurrentPerson, Needs } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { SubmissionQueriesService } from '../submissions/submission-queries.service.js';
import { SubmissionsService } from '../submissions/submissions.service.js';
import { sendFile } from '../common/send-file.js';
import { QUEUE_SAMPLES } from './queue-samples.js';
import { readSampleFile, sampleFileNames, SAMPLES } from './samples.js';
import type { Response } from 'express';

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
    return SAMPLES.map(({ id, company, shows, expected }) => ({
      id,
      company,
      shows,
      inQueue: QUEUE_SAMPLES.some((sample) => sample.id === id),
      files: sampleFileNames(id),
      test: can(role, Permission.seeAdvice) ? { expected, last: lastRuns.get(id) ?? null } : null,
    }));
  }

  /** So that anyone can open what the agents were given, or use it to make up their own. */
  @Get(':sampleId/files/:name')
  async file(
    @Param('sampleId') sampleId: string,
    @Param('name') name: string,
    @Res() response: Response,
  ) {
    const isKnown = SAMPLES.some(({ id }) => id === sampleId);
    if (!isKnown || !sampleFileNames(sampleId).includes(name))
      throw new NotFoundException('There is no such file.');
    sendFile(response, { name, original: await readSampleFile(sampleId, name) });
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
    return this.submissions.replyWithSample(id, `Added by ${person.name}`);
  }
}

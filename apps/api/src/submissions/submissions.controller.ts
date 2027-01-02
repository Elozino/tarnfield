import { Body, Controller, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import {
  type AddReplyInput,
  AddReplySchema,
  type CheckScanInput,
  CheckScanSchema,
  type CorrectFactsInput,
  CorrectFactsSchema,
  type CreateSubmissionInput,
  CreateSubmissionSchema,
  type DecideInput,
  DecideSchema,
  type EmailBrokerInput,
  EmailBrokerSchema,
  IdSchema,
  Permission,
  type Person,
} from '@tarnfield/shared';
import type { Response } from 'express';
import { CurrentPerson, Needs } from '../auth/decorators.js';
import { sendFile } from '../common/send-file.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { DecisionsService } from './decisions.service.js';
import { openUploads } from './read-upload.js';
import { SubmissionQueriesService } from './submission-queries.service.js';
import { SubmissionsService } from './submissions.service.js';

const SubmissionId = () => Param('id', new ZodValidationPipe(IdSchema));
const addedBy = (person: Person) => `Added by ${person.name}`;

@Controller('submissions')
export class SubmissionsController {
  constructor(
    private readonly submissions: SubmissionsService,
    private readonly queries: SubmissionQueriesService,
    private readonly decisions: DecisionsService,
  ) {}

  @Get()
  queue(@CurrentPerson() person: Person) {
    return this.queries.queue(person.role);
  }

  @Get('all')
  all(@CurrentPerson() person: Person) {
    return this.queries.all(person.role);
  }

  @Get(':id')
  detail(@CurrentPerson() person: Person, @SubmissionId() id: string) {
    return this.queries.detail(id, person.role);
  }

  /** The file itself, as the broker sent it. */
  @Get(':id/documents/:documentId')
  async original(
    @SubmissionId() id: string,
    @Param('documentId', new ZodValidationPipe(IdSchema)) documentId: string,
    @Res() response: Response,
  ) {
    sendFile(response, await this.queries.originalFile(id, documentId));
  }

  @Post()
  @Needs(Permission.workFiles)
  async create(
    @CurrentPerson() person: Person,
    @Body(new ZodValidationPipe(CreateSubmissionSchema)) body: CreateSubmissionInput,
  ) {
    const opened = await openUploads(body.files);
    return { id: await this.submissions.receive({ ...body, ...opened }, addedBy(person)) };
  }

  @Post(':id/replies')
  @HttpCode(204)
  @Needs(Permission.workFiles)
  async reply(
    @CurrentPerson() person: Person,
    @SubmissionId() id: string,
    @Body(new ZodValidationPipe(AddReplySchema)) body: AddReplyInput,
  ) {
    const opened = await openUploads(body.files);
    await this.submissions.reply(id, { body: body.body, ...opened }, addedBy(person));
  }

  @Post(':id/corrections')
  @HttpCode(204)
  @Needs(Permission.workFiles)
  correct(
    @CurrentPerson() person: Person,
    @SubmissionId() id: string,
    @Body(new ZodValidationPipe(CorrectFactsSchema)) body: CorrectFactsInput,
  ) {
    return this.submissions.correct(person, id, body);
  }

  @Post(':id/scans/:documentId')
  @HttpCode(204)
  @Needs(Permission.workFiles)
  checkScan(
    @CurrentPerson() person: Person,
    @SubmissionId() id: string,
    @Param('documentId', new ZodValidationPipe(IdSchema)) documentId: string,
    @Body(new ZodValidationPipe(CheckScanSchema)) body: CheckScanInput,
  ) {
    return this.submissions.checkScan(person, id, documentId, body);
  }

  @Post(':id/emails')
  @HttpCode(204)
  @Needs(Permission.workFiles)
  email(
    @CurrentPerson() person: Person,
    @SubmissionId() id: string,
    @Body(new ZodValidationPipe(EmailBrokerSchema)) body: EmailBrokerInput,
  ) {
    return this.submissions.writeToBroker(person, id, body);
  }

  @Post(':id/retry')
  @HttpCode(204)
  @Needs(Permission.workFiles)
  retry(@CurrentPerson() person: Person, @SubmissionId() id: string) {
    return this.submissions.retry(person, id);
  }

  /** Open to every role on purpose: an attempt without the authority is refused and recorded. */
  @Post(':id/decisions')
  @HttpCode(204)
  decide(
    @CurrentPerson() person: Person,
    @SubmissionId() id: string,
    @Body(new ZodValidationPipe(DecideSchema)) body: DecideInput,
  ) {
    return this.decisions.decide(person, id, body);
  }
}

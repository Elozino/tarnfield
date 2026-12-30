import { Controller, Get, HttpCode, NotFoundException, Param, Post } from '@nestjs/common';
import { IdSchema, type Person, Role, type SampleView } from '@tarnfield/shared';
import { CurrentPerson, Roles } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { SubmissionsService } from '../submissions/submissions.service.js';
import { SAMPLES } from './samples.js';

/** Stands in for brokers, so the product can be tried without a real mailbox. */
@Controller('samples')
export class SamplesController {
  constructor(private readonly submissions: SubmissionsService) {}

  @Get()
  list(): SampleView[] {
    return SAMPLES.map(({ id, shows, brokerName, subject }) => ({
      id,
      shows,
      brokerName,
      subject,
    }));
  }

  @Post(':sampleId')
  @Roles(Role.assistant, Role.underwriter, Role.manager, Role.cuo)
  async send(@CurrentPerson() person: Person, @Param('sampleId') sampleId: string) {
    const sample = SAMPLES.find((s) => s.id === sampleId);
    if (!sample) throw new NotFoundException('There is no such sample.');
    return { id: await this.submissions.receiveSample(sample, `Added by ${person.name}`) };
  }

  @Post('replies/:id')
  @HttpCode(204)
  @Roles(Role.assistant, Role.underwriter, Role.manager, Role.cuo)
  reply(@CurrentPerson() person: Person, @Param('id', new ZodValidationPipe(IdSchema)) id: string) {
    return this.submissions.reply(id, null, `Added by ${person.name}`);
  }
}

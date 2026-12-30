import { Body, Controller, Get, HttpCode, Put } from '@nestjs/common';
import {
  type ChangeRulesInput,
  ChangeRulesSchema,
  Permission,
  type Person,
} from '@tarnfield/shared';
import { CurrentPerson, Needs } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { RulesService } from './rules.service.js';

@Controller('rules')
export class RulesController {
  constructor(private readonly rules: RulesService) {}

  @Get()
  async view() {
    const { rules, version } = await this.rules.current();
    return { rules, version, history: await this.rules.history() };
  }

  @Put()
  @HttpCode(204)
  @Needs(Permission.changeRules)
  change(
    @CurrentPerson() person: Person,
    @Body(new ZodValidationPipe(ChangeRulesSchema)) body: ChangeRulesInput,
  ) {
    return this.rules.change(person, body);
  }
}

import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { ActorType, IdSchema, Permission, type Person } from '@tarnfield/shared';
import type { Response } from 'express';
import { recordEvent, verifyChain } from '../audit/audit-log.js';
import { CurrentPerson, Needs } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { type Database, InjectDb } from '../database/database.module.js';
import { SubmissionQueriesService } from '../submissions/submission-queries.service.js';

const MAX_SEARCH = 100;

/** For regulators, internal audit and anyone asking why something was decided. */
@Controller('records')
@Needs(Permission.seeRecords)
export class RecordsController {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly queries: SubmissionQueriesService,
  ) {}

  @Get()
  search(@CurrentPerson() person: Person, @Query('q') q = '') {
    return this.queries.search(person.role, q.trim().slice(0, MAX_SEARCH));
  }

  @Get('check')
  check() {
    return verifyChain(this.db);
  }

  /** Downloading a record is itself recorded. */
  @Get(':id/export')
  @Needs(Permission.downloadRecords)
  async export(
    @CurrentPerson() person: Person,
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @Res() response: Response,
  ) {
    const full = await this.queries.fullRecord(id, person.role);
    await this.db.transaction((tx) =>
      recordEvent(tx, {
        submissionId: id,
        actorType: ActorType.person,
        actor: person.name,
        action: 'Downloaded the record',
      }),
    );
    response.setHeader('Content-Disposition', `attachment; filename="${full.ref}-record.json"`);
    response.type('application/json').send(JSON.stringify(full, null, 2));
  }
}

import { Controller, Get } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Public } from '../auth/decorators.js';
import { type Database, InjectDb } from '../database/database.module.js';

@Controller('health')
export class HealthController {
  constructor(@InjectDb() private readonly db: Database) {}

  @Get()
  @Public()
  async check() {
    await this.db.execute(sql`select 1`);
    return { ok: true };
  }
}

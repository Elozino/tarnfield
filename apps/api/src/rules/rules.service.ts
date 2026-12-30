import { ConflictException, Injectable, type OnModuleInit } from '@nestjs/common';
import { ActorType, type ChangeRulesInput, DEFAULT_RULES, type Person } from '@tarnfield/shared';
import { desc } from 'drizzle-orm';
import { type Database, InjectDb } from '../database/database.module.js';
import { ruleVersions } from '../database/schema.js';
import { recordEvent } from '../audit/audit-log.js';

@Injectable()
export class RulesService implements OnModuleInit {
  constructor(@InjectDb() private readonly db: Database) {}

  async onModuleInit() {
    await this.db
      .insert(ruleVersions)
      .values({
        version: 1,
        rules: DEFAULT_RULES,
        reason: 'Approval limits from the client, and our stand-in for its appetite guide',
        author: 'Tarnfield',
      })
      .onConflictDoNothing();
  }
  /** Every change is a new version, so a file can say which rules it was checked with. */
  async current() {
    const [row] = await this.db
      .select()
      .from(ruleVersions)
      .orderBy(desc(ruleVersions.version))
      .limit(1);
    return row!;
  }
  history() {
    return this.db
      .select({
        version: ruleVersions.version,
        reason: ruleVersions.reason,
        author: ruleVersions.author,
        createdAt: ruleVersions.createdAt,
      })
      .from(ruleVersions)
      .orderBy(desc(ruleVersions.version))
      .limit(20);
  }
  async change(person: Person, input: ChangeRulesInput) {
    await this.db.transaction(async (tx) => {
      const [last] = await tx
        .select({ version: ruleVersions.version })
        .from(ruleVersions)
        .orderBy(desc(ruleVersions.version))
        .limit(1);
      if (last!.version !== input.basedOn)
        throw new ConflictException(
          'Someone else changed the rules while you were editing. Reload to see them.',
        );
      const version = last!.version + 1;
      const [saved] = await tx
        .insert(ruleVersions)
        .values({ version, rules: input.rules, reason: input.reason, author: person.name })
        .onConflictDoNothing()
        .returning();
      if (!saved)
        throw new ConflictException(
          'Someone else changed the rules while you were editing. Reload to see them.',
        );
      await recordEvent(tx, {
        submissionId: null,
        actorType: ActorType.person,
        actor: person.name,
        action: `Changed the rules (version ${version})`,
        detail: { reason: input.reason, rules: input.rules },
      });
    });
  }
}

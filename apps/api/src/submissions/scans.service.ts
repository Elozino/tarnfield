import { Injectable } from '@nestjs/common';
import { ActorType } from '@tarnfield/shared';
import { eq } from 'drizzle-orm';
import { AGENT_NAMES } from '../agents/agent-prompt.js';
import { copyOutScan } from '../agents/scan.agent.js';
import { recordEvent } from '../audit/audit-log.js';
import { type Database, InjectDb } from '../database/database.module.js';
import { documents, scanTexts } from '../database/schema.js';
import { AgentRunsService } from './agent-runs.service.js';
import { type DocumentText, documentsOf } from './document-text.js';

const NOTHING_READ = '[unreadable]';

/**
 * Scans have no words that code can find, so an agent copies them out. Code cannot vouch for that
 * copy, as it does for a quote, so a file with a scan always stops for a person to check it.
 */
@Injectable()
export class ScansService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly agentRuns: AgentRunsService,
  ) {}

  /** A submission's documents, with the words of every scan. */
  async readAll(submissionId: string): Promise<DocumentText[]> {
    const files = await documentsOf(this.db, submissionId);
    const unread = files.filter(({ content }) => !content);
    if (!unread.length) return files;
    for (const scan of unread) await this.copyOut(scan);
    return documentsOf(this.db, submissionId);
  }

  private async copyOut({ id, submissionId, name }: DocumentText) {
    const [file] = await this.db
      .select({ original: documents.original })
      .from(documents)
      .where(eq(documents.id, id));
    const model = this.agentRuns.modelFor({ submissionId, documentIds: [id] });
    const { data } = await copyOutScan(model, file!.original!);
    // Postgres text cannot hold a null character.
    const text = data.text.replaceAll('\u0000', '').trim() || NOTHING_READ;
    await this.db.transaction(async (tx) => {
      await tx.insert(scanTexts).values({ submissionId, documentId: id, text });
      await recordEvent(tx, {
        submissionId,
        actorType: ActorType.agent,
        actor: AGENT_NAMES.scanner,
        action: `Copied out a scan: ${name}`,
      });
    });
  }
}

import { asc, desc, eq, getTableColumns } from 'drizzle-orm';
import type { Database } from '../database/database.module.js';
import { documents, people, scanTexts } from '../database/schema.js';

const { original: _original, ...columns } = getTableColumns(documents);

/** A document with its words, but without the file itself, which is large and seldom needed. */
export type DocumentText = Omit<typeof documents.$inferSelect, 'original'> & {
  /** Only for a scan: who compared its words with the scan, or null while nobody has. */
  scan: { checkedBy: string | null } | null;
};

/** Everything a broker sent for a submission, oldest first. A scan nobody has read yet has no words. */
export async function documentsOf(
  db: Pick<Database, 'select' | 'selectDistinctOn'>,
  submissionId: string,
): Promise<DocumentText[]> {
  const files = await db
    .select(columns)
    .from(documents)
    .where(eq(documents.submissionId, submissionId))
    .orderBy(asc(documents.createdAt), asc(documents.id));
  const newest = await db
    .selectDistinctOn([scanTexts.documentId], {
      documentId: scanTexts.documentId,
      text: scanTexts.text,
      checkedBy: people.name,
    })
    .from(scanTexts)
    .leftJoin(people, eq(people.id, scanTexts.checkedBy))
    .where(eq(scanTexts.submissionId, submissionId))
    .orderBy(scanTexts.documentId, desc(scanTexts.createdAt));
  const copies = new Map(newest.map((copy) => [copy.documentId, copy]));
  return files.map((file) => {
    if (file.content) return { ...file, scan: null };
    const copy = copies.get(file.id);
    return { ...file, content: copy?.text ?? '', scan: { checkedBy: copy?.checkedBy ?? null } };
  });
}

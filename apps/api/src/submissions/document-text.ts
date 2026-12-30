import { getTableColumns } from 'drizzle-orm';
import { documents } from '../database/schema.js';

const { original: _original, ...columns } = getTableColumns(documents);
/** Everything about a document but the file itself, which is large and seldom needed. */
export const DOCUMENT_TEXT = columns;

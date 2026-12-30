import { ExtractionSchema } from '@tarnfield/shared';
import type { ModelProvider } from '../ai/model-provider.js';
import { AGENT_NAMES, type AgentDocument, asXml, SHARED } from './agent-prompt.js';

/** Finds the facts in the documents, each with the words that prove it. */
export function readDocuments(model: ModelProvider, docs: AgentDocument[]) {
  return model.ask({
    agent: AGENT_NAMES.reader,
    schema: ExtractionSchema,
    system: `${SHARED}

Your job: read every document and list the facts in them.

- Only list a fact that a document states. If something is missing, leave it out. Never estimate, and never fill a gap from general knowledge.
- For each fact give the document id and a quote copied exactly from that document, long enough to show what the value belongs to. For numbers, the quote must contain the number. Code compares every quote with the document.
- When a later document answers or corrects an earlier one, use the later one.
- value: money, years and counts as plain digits ("$7.2m" is "7200000"). effectiveDate as YYYY-MM-DD; if no year is written, use the next time that date comes after the email's date. financialTrend is growing, steady or declining, and only when figures or a clear statement support it.
- locations: one entry per insured location, named the way the schedule names it (usually the town). Keep the same name across documents.
- lossHistory: claims_listed, stated_none when a document says there were none, otherwise not_provided. Quote the line that shows it, or use empty strings when not_provided. A claim's date is YYYY-MM-DD, or as written if incomplete.
- businessClass: the closest type of business by what the business actually does. Use unknown if none fits.`,
    user: asXml(docs),
  });
}

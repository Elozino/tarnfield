import { locationPath, scalarPath } from './facts.js';
import {
  type Extraction,
  type Fact,
  type Field,
  FIELD_LABEL,
  FactStatus,
  FinancialTrendSchema,
  LocationFieldSchema,
  LossHistory,
  MONEY_FIELDS,
  NUMBER_FIELDS,
  type PreparedFacts,
  type PreparedLocation,
  ScalarField,
  LocationField,
  ScalarFieldSchema,
} from './schemas/facts.js';

/**
 * Checks what the reading agent claims against the documents themselves. This is ordinary code,
 * so an invented value cannot vouch for itself.
 */
export interface SourceDocument {
  id: string;
  content: string;
  createdAt: string;
}
export interface Correction {
  path: string;
  value: string;
  userName: string;
  createdAt: string;
}

export const normalise = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\s|]+/g, ' ')
    .trim();

export function quoteIsIn(quote: string, content: string): boolean {
  const q = normalise(quote);
  return q.length > 0 && normalise(content).includes(q);
}

const SCALE: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mm: 1e6,
  million: 1e6,
  b: 1e9,
  billion: 1e9,
};

/** Every number written in a piece of text, with "$7.2m" read as 7200000. */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(
    /(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(thousand|million|billion|mm|[kmb])?\b/gi,
  )) {
    out.push(
      Math.round(
        Number(m[1]!.replaceAll(',', '')) * (SCALE[m[2]?.toLowerCase() ?? ''] ?? 1) * 100,
      ) / 100,
    );
  }
  return out;
}

/** Turns a value into the form we store, or null when it is not a usable value for the field. */
export function cleanValue(field: Field, value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (NUMBER_FIELDS.includes(field)) {
    const n = numbersIn(v)[0];
    if (n === undefined || n < 0) return null;
    if (MONEY_FIELDS.includes(field) && n === 0) return null;
    if (field === LocationField.yearBuilt && (n < 1600 || n > 2200 || !Number.isInteger(n)))
      return null;
    return String(n);
  }
  if (field === ScalarField.effectiveDate) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) return null;
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) ? v : null;
  }
  if (field === ScalarField.financialTrend) {
    return FinancialTrendSchema.safeParse(v.toLowerCase()).data ?? null;
  }
  return v;
}

export function assembleFacts(
  extraction: Extraction,
  documents: SourceDocument[],
  corrections: Correction[] = [],
): PreparedFacts {
  const byId = new Map(documents.map((d) => [d.id, d]));
  const latest = new Map<string, Correction>();
  for (const c of corrections) {
    const seen = latest.get(c.path);
    if (!seen || seen.createdAt <= c.createdAt) latest.set(c.path, c);
  }

  const build = (
    path: string,
    field: Field,
    label: string,
    raw: { value: string; documentId: string; quote: string } | undefined,
  ): Fact | undefined => {
    const doc = raw && byId.get(raw.documentId);
    const value = raw ? cleanValue(field, raw.value) : null;
    const fix = latest.get(path);
    // A person's value stands unless the broker has since sent a document with a new one.
    if (fix && !(value !== null && doc && doc.createdAt > fix.createdAt)) {
      return {
        path,
        field,
        label,
        value: fix.value,
        status: FactStatus.confirmed,
        confirmedBy: fix.userName,
        documentId: doc?.id ?? null,
        quote: raw?.quote ?? null,
      };
    }
    if (!raw || value === null) return undefined;
    const quoted = !!doc && quoteIsIn(raw.quote, doc.content);
    const numberMatches =
      !NUMBER_FIELDS.includes(field) || numbersIn(raw.quote).includes(Number(value));
    return {
      path,
      field,
      label,
      value,
      documentId: doc?.id ?? null,
      quote: raw.quote,
      status: quoted && numberMatches ? FactStatus.proven : FactStatus.unproven,
    };
  };

  const scalars: PreparedFacts['scalars'] = {};
  for (const field of ScalarFieldSchema.options) {
    const raw = extraction.facts.findLast((f) => f.field === field);
    const fact = build(scalarPath(field), field, FIELD_LABEL[field], raw);
    if (fact) scalars[field] = fact;
  }

  const names = new Set<string>();
  const locations: PreparedLocation[] = extraction.locations.map((l, i) => {
    let name = l.name.trim().replaceAll(':', ' ') || `Location ${i + 1}`;
    if (names.has(name)) name = `${name} (${i + 1})`;
    names.add(name);
    const facts: PreparedLocation['facts'] = {};
    for (const field of LocationFieldSchema.options) {
      const fact = build(
        locationPath(name, field),
        field,
        `${FIELD_LABEL[field]}, ${name}`,
        l.facts.findLast((f) => f.field === field),
      );
      if (fact) facts[field] = fact;
    }
    return { name, facts };
  });

  const losses = extraction.losses.map((l) => {
    const doc = byId.get(l.documentId);
    return { ...l, proven: !!doc && quoteIsIn(l.quote, doc.content) };
  });
  // "No claims" is a claim too: without a real quote behind it, it counts as not provided.
  const historyDoc = byId.get(extraction.lossHistoryDocumentId);
  const noneProven = !!historyDoc && quoteIsIn(extraction.lossHistoryQuote, historyDoc.content);
  const unsupported =
    (extraction.lossHistory === LossHistory.stated_none && !noneProven) ||
    (extraction.lossHistory === LossHistory.claims_listed && losses.length === 0);
  const lossHistory = unsupported ? LossHistory.not_provided : extraction.lossHistory;

  return {
    scalars,
    locations,
    losses,
    lossHistory,
    classId: extraction.businessClass,
    classReason: extraction.businessClassReason,
  };
}

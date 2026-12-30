import type { Fact } from '@tarnfield/shared';

/** A passage in one of the broker's documents. */
export interface Source {
  documentId: string;
  quote: string;
}
/** A source someone asked to see. `shownAt` is new each time, so asking twice marks it twice. */
export interface Passage extends Source {
  shownAt: number;
}
export type ShowSource = (source: Source) => void;

export function sourceOf(fact: Fact | undefined): Source | null {
  return fact?.documentId && fact.quote ? { documentId: fact.documentId, quote: fact.quote } : null;
}

const BASE =
  'inline-flex min-h-10 cursor-pointer items-center justify-center rounded-btn px-4.5 py-1.5 text-base transition-colors ease-press disabled:cursor-default disabled:opacity-50';

/** The main thing to do here: one to a view. */
export const PRIMARY_BUTTON = `${BASE} bg-ink text-ground hover:enabled:bg-ink-soft`;
export const SECONDARY_BUTTON = `${BASE} bg-sheet whitespace-nowrap inset-ring inset-ring-control hover:inset-ring-ink`;

export const TEXT_BUTTON =
  'cursor-pointer px-1 underline decoration-control underline-offset-4 hover:decoration-ink';
export const TEXT_LINK = 'underline decoration-control underline-offset-4 hover:decoration-ink';
/** Leads to a passage in a document, so it looks like the mark it will leave there. */
export const SOURCE_BUTTON =
  'cursor-pointer rounded-xs bg-tint px-1.5 text-left text-sm text-refer hover:bg-tint-strong';

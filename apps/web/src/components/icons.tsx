/** Give it a label where nothing beside it says what it means. */
export const Tick = ({ label }: { label?: string }) => (
  <svg
    viewBox="0 0 16 16"
    className="size-4 shrink-0 text-quote"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
  >
    <path d="m3 8.5 3.2 3.2L13 5" />
  </svg>
);

/** Sits inside the left edge of a search box, which needs room for it. */
export const SearchIcon = () => (
  <svg
    viewBox="0 0 16 16"
    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-soft"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3 3" />
  </svg>
);

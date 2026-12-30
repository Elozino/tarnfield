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

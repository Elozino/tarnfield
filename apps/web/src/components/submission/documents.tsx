import type { DocumentView, SubmissionDetail } from '@tarnfield/shared';
import { locateQuote } from '@/lib/locate-quote';
import { TEXT_LINK } from '../buttons';
import { fileAddress, type Passage } from './source';

const TAB =
  'min-h-10 cursor-pointer border-b-2 text-base aria-pressed:border-accent not-aria-pressed:border-transparent not-aria-pressed:text-soft hover:text-ink';
const MARK =
  'rounded-xs bg-linear-to-r from-tint-strong to-tint-strong bg-no-repeat py-0.5 text-ink motion-safe:animate-sweep';

/** Runs once, as the mark appears. */
const bringIntoView = (mark: HTMLElement | null) => mark?.scrollIntoView({ block: 'center' });

function Marked({ content, passage }: { content: string; passage: Passage | null }) {
  const range = passage && locateQuote(content, passage.quote);
  if (!range) return content;
  const [start, end] = range;
  return (
    <>
      {content.slice(0, start)}
      <mark key={passage.shownAt} ref={bringIntoView} className={MARK}>
        {content.slice(start, end)}
      </mark>
      {content.slice(end)}
    </>
  );
}

/** The words on show are a copy, so the reader has to know who stands behind them. */
const ScanNote = ({ checkedBy }: NonNullable<DocumentView['scan']>) => (
  <p className="mb-3 text-sm text-soft">
    Copied out of a scan by the Scan agent.{' '}
    {checkedBy ? `Checked against it by ${checkedBy}.` : 'Nobody has checked it yet.'}
  </p>
);

/** What the broker sent, exactly as it arrived, with the passage someone asked to see marked. */
export function Documents({
  submissionId,
  documents,
  openId,
  passage,
  onOpen,
}: {
  submissionId: string;
  documents: SubmissionDetail['documents'];
  openId: string | undefined;
  passage: Passage | null;
  onOpen: (id: string) => void;
}) {
  const open = documents.find((d) => d.id === openId) ?? documents[0];
  if (!open) return null;

  return (
    <section
      aria-label="What the broker sent"
      className="flex h-[70vh] flex-col bg-desk p-4 lg:sticky lg:top-0 lg:h-screen lg:p-8"
    >
      <div className="mb-3 flex flex-wrap gap-x-5">
        {documents.map(({ id, name }) => (
          <button key={id} className={TAB} aria-pressed={id === open.id} onClick={() => onOpen(id)}>
            {name.replace(/\.\w+$/, '')}
          </button>
        ))}
        {open.mimeType && (
          <a
            href={fileAddress(submissionId, open.id)}
            className={`${TEXT_LINK} my-auto ml-auto text-sm`}
          >
            Download the {open.name.endsWith('.pdf') ? 'PDF' : 'file'}
          </a>
        )}
      </div>
      {open.scan && <ScanNote {...open.scan} />}
      <pre
        // Scrolls on its own, so it has to be reachable by keyboard.
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        aria-label={open.name}
        className="grow overflow-auto rounded-card border border-rule bg-sheet p-6 font-mono text-sm leading-7 wrap-anywhere whitespace-pre-wrap"
      >
        <Marked content={open.content} passage={passage?.documentId === open.id ? passage : null} />
      </pre>
    </section>
  );
}

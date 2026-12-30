/** Lyzr's headline: each word comes out of a blur, just after the one before it. */
export const ArrivingWords = ({ text }: { text: string }) =>
  text.split(' ').map((word, i) => (
    <span key={word}>
      <span
        className="inline-block motion-safe:animate-word"
        style={{ animationDelay: `calc(var(--stagger) * ${i})` }}
      >
        {word}
      </span>{' '}
    </span>
  ));

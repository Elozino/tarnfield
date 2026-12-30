import { normalise } from '@tarnfield/shared';

const escape = (word: string) =>
  word
    .replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
    .replaceAll("'", "['‘’]")
    .replaceAll('"', '["“”]')
    .replaceAll('-', '[-‐-―]');

/**
 * Where a quote sits in the original text, as [start, end]. The server compares quotes without
 * regard to spacing and curly marks, so this has to find them the same way.
 */
export function locateQuote(content: string, quote: string): [number, number] | null {
  const words = normalise(quote);
  if (!words) return null;
  const pattern = words
    .split(' ')
    .map(escape)
    .join(String.raw`[\s|]+`);
  const match = new RegExp(pattern, 'i').exec(content);
  return match && [match.index, match.index + match[0].length];
}

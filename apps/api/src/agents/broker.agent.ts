import type { Gap } from '@tarnfield/shared';
import { z } from 'zod';
import type { ModelProvider } from '../ai/model-provider.js';
import { AGENT_NAMES, SHARED } from './agent-prompt.js';

const BrokerEmailSchema = z.object({ subject: z.string(), body: z.string() });

export function writeBrokerEmail(
  model: ModelProvider,
  input: { brokerName: string; insuredName: string; gaps: Gap[] },
) {
  return model.ask({
    agent: AGENT_NAMES.broker,
    schema: BrokerEmailSchema,
    system: `${SHARED}

Your job: write a short email asking the broker for what is missing.

- List every missing item, one per line starting with "- ", using the wording you are given.
- A clean copy of a file is asked for when our check blocked it. Say plainly that we did not open or keep that file. Do not accuse the broker of anything.
- Say the submission has been received and that an underwriter will look at it once these arrive.
- Do not say or hint whether Tarnfield will quote or decline, or at what price. Do not ask for anything not on the list.
- Plain, warm and brief: under 130 words. Sign off as "Tarnfield submissions team".`,
    user: JSON.stringify({
      brokerFirm: input.brokerName,
      business: input.insuredName,
      missing: input.gaps.map((g) => g.label),
    }),
  });
}

const HINTS_AT_DECISION =
  /\b(we (can|will|are able to|are happy to) (quote|offer|cover|insure)|declin|approved|pre-?approv)/;
const NAMES_A_PRICE = /\$\s?\d|\b(usd|dollars|premium of)\b/;

/** What to check first in an agent's draft, shown above it. Null if nothing stands out. A person always sends it. */
export function emailProblem(email: { subject: string; body: string }, gaps: Gap[]): string | null {
  const text = `${email.subject}\n${email.body}`.toLowerCase();
  const missed = gaps.filter((g) => !text.includes(g.label.toLowerCase()));
  if (missed.length) return `It leaves out: ${missed.map((g) => g.label).join(', ')}.`;
  if (HINTS_AT_DECISION.test(text) || NAMES_A_PRICE.test(text)) {
    return 'It may hint at a decision or a price.';
  }
  if (/https?:\/\//.test(text)) return 'It contains a link.';
  if (email.body.length > 2500) return 'It is too long.';
  return null;
}

import { ActionSchema, type Check, type Finding, type PreparedFacts } from '@tarnfield/shared';
import { z } from 'zod';
import type { ModelProvider } from '../ai/model-provider.js';
import { AGENT_NAMES, SHARED } from './agent-prompt.js';

const PointSchema = z.object({ text: z.string(), basis: z.array(z.string()) });
const AnalysisSchema = z.object({
  recommendation: ActionSchema,
  summary: z.string(),
  reasons: z.array(PointSchema),
  concerns: z.array(PointSchema),
});

/** Advises the underwriter. It cannot decide, and the rules can overrule it. */
export function recommend(
  model: ModelProvider,
  input: {
    facts: PreparedFacts;
    checks: Check[];
    findings: Finding[];
    insuredValue: number;
    indicativePremium: number;
  },
) {
  return model.ask({
    agent: AGENT_NAMES.analyst,
    schema: AnalysisSchema,
    system: `${SHARED}

Your job: recommend quote, decline or refer to the underwriter, and show why. The underwriter decides.

- A check marked decline means recommend decline. A check marked refer means recommend refer, or decline if the whole picture is poor. If every check passes, recommend quote unless the facts give you a specific reason for more care. A check marked unknown is not a problem by itself, but mention it as a concern.
- summary: two sentences at most, for someone who has not opened the file. Say what the business is and what decides it.
- reasons: two to four, most important first. concerns: up to three things the underwriter should look at.
- basis: the paths of the facts, or ids of the checks, that each point rests on. Use only paths and ids that appear in the input. Never state a figure that is not in the input.
- Plain words, short sentences.`,
    user: JSON.stringify(input),
  });
}

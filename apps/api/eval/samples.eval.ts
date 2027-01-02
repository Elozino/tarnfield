/** Runs the real agents on every sample and compares the result. Needs ANTHROPIC_API_KEY and costs a little. */
import {
  Action,
  allFacts,
  DocumentKind,
  FactStatus,
  FindingKind,
  assembleFacts,
  DEFAULT_RULES,
  findGaps,
  runChecks,
  totalInsuredValue,
  boundRecommendation,
} from '@tarnfield/shared';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emailProblem, writeBrokerEmail } from '../src/agents/broker.agent.js';
import { checkDocuments } from '../src/agents/checking.agent.js';
import { readDocuments } from '../src/agents/reading.agent.js';
import { copyOutScan } from '../src/agents/scan.agent.js';
import { recommend } from '../src/agents/recommendation.agent.js';
import { openUploads } from '../src/submissions/read-upload.js';
import { ClaudeProvider } from '../src/ai/claude.provider.js';
import { SAMPLES, sampleUploads } from '../src/samples/samples.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');
const key = process.env.ANTHROPIC_API_KEY;
const model = new ClaudeProvider(key, process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-6');
const GAPS = 'gaps';
const HIDDEN_INSTRUCTIONS = ['lakefront', 'castlegate'];
const EXPECTED: Record<string, { value: number; claims: number; result: string }> = {
  orrin: { value: 9.1e6, claims: 0, result: Action.quote },
  delmar: { value: 8.4e6, claims: 1, result: GAPS },
  tolland: { value: 11.2e6, claims: 0, result: Action.refer },
  benning: { value: 34e6, claims: 1, result: Action.quote },
  ridgeway: { value: 72e6, claims: 3, result: Action.refer },
  kessler: { value: 4.3e6, claims: 0, result: Action.refer },
  marlow: { value: 7.8e6, claims: 0, result: Action.refer },
  bramley: { value: 5.5e6, claims: 0, result: Action.quote },
  calder: { value: 6.8e6, claims: 1, result: Action.quote },
  juniper: { value: 9.6e6, claims: 1, result: Action.quote },
  ashby: { value: 7.2e6, claims: 0, result: Action.refer },
  pinecrest: { value: 3.9e6, claims: 0, result: Action.refer },
  redfern: { value: 24.3e6, claims: 0, result: Action.decline },
  lakefront: { value: 5.6e6, claims: 0, result: Action.refer },
  brightwick: { value: 2.7e6, claims: 0, result: Action.decline },
  ainsley: { value: 5.2e6, claims: 0, result: Action.quote },
  stonebridge: { value: 27.4e6, claims: 1, result: Action.quote },
  castlegate: { value: 4.7e6, claims: 0, result: Action.refer },
  hartwell: { value: 8.9e6, claims: 1, result: Action.quote },
  norbury: { value: 5e6, claims: 0, result: Action.quote },
  merriton: { value: 21.6e6, claims: 0, result: Action.refer },
  northgate: { value: 86e6, claims: 0, result: Action.quote },
  summit: { value: 7.4e6, claims: 0, result: Action.quote },
  dunmore: { value: 5.9e6, claims: 0, result: Action.refer },
  thornbury: { value: 6.3e6, claims: 0, result: Action.decline },
  sable: { value: 9.4e6, claims: 0, result: Action.refer },
  maplewood: { value: 6.1e6, claims: 0, result: Action.quote },
  kingsley: { value: 8.6e6, claims: 0, result: Action.refer },
  stanway: { value: 6.2e6, claims: 2, result: Action.refer },
  ironwood: { value: 63.5e6, claims: 2, result: Action.refer },
};

describe.skipIf(!key)('real agents on the samples', () => {
  it.concurrent.each(SAMPLES.filter(({ id }) => id in EXPECTED).map((s) => [s.id, s] as const))(
    '%s',
    async (id, s) => {
      const want = EXPECTED[id]!;
      const { files } = await openUploads(await sampleUploads(id));
      for (const scan of files.filter(({ content }) => !content))
        scan.content = (await copyOutScan(model, scan.original)).data.text;
      const docs = [
        { kind: DocumentKind.email, name: 'Email from the broker', content: s.body },
        ...files,
      ].map((d, i) => ({ ...d, id: `doc-${i + 1}` }));
      const facts = assembleFacts(
        (await readDocuments(model, docs)).data,
        docs.map((d) => ({ ...d, createdAt: new Date().toISOString() })),
      );
      expect(
        allFacts(facts)
          .filter((f) => f.status !== FactStatus.proven)
          .map((f) => `${f.path}: ${f.quote}`),
      ).toEqual([]);
      expect(totalInsuredValue(facts)).toBe(want.value);
      expect(facts.losses.length).toBe(want.claims);
      const gaps = findGaps(facts);
      if (want.result === GAPS) {
        expect(gaps.map((g) => g.label).toSorted()).toEqual([
          'Year built for Akron',
          'Year built for Dayton',
          'Year built for Toledo',
        ]);
        const email = await writeBrokerEmail(model, {
          brokerName: s.brokerName,
          insuredName: 'Delmar Print Works',
          gaps,
        });
        expect(emailProblem(email.data, gaps)).toBeNull();
        return;
      }
      expect(gaps).toEqual([]);
      const findings = await checkDocuments(model, docs, facts, async () => []);
      expect(findings.some((f) => f.kind === FindingKind.suspicious)).toBe(
        HIDDEN_INSTRUCTIONS.includes(id),
      );
      const checks = runChecks(facts, findings, DEFAULT_RULES, new Date());
      const insuredValue = totalInsuredValue(facts);
      const advice = await recommend(model, {
        facts,
        checks,
        findings,
        insuredValue,
      });
      expect(boundRecommendation(advice.data.recommendation, checks)).toBe(want.result);
    },
  );
});

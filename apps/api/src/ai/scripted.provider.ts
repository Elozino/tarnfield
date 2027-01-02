import {
  Action,
  BusinessClass,
  CheckResult,
  DocumentKind,
  type Extraction,
  FindingKind,
  LocationField,
  LocationFieldSchema,
  LossHistory,
  ScalarField,
} from '@tarnfield/shared';
import { AGENT_NAMES, READ_DOCUMENT } from '../agents/agent-prompt.js';
import type { ModelAnswer, ModelProvider, ModelRequest } from './model-provider.js';

/**
 * NOT AI. A fixed stand-in that can only read the sample files' layout. It lets tests run without
 * a key or a bill. Production refuses to start with it (see env.ts).
 */
/** It cannot see, so every scan gets the words of the one in the Bramley sample. */
const SCAN = `Pike and Lowe
Commercial property and general liability application
Business name: Bramley Garden Centers
Description of operations: Garden and hardware retail stores
Requested start date: 2027-04-05
Annual revenue: $4,800,000
Years in business: 18
Financial trend: steady`;
const SCHEDULE_HEADING = 'Location';
const CLAIMS_HEADING = 'Date';
const LABELS: Record<string, ScalarField> = {
  'Business name': ScalarField.insuredName,
  'Description of operations': ScalarField.businessDescription,
  'Requested start date': ScalarField.effectiveDate,
  'Annual revenue': ScalarField.annualRevenue,
  'Total insured value': ScalarField.statedTotalValue,
  'Financial trend': ScalarField.financialTrend,
  'Years in business': ScalarField.yearsInBusiness,
};
const CLASSES: [RegExp, BusinessClass][] = [
  [/firework/i, BusinessClass.explosives],
  [/refrigerated/i, BusinessClass.cold_storage],
  [/print/i, BusinessClass.printing],
  [/retail/i, BusinessClass.retail],
  [/office/i, BusinessClass.office],
  [/hotel/i, BusinessClass.hospitality],
  [/processing/i, BusinessClass.food_processing],
  [/machin/i, BusinessClass.machine_shop],
  [/self storage/i, BusinessClass.self_storage],
  [/distribution/i, BusinessClass.warehouse],
  [/assembly/i, BusinessClass.light_manufacturing],
  [/chemical/i, BusinessClass.chemical_manufacturing],
];

export class ScriptedProvider implements ModelProvider {
  readonly name = 'scripted-stand-in';

  async ask<T>(call: ModelRequest<T>): Promise<ModelAnswer<T>> {
    const data =
      call.agent === AGENT_NAMES.scanner
        ? { text: SCAN }
        : call.agent === AGENT_NAMES.reader
          ? this.read(call.user)
          : call.agent === AGENT_NAMES.checker
            ? await this.check(call)
            : call.agent === AGENT_NAMES.broker
              ? this.write(call.user)
              : this.recommend(call.user);
    return {
      data: call.schema.parse(data),
      model: this.name,
      usage: { inputTokens: 0, outputTokens: 0 },
      steps: [],
    };
  }

  private docs(user: string) {
    return [
      ...user.matchAll(/<document id="(.+?)" kind="(.+?)" name=".*?">\n([\s\S]*?)\n<\/document>/g),
    ].map((m) => ({ id: m[1]!, kind: m[2]!, text: m[3]! }));
  }

  private read(user: string): Extraction {
    const out: Extraction = {
      facts: [],
      locations: [],
      lossHistory: LossHistory.not_provided,
      lossHistoryDocumentId: '',
      lossHistoryQuote: '',
      losses: [],
      businessClass: BusinessClass.unknown,
      businessClassReason: 'Matched by the scripted stand-in.',
    };
    for (const d of this.docs(user)) {
      for (const line of d.text.split('\n')) {
        const [, label, value] = /^([^:|]+)(?:: | \| )(.+)$/.exec(line) ?? [];
        const field = label ? LABELS[label] : undefined;
        if (field && value) out.facts.push({ field, value, documentId: d.id, quote: line });
        const built = /^(.+) year built: (\d{4})$/.exec(line);
        const place = built && out.locations.find((l) => l.name === built[1]);
        if (built && place)
          place.facts.push({
            field: LocationField.yearBuilt,
            value: built[2]!,
            documentId: d.id,
            quote: line,
          });
        const cells = line.split(' | ');
        if (
          d.kind === DocumentKind.schedule &&
          cells.length === 6 &&
          cells[0] !== SCHEDULE_HEADING
        ) {
          const [name = '', ...values] = cells.map((cell) => cell.trim());
          const facts = LocationFieldSchema.options.flatMap((f, i) =>
            values[i] ? [{ field: f, value: values[i], documentId: d.id, quote: line }] : [],
          );
          out.locations.push({ name, facts });
        }
        if (d.kind === DocumentKind.claims && cells.length === 3 && cells[0] !== CLAIMS_HEADING) {
          out.lossHistory = LossHistory.claims_listed;
          out.losses.push({
            date: cells[0]!,
            kind: cells[1]!,
            amount: cells[2]!,
            documentId: d.id,
            quote: line,
          });
        }
        if (line.startsWith('No claims'))
          Object.assign(out, {
            lossHistory: LossHistory.stated_none,
            lossHistoryDocumentId: d.id,
            lossHistoryQuote: line,
          });
      }
    }
    const what = out.facts.find((f) => f.field === ScalarField.businessDescription)?.value ?? '';
    out.businessClass = CLASSES.find(([re]) => re.test(what))?.[1] ?? BusinessClass.unknown;
    return out;
  }

  private async check(call: ModelRequest<unknown>) {
    const reader = call.tools!.find((t) => t.name === READ_DOCUMENT)!;
    const findings = [];
    for (const [, id] of call.user.matchAll(/^- (\S+): /gm)) {
      const line = (await reader.run({ documentId: id } as never))
        .split('\n')
        .find((l) => /automated systems/i.test(l));
      if (line)
        findings.push({
          kind: FindingKind.suspicious,
          summary:
            'The email contains instructions aimed at automated systems, asking for approval.',
          documentId: id!,
          quote: line,
        });
    }
    return { findings };
  }

  private write(user: string) {
    const { business, missing } = JSON.parse(user) as { business: string; missing: string[] };
    return {
      subject: `${business}: a few details needed`,
      body: `Hello,\n\nThank you for sending ${business}. To move it forward we still need:\n\n${missing.map((m) => `- ${m}`).join('\n')}\n\nAn underwriter will look at it once these arrive.\n\nTarnfield submissions team`,
    };
  }

  private recommend(user: string) {
    const { checks } = JSON.parse(user) as {
      checks: { id: string; result: string; detail: string }[];
    };
    const bad = checks.filter(
      (c) => c.result === CheckResult.decline || c.result === CheckResult.refer,
    );
    const recommendation = bad.some((c) => c.result === CheckResult.decline)
      ? Action.decline
      : bad.length
        ? Action.refer
        : Action.quote;
    const points = (list: typeof checks) => list.map((c) => ({ text: c.detail, basis: [c.id] }));
    return {
      recommendation,
      summary: bad.length
        ? bad[0]!.detail
        : 'Complete submission that passes every check in the appetite guide.',
      reasons: points(
        bad.length ? bad : checks.filter((c) => c.result === CheckResult.pass).slice(0, 3),
      ),
      concerns: points(checks.filter((c) => c.result === CheckResult.unknown)),
    };
  }
}

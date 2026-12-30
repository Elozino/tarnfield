import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  LocationField,
  type QueueItem,
  type SubmissionDetail,
  SubmissionStatus,
} from '@tarnfield/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AGENT_NAMES } from '../src/agents/agent-prompt.js';
import {
  MODEL_PROVIDER,
  type ModelAnswer,
  ModelError,
  type ModelProvider,
  type ModelRequest,
} from '../src/ai/model-provider.js';
import { ScriptedProvider } from '../src/ai/scripted.provider.js';
import { createApp } from '../src/app.js';
import { AppModule } from '../src/app.module.js';
import { verifyChain } from '../src/audit/audit-log.js';
import { validateEnv } from '../src/config/env.js';
import { type Database, DB } from '../src/database/database.module.js';
import { auditEvents, jobs, submissions } from '../src/database/schema.js';
import { SubmissionsWorker } from '../src/submissions/submissions.worker.js';

const PASSWORD = process.env.DEMO_PASSWORD;

/** The scripted stand-in, with a way to change or break one agent's answer. */
class TestModel implements ModelProvider {
  readonly name = 'test';
  private readonly inner = new ScriptedProvider();
  override: Record<string, (answer: any) => any> = {};
  /** Runs while an agent is at work. */
  before: Record<string, () => Promise<void>> = {};
  calls: string[] = [];
  async ask<T>(request: ModelRequest<T>): Promise<ModelAnswer<T>> {
    this.calls.push(request.agent);
    await this.before[request.agent]?.();
    const answer = await this.inner.ask(request);
    const change = this.override[request.agent];
    return change ? { ...answer, data: change(structuredClone(answer.data)) } : answer;
  }
}

let app: NestExpressApplication;
let base: string;
let db: Database;
let worker: SubmissionsWorker;
const model = new TestModel();
/** Their id is their role, not their name. */
const EMAIL_NAME: Record<string, string> = { board: 'ruth' };
const cookies = new Map<string, string>();

beforeAll(async () => {
  const testing = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MODEL_PROVIDER)
    .useValue(model)
    .compile();
  app = await createApp(testing);
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  db = app.get<Database>(DB);
  worker = app.get(SubmissionsWorker);
});
afterAll(() => app.close());
beforeEach(() => {
  model.override = {};
  model.before = {};
  model.calls = [];
});

async function call(who: string | null, method: string, path: string, body?: unknown) {
  if (who && !cookies.has(who)) {
    const r = await fetch(`${base}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: `${EMAIL_NAME[who] ?? who}@tarnfield.example`,
        password: PASSWORD,
      }),
    });
    cookies.set(who, r.headers.get('set-cookie')!.split(';')[0]!);
  }
  const r = await fetch(`${base}/api/${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(who && { cookie: cookies.get(who)! }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}
const drain = async () => {
  while (await worker.runNext());
};
async function prepare(sampleId: string) {
  const { body } = await call('ama', 'POST', `samples/${sampleId}`);
  await drain();
  return get(body.id);
}
const get = async (id: string) =>
  (await call('leon', 'GET', `submissions/${id}`)).body as SubmissionDetail;
const decide = (who: string, s: SubmissionDetail, d: Record<string, unknown>) =>
  call(who, 'POST', `submissions/${s.id}/decisions`, {
    preparationId: s.preparation!.id,
    reason: 'Reviewed the whole file',
    ...d,
  });

describe('preparing', () => {
  it.each([
    ['orrin', 'ready', 'quote', 'underwriter'],
    ['tolland', 'ready', 'refer', 'manager'],
    ['benning', 'ready', 'quote', 'manager'],
    ['ridgeway', 'ready', 'refer', 'cuo'],
    ['kessler', 'ready', 'refer', 'manager'],
    ['lakefront', 'ready', 'refer', 'manager'],
    ['brightwick', 'ready', 'decline', 'underwriter'],
  ])('%s ends %s with %s for the %s', async (id, status, recommendation, requiredRole) => {
    const s = await prepare(id);
    expect({
      status: s.status,
      recommendation: s.recommendation,
      requiredRole: s.requiredRole,
    }).toEqual({ status, recommendation, requiredRole });
    // However strong the recommendation, the file starts with an underwriter and nothing is decided.
    expect(s.assignedRole).toBe('underwriter');
    expect(s.decisions).toEqual([]);
    expect(s.policyRecord).toBeNull();
  });

  it('asks the broker for what is missing, then finishes when the reply arrives', async () => {
    const s = await prepare('delmar');
    expect(s.status).toBe('needs_info');
    expect(s.messages[0]).toMatchObject({ status: 'sent', toEmail: 'submissions@halden.example' });
    for (const town of ['Dayton', 'Toledo', 'Akron'])
      expect(s.messages[0]!.body).toContain(`Year built for ${town}`);
    expect((await call('ama', 'POST', `samples/replies/${s.id}`)).status).toBe(204);
    await drain();
    expect(await get(s.id)).toMatchObject({ status: 'ready', recommendation: 'quote' });
  });

  it('stops for a person when a value is not in the documents, and carries on once it is fixed', async () => {
    model.override[AGENT_NAMES.reader] = (a) => {
      a.locations[0].facts.find((f: any) => f.field === LocationField.yearBuilt).value = '2019';
      return a;
    };
    const s = await prepare('orrin');
    expect(s.status).toBe('needs_check');
    expect(s.messages).toEqual([]);
    const items = [{ path: 'location:Des Moines:yearBuilt', value: '2009' }];
    expect(
      (
        await call('imran', 'POST', `submissions/${s.id}/corrections`, {
          items,
          reason: 'Read from the schedule',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call('ama', 'POST', `submissions/${s.id}/corrections`, {
          items: [{ path: items[0]!.path, value: 'old' }],
          reason: 'Read from the schedule',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('ama', 'POST', `submissions/${s.id}/corrections`, {
          items,
          reason: 'Read from the schedule',
        })
      ).status,
    ).toBe(204);
    await drain();
    const after = await get(s.id);
    expect(after.status).toBe('ready');
    expect(after.preparation!.facts.locations[0]!.facts.yearBuilt).toMatchObject({
      value: '2009',
      status: 'confirmed',
      confirmedBy: 'Ama Boateng',
    });
  });

  it('holds an email that hints at a decision', async () => {
    model.override[AGENT_NAMES.broker] = (a) => ({
      ...a,
      body: `${a.body}\nWe are happy to offer cover.`,
    });
    const s = await prepare('delmar');
    expect(s.status).toBe('needs_check');
    expect(s.messages[0]!.status).toBe('held');
  });

  it('does not let an agent talk the rules into a quote', async () => {
    model.override[AGENT_NAMES.analyst] = (a) => ({ ...a, recommendation: 'quote' });
    const s = await prepare('ridgeway');
    expect(s.preparation).toMatchObject({ agentRecommendation: 'quote', recommendation: 'refer' });
  });

  it('retries an outage, then shows a failure a person can restart', async () => {
    model.override[AGENT_NAMES.reader] = () => {
      throw new ModelError('Claude returned an error (529).', true);
    };
    const { body } = await call('ama', 'POST', 'samples/orrin');
    for (let i = 0; i < 4; i++) {
      expect((await get(body.id)).status).toBe('preparing');
      await worker.runNext();
      await db
        .update(jobs)
        .set({ runAfter: new Date(0) })
        .where(eq(jobs.submissionId, body.id));
    }
    expect(await get(body.id)).toMatchObject({
      status: 'failed',
      failure: 'Claude returned an error (529).',
    });
    model.override = {};
    expect((await call('ama', 'POST', `submissions/${body.id}/retry`)).status).toBe(204);
    await drain();
    expect((await get(body.id)).status).toBe('ready');
  });

  it('picks up where it stopped, without paying for the same reading twice', async () => {
    model.override[AGENT_NAMES.analyst] = () => {
      throw new ModelError('Claude returned an error (529).', false);
    };
    const failed = await prepare('orrin');
    expect(failed.status).toBe('failed');
    model.override = {};
    model.calls = [];
    await call('ama', 'POST', `submissions/${failed.id}/retry`);
    await drain();
    expect((await get(failed.id)).status).toBe('ready');
    expect(model.calls).toEqual([AGENT_NAMES.analyst]);
  });

  it('says which agent is working', async () => {
    const seen: string[] = [];
    let id = '';
    for (const agent of [AGENT_NAMES.reader, AGENT_NAMES.checker, AGENT_NAMES.analyst]) {
      model.before[agent] = async () => void seen.push((await get(id)).step);
    }
    id = (await call('ama', 'POST', 'samples/orrin')).body.id;
    await drain();
    expect(seen).toEqual(['read', 'check', 'advise']);
  });

  it('reads again when the broker sends something new', async () => {
    const s = await prepare('delmar');
    model.calls = [];
    await call('ama', 'POST', `samples/replies/${s.id}`);
    await drain();
    expect(model.calls).toEqual([AGENT_NAMES.reader, AGENT_NAMES.checker, AGENT_NAMES.analyst]);
  });

  it('uses a reply that arrives while the agents are working', async () => {
    const { body } = await call('ama', 'POST', 'samples/delmar');
    model.override[AGENT_NAMES.reader] = (a) => a;
    const running = worker.runNext();
    await call('ama', 'POST', `submissions/${body.id}/replies`, {
      body: 'Dayton year built: 1994\nToledo year built: 2001\nAkron year built: 1988',
    });
    await running;
    await drain();
    expect((await get(body.id)).status).toBe('ready');
  });
});

describe('deciding', () => {
  it('keeps every role inside its limit, and records the attempt', async () => {
    const s = await prepare('orrin');
    for (const who of ['ama', 'imran'])
      expect((await decide(who, s, { action: 'quote', premium: 100 })).status).toBe(403);
    const over = await decide('leon', s, { action: 'quote', premium: 100_001 });
    expect(over).toMatchObject({
      status: 403,
      body: { message: expect.stringContaining('Underwriting manager') },
    });
    expect((await decide('victor', s, { action: 'quote', premium: 250_001 })).status).toBe(403);
    expect((await decide('helen', s, { action: 'quote', premium: 5_000_001 })).status).toBe(403);
    const now = await get(s.id);
    expect(now.status).toBe('ready');
    expect(now.decisions).toEqual([]);
    expect(now.events.filter((e) => e.action.startsWith('Blocked')).length).toBe(5);
    expect((await decide('leon', s, { action: 'quote', premium: 100_000 })).status).toBe(204);
    expect((await get(s.id)).policyRecord).toMatchObject({
      decision: 'quote',
      premium: 100_000,
      decidedBy: 'Leon Fisk',
    });
  });

  it('does not let an underwriter get round a referral with a low premium', async () => {
    const s = await prepare('kessler');
    expect((await decide('leon', s, { action: 'quote', premium: 1 })).status).toBe(403);
  });

  it('moves a referred file up, and out of the underwriter’s hands', async () => {
    const s = await prepare('benning');
    expect((await decide('leon', s, { action: 'refer', referTo: 'underwriter' })).status).toBe(400);
    expect((await decide('leon', s, { action: 'refer', referTo: 'manager' })).status).toBe(204);
    expect(await get(s.id)).toMatchObject({ status: 'in_approval', assignedRole: 'manager' });
    expect((await decide('leon', s, { action: 'decline' })).status).toBe(403);
    expect((await decide('victor', s, { action: 'quote', premium: 175_000 })).status).toBe(204);
    const done = await get(s.id);
    expect(done.status).toBe('quoted');
    expect(done.decisions.map((d) => d.userName)).toEqual(['Leon Fisk', 'Victor Osei']);
  });

  it('needs a reason, for a decline too', async () => {
    const s = await prepare('brightwick');
    expect((await decide('leon', s, { action: 'decline', reason: '  no  ' })).status).toBe(400);
    expect((await decide('leon', s, { action: 'decline' })).status).toBe(204);
  });

  it('refuses a decision on a version that has changed', async () => {
    const s = await prepare('orrin');
    await call('ama', 'POST', `submissions/${s.id}/corrections`, {
      items: [{ path: 'annualRevenue', value: '9500000' }],
      reason: 'Broker confirmed by phone',
    });
    await drain();
    expect((await decide('leon', s, { action: 'quote', premium: 50_000 })).status).toBe(409);
  });

  it('accepts only one of two decisions made at the same moment', async () => {
    const s = await prepare('orrin');
    const all = await Promise.all([
      decide('leon', s, { action: 'quote', premium: 50_000 }),
      decide('nadia', s, { action: 'decline' }),
      decide('victor', s, { action: 'decline' }),
    ]);
    expect(all.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([204, 409, 409]);
    expect((await get(s.id)).decisions.length).toBe(1);
  });
});

describe('the record', () => {
  it('cannot be changed in the database', async () => {
    for (const t of [
      'audit_events',
      'decisions',
      'preparations',
      'documents',
      'agent_runs',
      'messages',
      'policy_records',
    ]) {
      await expect(db.execute(sql.raw(`delete from ${t}`)), t).rejects.toThrow();
      await expect(db.execute(sql.raw(`truncate ${t} cascade`)), t).rejects.toThrow();
    }
    await expect(db.execute(sql`update decisions set reason = 'x'`)).rejects.toThrow();
  });

  it('shows tampering even by someone who switches the protection off', async () => {
    expect((await call('imran', 'GET', 'records/check')).body.ok).toBe(true);
    const [target] = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, 'Declined'))
      .limit(1);
    const setActor = (actor: string) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`alter table audit_events disable trigger all`);
        await tx.update(auditEvents).set({ actor }).where(eq(auditEvents.seq, target!.seq));
        await tx.execute(sql`alter table audit_events enable trigger all`);
      });
    await setActor('Someone Else');
    expect(await verifyChain(db)).toMatchObject({ ok: false, brokenAt: target!.seq });
    await setActor(target!.actor);
    expect((await verifyChain(db)).ok).toBe(true);
  });

  it('exports what was used, recommended, decided and why', async () => {
    const [s] = await db
      .select()
      .from(submissions)
      .where(eq(submissions.status, SubmissionStatus.quoted))
      .limit(1);
    const { body } = await call('imran', 'GET', `records/${s!.id}/export`);
    expect(body.documents.length).toBeGreaterThan(1);
    expect(body.agentRuns[0]).toMatchObject({
      promptVersion: expect.any(String),
      model: expect.any(String),
    });
    expect(body.decisions[0].reason).toBeTruthy();
    expect((await call('ama', 'GET', `records/${s!.id}/export`)).status).toBe(403);
  });
});

describe('what each role can see', () => {
  const see = async (who: string, id: string) => call(who, 'GET', `submissions/${id}`);

  it('hides the recommendation from an assistant until it is decided', async () => {
    const s = await prepare('benning');
    const { summary } = s.preparation!;
    const before = await see('ama', s.id);
    expect(before.body).toMatchObject({ recommendation: null, indicativePremium: null });
    expect(before.body.preparation.facts).toEqual(s.preparation!.facts);
    const { items } = (await call('ama', 'GET', 'submissions')).body;
    for (const sent of [before.body, items]) {
      expect(JSON.stringify(sent)).not.toContain(summary);
      expect(JSON.stringify(sent)).not.toContain('Recommended');
    }
    await decide('leon', s, { action: 'decline', reason: 'Outside what we want this year' });
    const after = (await see('ama', s.id)).body;
    expect(after.decisions[0].reason).toBe('Outside what we want this year');
    expect(JSON.stringify(after)).not.toContain(summary);
  });

  it('shows the board a file only once it is referred to the board', async () => {
    const s = await prepare('ridgeway');
    expect((await see('board', s.id)).status).toBe(403);
    await decide('leon', s, { action: 'refer', referTo: 'board' });
    expect((await see('board', s.id)).status).toBe(200);
    const { items } = (await call('board', 'GET', 'submissions')).body;
    expect(items.map((item: QueueItem) => item.assignedRole)).toEqual(items.map(() => 'board'));
  });

  it('keeps records and team results to the roles that need them', async () => {
    const s = await prepare('orrin');
    expect((await call('ama', 'GET', 'records')).status).toBe(403);
    expect((await call('leon', 'GET', 'records')).status).toBe(200);
    expect((await call('leon', 'GET', `records/${s.id}/export`)).status).toBe(403);
    expect((await call('leon', 'GET', 'submissions')).body.stats).toBeNull();
    expect((await call('victor', 'GET', 'submissions')).body.stats.decisions).toBeGreaterThan(0);
  });

  it('lets compliance read everything and change nothing', async () => {
    const s = await prepare('orrin');
    expect((await see('imran', s.id)).body.recommendation).toBe('quote');
    expect((await call('imran', 'POST', 'samples/orrin')).status).toBe(403);
    expect((await call('imran', 'POST', `submissions/${s.id}/retry`)).status).toBe(403);
  });
});

describe('access and rules', () => {
  it('needs both the right email and the right password', async () => {
    const signIn = async (email: string, password?: string) =>
      (await call(null, 'POST', 'session', { email, password })).status;
    expect(await signIn('leon@tarnfield.example', 'wrong-password')).toBe(401);
    expect(await signIn('nobody@tarnfield.example', PASSWORD)).toBe(401);
    expect(await signIn(' Leon@Tarnfield.example ', PASSWORD)).toBe(204);
  });
  it('shows nothing without signing in, and rejects a forged session', async () => {
    for (const p of ['submissions', 'records', 'rules', 'samples', 'records/check'])
      expect((await call(null, 'GET', p)).status, p).toBe(401);
    const forged = await fetch(`${base}/api/submissions`, {
      headers: { cookie: `tarnfield_session=helen.${Date.now() + 1e6}.abc` },
    });
    expect(forged.status).toBe(401);
  });
  it('puts files in approval first, then complete ones, oldest first', async () => {
    const { body } = await call('leon', 'GET', 'submissions');
    const rank = (i: QueueItem) =>
      i.status === SubmissionStatus.in_approval ? 0 : i.status === SubmissionStatus.ready ? 1 : 2;
    const items = body.items as QueueItem[];
    expect(items).toEqual(
      items.toSorted((a, b) => rank(a) - rank(b) || a.receivedAt.localeCompare(b.receivedAt)),
    );
  });
  it('lets only the chief change the rules, and applies the new limit at once', async () => {
    const { body } = await call('helen', 'GET', 'rules');
    const rules = {
      ...body.rules,
      premiumLimits: { ...body.rules.premiumLimits, underwriter: 40_000 },
    };
    const change = { rules, reason: 'Tighter limits for the quarter', basedOn: body.version };
    expect((await call('victor', 'PUT', 'rules', change)).status).toBe(403);
    const s = await prepare('orrin');
    expect((await call('helen', 'PUT', 'rules', change)).status).toBe(204);
    expect((await call('helen', 'PUT', 'rules', change)).status).toBe(409);
    expect((await decide('leon', s, { action: 'quote', premium: 50_000 })).status).toBe(403);
  });
  it('refuses to start in production with the stand-in instead of Claude', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        AGENT_MODE: 'scripted',
        DATABASE_URL: 'x',
        SESSION_SECRET: 's'.repeat(32),
        DEMO_PASSWORD: PASSWORD,
      }),
    ).toThrow(/must be real/);
  });
});

import { createHash } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  isClosed,
  LocationField,
  type QueueItem,
  type QueueView,
  type RecordEntry,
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
import { auditEvents, documents, jobs, submissions } from '../src/database/schema.js';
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
        email: `${who}@tarnfield.example`,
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
    ['tolland', 'ready', 'refer', 'senior'],
    ['benning', 'ready', 'quote', 'senior'],
    ['ridgeway', 'ready', 'refer', 'cuo'],
    ['kessler', 'ready', 'refer', 'senior'],
    ['marlow', 'ready', 'refer', 'senior'],
    ['calder', 'ready', 'quote', 'underwriter'],
    ['juniper', 'ready', 'quote', 'underwriter'],
    ['ashby', 'ready', 'refer', 'senior'],
    ['pinecrest', 'ready', 'refer', 'senior'],
    ['redfern', 'ready', 'decline', 'senior'],
    ['lakefront', 'ready', 'refer', 'senior'],
    ['brightwick', 'ready', 'decline', 'underwriter'],
    ['ainsley', 'ready', 'quote', 'underwriter'],
    ['hartwell', 'ready', 'quote', 'underwriter'],
    ['summit', 'ready', 'quote', 'underwriter'],
    ['maplewood', 'ready', 'quote', 'underwriter'],
    ['thornbury', 'ready', 'decline', 'underwriter'],
    ['stonebridge', 'ready', 'quote', 'senior'],
    ['castlegate', 'ready', 'refer', 'senior'],
    ['merriton', 'ready', 'refer', 'senior'],
    ['dunmore', 'ready', 'refer', 'senior'],
    ['sable', 'ready', 'refer', 'senior'],
    ['kingsley', 'ready', 'refer', 'senior'],
    ['northgate', 'ready', 'quote', 'cuo'],
    ['ironwood', 'ready', 'refer', 'cuo'],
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
    // The agent only drafts. Nothing has gone to the broker yet.
    expect(s.status).toBe('needs_check');
    const [draft] = s.messages;
    expect(draft).toMatchObject({ status: 'draft', toEmail: 'submissions@halden.example' });
    for (const town of ['Dayton', 'Toledo', 'Akron'])
      expect(draft!.body).toContain(`Year built for ${town}`);
    const email = { subject: draft!.subject, body: draft!.body };
    expect((await call('imran', 'POST', `submissions/${s.id}/emails`, email)).status).toBe(403);
    expect((await call('ama', 'POST', `submissions/${s.id}/emails`, email)).status).toBe(204);
    const sent = await get(s.id);
    expect(sent.status).toBe('needs_info');
    expect(sent.messages.at(-1)).toMatchObject({ status: 'sent', author: 'Ama Boateng' });
    expect((await call('ama', 'POST', `samples/replies/${s.id}`)).status).toBe(204);
    await drain();
    expect(await get(s.id)).toMatchObject({ status: 'ready', recommendation: 'quote' });
  });

  it.each([
    ['copperfield', ['Year built for Xenia', 'Year built for Muncie'], 'quote', 'underwriter'],
    ['tidewell', ['Cover starts', 'Annual revenue'], 'quote', 'underwriter'],
    ['larkspur', ['Claims history for the last five years'], 'quote', 'underwriter'],
    [
      'wexford',
      ['A clean copy of Claims history.pdf', 'Claims history for the last five years'],
      'quote',
      'underwriter',
    ],
    ['pemberton', ['Insured value for Salina'], 'quote', 'senior'],
  ])(
    'gives the assistant %s to ask about, and its reply is enough',
    async (id, missing, recommendation, requiredRole) => {
      const s = await prepare(id);
      expect(s.status).toBe('needs_check');
      const { subject, body } = s.messages[0]!;
      expect(body.match(/^- /gm)).toHaveLength(missing.length);
      for (const label of missing) expect(body).toContain(label);
      await call('ama', 'POST', `submissions/${s.id}/emails`, { subject, body });
      await call('ama', 'POST', `samples/replies/${s.id}`);
      await drain();
      const after = await get(s.id);
      expect(after).toMatchObject({ status: 'ready', recommendation, requiredRole });
    },
  );

  it.each([
    ['norbury', 'Norbury Hardware', 'quote'],
    ['stanway', 'Stanway Cold Stores', 'refer'],
  ])('gives the assistant the scan in %s to check', async (id, company, recommendation) => {
    const s = await prepare(id);
    expect(s).toMatchObject({ status: 'needs_check', insuredName: company });
    const scan = s.documents.find((d) => d.scan)!;
    await call('ama', 'POST', `submissions/${s.id}/scans/${scan.id}`, { text: scan.content });
    await drain();
    expect(await get(s.id)).toMatchObject({ status: 'ready', recommendation });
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

  it('warns about a draft that hints at a decision', async () => {
    model.override[AGENT_NAMES.broker] = (a) => ({
      ...a,
      body: `${a.body}\nWe are happy to offer cover.`,
    });
    const s = await prepare('delmar');
    expect(s.messages[0]).toMatchObject({
      status: 'draft',
      warning: 'It may hint at a decision or a price.',
    });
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
    // $34,000,000: above an underwriter's limit, and within a senior underwriter's.
    const s = await prepare('benning');
    const quote = { action: 'quote', premium: 90_000 };
    for (const who of ['ama', 'imran']) expect((await decide(who, s, quote)).status).toBe(403);
    expect(await decide('leon', s, quote)).toMatchObject({
      status: 403,
      body: { message: 'This quote needs the Senior underwriter. Refer it instead.' },
    });
    // Turning a large customer away takes the same authority as taking one on.
    expect(await decide('leon', s, { action: 'decline' })).toMatchObject({
      status: 403,
      body: { message: 'This decline needs the Senior underwriter. Refer it instead.' },
    });
    const now = await get(s.id);
    expect(now.status).toBe('ready');
    expect(now.decisions).toEqual([]);
    expect(now.events.filter((e) => e.action.startsWith('Blocked')).length).toBe(4);
    expect((await decide('victor', s, quote)).status).toBe(204);
    expect((await get(s.id)).policyRecord).toMatchObject({
      decision: 'quote',
      premium: 90_000,
      insuredValue: 34_000_000,
      decidedBy: 'Victor Osei',
    });
  });

  it('takes the largest files to the chief', async () => {
    const s = await prepare('ridgeway');
    expect((await decide('victor', s, { action: 'quote', premium: 1 })).status).toBe(403);
    expect((await decide('helen', s, { action: 'quote', premium: 400_000 })).status).toBe(204);
  });

  it('makes an underwriter refer a file with a reason to, however small', async () => {
    const s = await prepare('kessler');
    expect((await decide('leon', s, { action: 'quote', premium: 1 })).status).toBe(403);
    expect((await decide('leon', s, { action: 'decline' })).status).toBe(403);
    expect((await decide('leon', s, { action: 'refer', referTo: 'senior' })).status).toBe(204);
  });

  it('moves a referred file up, and out of the underwriter’s hands', async () => {
    const s = await prepare('benning');
    expect((await decide('leon', s, { action: 'refer', referTo: 'underwriter' })).status).toBe(400);
    expect((await decide('leon', s, { action: 'refer', referTo: 'senior' })).status).toBe(204);
    expect(await get(s.id)).toMatchObject({ status: 'in_approval', assignedRole: 'senior' });
    expect((await decide('leon', s, { action: 'decline' })).status).toBe(403);
    expect((await decide('victor', s, { action: 'quote', premium: 175_000 })).status).toBe(204);
    const done = await get(s.id);
    expect(done.status).toBe('quoted');
    expect(done.decisions.map((d) => d.userName)).toEqual(['Leon Fisk', 'Victor Osei']);
  });

  it('needs a reason, for a decline too', async () => {
    const s = await prepare('brightwick');
    expect((await decide('leon', s, { action: 'quote', premium: 1 })).status).toBe(403);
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

describe('waiting', () => {
  const DAY_MS = 86_400_000;
  /** Moves what the broker sent into the past, which the app itself can never do. */
  const sentDaysAgo = (id: string, days: number) =>
    db.transaction(async (tx) => {
      await tx.execute(sql`alter table documents disable trigger all`);
      await tx
        .update(documents)
        .set({ createdAt: new Date(Date.now() - days * DAY_MS) })
        .where(eq(documents.submissionId, id));
      await tx.execute(sql`alter table documents enable trigger all`);
    });
  const isLateInQueue = async (id: string) =>
    ((await call('leon', 'GET', 'submissions/all')).body as QueueItem[]).find(
      (item) => item.id === id,
    )?.isLate;

  it('warns when a broker has waited too long for us, until we act or they write again', async () => {
    const s = await prepare('delmar');
    expect(s.isLate).toBe(false);
    await sentDaysAgo(s.id, 7);
    expect((await get(s.id)).isLate).toBe(true);
    expect(await isLateInQueue(s.id)).toBe(true);

    // Now the next step is the broker's.
    const email = { subject: 'A few details', body: 'When were these built?' };
    await call('ama', 'POST', `submissions/${s.id}/emails`, email);
    expect(await isLateInQueue(s.id)).toBe(false);

    // Their reply starts the wait again, however old the file is.
    await call('ama', 'POST', `samples/replies/${s.id}`);
    await drain();
    expect(await get(s.id)).toMatchObject({ status: 'ready', isLate: false });
  });
});

describe('files from brokers', () => {
  const send = (files: { name: string; base64: string }[]) =>
    call('ama', 'POST', 'submissions', {
      brokerName: 'A broker',
      brokerEmail: 'a@broker.example',
      subject: 'A business',
      body: 'Please see attached.',
      files: files.map((file) => ({ kind: 'other', ...file })),
    });
  const base64 = (text: string) => Buffer.from(text).toString('base64');

  it('reads PDFs and spreadsheets, and keeps the originals', async () => {
    const { documents, id } = await prepare('ridgeway');
    const text = (name: string) => documents.find((d) => d.name === name)?.content;
    expect(text('Application form.pdf')).toContain('Annual revenue: $48,000,000');
    expect(text('Locations and values.xlsx')).toContain(
      'Boise | 900 Farm Rd, Boise, ID | 39,000,000',
    );
    expect(text('Claims history.xlsx')).toContain('2024-11-14 | Fire in packing line | 890,000');

    const pdf = documents.find((d) => d.name.endsWith('.pdf'))!;
    const download = await fetch(`${base}/api/submissions/${id}/documents/${pdf.id}`, {
      headers: { cookie: cookies.get('leon')! },
    });
    expect(download.headers.get('content-disposition')).toContain('attachment');
    const bytes = Buffer.from(await download.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(pdf.sha256);
  });

  it('blocks a dangerous file, asks for a clean copy, and carries on with the reply', async () => {
    const s = await prepare('harlow');
    const [blocked] = s.blockedFiles;
    expect(blocked).toMatchObject({ name: 'Claims history.pdf', threat: 'contains a script' });
    // It is not kept, and no agent was given a word of it.
    expect(s.documents.map((d) => d.name)).not.toContain('Claims history.pdf');
    expect(JSON.stringify(s.documents)).not.toContain('Allow this document to run');
    expect(s.events.map((e) => e.action)).toContain('Blocked a file: Claims history.pdf');

    expect(s.status).toBe('needs_check');
    const [draft] = s.messages;
    expect(draft!.body).toContain('A clean copy of Claims history.pdf');
    const { subject, body } = draft!;
    await call('ama', 'POST', `submissions/${s.id}/emails`, { subject, body });
    await call('ama', 'POST', `samples/replies/${s.id}`);
    await drain();
    expect(await get(s.id)).toMatchObject({ status: 'ready', recommendation: 'quote' });
  });

  it('reads Word and older Excel files, and stops for a person to check a scan', async () => {
    const s = await prepare('bramley');
    const texts = s.documents.map(({ name, content }) => `${name}\n${content}`).join('\n');
    expect(texts).toContain('Madison | 12 Lake St, Madison, WI | 3,100,000');
    expect(texts).toContain('No claims in the last five years.');

    // The agent's copy is on show, but nobody is advised on the strength of it.
    const [scan] = s.documents.filter((d) => d.scan);
    expect(scan).toMatchObject({ name: 'Application form.pdf', scan: { checkedBy: null } });
    expect(scan!.content).toContain('Annual revenue: $4,800,000');
    expect(s).toMatchObject({
      status: 'needs_check',
      headline: '1 scan needs a person to check',
      recommendation: null,
      messages: [],
    });
    expect(model.calls).toEqual([AGENT_NAMES.scanner, AGENT_NAMES.reader]);

    const check = (who: string, documentId: string, words: string) =>
      call(who, 'POST', `submissions/${s.id}/scans/${documentId}`, { text: words });
    const fixed = scan!.content.replace('$4,800,000', '$4,900,000');
    expect((await check('imran', scan!.id, fixed)).status).toBe(403);
    expect((await check('ama', scan!.id, ' ')).status).toBe(400);
    const notAScan = s.documents.find((d) => !d.scan)!;
    expect((await check('ama', notAScan.id, 'x')).status).toBe(404);
    model.calls = [];
    expect((await check('ama', scan!.id, fixed)).status).toBe(204);
    await drain();

    const after = await get(s.id);
    expect(after).toMatchObject({ status: 'ready', recommendation: 'quote' });
    expect(after.preparation!.facts.scalars.annualRevenue).toMatchObject({
      value: '4900000',
      status: 'proven',
    });
    expect(after.documents.find((d) => d.scan)).toMatchObject({
      content: fixed,
      scan: { checkedBy: 'Ama Boateng' },
    });
    expect(after.events.find((e) => e.action.startsWith('Checked a scan'))).toMatchObject({
      actor: 'Ama Boateng',
      detail: { changed: true },
    });
    // The scan was not copied out, or paid for, a second time.
    expect(model.calls).not.toContain(AGENT_NAMES.scanner);
  });

  it('blocks a program that calls itself a PDF', async () => {
    const { body } = await send([{ name: 'invoice.pdf', base64: base64('MZ\u0000\u0001') }]);
    await drain();
    expect((await get(body.id)).blockedFiles[0]?.threat).toBe('is a program, not a document');
  });

  it.each([
    ['photo.jpg', 'x', 'use PDF, Word, Excel'],
    ['broken.docx', 'x', 'could not be opened as a Word document'],
    ['broken.pdf', 'x', 'could not be opened as a PDF'],
    ['broken.xlsx', 'x', 'could not be opened as an Excel file'],
    ['empty.txt', ' ', 'is empty'],
  ])('explains why %s cannot be used', async (name, text, why) => {
    const { status, body } = await send([{ name, base64: base64(text) }]);
    expect(status).toBe(400);
    expect(body.message).toContain(why);
  });

  it('lets anyone signed in take a sample’s files, and nothing else', async () => {
    const file = (path: string) =>
      fetch(`${base}/api/samples/${path}`, { headers: { cookie: cookies.get('leon')! } });
    expect((await file('orrin/files/Application%20form.pdf')).status).toBe(200);
    expect((await file('orrin/files/..%2F..%2Fpackage.json')).status).toBe(404);
    expect((await file('..%2Fsrc/files/main.ts')).status).toBe(404);
  });
});

describe('the record', () => {
  it('cannot be changed in the database', async () => {
    for (const t of [
      'audit_events',
      'decisions',
      'preparations',
      'documents',
      'blocked_files',
      'scan_texts',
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
    const s = await prepare('orrin');
    const { summary } = s.preparation!;
    const before = await see('ama', s.id);
    expect(before.body).toMatchObject({
      recommendation: null,
      requiredRole: null,
      authority: null,
    });
    expect(before.body.preparation.facts).toEqual(s.preparation!.facts);
    const items = (await call('ama', 'GET', 'submissions/all')).body as QueueItem[];
    // Nor which underwriter it needs, which would say as much.
    expect(items.find(({ id }) => id === s.id)?.desk).toBe('deciders');
    for (const sent of [before.body, items]) {
      expect(JSON.stringify(sent)).not.toContain(summary);
      expect(JSON.stringify(sent)).not.toContain('Recommended');
    }
    await decide('leon', s, { action: 'decline', reason: 'Outside what we want this year' });
    const after = (await see('ama', s.id)).body;
    expect(after.decisions[0].reason).toBe('Outside what we want this year');
    expect(JSON.stringify(after)).not.toContain(summary);
  });

  it('records what was done, by whom, when and why, newest first', async () => {
    const s = await prepare('ainsley');
    const reason = 'A steady shop with no claims';
    await decide('leon', s, { action: 'quote', premium: 21_000, reason });
    const find = async (q: string) =>
      (await call('imran', 'GET', `records?q=${encodeURIComponent(q)}`)).body as RecordEntry[];
    const entries = await find(s.ref);
    expect(entries.find(({ why }) => why === reason)).toMatchObject({
      action: 'Decided to quote',
      actor: 'Leon Fisk',
      why: reason,
      file: { id: s.id, ref: s.ref, insuredName: 'Ainsley Fabrics' },
    });
    expect(entries.at(-1)?.action).toBe('Submission received');
    expect(entries.map(({ seq }) => seq)).toEqual(
      entries.map(({ seq }) => seq).toSorted((a, b) => b - a),
    );
    expect((await find('leon fisk')).every(({ actor }) => actor.includes('Leon Fisk'))).toBe(true);
    expect(await find('no such thing')).toEqual([]);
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
    for (const p of [
      'submissions',
      'submissions/all',
      'records',
      'rules',
      'samples',
      'records/check',
    ])
      expect((await call(null, 'GET', p)).status, p).toBe(401);
    const forged = await fetch(`${base}/api/submissions`, {
      headers: { cookie: `tarnfield_session=helen.${Date.now() + 1e6}.abc` },
    });
    expect(forged.status).toBe(401);
  });
  it('gives each role only its own files, and everyone the whole list', async () => {
    const ids = {
      ama: (await prepare('larkspur')).id,
      leon: (await prepare('ainsley')).id,
      victor: (await prepare('stonebridge')).id,
      helen: (await prepare('ironwood')).id,
    };
    for (const [who, own] of Object.entries(ids)) {
      const { items, elsewhere } = (await call(who, 'GET', 'submissions')).body as QueueView;
      const all = (await call(who, 'GET', 'submissions/all')).body as QueueItem[];
      const listed = items.map(({ id }) => id);
      expect(Object.values(ids).filter((id) => listed.includes(id))).toEqual([own]);
      expect(new Set(items.map(({ desk }) => desk)).size).toBe(1);
      expect(all.map(({ id }) => id)).toEqual(expect.arrayContaining(Object.values(ids)));
      expect(items.length + elsewhere).toBe(all.filter(({ status }) => !isClosed(status)).length);
    }
    expect((await call('imran', 'GET', 'submissions')).body.items).toEqual([]);
    // A referral moves it to whoever was asked.
    const s = await get(ids.leon);
    await decide('leon', s, { action: 'refer', referTo: 'cuo' });
    const { items } = (await call('helen', 'GET', 'submissions')).body as QueueView;
    expect(items.map(({ id }) => id)).toContain(ids.leon);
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
      insuredValueLimits: { ...body.rules.insuredValueLimits, underwriter: 4_000_000 },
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

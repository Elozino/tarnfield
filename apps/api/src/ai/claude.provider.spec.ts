import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ClaudeProvider } from './claude.provider.js';

/** A stand-in for Claude's API, to check what we send and how we handle what comes back. */
let server: Server;
let replies: { status?: number; content?: unknown[]; stop_reason?: string }[];
let sent: any[];
beforeEach(async () => {
  sent = [];
  server = createServer((req, res) => {
    let body = '';
    req
      .on('data', (c) => (body += c))
      .on('end', () => {
        sent.push(JSON.parse(body));
        const r = replies.shift()!;
        res.writeHead(r.status ?? 200, {
          'content-type': 'application/json',
          'x-should-retry': 'false',
        });
        res.end(
          JSON.stringify(
            r.status
              ? { type: 'error', error: { type: 'x', message: 'secret text' } }
              : {
                  id: 'm',
                  type: 'message',
                  role: 'assistant',
                  model: 'claude-test',
                  stop_sequence: null,
                  stop_reason: 'end_turn',
                  usage: { input_tokens: 10, output_tokens: 5 },
                  ...r,
                },
          ),
        );
      });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  delete process.env.ANTHROPIC_BASE_URL;
  server.close();
});

const schema = z.object({ total: z.number() });
const model = () => new ClaudeProvider('test-key', 'claude-test');
const tool = {
  name: 'add_up',
  description: 'Adds',
  input: z.object({ numbers: z.array(z.number()) }),
  run: async ({ numbers }: any) => String(numbers.reduce((a: number, b: number) => a + b, 0)),
};
const use = (id: string, name: string, input: unknown) => ({
  stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id, name, input }],
});

describe('talking to Claude', () => {
  it('asks for a fixed form and reads it', async () => {
    replies = [{ content: [{ type: 'text', text: '{"total":3}' }] }];
    expect(await model().ask({ agent: 'A', system: 's', user: 'u', schema })).toMatchObject({
      data: { total: 3 },
      model: 'claude-test',
      usage: { inputTokens: 10 },
    });
    expect(sent[0].output_config.format.type).toBe('json_schema');
  });
  it('sends a scan as a file, ahead of the words about it', async () => {
    replies = [{ content: [{ type: 'text', text: '{"total":3}' }] }];
    await model().ask({ agent: 'A', system: 's', user: 'u', schema, pdf: Buffer.from('%PDF-') });
    expect(sent[0].messages[0].content).toEqual([
      {
        type: 'document',
        source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERi0=' },
      },
      { type: 'text', text: 'u' },
    ]);
  });
  it('lets the agent use tools, corrects a bad finish, and keeps the steps', async () => {
    replies = [
      use('1', 'add_up', { numbers: [1, 2] }),
      use('2', 'finish', { total: 'three' }),
      use('3', 'finish', { total: 3 }),
    ];
    const a = await model().ask({
      agent: 'A',
      system: 's',
      user: 'u',
      schema,
      tools: [tool as never],
    });
    expect(a).toMatchObject({
      data: { total: 3 },
      usage: { inputTokens: 30 },
      steps: [{ tool: 'add_up' }],
    });
    expect(sent[1].messages.at(-1).content[0]).toMatchObject({ tool_use_id: '1', content: '3' });
    expect(sent[2].messages.at(-1).content[0].is_error).toBe(true);
  });
  it('gives up on an agent that never finishes', async () => {
    replies = Array.from({ length: 8 }, () => use('1', 'add_up', { numbers: [1] }));
    await expect(
      model().ask({ agent: 'A', system: 's', user: 'u', schema, tools: [tool as never] }),
    ).rejects.toMatchObject({ retryable: true });
  });
  it.each([
    [529, true],
    [429, true],
    [401, false],
    [400, false],
  ])('a %d error: retry is %s, and its text is not kept', async (status, retryable) => {
    replies = [{ status }, { status }, { status }];
    const error = await model()
      .ask({ agent: 'A', system: 's', user: 'u', schema })
      .catch((e) => e);
    expect(error).toMatchObject({ retryable });
    expect(error.message).not.toContain('secret');
  });
  it.each([
    ['max_tokens', true],
    ['refusal', false],
  ])('handles %s', async (stop_reason, retryable) => {
    replies = [{ stop_reason, content: [] }];
    await expect(model().ask({ agent: 'A', system: 's', user: 'u', schema })).rejects.toMatchObject(
      { retryable },
    );
  });
  it('says so plainly when there is no key', async () => {
    await expect(
      new ClaudeProvider(undefined, 'x').ask({ agent: 'A', system: 's', user: 'u', schema }),
    ).rejects.toThrow(/No Claude API key/);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, FAILURE } from './api';

const answerWith = (answer: () => Promise<Response>) => vi.stubGlobal('fetch', vi.fn(answer));
const failure = (request: Promise<unknown>) =>
  request.then(
    () => null,
    (error: unknown) => (error instanceof ApiError ? error : null),
  );
const dropped = () => Promise.reject(new TypeError('Failed to fetch'));

describe('api', () => {
  beforeEach(() => vi.stubGlobal('navigator', { onLine: true }));
  afterEach(() => vi.unstubAllGlobals());

  it('says the server cannot be reached when a read gets no answer', async () => {
    answerWith(dropped);
    expect(await failure(api.get('rules'))).toMatchObject({
      message: FAILURE.unreachable,
      status: 0,
      isRefusal: false,
    });
  });
  it('does not claim a change failed when its answer was lost', async () => {
    answerWith(dropped);
    expect((await failure(api.post('submissions')))?.message).toBe(FAILURE.unconfirmed);
  });
  it('sends no changes while offline', async () => {
    answerWith(dropped);
    vi.stubGlobal('navigator', { onLine: false });
    expect((await failure(api.post('submissions')))?.message).toBe(FAILURE.offline);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('gives every request a time limit', async () => {
    answerWith(() => Promise.resolve(Response.json([])));
    await api.get('rules');
    expect(vi.mocked(fetch).mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });
  it('explains a server that is starting', async () => {
    answerWith(() => Promise.resolve(new Response('<html>', { status: 502 })));
    expect((await failure(api.get('rules')))?.message).toBe(FAILURE.unavailable);
  });
  it('does not take a page for data', async () => {
    const headers = { 'content-type': 'text/html' };
    answerWith(() => Promise.resolve(new Response('<html>', { headers })));
    expect((await failure(api.get('rules')))?.message).toBe(FAILURE.unreachable);
  });
  it('accepts a change that has no answer to read', async () => {
    answerWith(() => Promise.resolve(new Response(null, { status: 204 })));
    expect(await failure(api.delete('session'))).toBeNull();
  });
  it('passes on the server’s own words for a refusal', async () => {
    const message = 'There is no such submission.';
    answerWith(() => Promise.resolve(Response.json({ message }, { status: 404 })));
    expect(await failure(api.get('submissions/x'))).toMatchObject({ message, isRefusal: true });
  });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wikimedia } from '../src/adapters/wikimedia.js';
import { MAX_RETRIES, createHttp, parseRetryAfterMs } from '../src/http.js';
import type { Context, InspirationItem } from '../src/types.js';
import { SourceError } from '../src/types.js';
import { fakeNet, fixture, makeCtx, type FakeNet, type Reply } from './helpers.js';

const WIKI = 'https://commons.wikimedia.org/w/api.php';

/** Answers from a list, one per call; the last one repeats. */
function sequence(replies: Reply[]): FakeNet {
  let i = 0;
  return fakeNet({ 'https://a.test/': () => replies[Math.min(i++, replies.length - 1)]! });
}

function clientWithSleeps(net: FakeNet) {
  const sleeps: number[] = [];
  const http = createHttp({
    userAgent: 'ua',
    fetchImpl: net.fetchImpl,
    random: () => 0,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  return { http, sleeps };
}

test('retry: a 503 is retried with exponential backoff and the later 200 is returned', async () => {
  const net = sequence([{ status: 503, body: 'down' }, { status: 503, body: 'down' }, { body: '{"ok":true}' }]);
  const { http, sleeps } = clientWithSleeps(net);
  assert.deepEqual(await http.getJson('https://a.test/x'), { ok: true });
  assert.equal(net.calls.length, 3);
  assert.deepEqual(sleeps, [500, 1000]);
});

test('retry: Retry-After in seconds is honored when it is short', async () => {
  const net = sequence([{ status: 429, body: 'slow', headers: { 'retry-after': '3' } }, { body: '{}' }]);
  const { http, sleeps } = clientWithSleeps(net);
  await http.getJson('https://a.test/x');
  assert.deepEqual(sleeps, [3000]);
});

test('retry: a Retry-After beyond the cap is not waited for and goes straight to the caller', async () => {
  const net = sequence([{ status: 429, body: 'slow', headers: { 'retry-after': '77' } }]);
  const { http, sleeps } = clientWithSleeps(net);
  await assert.rejects(http.getJson('https://a.test/x'), (err: unknown) => err instanceof SourceError && err.status === 429 && err.transient && /Retry-After: 77/.test(err.message));
  assert.equal(net.calls.length, 1);
  assert.deepEqual(sleeps, []);
});

test('retry: exhausted retries give a SourceError with the temporarily-unavailable hint', async () => {
  const net = sequence([{ status: 502, body: 'bad gateway' }]);
  const { http, sleeps } = clientWithSleeps(net);
  await assert.rejects(http.getJson('https://a.test/x'), (err: unknown) => err instanceof SourceError && err.transient && /HTTP 502/.test(err.message) && /temporarily unavailable/.test(err.message));
  assert.equal(net.calls.length, MAX_RETRIES + 1);
  assert.equal(sleeps.length, MAX_RETRIES);
});

test('retry: client errors and plain 500 are not retried and not marked transient', async () => {
  for (const status of [400, 401, 403, 404, 500]) {
    const net = sequence([{ status, body: 'no' }]);
    const { http } = clientWithSleeps(net);
    await assert.rejects(http.getJson('https://a.test/x'), (err: unknown) => err instanceof SourceError && !err.transient && err.status === status);
    assert.equal(net.calls.length, 1, String(status));
  }
});

test('retry: jitter is added to the wait', async () => {
  const net = sequence([{ status: 503, body: 'x' }, { body: '{}' }]);
  const sleeps: number[] = [];
  const http = createHttp({ userAgent: 'ua', fetchImpl: net.fetchImpl, random: () => 0.5, sleep: async (ms) => void sleeps.push(ms) });
  await http.getJson('https://a.test/x');
  assert.deepEqual(sleeps, [625]);
});

test('retry: POST requests are retried too', async () => {
  const net = sequence([{ status: 503, body: 'x' }, { body: '{"ok":1}' }]);
  const { http } = clientWithSleeps(net);
  assert.deepEqual(await http.postJson('https://a.test/x', { q: 1 }), { ok: 1 });
  assert.equal(net.calls.length, 2);
});

test('retry: a busy body (isBusy) is retried and never cached', async () => {
  const net = sequence([{ body: '{"busy":true}' }, { body: '{"busy":true}' }, { body: '{"busy":true}' }, { body: '{"fine":true}' }]);
  const { http } = clientWithSleeps(net);
  const isBusy = (t: string) => t.includes('busy');
  await http.getJson('https://a.test/x', { isBusy });
  assert.equal(net.calls.length, 3);
  // The busy answer was not cached: the next call goes to the network and gets the good answer.
  assert.deepEqual(await http.getJson('https://a.test/x', { isBusy }), { fine: true });
  assert.equal(net.calls.length, 4);
});

test('retry: parseRetryAfterMs reads seconds and HTTP dates', () => {
  assert.equal(parseRetryAfterMs('5', 0), 5000);
  assert.equal(parseRetryAfterMs(undefined, 0), undefined);
  assert.equal(parseRetryAfterMs('soon', 0), undefined);
  const at = Date.parse('Wed, 21 Oct 2026 07:28:00 GMT');
  assert.equal(parseRetryAfterMs('Wed, 21 Oct 2026 07:28:00 GMT', at - 4000), 4000);
  assert.equal(parseRetryAfterMs('Wed, 21 Oct 2026 07:28:00 GMT', at + 4000), 0);
});

function wikiCtx(net: FakeNet): { ctx: Context; sleeps: number[] } {
  const sleeps: number[] = [];
  const ctx: Context = { ...makeCtx({}, net), http: createHttp({ userAgent: 't', fetchImpl: net.fetchImpl, random: () => 0, sleep: async (ms) => void sleeps.push(ms) }) };
  return { ctx, sleeps };
}
const search = (ctx: Context): Promise<InspirationItem[]> => wikimedia.search!({ query: 'sunset', kind: 'images', limit: 3 }, ctx);

test('wikimedia: cirrussearch-too-busy-error (HTTP 200) is retried and the next good answer is mapped', async () => {
  let n = 0;
  const net = fakeNet({ [WIKI]: () => ({ body: n++ === 0 ? fixture('wikimedia-busy.json') : fixture('wikimedia-search.json') }) });
  const { ctx, sleeps } = wikiCtx(net);
  const items = await search(ctx);
  assert.ok(items.length > 0);
  assert.equal(net.calls.length, 2);
  assert.ok(sleeps.includes(500), 'one backoff wait before the retry');
});

test('wikimedia: a search that stays busy is a transient SourceError with a clear message', async () => {
  const net = fakeNet({ [WIKI]: { body: fixture('wikimedia-busy.json') } });
  const { ctx } = wikiCtx(net);
  await assert.rejects(search(ctx), (err: unknown) => err instanceof SourceError && err.transient && /busy \(cirrussearch-too-busy-error\)/.test(err.message) && /temporarily unavailable/.test(err.message));
  assert.equal(net.calls.length, MAX_RETRIES + 1);
});

test('wikimedia: maxlag is transient too, other API errors are not', async () => {
  const lag = fakeNet({ [WIKI]: { body: '{"error":{"code":"maxlag","info":"Waiting for a database server: 6 seconds lagged."}}' } });
  await assert.rejects(search(wikiCtx(lag).ctx), (err: unknown) => err instanceof SourceError && err.transient && /maxlag/.test(err.message));
  const bad = fakeNet({ [WIKI]: { body: '{"error":{"code":"badvalue","info":"Unrecognized value for parameter"}}' } });
  await assert.rejects(search(wikiCtx(bad).ctx), (err: unknown) => err instanceof SourceError && !err.transient && /badvalue/.test(err.message));
  assert.equal(bad.calls.length, 1);
});

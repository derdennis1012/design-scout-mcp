import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHttp } from '../src/http.js';
import { fakeNet } from './helpers.js';

test('responses are cached in memory for a short time only', async () => {
  const net = fakeNet({ 'https://a.test/x': { body: '{"n":1}' } });
  let t = 0;
  const http = createHttp({ userAgent: 'ua', fetchImpl: net.fetchImpl, now: () => t });
  await http.getJson('https://a.test/x');
  await http.getJson('https://a.test/x');
  assert.equal(net.calls.length, 1);
  t += 4 * 60 * 1000;
  await http.getJson('https://a.test/x');
  assert.equal(net.calls.length, 2);
});

test('requests carry the honest user agent', async () => {
  const net = fakeNet({ 'https://a.test/x': { body: '{}' } });
  await createHttp({ userAgent: 'design-scout-mcp/1 (+https://x)', fetchImpl: net.fetchImpl }).getJson('https://a.test/x');
  assert.equal(net.calls[0]?.headers['user-agent'], 'design-scout-mcp/1 (+https://x)');
});

test('throttle spaces out requests to the same host', async () => {
  const net = fakeNet({ 'https://a.test/': { body: 'x' } });
  let t = 1000;
  const sleeps: number[] = [];
  const http = createHttp({
    userAgent: 'ua',
    fetchImpl: net.fetchImpl,
    now: () => t,
    sleep: async (ms) => {
      sleeps.push(ms);
      t += ms;
    },
  });
  await http.getText('https://a.test/1', { minIntervalMs: 2000, cache: false });
  await http.getText('https://a.test/2', { minIntervalMs: 2000, cache: false });
  assert.deepEqual(sleeps, [2000]);
});

test('robots.txt is fetched once and disallowed paths are not requested', async () => {
  const net = fakeNet({
    'https://a.test/robots.txt': { body: 'User-agent: *\nDisallow: /private\n' },
    'https://a.test/': { body: 'ok' },
  });
  const http = createHttp({ userAgent: 'ua', fetchImpl: net.fetchImpl, sleep: async () => undefined });
  await http.getText('https://a.test/public', { respectRobots: true });
  await assert.rejects(http.getText('https://a.test/private/x', { respectRobots: true }), /disallows/);
  assert.equal(net.calls.filter((c) => c.url.endsWith('/robots.txt')).length, 1);
  assert.equal(net.calls.some((c) => c.url.includes('/private')), false);
});

test('HTTP errors become source errors with the status', async () => {
  const net = fakeNet({ 'https://a.test/x': { status: 401, body: 'nope' } });
  await assert.rejects(createHttp({ userAgent: 'ua', fetchImpl: net.fetchImpl }).getJson('https://a.test/x'), /HTTP 401/);
});

test('throttle keeps the full interval when a timer fires early', async () => {
  // Node timers run off a cached loop time and can fire a few ms early after busy work.
  let t = 1000;
  const starts: number[] = [];
  const fetchImpl = (async () => {
    starts.push(t);
    return new Response('x');
  }) as typeof fetch;
  const http = createHttp({
    userAgent: 'ua',
    fetchImpl,
    now: () => t,
    sleep: async (ms) => {
      t += ms > 100 ? ms - 40 : ms;
    },
  });
  for (const n of [1, 2, 3]) await http.getText(`https://a.test/${n}`, { minIntervalMs: 1500, cache: false });
  const gaps = starts.slice(1).map((s, i) => s - (starts[i] as number));
  assert.equal(gaps.length, 2);
  assert.ok(gaps.every((g) => g >= 1500), `gaps were ${gaps.join(', ')} ms`);
});

test('the cache is capped by size and drops the oldest responses first', async () => {
  const net = fakeNet({ 'https://a.test/': { body: 'x'.repeat(400) } });
  const http = createHttp({ userAgent: 'ua', fetchImpl: net.fetchImpl, maxCacheBytes: 1000 });
  await http.getText('https://a.test/1');
  await http.getText('https://a.test/2');
  await http.getText('https://a.test/3');
  assert.equal(net.calls.length, 3);
  await http.getText('https://a.test/3');
  assert.equal(net.calls.length, 3, 'the newest stays cached');
  await http.getText('https://a.test/1');
  assert.equal(net.calls.length, 4, 'the oldest was evicted to stay under the cap');
  const tiny = createHttp({ userAgent: 'ua', fetchImpl: net.fetchImpl, maxCacheBytes: 100 });
  await tiny.getText('https://a.test/9');
  await tiny.getText('https://a.test/9');
  assert.equal(net.calls.length, 6, 'a response larger than the whole cache is not kept');
});

test('Lru keeps the most recently used entries only', async () => {
  const { Lru } = await import('../src/lru.js');
  const lru = new Lru<string, number>(3);
  for (const [i, k] of ['a', 'b', 'c'].entries()) lru.set(k, i);
  assert.equal(lru.get('a'), 0, 'reading refreshes a');
  lru.set('d', 3);
  assert.equal(lru.get('b'), undefined, 'b was the least recently used');
  assert.deepEqual([lru.get('a'), lru.get('c'), lru.get('d')], [0, 2, 3]);
  assert.equal(lru.size, 3);
});

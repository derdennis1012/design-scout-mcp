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

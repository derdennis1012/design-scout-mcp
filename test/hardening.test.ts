import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { trackUnsplashDownload } from '../src/adapters/unsplash.js';
import { createHttp } from '../src/http.js';
import { connectRemote } from '../src/remote.js';
import { fanOut } from '../src/registry.js';
import { componentgallery } from '../src/adapters/componentgallery.js';
import { loadConfig } from '../src/config.js';
import type { InspirationItem } from '../src/types.js';
import { evaluateContentSignals, redactSecrets, sanitizeItem } from '../src/util.js';
import { fakeNet, fakeRemote, fixture, makeCtx, stubAdapter } from './helpers.js';

const noSleep = async () => undefined;

test('redirects on the same host are followed and checked against robots.txt again', async () => {
  const net = fakeNet({
    'https://a.test/robots.txt': { body: 'User-agent: *\nDisallow: /private\n' },
    'https://a.test/old': { status: 301, body: '', headers: { location: '/new' } },
    'https://a.test/new': { body: 'hello' },
  });
  const http = createHttp({ userAgent: 'ua', fetchImpl: net.fetchImpl, sleep: noSleep });
  assert.equal((await http.getText('https://a.test/old', { respectRobots: true })).text, 'hello');

  const net2 = fakeNet({
    'https://a.test/robots.txt': { body: 'User-agent: *\nDisallow: /private\n' },
    'https://a.test/old': { status: 302, body: '', headers: { location: '/private/x' } },
    'https://a.test/private': { body: 'secret' },
  });
  const http2 = createHttp({ userAgent: 'ua', fetchImpl: net2.fetchImpl, sleep: noSleep });
  await assert.rejects(http2.getText('https://a.test/old', { respectRobots: true }), /disallows \/private/);
  assert.equal(net2.calls.some((c) => c.url.includes('/private')), false);
});

test('redirects to another host are refused, and so are redirect chains longer than 3 hops', async () => {
  const net = fakeNet({
    'https://a.test/x': { status: 302, body: '', headers: { location: 'https://evil.test/y' } },
    'https://evil.test/': { body: 'x' },
    'https://a.test/h0': { status: 302, body: '', headers: { location: '/h1' } },
    'https://a.test/h1': { status: 302, body: '', headers: { location: '/h2' } },
    'https://a.test/h2': { status: 302, body: '', headers: { location: '/h3' } },
    'https://a.test/h3': { status: 302, body: '', headers: { location: '/h4' } },
    'https://a.test/h4': { body: 'end' },
  });
  const http = createHttp({ userAgent: 'ua', fetchImpl: net.fetchImpl, sleep: noSleep });
  await assert.rejects(http.getText('https://a.test/x', { headers: { authorization: 'Bearer t' } }), /redirected to evil\.test/);
  assert.equal(net.calls.some((c) => c.url.startsWith('https://evil.test')), false);
  await assert.rejects(http.getText('https://a.test/h0'), /more than 3 times/);
});

test('every redirect hop is throttled again', async () => {
  const net = fakeNet({
    'https://a.test/robots.txt': { body: '' },
    'https://a.test/old': { status: 301, body: '', headers: { location: '/new' } },
    'https://a.test/new': { body: 'ok' },
  });
  let t = 0;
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
  await http.getText('https://a.test/old', { respectRobots: true, minIntervalMs: 1000, cache: false });
  assert.equal(sleeps.length, 2);
});

test('responses larger than the limit are rejected, by header and while streaming', async () => {
  const big = 'x'.repeat(5000);
  const net = fakeNet({
    'https://a.test/declared': { body: big, headers: { 'content-length': '5000' } },
    'https://a.test/streamed': { body: big },
    'https://a.test/small': { body: 'ok' },
  });
  const http = createHttp({ userAgent: 'ua', fetchImpl: net.fetchImpl, maxBytes: 1000 });
  await assert.rejects(http.getText('https://a.test/declared'), /larger than 1000/);
  await assert.rejects(http.getText('https://a.test/streamed'), /larger than 1000/);
  assert.equal((await http.getText('https://a.test/small')).text, 'ok');
});

test('robots.txt server errors and network errors stop the request with the host named', async () => {
  const net = fakeNet({ 'https://a.test/robots.txt': { status: 503, body: '' }, 'https://a.test/page': { body: 'x' } });
  const http = createHttp({ userAgent: 'ua', fetchImpl: net.fetchImpl, sleep: noSleep });
  await assert.rejects(http.getText('https://a.test/page', { respectRobots: true }), /robots\.txt of a\.test is unavailable \(HTTP 503\)/);
  assert.equal(net.calls.some((c) => c.url.endsWith('/page')), false);

  const failing = createHttp({
    userAgent: 'ua',
    fetchImpl: (async () => {
      throw new Error('ECONNRESET');
    }) as typeof fetch,
    sleep: noSleep,
  });
  await assert.rejects(failing.getText('https://b.test/page', { respectRobots: true }), /request to b\.test failed: ECONNRESET/);
});

test('a source that exceeds its time budget is reported as timeout', async () => {
  const slow = stubAdapter('slow', { search: () => new Promise<InspirationItem[]>(() => undefined) });
  const res = await fanOut({ query: 'x', kind: 'websites', limit: 3 }, makeCtx({}, fakeNet({})), undefined, [slow], 30);
  assert.equal(res.sources.slow?.ok, false);
  assert.match(res.sources.slow?.error ?? '', /^slow timed out after 30 ms \(.*rate limiter/);
});

test('remote MCP connect times out on a server that never answers', async () => {
  const hang = createHttpServer(() => undefined);
  await new Promise<void>((r) => hang.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${(hang.address() as AddressInfo).port}/mcp`;
    const started = Date.now();
    await assert.rejects(connectRemote('0', 200)(url, 'tok'), /could not connect/);
    assert.ok(Date.now() - started < 5000);
  } finally {
    hang.closeAllConnections();
    await new Promise((r) => hang.close(r));
  }
});

test('configured tokens never show up in results or error messages', async () => {
  const secret = 'sk-live-very-secret-1234';
  const bad = stubAdapter('leaky', {
    search: async () => {
      throw new Error(`upstream said: bad key ${secret}`);
    },
  });
  const ctx = makeCtx({ UNSPLASH_ACCESS_KEY: secret, REFERO_TOKEN: 'refero-token-9876' }, fakeNet({}));
  const res = await fanOut({ query: 'x', kind: 'websites', limit: 3 }, ctx, undefined, [bad]);
  assert.ok(!JSON.stringify(res).includes(secret));
  assert.match(res.sources.leaky!.error!, /\[redacted\]/);
  assert.equal(redactSecrets('a refero-token-9876 b', loadConfig({ REFERO_TOKEN: 'refero-token-9876' } as NodeJS.ProcessEnv)), 'a [redacted] b');
});

test('a successful Unsplash search result does not contain the access key', async () => {
  const { unsplash } = await import('../src/adapters/unsplash.js');
  const net = fakeNet({ 'https://api.unsplash.com/search/photos': { body: fixture('unsplash-search.json') } });
  const items = await unsplash.search!({ query: 'x', kind: 'images', limit: 5 }, makeCtx({ UNSPLASH_ACCESS_KEY: 'key-abcdef-1' }, net));
  assert.ok(!JSON.stringify(items).includes('key-abcdef-1'));
});

test('Unsplash tracking uses links.download_location and enforces the api.unsplash.com host', async () => {
  const net = fakeNet({
    'https://api.unsplash.com/photos/abc/download?ixid=1': { body: '{}' },
    'https://api.unsplash.com/photos/abc': {
      body: JSON.stringify({ links: { download_location: 'https://api.unsplash.com/photos/abc/download?ixid=1' } }),
    },
    'https://evil.test/': { body: '{}' },
  });
  const ctx = makeCtx({ UNSPLASH_ACCESS_KEY: 'k' }, net);
  await trackUnsplashDownload('abc', ctx);
  assert.equal(net.calls.at(-1)!.url, 'https://api.unsplash.com/photos/abc/download?ixid=1');
  assert.equal(net.calls.at(-1)!.headers.authorization, 'Client-ID k');
  await assert.rejects(trackUnsplashDownload('abc', ctx, 'https://evil.test/download'), /api\.unsplash\.com/);
  await assert.rejects(trackUnsplashDownload('abc', ctx, 'http://api.unsplash.com/x'), /api\.unsplash\.com/);
  assert.equal(net.calls.some((c) => c.url.startsWith('https://evil.test')), false);
});

test('content signals come from robots.txt and a prohibition stops the source', async () => {
  assert.equal(evaluateContentSignals('x.test', { search: 'yes', 'ai-train': 'no', use: 'reference' }), 'Content-Signal: search=yes, ai-train=no, use=reference');
  assert.equal(evaluateContentSignals('x.test', undefined), '');
  assert.throws(() => evaluateContentSignals('x.test', { search: 'no' }), /search=no/);
  assert.throws(() => evaluateContentSignals('x.test', { 'ai-input': 'no' }), /ai-input=no/);

  const index = fixture('componentgallery-index.html');
  const page = fixture('componentgallery-datepicker.html');
  const ok = fakeNet({
    'https://component.gallery/robots.txt': { body: 'User-agent: *\nContent-Signal: search=yes,ai-train=no,use=reference\nAllow: /\n' },
    'https://component.gallery/components/datepicker/': { body: page },
    'https://component.gallery/components/': { body: index },
  });
  const items = await componentgallery.search!({ query: 'date picker', kind: 'components', limit: 3 }, makeCtx({}, ok));
  assert.match(items[0]!.attribution, /Content-Signal: search=yes, ai-train=no, use=reference/);

  const denied = fakeNet({
    'https://component.gallery/robots.txt': { body: 'User-agent: *\nContent-Signal: search=yes,ai-input=no\nAllow: /\n' },
    'https://component.gallery/components/': { body: index },
  });
  await assert.rejects(componentgallery.search!({ query: 'date picker', kind: 'components', limit: 3 }, makeCtx({}, denied)), /ai-input=no/);
  assert.equal(denied.calls.some((c) => c.url.includes('/datepicker')), false);
});

test('only http(s) URLs are passed on', () => {
  const base: InspirationItem = { source: 's', kind: 'websites', title: 't', url: 'https://ok.test/', attribution: 'a', tags: [] };
  assert.equal(sanitizeItem({ ...base, url: 'javascript:alert(1)' }), undefined);
  assert.equal(sanitizeItem({ ...base, url: 'data:text/html,x' }), undefined);
  const item = sanitizeItem({
    ...base,
    image_url: 'javascript:x',
    thumbnail_url: 'https://img.test/a.png',
    extra: { live_site: 'file:///etc/passwd', nested: { u: 'data:x', ok: 'https://ok.test/' }, text: 'Login: step 1' },
  })!;
  assert.equal(item.image_url, undefined);
  assert.equal(item.thumbnail_url, 'https://img.test/a.png');
  assert.deepEqual(item.extra, { nested: { ok: 'https://ok.test/' }, text: 'Login: step 1' });
});

test('redaction skips short values and also catches the URL-encoded form of secrets', () => {
  const env = (o: Record<string, string>) => loadConfig(o as NodeJS.ProcessEnv);
  assert.equal(redactSecrets('The access token is invalid', env({ UNSPLASH_ACCESS_KEY: 'invalid' })), 'The access token is invalid');
  const secret = 'abc/def+ghi=jkl mno';
  const cfg = env({ PEXELS_API_KEY: secret });
  assert.equal(redactSecrets(`url ?key=${encodeURIComponent(secret)} and ${secret}`, cfg), 'url ?key=[redacted] and [redacted]');
  assert.equal(redactSecrets('exactly8', env({ ARENA_TOKEN: 'exactly8' })), '[redacted]');
});

test('ids that go into a URL path must be plain ids, and the Unsplash download call only reaches /photos/<id>/download', async () => {
  const { arenaChannelContents } = await import('../src/adapters/arena.js');
  const { unsplash } = await import('../src/adapters/unsplash.js');
  const net = fakeNet({ 'https://api.unsplash.com/': { body: '{"links":{"download_location":"https://api.unsplash.com/photos/abc/download?ixid=1"}}' }, 'https://api.are.na/': { body: '{"data":[]}' } });
  const ctx = makeCtx({ UNSPLASH_ACCESS_KEY: 'unsplash-key-0123456789' }, net);
  const longId = 'a'.repeat(65);
  for (const id of ['../me', 'a/b', 'a?x=1', 'a b', 'a%2Fb', longId, '']) {
    await assert.rejects(unsplash.getItem!(id, ctx), /id/i, `unsplash ${id}`);
    await assert.rejects(trackUnsplashDownload(id, ctx), /id/i, `track ${id}`);
    await assert.rejects(arenaChannelContents(id, 5, ctx), /slug|id/i, `arena ${id}`);
  }
  for (const location of ['https://api.unsplash.com/me', 'https://api.unsplash.com/photos/abc', 'https://api.unsplash.com/photos/../me/download', 'https://api.unsplash.com/photos/a/b/download', 'https://api.unsplash.com/users/abc/download']) {
    await assert.rejects(trackUnsplashDownload('abc', ctx, location), /download_location/, location);
  }
  assert.equal(net.calls.length, 0, 'nothing was requested');
  await trackUnsplashDownload('abc', ctx, 'https://api.unsplash.com/photos/abc/download?ixid=1');
  assert.equal(net.calls.length, 1);
});

test('third-party code is marked unverified, capped in total and titles are capped everywhere', async () => {
  const { getShadcnComponent, mapForeignItem } = await import('../src/adapters/shadcn.js');
  const { mapRemoteAnswer } = await import('../src/remote-map.js');
  const { THIRD_PARTY_NOTICE } = await import('../src/registry.js');
  const { refero } = await import('../src/adapters/refero.js');
  const open = (host: string) => ({ [`https://${host}/robots.txt`]: { body: 'User-agent: *\nAllow: /\n' } });
  const big = { name: 'huge', files: [1, 2, 3].map((n) => ({ path: `f${n}.tsx`, content: 'x'.repeat(120_000) })) };
  const net = fakeNet({
    ...open('ui.shadcn.com'),
    ...open('good.example'),
    'https://ui.shadcn.com/r/registries.json': { body: JSON.stringify([{ name: '@good', url: 'https://good.example/r/{name}.json' }]) },
    'https://good.example/r/huge.json': { body: JSON.stringify(big) },
    'https://ui.shadcn.com/r/styles/new-york-v4/huge.json': { body: JSON.stringify(big) },
  });
  const ctx = makeCtx({}, net);
  const foreign = await getShadcnComponent('huge', '@good', ctx);
  assert.equal(foreign.trust, 'unverified-third-party-code');
  assert.match(foreign.review ?? '', /review before installing/i);
  assert.equal(foreign.truncated, true);
  assert.ok(foreign.files.reduce((n, f) => n + f.content.length, 0) <= 200_000);
  const own = await getShadcnComponent('huge', undefined, ctx);
  assert.equal(own.trust, 'first-party-registry');
  assert.equal(own.review, undefined);
  assert.equal(own.truncated, true, 'the cap applies to every registry');
  const longTitle = 'T'.repeat(500);
  const entry = { name: '@good', url: 'https://good.example/r/{name}.json' };
  assert.ok(mapForeignItem(entry, { name: 'card', title: longTitle })!.title.length <= 200);
  const remote = mapRemoteAnswer({ body: [{ title: longTitle, url: 'https://x.example/a' }], text: '' }, { source: 's', kind: 'websites', attribution: 'a' });
  assert.ok(remote[0]!.title.length <= 200);
  assert.ok(sanitizeItem({ source: 's', kind: 'websites', title: longTitle, url: 'https://x.example', attribution: 'a', tags: Array(50).fill('t'.repeat(300)) })!.title.length <= 200);
  assert.ok(sanitizeItem({ source: 's', kind: 'websites', title: 't', url: 'https://x.example', attribution: 'a', tags: Array(50).fill('t'.repeat(300)) })!.tags.length <= 20);
  assert.match(THIRD_PARTY_NOTICE, /code, dependencies, install commands and error texts/);
  const screen = { uuid: '20c61554-3c93-4848-aeb1-e3c1ba62d99d', filler: 'y'.repeat(100_000) };
  const fake = fakeRemote({ refero_get_screen: () => ({ text: JSON.stringify(screen) }) });
  const item = (await refero.getItem!(screen.uuid, makeCtx({ REFERO_TOKEN: 'refero-token-0123456789' }, fakeNet({}), fake.remote), { type: 'screen' })) as { extra: { detail: unknown } };
  assert.ok(JSON.stringify(item.extra.detail).length <= 20_500, 'detail is capped');
});

test('the SDK floor is at least 1.32.2', async () => {
  const { readFileSync } = await import('node:fs');
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };
  const [major, minor, patch] = (pkg.dependencies['@modelcontextprotocol/sdk'] ?? '').replace(/^\D+/, '').split('.').map(Number) as [number, number, number];
  assert.ok(major > 1 || (major === 1 && (minor > 32 || (minor === 32 && patch >= 2))), String(pkg.dependencies['@modelcontextprotocol/sdk']));
});

test('the remote MCP client does not follow a redirect to another host and never sends the token there', async () => {
  const seen: Array<{ url?: string; authorization?: string }> = [];
  const target = createHttpServer((req, res) => {
    seen.push({ url: req.url, authorization: req.headers.authorization });
    res.statusCode = 200;
    res.end('{}');
  });
  await new Promise<void>((r) => target.listen(0, '127.0.0.1', r));
  const targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}/mcp`;
  const origin = createHttpServer((_req, res) => {
    res.statusCode = 307;
    res.setHeader('location', targetUrl);
    res.end();
  });
  await new Promise<void>((r) => origin.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${(origin.address() as AddressInfo).port}/mcp`;
    await assert.rejects(connectRemote('0', 2000)(url, 'secret-token-0123456789'), /could not connect.*redirect/i);
    assert.deepEqual(seen, [], 'the redirect target received nothing');
  } finally {
    target.closeAllConnections();
    origin.closeAllConnections();
    await Promise.all([new Promise((r) => target.close(r)), new Promise((r) => origin.close(r))]);
  }
});

test('remote answers are cut to a fixed size after they arrive', async () => {
  const { limitRemoteText, MAX_REMOTE_TEXT_CHARS } = await import('../src/remote.js');
  assert.equal(limitRemoteText('abc'), 'abc');
  assert.equal(limitRemoteText('x'.repeat(MAX_REMOTE_TEXT_CHARS + 10)).length, MAX_REMOTE_TEXT_CHARS);
});

test('a source that times out gets its request aborted', async () => {
  let seen: AbortSignal | null | undefined;
  const net = {
    fetchImpl: ((_url: string, init?: RequestInit) => {
      seen = init?.signal;
      return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    }) as unknown as typeof fetch,
    calls: [],
  };
  const ctx = makeCtx({}, net);
  const slow = stubAdapter('slow', {
    search: async (_p, c) => {
      await c.http.getJson('https://slow.test/x');
      return [];
    },
  });
  const res = await fanOut({ query: 'q', kind: 'websites', limit: 5 }, ctx, undefined, [slow], 30);
  assert.equal(res.sources.slow?.ok, false);
  assert.match(res.sources.slow?.error ?? '', /timed out/);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(seen?.aborted, true);
});

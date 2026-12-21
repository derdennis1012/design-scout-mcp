import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aceternity } from '../src/adapters/aceternity.js';
import { colormind } from '../src/adapters/colormind.js';
import { designsystems } from '../src/adapters/designsystems.js';
import { figma } from '../src/adapters/figma.js';
import { fontshare } from '../src/adapters/fontshare.js';
import { fontsource } from '../src/adapters/fontsource.js';
import { googlefonts } from '../src/adapters/googlefonts.js';
import { iconify } from '../src/adapters/iconify.js';
import { lospec } from '../src/adapters/lospec.js';
import { magicui } from '../src/adapters/magicui.js';
import { artic } from '../src/adapters/artic.js';
import { clevelandart } from '../src/adapters/clevelandart.js';
import { met } from '../src/adapters/met.js';
import { nasa } from '../src/adapters/nasa.js';
import { rijksmuseum } from '../src/adapters/rijksmuseum.js';
import { openmoji } from '../src/adapters/openmoji.js';
import { polyhaven } from '../src/adapters/polyhaven.js';
import { svgl } from '../src/adapters/svgl.js';
import { openverse } from '../src/adapters/openverse.js';
import { pexels } from '../src/adapters/pexels.js';
import { pixabay } from '../src/adapters/pixabay.js';
import { shadcn } from '../src/adapters/shadcn.js';
import { wikimedia } from '../src/adapters/wikimedia.js';
import { createHttp } from '../src/http.js';
import { SourceError, type Adapter, type Context, type Kind } from '../src/types.js';
import { makeCtx, fakeNet } from './helpers.js';

interface Case {
  adapter: Adapter;
  kind: Kind;
  env?: Record<string, string>;
}

/** Every adapter that talks to a plain HTTP API, with whatever configuration it needs. */
const CASES: Case[] = [
  { adapter: iconify, kind: 'icons' },
  { adapter: fontsource, kind: 'fonts' },
  { adapter: googlefonts, kind: 'fonts' },
  { adapter: fontshare, kind: 'fonts' },
  { adapter: openverse, kind: 'images' },
  { adapter: wikimedia, kind: 'images' },
  { adapter: shadcn, kind: 'code-components' },
  { adapter: magicui, kind: 'code-components' },
  { adapter: aceternity, kind: 'code-components' },
  { adapter: designsystems, kind: 'design-systems' },
  { adapter: lospec, kind: 'palettes' },
  { adapter: colormind, kind: 'palettes', env: { DESIGN_SCOUT_ENABLE_COLORMIND: '1' } },
  { adapter: pexels, kind: 'images', env: { PEXELS_API_KEY: 'key-pexels-1' } },
  { adapter: pixabay, kind: 'images', env: { PIXABAY_API_KEY: 'key-pixabay-1' } },
  { adapter: figma, kind: 'components', env: { FIGMA_TOKEN: 'figma-token-1', FIGMA_TEAM_ID: '42' } },
  { adapter: artic, kind: 'images' },
  { adapter: met, kind: 'images' },
  { adapter: clevelandart, kind: 'images' },
  { adapter: nasa, kind: 'images' },
  { adapter: rijksmuseum, kind: 'images' },
  { adapter: polyhaven, kind: '3d-assets' },
  { adapter: svgl, kind: 'icons' },
  { adapter: openmoji, kind: 'emoji' },
];

const run = (c: Case, net: ReturnType<typeof fakeNet>) => c.adapter.search!({ query: 'test', kind: c.kind, limit: 5 }, makeCtx(c.env ?? {}, net));
const everything = (status: number, body: string, headers?: Record<string, string>) => fakeNet({ 'https://': { status, body, headers } });

for (const status of [401, 403]) {
  test(`${status} from the source is an error that names the status, for every adapter`, async () => {
    for (const c of CASES) {
      // Aceternity and others read robots.txt first; an error answer there means "no restrictions", the real request then fails.
      await assert.rejects(run(c, everything(status, 'denied')), (err: unknown) => err instanceof SourceError && new RegExp(`${status}`).test(err.message), c.adapter.id);
    }
  });
}

test('429 with Retry-After tells the caller how long to wait, for every adapter that uses getJson or the shared reply parser', async () => {
  for (const c of CASES) {
    if (c.adapter === designsystems) continue; // reports the first failing system, covered below
    await assert.rejects(
      run(c, everything(429, 'slow down', { 'retry-after': '77' })),
      (err: unknown) => err instanceof SourceError && err.status === 429 && /Retry-After: 77/.test(err.message) && err.retryAfter === '77',
      c.adapter.id,
    );
  }
  await assert.rejects(run({ adapter: designsystems, kind: 'design-systems' }, everything(429, 'x')), /HTTP 429/);
});

test('a request that times out or fails is a SourceError, not a hang', async () => {
  for (const c of CASES) {
    const failing = { fetchImpl: (async () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); }) as typeof fetch, calls: [] };
    await assert.rejects(run(c, failing), (err: unknown) => err instanceof SourceError && /failed: .*timeout/i.test(err.message), c.adapter.id);
  }
});

test('broken JSON in a 200 answer is reported as "not JSON"', async () => {
  for (const c of CASES) {
    if (c.adapter === designsystems) continue; // text format, covered in its own test
    await assert.rejects(run(c, everything(200, '<html>maintenance</html>')), (err: unknown) => err instanceof SourceError && /not JSON/.test(err.message), c.adapter.id);
  }
});

test('an empty but valid answer gives an empty result, not an error', async () => {
  const empty: Array<[Case, string]> = [
    [CASES[0]!, '{"icons":[],"total":0,"collections":{}}'],
    [CASES[1]!, '[]'],
    [CASES[3]!, '{"count":0,"fonts":[]}'],
    [CASES[4]!, '{"result_count":0,"results":[]}'],
    [CASES[7]!, '{"items":[]}'],
    [CASES[12]!, '{"photos":[]}'],
    [CASES[13]!, '{"total":0,"totalHits":0,"hits":[]}'],
    [CASES.find((c) => c.adapter === artic)!, '{"data":[]}'],
    [CASES.find((c) => c.adapter === met)!, '{"total":0,"objectIDs":null}'],
    [CASES.find((c) => c.adapter === clevelandart)!, '{"data":[]}'],
    [CASES.find((c) => c.adapter === nasa)!, '{"collection":{"items":[]}}'],
    [CASES.find((c) => c.adapter === rijksmuseum)!, '{"orderedItems":[]}'],
    [CASES.find((c) => c.adapter === svgl)!, '[]'],
  ];
  for (const [c, body] of empty) {
    const items = await run(c, fakeNet({ 'https://': { body } }));
    assert.deepEqual(items, [], c.adapter.id);
  }
});

test('http: Retry-After is kept on 429 answers of getText and getJson', async () => {
  const net = fakeNet({ 'https://a.test/': { status: 429, body: 'x', headers: { 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' } } });
  const http = createHttp({ userAgent: 't', fetchImpl: net.fetchImpl });
  assert.equal((await http.getText('https://a.test/x')).retryAfter, 'Wed, 21 Oct 2026 07:28:00 GMT');
  await assert.rejects(http.getJson('https://a.test/y'), /Retry-After: Wed, 21 Oct 2026/);
});

test('http: postJson sends a JSON body, is never cached and does not follow redirects', async () => {
  const seen: Array<{ method?: string; body?: unknown; type?: string }> = [];
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    seen.push({ method: init?.method, body: init?.body, type: (init?.headers as Record<string, string>)['content-type'] });
    return new Response('{"ok":true}', { status: 200 });
  }) as unknown as typeof fetch;
  const http = createHttp({ userAgent: 't', fetchImpl });
  assert.deepEqual(await http.postJson('https://a.test/api', { a: 1 }), { ok: true });
  await http.postJson('https://a.test/api', { a: 1 });
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[0], { method: 'POST', body: '{"a":1}', type: 'application/json' });
  const redirecting = createHttp({ userAgent: 't', fetchImpl: (async () => new Response('', { status: 307, headers: { location: 'https://a.test/other' } })) as typeof fetch });
  await assert.rejects(redirecting.postJson('https://a.test/api', {}), /answered a POST with a redirect/);
});

test('http: the per-request size limit can be raised, but never above 8 MB', async () => {
  const body = 'x'.repeat(3 * 1024 * 1024);
  const fetchImpl = (async () => new Response(body, { status: 200 })) as unknown as typeof fetch;
  const http = createHttp({ userAgent: 't', fetchImpl });
  await assert.rejects(http.getText('https://a.test/big'), /larger than 2097152/);
  assert.equal((await http.getText('https://a.test/big', { maxBytes: 4 * 1024 * 1024 })).text.length, body.length);
  await assert.rejects(createHttp({ userAgent: 't', fetchImpl: (async () => new Response('y'.repeat(9 * 1024 * 1024))) as unknown as typeof fetch }).getText('https://a.test/huge', { maxBytes: 100 * 1024 * 1024 }), /larger than 8388608/);
});

test('every adapter that is not configured says so instead of failing', () => {
  const ctx: Context = makeCtx({}, fakeNet({}));
  for (const c of CASES.filter((x) => x.env && x.adapter !== colormind)) assert.equal(c.adapter.status(ctx).state, 'disabled', c.adapter.id);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openverse } from '../src/adapters/openverse.js';
import { pexels } from '../src/adapters/pexels.js';
import { PIXABAY_CACHE_MS, pixabay } from '../src/adapters/pixabay.js';
import { wikimedia } from '../src/adapters/wikimedia.js';
import { createContext } from '../src/context.js';
import { createHttp } from '../src/http.js';
import { fanOut } from '../src/registry.js';
import type { Context, SearchParams } from '../src/types.js';
import { stripHtml } from '../src/util.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

const p = (query: string, limit = 10, extra: Partial<SearchParams> = {}): SearchParams => ({ query, kind: 'images', limit, ...extra });

test('openverse: maps the ready-made attribution, license fields and provider', async () => {
  const net = fakeNet({ 'https://api.openverse.org/v1/images/': { body: fixture('openverse-images.json') } });
  const items = await openverse.search!(p('sunset', 10, { commercial: true }), makeCtx({}, net));
  assert.equal(items.length, 4);
  const first = items[0]!;
  assert.match(first.url, /^https:\/\/www\.flickr\.com\//);
  assert.match(first.image_url ?? '', /^https:\/\//);
  assert.match(first.attribution, /is licensed under CC BY-SA/);
  assert.match(first.attribution, /Openverse/);
  assert.equal(first.extra?.license, 'by-sa');
  assert.equal(first.extra?.provider, 'flickr');
  assert.match(String(first.extra?.license_url), /creativecommons\.org/);
  assert.equal(first.extra?.commercial_use_ok, true);
  assert.match(net.calls[0]!.url, /license_type=commercial/);
  assert.match(net.calls[0]!.url, /page_size=10/);
});

test('openverse: NC and ND licenses are flagged in tags, extra and attribution', async () => {
  const net = fakeNet({ 'https://api.openverse.org/v1/images/': { body: fixture('openverse-images-mixed.json') } });
  const items = await openverse.search!(p('sunset'), makeCtx({}, net));
  const nc = items.find((i) => i.extra?.license === 'by-nc-sa')!;
  assert.ok(nc.tags.includes('non-commercial'));
  assert.equal(nc.extra?.commercial_use_ok, false);
  assert.match(nc.attribution, /NON-COMMERCIAL ONLY/);
  const nd = items.find((i) => i.extra?.license === 'by-nc-nd')!;
  assert.ok(nd.tags.includes('no-derivatives'));
  assert.equal(nd.extra?.derivatives_ok, false);
  assert.match(nd.attribution, /NO DERIVATIVES/);
  assert.doesNotMatch(net.calls[0]!.url, /license_type/);
});

test('openverse: page size is capped for anonymous access, 429 reports Retry-After', async () => {
  const net = fakeNet({ 'https://api.openverse.org/v1/images/': { status: 429, body: '{"detail":"throttled"}', headers: { 'retry-after': '30' } } });
  await assert.rejects(openverse.search!(p('x', 30), makeCtx({}, net)), /HTTP 429.*Retry-After: 30/);
  assert.match(net.calls[0]!.url, /page_size=20/);
});

test('wikimedia: strips HTML from the artist, evaluates AttributionRequired, keeps the order of the search', async () => {
  const net = fakeNet({ 'https://commons.wikimedia.org/w/api.php': { body: fixture('wikimedia-search.json') } });
  const items = await wikimedia.search!(p('sunset', 3), makeCtx({}, net));
  assert.equal(items.length, 3);
  assert.equal(items[0]!.id, 'File:Sunset 2007-1.jpg');
  const a = items[0]!;
  assert.ok(!/<|>/.test(a.attribution), a.attribution);
  assert.match(a.attribution, /Alvesgaspar/);
  assert.match(a.attribution, /CC BY-SA 3\.0/);
  assert.match(a.attribution, /Attribution is required/);
  assert.ok(a.tags.includes('attribution-required'));
  assert.equal(a.extra?.attribution_required, true);
  assert.match(a.url, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
  assert.match(a.thumbnail_url ?? '', /thumb/);
  const call = net.calls[0]!;
  assert.match(call.url, /generator=search/);
  assert.match(call.url, /gsrnamespace=6/);
  assert.match(call.url, /iiurlwidth=300/);
  assert.match(call.url, /maxlag=5/);
  assert.match(createContext({}).userAgent, /design-scout-mcp\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/derdennis1012\/design-scout-mcp\)/, 'Wikimedia policy: user agent with contact');
  assert.ok(call.headers['user-agent']);
});

test('wikimedia: never more than one request at a time', async () => {
  let active = 0;
  let peak = 0;
  const fetchImpl = (async () => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 15));
    active--;
    return new Response(fixture('wikimedia-search.json'), { status: 200 });
  }) as typeof fetch;
  const ctx: Context = { ...makeCtx({}, fakeNet({})), http: createHttp({ userAgent: 'test', fetchImpl, sleep: async () => undefined }) };
  await Promise.all([wikimedia.search!(p('a'), ctx), wikimedia.search!(p('b'), ctx), wikimedia.search!(p('c'), ctx)]);
  assert.equal(peak, 1);
});

test('wikimedia: API errors and empty results', async () => {
  const lag = fakeNet({ 'https://commons.wikimedia.org/w/api.php': { body: '{"error":{"code":"maxlag","info":"Waiting for a database server"}}' } });
  await assert.rejects(wikimedia.search!(p('x'), makeCtx({}, lag)), /maxlag/);
  const empty = fakeNet({ 'https://commons.wikimedia.org/w/api.php': { body: '{"batchcomplete":true,"query":{"searchinfo":{"totalhits":0}}}' } });
  assert.deepEqual(await wikimedia.search!(p('zzzz'), makeCtx({}, empty)), []);
  const busy = fakeNet({ 'https://commons.wikimedia.org/w/api.php': { status: 429, body: 'x', headers: { 'retry-after': '5' } } });
  await assert.rejects(wikimedia.search!(p('x'), makeCtx({}, busy)), /Retry-After: 5/);
});

test('stripHtml removes tags and decodes entities, nothing executable survives as markup', () => {
  assert.equal(stripHtml('<a href="//x" title="t">Jo &amp; Co &#228;&#x41;</a><script>alert(1)</script>'), 'Jo & Co äA');
  assert.equal(stripHtml(undefined), undefined);
  assert.equal(stripHtml('  <b></b> '), undefined);
});

test('pexels: maps photographer credit and Pexels link, sends the key header, drops unsafe URLs', async () => {
  const net = fakeNet({ 'https://api.pexels.com/v1/search': { body: fixture('pexels-search.json') } });
  const items = await pexels.search!(p('nature', 5, { orientation: 'squarish', color: 'purple' }), makeCtx({ PEXELS_API_KEY: 'pex-key-123' }, net));
  assert.equal(items.length, 2);
  assert.equal(items[0]!.attribution.startsWith('Photo by Joey Farina (https://www.pexels.com/@joey) on Pexels (https://www.pexels.com)'), true);
  assert.equal(items[0]!.url, 'https://www.pexels.com/photo/brown-rocks-during-golden-hour-2014422/');
  assert.doesNotMatch(items[1]!.attribution, /javascript/);
  const call = net.calls[0]!;
  assert.equal(call.headers.authorization, 'pex-key-123');
  assert.match(call.url, /orientation=square/);
  assert.match(call.url, /color=violet/);
});

test('pexels: disabled without key; 401 and 429 are reported', async () => {
  assert.equal(pexels.status(makeCtx({}, fakeNet({}))).state, 'disabled');
  assert.equal(pexels.status(makeCtx({ PEXELS_API_KEY: 'k' }, fakeNet({}))).state, 'active');
  const bad = fakeNet({ 'https://api.pexels.com/': { status: 401, body: '{"error":"Unauthorized"}' } });
  await assert.rejects(pexels.search!(p('x'), makeCtx({ PEXELS_API_KEY: 'k' }, bad)), /HTTP 401/);
  const slow = fakeNet({ 'https://api.pexels.com/': { status: 429, body: 'x', headers: { 'retry-after': '3600' } } });
  await assert.rejects(pexels.search!(p('x'), makeCtx({ PEXELS_API_KEY: 'k' }, slow)), /Retry-After: 3600/);
});

test('pixabay: maps documented fields, notes temporary hotlinking and keeps the key out of results', async () => {
  const net = fakeNet({ 'https://pixabay.com/api/': { body: fixture('pixabay-search.json') } });
  const ctx = makeCtx({ PIXABAY_API_KEY: 'pixa-key-456' }, net);
  const items = await pixabay.search!(p('flower', 5, { orientation: 'landscape', color: 'teal' }), ctx);
  assert.equal(items.length, 2);
  const a = items[0]!;
  assert.equal(a.id, '195893');
  assert.equal(a.url, 'https://pixabay.com/photos/blossom-bloom-flower-195893/');
  assert.equal(a.image_url, 'https://pixabay.com/get/g35bbf209e13e39d2_640.jpg');
  assert.deepEqual(a.tags, ['blossom', 'bloom', 'flower']);
  assert.match(a.attribution, /Image by Josch13 \(https:\/\/pixabay\.com\/users\/Josch13-48777\/\) on Pixabay/);
  assert.match(a.attribution, /temporary display/);
  assert.ok(!JSON.stringify(items).includes('pixa-key-456'));
  const url = net.calls[0]!.url;
  assert.match(url, /key=pixa-key-456/);
  assert.match(url, /per_page=5/);
  assert.match(url, /orientation=horizontal/);
  assert.match(url, /colors=turquoise/);
  assert.match(url, /safesearch=true/);
});

test('pixabay: results are cached for 24 hours in memory, other adapters keep the 3-minute cache', async () => {
  let clock = 1_000_000;
  const net = fakeNet({ 'https://pixabay.com/api/': { body: fixture('pixabay-search.json') }, 'https://api.pexels.com/': { body: fixture('pexels-search.json') } });
  const ctx: Context = {
    ...makeCtx({ PIXABAY_API_KEY: 'k1234-pixabay-key', PEXELS_API_KEY: 'k5678' }, net),
    http: createHttp({ userAgent: 't', fetchImpl: net.fetchImpl, now: () => clock, sleep: async () => undefined }),
  };
  await pixabay.search!(p('flower'), ctx);
  clock += PIXABAY_CACHE_MS - 1000;
  await pixabay.search!(p('flower'), ctx);
  assert.equal(net.calls.length, 1, 'second call within 24 h is served from memory');
  clock += 2000;
  await pixabay.search!(p('flower'), ctx);
  assert.equal(net.calls.length, 2, 'after 24 h the API is asked again');
  await pexels.search!(p('nature'), ctx);
  clock += 4 * 60 * 1000;
  await pexels.search!(p('nature'), ctx);
  assert.equal(net.calls.length, 4);
});

test('pixabay: disabled without key, error answers and unexpected shape', async () => {
  assert.equal(pixabay.status(makeCtx({}, fakeNet({}))).state, 'disabled');
  const limited = fakeNet({ 'https://pixabay.com/api/': { status: 429, body: 'API rate limit exceeded', headers: { 'retry-after': '40' } } });
  await assert.rejects(pixabay.search!(p('x'), makeCtx({ PIXABAY_API_KEY: 'k1234-pixabay-key' }, limited)), /Retry-After: 40/);
  const shape = fakeNet({ 'https://pixabay.com/api/': { body: '{"total":0}' } });
  await assert.rejects(pixabay.search!(p('x'), makeCtx({ PIXABAY_API_KEY: 'k1234-pixabay-key' }, shape)), /unexpected answer/);
  const key = fakeNet({ 'https://pixabay.com/api/': { status: 400, body: '[ERROR 400] "k1234-pixabay-key" is not valid' } });
  const res = await fanOut(p('x'), makeCtx({ PIXABAY_API_KEY: 'k1234-pixabay-key' }, key), ['pixabay']);
  assert.ok(!JSON.stringify(res).includes('k1234-pixabay-key'), 'the key never shows up in an error report');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { artic, mapArtwork } from '../src/adapters/artic.js';
import { clevelandart, mapArtwork as mapCleveland } from '../src/adapters/clevelandart.js';
import { met } from '../src/adapters/met.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

const p = (query: string, limit = 10): SearchParams => ({ query, kind: 'images', limit });
const ARTIC = 'https://api.artic.edu/api/v1/artworks/search';
const MET_SEARCH = 'https://collectionapi.metmuseum.org/public/collection/v1.1/search';
const MET_OBJECT = 'https://collectionapi.metmuseum.org/public/collection/v1/objects/';

test('artic: maps IIIF image links, CC0 license and attribution', async () => {
  const net = fakeNet({ [ARTIC]: { body: fixture('artic-search.json') } });
  const items = await artic.search!(p('poster', 5), makeCtx({}, net));
  assert.equal(items.length, 5);
  const first = items[0]!;
  assert.equal(first.source, 'artic');
  assert.equal(first.url, 'https://www.artic.edu/artworks/111986');
  assert.equal(first.image_url, 'https://www.artic.edu/iiif/2/119dba14-acf2-cdcd-e9e6-b9cd38bc3aad/full/843,/0/default.jpg');
  assert.match(first.thumbnail_url ?? '', /\/full\/400,\/0\/default\.jpg$/);
  assert.match(first.attribution, /Alphonse Marie Mucha, Zodiaque/);
  assert.match(first.attribution, /Art Institute of Chicago, public domain \(CC0 1\.0/);
  assert.equal(first.extra?.license, 'CC0 1.0');
  assert.ok(first.tags.includes('poster'));
});

test('artic: asks the server for public-domain works with an image and sends the identifying header', async () => {
  const net = fakeNet({ [ARTIC]: { body: fixture('artic-search.json') } });
  await artic.search!(p('poster', 100), makeCtx({}, net));
  const url = decodeURIComponent(net.calls[0]!.url);
  assert.match(url, /q=poster/);
  assert.match(url, /\[term]\[is_public_domain]=true/);
  assert.match(url, /\[exists]\[field]=image_id/);
  assert.match(url, /limit=40/);
  assert.match(net.calls[0]!.headers['aic-user-agent'] ?? '', /^design-scout-mcp\//);
});

test('artic: drops works that are not public domain, have no image or carry an unsafe image id', () => {
  const base = { id: 1, title: 't', is_public_domain: true, image_id: '119dba14-acf2-cdcd-e9e6-b9cd38bc3aad' };
  assert.ok(mapArtwork(base));
  assert.equal(mapArtwork({ ...base, is_public_domain: false }), undefined);
  assert.equal(mapArtwork({ ...base, image_id: null }), undefined);
  assert.equal(mapArtwork({ ...base, image_id: '../../x?y' }), undefined);
  assert.equal(mapArtwork({ ...base, id: 'abc' }), undefined);
});

test('artic: empty result, unexpected shape and 429 with Retry-After', async () => {
  const empty = fakeNet({ [ARTIC]: { body: '{"pagination":{"total":0},"data":[]}' } });
  assert.deepEqual(await artic.search!(p('zzzz'), makeCtx({}, empty)), []);
  const odd = fakeNet({ [ARTIC]: { body: '{"nope":1}' } });
  await assert.rejects(artic.search!(p('x'), makeCtx({}, odd)), /unexpected answer/);
  const limited = fakeNet({ [ARTIC]: { status: 429, body: 'slow down', headers: { 'retry-after': '20' } } });
  await assert.rejects(artic.search!(p('x'), makeCtx({}, limited)), /HTTP 429.*Retry-After: 20/);
});

function metNet(extra: Record<string, { status?: number; body: string }> = {}) {
  return fakeNet({
    [MET_SEARCH]: { body: fixture('met-search.json') },
    [MET_OBJECT + '399123']: { body: fixture('met-object-399123.json') },
    [MET_OBJECT + '433565']: { body: fixture('met-object-433565.json') },
    [MET_OBJECT + '483207']: { body: fixture('met-object-483207.json') },
    [MET_OBJECT]: { status: 404, body: '{"message":"ObjectID not found"}' },
    ...extra,
  });
}

test('met: keeps public-domain objects with an image, skips the others and missing records', async () => {
  const net = metNet();
  const items = await met.search!(p('poster'), makeCtx({}, net));
  assert.deepEqual(items.map((i) => i.id), ['399123', '433565']);
  const first = items[0]!;
  assert.equal(first.source, 'met');
  assert.match(first.url, /^https:\/\/www\.metmuseum\.org\/art\/collection\/search\/399123$/);
  assert.match(first.image_url ?? '', /^https:\/\/images\.metmuseum\.org\//);
  assert.match(first.attribution, /The Metropolitan Museum of Art/);
  assert.match(first.attribution, /Public domain \(CC0 1\.0/);
  assert.equal(first.extra?.license, 'CC0 1.0');
});

test('met: uses the v1.1 search with the image filter and stops looking up objects once the limit is met', async () => {
  const net = metNet();
  const items = await met.search!(p('poster', 1), makeCtx({}, net));
  assert.equal(items.length, 1);
  assert.match(net.calls[0]!.url, /\/public\/collection\/v1\.1\/search\?q=poster&hasImages=true&isPublicDomain=true/);
  // The first hit is the tenth id, so two rounds of six lookups are needed; a third round is not started.
  assert.equal(net.calls.length, 1 + 12);
});

test('met: an empty result, an unexpected shape and errors', async () => {
  const empty = fakeNet({ [MET_SEARCH]: { body: '{"total":0,"objectIDs":null}' } });
  assert.deepEqual(await met.search!(p('zzzz'), makeCtx({}, empty)), []);
  const odd = fakeNet({ [MET_SEARCH]: { body: '{"total":1}' } });
  await assert.rejects(met.search!(p('x'), makeCtx({}, odd)), /unexpected answer/);
  const gone = fakeNet({ [MET_SEARCH]: { status: 410, body: 'Gone' } });
  await assert.rejects(met.search!(p('x'), makeCtx({}, gone)), /HTTP 410/);
  const limited = metNet({ [MET_OBJECT + '399123']: { status: 429, body: 'x' } });
  await assert.rejects(met.search!(p('poster'), makeCtx({}, limited)), /HTTP 429/);
});

const CLEVELAND = 'https://openaccess-api.clevelandart.org/api/artworks/';

test('clevelandart: maps CC0 items with image links, artist and attribution', async () => {
  const net = fakeNet({ [CLEVELAND]: { body: fixture('clevelandart-search.json') } });
  const items = await clevelandart.search!(p('poster', 5), makeCtx({}, net));
  assert.equal(items.length, 5);
  const first = items[0]!;
  assert.equal(first.source, 'clevelandart');
  assert.equal(first.kind, 'images');
  assert.equal(first.url, 'https://clevelandart.org/art/1950.455');
  assert.equal(first.image_url, 'https://openaccess-cdn.clevelandart.org/1950.455/1950.455_print.jpg');
  assert.equal(first.thumbnail_url, 'https://openaccess-cdn.clevelandart.org/1950.455/1950.455_web.jpg');
  assert.match(first.attribution, /Henri de Toulouse-Lautrec, Yvette Guilbert \(c\. 1894\)\. Cleveland Museum of Art, CC0 1\.0/);
  assert.equal(first.extra?.license, 'CC0 1.0');
  assert.ok(first.tags.includes('Drawing'));
});

test('clevelandart: asks for CC0 items with an image and honors the limit', async () => {
  const net = fakeNet({ [CLEVELAND]: { body: fixture('clevelandart-search.json') } });
  const items = await clevelandart.search!(p('poster', 2), makeCtx({}, net));
  assert.equal(items.length, 2);
  const url = new URL(net.calls[0]!.url);
  assert.equal(url.searchParams.get('q'), 'poster');
  assert.ok(url.searchParams.has('cc0'));
  assert.equal(url.searchParams.get('has_image'), '1');
  assert.equal(url.searchParams.get('limit'), '2');
  assert.match(net.calls[0]!.headers['user-agent'] ?? '', /^design-scout-mcp\//);
});

test('clevelandart: drops items that are not CC0, have no image or no page', () => {
  const base = {
    id: 1,
    title: 't',
    url: 'https://clevelandart.org/art/1',
    share_license_status: 'CC0',
    images: { web: { url: 'https://openaccess-cdn.clevelandart.org/1/1_web.jpg' } },
  };
  assert.ok(mapCleveland(base));
  assert.equal(mapCleveland({ ...base, share_license_status: 'Copyrighted' }), undefined);
  assert.equal(mapCleveland({ ...base, share_license_status: undefined }), undefined);
  assert.equal(mapCleveland({ ...base, images: {} }), undefined);
  assert.equal(mapCleveland({ ...base, images: { web: { url: 'javascript:alert(1)' } } }), undefined);
  assert.equal(mapCleveland({ ...base, url: 'ftp://x' }), undefined);
});

test('clevelandart: empty result, unexpected shape and 429 with Retry-After', async () => {
  const empty = fakeNet({ [CLEVELAND]: { body: '{"info":{"total":0},"data":[]}' } });
  assert.deepEqual(await clevelandart.search!(p('zzzz'), makeCtx({}, empty)), []);
  const odd = fakeNet({ [CLEVELAND]: { body: '{"nope":1}' } });
  await assert.rejects(clevelandart.search!(p('x'), makeCtx({}, odd)), /unexpected answer/);
  const limited = fakeNet({ [CLEVELAND]: { status: 429, body: 'slow down', headers: { 'retry-after': '20' } } });
  await assert.rejects(clevelandart.search!(p('x'), makeCtx({}, limited)), /HTTP 429.*Retry-After: 20/);
});

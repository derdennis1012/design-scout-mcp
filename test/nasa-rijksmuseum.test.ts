import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapNasaItem, nasa } from '../src/adapters/nasa.js';
import { mapObject, rijksmuseum } from '../src/adapters/rijksmuseum.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

const p = (query: string, limit = 10): SearchParams => ({ query, kind: 'images', limit });
const NASA = 'https://images-api.nasa.gov/search';
const RIJKS_SEARCH = 'https://data.rijksmuseum.nl/search/collection';
const RIJKS_OBJECT = 'https://data.rijksmuseum.nl/';

test('nasa: maps image links, page, credit, center and license', async () => {
  const net = fakeNet({ [NASA]: { body: fixture('nasa-search.json') } });
  const items = await nasa.search!(p('nebula', 5), makeCtx({}, net));
  assert.equal(items.length, 5);
  const first = items[0]!;
  assert.equal(first.source, 'nasa');
  assert.equal(first.kind, 'images');
  assert.equal(first.id, 'PIA14417');
  assert.equal(first.title, 'Weighing in on the Dumbbell Nebula');
  assert.equal(first.url, 'https://images.nasa.gov/details/PIA14417');
  assert.equal(first.image_url, 'https://images-assets.nasa.gov/image/PIA14417/PIA14417~medium.jpg');
  assert.equal(first.thumbnail_url, 'https://images-assets.nasa.gov/image/PIA14417/PIA14417~thumb.jpg');
  assert.match(first.attribution, /Credit: NASA\/JPL-Caltech\/Harvard-Smithsonian CfA, NASA JPL/);
  assert.match(first.attribution, /Generally public domain under the NASA media usage guidelines/);
  assert.equal(first.extra?.license, 'NASA media usage guidelines, generally public domain; check item credit');
  assert.ok(first.tags.includes('Spitzer Space Telescope'));
  assert.ok(!first.tags.includes('check rights'));
});

test('nasa: falls back to the original when there is no medium rendition and flags non-NASA credits', async () => {
  const net = fakeNet({ [NASA]: { body: fixture('nasa-search.json') } });
  const items = await nasa.search!(p('nebula', 5), makeCtx({}, net));
  const second = items.find((i) => i.id === 'PIA04216')!;
  assert.equal(second.image_url, 'https://images-assets.nasa.gov/image/PIA04216/PIA04216~orig.jpg');
  assert.ok(!second.tags.includes('check rights'));
  const withoutCredit = items.find((i) => i.id === 'GSFC_20171208_Archive_e001465')!;
  assert.ok(!withoutCredit.tags.includes('check rights'));
  const thirdParty = items.find((i) => i.id === 'PIA04220')!;
  assert.ok(thirdParty.tags.includes('check rights'));
  assert.equal(thirdParty.extra?.third_party_credit, true);
  assert.match(thirdParty.attribution, /Credit: 2MASS, NASA JPL/);
  assert.match(thirdParty.attribution, /check the rights before reuse/);
});

test('nasa: requests images only with the page size and sends the identifying user agent', async () => {
  const net = fakeNet({ [NASA]: { body: fixture('nasa-search.json') } });
  const items = await nasa.search!(p('nebula', 2), makeCtx({}, net));
  assert.equal(items.length, 2);
  const url = new URL(net.calls[0]!.url);
  assert.equal(url.searchParams.get('q'), 'nebula');
  assert.equal(url.searchParams.get('media_type'), 'image');
  assert.equal(url.searchParams.get('page_size'), '2');
  assert.match(net.calls[0]!.headers['user-agent'] ?? '', /^design-scout-mcp\//);
});

test('nasa: drops items without id, image or with another media type; encodes the id in the page url', () => {
  const base = {
    data: [{ nasa_id: 'a b/c', media_type: 'image', title: 't' }],
    links: [{ href: 'https://images-assets.nasa.gov/image/x/x~thumb.jpg', rel: 'preview' }, { href: 'https://images-assets.nasa.gov/image/x/x~small.jpg' }],
  };
  assert.equal(mapNasaItem(base)?.url, 'https://images.nasa.gov/details/a%20b%2Fc');
  assert.equal(mapNasaItem({ ...base, data: [{ ...base.data[0], nasa_id: undefined }] }), undefined);
  assert.equal(mapNasaItem({ ...base, data: [{ ...base.data[0], media_type: 'video' }] }), undefined);
  assert.equal(mapNasaItem({ ...base, links: [] }), undefined);
  assert.equal(mapNasaItem({ ...base, links: [{ href: 'javascript:alert(1)~medium.jpg' }] }), undefined);
});

test('nasa: empty result, unexpected shape and 429 with Retry-After', async () => {
  const empty = fakeNet({ [NASA]: { body: '{"collection":{"items":[]}}' } });
  assert.deepEqual(await nasa.search!(p('zzzz'), makeCtx({}, empty)), []);
  const odd = fakeNet({ [NASA]: { body: '{"nope":1}' } });
  await assert.rejects(nasa.search!(p('x'), makeCtx({}, odd)), /unexpected answer/);
  const limited = fakeNet({ [NASA]: { status: 429, body: 'slow down', headers: { 'retry-after': '20' } } });
  await assert.rejects(nasa.search!(p('x'), makeCtx({}, limited)), /HTTP 429.*Retry-After: 20/);
});

function rijksNet(extra: Record<string, { status?: number; body: string }> = {}) {
  return fakeNet({
    [RIJKS_SEARCH]: { body: fixture('rijksmuseum-search.json') },
    [RIJKS_OBJECT + '200107959']: { body: fixture('rijksmuseum-object-200107959.json') },
    [RIJKS_OBJECT + '200109293']: { body: fixture('rijksmuseum-object-200109293.json') },
    [RIJKS_OBJECT]: { status: 404, body: '{"message":"not found"}' },
    ...extra,
  });
}

test('rijksmuseum: resolves hits and maps title, creator, IIIF image, rights and attribution', async () => {
  const net = rijksNet();
  const items = await rijksmuseum.search!(p('windmill'), makeCtx({}, net));
  const first = items.find((i) => i.id === '200107959')!;
  assert.equal(first.source, 'rijksmuseum');
  assert.equal(first.kind, 'images');
  assert.equal(first.title, 'The Windmill at Wijk bij Duurstede');
  assert.equal(first.url, 'https://www.rijksmuseum.nl/nl/collectie/object/SK-C-211--fb2b57919550092bf709472f81426eab');
  assert.equal(first.image_url, 'https://iiif.micr.io/XWEFp/full/1600,/0/default.jpg');
  assert.equal(first.thumbnail_url, 'https://iiif.micr.io/XWEFp/full/640,/0/default.jpg');
  assert.match(first.attribution, /^Jacob Isaacksz van Ruisdael, The Windmill at Wijk bij Duurstede\. Rijksmuseum, Public Domain Mark 1\.0/);
  assert.equal(first.extra?.license, 'Public Domain Mark 1.0');
  assert.equal(first.extra?.creator, 'Jacob Isaacksz van Ruisdael');
  assert.ok(first.tags.includes('painting'));
});

test('rijksmuseum: queries the title with images only, resolves without a key and sends the identifying user agent', async () => {
  const net = rijksNet();
  await rijksmuseum.search!(p('windmill', 1), makeCtx({}, net));
  const search = new URL(net.calls[0]!.url);
  assert.equal(search.searchParams.get('title'), 'windmill');
  assert.equal(search.searchParams.get('imageAvailable'), 'true');
  assert.equal(net.calls[1]!.url, RIJKS_OBJECT + '200107959');
  assert.match(net.calls[0]!.headers['user-agent'] ?? '', /^design-scout-mcp\//);
  // One round of resolves fills the limit of 1; no further object is requested beyond the first round of four.
  assert.ok(net.calls.length <= 1 + 4);
});

test('rijksmuseum: drops images that are still under copyright, and skips records that are gone', async () => {
  const copyrighted = JSON.parse(fixture('rijksmuseum-object-200102787.json'));
  assert.equal(mapObject(copyrighted), undefined);
  const net = rijksNet();
  const items = await rijksmuseum.search!(p('windmill'), makeCtx({}, net));
  // Only two of the five hits are in the fixtures, the others answer 404 and are skipped.
  assert.deepEqual(items.map((i) => i.id).sort(), ['200107959', '200109293']);
});

test('rijksmuseum: keeps CC0 images and ignores records with unsafe ids or hosts', () => {
  const doc = JSON.parse(fixture('rijksmuseum-object-200107959.json'));
  const withRights = (rights: string, iiif = 'https://iiif.micr.io/XWEFp/full/max/0/default.jpg') => {
    const copy = structuredClone(doc);
    const dig = copy.subject_of[0].digitally_carried_by[0];
    dig.access_point[0].id = iiif;
    dig.referred_to_by[0].content = rights;
    return copy;
  };
  assert.equal(mapObject(withRights('https://creativecommons.org/publicdomain/zero/1.0/'))?.extra?.license, 'CC0 1.0');
  assert.equal(mapObject(withRights('https://creativecommons.org/licenses/by/4.0/')), undefined);
  assert.equal(mapObject(withRights('https://rightsstatements.org/vocab/InC/1.0/')), undefined);
  assert.equal(mapObject(withRights('https://creativecommons.org/publicdomain/mark/1.0/', 'https://evil.test/XWEFp/full/max/0/default.jpg')), undefined);
  assert.equal(mapObject({ ...doc, id: 'https://id.rijksmuseum.nl/abc' }), undefined);
  assert.equal(mapObject({ ...doc, id: 'javascript:1' }), undefined);
});

test('rijksmuseum: prefers the English title, falls back to the Dutch one', () => {
  const doc = JSON.parse(fixture('rijksmuseum-object-200109293.json'));
  assert.match(mapObject(doc)!.title, /^A Windmill on a Polder Waterway/);
  const dutchOnly = structuredClone(doc);
  dutchOnly.identified_by = dutchOnly.identified_by.filter((n: { language?: Array<{ id: string }> }) => !n.language?.some((l) => l.id.endsWith('300388277')));
  assert.match(mapObject(dutchOnly)!.title, /^Een molen aan een poldervaart/);
});

test('rijksmuseum: empty result, unexpected shape, 429 with Retry-After and a server error while resolving', async () => {
  const empty = fakeNet({ [RIJKS_SEARCH]: { body: '{"orderedItems":[]}' } });
  assert.deepEqual(await rijksmuseum.search!(p('zzzz'), makeCtx({}, empty)), []);
  const odd = fakeNet({ [RIJKS_SEARCH]: { body: '{"nope":1}' } });
  await assert.rejects(rijksmuseum.search!(p('x'), makeCtx({}, odd)), /unexpected answer/);
  const limited = fakeNet({ [RIJKS_SEARCH]: { status: 429, body: 'x', headers: { 'retry-after': '20' } } });
  await assert.rejects(rijksmuseum.search!(p('x'), makeCtx({}, limited)), /HTTP 429.*Retry-After: 20/);
  const broken = rijksNet({ [RIJKS_OBJECT + '200107959']: { status: 403, body: 'no' } });
  await assert.rejects(rijksmuseum.search!(p('windmill'), makeCtx({}, broken)), /HTTP 403/);
});

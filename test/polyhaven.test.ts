import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapAsset, polyhaven } from '../src/adapters/polyhaven.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

const p = (query: string, limit = 10, category?: string): SearchParams => ({ query, kind: '3d-assets', limit, category });
const API = 'https://api.polyhaven.com/assets';

test('polyhaven: maps a texture with preview, page, authors, license and attribution', async () => {
  const net = fakeNet({ [API]: { body: fixture('polyhaven-assets.json') } });
  const items = await polyhaven.search!(p('asphalt'), makeCtx({}, net));
  assert.equal(items.length, 1);
  const item = items[0]!;
  assert.equal(item.source, 'polyhaven');
  assert.equal(item.kind, '3d-assets');
  assert.equal(item.id, 'aerial_asphalt_01');
  assert.equal(item.title, 'Aerial Asphalt 01');
  assert.equal(item.url, 'https://polyhaven.com/a/aerial_asphalt_01');
  assert.equal(item.thumbnail_url, 'https://cdn.polyhaven.com/asset_img/thumbs/aerial_asphalt_01.png?width=512');
  assert.match(item.attribution, /Rob Tuytel, Aerial Asphalt 01\. Poly Haven \(https:\/\/polyhaven\.com\), CC0 1\.0/);
  assert.equal(item.extra?.license, 'CC0 1.0');
  assert.equal(item.extra?.asset_type, 'textures');
  assert.deepEqual(item.extra?.authors, ['Rob Tuytel']);
  assert.ok(item.tags.includes('textures') && item.tags.includes('cracked'));
});

test('polyhaven: sends an identifying user agent and fetches the catalog once per search', async () => {
  const net = fakeNet({ [API]: { body: fixture('polyhaven-assets.json') } });
  await polyhaven.search!(p('brick'), makeCtx({}, net));
  assert.equal(net.calls.length, 1);
  assert.equal(net.calls[0]!.url, 'https://api.polyhaven.com/assets?t=all');
  assert.match(net.calls[0]!.headers['user-agent'] ?? '', /^design-scout-mcp\//);
});

test('polyhaven: every query word must match, names rank first, limit and type filter apply', async () => {
  const net = fakeNet({ [API]: { body: fixture('polyhaven-assets.json') } });
  const ctx = makeCtx({}, net);
  assert.deepEqual((await polyhaven.search!(p('rock moss'), ctx)).map((i) => i.id), ['aerial_rocks_02']);
  assert.deepEqual(await polyhaven.search!(p('asphalt moss'), ctx), []);
  // "rocky" is a tag of the HDRI; "rocks" appears in the texture name, so the name hit comes first.
  const named = await polyhaven.search!(p('rock'), ctx);
  assert.equal(named[0]!.id, 'aerial_rocks_02');
  assert.equal((await polyhaven.search!(p('rock'), ctx)).length >= 2, true);
  assert.equal((await polyhaven.search!(p('rock', 1), ctx)).length, 1);
  const models = await polyhaven.search!(p('vintage', 10, 'models'), ctx);
  assert.deepEqual(models.map((i) => i.id), ['ArmChair_01']);
  const hdris = await polyhaven.search!(p('dawn', 10, 'hdris'), ctx);
  assert.deepEqual(hdris.map((i) => i.extra?.asset_type), ['hdris']);
  assert.match(hdris[0]!.attribution, /Jarod Guest, Greg Zaal, Aarfontein Dawn/);
});

test('polyhaven: drops entries with an unsafe id or an unknown type', () => {
  const ok = { type: 1, name: 'Wood', tags: ['wood'], authors: { A: 'All' } };
  assert.ok(mapAsset('wood_01', ok));
  assert.equal(mapAsset('../x?y', ok), undefined);
  assert.equal(mapAsset('wood_01', { ...ok, type: 9 }), undefined);
  assert.equal(mapAsset('wood_01', { ...ok, type: 'textures' }), undefined);
});

test('polyhaven: unexpected shape, broken JSON and 429 with Retry-After', async () => {
  await assert.rejects(polyhaven.search!(p('wood'), makeCtx({}, fakeNet({ [API]: { body: '{}' } }))), /unexpected answer/);
  await assert.rejects(polyhaven.search!(p('wood'), makeCtx({}, fakeNet({ [API]: { body: '<html>' } }))), /not JSON/);
  const limited = fakeNet({ [API]: { status: 429, body: 'slow down', headers: { 'retry-after': '30' } } });
  await assert.rejects(polyhaven.search!(p('wood'), makeCtx({}, limited)), /HTTP 429.*Retry-After: 30/);
});

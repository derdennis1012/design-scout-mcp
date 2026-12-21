import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena } from '../src/adapters/arena.js';
import { openverse } from '../src/adapters/openverse.js';
import { pexels } from '../src/adapters/pexels.js';
import { pixabay } from '../src/adapters/pixabay.js';
import { unsplash } from '../src/adapters/unsplash.js';
import { wikimedia } from '../src/adapters/wikimedia.js';
import type { InspirationItem, SearchParams } from '../src/types.js';
import { ccLicense, licenseFromExtra, sanitizeItem } from '../src/util.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

const params = (over: Partial<SearchParams> = {}): SearchParams => ({ query: 'sunset', kind: 'images', limit: 10, ...over });

/** One search per image adapter, answered from recorded or hand-written fixtures. */
async function imageAdapterItems(): Promise<Array<[string, InspirationItem[]]>> {
  const env = { UNSPLASH_ACCESS_KEY: 'unsplash-key-0001', PEXELS_API_KEY: 'pexels-key-00001', PIXABAY_API_KEY: 'pixabay-key-0001', ARENA_TOKEN: 'arena-token-0001' };
  const net = fakeNet({
    'https://api.openverse.org/v1/images/': { body: fixture('openverse-images-mixed.json') },
    'https://commons.wikimedia.org/w/api.php': { body: fixture('wikimedia-search.json') },
    'https://api.unsplash.com/search/photos': { body: fixture('unsplash-search.json') },
    'https://api.pexels.com/v1/search': { body: fixture('pexels-search.json') },
    'https://pixabay.com/api/': { body: fixture('pixabay-search.json') },
    'https://api.are.na/v3/search': { body: fixture('arena-contents.json') },
  });
  const ctx = makeCtx(env, net);
  const adapters = [openverse, wikimedia, unsplash, pexels, pixabay, arena];
  return Promise.all(adapters.map(async (a): Promise<[string, InspirationItem[]]> => [a.id, await a.search!(params(), ctx)]));
}

test('every item of an image adapter carries license.name, and its url is http(s)', async () => {
  for (const [id, items] of await imageAdapterItems()) {
    assert.ok(items.length > 0, `${id} returned nothing`);
    for (const item of items) {
      assert.ok(item.license?.name, `${id} item "${item.title}" has no license.name`);
      if (item.license.url) assert.match(item.license.url, /^https?:\/\//, id);
    }
  }
});

test('license fields: Creative Commons codes, Unsplash, Wikimedia flags and unknown rights', async () => {
  const byAdapter = new Map(await imageAdapterItems());
  const mixed = byAdapter.get('openverse')!;
  const plain = await openverse.search!(params(), makeCtx({}, fakeNet({ 'https://api.openverse.org/v1/images/': { body: fixture('openverse-images.json') } })));
  const sa = plain.find((i) => i.extra?.license === 'by-sa')!;
  assert.equal(sa.license?.commercial_use, true);
  assert.equal(sa.license?.attribution_required, true);
  assert.match(sa.license?.name ?? '', /^CC BY-SA /);
  assert.equal(mixed.find((i) => i.extra?.license === 'by-nc-sa')!.license?.commercial_use, false);
  assert.equal(byAdapter.get('unsplash')![0]!.license?.id, 'unsplash');
  assert.equal(byAdapter.get('arena')![0]!.license?.commercial_use, 'unknown');
  assert.deepEqual(ccLicense('cc0', '1.0'), { id: 'cc0', name: 'CC0 1.0', commercial_use: true, attribution_required: false });
  assert.deepEqual(ccLicense(undefined), { name: 'license not stated', commercial_use: 'unknown' });
});

test('sanitizeItem drops non-http license links and derives a license from extra.license', () => {
  const base: InspirationItem = { source: 's', kind: 'images', title: 't', url: 'https://x.test/a', attribution: 'a', tags: [] };
  const bad = sanitizeItem({ ...base, license: { name: 'X', url: 'javascript:alert(1)', commercial_use: true } })!;
  assert.equal(bad.license?.url, undefined);
  assert.equal(bad.license?.name, 'X');
  assert.equal(sanitizeItem({ ...base, license: { name: '  ' } })!.license, undefined);
  assert.deepEqual(sanitizeItem({ ...base, extra: { license: 'CC0 1.0', license_url: 'https://creativecommons.org/publicdomain/zero/1.0/' } })!.license, {
    name: 'CC0 1.0',
    url: 'https://creativecommons.org/publicdomain/zero/1.0/',
    commercial_use: true,
    attribution_required: false,
  });
  assert.equal(licenseFromExtra({ license: 'NASA media usage guidelines, generally public domain' })!.commercial_use, 'unknown');
  assert.equal(licenseFromExtra({ license: 'CC BY-NC 4.0' })!.commercial_use, false);
});

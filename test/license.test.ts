import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { arena } from '../src/adapters/arena.js';
import { openverse } from '../src/adapters/openverse.js';
import { pexels } from '../src/adapters/pexels.js';
import { pixabay } from '../src/adapters/pixabay.js';
import { unsplash } from '../src/adapters/unsplash.js';
import { wikimedia } from '../src/adapters/wikimedia.js';
import { passesLicenseFilter } from '../src/registry.js';
import { createServer } from '../src/server.js';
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

const item = (over: Partial<InspirationItem>): InspirationItem => ({ source: 's', kind: 'images', title: 't', url: 'https://x.test/a', attribution: 'a', tags: [], ...over });

test('passesLicenseFilter: modes, NC/ND/non-free and unknown handling', () => {
  const free = item({ license: { name: 'CC BY 4.0', commercial_use: true, attribution_required: true } });
  const cc0 = item({ license: { name: 'CC0', commercial_use: true, attribution_required: false } });
  const nc = item({ license: { id: 'by-nc', name: 'CC BY-NC 4.0', commercial_use: false } });
  const nd = item({ license: { id: 'by-nd', name: 'CC BY-ND 4.0', commercial_use: true, attribution_required: true } });
  const nonFree = item({ license: { name: 'Fair use', commercial_use: true }, extra: { non_free: true } });
  const unknown = item({ license: { name: 'whatever', commercial_use: 'unknown' } });
  const none = item({});
  assert.ok([free, cc0, nc, nd, nonFree, unknown, none].every((i) => passesLicenseFilter(i, params())), 'no filter keeps everything');
  const commercial = params({ licenseFilter: 'commercial-ok' });
  assert.deepEqual([free, cc0, nc, nd, nonFree, unknown, none].map((i) => passesLicenseFilter(i, commercial)), [true, true, false, true, false, false, false]);
  assert.ok(passesLicenseFilter(unknown, { ...commercial, allowUnknownLicense: true }));
  assert.ok(!passesLicenseFilter(nc, { ...commercial, allowUnknownLicense: true }), 'unknown handling never lets NC through');
  const strict = params({ licenseFilter: 'commercial-ok', excludeNcNd: true });
  assert.ok(!passesLicenseFilter(nd, strict));
  assert.deepEqual([free, cc0].map((i) => passesLicenseFilter(i, params({ licenseFilter: 'attribution-free' }))), [false, true]);
  assert.ok(passesLicenseFilter(unknown, params({ excludeNcNd: true })), 'exclude_nc_nd alone keeps items that show no restriction');
  assert.ok(!passesLicenseFilter(nd, params({ excludeNcNd: true })));
});

async function connect(env: Record<string, string>, routes: Parameters<typeof fakeNet>[0]) {
  const server = createServer(makeCtx(env, fakeNet(routes)));
  const client = new Client({ name: 'test', version: '0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

function wikimediaPage(title: string, license: string, extra: Record<string, string> = {}) {
  const value = (v: string) => ({ value: v });
  return {
    title: `File:${title}.jpg`,
    imageinfo: [
      {
        url: `https://upload.wikimedia.org/${title}.jpg`,
        descriptionurl: `https://commons.wikimedia.org/wiki/File:${title}.jpg`,
        extmetadata: { ObjectName: value(title), LicenseShortName: value(license), ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, value(v)])) },
      },
    ],
  };
}

test('search_images commercial=true never returns NC, ND or non-free items and says where it filtered', async () => {
  const wiki = { query: { pages: [wikimediaPage('Free', 'CC BY-SA 4.0'), wikimediaPage('Fair', 'Fair use', { NonFree: 'true' }), wikimediaPage('NonComm', 'CC BY-NC 3.0')] } };
  const client = await connect(
    { UNSPLASH_ACCESS_KEY: 'unsplash-key-0001', ARENA_TOKEN: 'arena-token-0001' },
    {
      'https://api.openverse.org/v1/images/': { body: fixture('openverse-images-mixed.json') },
      'https://commons.wikimedia.org/w/api.php': { body: JSON.stringify(wiki) },
      'https://api.unsplash.com/search/photos': { body: fixture('unsplash-search.json') },
      'https://api.are.na/v3/search': { body: fixture('arena-contents.json') },
    },
  );
  const call = async (args: Record<string, unknown>) => {
    const res = await client.callTool({ name: 'search_images', arguments: { query: 'sunset', limit: 30, ...args } });
    return JSON.parse((res.content as Array<{ text: string }>)[0]!.text) as {
      results: InspirationItem[];
      sources: Record<string, { count: number; filtered_out?: number; license_filter?: string }>;
      filtered_out?: number;
    };
  };
  const all = await call({});
  assert.ok(all.results.some((r) => /nc|nd/.test(String(r.extra?.license))) || all.results.some((r) => r.extra?.non_free === true), 'the unfiltered fixture does contain restricted items');
  assert.equal(all.filtered_out, undefined);
  assert.equal(all.sources.wikimedia!.filtered_out, undefined);

  const res = await call({ commercial: true });
  for (const r of res.results) {
    assert.ok(!/(^|-)n[cd](-|$)/.test(String(r.extra?.license)), `${r.source} ${String(r.extra?.license)}`);
    assert.notEqual(r.extra?.non_free, true);
    assert.equal(r.license?.commercial_use, true, `${r.source} "${r.title}" must be known commercial-ok`);
  }
  assert.ok(res.results.some((r) => r.source === 'wikimedia' && r.title === 'Free'));
  assert.ok(!res.results.some((r) => r.source === 'arena'), 'unknown rights are dropped by default');
  assert.equal(res.sources.wikimedia!.filtered_out, 2);
  assert.equal(res.sources.wikimedia!.license_filter, 'local');
  assert.equal(res.sources.openverse!.license_filter, 'upstream+local');
  assert.ok(res.sources.openverse!.filtered_out! >= 2, 'the fake source ignores the upstream filter, the local one catches it');
  assert.equal(res.filtered_out, Object.values(res.sources).reduce((n, s) => n + (s.filtered_out ?? 0), 0));

  const unknownOk = await call({ commercial: true, allow_unknown_license: true });
  assert.ok(unknownOk.results.some((r) => r.source === 'arena'));
  assert.ok(!unknownOk.results.some((r) => r.extra?.non_free === true));
  const attributionFree = await call({ license_filter: 'attribution-free' });
  assert.ok(attributionFree.results.length > 0 && attributionFree.results.every((r) => r.license?.attribution_required === false), 'only items that need no credit');
});

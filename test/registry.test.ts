import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fanOut, listSources } from '../src/registry.js';
import type { Adapter, InspirationItem } from '../src/types.js';
import { baseStatus } from '../src/adapter.js';
import { fakeNet, makeCtx, stubAdapter } from './helpers.js';

function item(source: string, n: number, kind: InspirationItem['kind'] = 'websites'): InspirationItem {
  return { source, kind, title: `${source}-${n}`, url: `https://x.test/${source}/${n}`, attribution: 'a', tags: [] };
}

function adapter(id: string, over: Partial<Adapter> = {}): Adapter {
  return stubAdapter(id, {
    async search() {
      return [item(id, 1), item(id, 2), item(id, 3)];
    },
    ...over,
  });
}

const ctx = makeCtx({}, fakeNet({}));
const params = { query: 'x', kind: 'websites' as const, limit: 4 };

test('one failing source never fails the call and is reported separately', async () => {
  const bad = adapter('bad', {
    async search() {
      throw new Error('boom');
    },
  });
  const res = await fanOut(params, ctx, undefined, [adapter('a'), bad, adapter('b')]);
  assert.equal(res.sources.bad?.ok, false);
  assert.equal(res.sources.bad?.error, 'boom');
  assert.equal(res.sources.a?.ok, true);
  assert.equal(res.results.length, 4);
});

test('results are interleaved round-robin and limited', async () => {
  const res = await fanOut(params, ctx, undefined, [adapter('a'), adapter('b')]);
  assert.deepEqual(res.results.map((r) => r.title), ['a-1', 'b-1', 'a-2', 'b-2']);
});

test('the same page from two sources (utm, slash, www, fragment differ) is kept once with also_in and its own attribution', async () => {
  const mk = (id: string, url: string, attribution: string) =>
    adapter(id, {
      async search() {
        return [{ ...item(id, 1), url, attribution }];
      },
    });
  const a = mk('a', 'https://Example.test/photo/1/?utm_source=x', 'by A');
  const b = mk('b', 'https://www.example.test/photo/1#top', 'by B');
  const res = await fanOut(params, ctx, undefined, [a, b]);
  assert.equal(res.results.length, 1);
  assert.equal(res.results[0]?.source, 'a');
  assert.equal(res.results[0]?.attribution, 'by A');
  assert.deepEqual(res.results[0]?.also_in, ['b']);
  assert.equal(res.deduplicated, 1);
  const off = await fanOut({ ...params, dedupe: false }, ctx, undefined, [a, b]);
  assert.equal(off.results.length, 2);
  assert.equal(off.deduplicated, 0);
  assert.equal(off.results[0]?.also_in, undefined);
});

test('a dropped duplicate frees its slot for the next item', async () => {
  const dup = (id: string) =>
    adapter(id, {
      async search() {
        return [{ ...item(id, 1), url: 'https://same.test/p' }, item(id, 2)];
      },
    });
  const res = await fanOut({ ...params, limit: 3 }, ctx, undefined, [dup('a'), dup('b')]);
  assert.deepEqual(res.results.map((r) => r.title), ['a-1', 'a-2', 'b-2']);
});

test('within one source, items matching the query rank first; equal scores keep the source order', async () => {
  const ranked = adapter('r', {
    async search() {
      return [item('r', 1), { ...item('r', 2), title: 'Pricing page' }, { ...item('r', 3), tags: ['pricing'] }, item('r', 4)];
    },
  });
  const res = await fanOut({ query: 'pricing', kind: 'websites', limit: 4 }, ctx, undefined, [ranked]);
  assert.deepEqual(res.results.map((r) => r.title), ['Pricing page', 'r-3', 'r-1', 'r-4']);
});

test('one chatty source cannot fill all slots when ranking is on', async () => {
  const chatty = adapter('chatty', {
    async search() {
      return Array.from({ length: 10 }, (_, n) => ({ ...item('chatty', n), title: `pricing ${n}` }));
    },
  });
  const res = await fanOut({ query: 'pricing', kind: 'websites', limit: 4 }, ctx, undefined, [chatty, adapter('quiet')]);
  assert.equal(res.results.filter((r) => r.source === 'quiet').length, 2);
});

test('inactive sources are skipped with their reason, kind and source filters apply', async () => {
  const off = adapter('off', {
    status() {
      return { ...baseStatus(stubAdapter('off')), state: 'disabled', reason: 'no key' };
    },
  });
  const images = adapter('img', { kinds: ['images'] });
  const res = await fanOut(params, ctx, undefined, [adapter('a'), off, images]);
  assert.deepEqual(res.skipped, [{ id: 'off', state: 'disabled', reason: 'no key' }]);
  assert.equal(res.sources.img, undefined);
  const only = await fanOut(params, ctx, ['a', 'nope'], [adapter('a'), adapter('b')]);
  assert.equal(only.sources.b, undefined);
  assert.equal(only.sources.nope?.error, 'unknown source id');
});

test('items of a different kind than requested are dropped', async () => {
  const mixed = adapter('m', {
    async search() {
      return [item('m', 1, 'screens'), item('m', 2, 'websites')];
    },
  });
  const res = await fanOut(params, ctx, undefined, [mixed]);
  assert.deepEqual(res.results.map((r) => r.title), ['m-2']);
});

test('list_sources covers every planned source with an honest state', () => {
  const states = Object.fromEntries(listSources(ctx).map((s) => [s.id, s.state]));
  assert.deepEqual(states, {
    unsplash: 'disabled',
    pexels: 'disabled',
    pixabay: 'disabled',
    openverse: 'active',
    wikimedia: 'active',
    artic: 'active',
    met: 'active',
    clevelandart: 'active',
    nasa: 'active',
    rijksmuseum: 'active',
    polyhaven: 'active',
    openmoji: 'active',
    svgl: 'active',
    arena: 'disabled',
    dribbble: 'link-only',
    refero: 'disabled',
    lazyweb: 'disabled',
    siteinspire: 'disabled',
    onepagelove: 'unavailable',
    landbook: 'disabled',
    mobbin: 'external',
    pixlpin: 'external',
    vibecode: 'active',
    'component.gallery': 'active',
    material3: 'active',
    'design-system-docs': 'active',
    adele: 'active',
    figma: 'disabled',
    shadcn: 'active',
    magicui: 'active',
    aceternity: 'active',
    '21st': 'disabled',
    iconify: 'active',
    fontsource: 'active',
    googlefonts: 'active',
    fontshare: 'active',
    lospec: 'active',
    'local-palettes': 'active',
    colormind: 'disabled',
  });
});

test('an empty font or palette search explains what the sources can match', async () => {
  const none = (id: string, kind: InspirationItem['kind']) => adapter(id, { kinds: [kind], async search() { return []; } });
  const ctx = makeCtx({}, fakeNet({}));
  const fonts = await fanOut({ query: 'geometric sans', kind: 'fonts', limit: 5 }, ctx, undefined, [none('f', 'fonts')]);
  assert.match(fonts.hint ?? '', /family name/);
  const palettes = await fanOut({ query: 'sunset warm', kind: 'palettes', limit: 5 }, ctx, undefined, [none('p', 'palettes')]);
  assert.match(palettes.hint ?? '', /hex/);
  const hexSeed = await fanOut({ query: '#3366ff', kind: 'palettes', limit: 5 }, ctx, undefined, [none('p', 'palettes')]);
  assert.equal(hexSeed.hint, undefined);
  const found = await fanOut({ query: 'inter', kind: 'fonts', limit: 5 }, ctx, undefined, [adapter('f', { kinds: ['fonts'], async search() { return [item('f', 1, 'fonts')]; } })]);
  assert.equal(found.hint, undefined, 'no hint when there are results');
  const icons = await fanOut({ query: 'zzz', kind: 'icons', limit: 5 }, ctx, undefined, [none('i', 'icons')]);
  assert.equal(icons.hint, undefined);
});

test('Land-book is marked experimental in its status, other sources are not', () => {
  const ctx = makeCtx({ DESIGN_SCOUT_ENABLE_LANDBOOK: '1' }, fakeNet({}));
  const status = listSources(ctx);
  assert.match(status.find((s) => s.id === 'landbook')?.experimental ?? '', /Cloudflare/);
  assert.deepEqual(status.filter((s) => s.experimental).map((s) => s.id), ['landbook']);
  assert.equal(status.find((s) => s.id === 'landbook')?.state, 'active', 'stays opt-in and usable');
});

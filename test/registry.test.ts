import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fanOut, listSources } from '../src/registry.js';
import type { Adapter, InspirationItem } from '../src/types.js';
import { fakeNet, makeCtx } from './helpers.js';

function item(source: string, n: number, kind: InspirationItem['kind'] = 'websites'): InspirationItem {
  return { source, kind, title: `${source}-${n}`, url: `https://x.test/${source}/${n}`, attribution: 'a', tags: [] };
}

function adapter(id: string, over: Partial<Adapter> = {}): Adapter {
  return {
    id,
    name: id,
    kinds: ['websites'],
    access: 'test',
    env: [],
    docs: 'https://x.test',
    status() {
      return { id, name: id, kinds: ['websites'], access: 'test', env: [], docs: '', state: 'active' };
    },
    async search() {
      return [item(id, 1), item(id, 2), item(id, 3)];
    },
    ...over,
  };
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

test('inactive sources are skipped with their reason, kind and source filters apply', async () => {
  const off = adapter('off', {
    status() {
      return { id: 'off', name: 'off', kinds: ['websites'], access: '', env: [], docs: '', state: 'disabled', reason: 'no key' };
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
    refero: 'disabled',
    siteinspire: 'disabled',
    onepagelove: 'unavailable',
    arena: 'disabled',
    landbook: 'disabled',
    'component.gallery': 'active',
    material3: 'active',
    dribbble: 'link-only',
    mobbin: 'external',
  });
});

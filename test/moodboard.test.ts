import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefTerms, buildMoodboard } from '../src/moodboard.js';
import type { Adapter, InspirationItem, Kind } from '../src/types.js';
import { fakeNet, makeCtx, stubAdapter } from './helpers.js';

const ctx = makeCtx({}, fakeNet({}));

function make(id: string, kind: Kind, count = 3, extra: Partial<InspirationItem> = {}): Adapter {
  return stubAdapter(id, {
    kinds: [kind],
    async search() {
      return Array.from({ length: count }, (_, n) => ({
        source: id,
        kind,
        title: `${id} ${n}`,
        url: `https://${id}.test/${n}`,
        attribution: `by ${id}`,
        license: { name: 'CC0', commercial_use: true, attribution_required: false },
        tags: [],
        ...extra,
      }));
    },
  });
}

test('terms come from the brief without stop words and hex colors', () => {
  assert.deepEqual(briefTerms('calm fintech dashboard, blue'), ['calm', 'fintech', 'dashboard', 'blue']);
  assert.deepEqual(briefTerms('I want a playful app for the kids, with #ff8a00 and ff8a00 accents and more words here'), ['playful', 'kids', 'accents', 'words']);
});

test('only the requested kinds are built, every item has source, url and attribution, a failing source is reported', async () => {
  const bad = stubAdapter('badfonts', {
    kinds: ['fonts'],
    async search() {
      throw new Error('boom');
    },
  });
  const adapters = [make('photos', 'images'), make('fontsrc', 'fonts'), bad, make('iconsrc', 'icons'), make('screensrc', 'screens')];
  const board = await buildMoodboard({ brief: 'calm fintech dashboard, blue', kinds: ['images', 'fonts'], adapters }, ctx);
  assert.deepEqual(Object.keys(board.sections).sort(), ['fonts', 'images']);
  for (const items of Object.values(board.sections)) {
    assert.ok(items && items.length > 0);
    for (const i of items) {
      assert.ok(i.source && i.url && i.attribution && i.license?.name);
    }
  }
  assert.equal(board.sources.fonts?.badfonts?.ok, false);
  assert.equal(board.sources.fonts?.fontsrc?.ok, true);
  assert.equal(board.sources.images?.photos?.ok, true);
  assert.equal(board.truncated, false);
});

test('a hex color in the brief adds a computed palette; the color of the first image is the fallback', async () => {
  const palette = stubAdapter('pal', {
    kinds: ['palettes'],
    async search(p) {
      return [{ source: 'pal', kind: 'palettes', title: p.query, url: 'https://pal.test/x', attribution: 'computed', tags: [] }];
    },
  });
  const withHex = await buildMoodboard({ brief: 'bank app #3366ff', kinds: ['palettes'], adapters: [palette] }, ctx);
  assert.equal(withHex.base_color, '#3366ff');
  assert.match(withHex.sections.palettes?.[0]?.title ?? '', /#3366ff/);

  const fromImage = await buildMoodboard({ brief: 'bank app', kinds: ['images', 'palettes'], adapters: [make('photos', 'images', 1, { extra: { color: '#ff8a00' } }), palette] }, ctx);
  assert.equal(fromImage.base_color, '#ff8a00');
});

test('duplicates across sections are dropped and the output stays under the size cap', async () => {
  const same = make('a', 'images', 1);
  const dupe = stubAdapter('b', { kinds: ['icons'], search: async () => [{ source: 'b', kind: 'icons', title: 'a 0', url: 'https://a.test/0', attribution: 'x', tags: [] }] });
  const board = await buildMoodboard({ brief: 'anything', kinds: ['images', 'icons'], adapters: [same, dupe] }, ctx);
  assert.equal(board.sections.icons?.length, 0);
  assert.ok(board.deduplicated >= 1);

  const big = make('big', 'images', 12, { description: 'x'.repeat(150), tags: Array.from({ length: 40 }, (_, n) => `tag-number-${n}-`.repeat(8)) });
  const huge = await buildMoodboard({ brief: 'anything', kinds: ['images'], perKind: 12, maxChars: 4000, adapters: [big] }, ctx);
  assert.ok(JSON.stringify(huge).length <= 4000);
  assert.equal(huge.truncated, true);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adele } from '../../src/adapters/adele.js';
import { colormind } from '../../src/adapters/colormind.js';
import { getIconSvg } from '../../src/adapters/iconify.js';
import { getMagicUiComponent } from '../../src/adapters/magicui.js';
import { getShadcnComponent } from '../../src/adapters/shadcn.js';
import { createContext } from '../../src/context.js';
import { ADAPTERS } from '../../src/registry.js';
import { SourceError, type Kind } from '../../src/types.js';

// Opt-in: DESIGN_SCOUT_LIVE=1 npm run test:live. One real request per key-free source, sequential.
// The test file never prints or needs a key. Colormind additionally needs DESIGN_SCOUT_ENABLE_COLORMIND=1.
const live = process.env.DESIGN_SCOUT_LIVE === '1';
const ctx = createContext({ DESIGN_SCOUT_ENABLE_COLORMIND: process.env.DESIGN_SCOUT_ENABLE_COLORMIND });

const CASES: Array<{ id: string; kind: Kind; query: string; params?: Record<string, unknown> }> = [
  { id: 'iconify', kind: 'icons', query: 'arrow' },
  { id: 'fontsource', kind: 'fonts', query: 'inter' },
  { id: 'googlefonts', kind: 'fonts', query: 'inter' },
  { id: 'fontshare', kind: 'fonts', query: 'satoshi' },
  { id: 'openverse', kind: 'images', query: 'sunset' },
  { id: 'wikimedia', kind: 'images', query: 'sunset' },
  { id: 'artic', kind: 'images', query: 'poster' },
  { id: 'met', kind: 'images', query: 'poster' },
  { id: 'clevelandart', kind: 'images', query: 'poster' },
  { id: 'nasa', kind: 'images', query: 'nebula' },
  { id: 'rijksmuseum', kind: 'images', query: 'windmill' },
  { id: 'polyhaven', kind: '3d-assets', query: 'brick' },
  { id: 'svgl', kind: 'icons', query: 'github' },
  { id: 'openmoji', kind: 'emoji', query: 'heart' },
  { id: 'shadcn', kind: 'code-components', query: 'button' },
  { id: 'magicui', kind: 'code-components', query: 'marquee' },
  { id: 'aceternity', kind: 'code-components', query: 'spotlight' },
  { id: 'design-system-docs', kind: 'design-systems', query: 'button' },
  { id: 'lospec', kind: 'palettes', query: 'pico-8' },
  { id: 'material3', kind: 'components', query: 'date picker' },
  { id: 'component.gallery', kind: 'components', query: 'date picker' },
];

for (const c of CASES) {
  test(`live: ${c.id} answers a ${c.kind} search`, { skip: !live }, async (t) => {
    const adapter = ADAPTERS.find((a) => a.id === c.id)!;
    let items;
    try {
      items = await adapter.search!({ query: c.query, kind: c.kind, limit: 3, ...c.params }, ctx);
    } catch (err) {
      // A busy upstream (retries already used up) says nothing about the contract: skip with a message.
      // Everything else, including a changed response shape, still fails.
      if (err instanceof SourceError && err.transient) {
        t.skip(`${c.id} is temporarily unavailable upstream: ${err.message}`);
        return;
      }
      throw err;
    }
    assert.ok(items.length > 0, `${c.id} returned no items`);
    for (const i of items) {
      assert.match(i.url, /^https?:\/\//, c.id);
      assert.ok(i.attribution.length > 10, `${c.id}: attribution`);
    }
  });
}

test('live: adele snapshot needs no network', { skip: !live }, async () => {
  assert.ok((await adele.search!({ query: 'carbon', kind: 'design-systems', limit: 3 }, ctx)).length > 0);
});

test('live: icon SVG with license', { skip: !live }, async () => {
  const icon = await getIconSvg('lucide:arrow-right', ctx);
  assert.match(icon.svg, /^<svg/);
  assert.ok(icon.license.spdx);
});

test('live: shadcn button code and Magic UI marquee code', { skip: !live }, async () => {
  assert.ok((await getShadcnComponent('button', undefined, ctx)).files[0]!.content.length > 100);
  assert.ok((await getMagicUiComponent('marquee', ctx)).files[0]!.content.length > 100);
});

test('live: colormind (only with DESIGN_SCOUT_ENABLE_COLORMIND=1)', { skip: !live || process.env.DESIGN_SCOUT_ENABLE_COLORMIND !== '1' }, async () => {
  const items = await colormind.search!({ query: '#2c2b2c', kind: 'palettes', limit: 1 }, ctx);
  assert.equal((items[0]!.extra?.colors as string[]).length, 5);
});

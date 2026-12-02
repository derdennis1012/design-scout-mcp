import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arenaChannelContents } from '../../src/adapters/arena.js';
import { createContext } from '../../src/context.js';
import { fanOut } from '../../src/registry.js';

// Opt-in: DESIGN_SCOUT_LIVE=1 npm run test:live. Only key-free sources, a handful of requests.
const live = process.env.DESIGN_SCOUT_LIVE === '1';
const ctx = createContext({});

test('live: component.gallery and Material 3 return links for "date picker"', { skip: !live }, async () => {
  const res = await fanOut({ query: 'date picker', kind: 'components', limit: 10 }, ctx);
  assert.equal(res.sources['component.gallery']?.ok, true, JSON.stringify(res.sources));
  assert.equal(res.sources.material3?.ok, true, JSON.stringify(res.sources));
  assert.ok(res.results.some((r) => r.source === 'component.gallery'));
  assert.ok(res.results.some((r) => r.url === 'https://m3.material.io/components/date-pickers/overview'));
});

test('live: Are.na public channel contents without a token', { skip: !live }, async () => {
  const items = await arenaChannelContents('arena-influences', 3, ctx);
  assert.ok(items.length > 0);
  assert.ok(items.every((i) => i.url.startsWith('https://www.are.na/block/')));
});

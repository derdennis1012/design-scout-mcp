import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapRecord, parseCatalog, pickGroups, vibecode } from '../src/adapters/vibecode.js';
import { pixlpin } from '../src/adapters/pixlpin.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

const p = (query: string, kind: SearchParams['kind'] = 'screens', limit = 10, extra: Partial<SearchParams> = {}): SearchParams => ({ query, kind, limit, ...extra });
const S = 'https://design-library.staticfiles.net/';
const GROUPS = JSON.parse(fixture('vibecode-groups.json')) as Record<string, unknown>;

function net() {
  return fakeNet({
    [`${S}catalog.json`]: { body: fixture('vibecode-catalog.json') },
    [`${S}robots.txt`]: { body: '# content signals only\n' },
    ...Object.fromEntries(
      [
        ['screen', 'aaa111'],
        ['flow', 'bbb222'],
        ['screen', 'ccc333'],
        ['page', 'ddd444'],
      ].map(([kind, id]) => [`${S}groups/${kind}/${id}.json`, { body: JSON.stringify(GROUPS[id as string]) }]),
    ),
  });
}

test('vibecode: maps screens with product page, archive images, platform and attribution', async () => {
  const n = net();
  const items = await vibecode.search!(p('onboarding'), makeCtx({}, n));
  const first = items[0]!;
  assert.equal(first.source, 'vibecode');
  assert.equal(first.kind, 'screens');
  assert.equal(first.url, 'https://www.vibecodeapp.com/design-library/apps/binance');
  assert.equal(first.extra?.origin_page, 'https://inspicado.com/apps/binance');
  assert.ok(first.image_url!.startsWith(S));
  assert.equal(first.platform, 'iOS');
  assert.match(first.attribution, /Vibecode Design Library.*screenshot belongs to the owner of Binance/);
  assert.equal(first.extra?.license, 'Screenshot belongs to the product owner (no license granted)');
  assert.match(n.calls[0]!.headers['user-agent'] ?? '', /^design-scout-mcp\//);
});

test('vibecode: images and steps outside the archive host are dropped, bad group files are never requested', async () => {
  const n = net();
  const items = await vibecode.search!(p('onboarding', 'any'), makeCtx({}, n));
  assert.ok(items.every((i) => i.image_url!.startsWith(S)));
  assert.ok(!items.some((i) => i.id === 'bad'));
  const flow = items.find((i) => i.kind === 'flows')!;
  assert.equal(flow.extra?.steps_count, 2);
  assert.ok(n.calls.every((c) => c.url.startsWith(S)), 'only the archive host is requested');
  assert.ok(!n.calls.some((c) => /evil|\.\./.test(c.url)));
});

test('vibecode: kind selects screens, flows or web pages; platform filters', async () => {
  assert.deepEqual((await vibecode.search!(p('onboarding', 'flows'), makeCtx({}, net()))).map((i) => i.kind), ['flows']);
  const web = await vibecode.search!(p('business', 'websites'), makeCtx({}, net()));
  assert.equal(web[0]!.kind, 'websites');
  const ios = await vibecode.search!(p('onboarding', 'screens', 10, { platform: 'ios' }), makeCtx({}, net()));
  assert.ok(ios.length > 0 && ios.every((i) => i.platform === 'iOS'));
});

test('vibecode: one result per product first, limit honored, no match is empty', async () => {
  const items = await vibecode.search!(p('onboarding', 'any', 3), makeCtx({}, net()));
  assert.equal(items.length, 3);
  assert.deepEqual(await vibecode.search!(p('zzzzqq'), makeCtx({}, net())), []);
  assert.deepEqual(await vibecode.search!(p('a'), makeCtx({}, net())), []);
});

test('vibecode: catalog shape, product name hits rank first, kinds alternate', () => {
  assert.throws(() => parseCatalog({}), /unexpected shape/);
  const groups = parseCatalog(JSON.parse(fixture('vibecode-catalog.json')));
  assert.equal(groups.length, 4, 'foreign and path-traversal files are dropped');
  const picked = pickGroups(groups, ['duolingo'], ['screen', 'flow']);
  assert.deepEqual(picked.map((g) => g.kind), ['screen', 'flow']);
});

test('vibecode: errors surface, a single broken group file does not fail the search', async () => {
  const down = fakeNet({ [`${S}catalog.json`]: { status: 503, body: 'down' } });
  await assert.rejects(() => vibecode.search!(p('onboarding'), makeCtx({}, down)));
  const n = fakeNet({
    [`${S}catalog.json`]: { body: fixture('vibecode-catalog.json') },
    [`${S}groups/screen/aaa111.json`]: { body: JSON.stringify(GROUPS.aaa111) },
  });
  const items = await vibecode.search!(p('onboarding', 'any'), makeCtx({}, n));
  assert.ok(items.length > 0);
  assert.equal(mapRecord({ kind: 'screen', name: 'X', image: 'http://design-library.staticfiles.net/a.webp' }), undefined);
});

test('pixlpin: is an external pointer to its own MCP server and makes no request', () => {
  const s = pixlpin.status(makeCtx({}, net()));
  assert.equal(s.state, 'external');
  assert.match(s.setup ?? '', /https:\/\/pixlpin\.com\/api\/mcp/);
  assert.equal(pixlpin.search, undefined);
});

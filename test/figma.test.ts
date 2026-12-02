import assert from 'node:assert/strict';
import { test } from 'node:test';
import { figma, figmaFileComponents } from '../src/adapters/figma.js';
import { fanOut } from '../src/registry.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

const p = (query: string, kind: SearchParams['kind'] = 'components', limit = 10): SearchParams => ({ query, kind, limit });
const ENV = { FIGMA_TOKEN: 'figd_secret_token', FIGMA_TEAM_ID: '1234567890' };

test('figma: searches team components by name and sends the token header', async () => {
  const net = fakeNet({
    'https://api.figma.com/v1/teams/1234567890/components?page_size=500&after=4242': { body: fixture('figma-team-components-page2.json') },
    'https://api.figma.com/v1/teams/1234567890/components': { body: fixture('figma-team-components.json') },
  });
  const items = await figma.search!(p('button'), makeCtx(ENV, net));
  assert.deepEqual(items.map((i) => i.title), ['Button / Primary', 'Button / Ghost'], 'second page is read through the cursor');
  assert.equal(items[0]!.url, 'https://www.figma.com/design/abcDEF123456?node-id=12-34');
  assert.equal(items[0]!.kind, 'components');
  assert.match(items[0]!.attribution, /your own Figma library/);
  assert.ok(items[0]!.tags.includes('Buttons'));
  assert.equal(net.calls[0]!.headers['x-figma-token'], 'figd_secret_token');
});

test('figma: styles and any-kind searches', async () => {
  const net = fakeNet({
    'https://api.figma.com/v1/teams/1234567890/styles': { body: fixture('figma-team-styles.json') },
    'https://api.figma.com/v1/teams/1234567890/components': { body: JSON.stringify({ meta: { components: [] } }) },
  });
  const ctx = makeCtx(ENV, net);
  const styles = await figma.search!(p('brand', 'styles'), ctx);
  assert.deepEqual(styles.map((i) => [i.kind, i.title]), [['styles', 'Brand / Primary']]);
  assert.ok(styles[0]!.tags.includes('FILL'));
  const any = await figma.search!(p('heading', 'any'), ctx);
  assert.deepEqual(any.map((i) => i.title), ['Heading / Large']);
});

test('figma: file components tool filters by query and validates the key', async () => {
  const net = fakeNet({ 'https://api.figma.com/v1/files/abcDEF123456/components': { body: fixture('figma-file-components.json') } });
  const ctx = makeCtx(ENV, net);
  const items = await figmaFileComponents('abcDEF123456', 'card', 5, ctx);
  assert.deepEqual(items.map((i) => i.title), ['Card / Product']);
  assert.equal(items[0]!.url, 'https://www.figma.com/design/abcDEF123456?node-id=9-1');
  assert.equal((await figmaFileComponents('abcDEF123456', undefined, 5, ctx)).length, 2);
  await assert.rejects(figmaFileComponents('https://figma.com/design/abc', undefined, 5, ctx), /file_key/);
  await assert.rejects(figmaFileComponents('abcDEF123456', undefined, 5, makeCtx({}, net)), /FIGMA_TOKEN/);
});

test('figma: 403, 404 and 429 with Retry-After are reported without the token', async () => {
  const limited = fakeNet({ 'https://api.figma.com/': { status: 429, body: '{"status":429,"err":"Rate limit exceeded"}', headers: { 'retry-after': '120' } } });
  await assert.rejects(figma.search!(p('x'), makeCtx(ENV, limited)), /HTTP 429.*Retry-After: 120/);
  const forbidden = fakeNet({ 'https://api.figma.com/': { status: 403, body: '{"status":403,"err":"Invalid token figd_secret_token"}' } });
  const res = await fanOut(p('x'), makeCtx(ENV, forbidden), ['figma']);
  assert.match(res.sources.figma!.error!, /HTTP 403/);
  assert.ok(!JSON.stringify(res).includes('figd_secret_token'));
  const notFound = fakeNet({ 'https://api.figma.com/': { status: 404, body: '{"status":404,"err":"Not found"}' } });
  await assert.rejects(figmaFileComponents('abcDEF123456', undefined, 5, makeCtx(ENV, notFound)), /HTTP 404/);
});

test('figma: status explains what is missing; without a team id search finds nothing', async () => {
  assert.equal(figma.status(makeCtx({}, fakeNet({}))).state, 'disabled');
  const noTeam = makeCtx({ FIGMA_TOKEN: 'figd_x_token' }, fakeNet({}));
  assert.equal(figma.status(noTeam).state, 'active');
  assert.match(figma.status(noTeam).reason ?? '', /FIGMA_TEAM_ID/);
  assert.deepEqual(await figma.search!(p('button'), noTeam), []);
  await assert.rejects(figma.search!(p('button'), makeCtx({ FIGMA_TOKEN: 'figd_x_token', FIGMA_TEAM_ID: '../1' }, fakeNet({}))), /numeric team id/);
});

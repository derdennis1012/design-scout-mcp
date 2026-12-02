import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aceternity } from '../src/adapters/aceternity.js';
import { lazyweb } from '../src/adapters/lazyweb.js';
import { getMagicUiComponent, magicui } from '../src/adapters/magicui.js';
import { findRegistry, getShadcnComponent, loadDirectory, registryItemUrl, shadcn } from '../src/adapters/shadcn.js';
import { get21stComponent, twentyfirst } from '../src/adapters/twentyfirst.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, fakeRemote, fixture, makeCtx } from './helpers.js';

const p = (query: string, kind: SearchParams['kind'] = 'code-components', limit = 10, extra: Partial<SearchParams> = {}): SearchParams => ({ query, kind, limit, ...extra });
const open = (host: string) => ({ [`https://${host}/robots.txt`]: { body: 'User-agent: *\nAllow: /\n' } });

const SHADCN = {
  ...open('ui.shadcn.com'),
  'https://ui.shadcn.com/r/index.json': { body: fixture('shadcn-index.json') },
  'https://ui.shadcn.com/r/registries.json': { body: fixture('shadcn-registries.json') },
  'https://ui.shadcn.com/r/styles/new-york-v4/button.json': { body: fixture('shadcn-button.json') },
};

test('shadcn: finds core components with install command, license and docs link', async () => {
  const items = await shadcn.search!(p('button'), makeCtx({}, fakeNet(SHADCN)));
  const button = items.find((i) => i.id === 'button')!;
  assert.equal(button.kind, 'code-components');
  assert.equal(button.extra?.install, 'npx shadcn@latest add button');
  assert.equal(button.extra?.license, 'MIT');
  assert.match(button.url, /^https:\/\/ui\.shadcn\.com\/docs\/components\//);
  assert.match(button.attribution, /MIT/);
});

test('shadcn: registries from the directory are found by name and description', async () => {
  const items = await shadcn.search!(p('animate'), makeCtx({}, fakeNet(SHADCN)));
  const reg = items.find((i) => i.id === '@animate-ui')!;
  assert.ok(reg);
  assert.match(reg.attribution, /official shadcn registry directory/);
  assert.match(String(reg.extra?.install), /@animate-ui\/<item>/);
});

test('shadcn: a third-party registry is searched through its registry.json, only if it is in the directory', async () => {
  const net = fakeNet({
    ...SHADCN,
    ...open('animate-ui.com'),
    'https://animate-ui.com/r/registry.json': { body: fixture('foreign-registry.json') },
  });
  const ctx = makeCtx({}, net);
  const items = await shadcn.search!(p('background', 'code-components', 10, { registry: 'animate-ui' }), ctx);
  assert.ok(items.length >= 3);
  assert.ok(items.every((i) => i.extra?.registry === '@animate-ui'));
  assert.equal(items[0]!.extra?.install, 'npx shadcn@latest add @animate-ui/backgrounds-bubble');
  assert.match(items[0]!.attribution, /License: see the registry/);
  await assert.rejects(shadcn.search!(p('x', 'code-components', 10, { registry: '@evil-registry' }), ctx), /not in the shadcn registry directory/);
  assert.ok(net.calls.every((c) => c.url.startsWith('https://ui.shadcn.com/') || c.url.startsWith('https://animate-ui.com/')));
});

test('shadcn: registry URLs come only from the directory template and stay on its host', async () => {
  const ctx = makeCtx({}, fakeNet(SHADCN));
  const dir = await loadDirectory(ctx);
  assert.ok(dir.length >= 4);
  assert.ok(dir.every((e) => e.url.startsWith('https://') && e.url.includes('{name}')));
  const entry = await findRegistry(ctx, '@aceternity');
  assert.equal(registryItemUrl(entry, 'grid'), 'https://ui.aceternity.com/registry/grid.json');
  for (const bad of ['../x', 'a/b', 'a b', 'https://evil.test/x', '', 'x?y=1', '@scope/name']) {
    assert.throws(() => registryItemUrl(entry, bad), /invalid item name/, bad);
  }
  // A directory entry with a template that is not https, or without a name slot, is ignored.
  const hostile = fakeNet({
    ...open('ui.shadcn.com'),
    'https://ui.shadcn.com/r/registries.json': {
      body: JSON.stringify([
        { name: '@http', url: 'http://x.test/{name}.json' },
        { name: '@noslot', url: 'https://x.test/registry.json' },
        { name: 'nodash', url: 'https://x.test/{name}.json' },
        { name: '@ok', url: 'https://ok.test/r/{name}.json', homepage: 'https://ok.test' },
      ]),
    },
  });
  assert.deepEqual((await loadDirectory(makeCtx({}, hostile))).map((e) => e.name), ['@ok']);
});

test('shadcn: get_code_component returns files, dependencies and license; names are validated', async () => {
  const ctx = makeCtx({}, fakeNet(SHADCN));
  const c = await getShadcnComponent('button', undefined, ctx);
  assert.equal(c.name, 'button');
  assert.match(c.license, /MIT/);
  assert.ok(c.files.length >= 1 && c.files[0]!.content.includes('buttonVariants'));
  assert.ok(c.dependencies.length > 0);
  assert.equal(c.install, 'npx shadcn@latest add button');
  assert.equal(c.origin, 'https://ui.shadcn.com/r/styles/new-york-v4/button.json');
  await assert.rejects(getShadcnComponent('https://evil.test/x', undefined, ctx), /not a URL/);
  await assert.rejects(getShadcnComponent('../../etc', undefined, ctx), /not a URL/);
});

test('magic ui: lists only components, returns MIT code on request', async () => {
  const net = fakeNet({
    ...open('magicui.design'),
    'https://magicui.design/r/registry.json': { body: fixture('magicui-registry.json') },
    'https://magicui.design/r/marquee.json': { body: fixture('magicui-marquee.json') },
  });
  const ctx = makeCtx({}, net);
  const items = await magicui.search!(p('marquee'), ctx);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.url, 'https://magicui.design/docs/components/marquee');
  assert.equal(items[0]!.extra?.license, 'MIT');
  assert.equal(items[0]!.extra?.install, 'npx shadcn@latest add "https://magicui.design/r/marquee"');
  assert.deepEqual(await magicui.search!(p('index'), ctx), [], 'the style entry is not a component');
  const code = await getMagicUiComponent('marquee', ctx);
  assert.match(code.files[0]!.content, /Marquee/);
  assert.match(code.license, /MIT/);
  await assert.rejects(getMagicUiComponent('../x', ctx), /not a URL/);
});

test('aceternity: metadata, link and install command only, never code', async () => {
  const net = fakeNet({
    ...open('ui.aceternity.com'),
    'https://ui.aceternity.com/api/components': { body: fixture('aceternity-components.json') },
  });
  const items = await aceternity.search!(p('spotlight'), makeCtx({}, net));
  assert.ok(items.length >= 1);
  const s = items[0]!;
  assert.equal(s.extra?.install, 'npx shadcn@latest add @aceternity/spotlight');
  assert.match(s.attribution, /no source code is returned/);
  assert.ok(!JSON.stringify(s).includes('content'));
  assert.ok(s.tags.includes('hero') || s.tags.includes('components'));
  // The robots.txt of the real site allows exactly this path although /api/ is disallowed.
  const blocked = fakeNet({
    'https://ui.aceternity.com/robots.txt': { body: 'User-agent: *\nAllow: /api/components\nDisallow: /api/\n' },
    'https://ui.aceternity.com/api/components': { body: fixture('aceternity-components.json') },
  });
  assert.ok((await aceternity.search!(p('spotlight'), makeCtx({}, blocked))).length >= 1);
  const closed = fakeNet({ 'https://ui.aceternity.com/robots.txt': { body: 'User-agent: *\nDisallow: /api/\n' } });
  await assert.rejects(aceternity.search!(p('spotlight'), makeCtx({}, closed)), /disallows/);
});

test('21st: search uses the search tool only, schemas come from tools/list, code needs the explicit tool', async () => {
  const { remote, log } = fakeRemote(
    {
      search: () => ({ text: JSON.stringify({ results: [{ title: 'Pricing Card', url: 'https://21st.dev/x/pricing-card', description: 'A card', tags: ['pricing'] }] }) }),
      search_logo: () => ({ text: JSON.stringify([{ name: 'Acme', url: 'https://21st.dev/logos/acme' }]) }),
      get_component: () => ({ text: 'export default function PricingCard() {}' }),
    },
    { search: { properties: { query: {}, limit: {} }, required: ['query'] }, search_logo: { properties: { q: {} } }, get_component: { properties: { name: {} }, required: ['name'] } },
  );
  const ctx = makeCtx({ TWENTYFIRST_API_KEY: 'tf-key-1' }, fakeNet({}), remote);
  const items = await twentyfirst.search!(p('pricing', 'code-components', 4), ctx);
  assert.equal(items[0]!.title, 'Pricing Card');
  assert.equal(items[0]!.kind, 'code-components');
  assert.deepEqual(log[0], { tool: 'search', args: { query: 'pricing', limit: 4 } });
  const logos = await twentyfirst.search!(p('acme', 'icons'), ctx);
  assert.equal(logos[0]!.kind, 'icons');
  assert.match(logos[0]!.attribution, /trademarks/);
  assert.deepEqual(log[1], { tool: 'search_logo', args: { q: 'acme' } });
  assert.ok(!log.some((l) => l.tool === 'get_component'), 'search never fetches code');
  const code = await get21stComponent('pricing-card', ctx);
  assert.match(code.content, /PricingCard/);
  assert.match(code.notice, /quota/);
  assert.deepEqual(log[2], { tool: 'get_component', args: { name: 'pricing-card' } });
});

test('21st: no key, no tool and plain-text answers', async () => {
  assert.equal(twentyfirst.status(makeCtx({}, fakeNet({}))).state, 'disabled');
  await assert.rejects(get21stComponent('x', makeCtx({}, fakeNet({}))), /TWENTYFIRST_API_KEY/);
  const none = fakeRemote({ other: () => ({ text: '{}' }) });
  await assert.rejects(twentyfirst.search!(p('x'), makeCtx({ TWENTYFIRST_API_KEY: 'k1234' }, fakeNet({}), none.remote)), /offers: other/);
  const text = fakeRemote({ search: () => ({ text: 'Found:\n- [Hero](https://21st.dev/h/hero): big hero section\n- [Evil](javascript:alert(1))' }) }, { search: { properties: { query: {} } } });
  const items = await twentyfirst.search!(p('hero'), makeCtx({ TWENTYFIRST_API_KEY: 'k1234' }, fakeNet({}), text.remote));
  assert.deepEqual(items.map((i) => i.title), ['Hero']);
  assert.equal(text.closed(), 1);
  const err = fakeRemote({ search: () => ({ text: 'quota exceeded', isError: true }) }, { search: { properties: { query: {} } } });
  await assert.rejects(twentyfirst.search!(p('x'), makeCtx({ TWENTYFIRST_API_KEY: 'k1234' }, fakeNet({}), err.remote)), /quota exceeded/);
});

test('lazyweb: tool and argument names come from tools/list', async () => {
  const { remote, log } = fakeRemote(
    {
      lazyweb_ask_anything: () => ({ text: '{}' }),
      lazyweb_search: () => ({ text: fixture('lazyweb-search.json') }),
    },
    { lazyweb_search: { properties: { query: {}, per_page: {} }, required: ['query'] } },
  );
  const ctx = makeCtx({ LAZYWEB_TOKEN: 'lw-token-1' }, fakeNet({}), remote);
  const items = await lazyweb.search!({ query: 'checkout', kind: 'screens', limit: 5 }, ctx);
  assert.equal(items.length, 2);
  assert.deepEqual(log[0], { tool: 'lazyweb_search', args: { query: 'checkout', per_page: 5 } });
  assert.equal(items[0]!.kind, 'screens');
  assert.match(items[0]!.attribution, /lazyweb\.com/);
  assert.equal(items[0]!.image_url, 'https://cdn.lazyweb.test/a.png');
  assert.equal(lazyweb.status(makeCtx({}, fakeNet({}))).state, 'disabled');
});

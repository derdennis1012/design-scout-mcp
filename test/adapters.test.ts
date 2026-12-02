import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, arenaChannelContents } from '../src/adapters/arena.js';
import { componentgallery } from '../src/adapters/componentgallery.js';
import { dribbble, dribbbleMyShots, dribbbleSearchLink } from '../src/adapters/dribbble.js';
import { landbook, resolvePath } from '../src/adapters/landbook.js';
import { material3 } from '../src/adapters/material3.js';
import { mobbin } from '../src/adapters/mobbin.js';
import { onepagelove } from '../src/adapters/onepagelove.js';
import { refero } from '../src/adapters/refero.js';
import { siteinspire } from '../src/adapters/siteinspire.js';
import { trackUnsplashDownload, unsplash } from '../src/adapters/unsplash.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, fakeRemote, fixture, makeCtx } from './helpers.js';

const p = (query: string, kind: SearchParams['kind'] = 'any', limit = 10): SearchParams => ({ query, kind, limit });

test('unsplash: maps photos with attribution, utm links and hotlinked urls', async () => {
  const net = fakeNet({ 'https://api.unsplash.com/search/photos': { body: fixture('unsplash-search.json') } });
  const ctx = makeCtx({ UNSPLASH_ACCESS_KEY: 'k' }, net);
  const items = await unsplash.search!({ ...p('desk', 'images'), orientation: 'landscape', color: 'black' }, ctx);
  assert.equal(items.length, 2);
  const first = items[0]!;
  assert.equal(first.source, 'unsplash');
  assert.equal(first.id, 'Dwu85P9SOIk');
  assert.equal(first.image_url, 'https://images.unsplash.com/photo-1?ixid=abc&w=1080');
  assert.match(first.url, /utm_source=design-scout-mcp&utm_medium=referral/);
  assert.match(first.attribution, /Photo by Jane Doe .*@janedoe\?utm_source=design-scout-mcp.* on Unsplash/);
  assert.deepEqual(first.tags, ['desk', 'minimal']);
  assert.equal(items[1]!.title, 'Untitled photo');
  const call = net.calls[0]!;
  assert.equal(call.headers.authorization, 'Client-ID k');
  assert.match(call.url, /orientation=landscape/);
  assert.match(call.url, /color=black/);
  assert.match(call.url, /per_page=10/);
});

test('unsplash: disabled without key, with setup hint', () => {
  const s = unsplash.status(makeCtx({}, fakeNet({})));
  assert.equal(s.state, 'disabled');
  assert.match(s.reason ?? '', /UNSPLASH_ACCESS_KEY/);
});

test('unsplash: download tracking calls the download endpoint and is never cached', async () => {
  const net = fakeNet({
    'https://api.unsplash.com/photos/abc/download': { body: '{"url":"https://images.unsplash.com/x"}' },
    'https://api.unsplash.com/photos/abc': { body: '{"links":{"download_location":"https://api.unsplash.com/photos/abc/download?ixid=1"}}' },
  });
  const ctx = makeCtx({ UNSPLASH_ACCESS_KEY: 'k' }, net);
  assert.deepEqual(await trackUnsplashDownload('abc', ctx), { tracked: true, photo_id: 'abc' });
  await trackUnsplashDownload('abc', ctx);
  // The photo lookup is cached, the download call is made every time.
  assert.equal(net.calls.filter((c) => c.url.includes('/download')).length, 2);
});

test('unsplash: rate limit gets a clear message', async () => {
  const net = fakeNet({ 'https://api.unsplash.com/search/photos': { status: 403, body: 'Rate Limit Exceeded' } });
  await assert.rejects(unsplash.search!(p('x', 'images'), makeCtx({ UNSPLASH_ACCESS_KEY: 'k' }, net)), /rate limit/i);
});

test('refero: screens, flows, sites via remote MCP tools with the documented names', async () => {
  const fake = fakeRemote({
    refero_search_screens: () => ({ text: fixture('refero-screens.json') }),
    refero_search_flows: () => ({ text: fixture('refero-flows.json') }),
    refero_search_sites: () => ({ text: fixture('refero-sites.json') }),
  });
  const ctx = makeCtx({ REFERO_TOKEN: 't' }, fakeNet({}), fake.remote);
  const screens = await refero.search!(p('pricing', 'screens'), ctx);
  assert.equal(screens[0]!.kind, 'screens');
  assert.equal(screens[0]!.title, 'Luma: Paywall & Subscription');
  assert.equal(screens[0]!.url, 'https://refero.design/pages/20c61554-3c93-4848-aeb1-e3c1ba62d99d');
  assert.ok(screens[0]!.tags.includes('Switch & Toggle'));
  assert.equal(screens[0]!.extra?.original_page, 'https://lu.ma/pricing');
  const flows = await refero.search!({ ...p('cancel', 'flows'), platform: 'ios' }, ctx);
  assert.equal(flows[0]!.id, '11201');
  const any = await refero.search!(p('luma', 'any'), ctx);
  assert.deepEqual(any.map((i) => i.kind), ['screens', 'websites']);
  assert.deepEqual(fake.log[0]!.args, { query: 'pricing', response_format: 'json', platform: 'web' });
  assert.equal(fake.log[1]!.args.platform, 'ios');
  assert.equal(fake.closed(), 3);
});

test('refero: tool errors surface with the message', async () => {
  const fake = fakeRemote({ refero_search_screens: () => ({ isError: true, text: '{"error":{"code":"NO_SUBSCRIPTION"}}' }) });
  const ctx = makeCtx({ REFERO_TOKEN: 't' }, fakeNet({}), fake.remote);
  await assert.rejects(refero.search!(p('x', 'screens'), ctx), /NO_SUBSCRIPTION/);
  assert.equal(fake.closed(), 1);
});

test('refero: get_item calls the flow tool with a number', async () => {
  const fake = fakeRemote({ refero_get_flow: () => ({ text: fixture('refero-flows.json').replace('"records"', '"x"') }) });
  const ctx = makeCtx({ REFERO_TOKEN: 't' }, fakeNet({}), fake.remote);
  await refero.getItem!('11201', ctx, { type: 'flow' });
  assert.deepEqual(fake.log[0], { tool: 'refero_get_flow', args: { flow_id: 11201, response_format: 'json' } });
});

test('siteinspire: reads the query property from the tool schema and maps results defensively', async () => {
  const fake = fakeRemote(
    { search_sites: () => ({ text: fixture('siteinspire-search.json') }) },
    { search_sites: { properties: { text: {}, limit: {} }, required: ['text'] } },
  );
  const ctx = makeCtx({ SITEINSPIRE_TOKEN: 't' }, fakeNet({}), fake.remote);
  const items = await siteinspire.search!(p('typography portfolio', 'websites'), ctx);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.title, 'Studio Example');
  assert.equal(items[0]!.url, 'https://www.siteinspire.com/websites/1234-studio-example');
  assert.equal(items[0]!.extra?.live_site, 'https://studio.example');
  assert.equal(items[0]!.image_url, 'https://cdn.siteinspire.example/1234.jpg');
  assert.deepEqual(items[0]!.tags, ['Portfolio', 'Typography']);
  assert.deepEqual(fake.log[0]!.args, { text: 'typography portfolio' });
});

test('siteinspire: disabled without token and explains the OAuth sign-in', () => {
  const s = siteinspire.status(makeCtx({}, fakeNet({})));
  assert.equal(s.state, 'disabled');
  assert.match(s.reason ?? '', /OAuth/);
  assert.match(s.reason ?? '', /robots\.txt/);
});

test('onepagelove: reports beta status, never sends requests, with or without a key', () => {
  for (const env of [{} as Record<string, string>, { ONEPAGELOVE_API_KEY: "k" }]) {
    const net = fakeNet({});
    const s = onepagelove.status(makeCtx(env, net));
    assert.equal(s.state, 'unavailable');
    assert.match(s.reason ?? '', /beta/i);
    assert.equal(onepagelove.search, undefined);
    assert.equal(net.calls.length, 0);
  }
});

test('arena: maps image blocks, skips channels, sends the bearer token', async () => {
  const net = fakeNet({ 'https://api.are.na/v3/search': { body: fixture('arena-contents.json') } });
  const ctx = makeCtx({ ARENA_TOKEN: 'tok' }, net);
  const items = await arena.search!(p('brutalism', 'images'), ctx);
  assert.equal(items.length, 3);
  assert.equal(items[0]!.source, 'arena');
  assert.match(items[0]!.url, /^https:\/\/www\.are\.na\/block\/\d+$/);
  assert.match(items[0]!.image_url ?? '', /^https:\/\/images\.are\.na\//);
  assert.match(items[0]!.attribution, /Are\.na/);
  assert.equal(net.calls[0]!.headers.authorization, 'Bearer tok');
  assert.match(net.calls[0]!.url, /type=Image%2CLink/);
});

test('arena: channel contents work without a token and reject URLs', async () => {
  const net = fakeNet({ 'https://api.are.na/v3/channels/arena-influences/contents': { body: fixture('arena-contents.json') } });
  const ctx = makeCtx({}, net);
  assert.equal((await arenaChannelContents('arena-influences', 5, ctx)).length, 3);
  assert.equal(net.calls[0]!.headers.authorization, undefined);
  await assert.rejects(arenaChannelContents('https://www.are.na/x/y', 5, ctx), /slug/);
  assert.equal(arena.status(ctx).state, 'disabled');
});

test('landbook: off by default, opt-in via env', () => {
  assert.equal(landbook.status(makeCtx({}, fakeNet({}))).state, 'disabled');
  assert.equal(landbook.status(makeCtx({ DESIGN_SCOUT_ENABLE_LANDBOOK: '1' }, fakeNet({}))).state, 'active');
  assert.equal(landbook.status(makeCtx({ DESIGN_SCOUT_ENABLE_LANDBOOK: 'true' }, fakeNet({}))).state, 'disabled');
});

test('landbook: queries map to section or category pages, never to search URLs', () => {
  assert.equal(resolvePath('hero section for a saas')?.path, '/sections/hero');
  assert.equal(resolvePath('pricing table')?.path, '/sections/pricing');
  assert.equal(resolvePath('portfolio')?.path, '/design/portfolio');
  assert.equal(resolvePath('something unrelated'), undefined);
});

test('landbook: fetches one section page with robots check and parses cards', async () => {
  const net = fakeNet({
    'https://land-book.com/robots.txt': { body: 'User-agent: *\nDisallow: /*?search=*\nDisallow: /admin/\n' },
    'https://land-book.com/sections/hero': { body: fixture('landbook-section.html') },
  });
  const ctx = makeCtx({ DESIGN_SCOUT_ENABLE_LANDBOOK: '1' }, net);
  const items = await landbook.search!(p('hero', 'any'), ctx);
  assert.deepEqual(items.map((i) => i.title), ['Acme & Analytics', 'Nova bank']);
  assert.equal(items[0]!.url, 'https://land-book.com/websites/12345-acme-analytics');
  assert.equal(items[0]!.image_url, 'https://cdn.land-book.example/12345.jpg');
  assert.equal(items[0]!.kind, 'screens');
  assert.deepEqual(net.calls.map((c) => c.url), ['https://land-book.com/robots.txt', 'https://land-book.com/sections/hero']);
  assert.equal(net.calls[1]!.headers['user-agent'], 'design-scout-mcp/test');
});

test('landbook: a bot challenge is reported, not bypassed', async () => {
  const net = fakeNet({
    'https://land-book.com/robots.txt': { body: '' },
    'https://land-book.com/sections/hero': { status: 403, body: fixture('landbook-challenge.html') },
  });
  const ctx = makeCtx({ DESIGN_SCOUT_ENABLE_LANDBOOK: '1' }, net);
  await assert.rejects(landbook.search!(p('hero'), ctx), /bot challenge/);
});

test('landbook: robots.txt disallow stops the request', async () => {
  const net = fakeNet({
    'https://land-book.com/robots.txt': { body: 'User-agent: *\nDisallow: /sections/\n' },
    'https://land-book.com/sections/hero': { body: fixture('landbook-section.html') },
  });
  await assert.rejects(landbook.search!(p('hero'), makeCtx({ DESIGN_SCOUT_ENABLE_LANDBOOK: '1' }, net)), /disallows/);
  assert.equal(net.calls.some((c) => c.url.endsWith('/sections/hero')), false);
});

test('component.gallery: resolves "date picker" to the datepicker page and returns links and metadata only', async () => {
  const net = fakeNet({
    'https://component.gallery/robots.txt': { body: 'User-agent: *\nContent-Signal: search=yes,ai-train=no,use=reference\nAllow: /\n' },
    'https://component.gallery/components/datepicker/': { body: fixture('componentgallery-datepicker.html') },
    'https://component.gallery/components/': { body: fixture('componentgallery-index.html') },
  });
  const items = await componentgallery.search!(p('date picker', 'components', 2), makeCtx({}, net));
  assert.equal(items.length, 2);
  assert.equal(items[0]!.title, 'Ant Design: Date picker');
  assert.equal(items[0]!.url, 'https://ant.design/components/date-picker');
  assert.ok(items[0]!.tags.includes('React'));
  assert.equal(items[0]!.image_url, undefined);
  assert.match(items[0]!.attribution, /ai-train=no, use=reference/);
  assert.ok(net.calls.length <= 4);
});

test('component.gallery: unknown component returns nothing', async () => {
  const net = fakeNet({
    'https://component.gallery/robots.txt': { body: '' },
    'https://component.gallery/components/': { body: fixture('componentgallery-index.html') },
  });
  assert.deepEqual(await componentgallery.search!(p('zzzzqq', 'components'), makeCtx({}, net)), []);
});

test('material3: links come from the sitemap, no page content is fetched', async () => {
  const net = fakeNet({
    'https://m3.material.io/robots.txt': { body: 'User-agent: *\nDisallow: /archive\nDisallow: /search.html\n' },
    'https://m3.material.io/sitemap.xml': { body: fixture('material3-sitemap.xml') },
  });
  const items = await material3.search!(p('date picker', 'components'), makeCtx({}, net));
  assert.equal(items.length, 1);
  assert.equal(items[0]!.url, 'https://m3.material.io/components/date-pickers/overview');
  assert.equal(items[0]!.title, 'Material Design 3: Date pickers');
  assert.equal((items[0]!.extra as { specs: string }).specs, 'https://m3.material.io/components/date-pickers/specs');
  assert.equal(net.calls.length, 2);
});

test('dribbble: search link only, own shots via the official API', async () => {
  assert.equal(dribbbleSearchLink('dark dashboard').url, 'https://dribbble.com/search/dark%20dashboard');
  assert.equal(dribbble.status(makeCtx({}, fakeNet({}))).state, 'link-only');
  assert.equal(dribbble.search, undefined);
  const net = fakeNet({ 'https://api.dribbble.com/v2/user/shots': { body: fixture('dribbble-shots.json') } });
  const shots = await dribbbleMyShots(5, makeCtx({ DRIBBBLE_ACCESS_TOKEN: 'd' }, net));
  assert.equal(shots[0]!.title, 'Mobile onboarding');
  assert.equal(shots[0]!.description, 'Concept for an onboarding flow');
  assert.equal(net.calls[0]!.headers.authorization, 'Bearer d');
  await assert.rejects(dribbbleMyShots(5, makeCtx({}, fakeNet({}))), /DRIBBBLE_ACCESS_TOKEN/);
});

test('mobbin: points to the official MCP', () => {
  const s = mobbin.status(makeCtx({}, fakeNet({})));
  assert.equal(s.state, 'external');
  assert.match(s.setup ?? '', /https:\/\/api\.mobbin\.com\/mcp/);
});

test('landbook: a query without a section or category keyword gives an empty result and no request', async () => {
  const net = fakeNet({});
  const items = await landbook.search!(p('something unrelated'), makeCtx({ DESIGN_SCOUT_ENABLE_LANDBOOK: '1' }, net));
  assert.deepEqual(items, []);
  assert.equal(net.calls.length, 0);
});

test('refero: get_item validates ids and merges extra', async () => {
  const fake = fakeRemote({ refero_get_screen: () => ({ text: '{}' }) });
  const ctx = makeCtx({ REFERO_TOKEN: 't' }, fakeNet({}), fake.remote);
  await assert.rejects(refero.getItem!('../etc', ctx, { type: 'screen' }), /UUID/);
  await assert.rejects(refero.getItem!('abc', ctx, { type: 'flow' }), /number/);
  assert.equal(fake.log.length, 0);
  const screen = { uuid: '20c61554-3c93-4848-aeb1-e3c1ba62d99d', refero_url: 'https://refero.design/pages/x', page_url: 'https://lu.ma/pricing' };
  const fake2 = fakeRemote({ refero_get_screen: () => ({ text: JSON.stringify(screen) }) });
  const out = (await refero.getItem!(screen.uuid, makeCtx({ REFERO_TOKEN: 't' }, fakeNet({}), fake2.remote), { type: 'screen' })) as { extra: Record<string, unknown> };
  assert.equal(out.extra.original_page, 'https://lu.ma/pricing');
  assert.deepEqual(out.extra.detail, screen);
});

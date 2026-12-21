import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ADAPTERS } from '../src/registry.js';
import { createServer } from '../src/server.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

async function connect(env: Record<string, string>, routes: Parameters<typeof fakeNet>[0]) {
  const net = fakeNet(routes);
  const server = createServer(makeCtx(env, net));
  const client = new Client({ name: 'test', version: '0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, net };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function textOf(res: Awaited<ReturnType<Client['callTool']>>): { isError: boolean; data: Record<string, any> } {
  const text = (res.content as Array<{ text: string }>)[0]!.text;
  return { isError: Boolean(res.isError), data: res.isError ? text : JSON.parse(text) };
}

test('tools/list exposes the documented tools with read-only hints', async () => {
  const { client } = await connect({}, {});
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'arena_channel_contents',
    'design_brief_moodboard',
    'dribbble_my_shots',
    'dribbble_search_link',
    'figma_file_components',
    'generate_palette',
    'get_code_component',
    'get_icon_svg',
    'get_item',
    'list_sources',
    'search_3d_assets',
    'search_code_components',
    'search_components',
    'search_design_systems',
    'search_emoji',
    'search_fonts',
    'search_icons',
    'search_images',
    'search_inspiration',
    'search_palettes',
    'track_image_use',
  ]);
  assert.equal(tools.find((t) => t.name === 'search_inspiration')!.annotations?.readOnlyHint, true);
  assert.equal(tools.find((t) => t.name === 'design_brief_moodboard')!.annotations?.readOnlyHint, true);
  assert.equal(tools.find((t) => t.name === 'track_image_use')!.annotations?.readOnlyHint, false);
});

test('search_inspiration merges sources, reports skipped sources and keeps attribution', async () => {
  const { client } = await connect(
    { UNSPLASH_ACCESS_KEY: 'k' },
    {
      'https://api.unsplash.com/search/photos': { body: fixture('unsplash-search.json') },
      'https://component.gallery/robots.txt': { body: '' },
      'https://component.gallery/components/datepicker/': { body: fixture('componentgallery-datepicker.html') },
      'https://component.gallery/components/': { body: fixture('componentgallery-index.html') },
      'https://m3.material.io/robots.txt': { body: '' },
      'https://m3.material.io/sitemap.xml': { body: fixture('material3-sitemap.xml') },
    },
  );
  const { data } = textOf(await client.callTool({ name: 'search_inspiration', arguments: { query: 'date picker', limit: 8 } }));
  const sources = new Set(data.results.map((r: { source: string }) => r.source));
  assert.deepEqual([...sources].sort(), ['component.gallery', 'material3', 'unsplash']);
  for (const r of data.results) {
    assert.ok(r.url.startsWith('https://'));
    assert.ok(r.attribution.length > 10);
  }
  assert.ok(data.skipped.some((s: { id: string; state: string }) => s.id === 'refero' && s.state === 'disabled'));
});

test('a failing source is reported inside a successful call', async () => {
  const { client } = await connect({ UNSPLASH_ACCESS_KEY: 'k' }, { 'https://api.unsplash.com/search/photos': { status: 500, body: 'x' } });
  const { isError, data } = textOf(await client.callTool({ name: 'search_images', arguments: { query: 'office' } }));
  assert.equal(isError, false);
  assert.equal(data.sources.unsplash.ok, false);
  assert.match(data.sources.unsplash.error, /HTTP 500/);
});

test('list_sources, dribbble link and input validation', async () => {
  const { client } = await connect({}, {});
  const list = textOf(await client.callTool({ name: 'list_sources', arguments: {} }));
  assert.equal(list.data.sources.length, ADAPTERS.length);
  const link = textOf(await client.callTool({ name: 'dribbble_search_link', arguments: { query: 'fintech' } }));
  assert.equal(link.data.url, 'https://dribbble.com/search/fintech');
  const bad = await client.callTool({ name: 'search_inspiration', arguments: { query: 'x', limit: 500 } });
  assert.equal(bad.isError, true);
});

test('track_image_use needs a key and get_item needs an active source', async () => {
  const { client } = await connect({}, {});
  assert.equal((await client.callTool({ name: 'track_image_use', arguments: { photo_id: 'a' } })).isError, true);
  assert.equal((await client.callTool({ name: 'get_item', arguments: { source: 'refero', id: 'a' } })).isError, true);
});

test('generate_palette computes schemes and contrast locally, and rejects bad colors', async () => {
  const { client, net } = await connect({}, {});
  const ok = textOf(await client.callTool({ name: 'generate_palette', arguments: { color: '#ff0000', scheme: 'complementary', contrast_with: '#ffffff' } }));
  assert.equal(ok.isError, false);
  assert.deepEqual(ok.data.schemes.complementary.map((c: { hex: string }) => c.hex), ['#ff0000', '#00ffff']);
  assert.equal(ok.data.contrast.ratio, 4);
  const all = textOf(await client.callTool({ name: 'generate_palette', arguments: { color: '36f' } }));
  assert.deepEqual(Object.keys(all.data.schemes), ['analogous', 'complementary', 'split-complementary', 'triadic', 'tetradic', 'tints', 'tones', 'shades']);
  assert.equal((await client.callTool({ name: 'generate_palette', arguments: { color: 'blue' } })).isError, true);
  assert.equal(net.calls.length, 0, 'no network request');
});

test('search_icons, search_fonts and get_code_component work through the MCP protocol', async () => {
  const { client } = await connect(
    {},
    {
      'https://api.iconify.design/robots.txt': { body: '' },
      'https://api.iconify.design/search': { body: fixture('iconify-search.json') },
      'https://api.fontsource.org/v1/fonts': { body: fixture('fontsource-fonts.json') },
      'https://fonts.google.com/': { status: 404, body: '' },
      'https://api.fontshare.com/v2/fonts': { body: fixture('fontshare-search.json') },
      'https://ui.shadcn.com/robots.txt': { body: '' },
      'https://ui.shadcn.com/r/styles/new-york-v4/button.json': { body: fixture('shadcn-button.json') },
    },
  );
  const icons = textOf(await client.callTool({ name: 'search_icons', arguments: { query: 'arrow', limit: 2, prefixes: ['lucide'] } }));
  assert.equal(icons.data.results.length, 2);
  assert.ok(icons.data.results.every((r: { kind: string; attribution: string }) => r.kind === 'icons' && /license/.test(r.attribution)));
  assert.match(icons.data.notice, /untrusted/);
  const fonts = textOf(await client.callTool({ name: 'search_fonts', arguments: { query: 'inter' } }));
  assert.ok(fonts.data.results.some((r: { source: string }) => r.source === 'fontsource'));
  assert.equal(fonts.data.sources.googlefonts.ok, false, 'one failing source does not fail the call');
  const code = textOf(await client.callTool({ name: 'get_code_component', arguments: { source: 'shadcn', name: 'button' } }));
  assert.match(code.data.component.license, /MIT/);
  assert.equal((await client.callTool({ name: 'get_code_component', arguments: { source: 'shadcn', name: 'https://evil.test/x' } })).isError, true);
  assert.equal((await client.callTool({ name: 'get_code_component', arguments: { source: '21st', name: 'x' } })).isError, true);
  assert.equal((await client.callTool({ name: 'search_code_components', arguments: { query: 'x y', registry: 'bad registry!' } })).isError, true);
});

test('search_inspiration with kind any does not search icons, fonts or code components', async () => {
  const { client, net } = await connect({}, {});
  const res = textOf(await client.callTool({ name: 'search_inspiration', arguments: { query: 'arrow', kind: 'any', limit: 5 } }));
  assert.ok(!('iconify' in res.data.sources) && !('fontsource' in res.data.sources) && !('shadcn' in res.data.sources));
  assert.ok(!net.calls.some((c) => c.url.includes('iconify') || c.url.includes('fontsource')));
  const icons = textOf(await client.callTool({ name: 'search_inspiration', arguments: { query: 'arrow', kind: 'icons', limit: 5 } }));
  assert.ok('iconify' in icons.data.sources);
});

test('over-long queries and identifiers are rejected before any request is made', async () => {
  const { client, net } = await connect({}, {});
  const long = 'a'.repeat(201);
  const cases: Array<[string, Record<string, unknown>]> = [
    ['search_inspiration', { query: long }],
    ['search_components', { query: long }],
    ['search_images', { query: long }],
    ['search_icons', { query: long }],
    ['search_fonts', { query: long }],
    ['search_palettes', { query: long }],
    ['search_code_components', { query: long }],
    ['search_design_systems', { query: long }],
    ['search_3d_assets', { query: long }],
    ['search_emoji', { query: long }],
    ['dribbble_search_link', { query: long }],
    ['arena_channel_contents', { channel: long }],
    ['figma_file_components', { file_key: 'abcDEF1234567', query: long }],
    ['get_item', { source: 'unsplash', id: long }],
    ['track_image_use', { photo_id: long }],
    ['generate_palette', { color: 'f'.repeat(41) }],
    ['search_icons', { query: 'arrow', sources: Array(41).fill('x') }],
  ];
  for (const [name, args] of cases) {
    const res = await client.callTool({ name, arguments: args });
    assert.equal(res.isError, true, `${name} should reject ${JSON.stringify(args).slice(0, 40)}`);
  }
  assert.equal(net.calls.length, 0);
  const ok = await client.callTool({ name: 'dribbble_search_link', arguments: { query: 'a'.repeat(200) } });
  assert.equal(ok.isError ?? false, false, '200 characters are still fine');
});

test('tool answers are compact JSON; list_sources is short by default and detailed on request', async () => {
  const { client } = await connect({}, {});
  const text = async (args: Record<string, unknown>) => ((await client.callTool({ name: 'list_sources', arguments: args })).content as Array<{ text: string }>)[0]!.text;
  const shortText = await text({});
  const fullText = await text({ detailed: true });
  assert.ok(!fullText.includes('\n'), 'no pretty-print whitespace');
  assert.ok(shortText.length < fullText.length / 2, `default list is ${shortText.length} characters, detailed ${fullText.length}`);
  assert.ok(shortText.length < 10_000);
  const rows = JSON.parse(shortText).sources as Array<Record<string, unknown>>;
  assert.equal(rows.length, ADAPTERS.length);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).filter((k) => ['license', 'terms', 'rate_limits', 'docs', 'access_note'].includes(k)), []);
    assert.ok(row.id && row.state && Array.isArray(row.kinds));
  }
  assert.ok(rows.some((r) => r.state === 'disabled' && r.reason && r.setup), 'disabled sources keep reason and setup');
  const one = JSON.parse(await text({ source: 'iconify' })).sources as Array<Record<string, unknown>>;
  assert.equal(one.length, 1);
  assert.ok(one[0]!.license && one[0]!.rate_limits && one[0]!.terms, 'a single source comes with all details');
  const unknown = await client.callTool({ name: 'list_sources', arguments: { source: 'nope' } });
  assert.equal(unknown.isError, true);
  assert.match((unknown.content as Array<{ text: string }>)[0]!.text, /unknown source id.*iconify/);
});

test('configured secrets are removed from successful answers too', async () => {
  const token = 'dribbble-token-0123456789';
  const { client } = await connect(
    { DRIBBBLE_ACCESS_TOKEN: token },
    { 'https://api.dribbble.com/v2/user/shots': { body: JSON.stringify([{ id: 1, title: `leak ${token} and ${encodeURIComponent(token)}`, html_url: `https://dribbble.com/shots/1?t=${token}`, tags: [token] }]) } },
  );
  const res = await client.callTool({ name: 'dribbble_my_shots', arguments: { limit: 3 } });
  const text = (res.content as Array<{ text: string }>)[0]!.text;
  assert.ok(!text.includes(token), text);
  assert.match(text, /leak \[redacted\]/);
});

const SEARCH_TOOLS = ['search_inspiration', 'search_components', 'search_images', 'search_icons', 'search_fonts', 'search_palettes', 'search_code_components', 'search_design_systems', 'search_3d_assets', 'search_emoji'];

test('search tools declare an outputSchema and answer with structuredContent next to the text block', async () => {
  const { client } = await connect(
    { UNSPLASH_ACCESS_KEY: 'k' },
    { 'https://api.unsplash.com/search/photos': { body: fixture('unsplash-search.json') } },
  );
  const { tools } = await client.listTools();
  for (const name of SEARCH_TOOLS) {
    const schema = tools.find((t) => t.name === name)!.outputSchema as { properties?: Record<string, unknown> } | undefined;
    assert.ok(schema?.properties && 'results' in schema.properties && 'sources' in schema.properties, `${name} has no outputSchema`);
  }
  assert.equal(tools.find((t) => t.name === 'list_sources')!.outputSchema, undefined);
  // The SDK validates structuredContent against the schema before it answers, so a successful call is a valid one.
  const res = await client.callTool({ name: 'search_images', arguments: { query: 'office', limit: 3 } });
  assert.notEqual(res.isError, true);
  const text = (res.content as Array<{ text: string }>)[0]!.text;
  assert.deepEqual(res.structuredContent, JSON.parse(text));
  const first = (res.structuredContent as { results: Array<{ license?: { name: string } }> }).results[0]!;
  assert.equal(first.license?.name, 'Unsplash License');
});

test('a secret echoed by a source is absent from structuredContent as well', async () => {
  const key = 'unsplash-secret-0123456789';
  const body = JSON.parse(fixture('unsplash-search.json')) as { results: Array<Record<string, unknown>> };
  body.results[0]!.description = `leak ${key} and ${encodeURIComponent(key)}`;
  const { client } = await connect({ UNSPLASH_ACCESS_KEY: key }, { 'https://api.unsplash.com/search/photos': { body: JSON.stringify(body) } });
  const res = await client.callTool({ name: 'search_images', arguments: { query: 'office' } });
  assert.notEqual(res.isError, true);
  const text = (res.content as Array<{ text: string }>)[0]!.text;
  const structured = JSON.stringify(res.structuredContent);
  assert.ok(text.includes('leak [redacted]'), 'the echo is there, redacted');
  assert.ok(structured.includes('leak [redacted]'));
  assert.ok(!text.includes(key) && !structured.includes(key) && !structured.includes(encodeURIComponent(key)));
});

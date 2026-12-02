import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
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
    'dribbble_my_shots',
    'dribbble_search_link',
    'get_item',
    'list_sources',
    'search_components',
    'search_images',
    'search_inspiration',
    'track_image_use',
  ]);
  assert.equal(tools.find((t) => t.name === 'search_inspiration')!.annotations?.readOnlyHint, true);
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
  assert.equal(list.data.sources.length, 10);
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

#!/usr/bin/env node
/**
 * Starts the built server over stdio like a real MCP client, calls real tools and stores the raw answers in
 * data/*.json. render.mjs turns those files into the README and website screenshots. Nothing is invented:
 * every value in the images comes from these files.
 *
 *   npm run build && node scripts/screenshots/capture.mjs
 *
 * Needs network access. Only key-free sources are used, so anyone can reproduce the data.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(here, 'data');
mkdirSync(out, { recursive: true });

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(root, 'dist', 'src', 'index.js')],
  // No keys on purpose: the screenshots show what works out of the box.
  env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' },
  stderr: 'inherit',
});
const client = new Client({ name: 'design-scout-screenshots', version: '0' });
await client.connect(transport);

const CALLS = [
  ['icons', 'search_icons', { query: 'shopping cart', prefixes: ['lucide', 'tabler', 'phosphor', 'ph'], limit: 8 }],
  ['icon-svg', 'get_icon_svg', { icon: 'lucide:shopping-cart' }],
  ['code', 'search_code_components', { query: 'button', limit: 8 }],
  ['code-get', 'get_code_component', { source: 'magicui', name: 'marquee' }],
  ['fonts', 'search_fonts', { query: 'grotesk', limit: 9 }],
  ['palette', 'generate_palette', { color: '#12939e', scheme: 'triadic', contrast_with: '#ffffff' }],
  ['systems', 'search_design_systems', { query: 'date picker', limit: 6 }],
  ['components', 'search_components', { query: 'date picker', limit: 6 }],
  ['images', 'search_images', { query: 'coworking office', commercial: true, limit: 8 }],
  ['palettes', 'search_palettes', { query: 'pico-8', limit: 3 }],
  ['inspiration', 'search_inspiration', { query: 'date picker', kind: 'components', limit: 3 }],
  ['arena', 'arena_channel_contents', { channel: 'arena-influences', limit: 3 }],
  ['dribbble-link', 'dribbble_search_link', { query: 'fintech dashboard' }],
  ['sources', 'list_sources', {}],
];

for (const [file, tool, args] of CALLS) {
  const started = Date.now();
  const res = await client.callTool({ name: tool, arguments: args });
  const text = res.content?.[0]?.text ?? '';
  let result;
  try { result = JSON.parse(text); } catch { result = text; }
  writeFileSync(join(out, `${file}.json`), JSON.stringify({ tool, arguments: args, isError: !!res.isError, ms: Date.now() - started, result }, null, 2) + '\n');
  console.log(`${res.isError ? 'ERROR' : 'ok'}\t${tool}\t${Date.now() - started} ms\t${file}.json`);
}
const { tools } = await client.listTools();
writeFileSync(join(out, 'tools.json'), JSON.stringify(tools.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })), null, 2) + '\n');
await client.close();

#!/usr/bin/env node
/**
 * Starts the built server over stdio like a real MCP client and calls every tool once.
 * Prints one line per tool. Sources that need a key report their state instead of failing the run.
 * Uses the network for the key-free sources (a handful of requests). Run with `npm run smoke:stdio`.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(root, 'dist', 'src', 'index.js')],
  env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' },
  stderr: 'inherit',
});
const client = new Client({ name: 'smoke', version: '0' });
await client.connect(transport);

const calls = [
  ['list_sources', {}],
  ['search_icons', { query: 'arrow right', prefixes: ['lucide'], limit: 3 }],
  ['get_icon_svg', { icon: 'lucide:arrow-right' }],
  ['search_fonts', { query: 'inter', limit: 4 }],
  ['search_palettes', { query: '#3366ff', limit: 3 }],
  ['generate_palette', { color: '#3366ff', scheme: 'triadic', contrast_with: '#ffffff' }],
  ['search_code_components', { query: 'marquee', limit: 3 }],
  ['get_code_component', { source: 'magicui', name: 'marquee' }],
  ['search_design_systems', { query: 'button', limit: 4 }],
  ['search_components', { query: 'date picker', limit: 4 }],
  ['search_images', { query: 'sunset', limit: 3, commercial: true }],
  ['search_inspiration', { query: 'date picker', kind: 'components', limit: 4 }],
  ['figma_file_components', { file_key: 'abcDEF123456', limit: 3 }],
  ['track_image_use', { photo_id: 'abc' }],
  ['get_item', { source: 'unsplash', id: 'abc' }],
  ['arena_channel_contents', { channel: 'arena-influences', limit: 2 }],
  ['dribbble_search_link', { query: 'fintech' }],
  ['dribbble_my_shots', { limit: 2 }],
];

const { tools } = await client.listTools();
const missing = tools.map((t) => t.name).filter((n) => !calls.some(([c]) => c === n));
if (missing.length) console.log(`NOT CALLED: ${missing.join(', ')}`);

let failed = 0;
for (const [name, args] of calls) {
  const started = Date.now();
  const res = await client.callTool({ name, arguments: args });
  const text = res.content?.[0]?.text ?? '';
  let summary;
  try {
    const data = JSON.parse(text);
    if (data.sources && !Array.isArray(data.sources)) {
      summary = `results=${data.results?.length ?? 0} sources=${Object.entries(data.sources).map(([k, v]) => `${k}:${v.ok ? v.count : 'ERR'}`).join(' ')}`;
    } else if (Array.isArray(data.sources)) summary = `sources=${data.sources.length}`;
    else if (data.results) summary = `results=${data.results.length}`;
    else summary = Object.keys(data).join(',');
  } catch {
    summary = text.slice(0, 120).replace(/\s+/g, ' ');
  }
  // A tool that needs a key or token is expected to return an error that says so.
  const expected = res.isError && /not set|not active|is not|file_key|token|key/i.test(text);
  if (res.isError && !expected) failed++;
  console.log(`${res.isError ? (expected ? 'NEEDS-CONFIG' : 'ERROR') : 'ok'}\t${name}\t${Date.now() - started} ms\t${summary}`);
}
await client.close();
console.log(failed ? `${failed} tool(s) failed unexpectedly` : `all ${calls.length} tools answered`);
process.exit(failed ? 1 : 0);

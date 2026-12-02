#!/usr/bin/env node
/**
 * Records the session that the website stage replays: an agent building a pricing page calls the built server over
 * stdio, exactly like an MCP client. Raw answers go to data/stage/*.json. Nothing on the website is invented: every
 * icon, font, color, component, photo and screen in the stage and in the kind tabs comes from these files.
 *
 *   npm run build && node scripts/screenshots/capture-stage.mjs
 *
 * Only key-free sources are used. Land-book is opt-in (DESIGN_SCOUT_ENABLE_LANDBOOK=1) and enabled here for the
 * screens kind; if its bot challenge blocks the request the answer records that error.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(here, 'data', 'stage');
mkdirSync(out, { recursive: true });

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(root, 'dist', 'src', 'index.js')],
  env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', DESIGN_SCOUT_ENABLE_LANDBOOK: '1' },
  stderr: 'inherit',
});
const client = new Client({ name: 'design-scout-stage', version: '0' });
await client.connect(transport);

async function call(file, tool, args) {
  const started = Date.now();
  const res = await client.callTool({ name: tool, arguments: args });
  const text = res.content?.[0]?.text ?? '';
  let result;
  try { result = JSON.parse(text); } catch { result = text; }
  const ms = Date.now() - started;
  writeFileSync(join(out, `${file}.json`), JSON.stringify({ tool, arguments: args, isError: !!res.isError, ms, result }, null, 2) + '\n');
  console.log(`${res.isError ? 'ERROR' : 'ok'}\t${tool}\t${ms} ms\t${file}.json`);
  return result;
}

const icons = await call('icons', 'search_icons', { query: 'check', prefixes: ['lucide', 'tabler', 'ph'], limit: 8 });
for (const [i, it] of (icons.results ?? []).slice(0, 8).entries()) await call(`icon-${i}`, 'get_icon_svg', { icon: it.id });
await call('fonts', 'search_fonts', { query: 'grotesk', category: 'sans-serif', limit: 8 });
await call('palette', 'generate_palette', { color: '#3d5afe', scheme: 'analogous', contrast_with: '#ffffff' });
await call('palettes', 'search_palettes', { query: 'pastel', limit: 4 });
await call('code', 'search_code_components', { query: 'card', limit: 6 });
await call('code-get', 'get_code_component', { source: 'shadcn', name: 'card' });
await call('images', 'search_images', { query: 'desk laptop', commercial: true, limit: 8, sources: ['openverse'] });
await call('systems', 'search_design_systems', { query: 'switch', limit: 6 });
await call('components', 'search_components', { query: 'toggle', limit: 6 });
await call('screens', 'search_inspiration', { query: 'pricing', kind: 'screens', limit: 8 });
await call('sources', 'list_sources', {});

// Logos for the "works with" dock and the client tabs, fetched through the server itself from Simple Icons (CC0;
// the logos remain trademarks of their owners).
const LOGOS = ['iconify', 'shadcnui', 'googlefonts', 'openverse', 'wikimediacommons', 'unsplash', 'pexels', 'pixabay', 'figma', 'materialdesign', 'ibm', 'antdesign', 'mantine', 'chakraui', 'atlassian', 'baseui', 'heroui', 'lospec', 'dribbble', 'lucide', 'phosphoricons', 'creativecommons', 'claude', 'cursor', 'visualstudiocode', 'windsurf', 'github', 'npm', 'buymeacoffee'];
const logos = {};
for (const slug of LOGOS) {
  const res = await client.callTool({ name: 'get_icon_svg', arguments: { icon: `simple-icons:${slug}` } });
  const r = JSON.parse(res.content?.[0]?.text ?? '{}');
  if (r.icon?.svg) logos[slug] = { svg: r.icon.svg, license: r.icon.license ?? r.icon.attribution ?? null };
  else console.log('no logo', slug);
}
writeFileSync(join(out, 'logos.json'), JSON.stringify(logos, null, 2) + '\n');
console.log(`ok\tlogos\t${Object.keys(logos).length}`);
await client.close();

// Media the website serves itself: photo thumbnails (CC0 only, attribution kept in images.json) and the OFL font
// files of the Fontsource results, so the page does not hotlink third-party hosts.
const media = join(out, 'media');
mkdirSync(media, { recursive: true });
const sharp = (await import('sharp')).default;
const ua = { 'user-agent': 'design-scout-mcp-website (+https://github.com/derdennis1012/design-scout-mcp)' };
const images = JSON.parse(readFileSync(join(out, 'images.json'), 'utf8')).result.results;
for (const it of images.filter((x) => x.extra?.license === 'cc0')) {
  const res = await fetch(it.image_url ?? it.thumbnail_url, { headers: ua });
  if (!res.ok) { console.log('skip photo', it.id, res.status); continue; }
  await sharp(Buffer.from(await res.arrayBuffer())).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 72 }).toFile(join(media, `photo-${it.id}.webp`));
}
const fonts = JSON.parse(readFileSync(join(out, 'fonts.json'), 'utf8')).result.results.filter((f) => f.source === 'fontsource');
for (const f of fonts) {
  for (const w of [400, 600]) {
    const res = await fetch(`https://cdn.jsdelivr.net/fontsource/fonts/${f.id}@latest/latin-${w}-normal.woff2`, { headers: ua });
    if (res.ok) writeFileSync(join(media, `font-${f.id}-${w}.woff2`), Buffer.from(await res.arrayBuffer()));
    else console.log('skip font', f.id, w, res.status);
  }
}
console.log('ok\tmedia');

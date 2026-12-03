#!/usr/bin/env node
/**
 * Records the data for the website's type wall, icon wall and logo dock, through the built server over stdio:
 * search_fonts for several styles (OFL font files of the Fontsource results are stored for the specimens),
 * search_icons for common interface words (the SVG bodies come from the @iconify-json packages of the same sets, so
 * hundreds of icons do not hit the Iconify rate limit), and the favicons of sources that have no Simple Icons logo
 * (fetched from their own sites; logos remain trademarks of their owners).
 *
 *   npm run build && node scripts/screenshots/capture-walls.mjs
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(here, 'data', 'stage');
const media = join(out, 'media');
mkdirSync(media, { recursive: true });
const ua = { 'user-agent': 'design-scout-mcp-website (+https://github.com/derdennis1012/design-scout-mcp)' };

const transport = new StdioClientTransport({ command: process.execPath, args: [join(root, 'dist', 'src', 'index.js')], env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }, stderr: 'inherit' });
const client = new Client({ name: 'design-scout-walls', version: '0' });
await client.connect(transport);
const call = async (name, args) => {
  const res = await client.callTool({ name, arguments: args });
  const text = res.content?.[0]?.text ?? '{}';
  if (res.isError) throw new Error(text.slice(0, 160));
  return JSON.parse(text);
};

// Fonts: several styles, Fontsource results get their 600 weight stored.
const FONT_QUERIES = [['grotesk', 'sans-serif'], ['serif', 'serif'], ['mono', 'monospace'], ['display', 'display'], ['slab', undefined], ['sans', 'sans-serif']];
const fonts = [];
const seen = new Set();
for (const [query, category] of FONT_QUERIES) {
  const r = await call('search_fonts', { query, ...(category ? { category } : {}), limit: 12 });
  for (const f of r.results ?? []) {
    if (f.source !== 'fontsource' || seen.has(f.id) || !/OFL|Apache|MIT/i.test(f.extra?.license ?? '')) continue;
    const file = join(media, `font-${f.id}-600.woff2`);
    if (!existsSync(file)) {
      const res = await fetch(`https://cdn.jsdelivr.net/fontsource/fonts/${f.id}@latest/latin-600-normal.woff2`, { headers: ua });
      if (!res.ok) continue;
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    }
    seen.add(f.id);
    fonts.push({ query, id: f.id, family: f.title, category: f.extra?.category, license: f.extra?.license, url: f.url, install: f.extra?.install });
  }
  console.log(`ok\tsearch_fonts ${query}\t${fonts.length}`);
}
writeFileSync(join(out, 'wall-fonts.json'), JSON.stringify({ tool: 'search_fonts', queries: FONT_QUERIES.map((q) => q[0]), fonts }, null, 2) + '\n');

// Icons: common interface words in three open sets. The result ids are cached in wall-icon-ids.json so a rerun does
// not query Iconify again. The SVG bodies come from the official @iconify-json packages of the same sets (the data
// Iconify serves), not from one API request per icon, to stay within Iconify's rate limits.
const ICON_QUERIES = ['home', 'search', 'user', 'settings', 'bell', 'mail', 'calendar', 'chart', 'cart', 'heart', 'star', 'file', 'folder', 'camera', 'image', 'lock', 'cloud', 'download', 'upload', 'share', 'trash', 'edit', 'filter', 'map', 'phone', 'message', 'bookmark', 'clock', 'link', 'globe', 'credit card', 'tag', 'music', 'sun', 'moon', 'zap', 'layers', 'grid', 'arrow', 'check'];
const idFile = join(out, 'wall-icon-ids.json');
let ids = existsSync(idFile) ? JSON.parse(readFileSync(idFile, 'utf8')) : [];
if (!ids.length) {
  try {
  for (const q of ICON_QUERIES) {
    const r = await call('search_icons', { query: q, prefixes: ['lucide', 'tabler', 'ph'], limit: 16 });
    for (const it of r.results ?? []) if (!ids.some((x) => x.id === it.id)) ids.push({ id: it.id, query: q, license: it.extra?.license?.spdx ?? it.extra?.license?.title, set: it.extra?.set });
  }
  writeFileSync(idFile, JSON.stringify(ids, null, 2) + '\n');
  } catch (e) {
    console.log(`SKIP\tsearch_icons\t${e.message}`);
    ids = [];
  }
}
console.log(`ok\tsearch_icons\t${ICON_QUERIES.length} queries, ${ids.length} icons`);
const require = createRequire(import.meta.url);
const sets = Object.fromEntries(['lucide', 'tabler', 'ph'].map((p) => [p, require(`@iconify-json/${p}/icons.json`)]));
const icons = [];
for (const x of ids) {
  const [prefix, name] = x.id.split(':');
  const set = sets[prefix];
  const icon = set?.icons[name] ?? set?.icons[set.aliases?.[name]?.parent];
  if (!icon) continue;
  const w = icon.width ?? set.width ?? 16;
  const h = icon.height ?? set.height ?? 16;
  icons.push({ id: x.id, query: x.query, set: x.set, license: x.license, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${icon.body}</svg>` });
}
console.log(`ok\ticon bodies\t${icons.length}`);
if (icons.length) writeFileSync(join(out, 'wall-icons.json'), JSON.stringify({ tool: 'search_icons', queries: ICON_QUERIES, icons }, null, 2) + '\n');
await client.close();

// Favicons of sources without a Simple Icons logo.
const SITES = { arena: 'https://www.are.na', refero: 'https://refero.design', lazyweb: 'https://www.lazyweb.com', siteinspire: 'https://www.siteinspire.com', landbook: 'https://land-book.com', mobbin: 'https://mobbin.com', 'component.gallery': 'https://component.gallery', adele: 'https://adele.uxpin.com', magicui: 'https://magicui.design', aceternity: 'https://ui.aceternity.com', '21st': 'https://21st.dev', fontsource: 'https://fontsource.org', fontshare: 'https://www.fontshare.com' };
const favicons = {};
for (const [id, site] of Object.entries(SITES)) {
  try {
    const html = await (await fetch(site, { headers: ua })).text();
    const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((l) => /rel="[^"]*(icon|apple-touch-icon)[^"]*"/i.test(l));
    const score = (l) => (/apple-touch-icon/i.test(l) ? 3 : /\.svg/i.test(l) ? 2 : /sizes="(\d+)/i.test(l) ? Number(/sizes="(\d+)/i.exec(l)[1]) / 100 : 1);
    links.sort((a, b) => score(b) - score(a));
    const hrefs = [...links.map((l) => /href="([^"]+)"/i.exec(l)?.[1]).filter(Boolean), '/favicon.ico'];
    let ok = false;
    for (const href of hrefs) {
      const res = await fetch(new URL(href.replace(/&amp;/g, '&'), site), { headers: ua });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      try {
        await sharp(buf, { density: 300 }).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(join(media, `favicon-${id}.png`));
        favicons[id] = { file: `favicon-${id}.png`, from: new URL(href, site).href };
        ok = true;
        break;
      } catch { /* not an image sharp can read, try the next */ }
    }
    console.log(`${ok ? 'ok' : 'MISS'}\tfavicon\t${id}`);
  } catch (e) {
    console.log(`MISS\tfavicon\t${id}\t${e.message}`);
  }
}
writeFileSync(join(out, 'favicons.json'), JSON.stringify(favicons, null, 2) + '\n');

// Brand colors of the Simple Icons logos (CC0 data of the simple-icons package), for the colored dock tiles.
// IBM is not in Simple Icons any more; Carbon's own primary blue (#0f62fe, Carbon token blue-60) is used instead.
const si = createRequire(import.meta.url)('simple-icons');
const slugs = Object.keys(JSON.parse(readFileSync(join(out, 'logos.json'), 'utf8')));
const colors = Object.fromEntries(slugs.map((slug) => [slug, si[`si${slug[0].toUpperCase()}${slug.slice(1)}`]?.hex ? `#${si[`si${slug[0].toUpperCase()}${slug.slice(1)}`].hex}` : null]));
colors.ibm = '#0f62fe';
writeFileSync(join(out, 'logo-colors.json'), JSON.stringify(colors, null, 2) + '\n');
console.log('ok\tlogo colors');

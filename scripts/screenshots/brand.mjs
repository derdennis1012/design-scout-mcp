#!/usr/bin/env node
/**
 * Writes the brand assets to assets/brand/: the mark, the horizontal logo (light and dark) and the 512 px icon.
 * The wordmark is converted to outlines with opentype.js so the SVGs do not depend on an installed font.
 *
 *   cd scripts/screenshots && npm install && node brand.mjs
 *
 * The social preview (1280x640) is rendered by render.mjs because it uses real tool output.
 */
import opentype from 'opentype.js';
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'assets', 'brand');
mkdirSync(out, { recursive: true });

export const COLORS = {
  tealLight: '#16A5B0',
  tealDark: '#0A4F57',
  mint: '#7FE3D6',
  ink: '#0B2A2F',
  paper: '#F2FBFA',
  wordLight: '#0E7C86',
  wordDark: '#5FD6CB',
};

/** The mark on a 64 x 64 canvas. `bg` is the tile behind it (or null), `fg` the strokes and tiles. */
function markBody({ bg, fg, accent, lensFill, id = 'g' }) {
  const defs = bg === 'gradient'
    ? `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${COLORS.tealLight}"/><stop offset="1" stop-color="${COLORS.tealDark}"/></linearGradient></defs>`
    : '';
  const bgRect = bg === 'gradient' ? `<rect width="64" height="64" rx="15" fill="url(#${id})"/>` : bg ? `<rect width="64" height="64" rx="15" fill="${bg}"/>` : '';
  return `${defs}${bgRect}
  <g fill="${fg}">
    <rect x="10" y="10" width="19" height="19" rx="4" opacity=".96"/>
    <rect x="33" y="10" width="21" height="12" rx="3.5" opacity=".5"/>
    <rect x="10" y="33" width="12" height="21" rx="3.5" opacity=".5"/>
  </g>
  <circle cx="38.5" cy="38.5" r="11" fill="${lensFill}" stroke="${fg}" stroke-width="5"/>
  <rect x="33" y="33" width="11" height="11" rx="3" fill="${accent}"/>
  <path d="M46.6 46.6 L54 54" stroke="${fg}" stroke-width="6" stroke-linecap="round"/>`;
}

const svg = (w, h, vb, body, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}" role="img" aria-label="${label}"><title>${label}</title>${body}</svg>\n`;

export const markGradient = (id = 'g') => markBody({ bg: 'gradient', fg: '#FFFFFF', accent: COLORS.mint, lensFill: COLORS.tealDark, id });

const files = {
  'mark.svg': svg(64, 64, '0 0 64 64', markGradient(), 'Design Scout MCP'),
};

// Mono versions: the accent tile stays solid inside an open lens ring.
for (const [name, color] of [['mark-mono-black.svg', '#000000'], ['mark-mono-white.svg', '#FFFFFF']]) {
  files[name] = svg(64, 64, '0 0 64 64', `
  <g fill="${color}">
    <rect x="10" y="10" width="19" height="19" rx="4" opacity=".96"/>
    <rect x="33" y="10" width="21" height="12" rx="3.5" opacity=".5"/>
    <rect x="10" y="33" width="12" height="21" rx="3.5" opacity=".5"/>
  </g>
  <circle cx="38.5" cy="38.5" r="11" fill="none" stroke="${color}" stroke-width="5"/>
  <rect x="33.5" y="33.5" width="10" height="10" rx="2.8" fill="${color}"/>
  <path d="M46.6 46.6 L54 54" stroke="${color}" stroke-width="6" stroke-linecap="round"/>`, 'Design Scout MCP');
}

// Wordmark as outlines.
const fontPath = join(here, 'node_modules', '@fontsource', 'bricolage-grotesque', 'files', 'bricolage-grotesque-latin-800-normal.woff');
const buf = readFileSync(fontPath);
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

function textPath(text, x, baseline, size, fill, tracking = 0) {
  let cx = x;
  const parts = [];
  for (const ch of text) {
    const g = font.charToGlyph(ch);
    parts.push(g.getPath(cx, baseline, size).toPathData(2));
    cx += (g.advanceWidth / font.unitsPerEm) * size + tracking;
  }
  return { d: parts.join(''), end: cx, fill };
}

function logo(word, mcp, markSvgBody) {
  const size = 34;
  const x0 = 64 + 14;
  const base = 41.5;
  const a = textPath('Design Scout', x0, base, size, word, -0.6);
  const b = textPath('MCP', a.end + 9, base, size, mcp, -0.6);
  const width = Math.ceil(b.end + 2);
  const body = `<g>${markSvgBody}</g><path fill="${a.fill}" d="${a.d}"/><path fill="${b.fill}" d="${b.d}"/>`;
  return svg(width, 64, `0 0 ${width} 64`, body, 'Design Scout MCP');
}

const gradientMark = markGradient('lg');
files['logo.svg'] = logo(COLORS.ink, COLORS.wordLight, gradientMark);
files['logo-light.svg'] = files['logo.svg'];
files['logo-dark.svg'] = logo(COLORS.paper, COLORS.wordDark, markGradient('ld'));
files['logo-mono-black.svg'] = logo('#000000', '#000000', files['mark-mono-black.svg'].replace(/^<svg[^>]*>|<\/svg>\n$/g, '').replace(/<title>.*?<\/title>/, ''));
files['logo-mono-white.svg'] = logo('#FFFFFF', '#FFFFFF', files['mark-mono-white.svg'].replace(/^<svg[^>]*>|<\/svg>\n$/g, '').replace(/<title>.*?<\/title>/, ''));

for (const [name, content] of Object.entries(files)) writeFileSync(join(out, name), content);

await sharp(Buffer.from(files['mark.svg']), { density: 768 }).resize(512, 512).png({ compressionLevel: 9, palette: false }).toFile(join(out, 'icon-512.png'));
console.log(`brand: ${Object.keys(files).length} SVGs and icon-512.png in assets/brand`);

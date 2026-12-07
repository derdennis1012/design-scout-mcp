#!/usr/bin/env node
/**
 * Turns the recorded favicons (data/stage/favicons.json, see capture-walls.mjs) into single-color marks for the
 * website's logo dock, so every tile can be drawn the same way as the Simple Icons glyphs: the mark is cut out of its
 * background (and out of the colored plate many app icons sit on), cropped and stored as an alpha mask
 * (media/mark-<id>.png). The plate or mark color is kept as the brand color for the hover state (marks.json).
 * Runs offline on the stored files; logos remain trademarks of their owners.
 *
 *   node scripts/screenshots/favicon-marks.mjs
 */
import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const stage = join(here, 'data', 'stage');
const media = join(stage, 'media');
const favicons = JSON.parse(readFileSync(join(stage, 'favicons.json'), 'utf8'));
const S = 192;
const lum = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

const marks = {};
for (const [id, fav] of Object.entries(favicons)) {
  const { data, info } = await sharp(join(media, fav.file)).resize(S, S, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new Error(`${id}: expected RGB, got ${info.channels} channels`);
  const px = (i) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
  const n = S * S;
  // Background: the corner color (white for transparent icons).
  const corners = [0, S - 1, n - S, n - 1].map(px);
  const bg = corners.map((c, i) => [c, corners.filter((d) => dist(c, d) < 30).length + (i === 0 ? 0.1 : 0)]).sort((a, b) => b[1] - a[1])[0][0];
  // Outside: background-colored pixels connected to the border (flood fill). Everything else belongs to the icon,
  // including a white letter on a colored plate.
  const outside = new Uint8Array(n);
  const queue = [];
  for (let k = 0; k < S; k++) queue.push(k, n - S + k, k * S, k * S + S - 1);
  while (queue.length) {
    const i = queue.pop();
    if (outside[i] || dist(px(i), bg) > 40) continue;
    outside[i] = 1;
    const x = i % S;
    if (x > 0) queue.push(i - 1);
    if (x < S - 1) queue.push(i + 1);
    if (i >= S) queue.push(i - S);
    if (i < n - S) queue.push(i + S);
  }
  const isOff = new Uint8Array(n);
  const off = [];
  for (let i = 0; i < n; i++) if (!outside[i]) { isOff[i] = 1; off.push(i); }
  // A plate: a solid surface (rounded square or disc) covering most of the icon, with the mark on it. Solid means the
  // surface fills its own bounding box like a rounded square or a circle does; a ring around a letter does not.
  let plate = null;
  if (off.length > n * 0.45) {
    let [bx0, by0, bx1, by1] = [S, S, -1, -1];
    for (const i of off) { const x = i % S; const y = (i / S) | 0; bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
    const fill = off.length / ((bx1 - bx0 + 1) * (by1 - by0 + 1));
    const ls = off.map((i) => lum(...px(i))).sort((x, y) => x - y);
    const median = ls[Math.floor(ls.length / 2)];
    const near = off.filter((i) => Math.abs(lum(...px(i)) - median) < 0.2);
    if (fill > 0.6 && near.length > off.length * 0.4) {
      const sum = near.reduce((acc, i) => { const c = px(i); return [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]]; }, [0, 0, 0]);
      const nl = near.map((i) => lum(...px(i))).sort((x, y) => x - y);
      plate = { l: median, lo: nl[Math.floor(nl.length * 0.03)], hi: nl[Math.floor(nl.length * 0.97)], color: sum.map((v) => v / near.length) };
    }
  }
  // Inside the plate, away from its anti-aliased rim (eroded by 5 px), so the rim does not count as part of the mark.
  const inner = new Uint8Array(n);
  if (plate) {
    const R = 5;
    for (let y = R; y < S - R; y++) for (let x = R; x < S - R; x++) {
      let ok = isOff[y * S + x];
      for (let k = 1; ok && k <= R; k++) ok = isOff[y * S + x - k] && isOff[y * S + x + k] && isOff[(y - k) * S + x] && isOff[(y + k) * S + x];
      inner[y * S + x] = ok ? 1 : 0;
    }
  }
  // Coverage of the mark per pixel: linear in the luminance distance, so anti-aliased edges stay soft.
  const ref = plate ? plate.l : lum(...bg);
  // On a plate (possibly a gradient) the mark is what lies outside the plate's own luminance range.
  const lumDist = plate ? (i) => { const l = lum(...px(i)); return Math.max(plate.lo - l, l - plate.hi, 0) + 0.06; } : (i) => Math.abs(lum(...px(i)) - ref);
  const cand = plate ? off.filter((i) => inner[i]) : off;
  const far = cand.map(lumDist).sort((x, y) => x - y);
  const full = Math.max(0.2, far[Math.floor(far.length * 0.95)] ?? 0.2); // distance of a fully covered mark pixel
  const alpha = Buffer.alloc(n);
  let markSum = [0, 0, 0];
  let markN = 0;
  for (let i = 0; i < n; i++) {
    if (plate ? !inner[i] : outside[i]) continue;
    const a = Math.min(1, Math.max(0, (lumDist(i) - 0.06) / (full - 0.06)));
    alpha[i] = Math.round(a * 255);
    if (a > 0.8) { const c = px(i); markSum = markSum.map((v, k) => v + c[k]); markN++; }
  }
  // Crop to the mark and center it in a square with a small margin.
  let [x0, y0, x1, y1] = [S, S, -1, -1];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (alpha[y * S + x] > 24) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 < 0) { console.log(`${id}: no mark found, skipped`); continue; }
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const side = Math.max(w, h);
  // Square canvas with the mark centered (sharp would resize before extending, so the padding is done here).
  const ox = Math.floor((side - w) / 2);
  const oy = Math.floor((side - h) / 2);
  const rgba = Buffer.alloc(side * side * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba[((y + oy) * side + (x + ox)) * 4 + 3] = alpha[(y + y0) * S + (x + x0)];
  const file = `mark-${id}.png`;
  await sharp(rgba, { raw: { width: side, height: side, channels: 4 } }).resize(96, 96).png({ compressionLevel: 9 }).toFile(join(media, file));
  const markColor = markN ? markSum.map((v) => v / markN) : [14, 17, 22];
  // Brand color for the hover: the plate, else a colored background, else the mark itself.
  const color = plate ? plate.color : lum(...bg) < 0.9 ? bg : lum(...markColor) > 0.85 ? [14, 17, 22] : markColor;
  marks[id] = { file, color: hex(color), plate: Boolean(plate), from: fav.file };
  console.log(`${id}: ${plate ? 'plate' : 'plain'} ${hex(color)} ${w}x${h}`);
}
writeFileSync(join(stage, 'marks.json'), JSON.stringify(marks, null, 2) + '\n');

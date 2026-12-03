#!/usr/bin/env node
/**
 * Renders the README hero (assets/screenshots/stage.png) and the social preview (assets/brand/social-preview.png)
 * from the website stage, so both show the recorded session exactly as the site does. Build the site first:
 *
 *   npm run build && (cd site && npm ci && npm run build) && node scripts/screenshots/stage.mjs
 *
 * The page is opened with prefers-reduced-motion, which shows the hero in its final state: the generic page on the
 * left, the page built with design-scout on the right, split in the middle.
 */
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const dist = join(repo, 'site', 'dist');
if (!existsSync(join(dist, 'index.html'))) {
  console.error('site/dist is missing. Run `npm run build` in site/ first.');
  process.exit(2);
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/design-scout-mcp\/?/, '/');
  const file = normalize(join(dist, path.endsWith('/') ? `${path}index.html` : path));
  if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/design-scout-mcp/`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
const page = await ctx.newPage();
await page.goto(url, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);

// README hero: the stage as on the website, without the replay button.
await page.evaluate(() => { document.querySelector('[data-cmp-replay]').hidden = true; });
const heroFile = join(repo, 'assets', 'screenshots', 'stage.png');
const hero = await page.locator('.stage-hero').screenshot({ type: 'png' });
await sharp(hero).resize({ width: 1800 }).png({ palette: true, quality: 92, effort: 10, colours: 256, dither: 0.6 }).toFile(heroFile);
console.log(`stage.png\t${Math.round(statSync(heroFile).size / 1024)} KB`);

// Social preview, 1280x640: headline on the left, the before/after page cropped on the right.
await page.setViewportSize({ width: 1280, height: 640 });
await page.evaluate(() => {
  const win = document.createElement('div');
  win.className = 'cmp';
  win.style.setProperty('--pos', '50%');
  win.append(document.querySelector('.cmp-view').cloneNode(true));
  win.querySelector('.cmp-range')?.remove();
  const h1 = document.querySelector('.hero h1').textContent;
  const mark = document.querySelector('.brand img').getAttribute('src');
  const styles = [...document.querySelectorAll('style')].map((s) => s.outerHTML).join('');
  document.body.innerHTML = `${styles}<div class="sp">
    <div class="sp-brand"><img src="${mark}" alt="" width="30" height="30"><span>Design Scout MCP</span></div>
    <h1>${h1}</h1>
    <p>Icons, fonts, palettes, components and photos for your agent. Source and license on every result.</p>
    <p class="sp-url">npx -y design-scout-mcp</p>
    <div class="sp-stage"></div></div>`;
  document.querySelector('.sp-stage').append(win);
  const css = document.createElement('style');
  css.textContent = `
    body{margin:0;background:#fff}
    .sp{position:relative;width:1280px;height:640px;overflow:hidden;background:#fff}
    .sp-brand{position:absolute;left:64px;top:60px;display:flex;align-items:center;gap:12px;font-weight:600;font-size:22px;letter-spacing:-.02em}
    .sp h1{position:absolute;left:64px;top:140px;width:470px;font-size:56px;line-height:1.02;letter-spacing:-.045em;font-weight:500;margin:0}
    .sp>p{position:absolute;left:64px;top:356px;width:420px;font-size:21px;line-height:1.45;color:#3d434d;margin:0}
    .sp>.sp-url{top:auto;bottom:60px;font-family:var(--font-mono);font-size:17px;color:#0e1116}
    .sp-stage{position:absolute;left:560px;top:40px;width:900px;height:640px;border-radius:12px 0 0 0;padding:40px 0 0 40px;background:
      radial-gradient(60% 80% at 0% 0%,#c9dcff 0%,transparent 70%),radial-gradient(55% 75% at 100% 100%,#ffe0cc 0%,transparent 70%),linear-gradient(120deg,#dfe9ff 0%,#ecf5f1 52%,#fff0e6 100%)}
    .sp-stage .cmp{width:1150px;max-width:none;margin:0;transform:scale(.78);transform-origin:0 0}
    .sp-stage .cmp-view{border-radius:10px 0 0 0}`;
  document.head.append(css);
});
await page.waitForLoadState('networkidle');
await page.evaluate(() => document.fonts.ready);
const spFile = join(repo, 'assets', 'brand', 'social-preview.png');
const sp = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1280, height: 640 } });
await sharp(sp).resize({ width: 1280 }).png({ palette: true, quality: 95, effort: 10, colours: 256, dither: 0.5 }).toFile(spFile);
console.log(`social-preview.png\t${Math.round(statSync(spFile).size / 1024)} KB`);

await browser.close();
server.close();

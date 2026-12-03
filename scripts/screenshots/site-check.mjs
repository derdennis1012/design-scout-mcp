#!/usr/bin/env node
/**
 * Checks the built website (served by `npm run preview` in site/, port 4173): full-page screenshots at 1440 and
 * 390 px with and without JavaScript, console errors, horizontal overflow and broken images.
 * Screenshots go to site/design-notes/review/ (not deployed).
 *
 *   node scripts/screenshots/site-check.mjs [label]
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'site', 'design-notes', 'review');
mkdirSync(out, { recursive: true });
const label = process.argv[2] ?? 'r';
const url = process.env.SITE_URL ?? 'http://localhost:4173/design-scout-mcp/';
const browser = await chromium.launch();
let failed = false;
for (const [vp, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  for (const js of [true, false]) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: vp === 'mobile' ? 2 : 1, javaScriptEnabled: js });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    // Scroll through so lazy images load and the stage replay runs, then wait for it to finish.
    const h = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < h; y += 500) { await page.mouse.wheel(0, 500); await page.waitForTimeout(60); }
    await page.mouse.wheel(0, -h - 1000);
    if (js) await page.waitForTimeout(11000);
    await page.waitForTimeout(800);
    const checks = await page.evaluate(() => {
      const doc = document.documentElement;
      const wide = [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > doc.clientWidth + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('.ktabs') && !el.closest('.pg-kinds') && !el.closest('pre')).slice(0, 8).map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} right=${Math.round(el.getBoundingClientRect().right)}`);
      const broken = [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src);
      const noAlt = [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.src);
      return { scrollW: doc.scrollWidth, clientW: doc.clientWidth, wide, broken, noAlt };
    });
    const name = `${label}-${vp}-${js ? 'js' : 'nojs'}`;
    await page.screenshot({ path: join(out, `${name}.png`), fullPage: true });
    const overflow = checks.scrollW > checks.clientW;
    if (overflow || errors.length || checks.broken.length || checks.noAlt.length) failed = true;
    console.log(`${name}: overflow=${overflow} (${checks.scrollW}/${checks.clientW}) errors=${errors.length} broken=${checks.broken.length} noAlt=${checks.noAlt.length}`);
    for (const e of errors) console.log('   ', e);
    for (const w of checks.wide) console.log('    wide:', w);
    for (const b of checks.broken) console.log('    broken:', b);
    await ctx.close();
  }
}
await browser.close();
process.exit(failed ? 1 : 0);

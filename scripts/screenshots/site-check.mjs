#!/usr/bin/env node
/**
 * Checks the built website (served by `npm run preview` in site/, port 4173, or SITE_URL) in Chromium, Firefox and
 * WebKit at 1440, 768, 390 and 320 px, with and without JavaScript, and at 1440 and 390 px with
 * prefers-reduced-motion and a dark system color scheme. Per run: horizontal overflow, console errors, failed
 * requests, broken images, missing alt texts, overlapping hero labels and step texts, and whether the page fonts
 * loaded. Full-page screenshots go to site/design-notes/review/matrix/ (not deployed).
 *
 *   node scripts/screenshots/site-check.mjs                     full matrix
 *   node scripts/screenshots/site-check.mjs --quick             Chromium, 1440 and 390, scripts on
 *   BROWSERS=chromium,firefox node scripts/screenshots/site-check.mjs
 */
import { chromium, firefox, webkit } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'site', 'design-notes', 'review', 'matrix');
mkdirSync(out, { recursive: true });
const url = process.env.SITE_URL ?? 'http://localhost:4173/design-scout-mcp/';
const quick = process.argv.includes('--quick');
const engines = { chromium, firefox, webkit };
const browsers = (process.env.BROWSERS ?? (quick ? 'chromium' : 'chromium,firefox,webkit')).split(',');
const VIEWPORTS = quick ? [['1440', 1440, 900], ['390', 390, 844]] : [['1440', 1440, 900], ['768', 768, 1024], ['390', 390, 844], ['320', 320, 640]];

const runs = [];
for (const b of browsers) {
  for (const [vp, w, h] of VIEWPORTS) {
    runs.push({ b, vp, w, h, mode: 'js', js: true });
    if (!quick) runs.push({ b, vp, w, h, mode: 'nojs', js: false });
  }
  if (!quick) for (const [vp, w, h] of VIEWPORTS.filter(([v]) => v === '1440' || v === '390')) {
    runs.push({ b, vp, w, h, mode: 'reduced', js: true, reducedMotion: 'reduce' });
    runs.push({ b, vp, w, h, mode: 'dark', js: true, colorScheme: 'dark' });
  }
}

/** Runs in the page: layout and content checks. */
function inspect(js) {
  const doc = document.documentElement;
  const box = (el) => el.getBoundingClientRect();
  const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const visible = (el) => { const r = box(el); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const wide = [...document.querySelectorAll('body *')].filter((el) => box(el).right > doc.clientWidth + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('.pg-kinds, pre, .sr-only')).slice(0, 6).map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} right=${Math.round(box(el).right)}`);
  const broken = [...document.images].filter((i) => i.loading !== 'lazy' || box(i).width > 0).filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.currentSrc || i.src);
  const noAlt = [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.src);
  // Labels on the hero page (tool chips) must stay inside the window and must not cover each other.
  const problems = [];
  const view = document.querySelector('.cmp-view');
  if (js && view) {
    const vb = box(view);
    const chips = [...document.querySelectorAll('.mk-real .mk-chip')].filter(visible);
    for (const c of chips) {
      const r = box(c);
      if (r.left < vb.left - 1 || r.right > vb.right + 1 || r.top < vb.top - 1 || r.bottom > vb.bottom + 1) problems.push(`chip outside window: ${c.textContent.trim()}`);
      const inner = c.lastElementChild;
      if (inner && inner.scrollWidth > inner.clientWidth + 1 && getComputedStyle(inner).textOverflow !== 'ellipsis') problems.push(`chip text clipped: ${c.textContent.trim()}`);
    }
    for (let i = 0; i < chips.length; i++) for (let k = i + 1; k < chips.length; k++) if (overlap(box(chips[i]), box(chips[k]))) problems.push(`chips overlap: ${chips[i].querySelector('code').textContent} / ${chips[k].querySelector('code').textContent}`);
    // ... and must not cover the page's text (the photo chip sits on the photo by design).
    const texts = [...document.querySelectorAll('.mk-real :is(.mk-kicker, .mk-h, .mk-sub, .mk-toggle, .mk-nav, .mk-pn, .mk-price, .mk-card li, .mk-btn) .mk-l-real, .mk-real :is(.mk-toggle span, .mk-nav b, .mk-nav span, .mk-pn, .mk-price, .mk-card li)')].filter(visible);
    const textBox = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); return rg.getBoundingClientRect(); };
    for (const c of chips) for (const t of texts) if (!t.contains(c) && !c.contains(t) && overlap(box(c), textBox(t))) problems.push(`chip covers text: ${c.querySelector('code').textContent} / "${t.textContent.trim().slice(0, 30)}"`);
  }
  // Text blocks that sit side by side: hero steps, type index, safety facts, install tabs, result cards.
  for (const sel of ['.cmp-steps > li', '.ts-pick', '.facts > div', '.cfg-tabs > *', '.results > .res', '.hdr-bar > *', '.cta > *', '.steps > li']) {
    const els = [...document.querySelectorAll(sel)].filter(visible);
    for (let i = 0; i < els.length; i++) for (let k = i + 1; k < els.length; k++) if (overlap(box(els[i]), box(els[k]))) problems.push(`overlap ${sel} #${i}/#${k}`);
  }
  const loaded = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, ''));
  const fonts = { inter: loaded.includes('Inter Variable'), mono: loaded.includes('Geist Mono'), found: new Set(loaded.filter((f) => f.startsWith('S '))).size };
  return { scrollW: doc.scrollWidth, clientW: doc.clientWidth, wide, broken, noAlt, problems, fonts };
}

const results = [];
const launched = {};
for (const r of runs) {
  launched[r.b] ??= await engines[r.b].launch();
  const ctx = await launched[r.b].newContext({ viewport: { width: r.w, height: r.h }, deviceScaleFactor: r.w < 600 ? 2 : 1, javaScriptEnabled: r.js, reducedMotion: r.reducedMotion ?? 'no-preference', colorScheme: r.colorScheme ?? 'light', hasTouch: r.w < 600 && r.b !== 'firefox', isMobile: r.w < 600 && r.b === 'chromium' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 160)}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message.slice(0, 160)}`));
  page.on('requestfailed', (q) => { if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(q.failure()?.errorText ?? '')) errors.push(`requestfailed: ${q.url()} ${q.failure()?.errorText}`); });
  page.on('response', (res) => { if (res.status() >= 400) errors.push(`HTTP ${res.status()}: ${res.url()}`); });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  // Scroll through so lazy content loads and the scenes run, then back to the hero and wait for the replay to end.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += Math.round(r.h * 0.6)) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(90); }
  await page.evaluate(() => window.scrollTo(0, 0));
  if (r.js) await page.waitForFunction(() => !document.querySelector('[data-cmp][data-playing]'), null, { timeout: 20000 }).catch(() => errors.push('hero replay did not finish'));
  await page.waitForLoadState('networkidle').catch(() => {});
  // Firefox does not settle page promises with scripts off, so the wait for fonts is bounded.
  await Promise.race([page.evaluate(() => document.fonts.ready.then(() => true)), page.waitForTimeout(r.js ? 8000 : 2500)]).catch(() => {});
  const c = await page.evaluate(inspect, r.js);
  const name = `${r.b}-${r.vp}-${r.mode}`;
  await page.screenshot({ path: join(out, `${name}.png`), fullPage: true, timeout: 60000 }).catch((e) => errors.push(`screenshot: ${e.message.slice(0, 80)}`));
  const fontsOk = c.fonts.inter && c.fonts.mono && c.fonts.found >= 1;
  const overflow = c.scrollW > c.clientW;
  const fail = overflow || errors.length || c.broken.length || c.noAlt.length || c.problems.length || !fontsOk;
  results.push({ name, fail: Boolean(fail), overflow, errors: errors.length, broken: c.broken.length, noAlt: c.noAlt.length, problems: c.problems.length, fonts: fontsOk, ms: Date.now() - t0 });
  console.log(`${fail ? 'FAIL' : 'ok  '} ${name.padEnd(24)} overflow=${overflow ? `${c.scrollW}/${c.clientW}` : 'no'} errors=${errors.length} broken=${c.broken.length} noAlt=${c.noAlt.length} overlaps=${c.problems.length} fonts=${fontsOk ? 'ok' : JSON.stringify(c.fonts)}`);
  for (const e of [...errors, ...c.wide.map((w) => `wide: ${w}`), ...c.broken.map((b) => `broken: ${b}`), ...c.problems]) console.log('     ', e);
  await ctx.close();
}
for (const b of Object.values(launched)) await b.close();
const failed = results.filter((x) => x.fail);
console.log(`\n${results.length} runs, ${results.length - failed.length} passed, ${failed.length} failed. Screenshots: ${out}`);
process.exit(failed.length ? 1 : 0);

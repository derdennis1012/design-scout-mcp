#!/usr/bin/env node
/**
 * Interaction checks for the built website (preview on port 4173 or SITE_URL), in Chromium unless noted:
 *   axe      accessibility (axe-core) at 1440 and 390 px, with and without scripts: no serious or critical issue
 *   keys     keyboard: tab order with a visible focus indicator, hero slider and switch, client tabs, type board,
 *            search tabs, copy buttons (Chromium and Firefox)
 *   live     live search: every kind with two real words (photos only on Enter), then 429 and 500 answers
 *            simulated with page.route: a friendly message and a working "Try again"
 *   links    every internal anchor and every external link once (HEAD, GET as fallback, honest user agent)
 *   motion   frame times during the hero replay and while scrolling, layout shifts (CLS)
 *
 *   node scripts/screenshots/site-interact.mjs [axe keys live links motion]
 */
import { chromium, firefox } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const url = process.env.SITE_URL ?? 'http://localhost:4173/design-scout-mcp/';
const only = process.argv.slice(2);
const want = (k) => !only.length || only.includes(k);
const UA = 'design-scout-mcp-site-check/1.0 (+https://github.com/derdennis1012/design-scout-mcp)';
let failures = 0;
const fail = (msg) => { failures++; console.log(`  FAIL ${msg}`); };
const ok = (msg) => console.log(`  ok   ${msg}`);
const check = (cond, msg) => (cond ? ok(msg) : fail(msg));

const browser = await chromium.launch();
const open = async (opts = {}, b = browser) => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  return { ctx, page, errors };
};
const scrollThrough = async (page) => {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 500) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(60); }
  await page.evaluate(() => window.scrollTo(0, 0));
};

/* ------------------------------------------------------------------ axe */
if (want('axe')) {
  console.log('\naxe-core');
  for (const [w, h, js] of [[1440, 900, true], [390, 844, true], [1440, 900, false]]) {
    // axe needs scripts in the page, so "without JS" blocks the site's own bundle instead.
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    if (!js) await ctx.route('**/assets/*.js', (r) => r.abort());
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'load' });
    if (js) {
      await scrollThrough(page);
      await page.waitForFunction(() => !document.querySelector('[data-cmp][data-playing]'), null, { timeout: 20000 });
    }
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    const by = (lvl) => res.violations.filter((v) => v.impact === lvl);
    const bad = [...by('critical'), ...by('serious')];
    check(!bad.length, `${w}px ${js ? 'js' : 'nojs'}: critical ${by('critical').length}, serious ${by('serious').length}, moderate ${by('moderate').length}, minor ${by('minor').length}; ${res.passes.length} rules passed`);
    for (const v of res.violations) console.log(`       ${v.impact} ${v.id}: ${v.nodes.length} nodes: ${[...new Set(v.nodes.map((n) => n.target.join(' ').split(' ').pop()))].slice(0, 8).join(', ')}`);
    await ctx.close();
  }
}

/* ------------------------------------------------------------------ keyboard */
async function keyboard(b, name) {
  console.log(`\nkeyboard (${name})`);
  const { ctx, page, errors } = await open({ permissions: name === 'chromium' ? ['clipboard-read', 'clipboard-write'] : [] }, b);
  await scrollThrough(page);
  await page.waitForFunction(() => !document.querySelector('[data-cmp][data-playing]'), null, { timeout: 20000 });
  await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement?.blur(); });
  // Tab through the page: every stop must show a focus indicator (outline, or a ring on the visible label).
  const stops = [];
  for (let i = 0; i < 140; i++) {
    await page.keyboard.press('Tab');
    // Smooth scrolling brings the focused element in over a few hundred milliseconds.
    await page.waitForFunction(() => { const r = document.activeElement?.getBoundingClientRect(); return !r || (r.bottom > 0 && r.top < innerHeight); }, null, { timeout: 1500 }).catch(() => {});
    const s = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const st = (e) => (e ? getComputedStyle(e) : null);
      const ring = (e) => { const s = st(e); return Boolean(s && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0); };
      // Custom controls draw the ring on a sibling or container (radio label, slider handle, search field).
      const shown = ring(el) || ring(el.nextElementSibling) || (el.classList.contains('cmp-range') && ring(el.closest('.cmp-view').querySelector('.cmp-handle span'))) || (el.closest('.pg-input') && /rgb/.test(st(el.closest('.pg-input')).boxShadow)) || (el.closest('.ts-try') && st(el).borderBottomStyle === 'solid');
      const r = el.getBoundingClientRect();
      return { tag: el.tagName.toLowerCase(), label: (el.getAttribute('aria-label') || el.textContent || el.value || '').trim().slice(0, 40), shown, onScreen: r.bottom > 0 && r.top < innerHeight };
    });
    if (!s) break;
    if (stops.length && stops[0].label === s.label && stops[0].tag === s.tag && i > 5) break;
    stops.push(s);
  }
  const hidden = stops.filter((s) => !s.shown);
  const off = stops.filter((s) => !s.onScreen);
  check(stops[0]?.label.startsWith('Skip'), `first stop is the skip link (${stops[0]?.label})`);
  check(!hidden.length, `${stops.length} tab stops, ${stops.length - hidden.length} with visible focus${hidden.length ? `; without: ${hidden.slice(0, 5).map((s) => `${s.tag} "${s.label}"`).join(', ')}` : ''}`);
  check(!off.length, `focused element scrolled into view at every stop${off.length ? ` (${off.length} not)` : ''}`);

  // Hero slider by arrow keys.
  const range = page.locator('.cmp-range');
  await range.focus();
  const before = Number(await range.inputValue());
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft');
  const after = Number(await range.inputValue());
  check(after < before, `hero slider moves with ArrowLeft (${before} -> ${after})`);
  // Client tabs.
  await page.locator('#tab-claude-code').focus();
  await page.keyboard.press('ArrowRight');
  check(await page.locator('#tab-claude-desktop').getAttribute('aria-selected') === 'true' && await page.locator('#panel-claude-desktop').isVisible(), 'client tabs: ArrowRight selects and shows the next panel');
  await page.keyboard.press('End');
  check(await page.evaluate(() => document.activeElement.id) === 'tab-windsurf', 'client tabs: End jumps to the last tab');
  // Type board.
  await page.locator('.ts-pick[aria-checked="true"]').focus();
  await page.keyboard.press('ArrowDown');
  const word = await page.locator('[data-ts-word]').textContent();
  const checked = await page.locator('.ts-pick[aria-checked="true"]').getAttribute('data-family');
  check(word === checked && checked !== null && await page.evaluate(() => document.activeElement.dataset.family) === checked, `type board: ArrowDown selects and focuses "${checked}"`);
  // Search tabs (radios).
  await page.locator('input[name="kind"][value="icons"]').focus();
  await page.keyboard.press('ArrowRight');
  check(await page.locator('input[name="kind"]:checked').getAttribute('value') === 'fonts', 'search tabs: ArrowRight switches to Fonts');
  const ring = await page.evaluate(() => getComputedStyle(document.activeElement.nextElementSibling).outlineStyle);
  check(ring !== 'none', `search tabs: focus ring on the active tab (${ring})`);
  // Copy buttons.
  const copy = page.locator('#panel-windsurf [data-copy]');
  await copy.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const done = await copy.evaluate((b) => b.classList.contains('done'));
  if (name === 'chromium') {
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    check(done && clip.includes('design-scout-mcp'), `copy button by Enter puts the config on the clipboard (${clip.length} chars)`);
  } else check(true, `copy button by Enter (${done ? 'copied' : 'selected the text, clipboard not permitted in this browser'})`);
  check(!errors.length, `no script errors (${errors.length})`);
  await ctx.close();
}
if (want('keys')) {
  await keyboard(browser, 'chromium');
  const ff = await firefox.launch();
  await keyboard(ff, 'firefox');
  await ff.close();
}

/* ------------------------------------------------------------------ live search */
if (want('live')) {
  console.log('\nlive search');
  const { ctx, page, errors } = await open();
  const requests = [];
  page.on('request', (r) => { if (!r.url().startsWith(url)) requests.push(r.url()); });
  await page.locator('#try').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const pg = page.locator('[data-pg]');
  const status = page.locator('[data-pg-call]');
  const input = page.locator('[data-pg-q]');
  const kind = async (k) => { await page.locator(`.pg-kinds input[value="${k}"]`).check({ force: true }); await page.waitForTimeout(400); };
  const waitDone = () => page.waitForFunction(() => !/searching/.test(document.querySelector('[data-pg-call]').textContent) && !document.querySelector('[data-pg]').classList.contains('pg-loading'), null, { timeout: 20000 });
  const WORDS = { icons: ['arrow', 'calendar'], fonts: ['serif', 'space'], components: ['button', 'dialog'], palette: ['#0f8a4c', '#e11d48'] };
  for (const [k, words] of Object.entries(WORDS)) {
    await kind(k);
    await waitDone();
    for (const w of words) {
      await input.fill(w);
      await page.waitForTimeout(700);
      await waitDone();
      const n = await page.locator('[data-pg-res] > li:not(.pg-msg)').count();
      const line = (await status.textContent()).trim();
      check(n > 0 && line.includes(w), `${k} "${w}": ${n} results · ${line.split('·').slice(-1)[0].trim()}`);
    }
  }
  // Photos: the tab shows the recorded answer; typing does not search; Enter does.
  const before = requests.filter((u) => u.includes('api.openverse.org/v1/images/?')).length;
  await kind('photos');
  check(requests.filter((u) => u.includes('api.openverse.org/v1/images/?')).length === before && await page.locator('.pg-photo').count() > 0, `photos tab opens with the recorded answer and no request (${await page.locator('.pg-photo').count()} photos)`);
  check(await page.locator('[data-pg-hint]').isVisible(), 'photos: the Enter hint is visible');
  for (const w of ['office', 'coffee']) {
    await input.fill(w);
    await page.waitForTimeout(900);
    const pending = await pg.evaluate((el) => el.classList.contains('pg-pending'));
    const sent = requests.filter((u) => u.includes('api.openverse.org/v1/images/?')).length;
    await input.press('Enter');
    await page.waitForTimeout(2300);
    await waitDone();
    const n = await page.locator('.pg-photo').count();
    check(pending && n > 0 && requests.filter((u) => u.includes('api.openverse.org/v1/images/?')).length === sent + 1, `photos "${w}": no request while typing, waiting state shown, one request on Enter, ${n} results`);
  }
  // Error answers.
  for (const [k, pattern, code, word] of [['icons', '**/api.iconify.design/**', 429, 'house'], ['photos', '**/api.openverse.org/**', 500, 'tree']]) {
    await kind(k);
    await waitDone().catch(() => {});
    await page.route(pattern, (route) => route.fulfill({ status: code, body: '{}', contentType: 'application/json' }));
    await input.fill(word);
    if (k === 'photos') await input.press('Enter');
    await page.waitForTimeout(k === 'photos' ? 2400 : 900);
    await waitDone();
    const msg = (await page.locator('.pg-msg').textContent().catch(() => '')) ?? '';
    const retry = page.locator('[data-retry]');
    check(await retry.isVisible() && (code === 429 ? /short break/i.test(msg) : /HTTP 500/.test(msg)), `${k} HTTP ${code}: "${msg.replace(/\s+/g, ' ').trim().slice(0, 90)}"`);
    await page.unroute(pattern);
    await retry.click();
    await page.waitForTimeout(k === 'photos' ? 2400 : 900);
    await waitDone();
    const n = await page.locator('[data-pg-res] > li:not(.pg-msg)').count();
    check(n > 0, `${k}: "Try again" after the error brings results (${n})`);
  }
  // Empty result: suggestions are offered and work.
  await kind('icons');
  await input.fill('qxzvbnmwk');
  await page.waitForTimeout(900);
  await waitDone();
  const ideas = page.locator('.pg-idea');
  check(await ideas.count() > 0, `empty result shows ${await ideas.count()} suggestions`);
  await ideas.first().click();
  await page.waitForTimeout(800);
  await waitDone();
  check(await page.locator('.pg-icon').count() > 0, 'a suggestion runs a new search');
  check(!errors.filter((e) => !/429|500|Failed to load resource/.test(e)).length, `no script errors (${errors.length} console messages, all from the simulated errors)`);
  console.log(`  requests to public APIs in this test: ${requests.length}`);
  await ctx.close();
}

/* ------------------------------------------------------------------ links */
if (want('links')) {
  console.log('\nlinks');
  const { ctx, page } = await open();
  const { anchors, external } = await page.evaluate(() => {
    const as = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    const ids = (h) => h.startsWith('#') && h.length > 1;
    return { anchors: [...new Set(as.filter(ids))].map((h) => [h, Boolean(document.getElementById(h.slice(1)))]), external: [...new Set([...document.querySelectorAll('a[href^="http"]')].map((a) => a.href))] };
  });
  const missing = anchors.filter(([, found]) => !found);
  check(!missing.length, `${anchors.length} internal anchors resolve${missing.length ? `; missing ${missing.map(([h]) => h).join(', ')}` : ''}`);
  const bad = [];
  let n = 0;
  for (const link of external) {
    let status = 0;
    for (const method of ['HEAD', 'GET']) {
      try {
        const res = await fetch(link, { method, redirect: 'follow', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
        status = res.status;
        if (res.ok) break;
      } catch (e) { status = e.name; }
    }
    n++;
    // Some sites answer bots with 403/429 while the page exists for people; those are listed, not failed.
    if (typeof status !== 'number' || status >= 400) bad.push(`${status} ${link}`);
    await new Promise((r) => setTimeout(r, 150));
  }
  const hard = bad.filter((b) => !/^(403|429|999) /.test(b));
  check(!hard.length, `${n} external links checked, ${n - bad.length} answered 2xx/3xx`);
  for (const b of bad) console.log(`       ${b}`);
  await ctx.close();
}

/* ------------------------------------------------------------------ motion */
if (want('motion')) {
  console.log('\nmotion');
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
      window.__frames = [];
      const loop = (t) => { window.__frames.push(t); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    });
    await page.goto(url, { waitUntil: 'load' });
    const stats = (from) => page.evaluate((f) => {
      const t = window.__frames.slice(f);
      const d = t.slice(1).map((x, i) => x - t[i]);
      const avg = d.reduce((a, b) => a + b, 0) / Math.max(1, d.length);
      return { fps: Math.round(1000 / avg), long: d.filter((x) => x > 25).length, n: d.length, end: window.__frames.length };
    }, from);
    // Hero replay (about 8 s), then a scroll through the page at a steady pace.
    await page.waitForFunction(() => !document.querySelector('[data-cmp][data-playing]'), null, { timeout: 20000 });
    const hero = await stats(5);
    const h0 = await page.evaluate(() => window.__frames.length);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < height; y += 120) { await page.mouse.wheel(0, 120); await page.waitForTimeout(16); }
    await page.waitForTimeout(500);
    const scroll = await stats(h0);
    const cls = await page.evaluate(() => window.__cls);
    check(hero.fps >= 55, `${w}px hero replay: ${hero.fps} fps average, ${hero.long} of ${hero.n} frames over 25 ms`);
    check(scroll.fps >= 50, `${w}px scrolling: ${scroll.fps} fps average, ${scroll.long} of ${scroll.n} frames over 25 ms`);
    check(cls < 0.1, `${w}px cumulative layout shift during load and scroll: ${cls.toFixed(4)}`);
    await ctx.close();
  }
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

#!/usr/bin/env node
/**
 * Opens reference sites in headless Chromium, saves screenshots and measures typography, colors, radii and
 * buttons. Output goes to site/design-notes/ (not deployed). Used once while designing the website.
 *
 *   node scripts/screenshots/measure-reference.mjs https://welobadge.com https://resend.com
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'site', 'design-notes');
mkdirSync(join(out, 'shots'), { recursive: true });
const urls = process.argv.slice(2);
const browser = await chromium.launch();
const all = {};
for (const url of urls) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  for (const [label, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 1 });
    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
    } catch {
      await page.waitForTimeout(3000);
    }
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(out, 'shots', `${host}-${label}-fold.png`) });
    // scroll through for lazy content
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(800);
    if (label === 'desktop') {
      await page.screenshot({ path: join(out, 'shots', `${host}-${label}-full.jpg`), fullPage: true, type: 'jpeg', quality: 60 });
      all[host] = await page.evaluate(() => {
        const cs = (el) => getComputedStyle(el);
        const pick = (el) => {
          if (!el) return null;
          const s = cs(el);
          const r = el.getBoundingClientRect();
          return { text: el.textContent.trim().slice(0, 80), font: s.fontFamily.split(',')[0], size: s.fontSize, weight: s.fontWeight, lh: s.lineHeight, ls: s.letterSpacing, color: s.color, x: Math.round(r.x), w: Math.round(r.width), top: Math.round(r.top + scrollY) };
        };
        const h1 = document.querySelector('h1');
        const h2s = [...document.querySelectorAll('h2')].slice(0, 6).map(pick);
        const p = [...document.querySelectorAll('p')].find((x) => x.textContent.trim().length > 40);
        const btns = [...document.querySelectorAll('a,button')].filter((b) => { const s = cs(b); const r = b.getBoundingClientRect(); return r.height > 28 && r.height < 64 && r.top < 900 && (s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.borderStyle !== 'none'); }).slice(0, 6).map((b) => { const s = cs(b); const r = b.getBoundingClientRect(); return { text: b.textContent.trim().slice(0, 30), h: Math.round(r.height), w: Math.round(r.width), radius: s.borderRadius, bg: s.backgroundColor, color: s.color, border: s.border, size: s.fontSize, weight: s.fontWeight, pad: s.padding }; });
        const radii = {};
        for (const el of document.querySelectorAll('*')) { const r = cs(el).borderRadius; if (r && r !== '0px') radii[r] = (radii[r] || 0) + 1; }
        const bgs = {};
        for (const el of document.querySelectorAll('section,div,main,body')) { const b = cs(el).backgroundColor; if (b !== 'rgba(0, 0, 0, 0)') bgs[b] = (bgs[b] || 0) + 1; }
        const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
        const sections = [...document.querySelectorAll('section')].map((s) => Math.round(s.getBoundingClientRect().height));
        return { title: document.title, body: pick(document.body), h1: pick(h1), h2: h2s, p: pick(p), buttons: btns, radii: top(radii, 8), backgrounds: top(bgs, 8), sectionHeights: sections.slice(0, 14), pageHeight: document.body.scrollHeight, maxContentWidth: Math.max(...[...document.querySelectorAll('div')].map((d) => { const w = d.getBoundingClientRect().width; return w < 1440 ? Math.round(w) : 0; })) };
      });
    }
    await page.close();
  }
  console.log('done', host);
}
writeFileSync(join(out, 'measurements.json'), JSON.stringify(all, null, 2) + '\n');
await browser.close();

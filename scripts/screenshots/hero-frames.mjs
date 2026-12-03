#!/usr/bin/env node
/**
 * Frame series of the hero replay (without → with design-scout) for reviewing the animation.
 * Needs the built site on port 4173 (`npm run preview` in site/). Frames go to site/design-notes/review/.
 *
 *   node scripts/screenshots/hero-frames.mjs [width]
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'site', 'design-notes', 'review');
mkdirSync(out, { recursive: true });
const url = process.env.SITE_URL ?? 'http://localhost:4173/design-scout-mcp/';
const width = Number(process.argv[2] ?? 1440);
const tag = width < 600 ? 'mobile' : 'desktop';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: width < 600 ? 2 : 1 });
await page.goto(url, { waitUntil: 'networkidle' });
const stage = page.locator('.stage-hero');
await stage.scrollIntoViewIfNeeded();
const t0 = Date.now();
// Replay: idle, font, color, icons, card, photo, slider at 50 %.
const at = [600, 2000, 3350, 4700, 6050, 7400, 10500];
for (const [i, ms] of at.entries()) {
  await page.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
  await stage.screenshot({ path: join(out, `hero-${tag}-frame-${i + 1}.png`) });
  console.log(`frame ${i + 1} at ${Date.now() - t0} ms`);
}
await browser.close();

#!/usr/bin/env node
/**
 * Refreshes data/adele.json, the embedded snapshot of the UXPin Adele design system directory.
 *
 * Source:  https://github.com/UXPin/adele  (src/data/data.json on the default branch)
 * License: MIT, Copyright (c) UXPin. The license text is https://github.com/UXPin/adele/blob/master/LICENSE
 *
 * The snapshot keeps only the fields the adele adapter uses (company, system, links, a few technology flags).
 * Entries without a usable link are dropped (103 of 104 at the first snapshot).
 * It is committed to the repository and read from disk at runtime: this script is the only place that
 * touches the network, and it is run by a maintainer (npm run update:adele), never by users or CI.
 *
 *   node scripts/update-adele.mjs            write data/adele.json
 *   node scripts/update-adele.mjs --check    validate the committed snapshot only (no network)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'data', 'adele.json');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const UA = `design-scout-mcp/${pkg.version} (+https://github.com/derdennis1012/design-scout-mcp)`;
const REPO = 'UXPin/adele';

const val = (x) => (x && typeof x.data === 'string' && x.data.trim() ? x.data.trim() : undefined);
const link = (x) => (x && typeof x.url === 'string' && /^https?:\/\//.test(x.url.trim()) ? x.url.trim() : undefined);
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export function slim(raw) {
  return clean({
    company: val(raw.company),
    system: val(raw.system),
    url: link(raw.system),
    repository: link(raw.repository),
    code_depth: val(raw.codeDepth),
    js: val(raw.js),
    typescript: val(raw.ts),
    web_components: val(raw.webComponents),
    design_tokens: val(raw.designTokens),
    ui_kit: val(raw.uiKit),
    deprecated: raw.system?.deprecated === 'yes' ? true : undefined,
    brand_guidelines: link(raw.brandGuidelines),
    color_palette: link(raw.colorPalette),
    typography: link(raw.typography),
    icons: link(raw.icons),
  });
}

if (process.argv.includes('--check')) {
  const snap = JSON.parse(readFileSync(target, 'utf8'));
  const bad = snap.systems.filter((s) => !s.company || !s.system || !/^https?:\/\//.test(s.url ?? ''));
  if (bad.length || !snap._meta?.license || snap._meta.entries !== snap.systems.length) {
    console.error(`invalid snapshot: ${bad.length} bad entries`);
    process.exit(1);
  }
  console.log(`ok: ${snap.systems.length} systems, snapshot ${snap._meta.snapshot_date}`);
  process.exit(0);
}

const get = async (url) => {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
};

const repo = await get(`https://api.github.com/repos/${REPO}`);
if (repo.license?.spdx_id !== 'MIT') throw new Error(`unexpected license ${repo.license?.spdx_id}: not updating`);
const commit = await get(`https://api.github.com/repos/${REPO}/commits/${repo.default_branch}`);
const raw = await get(`https://raw.githubusercontent.com/${REPO}/${commit.sha}/src/data/data.json`);
const systems = raw
  .map(slim)
  .filter((s) => s.company && s.system && s.url)
  .sort((a, b) => a.system.localeCompare(b.system));

const snapshot = {
  _meta: {
    source: `https://github.com/${REPO} (src/data/data.json)`,
    license: 'MIT',
    copyright: 'UXPin',
    snapshot_date: new Date().toISOString().slice(0, 10),
    commit: commit.sha,
    entries: systems.length,
  },
  systems,
};
writeFileSync(target, JSON.stringify(snapshot, null, 1) + '\n');
console.log(`wrote data/adele.json: ${systems.length} systems from commit ${commit.sha.slice(0, 7)}`);

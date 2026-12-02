#!/usr/bin/env node
/**
 * Renders the README and website images from the real tool output stored by capture.mjs (data/*.json).
 * HTML is written to .tmp/, opened in headless Chromium through Playwright and saved as optimized PNGs in
 * assets/screenshots/ (plus the social preview in assets/brand/social-preview.png).
 *
 *   node capture.mjs   # optional: refresh the data from the live sources
 *   node render.mjs
 *
 * Every value shown comes from data/*.json. Thumbnails, icons and font specimens are loaded from the same URLs the
 * tool results contain, so rendering needs network access. Text that is shortened is marked with an ellipsis.
 */
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const shots = join(repo, 'assets', 'screenshots');
const tmp = join(here, '.tmp');
mkdirSync(shots, { recursive: true });
mkdirSync(tmp, { recursive: true });

const load = (name) => JSON.parse(readFileSync(join(here, 'data', `${name}.json`), 'utf8'));
const D = Object.fromEntries(['icons', 'icon-svg', 'code', 'code-get', 'fonts', 'palette', 'systems', 'components', 'images', 'sources', 'tools'].map((n) => [n, load(n)]));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ff = (pkg, file) => pathToFileURL(join(here, 'node_modules', '@fontsource', pkg, 'files', file)).href;

async function dataUri(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'design-scout-mcp-screenshots (+https://github.com/derdennis1012/design-scout-mcp)' } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const type = res.headers.get('content-type')?.split(';')[0] ?? 'image/png';
  return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
}

const CSS = `
@font-face{font-family:"Bricolage";font-weight:700;src:url(${ff('bricolage-grotesque', 'bricolage-grotesque-latin-700-normal.woff2')})}
@font-face{font-family:"Bricolage";font-weight:800;src:url(${ff('bricolage-grotesque', 'bricolage-grotesque-latin-800-normal.woff2')})}
@font-face{font-family:"Hanken";font-weight:400;src:url(${ff('hanken-grotesk', 'hanken-grotesk-latin-400-normal.woff2')})}
@font-face{font-family:"Hanken";font-weight:500;src:url(${ff('hanken-grotesk', 'hanken-grotesk-latin-500-normal.woff2')})}
@font-face{font-family:"Hanken";font-weight:600;src:url(${ff('hanken-grotesk', 'hanken-grotesk-latin-600-normal.woff2')})}
@font-face{font-family:"Geist Mono";font-weight:400;src:url(${ff('geist-mono', 'geist-mono-latin-400-normal.woff2')})}
@font-face{font-family:"Geist Mono";font-weight:500;src:url(${ff('geist-mono', 'geist-mono-latin-500-normal.woff2')})}
:root{--ink:#0B2A2F;--ink2:#35575C;--mute:#6B8A8E;--bg:#E7F1F0;--card:#fff;--line:#D3E3E1;--teal:#0E7C86;--teal2:#16A5B0;--deep:#0A4F57;--mint:#7FE3D6;--term:#0B1F23;--term2:#102A2F}
*{box-sizing:border-box;margin:0}
body{font-family:"Hanken",sans-serif;color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased}
code,.mono{font-family:"Geist Mono",monospace}
.frame{padding:28px;background:var(--bg)}
.panel{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.ph{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:14px 18px;border-bottom:1px solid var(--line);background:#F7FBFA}
.ph .tool{font:500 13px "Geist Mono";background:var(--term);color:var(--mint);padding:4px 9px;border-radius:6px}
.ph .args{order:3;flex-basis:100%;font:400 12.5px "Geist Mono";color:var(--ink2);overflow-wrap:anywhere}
.ph .meta{margin-left:auto;font:400 12px "Geist Mono";color:var(--mute);white-space:nowrap}
.pb{padding:18px}
.chip{display:inline-block;font:500 11px "Geist Mono";padding:2px 7px;border-radius:5px;background:#E3F1EF;color:var(--deep);margin-right:4px}
.lic{font:400 11.5px "Geist Mono";color:var(--mute)}
.note{padding:10px 18px;border-top:1px solid var(--line);font:400 12px "Geist Mono";color:var(--mute);background:#F7FBFA}
h2{font:700 15px Bricolage}
`;

const meta = (d) => {
  const s = d.result.sources ?? {};
  const srcs = Object.entries(s).filter(([, v]) => v.count > 0).map(([k]) => k).length;
  return `${d.result.results.length} results · ${srcs} source${srcs === 1 ? '' : 's'} · ${d.ms} ms`;
};
const argsText = (a) => Object.entries(a).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ');
const head = (d) => `<div class="ph"><span class="tool">${d.tool}</span><span class="args">${esc(argsText(d.arguments))}</span><span class="meta">${meta(d)}</span></div>`;

/* ----------------------------------------------------------------- panels */
async function iconsPanel() {
  const items = D.icons.result.results.slice(0, 8);
  const cells = [];
  for (const it of items) {
    const res = await fetch(it.image_url);
    let svg = await res.text();
    svg = svg.replace(/width="[^"]*"/, 'width="44"').replace(/height="[^"]*"/, 'height="44"');
    cells.push(`<div style="padding:16px 14px;border:1px solid var(--line);border-radius:10px;text-align:center;background:#fff">
      <div style="color:var(--ink);height:48px;display:flex;align-items:center;justify-content:center">${svg}</div>
      <div style="font:600 13px Hanken;margin-top:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.title.replace(/ \(.*\)$/, ''))}</div>
      <div class="lic" style="margin-top:3px">${esc(it.extra.set)}</div>
      <div class="lic">${esc(it.extra.license.spdx)} · ${esc(it.extra.author.length > 18 ? it.extra.author.slice(0, 17) + '…' : it.extra.author)}</div>
    </div>`);
  }
  return `<section class="panel">${head(D.icons)}<div class="pb" style="display:grid;grid-template-columns:repeat(var(--cols,4),minmax(0,1fr));gap:12px">${cells.join('')}</div>
  <div class="note">Real SVGs from api.iconify.design, license and author from each result</div></section>`;
}

function palettePanel() {
  const p = D.palette.result;
  const list = p.schemes.triadic;
  const sw = list.map((c) => {
    const w = c.contrast_on_white;
    return `<div style="flex:1;border-radius:10px;overflow:hidden;border:1px solid var(--line)">
      <div style="background:${c.hex};height:120px;display:flex;align-items:flex-end;padding:12px;color:${c.best_text_color};font:500 15px 'Geist Mono'">${c.hex}</div>
      <div style="padding:10px 12px;font:400 12px 'Geist Mono';color:var(--ink2);line-height:1.7">
        on white ${w.ratio}:1<br><span style="color:${w.aa_normal ? '#0B7A4B' : '#A4452C'}">${w.aa_normal ? 'AA text' : w.aa_large ? 'AA large only' : 'fails AA'}</span>
      </div></div>`;
  }).join('');
  return `<section class="panel">${head({ ...D.palette, result: { results: list, sources: { 'local-palettes': { count: 1 } } } })}
  <div class="pb"><div style="display:flex;gap:12px">${sw}</div></div>
  <div class="note">${esc(p.note)}</div></section>`;
}

function fontsPanel() {
  const rows = new Map();
  for (const f of D.fonts.result.results) {
    const key = f.title.toLowerCase();
    if (!rows.has(key)) rows.set(key, { title: f.title, items: [] });
    rows.get(key).items.push(f);
  }
  const list = [...rows.values()].slice(0, 5);
  const css = [];
  const cards = list.map((r, i) => {
    const fsrc = r.items.find((x) => x.source === 'fontsource');
    const fshare = r.items.find((x) => x.source === 'fontshare');
    const family = `spec${i}`;
    if (fsrc) css.push(`@font-face{font-family:"${family}";font-weight:500;src:url(https://cdn.jsdelivr.net/fontsource/fonts/${fsrc.id}@latest/latin-500-normal.woff2)}`);
    else if (fshare) css.push(`@import url("https://api.fontshare.com/v2/css?f[]=${fshare.id}@500&display=swap");`);
    const fam = fsrc ? `"${family}"` : `"${r.title}"`;
    const lic = fsrc ? fsrc.extra.license : `${fshare?.extra.license_type}`;
    const cat = r.items[0].extra.category;
    return `<div style="display:flex;align-items:center;gap:20px;padding:14px 4px;border-bottom:1px solid var(--line)">
      <div style="font:500 44px ${fam},sans-serif;width:92px;line-height:1">Aa</div>
      <div style="flex:1;min-width:0"><div style="font:500 25px ${fam},sans-serif;white-space:nowrap">${esc(r.title)}</div>
        <div class="lic" style="margin-top:4px">${esc(cat)} · ${esc(lic)}</div></div>
      <div>${r.items.map((x) => `<span class="chip">${esc(x.source)}</span>`).join('')}</div></div>`;
  });
  return { css: css.join('\n'), html: `<section class="panel">${head(D.fonts)}<div class="pb" style="padding-top:4px;padding-bottom:4px">${cards.join('')}</div>
  <div class="note">Specimens loaded from Fontsource and Fontshare, merged when several sources list the same family</div></section>` };
}

async function imagesPanel() {
  const items = D.images.result.results.slice(0, 6);
  const cells = [];
  for (const it of items) {
    const uri = await dataUri(it.thumbnail_url);
    const lic = it.extra.license_version ? `CC ${String(it.extra.license).toUpperCase()} ${it.extra.license_version}` : it.extra.license;
    const who = it.extra.creator ?? it.extra.artist;
    cells.push(`<figure style="margin:0"><div style="aspect-ratio:4/3;border-radius:8px;overflow:hidden;background:#dde"><img src="${uri}" style="width:100%;height:100%;object-fit:cover;display:block"></div>
      <figcaption style="padding-top:8px"><div style="font:600 13px Hanken;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.title)}</div>
      <div class="lic" style="margin-top:2px">${esc(lic)} · ${esc(who)}</div><div class="lic">${esc(it.source)}</div></figcaption></figure>`);
  }
  return `<section class="panel">${head(D.images)}<div class="pb" style="display:grid;grid-template-columns:repeat(var(--cols,3),minmax(0,1fr));gap:14px">${cells.join('')}</div>
  <div class="note">Thumbnails hotlinked from the sources, license and creator from each result. Only commercially usable licenses (commercial: true)</div></section>`;
}

function codePanel() {
  const rows = (d, n, sub) => d.result.results.slice(0, n).map((it) => `<div style="display:flex;align-items:baseline;gap:12px;padding:9px 0;border-bottom:1px solid var(--line)">
    <span class="chip" style="min-width:74px;text-align:center">${esc(it.source)}</span>
    <div style="flex:1;min-width:0"><div style="font:600 14px Hanken;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.title)}</div>
      <div class="lic" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub(it))}</div></div></div>`).join('');
  return `<section class="panel">${head(D.code)}<div class="pb" style="padding-top:6px;padding-bottom:6px">${rows(D.code, 6, (it) => it.extra?.install ?? it.description ?? '')}</div>
  <div class="note">Install commands as returned. get_code_component then fetches the files.</div></section>`;
}

function systemsPanel() {
  const rows = D.systems.result.results.slice(0, 5).map((it) => `<div style="padding:9px 0;border-bottom:1px solid var(--line)">
    <div style="font:600 14px Hanken;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.title)}</div>
    <div class="lic" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.url.replace(/^https:\/\//, ''))}</div></div>`).join('');
  return `<section class="panel">${head(D.systems)}<div class="pb" style="padding-top:6px;padding-bottom:6px">${rows}</div>
  <div class="note">Links and short descriptions from the design systems' own llms.txt files</div></section>`;
}

/* ----------------------------------------------------------------- terminal */
function jsonHtml(value, indent = 0, maxStr = 120) {
  const pad = '  '.repeat(indent);
  const pad1 = '  '.repeat(indent + 1);
  if (value === null) return '<i class="nl">null</i>';
  if (typeof value === 'string') {
    const s = value.length > maxStr ? value.slice(0, maxStr - 1) + '…' : value;
    return `<i class="s">${esc(JSON.stringify(s))}</i>`;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return `<i class="n">${value}</i>`;
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    if (value.every((v) => typeof v !== 'object')) return `[${value.map((v) => jsonHtml(v, 0, maxStr)).join(', ')}]`;
    return `[\n${value.map((v) => pad1 + jsonHtml(v, indent + 1, maxStr)).join(',\n')}\n${pad}]`;
  }
  const entries = Object.entries(value);
  return `{\n${entries.map(([k, v]) => `${pad1}<i class="k">${esc(JSON.stringify(k))}</i>: ${jsonHtml(v, indent + 1, maxStr)}`).join(',\n')}\n${pad}}`;
}

function terminalHtml() {
  const d = D.icons;
  const first = d.result.results[2]; // lucide:shopping-cart
  const shown = {
    query: d.result.query,
    kind: d.result.kind,
    results: [first],
  };
  // The array holds one real result; the remaining ones are not drawn. The ellipsis line says so.
  const body = jsonHtml(shown, 0, 110).replace(/\n\s*\]\n\}$/, `,\n    <i class="c">… ${d.result.results.length - 1} more results</i>\n  ]\n}`);
  const call = `{\n  <i class="k">"name"</i>: <i class="s">"${d.tool}"</i>,\n  <i class="k">"arguments"</i>: ${jsonHtml(d.arguments, 1)}\n}`;
  return `<section class="term">
    <div class="bar"><span></span><span></span><span></span><b>design-scout-mcp · stdio</b><em>MCP tools/call</em></div>
    <pre><i class="c"># request</i>
<i class="p">→</i> ${call}

<i class="c"># response (shortened: one result of ${d.result.results.length}, long strings cut)</i>
<i class="p">←</i> ${body}</pre></section>`;
}
const TERM_CSS = `
.term{background:var(--term);border-radius:14px;overflow:hidden;box-shadow:0 18px 50px rgba(5,30,34,.35)}
.bar{display:flex;align-items:center;gap:7px;padding:12px 16px;background:var(--term2);border-bottom:1px solid #1B3D43}
.bar span{width:11px;height:11px;border-radius:50%;background:#2B4A50}
.bar b{font:500 13px "Geist Mono";color:#9BC4C4;margin-left:10px}.bar em{margin-left:auto;font:400 12px "Geist Mono";color:#5E8A8C;font-style:normal}
.term pre{margin:0;padding:20px 22px 24px;font:400 13.5px/1.62 "Geist Mono";color:#CFE7E5;white-space:pre-wrap;word-break:break-word}
.term i{font-style:normal}.k{color:#7FE3D6}.s{color:#F4C98B}.n{color:#F29B8A}.c{color:#5E8A8C}.p{color:#7FE3D6}.nl{color:#F29B8A}
`;

/* ----------------------------------------------------------------- pages */
const page = (inner, extraCss = '', width = 1000) => `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}${TERM_CSS}${extraCss}body{width:${width}px}</style></head><body>${inner}</body></html>`;

async function main() {
  const fonts = fontsPanel();
  const [icons, images] = await Promise.all([iconsPanel(), imagesPanel()]);
  const palette = palettePanel();
  const code = codePanel();
  const systems = systemsPanel();

  const jobs = [
    { name: 'tool-call', transparent: true, html: page(`<div class="frame" style="background:transparent">${terminalHtml()}</div>`, 'body{background:transparent}'), width: 1000 },
    { name: 'icons', html: page(`<div class="frame">${icons}</div>`, '', 900), width: 900 },
    { name: 'palette', html: page(`<div class="frame">${palette}</div>`, '', 900), width: 900 },
    { name: 'fonts', html: page(`<div class="frame">${fonts.html}</div>`, fonts.css, 900), width: 900 },
    { name: 'images', dsf: 1.35, html: page(`<div class="frame">${images}</div>`, '', 900), width: 900 },
    { name: 'code', html: page(`<div class="frame" style="display:grid;gap:18px">${code}${systems}</div>`, '', 900), width: 900 },
    {
      name: 'overview',
      dsf: 1.35,
      width: 1500,
      html: page(
        `<div class="frame" style="padding:32px"><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;align-items:start">
          <div style="display:grid;gap:20px">${icons}${palette}</div>
          <div style="display:grid;gap:20px">${images}${systems}</div>
          <div style="display:grid;gap:20px">${fonts.html}${code}</div></div></div>`,
        fonts.css + '.pb{--cols:2}',
        1500,
      ),
    },
  ];

  // Social preview (1280x640) for the GitHub repository settings.
  const { ADAPTERS } = await import(pathToFileURL(join(repo, 'dist', 'src', 'registry.js')).href);
  const stats = { sources: ADAPTERS.length, tools: D.tools.length, keyless: ADAPTERS.filter((a) => a.access === "keyless" && !a.envVars.length).length };
  const logoSvg = readFileSync(join(repo, 'assets', 'brand', 'logo-dark.svg'), 'utf8').replace(/<svg ([^>]*?)width="\d+" height="64"/, '<svg $1height="64"');
  const iconCells = [];
  for (const it of D.icons.result.results.slice(2, 6)) {
    let svg = await (await fetch(it.image_url)).text();
    svg = svg.replace(/width="[^"]*"/, 'width="40"').replace(/height="[^"]*"/, 'height="40"');
    iconCells.push(`<div style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:12px;height:76px;display:flex;align-items:center;justify-content:center;color:#E8FBF8">${svg}</div>`);
  }
  const pal = D.palette.result.schemes.triadic.map((c) => `<div style="flex:1;height:76px;border-radius:12px;background:${c.hex};display:flex;align-items:flex-end;padding:8px 10px;font:500 13px 'Geist Mono';color:${c.best_text_color}">${c.hex}</div>`).join('');
  const social = `<div style="width:1280px;height:640px;position:relative;overflow:hidden;background:radial-gradient(900px 500px at 85% 0%,#0F6A73 0%,rgba(15,106,115,0) 70%),linear-gradient(135deg,#0A2226,#0A3A40);color:#F2FBFA">
    <div style="position:absolute;left:72px;top:64px">${logoSvg.replace('<svg ', '<svg style="height:56px;width:auto" ')}</div>
    <h1 style="position:absolute;left:72px;top:184px;width:600px;font:800 68px/1.02 Bricolage;letter-spacing:-1.5px">Design inspiration for AI agents</h1>
    <p style="position:absolute;left:72px;top:400px;width:560px;font:400 24px/1.4 Hanken;color:#A9D8D5">Icons, fonts, palettes, components and photos from ${stats.sources} sources. License and attribution on every result.</p>
    <div style="position:absolute;left:72px;bottom:52px;display:flex;gap:36px;font:500 20px 'Geist Mono';color:#7FE3D6"><span>${stats.sources} sources</span><span>${stats.tools} tools</span><span>${stats.keyless} need no key</span></div>
    <div style="position:absolute;right:64px;top:92px;width:440px;display:grid;gap:16px">
      <div style="background:#06191C;border:1px solid #1B3D43;border-radius:16px;padding:18px 20px;font:400 17px/1.5 'Geist Mono';color:#CFE7E5"><span style="color:#5E8A8C"># one MCP server</span><br><span style="color:#7FE3D6">claude mcp add</span> design-scout \<br>&nbsp;&nbsp;-- npx -y design-scout-mcp</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px">${iconCells.join('')}</div>
      <div style="display:flex;gap:10px">${pal}</div>
      <div style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:14px 18px;display:flex;gap:18px;align-items:baseline"><span style="font:500 40px Bricolage">Aa</span><span style="font:400 15px 'Geist Mono';color:#A9D8D5">search_fonts · search_icons · generate_palette · search_images</span></div>
    </div></div>`;
  writeFileSync(join(tmp, 'social-preview.html'), page(social, 'body{background:#0A2226}', 1280));
  const sp = await chromium.launch();
  const sctx = await sp.newContext({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
  const spg = await sctx.newPage();
  await spg.goto(pathToFileURL(join(tmp, 'social-preview.html')).href, { waitUntil: 'networkidle' });
  await spg.evaluate(() => document.fonts.ready);
  const spRaw = await spg.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1280, height: 640 } });
  const spFile = join(repo, 'assets', 'brand', 'social-preview.png');
  await sharp(spRaw).png({ palette: true, quality: 95, effort: 10, colours: 256, dither: 0.5 }).toFile(spFile);
  console.log(`social-preview.png\t${Math.round(statSync(spFile).size / 1024)} KB`);
  await sp.close();

  const browser = await chromium.launch();
  for (const job of jobs) {
    writeFileSync(join(tmp, `${job.name}.html`), job.html);
    const ctx = await browser.newContext({ viewport: { width: job.width, height: 800 }, deviceScaleFactor: job.dsf ?? 2 });
    const pg = await ctx.newPage();
    await pg.goto(pathToFileURL(join(tmp, `${job.name}.html`)).href, { waitUntil: 'networkidle' });
    await pg.evaluate(() => document.fonts.ready);
    await pg.waitForTimeout(400);
    const raw = await pg.locator('.frame').screenshot({ type: 'png', omitBackground: !!job.transparent });
    const file = join(shots, `${job.name}.png`);
    await sharp(raw).png({ palette: true, quality: 92, effort: 10, colours: 256, dither: 0.6 }).toFile(file);
    console.log(`${job.name}.png\t${Math.round(statSync(file).size / 1024)} KB`);
    await ctx.close();
  }
  await browser.close();
}
await main();

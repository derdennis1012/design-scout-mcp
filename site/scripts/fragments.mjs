// HTML fragments for index.html, generated from the adapter metadata, the tool definitions and the answers recorded
// over stdio (scripts/screenshots/data/stage). Every icon, font, color, component, photo and logo shown comes from
// there. The mock pricing page in the hero is demo copy; its design assets are the recorded results.
export const SITE = 'https://derdennis1012.github.io/design-scout-mcp/';
export const REPO = 'https://github.com/derdennis1012/design-scout-mcp';
const DOCS = `${REPO}/blob/main/docs/`;
const BASE = '/design-scout-mcp/';

import { cssFamily, safeFamily, safeHex, safeId, safeUrl, sanitizeSvg } from '../src/sanitize.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Third-party SVG (Iconify, Simple Icons) is rebuilt from allowed elements and attributes (src/sanitize.js). */
const svg = (markup, cls = '') => sanitizeSvg(markup, { 'aria-hidden': 'true', focusable: 'false', ...(cls ? { class: cls } : {}) });
/** href attribute value for third-party links; null for anything that is not http(s). */
const href = (u) => {
  const v = safeUrl(u);
  return v ? esc(v) : null;
};
/** A link if the URL is http(s), otherwise the plain text. */
const link = (u, text, attrs = 'rel="noopener"', escape = true) => {
  const h = href(u);
  const body = escape ? esc(text) : text;
  return h ? `<a href="${h}" ${attrs}>${body}</a>` : `<span>${body}</span>`;
};
/** CSS font-family value for a recorded family, e.g. 'S Hanken Grotesk'. */
const ff = (family) => esc(cssFamily(`S ${family}`));

const LICENSE_LABEL = { cc0: 'CC0 1.0', by: 'CC BY', 'by-sa': 'CC BY-SA' };

// Adapter ids and design-system ids mapped to their Simple Icons slug (fetched through get_icon_svg).
const LOGO_SLUG = {
  iconify: 'iconify', shadcn: 'shadcnui', googlefonts: 'googlefonts', openverse: 'openverse', wikimedia: 'wikimediacommons',
  unsplash: 'unsplash', pexels: 'pexels', pixabay: 'pixabay', figma: 'figma', material3: 'materialdesign', lospec: 'lospec',
  dribbble: 'dribbble', carbon: 'ibm', 'ant-design': 'antdesign', mantine: 'mantine', 'chakra-ui': 'chakraui', atlassian: 'atlassian',
  'base-ui': 'baseui', heroui: 'heroui',
};
const SHORT_NAME = { 'Figma (your team library)': 'Figma', 'shadcn/ui and registries': 'shadcn/ui', 'UXPin Adele directory': 'Adele', 'Lospec Palette List': 'Lospec', 'Carbon Design System (IBM)': 'Carbon', 'Atlassian Design System': 'Atlassian', 'Material Design 3': 'Material 3', 'The Component Gallery': 'Component Gallery', 'Design system docs (llms.txt)': 'Design system docs', 'Fontshare (Indian Type Foundry)': 'Fontshare' };
// Left out of the dock: internal or unavailable sources and the umbrella adapter that the systems below replace.
const DOCK_SKIP = new Set(['local-palettes', 'design-system-docs', 'onepagelove', 'colormind']);

const logo = (data, slug, cls) => (slug && data.stage.logos[slug] ? svg(data.stage.logos[slug], cls) : '');
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/* ------------------------------------------------------------------ fonts */

/** Every recorded Fontsource result with a stored OFL file, for specimens and headings. */
function fontList(data) {
  const map = new Map();
  for (const f of data.stage.fonts) map.set(f.id, { id: f.id, family: f.family, license: f.license, category: 'sans-serif', query: 'grotesk', weights: [400, 600] });
  for (const f of data.stage.wallFonts) if (!map.has(f.id)) map.set(f.id, { id: f.id, family: f.family, license: f.license, category: f.category, query: f.query, weights: [600], url: f.url, install: f.install });
  return [...map.values()].filter((f) => safeFamily(f.family) && safeId(f.id));
}

function fontFaces(data) {
  return fontList(data)
    .flatMap((f) => f.weights.map((w) => `@font-face{font-family:${cssFamily(`S ${f.family}`)};font-weight:${w === 600 && f.weights.length === 1 ? '400 700' : w};font-display:swap;src:url(${BASE}stage/font-${f.id}-${w}.woff2) format("woff2")}`))
    .join('');
}

// Section headings are set in fonts the server found. The label names the font; a click cycles through them.
const HEADING_FONTS = ['familjen-grotesk', 'schibsted-grotesk', 'host-grotesk', 'hanken-grotesk', '42dot-sans', 'alegreya'];
function heading(data, id, text, n) {
  const fonts = fontList(data);
  const f = fonts.find((x) => x.id === HEADING_FONTS[n % HEADING_FONTS.length]) ?? fonts[0];
  return `<div class="fx" style="--fx:${ff(f.family)}"><h2 id="${id}">${text}</h2><button type="button" class="fx-label" data-fx disabled><span class="fx-name">Set in ${esc(f.family)}</span> · <span class="fx-lic">${esc(f.license)}</span> · search_fonts</button></div>`;
}

/* ------------------------------------------------------------------ hero: without / with */

const PLANS = [
  { name: 'Free', price: '$0', per: 'forever', items: ['Up to 100 notes', 'Sync on 2 devices', 'Markdown export'], cta: 'Start free', slop: 'Get started ✨' },
  { name: 'Pro', price: '$8', per: 'per month', items: ['Unlimited notes', 'Sync on all devices', 'Version history'], cta: 'Get Pro', slop: 'Go Pro 🚀', featured: true },
  { name: 'Team', price: '$15', per: 'per user', items: ['Shared notebooks', 'Admin roles', 'Priority support'], cta: 'Contact sales', slop: 'Let’s talk 💬' },
];
const SLOP_ICONS = ['✅', '🚀', '💎'];

function mock(data, real) {
  const s = data.stage;
  const check = s.icons.find((i) => i.id === 'lucide:check');
  const photo = s.photos[0];
  const base = s.palette.colors.find((c) => c.hex === s.palette.base);
  const font = s.fonts[1];
  const chip = (cls, tool, value) => (real ? `<span class="mk-chip ${cls}"><code>${esc(tool)}</code><span>${value}</span></span>` : '');
  const ic = (i) => `<span class="mk-ic"><span class="mk-emoji" aria-hidden="true">${SLOP_ICONS[i % 3]}</span>${svg(check.svg, 'mk-svg')}</span>`;
  const plans = PLANS.map((p, pi) => `<div class="mk-card${p.featured ? ' mk-feat' : ''}">
      <p class="mk-pn">${p.name}${p.featured ? '<span class="mk-pop">Popular</span>' : ''}</p>
      <p class="mk-price"><b>${p.price}</b> <span>${p.per}</span></p>
      <ul>${p.items.map((t, i) => `<li>${ic(i + pi)}${t}</li>`).join('')}</ul>
      <span class="mk-btn${p.featured ? ' mk-btn-p' : ''}"><span class="mk-l-slop">${p.slop}</span><span class="mk-l-real">${p.cta}</span></span>
    </div>`).join('');
  return `<div class="mk${real ? ' mk-real on-font on-color on-icons on-card on-photo' : ' mk-slop'}" style="--mk-font:${ff(font.family)};--mk-primary:${esc(safeHex(base.hex))}"${real ? ' data-real' : ' aria-hidden="true"'}>
    <div class="mk-bar" aria-hidden="true"><i></i><i></i><i></i><span>notes.app/pricing</span></div>
    <div class="mk-page">
      <div class="mk-bg" aria-hidden="true"></div>
      <div class="mk-nav"><b>Notes</b><span>Features</span><span>Pricing</span><span class="mk-sign">Sign in</span></div>
      <div class="mk-hero">
        <div class="mk-copy">
          <p class="mk-kicker"><span class="mk-l-slop">✨ NEW: AI-powered</span><span class="mk-l-real">Pricing</span></p>
          <p class="mk-h"><span class="mk-l-slop">Unlock your potential</span><span class="mk-l-real">Plans that grow with your notes</span>${chip('c-font', 'search_fonts', `${esc(font.family)} · ${esc(font.license)}`)}</p>
          <p class="mk-sub"><span class="mk-l-slop">Supercharge your productivity with notes that transform the way you think.</span><span class="mk-l-real">Start free and upgrade when your notebook outgrows it.</span></p>
          <p class="mk-toggle"><span class="is-on">Monthly</span><span>Yearly</span></p>
          ${chip('c-color', 'generate_palette', `${esc(base.hex)} · ${Number(base.ratio)}:1 AA`)}
        </div>
        <div class="mk-photo"><span class="mk-blob" aria-hidden="true">🧠</span><img src="${BASE}stage/${esc(photo.file)}" alt="${real ? `${esc(photo.title.replace(/-/g, ' '))}, photo by ${esc(photo.creator)}, CC0` : ''}" width="800" height="534" decoding="async">${chip('c-photo', 'search_images', `${esc(photo.creator)} · CC0 1.0`)}</div>
      </div>
      <div class="mk-plans">${plans}${chip('c-icons', 'search_icons', `${esc(check.id)} · ${esc(check.license)}`)}${chip('c-card', 'get_code_component', 'shadcn/ui card · MIT')}</div>
    </div>
  </div>`;
}

const STEPS = [
  ['font', 'search_fonts', 'Typeface'],
  ['color', 'generate_palette', 'Colors'],
  ['icons', 'search_icons', 'Icons'],
  ['card', 'get_code_component', 'Card'],
  ['photo', 'search_images', 'Photo'],
];

function compare(data) {
  const s = data.stage;
  const vals = { font: `${s.fonts[1].family}, OFL-1.1`, color: `${s.palette.base}, 5.13:1 on white`, icons: 'lucide:check, ISC', card: 'shadcn/ui card, MIT', photo: `CC0 photo by ${s.photos[0].creator}` };
  const steps = STEPS.map(([k, tool, label], i) => `<li data-cstep="${k}"><span class="cs-n">${i + 1}</span><span class="cs-t"><b>${label}</b><code>${tool}</code></span><span class="cs-v">${esc(vals[k])}</span></li>`).join('');
  return `<style>${fontFaces(data)}</style>
  <div class="cmp" data-cmp style="--pos:50%">
    <div class="cmp-view">
      <div class="cmp-side cmp-a"><p class="cmp-tag">Without design references</p>${mock(data, false)}</div>
      <div class="cmp-side cmp-b"><p class="cmp-tag cmp-tag-b">With design-scout</p>${mock(data, true)}</div>
      <div class="cmp-handle" aria-hidden="true"><span><svg viewBox="0 0 16 16"><path d="M6 4L2 8l4 4M10 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div>
      <input class="cmp-range" type="range" min="0" max="100" value="50" step="0.5" aria-label="Compare the page without and with design references" hidden>
    </div>
    <div class="cmp-switch seg" role="group" aria-label="Which page to show" data-cmp-switch hidden><button type="button" data-side="a" aria-pressed="false">Without references</button><button type="button" data-side="b" aria-pressed="true">With design-scout</button></div>
    <ol class="cmp-steps" aria-label="Tool calls that changed the page">${steps}</ol>
    <button type="button" class="cmp-replay" data-cmp-replay hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8a5 5 0 1 0 1.6-3.7M3 3v3h3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>Replay</button>
  </div>`;
}

/* ------------------------------------------------------------------ logo dock */

function dock(data) {
  const s = data.stage;
  const items = [
    ...data.sources.filter((x) => !DOCK_SKIP.has(x.id)).map((x) => ({ id: x.id, name: SHORT_NAME[x.name] ?? x.name, slug: LOGO_SLUG[x.id], href: x.docs })),
    ...data.designSystems.map((x) => ({ id: x.id, name: SHORT_NAME[x.name] ?? x.name, slug: LOGO_SLUG[x.id], href: x.site })),
  ];
  // Every tile is drawn the same way: a single-color mark on a white tile, the brand color on hover. Simple Icons
  // glyphs are inline SVG; sources without one use the mark cut out of their favicon (favicon-marks.mjs).
  const tiles = [];
  const rest = [];
  for (const it of items) {
    const glyph = it.slug && s.logos[it.slug] ? svg(s.logos[it.slug], 'dk-glyph') : '';
    const m = s.marks[it.id];
    const mark = m && safeId(m.file) && safeHex(m.color) ? m : null;
    const h = href(it.href);
    if (!h || (!glyph && !mark)) {
      rest.push(link(it.href, it.name));
      continue;
    }
    // Near-white brand colors would make the hover invisible on the white tile; those get ink.
    const brand = (glyph ? safeHex(s.logoColors[it.slug]) : mark.color) ?? '#0e1116';
    const bg = lum(brand) > 0.8 ? '#0e1116' : brand;
    const fg = lum(bg) > 0.45 ? '#0e1116' : '#ffffff';
    const visual = glyph || `<span class="dk-mark" style="--m:url(${BASE}stage/${esc(mark.file)})" aria-hidden="true"></span>`;
    tiles.push(`<li><a href="${h}" rel="noopener" style="--bg:${esc(bg)};--fg:${fg}">${visual}<span class="dk-name">${esc(it.name)}</span></a></li>`);
  }
  return { tiles: tiles.join(''), rest: rest.join(', ') };
}

/* ------------------------------------------------------------------ type scene */

// A specimen board: every family the searches returned, grouped by search, each set in itself; the selected one large
// with an editable sample line. Without scripts it is a static list with the first family selected.
const SAMPLE = 'Plans that grow with your notes';
function typeScene(data) {
  const fonts = fontList(data);
  const groups = new Map();
  for (const f of fonts) groups.set(f.query, [...(groups.get(f.query) ?? []), f]);
  let n = 0;
  const index = [...groups].map(([q, list]) => `<div class="ts-group" role="group" aria-label="search_fonts ${esc(q)}"><p class="ts-q" aria-hidden="true">search_fonts “${esc(q)}”</p>${list.map((f) => {
    const i = n++;
    return `<button type="button" class="ts-pick" role="radio" aria-checked="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-i="${i}" data-family="${esc(f.family)}" data-cat="${esc(f.category)}" data-lic="${esc(f.license)}" data-q="${esc(f.query)}" style="--ff:${ff(f.family)}"><span class="ts-name">${esc(f.family)}</span><span class="ts-lic">${esc(f.license)}</span><i class="ts-tick" aria-hidden="true"></i></button>`;
  }).join('')}</div>`).join('');
  const f = fonts[0];
  return `<div class="ts-panel" style="--ff:${ff(f.family)}">
    <div class="ts-stage">
      <p class="ts-meta" data-ts-meta><span data-ts-cat>${esc(f.category)}</span><span class="ts-ok" data-ts-lic>${esc(f.license)}</span><span>search_fonts “<span data-ts-q>${esc(f.query)}</span>”</span></p>
      <p class="ts-word" data-ts-word>${esc(f.family)}</p>
      <label class="ts-try"><span class="sr-only">Sample text, type to try the typeface</span><input type="text" value="${SAMPLE}" maxlength="80" spellcheck="false" autocomplete="off" data-ts-input></label>
      <p class="ts-glyphs" aria-hidden="true">Aa Bb Gg Qq Rr 0123456789 &amp; ?! €</p>
      <p class="ts-count" aria-hidden="true"><span data-ts-n>01</span> / ${String(fonts.length).padStart(2, '0')}</p>
    </div>
    <div class="ts-index" role="radiogroup" aria-label="Typefaces found by search_fonts">${index}</div>
  </div>`;
}

/* ------------------------------------------------------------------ icon wall */

function iconWall(data) {
  const w = data.stage.wallIcons;
  // Deterministic shuffle, so the wall looks mixed before it sorts itself.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const order = w.icons.map((_, i) => i).sort(() => rnd() - 0.5);
  const cell = (ic, i) => `<li data-q="${esc(ic.q)}" data-set="${esc(ic.set)}" data-i="${i}" style="order:${order.indexOf(i)}" title="${esc(ic.id)} · ${esc(ic.license)}">${svg(ic.svg)}</li>`;
  // The page carries the first three icons of every search; the rest (most of the HTML weight) is a separate file
  // that the script appends before the wall scrolls into view.
  const seen = new Map();
  const first = [];
  const rest = [];
  w.icons.forEach((ic, i) => {
    const n = seen.get(ic.q) ?? 0;
    seen.set(ic.q, n + 1);
    (n < 3 ? first : rest).push(cell(ic, i));
  });
  return { cells: first.join(''), rest: rest.join(''), shown: first.length, count: w.icons.length, queries: w.queries.length };
}

/* ------------------------------------------------------------------ playground (static first state) */

function playground(data) {
  return data.stage.icons.map((ic) => {
    const [prefix, name] = ic.id.split(':');
    return `<li class="pg-icon">${link(`https://icon-sets.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}/`, `${svg(ic.svg)}<span class="pg-t">${esc(ic.id)}</span><span class="pg-m">${esc(ic.license)} · Iconify</span>`, 'rel="noopener"', false)}</li>`;
  }).join('');
}

/** The recorded search_images answer, shown when the Photos tab opens, so that costs no request. */
function playgroundPhotos(data) {
  const s = data.stage;
  const c = s.calls.images;
  const lic = (l) => ({ cc0: 'CC0 1.0', by: 'CC BY', 'by-sa': 'CC BY-SA', pdm: 'Public domain' })[l] ?? String(l).toUpperCase();
  const items = s.photos.map((p) => `<li class="pg-photo">${link(p.url, `<img src="${BASE}stage/${esc(p.file)}" alt="${esc(p.title.replace(/-/g, ' '))}, by ${esc(p.creator)}" loading="lazy" decoding="async" width="400" height="267">`, 'rel="noopener" class="pg-ph"', false)}<p>${link(p.licenseUrl, lic(p.license))} · ${esc(p.creator)} · ${esc(p.provider)}</p></li>`).join('');
  const callLine = `<code>${esc(c.tool)}</code>(query “${esc(c.args.query)}”) · recorded, ${c.ms} ms`;
  return `<template data-pg-photos data-call="${esc(callLine)}">${items}</template>`;
}

function anatomy(data) {
  const s = data.stage;
  const p = s.photos[0];
  const ic = s.icons.find((i) => i.id === 'lucide:check');
  const f = s.fonts[1];
  const ace = s.code.find((r) => r.source === 'aceternity');
  const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const a = (u, text) => link(u, text);
  return `
  <article class="res">
    <div class="res-visual res-photo"><img src="${BASE}stage/${esc(p.file)}" alt="${esc(p.title.replace(/-/g, ' '))}, photo by ${esc(p.creator)}" width="800" height="534" loading="lazy" decoding="async"></div>
    <div class="res-text"><p class="res-kind">Photo · Openverse</p><h3>${esc(p.title)}</h3>
    <dl>${row('License', a(p.licenseUrl, 'CC0 1.0'))}${row('Creator', a(p.creatorUrl, p.creator))}${row('Original', a(p.url, 'flickr.com'))}</dl></div>
  </article>
  <article class="res">
    <div class="res-visual res-icon">${svg(ic.svg)}</div>
    <div class="res-text"><p class="res-kind">Icon · Iconify</p><h3>${esc(ic.id)}</h3>
    <dl>${row('License', 'ISC')}${row('Author', esc(ic.author))}${row('Format', 'SVG, currentColor')}</dl></div>
  </article>
  <article class="res">
    <div class="res-visual res-font" style="--ff:${ff(f.family)}"><span aria-hidden="true">Aa</span></div>
    <div class="res-text"><p class="res-kind">Font · Fontsource, Google Fonts</p><h3>${esc(f.family)}</h3>
    <dl>${row('License', 'OFL-1.1')}${row('Weights', `${Number(f.weights[0])} to ${Number(f.weights.at(-1))}`)}${row('Install', `<code>${esc(f.install.replace('npm install ', ''))}</code>`)}</dl></div>
  </article>
  <article class="res res-warn">
    <div class="res-visual res-code"><code><span>{</span><span class="ln">"source": "${esc(ace.source)}",</span><span class="ln">"id": "${esc(ace.id)}",</span><span class="ln">"license": <span class="t-w" style="display:inline">"${esc(ace.license)}"</span></span><span>}</span></code></div>
    <div class="res-text"><p class="res-kind">Component · Aceternity UI</p><h3>${esc(ace.title)}</h3>
    <dl>${row('License', '<span class="warn">not stated</span>')}${row('Code', 'not provided by the server')}${row('Link', a(ace.url, 'ui.aceternity.com'))}</dl></div>
  </article>`;
}

/* ------------------------------------------------------------------ install */

const entry = { command: 'npx', args: ['-y', 'design-scout-mcp'] };
const json = (v) => JSON.stringify(v, null, 2).replace(/\[\n\s*([^[\]{}]*?)\n\s*\]/g, (m, inner) => `[${inner.replace(/\n\s*/g, ' ')}]`);

export const CONFIGS = [
  { id: 'claude-code', label: 'Claude Code', logo: 'claude', where: 'Run in your project. Add <code>--scope user</code> to use it everywhere.', code: 'claude mcp add design-scout -- npx -y design-scout-mcp' },
  { id: 'claude-desktop', label: 'Claude Desktop', logo: 'claude', where: 'Settings, Developer, Edit Config. Restart Claude afterwards.', code: json({ mcpServers: { 'design-scout': entry } }) },
  { id: 'cursor', label: 'Cursor', logo: 'cursor', where: '<code>~/.cursor/mcp.json</code>, or <code>.cursor/mcp.json</code> in a project.', code: json({ mcpServers: { 'design-scout': entry } }) },
  { id: 'vscode', label: 'VS Code', logo: 'visualstudiocode', where: '<code>.vscode/mcp.json</code>. VS Code uses the key <code>servers</code> and needs <code>type</code>.', code: json({ servers: { 'design-scout': { type: 'stdio', ...entry } } }) },
  { id: 'windsurf', label: 'Windsurf', logo: 'windsurf', where: '<code>~/.codeium/windsurf/mcp_config.json</code>.', code: json({ mcpServers: { 'design-scout': entry } }) },
];

/** The recorded answers to the two searches in the example prompt (scripts/screenshots/data/stage). */
function transcript(data) {
  const c = data.stage.calls;
  const args = (a) => Object.entries(a).map(([k, v]) => `<span class="tr-k">${esc(k)}</span> ${esc(Array.isArray(v) ? v.join(', ') : JSON.stringify(v))}`).join('<span class="tr-sep">·</span>');
  const row = (call, body) => `<li><p class="tr-call"><code>${esc(call.tool)}</code><span class="tr-args">${args(call.args)}</span><span class="tr-res">${Number(call.count)} results · ${Number(call.ms).toLocaleString('en-US')} ms</span></p><p class="tr-out">${body}</p></li>`;
  const icons = c.icons.top.slice(0, 5).map((r) => `${esc(r.id)} <span class="tr-lic">${esc(r.license ?? 'no license')}</span>`).join(', ');
  const fonts = c.fonts.top.map(esc).join(', ');
  return `<ol class="tr" aria-label="Recorded answers to the two searches in this prompt">${row(c.icons, `${icons} …`)}${row(c.fonts, fonts)}</ol>`;
}

const copyBtn = (label) => `<button type="button" class="copy" data-copy aria-label="Copy ${esc(label)}"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg><span class="copy-idle">Copy</span><span class="copy-done" aria-hidden="true">Copied</span></button>`;

function configTabs(data) {
  const tabs = CONFIGS.map((c, i) => `<button type="button" role="tab" id="tab-${c.id}" aria-controls="panel-${c.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${logo(data, c.logo, 'ct-logo')}<span>${esc(c.label)}</span></button>`).join('');
  const panels = CONFIGS.map(
    (c, i) => `<div role="tabpanel" id="panel-${c.id}" aria-labelledby="tab-${c.id}" class="cfg-panel"${i === 0 ? '' : ' data-js-hidden'}>
      <h3 class="cfg-h">${esc(c.label)}</h3>
      <div class="code"><pre><code>${esc(c.code)}</code></pre>${copyBtn(c.label + ' configuration')}</div>
      <p class="cfg-where">${c.where}</p></div>`,
  ).join('\n');
  return `<div class="cfg-tabs" role="tablist" aria-label="MCP client">${tabs}</div><div class="cfg-panels">${panels}</div>`;
}


export function fragments(data) {
  const c = data.counts;
  const d = dock(data);
  const wall = iconWall(data);
  const fonts = fontList(data);
  return {
    SITE_URL: SITE,
    REPO_URL: REPO,
    DOCS_URL: DOCS,
    VERSION: esc(data.version),
    N_SOURCES: String(c.sources),
    N_TOOLS: String(c.tools),
    N_KEYFREE: String(c.keyFree),
    N_EXCLUDED: String(c.excluded),
    N_FONTS: String(fonts.length),
    N_ICONS: String(wall.count),
    N_ICON_QUERIES: String(wall.queries),
    COMPARE: compare(data),
    DOCK: d.tiles,
    DOCK_REST: d.rest,
    TYPE: typeScene(data),
    WALL: wall.cells,
    WALL_REST: wall.rest,
    WALL_NOTE: `${wall.shown} of ${wall.count} icons shown here. The script loads the rest.`,
    PLAYGROUND: playground(data),
    PG_PHOTOS: playgroundPhotos(data),
    ANATOMY: anatomy(data),
    CONFIGS: configTabs(data),
    COPY_PROMPT: copyBtn('example prompt'),
    TRANSCRIPT: transcript(data),
    H_SOURCES: heading(data, 'sources-h', 'Works with the libraries you already use', 0),
    H_TYPE: heading(data, 'type-h', `${fonts.length} typefaces, one search`, 1),
    H_ICONS: heading(data, 'icons-h', `${wall.count} icons from ${wall.queries} searches`, 2),
    H_TRY: heading(data, 'try-h', 'Try it in your browser', 3),
    H_RESULTS: heading(data, 'results-h', 'Each result says where it came from', 4),
    H_INSTALL: heading(data, 'install-h', 'Add it to your client', 5),
    ACCENT: esc(safeHex(data.stage.palette.base) ?? '#3d5afe'),
    LOGO_GITHUB: logo(data, 'github', 'i-gh'),
    LOGO_COFFEE: logo(data, 'buymeacoffee', 'i-coffee'),
  };
}

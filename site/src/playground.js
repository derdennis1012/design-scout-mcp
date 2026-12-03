// Live search in the browser against the same public, key-free APIs the MCP server uses. Only sources that allow
// cross-origin requests are queried; nothing goes through a proxy. Results are shown the way the server returns
// them: name, source, license and a link to the original. The palette is computed locally with the server's own
// color code (src/palette.ts).
import { scheme, wcag } from '../../src/palette.ts';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cleanSvg = (s) => (/^<svg[\s>][\s\S]*<\/svg>$/.test(s) && !/<script|<foreignObject|\son\w+\s*=|href\s*=|url\(/i.test(s) ? s : '');

const KINDS = {
  icons: { tool: 'search_icons', def: 'check', source: 'Iconify', placeholder: 'cart, arrow, calendar …', live: true },
  fonts: { tool: 'search_fonts', def: 'grotesk', source: 'Fontsource', placeholder: 'grotesk, serif, mono …', live: true },
  photos: { tool: 'search_images', def: 'desk', source: 'Openverse, commercial use', placeholder: 'office, coffee, mountains …', live: false },
  components: { tool: 'search_code_components', def: 'card', source: 'shadcn/ui, Magic UI', placeholder: 'button, dialog, marquee …', live: true },
  palette: { tool: 'generate_palette', def: '#3d5afe', source: 'computed in your browser', placeholder: '#3d5afe', live: true },
};

const cache = new Map();
async function getJson(url, signal) {
  if (cache.has(url)) return cache.get(url);
  const res = await fetch(url, { signal, headers: { accept: 'application/json' } });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  const data = await res.json();
  cache.set(url, data);
  return data;
}

/* ---------------------------------------------------------------- searches */

async function icons(q, signal) {
  const data = await getJson(`https://api.iconify.design/search?query=${encodeURIComponent(q)}&limit=48`, signal);
  const cols = data.collections ?? {};
  // Brand logo sets are trademarks; the server flags them, here they are left out.
  const ids = (data.icons ?? []).filter((id) => !/brand|logo/i.test(cols[id.split(':')[0]]?.category ?? '')).slice(0, 24);
  const byPrefix = new Map();
  for (const id of ids) {
    const [p, n] = id.split(':');
    byPrefix.set(p, [...(byPrefix.get(p) ?? []), n]);
  }
  const bodies = new Map();
  await Promise.all([...byPrefix].map(async ([p, names]) => {
    const set = await getJson(`https://api.iconify.design/${p}.json?icons=${names.join(',')}`, signal);
    for (const n of names) {
      const ic = set.icons?.[n] ?? set.icons?.[set.aliases?.[n]?.parent];
      if (ic) bodies.set(`${p}:${n}`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ic.width ?? set.width ?? 16} ${ic.height ?? set.height ?? 16}">${ic.body}</svg>`);
    }
  }));
  return ids.filter((id) => bodies.has(id)).map((id) => {
    const c = cols[id.split(':')[0]] ?? {};
    return { id, svg: bodies.get(id), set: c.name ?? id.split(':')[0], license: c.license?.spdx ?? c.license?.title ?? 'license not stated', url: `https://icon-sets.iconify.design/${id.replace(':', '/')}/` };
  });
}

const CATEGORY = { serif: 'serif', sans: 'sans-serif', 'sans-serif': 'sans-serif', mono: 'monospace', monospace: 'monospace', display: 'display', handwriting: 'handwriting', script: 'handwriting' };
async function fonts(q, signal) {
  const list = await getJson('https://api.fontsource.org/v1/fonts', signal);
  const term = q.toLowerCase().trim();
  const cat = CATEGORY[term];
  const hits = list.filter((f) => (cat ? f.category === cat : f.family.toLowerCase().includes(term)) && f.subsets.includes('latin') && f.type !== 'other');
  hits.sort((a, b) => Number(b.family.toLowerCase().startsWith(term)) - Number(a.family.toLowerCase().startsWith(term)) || b.lastModified.localeCompare(a.lastModified));
  return hits.slice(0, 8).map((f) => ({ id: f.id, family: f.family, category: f.category, license: f.license, weight: f.weights.includes(500) ? 500 : f.weights.includes(400) ? 400 : f.weights[0], url: `https://fontsource.org/fonts/${f.id}` }));
}

async function photos(q, signal) {
  const data = await getJson(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license_type=commercial&page_size=12&mature=false`, signal);
  return (data.results ?? []).map((r) => ({ title: r.title || 'Untitled', creator: r.creator || 'unknown creator', license: `${r.license === 'cc0' ? 'CC0' : `CC ${String(r.license).toUpperCase()}`} ${r.license_version ?? ''}`.trim(), licenseUrl: r.license_url, url: r.foreign_landing_url, thumb: r.thumbnail, provider: r.provider }));
}

async function components(q, signal) {
  const [shadcn, magic] = await Promise.allSettled([getJson('https://ui.shadcn.com/r/index.json', signal), getJson('https://magicui.design/r/registry.json', signal)]);
  const term = q.toLowerCase().trim();
  const out = [];
  if (shadcn.status === 'fulfilled') for (const it of shadcn.value) if (it.type === 'registry:ui' && it.name.includes(term)) out.push({ source: 'shadcn/ui', name: it.name, title: it.name.replace(/-/g, ' '), url: it.meta?.links?.radix?.docs ?? `https://ui.shadcn.com/docs/components/${it.name}`, install: `npx shadcn@latest add ${it.name}`, desc: '' });
  if (magic.status === 'fulfilled') for (const it of magic.value.items ?? []) if (it.type === 'registry:ui' && (it.name.includes(term) || (it.title ?? '').toLowerCase().includes(term))) out.push({ source: 'Magic UI', name: it.name, title: it.title ?? it.name, url: `https://magicui.design/docs/components/${it.name}`, install: `npx shadcn@latest add "https://magicui.design/r/${it.name}"`, desc: it.description ?? '' });
  if (!out.length && shadcn.status === 'rejected' && magic.status === 'rejected') throw shadcn.reason;
  return out.slice(0, 10);
}

function palette(q) {
  const hex = q.trim().startsWith('#') ? q.trim() : `#${q.trim()}`;
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
  return ['analogous', 'triadic', 'tints'].flatMap((kind) => scheme(hex, kind).map((c, i) => ({ kind, first: i === 0, hex: c, ...wcag(c, '#ffffff'), onBlack: wcag(c, '#000000').ratio })));
}

/* ---------------------------------------------------------------- rendering */

const loaded = new Set();
function loadFont(f, el) {
  const fam = `PG ${f.id}`;
  el.style.fontFamily = `"${fam}", var(--font-sans)`;
  if (loaded.has(fam)) return;
  loaded.add(fam);
  el.classList.add('loading');
  const face = new FontFace(fam, `url(https://cdn.jsdelivr.net/fontsource/fonts/${f.id}@latest/latin-${f.weight}-normal.woff2) format("woff2")`, { weight: String(f.weight), display: 'swap' });
  face.load().then((ff) => { document.fonts.add(ff); }).catch(() => {}).finally(() => {
    for (const s of document.querySelectorAll(`[data-font="${f.id}"]`)) s.classList.remove('loading');
  });
}

// Repeated searches come from the in-page cache and take no network time.
const took = (kind, ms) => (kind !== 'palette' && ms < 5 ? 'cached on this page' : `${Math.round(ms)} ms, live`);

function render(kind, items, list) {
  list.className = `pg-res pg-res-${kind}`;
  if (!items.length) {
    list.innerHTML = '<li class="pg-empty">No results for this search. Try a broader word.</li>';
    return;
  }
  const html = {
    icons: (r) => `<li class="pg-icon"><a href="${esc(r.url)}" rel="noopener">${cleanSvg(r.svg).replace('<svg', '<svg aria-hidden="true"')}<span class="pg-t">${esc(r.id)}</span><span class="pg-m">${esc(r.license)} · ${esc(r.set)}</span></a></li>`,
    fonts: (r) => `<li class="pg-font"><p class="pg-spec" data-font="${esc(r.id)}">${esc(r.family)}</p><p class="pg-fmeta">${esc(r.license)} · ${esc(r.category)} · <a href="${esc(r.url)}" rel="noopener">Fontsource</a></p><code>npm install @fontsource/${esc(r.id)}</code></li>`,
    photos: (r) => `<li class="pg-photo"><a href="${esc(r.url)}" rel="noopener"><img src="${esc(r.thumb)}" alt="${esc(r.title)}, by ${esc(r.creator)}" loading="lazy" decoding="async" width="400" height="267"></a><p><a href="${esc(r.licenseUrl)}" rel="noopener">${esc(r.license)}</a> · ${esc(r.creator)} · ${esc(r.provider)}</p></li>`,
    components: (r) => `<li class="pg-comp"><span class="src">${esc(r.source)}</span><a href="${esc(r.url)}" rel="noopener">${esc(r.title)}</a><span class="lic">MIT</span>${r.desc ? `<span class="desc">${esc(r.desc)}</span>` : ''}<code>${esc(r.install)}</code></li>`,
    palette: (r) => `<li class="pg-sw"><span style="background:${esc(r.hex)};color:${r.onBlack > r.ratio ? '#000' : '#fff'}">${esc(r.hex)}</span><span>${esc(r.kind)}${r.first ? ', base' : ''}</span><span>${r.ratio.toFixed(2)}:1 on white <b class="${r.aa_normal ? 'ok' : 'no'}">${r.aa_normal ? 'AA' : 'fails AA'}</b></span></li>`,
  }[kind];
  list.innerHTML = items.map(html).join('');
  [...list.children].forEach((li, i) => { li.classList.add('pg-in'); li.style.setProperty('--i', String(Math.min(i, 16))); });
  if (kind === 'fonts') items.forEach((f) => { const el = list.querySelector(`[data-font="${f.id}"]`); if (el) loadFont(f, el); });
}

export function initPlayground(root) {
  const form = root.querySelector('[data-pg-form]');
  const input = root.querySelector('[data-pg-q]');
  const list = root.querySelector('[data-pg-res]');
  const call = root.querySelector('[data-pg-call]');
  const src = root.querySelector('[data-pg-src]');
  let kind = 'icons';
  let ctrl = null;
  let timer = 0;
  let lastPhoto = 0;
  const color = document.createElement('input');
  color.type = 'color';
  color.setAttribute('aria-label', 'Pick a base color');
  color.hidden = true;
  input.after(color);
  color.addEventListener('input', () => { input.value = color.value; schedule(0); });

  const run = async () => {
    const q = input.value.trim() || KINDS[kind].def;
    const k = KINDS[kind];
    ctrl?.abort();
    ctrl = new AbortController();
    const t0 = performance.now();
    list.classList.add('is-busy');
    call.innerHTML = `<code>${k.tool}</code>(${kind === 'palette' ? 'color' : 'query'} “${esc(q)}”) · searching …`;
    src.textContent = k.source;
    try {
      let items;
      if (kind === 'palette') {
        items = palette(q);
        if (!items) { list.className = 'pg-res'; list.innerHTML = '<li class="pg-empty">Enter a hex color such as #3d5afe.</li>'; call.innerHTML = `<code>${k.tool}</code>`; return; }
        if (/^#?[0-9a-f]{6}$/i.test(q)) color.value = q.startsWith('#') ? q : `#${q}`;
      } else {
        items = await { icons, fonts, photos, components }[kind](q, ctrl.signal);
      }
      render(kind, items, list);
      call.innerHTML = `<code>${k.tool}</code>(${kind === 'palette' ? 'color' : 'query'} “${esc(q)}”) · ${items.length} results · ${took(kind, performance.now() - t0)}`;
    } catch (e) {
      if (e.name === 'AbortError') return;
      const busy = e.status === 429;
      list.className = 'pg-res';
      list.innerHTML = `<li class="pg-empty">${busy ? `${esc(k.source)} asks for a short break (too many requests). Try again in a minute.` : `${esc(k.source)} did not answer${e.status ? ` (HTTP ${e.status})` : ''}. Check your connection or try again.`}<br><button type="button" class="btn btn-line btn-sm" data-retry>Try again</button></li>`;
      list.querySelector('[data-retry]').addEventListener('click', run);
      call.innerHTML = `<code>${k.tool}</code>(query “${esc(q)}”) · no answer`;
    } finally {
      list.classList.remove('is-busy');
    }
  };
  const schedule = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // Openverse is a shared public API: at most one photo search every two seconds.
    if (kind === 'photos') {
      const wait = Math.max(0, 2000 - (Date.now() - lastPhoto));
      lastPhoto = Date.now() + wait;
      schedule(wait);
    } else schedule(0);
  });
  input.addEventListener('input', () => { if (KINDS[kind].live) schedule(kind === 'palette' ? 120 : 420); });
  for (const r of root.querySelectorAll('input[name="kind"]')) {
    r.addEventListener('change', () => {
      kind = r.value;
      input.value = KINDS[kind].def;
      input.placeholder = KINDS[kind].placeholder;
      color.hidden = kind !== 'palette';
      if (kind === 'photos') lastPhoto = Date.now();
      schedule(0);
    });
  }
  input.placeholder = KINDS.icons.placeholder;
}

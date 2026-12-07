// Live search in the browser against the same public, key-free APIs the MCP server uses. Only sources that allow
// cross-origin requests are queried; nothing goes through a proxy. Results are shown the way the server returns
// them: name, source, license and a link to the original. The palette is computed locally with the server's own
// color code (src/palette.ts). Everything that comes back is third-party data: SVG is rebuilt from an allowlist,
// links must be http(s) and ids plain (src/sanitize.js) before anything reaches the page.
import { scheme, wcag } from '../../src/palette.ts';
import { safeHex, safeId, safeUrl, sanitizeSvg } from './sanitize.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A link if the URL is http(s), otherwise the plain text. */
const link = (u, html, cls = '') => {
  const h = safeUrl(u);
  return h ? `<a href="${esc(h)}" rel="noopener"${cls ? ` class="${cls}"` : ''}>${html}</a>` : `<span${cls ? ` class="${cls}"` : ''}>${html}</span>`;
};

const KINDS = {
  icons: { name: 'Iconify', tool: 'search_icons', def: 'check', source: 'Iconify', placeholder: 'cart, arrow, calendar …', live: true, ideas: ['arrow', 'calendar', 'user', 'cart'] },
  fonts: { name: 'Fontsource', tool: 'search_fonts', def: 'grotesk', source: 'Fontsource', placeholder: 'grotesk, serif, mono …', live: true, ideas: ['serif', 'mono', 'display', 'inter'] },
  photos: { name: 'Openverse', tool: 'search_images', def: 'desk laptop', source: 'Openverse, commercial use', placeholder: 'office, coffee, mountains …', live: false, ideas: ['office', 'coffee', 'mountains', 'city'] },
  components: { name: 'The registry', tool: 'search_code_components', def: 'card', source: 'shadcn/ui, Magic UI', placeholder: 'button, dialog, marquee …', live: true, ideas: ['button', 'dialog', 'marquee', 'table'] },
  palette: { name: 'The palette', tool: 'generate_palette', def: '#3d5afe', source: 'computed in your browser', placeholder: '#3d5afe', live: true, ideas: ['#0f8a4c', '#e11d48', '#f59e0b', '#0e1116'] },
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
  const ids = (data.icons ?? []).filter((id) => typeof id === 'string' && /^[a-z0-9-]+:[a-z0-9-]+$/.test(id) && !/brand|logo/i.test(cols[id.split(':')[0]]?.category ?? '')).slice(0, 24);
  const byPrefix = new Map();
  for (const id of ids) {
    const [p, n] = id.split(':');
    byPrefix.set(p, [...(byPrefix.get(p) ?? []), n]);
  }
  const bodies = new Map();
  const num = (v) => (Number.isFinite(v) ? v : 16);
  await Promise.all([...byPrefix].map(async ([p, names]) => {
    const set = await getJson(`https://api.iconify.design/${p}.json?icons=${names.join(',')}`, signal);
    for (const n of names) {
      const ic = set.icons?.[n] ?? set.icons?.[set.aliases?.[n]?.parent];
      if (!ic || typeof ic.body !== 'string') continue;
      const svg = sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(ic.width ?? set.width)} ${num(ic.height ?? set.height)}">${ic.body}</svg>`, { 'aria-hidden': 'true', focusable: 'false' });
      if (svg) bodies.set(`${p}:${n}`, svg);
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
  const hits = list.filter((f) => safeId(f.id) && typeof f.family === 'string' && (cat ? f.category === cat : f.family.toLowerCase().includes(term)) && f.subsets?.includes('latin') && f.type !== 'other');
  hits.sort((a, b) => Number(b.family.toLowerCase().startsWith(term)) - Number(a.family.toLowerCase().startsWith(term)) || String(b.lastModified).localeCompare(String(a.lastModified)));
  return hits.slice(0, 8).map((f) => {
    const weights = (f.weights ?? []).filter(Number.isInteger);
    return { id: f.id, family: f.family, category: f.category, license: f.license, weight: weights.includes(500) ? 500 : weights.includes(400) ? 400 : (weights[0] ?? 400), url: `https://fontsource.org/fonts/${f.id}` };
  });
}

const licenseName = (l, v) => `${l === 'cc0' ? 'CC0' : l === 'pdm' ? 'Public domain' : `CC ${String(l).toUpperCase()}`} ${l === 'pdm' ? '' : (v ?? '')}`.trim();
async function photos(q, signal) {
  const data = await getJson(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license_type=commercial&page_size=12&mature=false`, signal);
  return (data.results ?? []).filter((r) => safeUrl(r.thumbnail)).map((r) => ({ title: r.title || 'Untitled', creator: r.creator || 'unknown creator', license: licenseName(r.license, r.license_version), licenseUrl: r.license_url, url: r.foreign_landing_url, thumb: safeUrl(r.thumbnail), provider: r.provider }));
}

async function components(q, signal) {
  const [shadcn, magic] = await Promise.allSettled([getJson('https://ui.shadcn.com/r/index.json', signal), getJson('https://magicui.design/r/registry.json', signal)]);
  const term = q.toLowerCase().trim();
  const ok = (n) => typeof n === 'string' && /^[a-z0-9-]+$/.test(n);
  const out = [];
  if (shadcn.status === 'fulfilled') for (const it of shadcn.value) if (it.type === 'registry:ui' && ok(it.name) && it.name.includes(term)) out.push({ source: 'shadcn/ui', name: it.name, title: it.name.replace(/-/g, ' '), url: safeUrl(it.meta?.links?.radix?.docs) ?? `https://ui.shadcn.com/docs/components/${it.name}`, install: `npx shadcn@latest add ${it.name}`, desc: '' });
  if (magic.status === 'fulfilled') for (const it of magic.value.items ?? []) if (it.type === 'registry:ui' && ok(it.name) && (it.name.includes(term) || String(it.title ?? '').toLowerCase().includes(term))) out.push({ source: 'Magic UI', name: it.name, title: it.title ?? it.name, url: `https://magicui.design/docs/components/${it.name}`, install: `npx shadcn@latest add "https://magicui.design/r/${it.name}"`, desc: it.description ?? '' });
  if (!out.length && shadcn.status === 'rejected' && magic.status === 'rejected') throw shadcn.reason;
  return out.slice(0, 10);
}

function palette(q) {
  const hex = safeHex(q.trim().startsWith('#') ? q.trim() : `#${q.trim()}`);
  if (!hex) return null;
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

const ROW = {
  icons: (r) => `<li class="pg-icon">${link(r.url, `${r.svg}<span class="pg-t">${esc(r.id)}</span><span class="pg-m">${esc(r.license)} · ${esc(r.set)}</span>`)}</li>`,
  fonts: (r) => `<li class="pg-font"><p class="pg-spec" data-font="${esc(r.id)}">${esc(r.family)}</p><p class="pg-fmeta">${esc(r.license)} · ${esc(r.category)} · ${link(r.url, 'Fontsource')}</p><code>npm install @fontsource/${esc(r.id)}</code></li>`,
  photos: (r) => `<li class="pg-photo">${link(r.url, `<img src="${esc(r.thumb)}" alt="${esc(r.title)}, by ${esc(r.creator)}" loading="lazy" decoding="async" width="400" height="267">`, 'pg-ph')}<p>${link(r.licenseUrl, esc(r.license))} · ${esc(r.creator)} · ${esc(r.provider)}</p></li>`,
  components: (r) => `<li class="pg-comp"><span class="src">${esc(r.source)}</span>${link(r.url, esc(r.title))}<span class="lic">MIT</span>${r.desc ? `<span class="desc">${esc(r.desc)}</span>` : ''}<code>${esc(r.install)}</code></li>`,
  palette: (r) => `<li class="pg-sw"><span style="background:${esc(r.hex)};color:${r.onBlack > r.ratio ? '#000' : '#fff'}">${esc(r.hex)}</span><span>${esc(r.kind)}${r.first ? ', base' : ''}</span><span>${r.ratio.toFixed(2)}:1 on white <b class="${r.aa_normal ? 'ok' : 'no'}">${r.aa_normal ? 'AA' : 'fails AA'}</b></span></li>`,
};

const SVG_EMPTY = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M15 15l5 5M8.5 10.5h4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
const SVG_ERR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l9 16H3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 10v4M12 17h.01" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

function animateIn(list) {
  [...list.children].forEach((li, i) => { li.classList.add('pg-in'); li.style.setProperty('--i', String(Math.min(i, 16))); });
}

function render(kind, items, list) {
  list.className = `pg-res pg-res-${kind}`;
  list.innerHTML = items.map(ROW[kind]).join('');
  animateIn(list);
  if (kind === 'fonts') items.forEach((f) => { const el = list.querySelector(`[data-font="${f.id}"]`); if (el) loadFont(f, el); });
}

/** Empty and error states: what happened, and what to do next. */
function message(list, { icon, title, text, ideas = [], retry = false }) {
  list.className = 'pg-res';
  list.innerHTML = `<li class="pg-msg">${icon}<p class="pg-msg-t">${title}</p><p class="pg-msg-d">${text}</p>${ideas.length ? `<p class="pg-ideas">${ideas.map((w) => `<button type="button" class="pg-idea" data-idea="${esc(w)}">${esc(w)}</button>`).join('')}</p>` : ''}${retry ? '<button type="button" class="btn btn-ink btn-sm" data-retry>Try again</button>' : ''}</li>`;
  animateIn(list);
}

export function initPlayground(root) {
  const form = root.querySelector('[data-pg-form]');
  const input = root.querySelector('[data-pg-q]');
  const list = root.querySelector('[data-pg-res]');
  const call = root.querySelector('[data-pg-call]');
  const src = root.querySelector('[data-pg-src]');
  const go = root.querySelector('.pg-go');
  const hint = root.querySelector('[data-pg-hint]');
  const recorded = { icons: list.innerHTML, photos: root.querySelector('[data-pg-photos]')?.innerHTML ?? '' };
  const recordedCall = { icons: call.innerHTML, photos: root.querySelector('[data-pg-photos]')?.dataset.call ?? '' };
  let kind = 'icons';
  let ctrl = null;
  let timer = 0;
  let lastPhoto = 0;
  let lastQuery = '';
  const color = document.createElement('input');
  color.type = 'color';
  color.className = 'pg-color';
  color.setAttribute('aria-label', 'Pick a base color');
  color.hidden = true;
  input.after(color);
  color.addEventListener('input', () => { input.value = color.value; schedule(0); });

  // Photos are searched on Enter only (Openverse is a shared public API); the form shows when a search is waiting.
  const syncPending = () => {
    const pending = kind === 'photos' && input.value.trim() !== lastQuery;
    root.classList.toggle('pg-pending', pending);
    hint.hidden = kind !== 'photos';
  };

  const run = async () => {
    const q = input.value.trim() || KINDS[kind].def;
    const k = KINDS[kind];
    const arg = kind === 'palette' ? 'color' : 'query';
    lastQuery = input.value.trim();
    syncPending();
    ctrl?.abort();
    ctrl = new AbortController();
    const t0 = performance.now();
    list.classList.add('is-busy');
    root.classList.add('pg-loading');
    call.innerHTML = `<code>${k.tool}</code>(${arg} “${esc(q)}”) · searching …`;
    src.textContent = k.source;
    try {
      let items;
      if (kind === 'palette') {
        items = palette(q);
        if (!items) {
          message(list, { icon: SVG_EMPTY, title: 'That is not a hex color', text: 'generate_palette takes a base color such as #3d5afe or 0f8a4c.', ideas: k.ideas });
          call.innerHTML = `<code>${k.tool}</code>(color “${esc(q)}”) · not a color`;
          return;
        }
        if (/^#?[0-9a-f]{6}$/i.test(q)) color.value = q.startsWith('#') ? q : `#${q}`;
      } else {
        items = await { icons, fonts, photos, components }[kind](q, ctrl.signal);
      }
      if (!items.length) {
        message(list, { icon: SVG_EMPTY, title: `Nothing for “${esc(q)}”`, text: `No match in ${esc(k.source)}. A broader or English word usually helps.`, ideas: k.ideas });
      } else render(kind, items, list);
      call.innerHTML = `<code>${k.tool}</code>(${arg} “${esc(q)}”) · ${items.length} results · ${took(kind, performance.now() - t0)}`;
    } catch (e) {
      if (e.name === 'AbortError') return;
      const busy = e.status === 429;
      message(list, busy
        ? { icon: SVG_ERR, title: `${esc(k.name)} asks for a short break`, text: 'Too many requests from this browser for now. Wait a minute, then try again.', retry: true }
        : { icon: SVG_ERR, title: `${esc(k.name)} did not answer`, text: `${e.status ? `The server replied with HTTP ${e.status}. ` : 'The request did not go through. '}Check your connection, or try again in a moment.`, retry: true });
      call.innerHTML = `<code>${k.tool}</code>(${arg} “${esc(q)}”) · no answer`;
    } finally {
      list.classList.remove('is-busy');
      root.classList.remove('pg-loading');
    }
  };
  const schedule = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  };
  const submitPhotos = () => {
    // At most one photo search every two seconds.
    const wait = Math.max(0, 2000 - (Date.now() - lastPhoto));
    lastPhoto = Date.now() + wait;
    schedule(wait);
  };

  list.addEventListener('click', (e) => {
    const idea = e.target.closest('[data-idea]');
    if (idea) {
      input.value = idea.dataset.idea;
      if (kind === 'photos') submitPhotos();
      else schedule(0);
      input.focus();
      return;
    }
    if (e.target.closest('[data-retry]')) {
      if (kind === 'photos') submitPhotos();
      else schedule(0);
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (kind === 'photos') submitPhotos();
    else schedule(0);
  });
  input.addEventListener('input', () => {
    if (KINDS[kind].live) schedule(kind === 'palette' ? 120 : 420);
    syncPending();
  });
  const select = (next) => {
    kind = next;
    const k = KINDS[kind];
    ctrl?.abort();
    clearTimeout(timer);
    input.value = k.def;
    input.placeholder = k.placeholder;
    color.hidden = kind !== 'palette';
    go.textContent = kind === 'photos' ? 'Search photos' : 'Search';
    src.textContent = k.source;
    lastQuery = k.def;
    // The first view of icons and photos is the recorded answer; switching tabs costs no request for those.
    if (recorded[kind]) {
      list.className = `pg-res pg-res-${kind}`;
      list.innerHTML = recorded[kind];
      animateIn(list);
      call.innerHTML = recordedCall[kind];
    } else schedule(200); // short delay, so arrowing through the tabs does not fire a request per tab
    syncPending();
  };
  for (const r of root.querySelectorAll('input[name="kind"]')) r.addEventListener('change', () => select(r.value));
  input.placeholder = KINDS.icons.placeholder;
  lastQuery = input.value.trim();
  syncPending();
}

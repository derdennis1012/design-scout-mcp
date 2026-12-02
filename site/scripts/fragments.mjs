// HTML fragments for index.html, generated from the adapter metadata, the tool definitions and the recorded agent
// session (scripts/screenshots/data/stage). Every icon, font, color, component and photo shown comes from there.
export const SITE = 'https://derdennis1012.github.io/design-scout-mcp/';
export const REPO = 'https://github.com/derdennis1012/design-scout-mcp';
const DOCS = `${REPO}/blob/main/docs/`;
const BASE = '/design-scout-mcp/';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Third-party SVG (Iconify, Simple Icons) is inlined only if it is plain vector markup. */
function svg(markup, cls = '') {
  const s = String(markup ?? '');
  if (!/^<svg[\s>][\s\S]*<\/svg>$/.test(s) || /<script|<foreignObject|\son\w+\s*=|href\s*=|url\(/i.test(s)) return '';
  return s.replace('<svg', `<svg aria-hidden="true" focusable="false"${cls ? ` class="${cls}"` : ''}`);
}

const secs = (ms) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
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

/* ------------------------------------------------------------------ hero stage */

function callRow(step, c, args, meta) {
  return `<li class="call" data-step="${step}">
    <span class="call-state" aria-hidden="true"><i class="spin"></i><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
    <span class="call-main"><code class="call-tool">${esc(c.tool)}</code><span class="call-args">${esc(args)}</span></span>
    <span class="call-meta">${esc(meta)}</span>
  </li>`;
}

const meta = (c, extra = '') => `${c.count} results · ${c.sources.length} ${c.sources.length === 1 ? 'source' : 'sources'} · ${secs(c.ms)}${extra}`;

function fontFaces(data) {
  return data.stage.fonts
    .flatMap((f) => [400, 600].map((w) => `@font-face{font-family:"S ${f.family}";font-weight:${w};font-display:swap;src:url(${BASE}stage/font-${f.id}-${w}.woff2) format("woff2")}`))
    .join('');
}

function boardFonts(data) {
  const SRC = { fontsource: 'Fontsource', googlefonts: 'Google Fonts', fontshare: 'Fontshare' };
  const rows = data.stage.fonts
    .map((f, i) => `<li class="spec${i === 1 ? ' pick' : ''}" style="--ff:'S ${esc(f.family)}'">
      <span class="spec-aa" aria-hidden="true">Aa</span>
      <span class="spec-name">${esc(f.family)}</span>
      <span class="spec-meta">${esc(f.license)} · ${f.sources.map((s) => SRC[s] ?? s).join(', ')}</span>
    </li>`)
    .join('');
  return `<article class="bcard b-fonts" data-step="1" aria-label="Typefaces from search_fonts"><h2 class="bcard-h">Typeface</h2><ul class="specs">${rows}</ul></article>`;
}

function boardPalette(data) {
  const p = data.stage.palette;
  const sw = p.colors
    .map((c) => `<li class="sw${c.hex === p.base ? ' pick' : ''}">
      <span class="sw-chip" style="background:${esc(c.hex)};color:${esc(c.text)}">Aa</span>
      <span class="sw-hex">${esc(c.hex)}</span>
      <span class="sw-ratio">${c.ratio.toFixed(2)}:1 <b class="${c.aa ? 'ok' : 'no'}">${c.aa ? 'AA' : 'fails AA'}</b></span>
    </li>`)
    .join('');
  return `<article class="bcard b-palette" data-step="2" aria-label="Palette from generate_palette"><h2 class="bcard-h">Palette <span>${esc(p.scheme)}, contrast on white</span></h2><ul class="sws">${sw}</ul></article>`;
}

function boardIcons(data) {
  const cells = data.stage.icons
    .map((ic) => `<li class="${ic.id === 'lucide:check' ? 'pick' : ''}" title="${esc(ic.id)} · ${esc(ic.license)}">${svg(ic.svg)}<span class="sr-only">${esc(ic.id)}</span></li>`)
    .join('');
  return `<article class="bcard b-icons" data-step="3" aria-label="Icons from search_icons"><h2 class="bcard-h">Icons <span>${esc(data.stage.iconSets.join(', '))}</span></h2><ul class="icons">${cells}</ul></article>`;
}

function highlight(code) {
  return esc(code)
    .replace(/(&quot;[^&]*?&quot;)/g, '<span class="t-s">$1</span>')
    .replace(/\b(import|from|function|return|const)\b/g, '<span class="t-k">$1</span>');
}

function boardCode(data) {
  const c = data.stage.card;
  const excerpt = c.excerpt.split('\n').slice(3, 13).join('\n');
  return `<article class="bcard b-code" data-step="4" aria-label="Component code from get_code_component">
    <h2 class="bcard-h">Component <span>shadcn/ui card · ${esc(c.license.split(' ')[0])}</span></h2>
    <pre class="snip"><code>${highlight(excerpt)}</code></pre>
    <p class="b-install"><code>${esc(data.stage.code[0].install)}</code></p>
  </article>`;
}

function boardPhotos(data) {
  const ph = data.stage.photos.slice(0, 3)
    .map((p, i) => `<li class="${i === 0 ? 'pick' : ''}"><img src="${BASE}stage/${esc(p.file)}" alt="${esc(p.title.replace(/-/g, ' '))}, photo by ${esc(p.creator)}" width="800" height="534" loading="eager" decoding="async"><span class="ph-lic">${esc(LICENSE_LABEL[p.license] ?? p.license)}</span></li>`)
    .join('');
  const p = data.stage.photos[0];
  return `<article class="bcard b-photos" data-step="5" aria-label="Photos from search_images"><h2 class="bcard-h">Photos <span>by ${esc(p.creator)} via Openverse</span></h2><ul class="phs">${ph}</ul></article>`;
}

function boardSystems(data) {
  const SYS = [['Carbon', 'ibm'], ['Ant Design', 'antdesign'], ['Base UI', 'baseui'], ['Mantine', 'mantine']];
  const rows = data.stage.systems
    .map((s) => ({ s, m: SYS.find(([n]) => s.title.startsWith(n)) }))
    .filter((x) => x.m)
    .map(({ s, m }) => `<li><span class="sys-logo">${logo(data, m[1])}</span><span class="sys-t">${esc(s.title.replace(/^[^:]+:\s*/, '').replace(/\s+—.*$/, ''))}</span><span class="sys-n">${esc(m[0])}</span></li>`)
    .join('');
  return `<article class="bcard b-systems" data-step="6" aria-label="Design system pages from search_design_systems"><h2 class="bcard-h">Billing toggle <span>design system docs</span></h2><ul class="sys">${rows}</ul></article>`;
}

function stage(data) {
  const s = data.stage;
  const c = s.calls;
  const font = s.fonts[1];
  const base = s.palette.colors.find((x) => x.hex === s.palette.base);
  const photo = s.photos[0];
  const lucide = s.icons.find((i) => i.id === 'lucide:check');
  const q = (v) => JSON.stringify(v);
  const log = [
    `<li class="msg msg-user" data-step="0"><span class="who">You</span><p>Build a pricing page for a note-taking app. Three plans and a monthly or yearly toggle. Use assets I may ship.</p></li>`,
    callRow(1, c.fonts, `${q(c.fonts.args.query)}, ${c.fonts.args.category}`, meta(c.fonts)),
    callRow(2, c.palette, `${c.palette.args.color}, ${c.palette.args.scheme}`, `3 colors · contrast checked · ${secs(c.palette.ms)}`),
    callRow(3, c.icons, `${q(c.icons.args.query)} in ${c.icons.args.prefixes.join(', ')}`, meta(c.icons, ` · ${c.iconSvg.n} SVGs`)),
    callRow(4, c.codeGet, `${c.codeGet.args.source}, ${q(c.codeGet.args.name)}`, `${s.card.lines} lines of TSX · ${secs(c.codeGet.ms)}`),
    callRow(5, c.images, `${q(c.images.args.query)}, commercial use`, meta(c.images)),
    callRow(6, c.systems, q(c.systems.args.query), meta(c.systems)),
    `<li class="msg msg-agent" data-step="7"><span class="who">Agent</span><p>Using ${esc(font.family)} (${esc(font.license)}), ${esc(base.hex)} at ${base.ratio}:1 on white, ${esc(lucide.id)} (${esc(lucide.license)}), the shadcn/ui card (MIT) and a CC0 photo by ${esc(photo.creator)}.</p></li>`,
  ].join('\n');
  return `<style>${fontFaces(data)}</style>
  <div class="win" data-stage>
    <div class="win-bar">
      <span class="win-title">pricing-page</span>
      <span class="win-conn"><i class="live" aria-hidden="true"></i>design-scout<span class="win-tools"> · ${data.counts.tools} tools</span></span>
      <button type="button" class="win-replay" data-replay hidden>Replay</button>
    </div>
    <div class="win-body">
      <ol class="log" aria-label="Agent session">${log}</ol>
      <div class="board" aria-label="Results">
        ${boardFonts(data)}${boardPalette(data)}${boardIcons(data)}${boardCode(data)}${boardPhotos(data)}${boardSystems(data)}
      </div>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ logo dock */

function dock(data) {
  const items = [
    ...data.sources.filter((s) => !DOCK_SKIP.has(s.id)).map((s) => ({ name: SHORT_NAME[s.name] ?? s.name, slug: LOGO_SLUG[s.id], href: s.docs })),
    ...data.designSystems.map((s) => ({ name: SHORT_NAME[s.name] ?? s.name, slug: LOGO_SLUG[s.id], href: s.site })),
  ];
  // Logos first, so the wordmark-only tiles sit together at the end.
  items.sort((a, b) => Number(!data.stage.logos[a.slug]) - Number(!data.stage.logos[b.slug]));
  return items
    .map((it) => {
      const l = logo(data, it.slug, 'dock-logo');
      return `<li><a href="${esc(it.href)}" rel="noopener"${l ? '' : ' class="dock-word"'}>${l}<span>${esc(it.name)}</span></a></li>`;
    })
    .join('');
}

/* ------------------------------------------------------------------ kind tabs */

const KIND_TABS = ['icons', 'fonts', 'palettes', 'components', 'systems', 'photos', 'screens'];
const KIND_LABEL = { icons: 'Icons', fonts: 'Fonts', palettes: 'Palettes', components: 'Components', systems: 'Design systems', photos: 'Photos', screens: 'Screens' };

function callLine(c, args) {
  const a = Object.entries(args).map(([k, v]) => `<span class="k">${esc(k)}</span> ${esc(JSON.stringify(v))}`).join(', ');
  return `<p class="kp-call"><code><b>${esc(c.tool)}</b>(${a})</code><span>${c.count !== undefined ? `${c.count} results · ` : ''}${secs(c.ms)}</span></p>`;
}

function kindPanel(data, kind) {
  const s = data.stage;
  const c = s.calls;
  switch (kind) {
    case 'icons':
      return {
        note: `Open icon sets through Iconify, with the license of each set. <code>get_icon_svg</code> returns the SVG.`,
        call: callLine(c.icons, c.icons.args),
        body: `<ul class="k-icons">${s.icons.map((ic) => `<li>${svg(ic.svg)}<span class="k-id">${esc(ic.id)}</span><span class="k-lic">${esc(ic.license)}</span></li>`).join('')}</ul>`,
      };
    case 'fonts':
      return {
        note: 'Fontsource, Google Fonts and Fontshare, merged by family, with license and install command.',
        call: callLine(c.fonts, c.fonts.args),
        body: `<ul class="k-fonts">${s.fonts.map((f) => `<li style="--ff:'S ${esc(f.family)}'"><span class="k-spec">${esc(f.family)}</span><span class="k-glyphs" aria-hidden="true">Aa Bb Gg 0123 &amp;?</span><span class="k-fmeta">${esc(f.license)} · ${f.weights.length} weights</span><code class="k-cmd">${esc(f.install)}</code></li>`).join('')}</ul>`,
      };
    case 'palettes': {
      const lp = s.lospec[0];
      return {
        note: 'Generated schemes with WCAG contrast, and curated palettes from Lospec.',
        call: callLine(c.palettes, c.palettes.args),
        body: `<div class="k-pal">
          <ul class="k-gen">${s.palette.colors.map((x) => `<li><span class="k-chip" style="background:${esc(x.hex)};color:${esc(x.text)}">${esc(x.hex)}</span><span>${x.ratio.toFixed(2)}:1 on white</span><b class="${x.aa ? 'ok' : 'no'}">${x.aa ? 'AA' : 'fails AA'}</b></li>`).join('')}</ul>
          <figure class="k-lospec"><ul aria-hidden="true">${lp.colors.map((h) => `<li style="background:${esc(h)}"></li>`).join('')}</ul><figcaption><a href="${esc(lp.url)}" rel="noopener">${esc(lp.title)}</a> · ${lp.colors.length} colors · Lospec</figcaption></figure>
        </div>`,
      };
    }
    case 'components': {
      const SRC = { shadcn: 'shadcn/ui', magicui: 'Magic UI', aceternity: 'Aceternity UI' };
      return {
        note: 'Installable code from shadcn/ui and other registries. Where a license is missing, the result says so.',
        call: callLine(c.code, c.code.args),
        body: `<div class="k-code">
          <ul class="k-list">${s.code.map((r) => `<li><span class="k-src">${r.source === 'shadcn' ? logo(data, 'shadcnui') : ''}${esc(SRC[r.source] ?? r.source)}</span><a href="${esc(r.url)}" rel="noopener">${esc(r.title)}</a><span class="k-lic${r.license === 'MIT' ? '' : ' warn'}">${esc(r.license === 'MIT' ? 'MIT' : 'license not stated')}</span></li>`).join('')}</ul>
          <pre class="snip snip-lg"><code>${highlight(s.card.excerpt)}</code></pre>
        </div>`,
      };
    }
    case 'systems':
      return {
        note: 'Documentation pages of design systems through their llms.txt, plus The Component Gallery.',
        call: callLine(c.systems, c.systems.args),
        body: `<ul class="k-sys">${s.systems.map((x) => {
          const sys = data.designSystems.find((d) => x.title.startsWith(d.name) || x.title.startsWith(d.name.split(' ')[0]));
          return `<li><span class="sys-logo">${sys ? logo(data, LOGO_SLUG[sys.id]) : ''}</span><a href="${esc(x.url)}" rel="noopener">${esc(x.title)}</a><span>${esc(x.description)}</span></li>`;
        }).join('')}</ul>`,
      };
    case 'photos':
      return {
        note: 'Openverse and Wikimedia Commons without a key; Unsplash, Pexels and Pixabay with yours. Creator and license on each.',
        call: callLine(c.images, c.images.args),
        body: `<ul class="k-photos">${s.photos.slice(0, 5).map((p) => `<li><img src="${BASE}stage/${esc(p.file)}" alt="${esc(p.title.replace(/-/g, ' '))}, photo by ${esc(p.creator)}" width="800" height="534" decoding="async"><span class="k-credit"><a href="${esc(p.url)}" rel="noopener">${esc(p.creator)}</a> · ${esc(LICENSE_LABEL[p.license] ?? p.license)}</span></li>`).join('')}</ul>`,
      };
    case 'screens': {
      const src = (id) => data.sources.find((x) => x.id === id);
      const lb = s.screens.sources.landbook;
      const rows = [
        ...s.screens.skipped.map((k) => ({ name: src(k.id)?.name ?? k.id, state: k.state, text: k.reason, href: src(k.id)?.docs })),
        { name: 'Land-book', state: 'blocked', text: lb.error, href: src('landbook')?.docs },
      ];
      return {
        note: 'App and web screens come from services that need your own access. This is the recorded answer without any key.',
        call: callLine(c.screens, c.screens.args),
        body: `<ul class="k-screens">${rows.map((r) => `<li><span class="k-sname">${esc(r.name)}</span><span class="k-state k-${esc(r.state)}">${esc(r.state)}</span><p>${esc(r.text)}</p>${r.href ? `<a href="${esc(r.href)}" rel="noopener">Docs</a>` : ''}</li>`).join('')}</ul>`,
      };
    }
  }
  return { note: '', call: '', body: '' };
}

function kindTabs(data) {
  const tabs = KIND_TABS.map((k, i) => `<button type="button" role="tab" id="kt-${k}" aria-controls="kp-${k}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}"><span>${KIND_LABEL[k]}</span><i class="tab-progress" aria-hidden="true"></i></button>`).join('');
  const panels = KIND_TABS.map((k, i) => {
    const p = kindPanel(data, k);
    return `<div role="tabpanel" id="kp-${k}" aria-labelledby="kt-${k}" class="kpanel">
      <h3 class="kpanel-h">${KIND_LABEL[k]}</h3>
      <div class="kpanel-top">${p.call}<p class="kpanel-note">${p.note}</p></div>
      <div class="kpanel-body">${p.body}</div>
    </div>`;
  }).join('\n');
  return `<div class="ktabs-bar"><div class="ktabs" role="tablist" aria-label="Kinds of reference" data-autoplay>${tabs}</div><button type="button" class="ktabs-pause" data-pause aria-pressed="false" hidden><span class="sr-only">Pause automatic tab change</span><svg viewBox="0 0 16 16" aria-hidden="true"><path class="i-pause" d="M5 3.5v9M11 3.5v9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path class="i-play" d="M5 3.5l7 4.5-7 4.5z" fill="currentColor"/></svg></button></div><div class="kpanels">${panels}</div>`;
}

/* ------------------------------------------------------------------ result anatomy */

function anatomy(data) {
  const s = data.stage;
  const p = s.photos[0];
  const ic = s.icons.find((i) => i.id === 'lucide:check');
  const f = s.fonts[1];
  const ace = s.code.find((r) => r.source === 'aceternity');
  const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const a = (href, text) => `<a href="${esc(href)}" rel="noopener">${esc(text)}</a>`;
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
    <div class="res-visual res-font" style="--ff:'S ${esc(f.family)}'"><span aria-hidden="true">Aa</span></div>
    <div class="res-text"><p class="res-kind">Font · Fontsource, Google Fonts</p><h3>${esc(f.family)}</h3>
    <dl>${row('License', 'OFL-1.1')}${row('Weights', `${f.weights[0]} to ${f.weights.at(-1)}`)}${row('Install', `<code>${esc(f.install.replace('npm install ', ''))}</code>`)}</dl></div>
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

const copyBtn = (label) => `<button type="button" class="copy" data-copy aria-label="Copy ${esc(label)}"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg><span class="copy-idle">Copy</span><span class="copy-done" aria-hidden="true">Copied</span></button>`;

function configTabs(data) {
  const tabs = CONFIGS.map((c, i) => `<button type="button" role="tab" id="tab-${c.id}" aria-controls="panel-${c.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${logo(data, c.logo, 'ct-logo')}<span>${esc(c.label)}</span></button>`).join('');
  const panels = CONFIGS.map(
    (c, i) => `<div role="tabpanel" id="panel-${c.id}" aria-labelledby="tab-${c.id}" class="cfg-panel"${i === 0 ? '' : ' data-js-hidden'}>
      <h4 class="cfg-h">${esc(c.label)}</h4>
      <div class="code"><pre><code>${esc(c.code)}</code></pre>${copyBtn(c.label + ' configuration')}</div>
      <p class="cfg-where">${c.where}</p></div>`,
  ).join('\n');
  return `<div class="cfg-tabs" role="tablist" aria-label="MCP client">${tabs}</div><div class="cfg-panels">${panels}</div>`;
}

export function fragments(data) {
  const c = data.counts;
  return {
    SITE_URL: SITE,
    REPO_URL: REPO,
    DOCS_URL: DOCS,
    VERSION: esc(data.version),
    N_SOURCES: String(c.sources),
    N_TOOLS: String(c.tools),
    N_KEYFREE: String(c.keyFree),
    N_EXCLUDED: String(c.excluded),
    STAGE: stage(data),
    DOCK: dock(data),
    KINDS: kindTabs(data),
    ANATOMY: anatomy(data),
    CONFIGS: configTabs(data),
    COPY_PROMPT: copyBtn('example prompt'),
    LOGO_GITHUB: logo(data, 'github', 'i-gh'),
    LOGO_COFFEE: logo(data, 'buymeacoffee', 'i-coffee'),
    LOGO_NPM: logo(data, 'npm', 'i-npm'),
  };
}

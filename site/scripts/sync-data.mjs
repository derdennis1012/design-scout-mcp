// Writes site/src/data/generated.json from the adapter metadata and the real tool definitions of the built server,
// plus the recorded agent session in scripts/screenshots/data/stage (see capture-stage.mjs), and copies brand assets
// and the recorded media into public/. Nothing here is maintained by hand.
// Needs `npm ci && npm run build` in the repository root first.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ACCESS_LABEL, KIND_ORDER, loadMetadata, root } from '../../scripts/lib/metadata.mjs';
import { safeFamily, safeHex, safeId, safeUrl, sanitizeSvg } from '../src/sanitize.js';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const { adapters, tools, version, keyFree, excluded } = await loadMetadata();
const { DESIGN_SYSTEM_DOCS } = await import(pathToFileURL(join(root, 'dist', 'src', 'adapters', 'designsystems.js')).href);

const stageDir = join(root, 'scripts', 'screenshots', 'data', 'stage');
const rec = (name) => JSON.parse(readFileSync(join(stageDir, `${name}.json`), 'utf8'));
const call = (d) => {
  const s = d.result?.sources ?? {};
  return {
    tool: d.tool,
    args: d.arguments,
    ms: d.ms,
    count: Array.isArray(d.result?.results) ? d.result.results.length : undefined,
    sources: Object.entries(s).filter(([, v]) => v.count > 0).map(([k]) => k),
  };
};
// Recorded answers come from third parties: SVG is rebuilt from an allowlist, links must be http(s), font names and
// ids must be plain (see src/sanitize.js). Icon SVGs from Iconify use width/height="1em"; the page sizes them with CSS.
const bareSvg = (svg) => sanitizeSvg(svg).replace(/\s(width|height)="[^"]*"/g, '');
const url = safeUrl;
const okFont = (f) => safeFamily(f.family) && safeId(f.id);

function stage() {
  const icons = rec('icons');
  const iconSvgs = readdirSync(stageDir)
    .filter((f) => /^icon-\d+\.json$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
    .map((f) => rec(f.replace('.json', '')));
  const fonts = rec('fonts');
  const byFamily = new Map();
  for (const f of fonts.result.results) {
    const e = byFamily.get(f.title) ?? { family: f.title, sources: [], license: null, id: null, install: null, weights: [] };
    e.sources.push(f.source);
    if (f.source === 'fontsource') Object.assign(e, { id: f.id, license: f.extra.license, install: f.extra.install, weights: f.extra.weights.filter(Number.isInteger), url: url(f.url) });
    byFamily.set(f.title, e);
  }
  const media = join(stageDir, 'media');
  const fontList = [...byFamily.values()].filter((f) => okFont(f) && existsSync(join(media, `font-${f.id}-400.woff2`)));
  const pal = rec('palette');
  const [scheme, colors] = Object.entries(pal.result.schemes)[0];
  const palettes = rec('palettes');
  const code = rec('code');
  const card = rec('code-get').result.component;
  const cardSrc = card.files[0].content.split('\n');
  const images = rec('images');
  const norm = (t) => t.toLowerCase().replace(/^file:/, '').replace(/\(.*?\)/g, '').replace(/\.\w+$/, '').replace(/[^a-z]+/g, ' ').trim();
  const seen = new Set();
  const photos = [];
  for (const it of images.result.results) {
    const file = `photo-${it.id}.webp`;
    if (!safeId(file) || !existsSync(join(media, file)) || seen.has(norm(it.title))) continue;
    seen.add(norm(it.title));
    photos.push({ id: it.id, title: it.title, url: url(it.url), creator: it.extra.creator, creatorUrl: url(it.extra.creator_url), provider: it.extra.provider, license: it.extra.license, licenseUrl: url(it.extra.license_url), attribution: it.attribution, file });
  }
  const systems = rec('systems');
  const components = rec('components');
  const screens = rec('screens');
  const logos = Object.fromEntries(Object.entries(rec('logos')).map(([k, v]) => [k, bareSvg(v.svg)]).filter(([, v]) => v));
  const wallFonts = rec('wall-fonts').fonts.filter((f) => okFont(f) && existsSync(join(media, `font-${f.id}-600.woff2`)));
  const wallIcons = rec('wall-icons');
  return {
    calls: {
      fonts: { ...call(fonts), top: [...new Map(fonts.result.results.map((r) => [r.title, r.source])).keys()].filter((t) => safeFamily(t)) },
      palette: { tool: pal.tool, args: pal.arguments, ms: pal.ms },
      icons: { ...call(icons), top: icons.result.results.map((r) => ({ id: r.id, license: r.extra?.license?.spdx ?? r.extra?.license?.title ?? null })) },
      iconSvg: { tool: 'get_icon_svg', n: iconSvgs.length, ms: iconSvgs.reduce((a, d) => a + d.ms, 0) },
      code: call(code),
      codeGet: { tool: 'get_code_component', args: rec('code-get').arguments, ms: rec('code-get').ms },
      images: call(images),
      systems: call(systems),
      components: call(components),
      screens: call(screens),
      palettes: call(palettes),
    },
    fonts: fontList,
    palette: { base: safeHex(pal.result.base), scheme, colors: colors.filter((c) => safeHex(c.hex)).map((c) => ({ hex: c.hex, ratio: c.contrast_on_white.ratio, aa: c.contrast_on_white.aa_normal, aaLarge: c.contrast_on_white.aa_large, onBlack: c.contrast_on_black.ratio, text: c.best_text_color })) },
    lospec: palettes.result.results.map((p) => ({ title: p.title, url: url(p.url), colors: (p.extra.colors ?? []).filter(safeHex), attribution: p.attribution })),
    icons: iconSvgs.map((d) => ({ id: d.result.icon.id, svg: bareSvg(d.result.icon.svg), license: d.result.icon.license?.spdx ?? d.result.icon.license?.title, author: d.result.icon.author })),
    iconSets: [...new Set(icons.result.results.map((r) => r.title.match(/\((.+)\)$/)?.[1]).filter(Boolean))],
    code: code.result.results.map((r) => ({ source: r.source, id: r.id, title: r.title, url: url(r.url), license: r.extra?.license, install: r.extra?.install })),
    card: { source: card.source, name: card.name, license: card.license, path: card.files[0].path, lines: cardSrc.length, excerpt: cardSrc.slice(0, 16).join('\n') },
    photos,
    systems: systems.result.results.map((r) => ({ title: r.title, url: url(r.url), description: r.description ?? '' })),
    components: components.result.results.map((r) => ({ title: r.title, url: url(r.url), system: r.extra?.design_system })),
    screens: { sources: screens.result.sources, skipped: screens.result.skipped },
    logos,
    logoColors: Object.fromEntries(Object.entries(rec('logo-colors')).filter(([, v]) => safeHex(v))),
    marks: Object.fromEntries(Object.entries(rec('marks')).filter(([, v]) => safeId(v?.file) && safeHex(v?.color)).map(([k, v]) => [k, { file: v.file, color: v.color }])),
    wallFonts,
    wallIcons: { queries: wallIcons.queries, icons: wallIcons.icons.map((i) => ({ id: i.id, q: i.query, set: i.set, license: i.license, svg: bareSvg(i.svg) })).filter((i) => i.svg) },
  };
}

const data = {
  version,
  counts: { sources: adapters.length, tools: tools.length, keyFree, excluded: excluded.length },
  kindOrder: KIND_ORDER,
  sources: adapters.map((a) => ({
    id: a.id,
    name: a.name,
    kinds: a.kinds,
    access: a.access,
    accessLabel: ACCESS_LABEL[a.access],
    optIn: a.access === 'keyless' && a.envVars.length > 0,
    experimental: Boolean(a.experimental),
    env: a.envVars.map((v) => v.name),
    docs: url(a.docs),
  })),
  designSystems: DESIGN_SYSTEM_DOCS.map((s) => ({ id: s.id, name: s.name, site: url(s.site) })),
  tools: tools.map((t) => ({
    name: t.name,
    readOnly: t.readOnly,
    summary: (t.description.match(/^(.+?[.!?])(\s|$)/)?.[1] ?? t.description).replace(/\s+/g, ' ').trim(),
    params: t.params.map((p) => p.name),
  })),
  env: [...new Map(adapters.flatMap((a) => a.envVars.map((v) => [v.name, { name: v.name, secret: v.secret }]))).values()],
  stage: stage(),
};
mkdirSync(join(site, 'src', 'data'), { recursive: true });
writeFileSync(join(site, 'src', 'data', 'generated.json'), JSON.stringify(data, null, 2) + '\n');

const img = join(site, 'public', 'img');
mkdirSync(img, { recursive: true });
for (const f of ['logo.svg', 'logo-dark.svg', 'mark.svg', 'mark-mono-black.svg', 'social-preview.png', 'icon-512.png']) copyFileSync(join(root, 'assets', 'brand', f), join(img, f));
copyFileSync(join(root, 'assets', 'brand', 'mark.svg'), join(site, 'public', 'favicon.svg'));
const pubStage = join(site, 'public', 'stage');
rmSync(pubStage, { recursive: true, force: true });
mkdirSync(pubStage, { recursive: true });
// The favicons themselves are not shown; the dock uses the marks cut out of them.
for (const f of readdirSync(join(stageDir, 'media')).filter((x) => !x.startsWith('favicon-'))) copyFileSync(join(stageDir, 'media', f), join(pubStage, f));
console.log(`site data: ${data.counts.sources} sources, ${data.counts.tools} tools, v${version}, ${data.stage.photos.length} photos, ${data.stage.fonts.length} fonts`);

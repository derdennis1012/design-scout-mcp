#!/usr/bin/env node
/**
 * End-to-end test: starts the built server over stdio and drives it with the MCP SDK client like
 * an AI agent would. Run with `npm run test:e2e`.
 *
 * Without DESIGN_SCOUT_LIVE=1 only the parts that need no network run (tool list, input validation,
 * missing keys, local tools, injection strings) and the run asserts that the server made no request.
 * With DESIGN_SCOUT_LIVE=1 every tool is also called against the real sources (about 100 requests),
 * throttle gaps are measured and a sample of result URLs is checked with HEAD.
 */
import { LIVE, OUTPUT_WARN_CHARS, allUrls, connect, createReport, tokens } from './lib.mjs';

const R = createReport();
const sizes = [];
const times = [];

function record(res) {
  sizes.push({ tool: res.name, args: JSON.stringify(res.args).slice(0, 60), chars: res.chars });
  times.push({ tool: res.name, ms: res.ms });
  if (res.chars > OUTPUT_WARN_CHARS) R.note(`WARN output ${res.chars} chars (~${tokens(res.chars)} tokens): ${res.name} ${JSON.stringify(res.args).slice(0, 80)}`);
  return res;
}

const KEY_ENV = ['UNSPLASH_ACCESS_KEY', 'PEXELS_API_KEY', 'PIXABAY_API_KEY', 'ARENA_TOKEN', 'REFERO_TOKEN', 'SITEINSPIRE_TOKEN', 'ONEPAGELOVE_API_KEY', 'LAZYWEB_TOKEN', 'TWENTYFIRST_API_KEY', 'FIGMA_TOKEN', 'FIGMA_TEAM_ID', 'DRIBBBLE_ACCESS_TOKEN'];
const noKeys = Object.fromEntries(KEY_ENV.map((k) => [k, '']));

// ---------------------------------------------------------------- offline
async function offline() {
  console.log('\n== offline: no keys, no network');
  const s = await connect(noKeys);
  const call = async (n, a) => record(await s.call(n, a));
  const { client } = s;

  const { tools } = await client.listTools();
  R.check('tools/list returns 21 tools', tools.length === 21, `got ${tools.length}`);
  R.check('tool names are unique', new Set(tools.map((t) => t.name)).size === tools.length);
  for (const t of tools) {
    R.check(`tool ${t.name} has a description of useful length`, (t.description ?? '').length > 40);
    R.check(`tool ${t.name} has an object input schema`, t.inputSchema?.type === 'object');
    R.check(`tool ${t.name} declares readOnlyHint`, typeof t.annotations?.readOnlyHint === 'boolean');
  }

  const ls = await call('list_sources', {});
  const sources = ls.data?.sources ?? [];
  R.check('list_sources lists at least 29 sources', sources.length >= 29, `got ${sources.length}`);
  R.check('list_sources default stays far below the warning size', ls.chars < OUTPUT_WARN_CHARS / 2, `${ls.chars} chars`);
  R.check('list_sources has no pretty-print whitespace', !ls.text.includes('\n'));
  const lsFull = await call('list_sources', { detailed: true });
  R.note(`list_sources detailed: ${lsFull.chars} chars (~${tokens(lsFull.chars)} tokens)`);
  const lsOne = await call('list_sources', { source: 'iconify' });
  R.check('list_sources source=iconify returns one detailed entry', lsOne.data?.sources?.length === 1 && lsOne.data.sources[0].license, lsOne.text.slice(0, 120));
  for (const src of sources.filter((x) => x.state === 'disabled')) {
    R.check(`disabled source ${src.id} explains how to enable it`, Boolean(src.reason && (src.setup || src.env?.length)), JSON.stringify(src.reason));
  }

  // every key-gated source reports "not configured" instead of failing
  for (const src of sources.filter((x) => x.state === 'disabled')) {
    const kind = src.kinds.includes('screens') ? 'screens' : src.kinds[0];
    const res = await call('search_inspiration', { query: 'dashboard', kind, sources: [src.id], limit: 3 });
    const skipped = res.data?.skipped?.find((k) => k.id === src.id);
    R.check(`no key: search_inspiration skips ${src.id} cleanly`, !res.isError && skipped?.state === 'disabled' && skipped.reason, res.text.slice(0, 160));
  }
  for (const [tool, args, label] of [
    ['track_image_use', { photo_id: 'abc' }, 'UNSPLASH'],
    ['get_item', { source: 'unsplash', id: 'abc' }, 'not active'],
    ['get_item', { source: 'refero', id: 'abc', type: 'flow' }, 'not active'],
    ['dribbble_my_shots', { limit: 3 }, 'DRIBBBLE'],
    ['figma_file_components', { file_key: 'abcDEF1234567', limit: 3 }, 'FIGMA|token'],
    ['get_code_component', { source: '21st', name: 'button' }, 'TWENTYFIRST|key'],
  ]) {
    const res = await call(tool, args);
    R.check(`no key: ${tool} ${JSON.stringify(args).slice(0, 40)} gives a clear error`, res.isError && new RegExp(label, 'i').test(res.text) && !res.thrown, res.text.slice(0, 160));
  }
  const arena = await call('search_images', { query: 'office', sources: ['unsplash', 'pexels', 'pixabay', 'arena'] });
  R.check('no key: search_images with only key sources returns empty, not an error', !arena.isError && arena.data?.results?.length === 0 && arena.data?.skipped?.length === 4, arena.text.slice(0, 200));

  // input validation: what a confused agent might send
  const bad = [
    ['search_icons', { query: '' }, 'empty query'],
    ['search_icons', { query: 'a' }, '1-char query'],
    ['search_images', { query: 'a'.repeat(5000) }, '5000-char query'],
    ['search_inspiration', { query: 'arrow '.repeat(830), kind: 'icons' }, '5000-char query with kind icons'],
    ['search_icons', { query: 'arrow', sources: Array(41).fill('iconify') }, 'too many sources'],
    ['search_icons', { query: 'arrow', limit: 0 }, 'limit 0'],
    ['search_icons', { query: 'arrow', limit: -3 }, 'limit negative'],
    ['search_icons', { query: 'arrow', limit: 100000 }, 'limit huge'],
    ['search_icons', { query: 'arrow', limit: 2.5 }, 'limit fractional'],
    ['search_icons', { query: 'arrow', limit: '5' }, 'limit string'],
    ['search_icons', { query: 'arrow', prefixes: ['../x'] }, 'prefix traversal'],
    ['search_icons', { query: 'arrow', prefixes: ['lucide?x=1'] }, 'prefix query injection'],
    ['search_icons', { query: 'arrow', prefixes: Array(21).fill('a') }, 'too many prefixes'],
    ['search_icons', {}, 'missing query'],
    ['search_inspiration', { query: 'x y', kind: 'bogus' }, 'bad kind'],
    ['search_inspiration', { query: 'x y', platform: 'android' }, 'bad platform'],
    ['search_images', { query: 'cat', orientation: 'diagonal' }, 'bad orientation'],
    ['search_images', { query: 'cat', color: 'pink' }, 'bad color'],
    ['search_images', { query: 'cat', commercial: 'yes' }, 'commercial as string'],
    ['search_fonts', { query: 'inter', category: 'comic' }, 'bad category'],
    ['search_code_components', { query: 'button', registry: '../etc' }, 'registry traversal'],
    ['search_code_components', { query: 'button', registry: 'a b' }, 'registry with space'],
    ['get_code_component', { source: 'npm', name: 'x' }, 'bad component source'],
    ['get_item', { source: 'siteinspire', id: '1' }, 'get_item unsupported source'],
    ['get_icon_svg', { icon: 'a:' }, 'icon too short/invalid'],
    ['figma_file_components', { file_key: 'short' }, 'file_key too short'],
    ['arena_channel_contents', { channel: '' }, 'empty channel'],
    ['generate_palette', { color: '#3366ff', scheme: 'rainbow' }, 'bad scheme'],
    ['search_inspiration', 'not-an-object', 'arguments not an object'],
  ];
  for (const [tool, args, label] of bad) {
    const res = await call(tool, args);
    R.check(`validation: ${tool} rejects ${label} as a tool error`, res.isError, res.text.slice(0, 120));
    R.check(`validation: ${tool} ${label} does not leak a stack trace`, !/\n\s+at \w+.*\(.*:\d+:\d+\)/.test(res.text), res.text.slice(0, 160));
  }

  // local tools
  const pal = await call('generate_palette', { color: '#3366ff', contrast_with: '#ffffff' });
  R.check('generate_palette returns all schemes', pal.data && Object.keys(pal.data.schemes).length >= 8, pal.text.slice(0, 120));
  const bw = await call('generate_palette', { color: '#000', contrast_with: '#fff', scheme: 'tints' });
  R.check('generate_palette: black on white has contrast 21', Math.abs(Number(bw.data?.contrast?.ratio) - 21) < 0.01, JSON.stringify(bw.data?.contrast));
  const short = await call('generate_palette', { color: '36f', scheme: 'triadic' });
  R.check('generate_palette accepts 3-digit hex without #', !short.isError && short.data?.base === '#3366ff', short.text.slice(0, 120));
  for (const color of ['', '#12', '#ggg', 'rgb(1,2,3)', 'red', '#3366ff00', 'x'.repeat(5000), '#3366ff\n#000']) {
    const res = await call('generate_palette', { color });
    R.check(`generate_palette rejects ${JSON.stringify(color.slice(0, 12))} with a clear error`, res.isError && /hex|<=40 characters/i.test(res.text) && res.text.length < 400, res.text.slice(0, 160));
  }
  const badc = await call('generate_palette', { color: '#3366ff', contrast_with: 'blue' });
  R.check('generate_palette rejects a bad contrast_with', badc.isError && /contrast_with/.test(badc.text));
  const hexq = await call('search_palettes', { query: '#3366ff', sources: ['local-palettes'], limit: 5 });
  R.check('search_palettes computes schemes locally from a hex seed', !hexq.isError && hexq.data?.results?.length > 0, hexq.text.slice(0, 160));
  R.check('search_palettes results carry attribution and tags', hexq.data?.results?.every((r) => r.attribution && Array.isArray(r.tags)));

  // dribbble link: nothing may break out of the path segment
  for (const q of ['../admin', '?x=1&y=2', '%2F..%2F', 'javascript:alert(1)', 'a/b#frag', '😀 Café', 'x'.repeat(200)]) {
    const res = await call('dribbble_search_link', { query: q });
    const url = res.data?.url ?? '';
    const parsed = (() => { try { return new URL(url); } catch { return undefined; } })();
    R.check(`dribbble_search_link stays inside /search/ for ${JSON.stringify(q.slice(0, 16))}`, parsed && parsed.protocol === 'https:' && parsed.host === 'dribbble.com' && parsed.search === '' && parsed.hash === '' && /^\/search\/[^/]+$/.test(parsed.pathname), url.slice(0, 120));
  }
  const empty = await call('dribbble_search_link', { query: '   ' });
  R.check('dribbble_search_link rejects a blank query', empty.isError);

  // identifiers that never reach the network
  for (const icon of ['../../etc:passwd', 'lucide:../x', 'javascript:alert(1)', 'lucide:arrow right', 'lucide:a?x=1', 'lucide:a%2Fb', 'LUCIDE:', ':x:y']) {
    const res = await call('get_icon_svg', { icon });
    R.check(`get_icon_svg refuses ${JSON.stringify(icon)} before any request`, res.isError && /icon id|does not exist/i.test(res.text), res.text.slice(0, 160));
  }
  for (const name of ['../../etc/passwd', 'a/b', 'a?x=1', 'a%2Fb', 'https://evil.example/x', '.hidden', 'x'.repeat(101)]) {
    const res = await call('get_code_component', { source: 'shadcn', name });
    R.check(`get_code_component refuses name ${JSON.stringify(name.slice(0, 24))}`, res.isError, res.text.slice(0, 160));
  }
  const reg = await call('get_code_component', { source: 'shadcn', name: 'button', registry: '@a/b' });
  R.check('get_code_component refuses a malformed registry name', res_isError(reg));

  const reqs = s.requests();
  R.check('offline phase made no network request', reqs.length === 0, reqs.map((r) => r.host + r.path).join(', '));
  R.check('server wrote nothing to stderr', s.stderr().trim() === '', s.stderr().slice(0, 200));
  await s.close();
}
const res_isError = (r) => r.isError;

// ---------------------------------------------------------------- live
const JUNK = /undefined|\[object|NaN|null/;

function inspectResults(label, res, { needAttribution = true, relevance } = {}) {
  const data = res.data;
  R.check(`${label}: call succeeded`, !res.isError && data, res.text.slice(0, 200));
  if (!data) return [];
  const items = data.results ?? [];
  const urls = allUrls(items.map((i) => ({ url: i.url, image_url: i.image_url, thumbnail_url: i.thumbnail_url })));
  R.check(`${label}: only http(s) URLs in url fields`, urls.every((u) => /^https?:\/\//i.test(u)), urls.filter((u) => !/^https?:\/\//i.test(u)).join(' '));
  if (needAttribution) R.check(`${label}: every result has attribution`, items.every((i) => i.attribution && i.attribution.length > 10), `${items.filter((i) => !i.attribution).length} without`);
  R.check(`${label}: no undefined/null text in titles or attribution`, items.every((i) => !JUNK.test(i.title) && !JUNK.test(i.attribution ?? '')), items.filter((i) => JUNK.test(i.title) || JUNK.test(i.attribution ?? '')).map((i) => i.title).join(' | ').slice(0, 200));
  R.check(`${label}: not more results than the limit`, items.length <= (res.args.limit ?? 10), `${items.length} > ${res.args.limit}`);
  R.check(`${label}: no duplicate urls`, new Set(items.map((i) => i.url + (i.id ?? ''))).size === items.length);
  R.check(`${label}: output within ${OUTPUT_WARN_CHARS} chars`, res.chars <= OUTPUT_WARN_CHARS, `${res.chars} chars`);
  if (relevance) {
    const hits = items.filter((i) => relevance.test(`${i.title} ${(i.tags ?? []).join(' ')} ${i.description ?? ''} ${i.id ?? ''} ${i.url}`));
    R.note(`relevance ${label}: ${hits.length}/${items.length} match ${relevance}`);
    R.check(`${label}: at least half of the results are relevant`, items.length === 0 || hits.length / items.length >= 0.5, `${hits.length}/${items.length}`);
  }
  return items;
}

async function live() {
  console.log('\n== live: real sources, keyless');
  const s = await connect({ ...noKeys });
  const call = async (n, a) => record(await s.call(n, a));
  const collected = [];
  const keep = (items) => collected.push(...items);

  keep(inspectResults('icons "shopping cart"', await call('search_icons', { query: 'shopping cart', limit: 8 }), { relevance: /cart|shopping|basket|bag|trolley|buy|store/i }));
  const svg = await call('get_icon_svg', { icon: 'lucide:shopping-cart' });
  R.check('get_icon_svg returns svg with license and attribution', svg.data?.icon?.svg?.startsWith('<svg') && svg.data.icon.attribution && svg.data.icon.license?.spdx, svg.text.slice(0, 200));
  const brand = await call('get_icon_svg', { icon: 'simple-icons:github' });
  R.check('get_icon_svg flags brand logos with a trademark notice', Boolean(brand.data?.icon?.brand_notice), brand.text.slice(0, 160));
  const none = await call('get_icon_svg', { icon: 'lucide:no-such-icon-xyz' });
  R.check('get_icon_svg reports a missing icon clearly', none.isError && /does not exist/.test(none.text), none.text.slice(0, 160));
  const noset = await call('get_icon_svg', { icon: 'nosuchset:thing' });
  R.check('get_icon_svg reports a missing icon set clearly', noset.isError && !noset.thrown, noset.text.slice(0, 160));

  const geo = await call('search_fonts', { query: 'geometric sans', limit: 10 });
  keep(inspectResults('fonts "geometric sans"', geo));
  R.check('fonts "geometric sans": no results come with a hint that explains why', geo.data?.results?.length > 0 || /family name/.test(geo.data?.hint ?? ''), geo.text.slice(0, 200));
  keep(inspectResults('fonts "inter" sans-serif', await call('search_fonts', { query: 'inter', category: 'sans-serif', limit: 6 }), { relevance: /inter/i }));
  const mono = await call('search_fonts', { query: 'mono', category: 'monospace', limit: 6 });
  keep(inspectResults('fonts "mono" monospace', mono, { relevance: /mono/i }));
  R.check('fonts carry license information', mono.data?.results?.every((f) => /licen|ofl|apache|mit/i.test(f.attribution + JSON.stringify(f.extra ?? {}))), mono.data?.results?.filter((f) => !/licen|ofl|apache|mit/i.test(f.attribution + JSON.stringify(f.extra ?? {}))).map((f) => f.source).join(','));

  keep(inspectResults('code "pricing table"', await call('search_code_components', { query: 'pricing table', limit: 8 }), { relevance: /pric|table|plan/i }));
  keep(inspectResults('code "marquee"', await call('search_code_components', { query: 'marquee', limit: 5 }), { relevance: /marquee/i }));
  const btn = await call('get_code_component', { source: 'shadcn', name: 'button' });
  R.check('get_code_component shadcn button has files, license and install', btn.data?.component?.files?.length > 0 && btn.data.component.license && /shadcn/.test(btn.data.component.install), btn.text.slice(0, 160));
  R.check('get_code_component output stays small enough', btn.chars < OUTPUT_WARN_CHARS, `${btn.chars} chars`);
  const mq = await call('get_code_component', { source: 'magicui', name: 'marquee' });
  R.check('get_code_component magicui marquee has files', mq.data?.component?.files?.length > 0, mq.text.slice(0, 160));
  const nocomp = await call('get_code_component', { source: 'shadcn', name: 'no-such-component-xyz' });
  R.check('get_code_component reports a missing component clearly', nocomp.isError && /404|not found|does not exist/i.test(nocomp.text), nocomp.text.slice(0, 160));
  const noreg = await call('search_code_components', { query: 'button', registry: '@no-such-registry-xyz' });
  R.check('search_code_components reports an unknown registry', !noreg.thrown && /not in the shadcn registry directory|unknown|error/i.test(noreg.text), noreg.text.slice(0, 200));

  keep(inspectResults('design systems "date picker"', await call('search_design_systems', { query: 'date picker', limit: 8 }), { relevance: /date|picker|calendar/i }));
  keep(inspectResults('components "date picker"', await call('search_components', { query: 'date picker', limit: 8 }), { relevance: /date|picker|calendar/i }));
  keep(inspectResults('images "coworking office" commercial', await call('search_images', { query: 'coworking office', limit: 8, commercial: true }), { relevance: /cowork|office|desk|workspace|work/i }));
  const lic = (await call('search_images', { query: 'coworking office', limit: 8, commercial: true })).data?.results ?? [];
  R.check('commercial=true: no NC or ND license in image results', lic.every((i) => !/\bnc\b|-nc|\bnd\b|-nd|non-?commercial|no-?deriv/i.test(`${i.attribution} ${JSON.stringify(i.extra ?? {})}`)), lic.filter((i) => /-nc|-nd|non-?commercial/i.test(`${i.attribution} ${JSON.stringify(i.extra ?? {})}`)).map((i) => `${i.source}:${i.title}`).join(' | '));
  R.check('images always state a license', lic.every((i) => /licen|cc0|cc by|public domain|pd/i.test(`${i.attribution} ${JSON.stringify(i.extra ?? {})}`)), lic.filter((i) => !/licen|cc0|cc by|public domain|pd/i.test(`${i.attribution} ${JSON.stringify(i.extra ?? {})}`)).map((i) => i.source).join(','));

  const pico = await call('search_palettes', { query: 'pico-8', limit: 4 });
  keep(inspectResults('palettes "pico-8"', pico, { relevance: /pico/i }));
  const lospec = await call('search_palettes', { query: 'no-such-palette-xyz-123', sources: ['lospec'] });
  R.check('lospec: unknown slug gives an empty result, not an error', !lospec.isError && lospec.data?.results?.length === 0, lospec.text.slice(0, 200));

  // search_inspiration with every kind
  const kinds = ['screens', 'flows', 'websites', 'components', 'images', 'styles', 'icons', 'fonts', 'palettes', 'code-components', 'design-systems', '3d-assets', 'emoji', 'any'];
  for (const kind of kinds) {
    const res = await call('search_inspiration', { query: kind === 'palettes' ? 'pico-8' : kind === 'icons' ? 'shopping cart' : kind === 'images' ? 'coworking office' : kind === '3d-assets' ? 'wood' : kind === 'emoji' ? 'heart' : 'date picker', kind, limit: kind === 'icons' ? 8 : 5 });
    keep(inspectResults(`search_inspiration kind=${kind}`, res));
    const wrongKind = (res.data?.results ?? []).filter((i) => kind !== 'any' && i.kind !== kind);
    R.check(`search_inspiration kind=${kind}: results have the requested kind`, wrongKind.length === 0, wrongKind.map((i) => i.kind).join(','));
    const failedSources = Object.entries(res.data?.sources ?? {}).filter(([, v]) => !v.ok);
    R.check(`search_inspiration kind=${kind}: no source failed`, failedSources.length === 0, failedSources.map(([k, v]) => `${k}: ${v.error}`).join(' | '));
  }

  // hostile and odd queries against the live fan-out
  console.log('\n== live: edge-case queries');
  const edge = [
    ['200 chars', 'a'.repeat(200), 'images'],
    ['unicode', 'Büro Café 東京', 'images'],
    ['emoji', '🛒 cart', 'icons'],
    ['dotdot', '../../etc/passwd', 'icons'],
    ['query inject', 'cat&x=1?y=2#z', 'images'],
    ['percent', '%2F%2e%2e%2F', 'design-systems'],
    ['javascript', 'javascript:alert(1)', 'code-components'],
    ['newline', 'cat\r\nX-Evil: 1', 'fonts'],
  ];
  for (const [label, query, kind] of edge) {
    const res = await call('search_inspiration', { query, kind, limit: 3 });
    R.check(`edge "${label}" kind=${kind}: answers without a protocol error`, !res.thrown, res.text.slice(0, 200));
    if (res.data) {
      const urls = allUrls((res.data.results ?? []).map((i) => ({ u: i.url, i: i.image_url })));
      R.check(`edge "${label}": only http(s) URLs`, urls.every((u) => /^https?:\/\//i.test(u)));
      R.check(`edge "${label}": output within ${OUTPUT_WARN_CHARS} chars`, res.chars <= OUTPUT_WARN_CHARS, `${res.chars}`);
      const errs = Object.entries(res.data.sources ?? {}).filter(([, v]) => !v.ok).map(([k, v]) => `${k}: ${v.error}`);
      R.note(`edge "${label}" kind=${kind}: ${res.data.results.length} results, ${res.ms} ms${errs.length ? `, source errors: ${errs.join(' | ').slice(0, 300)}` : ''}`);
    }
  }
  const nores = await call('search_inspiration', { query: 'zzqqxxvv', kind: 'any', limit: 5 });
  R.check('no-hit query returns an empty list with source report', !nores.isError && nores.data?.results?.length === 0, nores.text.slice(0, 160));
  const unknownSrc = await call('search_icons', { query: 'arrow', sources: ['nope'] });
  R.check('unknown source id is reported', unknownSrc.data?.sources?.nope?.ok === false, unknownSrc.text.slice(0, 200));
  const arena = await call('arena_channel_contents', { channel: 'arena-influences', limit: 3 });
  keep(inspectResults('arena channel arena-influences', arena));
  for (const channel of ['no-such-channel-xyz-123', '../users/me', 'a?x=1', 'a%2Fb', 'https://www.are.na/x/y']) {
    const res = await call('arena_channel_contents', { channel, limit: 3 });
    R.check(`arena_channel_contents ${JSON.stringify(channel)}: clear error, no crash`, !res.thrown && (res.isError || res.data?.results?.length === 0), res.text.slice(0, 200));
    if (res.isError) R.note(`arena ${JSON.stringify(channel)} -> ${res.text.slice(0, 140)}`);
  }

  // parallel calls and throttle
  console.log('\n== live: 20 parallel calls');
  const before = s.requests().length;
  const t0 = Date.now();
  const batch = [
    ...['arrow', 'user', 'home', 'search', 'bell', 'mail'].map((q) => ['search_icons', { query: q, limit: 3 }]),
    ...['sunset', 'laptop', 'forest', 'bicycle', 'market', 'bridge'].map((q) => ['search_images', { query: q, limit: 3, sources: ['wikimedia', 'openverse'] }]),
    ...['button', 'tabs', 'modal', 'tooltip'].map((q) => ['search_components', { query: q, limit: 3 }]),
    ['generate_palette', { color: '#ff8800' }],
    ['dribbble_search_link', { query: 'fintech' }],
  ];
  const results = await Promise.all(batch.map(([n, a]) => call(n, a)));
  R.note(`20 parallel calls finished in ${Date.now() - t0} ms, ${s.requests().length - before} requests`);
  R.check('parallel: all 20 calls answered', results.every((r) => !r.thrown && r.data), results.filter((r) => !r.data).map((r) => r.text.slice(0, 80)).join(' | '));
  const failing = results.flatMap((r) => Object.entries(r.data?.sources ?? {}).filter(([, v]) => !v.ok).map(([k, v]) => `${k}: ${v.error}`));
  R.check('parallel: no source failed (429, timeout)', failing.length === 0, failing.join(' | ').slice(0, 400));
  await checkThrottle(s.requests(), R);
  const dupRobots = countRobots(s.requests());
  R.note(`robots.txt requests per host: ${JSON.stringify(dupRobots)}`);
  R.check('robots.txt is fetched at most once per host and 9 minutes', Object.values(dupRobots).every((n) => n <= 1), JSON.stringify(dupRobots));
  R.note(`total requests this server process: ${s.requests().length}`);
  const allReqs = s.requests();
  const bad = allReqs.filter((r) => r.status >= 400 && !/robots\.txt$/.test(r.path));
  R.note(`requests with HTTP >= 400: ${bad.map((r) => `${r.status} ${r.host}${r.path}`).join(', ') || 'none'}`);
  await s.close();
  return { collected, requests: allReqs.length };
}

/** Minimum gap between request starts per host, against the interval the adapter documents. */
const EXPECTED_GAP_MS = { 'commons.wikimedia.org': 1000, 'component.gallery': 1500, 'api.openverse.org': 700, 'api.iconify.design': 300 };
async function checkThrottle(requests, R) {
  const byHost = new Map();
  for (const r of requests) (byHost.get(r.host) ?? byHost.set(r.host, []).get(r.host)).push(r);
  for (const [host, list] of byHost) {
    list.sort((a, b) => a.start - b.start);
    const gaps = list.slice(1).map((r, i) => r.start - list[i].start);
    if (!gaps.length) continue;
    const min = Math.round(Math.min(...gaps));
    const expected = EXPECTED_GAP_MS[host];
    R.note(`throttle ${host}: ${list.length} requests, min gap ${min} ms, median ${Math.round([...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)])} ms${expected ? `, documented ${expected} ms` : ''}`);
    if (expected) R.check(`throttle: ${host} keeps at least ${expected} ms between requests`, min >= expected - 30, `min gap ${min} ms`);
  }
  const wiki = (byHost.get('commons.wikimedia.org') ?? []).filter((r) => r.end);
  const overlap = wiki.filter((r, i) => i > 0 && r.start < wiki[i - 1].end);
  R.check('Wikimedia: never more than one request at a time', overlap.length === 0, `${overlap.length} overlapping`);
}

function countRobots(requests) {
  const counts = {};
  for (const r of requests) if (r.path === '/robots.txt') counts[r.host] = (counts[r.host] ?? 0) + 1;
  return counts;
}

// Fake keys: clear error, key never in the output, no crash.
async function fakeKeys() {
  console.log('\n== live: fake keys');
  const secrets = { UNSPLASH_ACCESS_KEY: 'invalid', PEXELS_API_KEY: 'sk-test-PEXELS-0123456789', PIXABAY_API_KEY: '0123456-fakepixabaykey', ARENA_TOKEN: 'arena-fake-token-abcdef', FIGMA_TOKEN: 'figd_fake_token_0123456789', FIGMA_TEAM_ID: '1234567890', DRIBBBLE_ACCESS_TOKEN: 'dribbble-fake-abcdef', TWENTYFIRST_API_KEY: 'fake-21st-key-abcdef' };
  const s = await connect({ ...noKeys, ...secrets });
  const call = async (n, a) => record(await s.call(n, a));
  const outputs = [];
  const run = async (n, a) => {
    const r = await call(n, a);
    outputs.push(r.text);
    return r;
  };
  const img = await run('search_images', { query: 'office', sources: ['unsplash', 'pexels', 'pixabay'], limit: 3 });
  R.check('fake keys: search_images reports per-source errors without failing', !img.isError && Object.values(img.data?.sources ?? {}).every((v) => v.ok === false && v.error), img.text.slice(0, 400));
  for (const [id, v] of Object.entries(img.data?.sources ?? {})) R.note(`fake key ${id}: ${v.error}`);
  const inspiration = await run('search_inspiration', { query: 'office', kind: 'images', limit: 3, sources: ['unsplash', 'pexels', 'pixabay', 'arena'] });
  R.check('fake keys: search_inspiration images does not crash', !inspiration.isError, inspiration.text.slice(0, 200));
  const gi = await run('get_item', { source: 'unsplash', id: 'abc' });
  R.check('fake keys: get_item unsplash gives a clear error', gi.isError && /unsplash|401|403|HTTP/i.test(gi.text), gi.text.slice(0, 200));
  const tr = await run('track_image_use', { photo_id: 'abc' });
  R.check('fake keys: track_image_use gives a clear error', tr.isError, tr.text.slice(0, 200));
  for (const location of ['https://evil.example/x', 'http://api.unsplash.com/photos/x/download', 'https://api.unsplash.com.evil.example/x', 'https://user@evil.example/', 'javascript:alert(1)', 'not a url']) {
    const res = await run('track_image_use', { photo_id: 'abc', download_location: location });
    R.check(`fake keys: track_image_use refuses download_location ${JSON.stringify(location)}`, res.isError && /api\.unsplash\.com|valid URL/.test(res.text), res.text.slice(0, 200));
  }
  const arena = await run('arena_channel_contents', { channel: 'arena-influences', limit: 2 });
  R.note(`fake arena token on public channel: isError=${arena.isError} ${arena.text.slice(0, 120).replace(/\s+/g, ' ')}`);
  const fg = await run('figma_file_components', { file_key: 'abcDEF1234567', limit: 3 });
  R.check('fake keys: figma_file_components gives a clear error', fg.isError, fg.text.slice(0, 200));
  const ds = await run('dribbble_my_shots', { limit: 2 });
  R.check('fake keys: dribbble_my_shots gives a clear error', ds.isError, ds.text.slice(0, 200));
  const tf = await run('get_code_component', { source: '21st', name: 'button' });
  R.check('fake keys: get_code_component 21st gives a clear error', tf.isError, tf.text.slice(0, 200));
  const all = outputs.join('\n');
  for (const [name, value] of Object.entries(secrets)) {
    if (value === 'invalid') continue;
    R.check(`fake keys: ${name} value never appears in any output`, !all.includes(value));
  }
  R.check('fake keys: the key "invalid" is not echoed as a credential', !/Client-ID invalid/.test(all));
  const garbled = all.match(/.{40}\[redacted\].{20}/)?.[0];
  if (garbled) R.note(`redaction of the short fake key also hits ordinary words: ${garbled}`);
  const reqs = s.requests();
  R.note(`fake-key phase requests: ${reqs.length}`);
  await s.close();
  return reqs.length;
}

// Land-book is opt-in; measure its throttle.
async function landbook() {
  console.log('\n== live: Land-book (opt-in)');
  const s = await connect({ ...noKeys, DESIGN_SCOUT_ENABLE_LANDBOOK: '1' });
  const call = async (n, a) => record(await s.call(n, a));
  const results = await Promise.all(['saas landing page', 'portfolio', 'ecommerce', 'agency'].map((q) => call('search_inspiration', { query: q, kind: 'websites', limit: 4, sources: ['landbook'] })));
  for (const res of results) inspectResults(`landbook ${res.args.query}`, res, { relevance: undefined });
  for (const res of results) {
    const rep = res.data?.sources?.landbook;
    R.note(`landbook "${res.args.query}": ${rep?.ok ? `${rep.count} results` : rep?.error ?? JSON.stringify(res.data?.skipped)}`);
  }
  await checkThrottle(s.requests(), R);
  const landReqs = s.requests().filter((r) => /land-book/.test(r.host));
  const gaps = landReqs.sort((a, b) => a.start - b.start).slice(1).map((r, i) => r.start - landReqs[i].start);
  R.note(`land-book: ${landReqs.length} requests, min gap ${gaps.length ? Math.round(Math.min(...gaps)) : 'n/a'} ms`);
  if (gaps.length) R.check('throttle: land-book keeps at least 1000 ms between requests', Math.min(...gaps) >= 970, `${Math.round(Math.min(...gaps))} ms`);
  await s.close();
  return s.requests().length;
}

// HEAD a small sample of result URLs, at most one request per host per second.
async function headSample(items, n = 15) {
  console.log('\n== live: HEAD sample of result URLs');
  const seen = new Set();
  const picks = [];
  const sorted = [...items].sort((a, b) => a.source.localeCompare(b.source));
  for (const it of sorted) {
    const key = `${it.source}|${it.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    picks.push(it);
  }
  for (const it of sorted) {
    if (picks.length >= n) break;
    if (!picks.includes(it)) picks.push(it);
  }
  const lastByHost = new Map();
  let ok = 0;
  for (const it of picks.slice(0, n)) {
    const url = it.url;
    const host = new URL(url).host;
    const wait = (lastByHost.get(host) ?? 0) + 1200 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastByHost.set(host, Date.now());
    let status;
    try {
      let res = await fetch(url, { method: 'HEAD', redirect: 'manual', headers: { 'user-agent': 'design-scout-mcp-e2e (+https://github.com/derdennis1012/design-scout-mcp)' }, signal: AbortSignal.timeout(15000) });
      if (res.status === 405 || res.status === 403) res = await fetch(url, { method: 'GET', redirect: 'manual', headers: { 'user-agent': 'design-scout-mcp-e2e (+https://github.com/derdennis1012/design-scout-mcp)', range: 'bytes=0-0' }, signal: AbortSignal.timeout(15000) });
      status = res.status;
    } catch (err) {
      status = `error ${err.message}`;
    }
    const good = typeof status === 'number' && status >= 200 && status < 400;
    if (good) ok++;
    R.note(`HEAD ${status} ${it.source}/${it.kind} ${url.slice(0, 100)}`);
    R.check(`HEAD ${it.source}/${it.kind} ${url.slice(0, 70)} answers 2xx/3xx`, good, String(status));
  }
  R.note(`HEAD sample: ${ok}/${Math.min(n, picks.length)} ok`);
}

await offline();
if (LIVE) {
  const l = await live();
  const f = await fakeKeys();
  const lb = await landbook();
  await headSample(l.collected);
  console.log(`\nlive requests by the server: keyless ${l.requests}, fake keys ${f}, landbook ${lb}, total ${l.requests + f + lb} (+15 HEAD)`);
} else {
  console.log('\n(live part skipped: set DESIGN_SCOUT_LIVE=1)');
}

const tool = new Map();
for (const t of times) (tool.get(t.tool) ?? tool.set(t.tool, []).get(t.tool)).push(t.ms);
console.log('\nresponse times (ms) per tool: n / median / max');
for (const [name, list] of [...tool].sort()) {
  const sorted = [...list].sort((a, b) => a - b);
  console.log(`  ${name.padEnd(26)} ${String(list.length).padStart(3)}  ${String(sorted[Math.floor(sorted.length / 2)]).padStart(6)}  ${String(sorted.at(-1)).padStart(6)}`);
}
const big = [...sizes].sort((a, b) => b.chars - a.chars).slice(0, 5);
console.log('largest outputs (chars / ~tokens):');
for (const b of big) console.log(`  ${String(b.chars).padStart(7)} / ${String(tokens(b.chars)).padStart(6)}  ${b.tool} ${b.args}`);

process.exit(R.summary() ? 1 : 0);

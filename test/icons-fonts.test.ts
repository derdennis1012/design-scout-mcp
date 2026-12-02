import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fontshare } from '../src/adapters/fontshare.js';
import { fontsource } from '../src/adapters/fontsource.js';
import { googlefonts } from '../src/adapters/googlefonts.js';
import { checkSvg, getIconSvg, iconify, isBrandSet } from '../src/adapters/iconify.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

const p = (query: string, kind: SearchParams['kind'], limit = 10, extra: Partial<SearchParams> = {}): SearchParams => ({ query, kind, limit, ...extra });
const ROBOTS = { 'https://api.iconify.design/robots.txt': { body: 'User-agent: *\nContent-Signal: search=yes,ai-train=no,use=reference\nAllow: /\n' } };

test('iconify: maps icon ids, license, author and links, and cuts to the limit', async () => {
  const net = fakeNet({ ...ROBOTS, 'https://api.iconify.design/search': { body: fixture('iconify-search.json') } });
  const items = await iconify.search!(p('arrow', 'icons', 3, { prefixes: ['lucide', 'tabler', 'bad prefix!'] }), makeCtx({}, net));
  assert.equal(items.length, 3);
  const first = items[0]!;
  assert.equal(first.kind, 'icons');
  assert.equal(first.id, 'tabler:arrow-up');
  assert.equal(first.url, 'https://icon-sets.iconify.design/tabler/arrow-up/');
  assert.equal(first.image_url, 'https://api.iconify.design/tabler/arrow-up.svg');
  assert.match(first.attribution, /Tabler Icons by Paweł Kuna \(https:\/\/github.com\/tabler\/tabler-icons\), license MIT \(https:\/\/github.com\/tabler\/tabler-icons\/blob\/master\/LICENSE\)/);
  assert.match(first.attribution, /Content-Signal: search=yes/);
  assert.deepEqual((first.extra?.license as Record<string, string>).spdx, 'MIT');
  const call = net.calls.find((c) => c.url.includes('/search'))!;
  assert.match(call.url, /prefixes=lucide%2Ctabler/);
  assert.doesNotMatch(call.url, /bad/);
  assert.match(call.url, /limit=32/);
});

test('iconify: logo sets carry a trademark notice', async () => {
  const net = fakeNet({ ...ROBOTS, 'https://api.iconify.design/search': { body: fixture('iconify-search-brand.json') } });
  const items = await iconify.search!(p('github', 'icons'), makeCtx({}, net));
  assert.ok(items.length > 0);
  for (const i of items) {
    assert.equal(i.extra?.brand_logo, true);
    assert.match(i.attribution, /trademark/);
    assert.match(i.attribution, /CC0-1\.0/);
    assert.ok(i.tags.includes('brand-logo'));
  }
});

test('iconify: get_icon_svg returns SVG with license, refuses bad ids and active content', async () => {
  const net = fakeNet({
    ...ROBOTS,
    'https://api.iconify.design/lucide/arrow-right.svg': { body: fixture('iconify-icon.svg') },
    'https://api.iconify.design/lucide/evil.svg': { body: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' },
    'https://api.iconify.design/lucide/missing.svg': { status: 404, body: '404' },
    'https://api.iconify.design/collection': { body: fixture('iconify-collection.json') },
  });
  const ctx = makeCtx({}, net);
  const icon = await getIconSvg('lucide:arrow-right', ctx);
  assert.match(icon.svg, /^<svg /);
  assert.equal(icon.license.spdx, 'ISC');
  assert.match(icon.attribution, /Lucide Contributors/);
  assert.equal(icon.brand_notice, undefined);
  await assert.rejects(getIconSvg('lucide:evil', ctx), /active or external content/);
  await assert.rejects(getIconSvg('lucide:missing', ctx), /does not exist/);
  await assert.rejects(getIconSvg('../etc/passwd', ctx), /must look like/);
  await assert.rejects(getIconSvg('lucide:a/../b', ctx), /must look like/);
  assert.throws(() => checkSvg('<html></html>'), /not an SVG/);
  assert.throws(() => checkSvg('<svg onload="x()"></svg>'), /active or external content/);
});

test('iconify: honors Content-Signal search=no and reports Retry-After on 429', async () => {
  const no = fakeNet({ 'https://api.iconify.design/robots.txt': { body: 'User-agent: *\nContent-Signal: search=no\n' } });
  await assert.rejects(iconify.search!(p('x', 'icons'), makeCtx({}, no)), /search=no/);
  const limited = fakeNet({ ...ROBOTS, 'https://api.iconify.design/search': { status: 429, body: 'slow down', headers: { 'retry-after': '17' } } });
  await assert.rejects(iconify.search!(p('x', 'icons'), makeCtx({}, limited)), /HTTP 429.*Retry-After: 17/);
});

test('fontsource: matches family, id and category, builds npm package and keeps the license', async () => {
  const net = fakeNet({ 'https://api.fontsource.org/v1/fonts': { body: fixture('fontsource-fonts.json') } });
  const ctx = makeCtx({}, net);
  const inter = await fontsource.search!(p('inter', 'fonts'), ctx);
  assert.deepEqual(inter.map((i) => i.id), ['inter']);
  assert.equal(inter[0]!.extra?.npm, '@fontsource/inter');
  assert.equal(inter[0]!.extra?.license, 'OFL-1.1');
  assert.match(inter[0]!.attribution, /OFL-1\.1/);
  assert.equal(inter[0]!.url, 'https://fontsource.org/fonts/inter');
  const serif = await fontsource.search!(p('playfair', 'fonts', 10, { category: 'serif' }), ctx);
  assert.equal(serif.length, 1);
  assert.deepEqual(await fontsource.search!(p('playfair', 'fonts', 10, { category: 'sans-serif' }), ctx), []);
  const mono = await fontsource.search!(p('mono', 'fonts', 10, { category: 'monospace' }), ctx);
  assert.deepEqual(mono.map((i) => i.id), ['roboto-mono']);
  assert.deepEqual(await fontsource.search!(p('does not exist', 'fonts'), ctx), []);
});

test('google fonts: maps the metadata file, strips the XSSI prefix and links the specimen', async () => {
  const net = fakeNet({
    'https://fonts.google.com/robots.txt': { body: 'User-agent: *\nDisallow: /license/\n' },
    'https://fonts.google.com/metadata/fonts': { body: `)]}'\n${fixture('googlefonts-metadata.json')}` },
  });
  const items = await googlefonts.search!(p('playfair', 'fonts'), makeCtx({}, net));
  assert.equal(items.length, 1);
  assert.equal(items[0]!.url, 'https://fonts.google.com/specimen/Playfair+Display');
  assert.deepEqual((items[0]!.extra?.weights as number[]).slice(0, 2), [400, 500]);
  assert.match(items[0]!.attribution, /OFL-1\.1/);
  assert.equal(items[0]!.extra?.category, 'Serif');
});

test('google fonts: the 2.7 MB metadata passes only because of the endpoint-specific size limit', async () => {
  const big = JSON.stringify({ familyMetadataList: [{ family: 'Inter', category: 'Sans Serif' }], pad: 'x'.repeat(2_800_000) });
  const net = fakeNet({
    'https://fonts.google.com/robots.txt': { body: '' },
    'https://fonts.google.com/metadata/fonts': { body: big },
  });
  const items = await googlefonts.search!(p('inter', 'fonts'), makeCtx({}, net));
  assert.equal(items.length, 1);
  // The same file through the default limit is refused.
  const ctx = makeCtx({}, net);
  await assert.rejects(ctx.http.getText('https://fonts.google.com/metadata/fonts', { respectRobots: true }), /larger than/);
});

test('google fonts: a changed or broken undocumented file gives a clear error', async () => {
  const robots = { 'https://fonts.google.com/robots.txt': { body: '' } };
  const shape = fakeNet({ ...robots, 'https://fonts.google.com/metadata/fonts': { body: '{"families":[]}' } });
  await assert.rejects(googlefonts.search!(p('x', 'fonts'), makeCtx({}, shape)), /unexpected shape.*Fontsource/);
  const broken = fakeNet({ ...robots, 'https://fonts.google.com/metadata/fonts': { body: '<html>nope' } });
  await assert.rejects(googlefonts.search!(p('x', 'fonts'), makeCtx({}, broken)), /not JSON/);
  const gone = fakeNet({ ...robots, 'https://fonts.google.com/metadata/fonts': { status: 404, body: 'gone' } });
  await assert.rejects(googlefonts.search!(p('x', 'fonts'), makeCtx({}, gone)), /HTTP 404/);
});

test('fontshare: maps designers, license type and link, applies the category filter', async () => {
  const net = fakeNet({ 'https://api.fontshare.com/v2/fonts': { body: fixture('fontshare-search.json') } });
  const ctx = makeCtx({}, net);
  const items = await fontshare.search!(p('satoshi', 'fonts'), ctx);
  assert.equal(items.length, 1);
  const f = items[0]!;
  assert.equal(f.url, 'https://www.fontshare.com/fonts/satoshi');
  assert.equal(f.extra?.license_type, 'itf_ffl');
  assert.match(f.attribution, /itf_ffl/);
  assert.match(net.calls[0]!.url, /\?q=satoshi/);
  assert.equal((await fontshare.search!(p('satoshi', 'fonts', 10, { category: 'serif' }), ctx)).length, 0);
  assert.equal((await fontshare.search!(p('satoshi', 'fonts', 10, { category: 'sans-serif' }), ctx)).length, 1);
});

test('fontshare and fontsource: unexpected answers are errors, not silent empties', async () => {
  const shape = fakeNet({ 'https://api.fontshare.com/v2/fonts': { body: '{"nope":1}' } });
  await assert.rejects(fontshare.search!(p('x', 'fonts'), makeCtx({}, shape)), /unexpected answer/);
  const list = fakeNet({ 'https://api.fontsource.org/v1/fonts': { body: '{"status":404}' } });
  await assert.rejects(fontsource.search!(p('x', 'fonts'), makeCtx({}, list)), /unexpected list/);
});

test('generic icon sets are not flagged as brand logos, logo sets are', () => {
  for (const prefix of ['ri', 'lucide', 'tabler', 'ph', 'mdi', 'heroicons']) assert.equal(isBrandSet(prefix), false, prefix);
  for (const prefix of ['simple-icons', 'logos', 'fa-brands', 'devicon']) assert.equal(isBrandSet(prefix), true, prefix);
  assert.equal(isBrandSet('some-set', 'Logos'), true);
});

test('font style words map to categories when no family name matches', async () => {
  const net = fakeNet({
    'https://api.fontsource.org/v1/fonts': { body: fixture('fontsource-fonts.json') },
    'https://fonts.google.com/robots.txt': { body: '' },
    'https://fonts.google.com/metadata/fonts': { body: fixture('googlefonts-metadata.json') },
  });
  const ctx = makeCtx({}, net);
  const titles = async (a: typeof fontsource, q: string, extra: Partial<SearchParams> = {}) => (await a.search!(p(q, 'fonts', 20, extra), ctx)).map((i) => i.title);
  assert.deepEqual((await titles(fontsource, 'geometric sans')).slice(0, 2), ['Inter', '42dot Sans']);
  assert.ok((await titles(fontsource, 'geometric sans')).every((t) => !['Playfair Display', 'Roboto Mono'].includes(t)));
  assert.deepEqual(await titles(fontsource, 'coding font'), ['Roboto Mono'], 'filler words such as "font" are ignored');
  assert.deepEqual(await titles(fontsource, 'monospaced'), ['Roboto Mono']);
  assert.deepEqual(await titles(fontsource, 'typewriter'), ['Roboto Mono']);
  assert.deepEqual(await titles(googlefonts, 'elegant didone'), ['Playfair Display'], 'leftover words that match nothing are ignored');
  assert.deepEqual(await titles(googlefonts, 'decorative'), ['ADLaM Display']);
  assert.deepEqual(await titles(googlefonts, 'playfair display'), ['Playfair Display'], 'a family name still wins over style words');
  assert.deepEqual(await titles(googlefonts, 'humanist inter'), ['Inter'], 'remaining words still have to match');
  assert.deepEqual(await titles(googlefonts, 'geometric sans', { category: 'serif' }), ['Playfair Display'], 'an explicit category wins');
});

test('fontshare asks again without the style words, then by category alone', async () => {
  const net = fakeNet({ 'https://api.fontshare.com/v2/fonts': (url) => ({ body: url.includes('q=geometric') ? '{"fonts":[]}' : fixture('fontshare-search.json') }) });
  const items = await fontshare.search!(p('geometric sans', 'fonts'), makeCtx({}, net));
  assert.deepEqual(items.map((i) => i.title), ['Satoshi']);
  assert.equal(net.calls.length, 2);
});

test('checkSvg refuses entities, references, styles, animation and external links', () => {
  const bad = [
    '<svg><script>x()</script></svg>',
    '<svg><a href="javascript:x()"><path d="M0 0"/></a></svg>',
    '<svg><path d="M0 0" &#111;nload="x()"/></svg>',
    '<svg>&#60;script&#62;</svg>',
    '<svg><use href="https://evil.example/x.svg#a"/></svg>',
    '<svg><use xlink:href="#a"/></svg>',
    '<svg><style>@import url(https://evil.example/x.css)</style></svg>',
    '<svg><image href="https://evil.example/x.png"/></svg>',
    '<svg><path d="M0 0"><animate attributeName="d" to="M1 1"/></path></svg>',
    '<svg><path d="M0 0"><animateTransform attributeName="transform"/></path></svg>',
    '<svg><path d="M0 0"><set attributeName="x" to="1"/></path></svg>',
    '<svg><foreignObject><div/></foreignObject></svg>',
    '<svg><a xlink:href="https://evil.example/"><path d="M0 0"/></a></svg>',
    '<svg><path d="M0 0" fill="url(https://evil.example/x)"/></svg>',
    '<svg><iframe src="x"/></svg>',
    '<SVG><SCRIPT>x()</SCRIPT></SVG>',
  ];
  for (const svg of bad) assert.throws(() => checkSvg(svg), /active or external content|not an SVG/, svg);
  const good = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><g fill="none" stroke="currentColor"><path d="M5 12h14"/><circle cx="12" cy="12" r="3" fill="url(#g)"/></g></svg>';
  assert.doesNotThrow(() => checkSvg(good));
});

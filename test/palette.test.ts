import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colormind, mapColormind } from '../src/adapters/colormind.js';
import { localpalette } from '../src/adapters/localpalette.js';
import { lospec, slugFor } from '../src/adapters/lospec.js';
import { contrastRatio, describeColor, findHexInText, luminance, mix, parseHex, rgbToHsl, rotateHue, scheme, toHex, wcag } from '../src/palette.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

const p = (query: string, limit = 10): SearchParams => ({ query, kind: 'palettes', limit });

test('hex parsing and formatting', () => {
  assert.deepEqual(parseHex('#3366ff'), { r: 51, g: 102, b: 255 });
  assert.deepEqual(parseHex('36f'), { r: 51, g: 102, b: 255 });
  assert.equal(parseHex('#12345'), undefined);
  assert.equal(parseHex('red'), undefined);
  assert.equal(toHex({ r: 255, g: 0, b: 128 }), '#ff0080');
  assert.equal(findHexInText('palette like #FF8800 please'), '#ff8800');
  assert.equal(findHexInText('pico-8'), undefined);
});

test('WCAG contrast matches reference values', () => {
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#ffffff', '#ffffff'), 1);
  assert.equal(luminance('#ffffff'), 1);
  assert.equal(luminance('#000000'), 0);
  // Reference values from the WebAIM contrast checker.
  assert.equal(wcag('#767676', '#ffffff').ratio, 4.54);
  assert.equal(wcag('#777777', '#ffffff').ratio, 4.48);
  assert.equal(wcag('#0000ff', '#ffffff').ratio, 8.59);
  assert.equal(wcag('#ff0000', '#ffffff').ratio, 4);
  assert.equal(wcag('#808080', '#ffffff').ratio, 3.95);
  assert.equal(wcag('#ff0000', '#000000').ratio, 5.25);
  const aa = wcag('#767676', '#ffffff');
  assert.deepEqual([aa.aa_normal, aa.aa_large, aa.aaa_normal, aa.aaa_large], [true, true, false, true]);
  const fail = wcag('#777777', '#ffffff');
  assert.deepEqual([fail.aa_normal, fail.aa_large], [false, true]);
  assert.equal(contrastRatio('#3366ff', '#ffffff'), contrastRatio('#ffffff', '#3366ff'));
});

test('hue rotation gives the known scheme colors', () => {
  assert.deepEqual(rgbToHsl({ r: 255, g: 0, b: 0 }), { h: 0, s: 1, l: 0.5 });
  assert.equal(rotateHue('#ff0000', 180), '#00ffff');
  assert.deepEqual(scheme('#ff0000', 'complementary'), ['#ff0000', '#00ffff']);
  assert.deepEqual(scheme('#ff0000', 'triadic'), ['#ff0000', '#00ff00', '#0000ff']);
  assert.deepEqual(scheme('#ff0000', 'analogous'), ['#ff0080', '#ff0000', '#ff8000']);
  assert.deepEqual(scheme('#ff0000', 'tetradic'), ['#ff0000', '#80ff00', '#00ffff', '#8000ff']);
  assert.deepEqual(scheme('#ff0000', 'split-complementary'), ['#ff0000', '#00ff80', '#0080ff']);
  assert.equal(rotateHue('#808080', 90), '#808080', 'grays keep their value');
});

test('mixing and the tint, tone and shade scales', () => {
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(mix('#102030', '#102030', 0.7), '#102030');
  assert.deepEqual(scheme('#ff0000', 'tints'), ['#ff0000', '#ff3333', '#ff6666', '#ff9999', '#ffcccc']);
  assert.deepEqual(scheme('#ff0000', 'shades'), ['#ff0000', '#cc0000', '#990000', '#660000', '#330000']);
  assert.equal(scheme('#336699', 'tones').length, 5);
  assert.throws(() => scheme('nope', 'tints'), /not a color/);
});

test('describeColor picks the readable text color', () => {
  assert.equal(describeColor('#ffffff').best_text_color, '#000000');
  assert.equal(describeColor('#000000').best_text_color, '#ffffff');
  assert.equal(describeColor('#3366ff').best_text_color, '#ffffff');
  assert.equal(describeColor('#ffeb3b').best_text_color, '#000000');
});

test('local palette adapter: schemes for a hex color in the query, nothing without one', async () => {
  const items = await localpalette.search!(p('palette for #3366ff'), makeCtx({}, fakeNet({})));
  assert.equal(items.length, 8);
  assert.deepEqual(items.map((i) => i.extra?.scheme).slice(0, 3), ['analogous', 'complementary', 'split-complementary']);
  assert.ok(items.every((i) => i.url.startsWith('https://') && i.attribution.includes('locally')));
  assert.deepEqual(await localpalette.search!(p('sunset'), makeCtx({}, fakeNet({}))), []);
  assert.equal((await localpalette.search!(p('#3366ff', 2), makeCtx({}, fakeNet({})))).length, 2);
});

test('lospec: slug lookup, normalized colors, 404 is an empty result', async () => {
  assert.equal(slugFor(' Pico 8 '), 'pico-8');
  assert.equal(slugFor('!!'), '');
  const net = fakeNet({
    'https://lospec.com/robots.txt': { body: 'User-agent: *\nDisallow: /palette-list/*.png$\n' },
    'https://lospec.com/palette-list/pico-8.json': { body: fixture('lospec-pico-8.json') },
  });
  const ctx = makeCtx({}, net);
  const items = await lospec.search!(p('PICO 8'), ctx);
  assert.equal(items.length, 1);
  const pal = items[0]!;
  assert.equal(pal.url, 'https://lospec.com/palette-list/pico-8');
  assert.deepEqual((pal.extra?.colors as string[]).slice(0, 3), ['#000000', '#1d2b53', '#7e2553']);
  assert.equal((pal.extra?.colors as string[]).length, 16);
  assert.match(pal.attribution, /Lospec/);
  assert.deepEqual(await lospec.search!(p('no such palette'), ctx), []);
  assert.deepEqual(await lospec.search!(p('??'), ctx), []);
  assert.ok(net.calls.every((c) => !c.url.includes('/load')), 'the undocumented search endpoint is never used');
});

test('lospec: broken JSON and server errors', async () => {
  const robots = { 'https://lospec.com/robots.txt': { body: '' } };
  await assert.rejects(lospec.search!(p('pico-8'), makeCtx({}, fakeNet({ ...robots, 'https://lospec.com/palette-list/': { body: '<html>' } }))), /not JSON/);
  await assert.rejects(lospec.search!(p('pico-8'), makeCtx({}, fakeNet({ ...robots, 'https://lospec.com/palette-list/': { status: 429, body: 'x', headers: { 'retry-after': '9' } } }))), /Retry-After: 9/);
  assert.deepEqual(await lospec.search!(p('pico-8'), makeCtx({}, fakeNet({ ...robots, 'https://lospec.com/palette-list/': { body: '{"name":"x","colors":[]}' } }))), []);
});

test('colormind: opt-in, posts the model and a locked color, flags non-commercial use', async () => {
  const off = makeCtx({}, fakeNet({}));
  assert.equal(colormind.status(off).state, 'disabled');
  const ctx = makeCtx({ DESIGN_SCOUT_ENABLE_COLORMIND: '1' }, fakeNet({ 'https://colormind.io/api/': { body: fixture('colormind-result.json') } }));
  const status = colormind.status(ctx);
  assert.equal(status.state, 'active');
  assert.match(status.reason ?? '', /non-commercial/);
  const items = await colormind.search!(p('start from #2c2b2c'), ctx);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0]!.extra?.colors, ['#2b2b2c', '#616e48', '#c1b077', '#ecdfb6', '#a93f2e']);
  assert.match(items[0]!.attribution, /non-commercial/);
  assert.equal(items[0]!.extra?.commercial_use_ok, false);
  const net = fakeNet({ 'https://colormind.io/api/': { body: fixture('colormind-result.json') } });
  await colormind.search!(p('#2c2b2c'), makeCtx({ DESIGN_SCOUT_ENABLE_COLORMIND: '1' }, net));
  assert.equal(net.calls.length, 1);
  assert.equal(mapColormind({ result: 'x' }, undefined), undefined);
});

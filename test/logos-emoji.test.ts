import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapEmoji, openmoji } from '../src/adapters/openmoji.js';
import { mapLogo, svgl } from '../src/adapters/svgl.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, fixture, makeCtx } from './helpers.js';

const logos = (query: string, limit = 10): SearchParams => ({ query, kind: 'icons', limit });
const emoji = (query: string, limit = 10, category?: string): SearchParams => ({ query, kind: 'emoji', limit, category });
const SVGL = 'https://api.svgl.app/';
const INDEX = 'https://cdn.jsdelivr.net/npm/openmoji@latest/data/openmoji.json';

test('svgl: maps light and dark variants, wordmark, brand site, guidelines and a trademark notice', async () => {
  const net = fakeNet({ 'https://api.svgl.app/robots.txt': { body: '' }, [SVGL]: { body: fixture('svgl-search.json') } });
  const items = await svgl.search!(logos('github'), makeCtx({}, net));
  assert.equal(items.length, 2);
  const gh = items.find((i) => i.id === '588')!;
  assert.equal(gh.source, 'svgl');
  assert.equal(gh.kind, 'icons');
  assert.equal(gh.title, 'GitHub (logo)');
  assert.equal(gh.url, 'https://github.com/');
  assert.equal(gh.image_url, 'https://svgl.app/library/github_light.svg');
  assert.equal(gh.extra?.dark_image_url, 'https://svgl.app/library/github_dark.svg');
  assert.equal(gh.extra?.wordmark_image_url, 'https://svgl.app/library/github_wordmark_light.svg');
  assert.equal(gh.extra?.brand_guidelines_url, 'https://brand.github.com/');
  assert.equal(gh.extra?.brand_logo, true);
  assert.match(gh.attribution, /via SVGL \(https:\/\/svgl\.app\).*MIT.*trademark.*https:\/\/brand\.github\.com\//);
  assert.ok(gh.tags.includes('brand-logo') && gh.tags.includes('Software'));
});

test('svgl: sends the search and limit, an identifying user agent, and handles string routes and category lists', async () => {
  const net = fakeNet({ 'https://api.svgl.app/robots.txt': { body: '' }, [SVGL]: { body: fixture('svgl-search-google.json') } });
  const items = await svgl.search!(logos('google', 3), makeCtx({}, net));
  const call = net.calls.find((c) => c.url.startsWith(SVGL + '?'))!;
  assert.equal(new URL(call.url).searchParams.get('search'), 'google');
  assert.equal(new URL(call.url).searchParams.get('limit'), '3');
  assert.match(call.headers['user-agent'] ?? '', /^design-scout-mcp\//);
  const classroom = items.find((i) => i.title === 'Google Classroom (logo)')!;
  assert.equal(classroom.image_url, 'https://svgl.app/library/google-classroom.svg');
  assert.equal(classroom.extra?.dark_image_url, undefined);
  assert.deepEqual(classroom.extra?.categories, ['Google', 'Education']);
  assert.ok(classroom.tags.includes('Education'));
});

test('svgl: drops broken entries and never passes on non-http URLs', () => {
  assert.equal(mapLogo({ id: 1, title: 'No route' }), undefined);
  assert.equal(mapLogo({ title: 'Bad', route: 'javascript:alert(1)' }), undefined);
  const odd = mapLogo({ id: 7, title: 'Odd', route: 'https://svgl.app/library/odd.svg', url: 'javascript:x', brandUrl: 'data:text/html,x' })!;
  assert.equal(odd.url, 'https://svgl.app/?search=Odd');
  assert.equal(odd.extra?.brand_guidelines_url, undefined);
  assert.doesNotMatch(odd.attribution, /data:|javascript:/);
});

test('svgl: no match (404 "not found") is an empty result, other failures and odd shapes are errors', async () => {
  const none = fakeNet({ 'https://api.svgl.app/robots.txt': { body: '' }, [SVGL]: { status: 404, body: '{"error":"❌ (SVGL - API) SVG not found"}' } });
  assert.deepEqual(await svgl.search!(logos('zzzzqq'), makeCtx({}, none)), []);
  const limited = fakeNet({ 'https://api.svgl.app/robots.txt': { body: '' }, [SVGL]: { status: 429, body: 'slow', headers: { 'retry-after': '30' } } });
  await assert.rejects(svgl.search!(logos('github'), makeCtx({}, limited)), /HTTP 429.*Retry-After: 30/);
  const shape = fakeNet({ 'https://api.svgl.app/robots.txt': { body: '' }, [SVGL]: { body: '{"a":1}' } });
  await assert.rejects(svgl.search!(logos('github'), makeCtx({}, shape)), /unexpected answer/);
  const html = fakeNet({ 'https://api.svgl.app/robots.txt': { body: '' }, [SVGL]: { body: '<html>' } });
  await assert.rejects(svgl.search!(logos('github'), makeCtx({}, html)), /not JSON/);
});

test('svgl: stops when the host publishes search=no', async () => {
  const net = fakeNet({ 'https://api.svgl.app/robots.txt': { body: 'User-agent: *\nContent-Signal: search=no\nAllow: /' }, [SVGL]: { body: fixture('svgl-search.json') } });
  await assert.rejects(svgl.search!(logos('github'), makeCtx({}, net)), /Content-Signal search=no/);
});

test('openmoji: maps SVG link, page, designer, license with ShareAlike and the required credit line', async () => {
  const net = fakeNet({ [INDEX]: { body: fixture('openmoji-index.json') } });
  const items = await openmoji.search!(emoji('grinning face'), makeCtx({}, net));
  // 1F601 matches through its keywords only, so the exact name comes first.
  assert.deepEqual(items.map((i) => i.id), ['1F600', '1F601']);
  const item = items[0]!;
  assert.equal(item.source, 'openmoji');
  assert.equal(item.kind, 'emoji');
  assert.equal(item.id, '1F600');
  assert.equal(item.title, 'grinning face');
  assert.equal(item.url, 'https://openmoji.org/library/emoji-1F600/');
  assert.equal(item.image_url, 'https://cdn.jsdelivr.net/npm/openmoji@latest/color/svg/1F600.svg');
  assert.match(item.attribution, /designed by Emily Jäger\. All emojis designed by OpenMoji, the open-source emoji and icon project .*CC BY-SA 4\.0.*ShareAlike/);
  assert.equal(item.extra?.license, 'CC BY-SA 4.0');
  assert.equal(item.extra?.share_alike, true);
  assert.equal(item.extra?.emoji, '😀');
  assert.ok(item.tags.includes('share-alike') && item.tags.includes('smile'));
});

test('openmoji: the index is fetched once with a raised size limit, words must all match, name hits rank first, group and limit apply', async () => {
  const net = fakeNet({ [INDEX]: { body: fixture('openmoji-index.json') } });
  const ctx = makeCtx({}, net);
  // Both match through name or keywords; "smiling" is in the name of 1F601 only, so it comes first.
  assert.deepEqual((await openmoji.search!(emoji('face smiling'), ctx)).map((i) => i.id), ['1F601', '1F600']);
  assert.deepEqual(await openmoji.search!(emoji('face dog cat'), ctx), []);
  // A keyword-only hit is still returned.
  assert.deepEqual((await openmoji.search!(emoji('teeth mouth'), ctx)).map((i) => i.id), ['1F601']);
  assert.equal((await openmoji.search!(emoji('face', 1), ctx)).length, 1);
  assert.deepEqual((await openmoji.search!(emoji('flag germany', 10, 'flags'), ctx)).map((i) => i.id), ['1F1E9-1F1EA']);
  assert.deepEqual(await openmoji.search!(emoji('face', 10, 'flags'), ctx), []);
  assert.deepEqual((await openmoji.search!(emoji('donkey', 10, 'extras-openmoji'), ctx)).map((i) => i.id), ['E001']);
  assert.equal(net.calls.filter((c) => c.url === INDEX).length, 1, 'cached in memory');
  assert.match(net.calls.find((c) => c.url === INDEX)!.headers['user-agent'] ?? '', /^design-scout-mcp\//);
});

test('openmoji: skin-tone variants and unsafe hexcodes are dropped', () => {
  const base = { hexcode: '1F44D', annotation: 'thumbs up', group: 'people-body', skintone: '', tags: 'yes' };
  assert.ok(mapEmoji(base));
  assert.equal(mapEmoji({ ...base, hexcode: '1F44D-1F3FD', skintone: '3' }), undefined);
  assert.equal(mapEmoji({ ...base, hexcode: '../x?y' }), undefined);
  assert.equal(mapEmoji({ ...base, annotation: undefined }), undefined);
  assert.equal(mapEmoji(null), undefined);
});

test('openmoji: unexpected shape, broken JSON and 429 with Retry-After', async () => {
  await assert.rejects(openmoji.search!(emoji('heart'), makeCtx({}, fakeNet({ [INDEX]: { body: '[]' } }))), /unexpected answer/);
  await assert.rejects(openmoji.search!(emoji('heart'), makeCtx({}, fakeNet({ [INDEX]: { body: '{"a":1}' } }))), /unexpected answer/);
  await assert.rejects(openmoji.search!(emoji('heart'), makeCtx({}, fakeNet({ [INDEX]: { body: '<html>' } }))), /not JSON/);
  const limited = fakeNet({ [INDEX]: { status: 429, body: 'slow down', headers: { 'retry-after': '30' } } });
  await assert.rejects(openmoji.search!(emoji('heart'), makeCtx({}, limited)), /HTTP 429.*Retry-After: 30/);
});

// Tests for src/sanitize.js and the fragments built from it: hostile third-party data must not reach the page as
// markup, script, style or link. Runs before every site build (npm run build) and with `npm test` in site/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cssFamily, safeFamily, safeHex, safeId, safeUrl, sanitizeSvg } from '../src/sanitize.js';

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" d="M20 6L9 17l-5-5"/></svg>';
const executable = /<script|<style|<foreignObject|<iframe|<image|<a[\s>]|\son[a-z]+\s*=|javascript:|data:|<!--|<\?|expression\(/i;

test('plain icons pass unchanged', () => {
  assert.equal(sanitizeSvg(ICON), ICON);
  const duo = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><g fill="currentColor"><path d="M0 0h8v8z" opacity=".2"/></g></svg>';
  assert.equal(sanitizeSvg(duo), duo);
});

test('local references survive with a per-SVG id prefix, external ones and <use> do not', () => {
  const src = '<svg viewBox="0 0 1 1"><defs><mask id="a"><path d="M0 0h1v1z" fill="#fff"/></mask></defs><path mask="url(#a)" d="M0 0h1v1z"/></svg>';
  const out = sanitizeSvg(src);
  const p = out.match(/id="(ds\d+-)a"/)?.[1];
  assert.ok(p, out);
  assert.equal(out, src.replace('id="a"', `id="${p}a"`).replace('url(#a)', `url(#${p}a)`));
  assert.notEqual(sanitizeSvg(src).match(/id="(ds\d+-)/)[1], p, 'every SVG gets its own prefix');
  const bad = sanitizeSvg('<svg viewBox="0 0 1 1"><use href="https://evil.example/x.svg#a"/><path fill="url(https://evil.example/p)" d="M0 0"/><use xlink:href="javascript:alert(1)"/><symbol id="s"><use href="#s"/></symbol></svg>');
  assert.equal(bad, '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>');
  assert.doesNotMatch(sanitizeSvg('<svg id="main"><path id="panel-claude-code" d="M0 0"/></svg>'), /id="(main|panel-claude-code)"/);
});

test('broken character references do not throw', () => {
  assert.doesNotThrow(() => sanitizeSvg('<svg><path fill="&#x110000;" d="M0 0"/><path fill="&#xD800;" d="M0 0"/><path fill="&#99999999999;" d="M0 0"/></svg>'));
});

test('hostile SVG is reduced to inert markup or refused', () => {
  const attacks = [
    '<svg onload="alert(1)"><path d="M0 0"/></svg>',
    '<svg><script>alert(1)</script><path d="M0 0"/></svg>',
    '<svg><SCRIPT>alert(1)</SCRIPT></svg>',
    '<svg><foreignObject><iframe src="javascript:alert(1)"></iframe></foreignObject></svg>',
    '<svg><a href="javascript:alert(1)"><path d="M0 0"/></a></svg>',
    '<svg><image href="data:image/svg+xml;base64,PHN2Zz4=" /></svg>',
    '<svg><style>@import url(https://evil.example/x.css)</style><path d="M0 0"/></svg>',
    '<svg><path d="M0 0" style="background:url(javascript:alert(1))"/></svg>',
    '<svg><path d="M0 0" onmouseover = \'alert(1)\'/></svg>',
    '<svg><path d="M0 0&quot; onload=&quot;alert(1)"/></svg>',
    '<svg><animate attributeName="href" to="javascript:alert(1)"/></svg>',
    '<svg><set attributeName="onload" to="alert(1)"/></svg>',
    '<svg><!-- --><script>alert(1)</script --></svg>',
    '<svg><![CDATA[<script>alert(1)</script>]]></svg>',
    '<svg><path d="M0 0" fill="red"><title><img src=x onerror=alert(1)></title></path></svg>',
    '<svg><path d="M0 0"/></svg><script>alert(1)</script>',
    '<svg><g></svg>',
    '<svg><path d="M0 0" transform="rotate(1) expression(alert(1))"/></svg>',
    '<svg xmlns="javascript:alert(1)"><path d="M0 0"/></svg>',
    '<svg><path d="M0 0" fill="#000;}</style><script>alert(1)</script>"/></svg>',
  ];
  for (const a of attacks) {
    const out = sanitizeSvg(a);
    assert.doesNotMatch(out, executable, `${a} -> ${out}`);
    assert.ok(out === '' || /^<svg[\s>]/.test(out), out);
  }
});

test('non-SVG input is refused', () => {
  for (const a of ['', null, undefined, '<div>x</div>', '<script>alert(1)</script>', 'svg', '<svgx onload=alert(1)>', '<svg', '<svg>x<y</svg>']) assert.equal(sanitizeSvg(a), '', String(a));
});

test('extra attributes are set on the root and escaped', () => {
  const out = sanitizeSvg(ICON, { 'aria-hidden': 'true', class: 'a" onload="x' });
  assert.match(out, /^<svg aria-hidden="true" class="a&quot; onload=&quot;x"/);
  assert.doesNotMatch(out, /\sonload="/);
});

test('font family names: only letters, digits, space, dot, apostrophe and hyphen', () => {
  for (const ok of ['Hanken Grotesk', '42dot Sans', 'Alegreya', "Gentium Book Plus", 'Font.1-a']) assert.equal(safeFamily(ok), ok);
  for (const bad of ['</style><script>alert(1)</script>', 'X";}body{display:none', 'a;b', 'url(x)', 'A\nB', '', 'x'.repeat(65), null, 42, 'Font\\27', 'Ünïcode']) assert.equal(safeFamily(bad), null, String(bad));
  assert.equal(cssFamily("S O'Brien"), "'S O\\'Brien'");
  assert.throws(() => cssFamily("S \\'"));
  assert.throws(() => cssFamily('x</style>'));
});

test('ids and hex colors', () => {
  assert.equal(safeId('hanken-grotesk'), 'hanken-grotesk');
  assert.equal(safeId('photo-562a68b5-78dd.webp'), 'photo-562a68b5-78dd.webp');
  for (const bad of ['../x', 'a/b', 'A"', 'x y', '', null]) assert.equal(safeId(bad), null, String(bad));
  assert.equal(safeHex('#3d5afe'), '#3d5afe');
  for (const bad of ['red', '#12', '#3d5afe;background:url(x)', 'expression(1)', null]) assert.equal(safeHex(bad), null, String(bad));
});

test('links: only absolute http(s)', () => {
  assert.equal(safeUrl('https://example.com/a b'), 'https://example.com/a%20b');
  assert.equal(safeUrl('http://example.com'), 'http://example.com/');
  for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x', '//evil.example', '/relative', 'file:///etc/passwd', '', null, 'https//x']) assert.equal(safeUrl(bad), null, String(bad));
});

test('fragments built from hostile recorded data contain no markup injection', async () => {
  const { readFileSync } = await import('node:fs');
  const { fragments } = await import('./fragments.mjs');
  const data = JSON.parse(readFileSync(new URL('../src/data/generated.json', import.meta.url), 'utf8'));
  const evil = structuredClone(data);
  const s = evil.stage;
  s.photos[0] = { ...s.photos[0], url: 'javascript:alert(1)', creatorUrl: 'data:text/html,x', licenseUrl: 'vbscript:x', creator: '<img src=x onerror=alert(1)>', title: '"><script>alert(1)</script>' };
  s.icons = s.icons.map((i) => ({ ...i, svg: '<svg onload="alert(1)"><script>alert(1)</script><path d="M0 0"/></svg>' }));
  s.fonts = s.fonts.map((f, i) => (i === 1 ? f : { ...f, family: '</style><script>alert(1)</script>' }));
  s.wallFonts.push({ ...s.wallFonts[0], id: 'x', family: "a';}</style><script>alert(1)</script>" });
  s.code = s.code.map((c) => ({ ...c, url: 'javascript:alert(1)', title: '<b onclick=alert(1)>x</b>' }));
  s.logoColors = Object.fromEntries(Object.keys(s.logoColors).map((k) => [k, 'red;background:url(javascript:alert(1))']));
  s.wallIcons.icons[0] = { ...s.wallIcons.icons[0], svg: '<svg><a href="javascript:alert(1)"><path d="M0 0"/></a></svg>', q: '"><script>x</script>' };
  evil.sources[0] = { ...evil.sources[0], docs: 'javascript:alert(1)', name: '<script>alert(1)</script>' };
  const html = Object.values(fragments(evil)).join('\n');
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /javascript:|vbscript:|data:text/i);
  // Event handler attributes, looked for outside quoted attribute values (escaped text inside them is inert).
  assert.doesNotMatch(html.replace(/"[^"]*"/g, '""'), /<[a-z][^>]*\son(load|error|click|mouseover)\s*=/i);
  assert.doesNotMatch(html, /<\/style><(?!\/)/i, 'a family must not close the style element');
  assert.doesNotMatch(html, /url\(javascript/i);
});

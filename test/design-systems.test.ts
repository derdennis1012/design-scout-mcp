import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { adele, loadAdele } from '../src/adapters/adele.js';
import { DESIGN_SYSTEM_DOCS, SYSTEM_DEADLINE_MS, designsystems, parseLlmsTxt, withDeadline } from '../src/adapters/designsystems.js';
import { material3 } from '../src/adapters/material3.js';
import type { SearchParams } from '../src/types.js';
import { fakeNet, makeCtx } from './helpers.js';

const p = (query: string, limit = 10): SearchParams => ({ query, kind: 'design-systems', limit });

const CARBON = `# Carbon Design System

> Carbon is IBM's open-source design system for products and digital experiences.

## Components

- [Button](https://www.carbondesignsystem.com/components/button/usage.md): Buttons trigger events and actions.
- [Date picker](/components/date-picker/usage.md): Pick a date or range.
- [Relative link](./x.md)
- [Script](javascript:alert(1)): never
`;

const ANT = `# Ant Design - Enterprise-class React UI library

- Ant Design is a React UI library for enterprise products.

## Docs
- [Button](https://ant.design/components/button.md): The button component.
`;

function routes(over: Record<string, string> = {}) {
  const r: Record<string, { body: string } | { status: number; body: string }> = {};
  for (const sys of DESIGN_SYSTEM_DOCS) {
    const host = new URL(sys.llms).host;
    r[`https://${host}/robots.txt`] = { body: 'User-agent: *\nContent-Signal: ai-train=no, search=yes, ai-input=yes\n' };
    const body = over[sys.id] ?? (sys.id === 'carbon' ? CARBON : sys.id === 'ant-design' ? ANT : `# ${sys.name}\n\n> A system.\n`);
    r[sys.llms] = { body };
  }
  return r;
}

test('llms.txt parser reads title, summary and link lines, resolves relative links and drops non-http', () => {
  const doc = parseLlmsTxt(CARBON, 'https://www.carbondesignsystem.com');
  assert.equal(doc.title, 'Carbon Design System');
  assert.match(doc.summary ?? '', /IBM/);
  assert.deepEqual(doc.links.map((l) => l.url), [
    'https://www.carbondesignsystem.com/components/button/usage.md',
    'https://www.carbondesignsystem.com/components/date-picker/usage.md',
    'https://www.carbondesignsystem.com/x.md',
  ]);
  assert.equal(doc.links[0]!.description, 'Buttons trigger events and actions.');
});

test('design system docs: matches systems by name and pages by topic, one request per system', async () => {
  const net = fakeNet(routes());
  const ctx = makeCtx({}, net);
  const carbon = await designsystems.search!(p('carbon'), ctx);
  assert.equal(carbon[0]!.title, 'Carbon Design System (IBM)');
  assert.equal(carbon[0]!.url, 'https://www.carbondesignsystem.com');
  assert.match(carbon[0]!.attribution, /Content-Signal: ai-train=no, search=yes, ai-input=yes/);
  const button = await designsystems.search!(p('button'), ctx);
  assert.deepEqual(button.map((i) => i.title).sort(), ['Ant Design: Button', 'Carbon Design System (IBM): Button']);
  assert.ok(button.every((i) => i.kind === 'design-systems' && i.url.startsWith('https://')));
  assert.equal(net.calls.filter((c) => c.url.endsWith('/llms.txt')).length, DESIGN_SYSTEM_DOCS.length, 'cached: each llms.txt is fetched once');
  assert.deepEqual(await designsystems.search!(p('zzz-nothing'), ctx), []);
});

test('design system docs: a site with Content-Signal search=no is left out, a failing site does not fail the others', async () => {
  const r = routes();
  r['https://mantine.dev/robots.txt'] = { body: 'User-agent: *\nContent-Signal: search=no\n' };
  r['https://atlassian.design/llms.txt'] = { status: 500, body: 'oops' };
  const items = await designsystems.search!(p('button'), makeCtx({}, fakeNet(r)));
  assert.equal(items.length, 2);
  const all = routes();
  for (const sys of DESIGN_SYSTEM_DOCS) all[sys.llms] = { status: 404, body: 'x' };
  await assert.rejects(designsystems.search!(p('button'), makeCtx({}, fakeNet(all))), /HTTP 404/);
});

test('design system docs: URLs are exact hosts, no redirects to other hosts are followed', () => {
  for (const sys of DESIGN_SYSTEM_DOCS) {
    assert.ok(sys.llms.startsWith('https://'), sys.llms);
    assert.ok(new URL(sys.llms).pathname.endsWith('/llms.txt'), sys.llms);
  }
  assert.deepEqual(DESIGN_SYSTEM_DOCS.map((s) => s.id), [
    'carbon', 'atlassian', 'ant-design', 'base-ui', 'chakra-ui', 'mantine', 'heroui',
    'ark-ui', 'react-spectrum', 'fluentui', 'vuetify', 'nuxt-ui', 'quasar', 'element-plus', 'naive-ui', 'bits-ui', 'web-awesome', 'kobalte', 'bootstrap', 'unocss', 'uswds', 'salt',
  ]);
  assert.equal(new Set(DESIGN_SYSTEM_DOCS.map((s) => s.id)).size, DESIGN_SYSTEM_DOCS.length);
  const fluent = DESIGN_SYSTEM_DOCS.find((s) => s.id === 'fluentui')!;
  assert.equal(fluent.llms, 'https://storybooks.fluentui.dev/react/llms.txt', 'the canonical host, react.fluentui.dev redirects to it');
  assert.equal(DESIGN_SYSTEM_DOCS.find((s) => s.id === 'salt')!.llms, 'https://www.saltdesignsystem.com/llms.txt', 'the apex host redirects across hosts');
  assert.equal(DESIGN_SYSTEM_DOCS.find((s) => s.id === 'naive-ui')!.llms, 'https://www.naiveui.com/llms.txt');
});

const NAIVE = `\uFEFF# Naive UI

> A Vue 3 component library.

- [Button](https://www.naiveui.com/en-US/os-theme/components/button.md): Button component.
- [XIcons](https://www.xicons.org/): icon site on another host
`;

const SPECTRUM = `# React Spectrum (S2) Documentation

> Adobe's component library.

- [Accordion](Accordion.md): Collapsible sections.
- [Spectrum](https://spectrum.adobe.com/page/button/): other host
`;

const KOBALTE = `# Kobalte

Kobalte is an unstyled component library for SolidJS.

- [Button](/docs/components/button.md)
- [Changelog](https://github.com/kobaltedev/kobalte/releases)
`;

const SALT = `# Salt Design System

> J.P. Morgan's design system.

## [Components](https://www.saltdesignsystem.com/salt/components/index.md)

- [Button](https://www.saltdesignsystem.com/salt/components/button/index.md)
`;

test('design system docs: a BOM, relative links, a missing summary and heading links are read; links to other hosts are dropped', async () => {
  const net = fakeNet(routes({ 'naive-ui': NAIVE, 'react-spectrum': SPECTRUM, kobalte: KOBALTE, salt: SALT }));
  const ctx = makeCtx({}, net);
  const items = await designsystems.search!(p('button', 50), ctx);
  const urls = items.map((i) => i.url).sort();
  assert.ok(urls.includes('https://www.naiveui.com/en-US/os-theme/components/button.md'));
  assert.ok(urls.includes('https://kobalte.dev/docs/components/button.md'));
  assert.ok(urls.includes('https://www.saltdesignsystem.com/salt/components/button/index.md'));
  assert.ok(!urls.some((u) => /xicons|github\.com|spectrum\.adobe\.com/.test(u)), urls.join(', '));
  const accordion = await designsystems.search!(p('accordion'), ctx);
  assert.deepEqual(accordion.map((i) => i.url), ['https://react-spectrum.adobe.com/Accordion.md']);
  const kobalte = await designsystems.search!(p('solidjs'), ctx);
  assert.equal(kobalte[0]!.id, 'kobalte');
  assert.match(kobalte[0]!.description ?? '', /SolidJS/);
});

test('design system docs: the Fluent UI index is read from the storybooks host and its links to the redirecting site host stay', async () => {
  const FLUENT = '# Fluent UI React v9\n\n> Fluent components.\n\n- [Button](https://storybooks.fluentui.dev/react/button.md): A button.\n- [Elsewhere](https://fluentsite.z22.web.core.windows.net/x): old host\n';
  const net = fakeNet(routes({ fluentui: FLUENT }));
  const items = await designsystems.search!(p('button', 50), makeCtx({}, net));
  const fl = items.filter((i) => i.id?.startsWith('fluentui'));
  assert.deepEqual(fl.map((i) => i.url), ['https://storybooks.fluentui.dev/react/button.md']);
  assert.ok(net.calls.some((c) => c.url === 'https://storybooks.fluentui.dev/react/llms.txt'));
  assert.ok(net.calls.every((c) => !c.url.startsWith('https://react.fluentui.dev/llms.txt')));
});

test('design system docs: a search over all sites keeps at most 8 requests in flight and fetches each file once', async () => {
  const net = fakeNet(routes());
  let inFlight = 0;
  let peak = 0;
  const inner = net.fetchImpl;
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    try {
      return await inner(input, init);
    } finally {
      inFlight--;
    }
  }) as typeof fetch;
  const items = await designsystems.search!(p('button', 50), makeCtx({}, { ...net, fetchImpl }));
  assert.ok(items.length > 0);
  assert.ok(peak <= 8, `peak ${peak}`);
  assert.equal(net.calls.filter((c) => c.url.endsWith('/llms.txt')).length, DESIGN_SYSTEM_DOCS.length);
  assert.ok(SYSTEM_DEADLINE_MS < 20_000, 'below the 20 s source timeout of the fan-out');
});

test('design system docs: a site that does not answer in time is rejected by its deadline', async () => {
  await assert.rejects(withDeadline(new Promise(() => undefined), 20, 'slow.test'), /slow\.test did not answer within 0\.02 s/);
  assert.equal(await withDeadline(Promise.resolve(1), 20, 'fast.test'), 1);
});

test('adele snapshot: header names source and license, every entry is valid and unique', () => {
  const snap = loadAdele();
  assert.equal(snap._meta.license, 'MIT');
  assert.match(snap._meta.source, /github\.com\/UXPin\/adele/);
  assert.match(snap._meta.snapshot_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(snap._meta.commit, /^[0-9a-f]{40}$/);
  assert.equal(snap._meta.entries, snap.systems.length);
  assert.ok(snap.systems.length > 90);
  const seen = new Set<string>();
  for (const s of snap.systems) {
    assert.ok(s.company && s.system, JSON.stringify(s));
    assert.match(s.url, /^https?:\/\//);
    if (s.repository) assert.match(s.repository, /^https?:\/\//);
    const key = `${s.company}/${s.system}`;
    assert.ok(!seen.has(key), `duplicate ${key}`);
    seen.add(key);
  }
  const raw = readFileSync(new URL('../../data/adele.json', import.meta.url), 'utf8');
  assert.ok(raw.length < 200_000, 'the snapshot stays small');
});

test('adele adapter: searches the embedded snapshot without a network request', async () => {
  const net = fakeNet({});
  const items = await adele.search!(p('polaris'), makeCtx({}, net));
  assert.ok(items.some((i) => /polaris/i.test(i.title)), items.map((i) => i.title).join(', '));
  assert.match(items[0]!.attribution, /MIT license, snapshot of \d{4}-\d{2}-\d{2}/);
  assert.equal(net.calls.length, 0);
  assert.equal((await adele.search!(p('a', 3), makeCtx({}, net))).length <= 3, true);
  assert.deepEqual(await adele.search!(p('zzzz-no-system'), makeCtx({}, net)), []);
});

test('material 3 is also a design system entry, without a request', async () => {
  const net = fakeNet({});
  const items = await material3.search!(p('material design'), makeCtx({}, net));
  assert.equal(items.length, 1);
  assert.equal(items[0]!.kind, 'design-systems');
  assert.equal(items[0]!.url, 'https://m3.material.io');
  assert.equal(net.calls.length, 0);
  assert.deepEqual(await material3.search!(p('carbon'), makeCtx({}, net)), []);
});

test('llms.txt parser falls back to the first plain sentence when there is no summary line', () => {
  const doc = parseLlmsTxt(ANT, 'https://ant.design');
  assert.match(doc.summary ?? '', /^Ant Design is a React UI library/);
  assert.equal(doc.links.length, 1);
});

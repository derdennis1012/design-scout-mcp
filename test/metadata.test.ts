import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ADAPTERS, listSources } from '../src/registry.js';
import { EXCLUDED_SOURCES } from '../src/excluded.js';
import { loadConfig } from '../src/config.js';
import { fakeNet, makeCtx } from './helpers.js';

test('every adapter carries complete metadata for the generated docs', () => {
  const ids = new Set<string>();
  for (const a of ADAPTERS) {
    assert.ok(!ids.has(a.id), `duplicate id ${a.id}`);
    ids.add(a.id);
    assert.match(a.id, /^[a-z0-9][a-z0-9.-]*$/);
    assert.ok(a.name && a.kinds.length > 0, a.id);
    assert.ok(['keyless', 'key', 'token', 'oauth', 'link-only', 'external', 'unavailable'].includes(a.access), a.id);
    for (const field of ['accessNote', 'license', 'rateLimits'] as const) assert.ok(a[field].length > 10, `${a.id}.${field}`);
    for (const field of ['docs', 'terms'] as const) assert.match(a[field], /^https?:\/\//, `${a.id}.${field}`);
    for (const v of a.envVars) {
      assert.match(v.name, /^[A-Z][A-Z0-9_]+$/);
      assert.ok(v.description.length > 10, v.name);
    }
    if (a.access === 'key' || a.access === 'token' || a.access === 'oauth') {
      assert.ok(a.envVars.some((v) => v.secret), `${a.id} needs a secret variable`);
    }
    if (a.access === 'keyless') assert.ok(!a.envVars.some((v) => v.secret), `${a.id} is keyless but has a secret variable`);
  }
});

test('every environment variable in the metadata is read by the config, and every secret ends up in redaction', () => {
  const env: Record<string, string> = {};
  for (const a of ADAPTERS) for (const v of a.envVars) env[v.name] = v.secret ? `secret-value-for-${v.name}` : '1';
  const config = loadConfig(env as NodeJS.ProcessEnv);
  const values = Object.values(config).filter((v): v is string => typeof v === 'string');
  for (const a of ADAPTERS) {
    for (const v of a.envVars.filter((x) => x.secret)) assert.ok(values.includes(`secret-value-for-${v.name}`), `${v.name} is not loaded into the config, so it would not be redacted`);
  }
  const configured = ADAPTERS.filter((a) => a.envVars.length).map((a) => a.id);
  const states = new Map(listSources(makeCtx(env, fakeNet({}))).map((s) => [s.id, s.state]));
  for (const id of configured) assert.notEqual(states.get(id), 'disabled', `${id} is still disabled with all variables set (FIGMA needs only the token)`);
});

test('list_sources output carries access type, license, terms and rate limits', () => {
  for (const s of listSources(makeCtx({}, fakeNet({})))) {
    assert.ok(s.access && s.access_note && s.license && s.terms && s.rate_limits, s.id);
  }
});

test('the excluded sources have a reason and are not registered', () => {
  const names = EXCLUDED_SOURCES.map((e) => e.name);
  assert.deepEqual(names, ['unDraw', 'Storyset', 'Coolors', 'Cosmos', 'Savee', 'LottieFiles', 'GIPHY', 'Tailwind UI', 'Apple Human Interface Guidelines', 'UI Catalogue (Danil0v3s/ui-catalogue)', 'Flowscope', 'Inspo AI']);
  for (const e of EXCLUDED_SOURCES) assert.ok(e.reason.length > 20, e.name);
  for (const e of EXCLUDED_SOURCES) assert.ok(!ADAPTERS.some((a) => a.name.toLowerCase() === e.name.toLowerCase()));
});

test('docs/SOURCES.md mentions every registered source and every excluded one', () => {
  const doc = readFileSync(new URL('../../docs/SOURCES.md', import.meta.url), 'utf8');
  for (const a of ADAPTERS) assert.ok(doc.includes(`\`${a.id}\``), `${a.id} is missing in docs/SOURCES.md (run npm run docs:sources)`);
  for (const e of EXCLUDED_SOURCES) assert.ok(doc.includes(e.name), e.name);
});

test('workflows pin every action to a commit, the publish job is locked down', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const dir = new URL('../../.github/workflows/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.yml'));
  assert.ok(files.length >= 4);
  for (const file of files) {
    const text = readFileSync(new URL(file, dir), 'utf8');
    for (const m of text.matchAll(/^\s*-?\s*uses:\s*(\S+)(.*)$/gm)) {
      assert.match(m[1] as string, /@[0-9a-f]{40}$/, `${file}: ${m[1]} is not pinned to a commit`);
      assert.match(m[2] as string, /# v\d+\.\d+\.\d+/, `${file}: ${m[1]} lacks the version comment`);
    }
    for (const m of text.matchAll(/uses: actions\/checkout@\S+[^\n]*\n(\s+with:\n(?:\s+\S.*\n)*)?/g)) {
      assert.match(m[1] ?? '', /persist-credentials: false/, `${file}: checkout keeps credentials`);
    }
  }
  const release = readFileSync(new URL('release.yml', dir), 'utf8');
  const publish = release.slice(release.indexOf('npm-publish:'));
  assert.doesNotMatch(publish, /cache: npm/);
  assert.match(publish, /npm install -g npm@\d+\.\d+\.\d+\n/);
  assert.doesNotMatch(release, /npm@latest/);
  assert.match(publish, /npm ci --ignore-scripts/);
});

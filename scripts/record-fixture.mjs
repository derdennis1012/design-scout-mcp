#!/usr/bin/env node
/**
 * Records one real HTTP response as a test fixture, trimmed to a small size.
 *
 *   node scripts/record-fixture.mjs <url> <fixture-name> [options]
 *
 * Options
 *   --limit-arrays N    keep at most N items of every JSON array (default 5)
 *   --limit-keys N      keep at most N keys of every JSON object with more keys (default: unlimited)
 *   --prefer field=re   in arrays of objects, keep items whose field matches the regex first
 *   --max-chars N       cut text responses (HTML, XML, SVG) after N characters (default 6000)
 *   --max-string N      shorten JSON strings longer than N characters (default 400)
 *   --method POST --body '{"a":1}'   record a POST
 *   --header 'Name: value'           extra request header (repeatable). Never record real keys.
 *   --drop key1,key2    remove these keys everywhere in the JSON (for example huge unused blocks)
 *
 * The request uses the honest user agent of the project. The fixture is written to test/fixtures/<name>
 * and test/fixtures/manifest.json (and the table in test/fixtures/README.md) is updated with the URL and date.
 * Only record sources whose terms allow a small sample for tests, and never one that needs a secret.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const UA = `design-scout-mcp/${pkg.version} (+https://github.com/derdennis1012/design-scout-mcp)`;

const args = process.argv.slice(2);
const positional = [];
const opts = { headers: [], prefer: [] };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a.startsWith('--')) {
    const key = a.slice(2);
    const value = args[++i];
    if (key === 'header') opts.headers.push(value);
    else if (key === 'prefer') opts.prefer.push(value);
    else opts[key] = value;
  } else positional.push(a);
}
const [url, name] = positional;
if (!url || !name) {
  console.error('usage: node scripts/record-fixture.mjs <url> <fixture-name> [options]');
  process.exit(2);
}

const limitArrays = Number(opts['limit-arrays'] ?? 5);
const limitKeys = opts['limit-keys'] ? Number(opts['limit-keys']) : Infinity;
const maxChars = Number(opts['max-chars'] ?? 6000);
const maxString = Number(opts['max-string'] ?? 400);
const drop = new Set((opts.drop ?? '').split(',').filter(Boolean));
const prefer = opts.prefer.map((p) => {
  const [field, ...re] = p.split('=');
  return { field, re: new RegExp(re.join('=')) };
});

function trim(value) {
  if (typeof value === 'string') return value.length > maxString ? value.slice(0, maxString) : value;
  if (Array.isArray(value)) {
    let items = value;
    if (prefer.length && items.some((x) => x && typeof x === 'object')) {
      const hits = items.filter((x) => prefer.some((p) => x && typeof x === 'object' && p.re.test(String(x[p.field]))));
      items = [...hits, ...items.filter((x) => !hits.includes(x))];
    }
    return items.slice(0, limitArrays).map(trim);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !drop.has(k))
        .slice(0, limitKeys)
        .map(([k, v]) => [k, trim(v)]),
    );
  }
  return value;
}

const headers = { 'user-agent': UA, accept: 'application/json, text/html;q=0.9, */*;q=0.5' };
for (const h of opts.headers) {
  const idx = h.indexOf(':');
  headers[h.slice(0, idx).trim().toLowerCase()] = h.slice(idx + 1).trim();
}
if (opts.body) headers['content-type'] ??= 'application/json';

const res = await fetch(url, { method: opts.method ?? 'GET', body: opts.body, headers, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
const text = await res.text();
console.error(`${res.status} ${url} (${text.length} bytes)`);
if (res.status < 200 || res.status >= 300) {
  console.error('not recording a non-2xx answer');
  process.exit(1);
}

let out;
try {
  out = JSON.stringify(trim(JSON.parse(text.replace(/^\)\]\}'\s*/, ''))), null, 2) + '\n';
} catch {
  out = text.length > maxChars ? text.slice(0, maxChars) : text;
}

const dir = join(root, 'test', 'fixtures');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, name), out);

const manifestPath = join(dir, 'manifest.json');
let manifest = {};
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch {
  /* first fixture */
}
manifest[name] = { url: opts.method === 'POST' ? `${url} (POST)` : url, recorded_at: new Date().toISOString().slice(0, 10), http_status: res.status, trimmed: out.length < text.length };
const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(manifestPath, JSON.stringify(sorted, null, 2) + '\n');

const readmePath = join(dir, 'README.md');
const readme = readFileSync(readmePath, 'utf8');
const table = ['| Fixture | Source URL | Recorded | Trimmed |', '| --- | --- | --- | --- |']
  .concat(Object.entries(sorted).map(([n, m]) => `| \`${n}\` | ${m.url} | ${m.recorded_at} | ${m.trimmed ? 'yes' : 'no'} |`))
  .join('\n');
const block = `<!-- recorded:start -->\n${table}\n<!-- recorded:end -->`;
writeFileSync(readmePath, readme.includes('<!-- recorded:start -->') ? readme.replace(/<!-- recorded:start -->[\s\S]*<!-- recorded:end -->/, block) : `${readme.trimEnd()}\n\n${block}\n`);
console.error(`wrote test/fixtures/${name}`);

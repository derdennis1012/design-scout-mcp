import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const root = join(here, '..', '..');
export const LIVE = process.env.DESIGN_SCOUT_LIVE === '1';

/** Starts the built server over stdio. Only the given env vars (plus PATH/HOME) reach it. */
export async function connect(env = {}, { logFetch = true, bin = join(root, 'dist', 'src', 'index.js'), cwd } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ds-e2e-'));
  const fetchLog = join(dir, 'fetch.jsonl');
  const childEnv = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...env };
  if (logFetch) {
    childEnv.DS_FETCH_LOG = fetchLog;
    childEnv.NODE_OPTIONS = `--import ${join(here, 'fetch-log.mjs')}`;
  }
  const transport = new StdioClientTransport({ command: process.execPath, args: [bin], env: childEnv, cwd, stderr: 'pipe' });
  let stderr = '';
  const client = new Client({ name: 'design-scout-e2e', version: '0' });
  await client.connect(transport);
  transport.stderr?.on('data', (d) => (stderr += String(d)));
  return {
    client,
    stderr: () => stderr,
    /** Requests the server made so far: [{host, path, method, start, end, status}] */
    requests() {
      if (!existsSync(fetchLog)) return [];
      const open = new Map();
      const out = [];
      for (const line of readFileSync(fetchLog, 'utf8').split('\n').filter(Boolean)) {
        const e = JSON.parse(line);
        const key = `${e.method} ${e.host}${e.path}`;
        if (e.ev === 'start') {
          const r = { host: e.host, path: e.path, method: e.method, start: e.t };
          out.push(r);
          (open.get(key) ?? open.set(key, []).get(key)).push(r);
        } else {
          const r = open.get(key)?.shift();
          if (r) Object.assign(r, { end: e.t, status: e.status, error: e.error });
        }
      }
      return out;
    },
    async call(name, args = {}) {
      const started = performance.now();
      try {
        const res = await client.callTool({ name, arguments: args });
        const text = res.content?.map((c) => c.text ?? '').join('') ?? '';
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          data = undefined;
        }
        return { name, args, ms: Math.round(performance.now() - started), isError: Boolean(res.isError), text, chars: text.length, data };
      } catch (err) {
        return { name, args, ms: Math.round(performance.now() - started), isError: true, thrown: true, text: String(err?.message ?? err), chars: 0, data: undefined };
      }
    },
    close: () => client.close(),
  };
}

export function createReport() {
  const checks = [];
  const notes = [];
  return {
    checks,
    notes,
    check(id, ok, detail = '') {
      checks.push({ id, ok: Boolean(ok), detail });
      if (!ok) console.log(`FAIL  ${id}${detail ? `  -- ${detail}` : ''}`);
      return Boolean(ok);
    },
    note(line) {
      notes.push(line);
      console.log(`      ${line}`);
    },
    summary() {
      const failed = checks.filter((c) => !c.ok);
      console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
      return failed.length;
    },
  };
}

/** Rough token estimate for JSON text (about 3.5 characters per token). */
export const tokens = (chars) => Math.round(chars / 3.5);
export const OUTPUT_WARN_CHARS = 20_000;

export function allUrls(data) {
  const urls = [];
  const walk = (v) => {
    if (typeof v === 'string') {
      for (const m of v.matchAll(/[a-z][a-z0-9+.-]*:[^\s"'<>)]+/gi)) urls.push(m[0]);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(data);
  return urls;
}

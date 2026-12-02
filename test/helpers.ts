import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.js';
import { createHttp } from '../src/http.js';
import { baseStatus } from '../src/adapter.js';
import type { Adapter, Context, RemoteMcp } from '../src/types.js';

const here = dirname(fileURLToPath(import.meta.url));
// Compiled tests run from dist/test, fixtures stay in test/fixtures.
export function fixture(name: string): string {
  return readFileSync(join(here, '..', '..', 'test', 'fixtures', name), 'utf8');
}

export type Reply = { status?: number; body: string; headers?: Record<string, string> };
export type Route = Reply | ((url: string, init?: RequestInit) => Reply);

export interface FakeNet {
  fetchImpl: typeof fetch;
  calls: Array<{ url: string; headers: Record<string, string> }>;
}

export function fakeNet(routes: Record<string, Route>): FakeNet {
  const calls: FakeNet['calls'] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = Object.fromEntries(Object.entries((init?.headers as Record<string, string>) ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    calls.push({ url, headers });
    const key = Object.keys(routes).find((k) => url === k || url.startsWith(k));
    if (!key) return new Response('not found: ' + url, { status: 404 });
    const route = routes[key] as Route;
    const r = typeof route === 'function' ? route(url, init) : route;
    return new Response(r.body, { status: r.status ?? 200, headers: r.headers });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

export function fakeRemote(handlers: Record<string, (args: Record<string, unknown>) => { text: string; isError?: boolean }>, schemas: Record<string, { properties: Record<string, unknown>; required?: string[] }> = {}) {
  const log: Array<{ tool: string; args: Record<string, unknown> }> = [];
  let closed = 0;
  const remote: RemoteMcp = {
    async listTools() {
      return Object.keys(handlers).map((name) => ({ name, inputSchema: schemas[name] }));
    },
    async callTool(name, args) {
      log.push({ tool: name, args });
      const h = handlers[name];
      if (!h) return { isError: true, text: 'unknown tool' };
      return { isError: false, ...h(args) };
    },
    async close() {
      closed++;
    },
  };
  return { remote, log, closed: () => closed };
}

export function makeCtx(env: Record<string, string>, net: FakeNet, remote?: RemoteMcp): Context {
  return {
    config: loadConfig(env as NodeJS.ProcessEnv),
    userAgent: 'design-scout-mcp/test (+https://example.test)',
    http: createHttp({ userAgent: 'design-scout-mcp/test', fetchImpl: net.fetchImpl, sleep: async () => undefined }),
    resolveHost: async () => ['93.184.216.34'],
    openRemote: async () => {
      if (!remote) throw new Error('no remote configured');
      return remote;
    },
  };
}

/** A complete adapter for registry tests. Override any field. */
export function stubAdapter(id: string, over: Partial<Adapter> = {}): Adapter {
  const meta = {
    id,
    name: id,
    kinds: ['websites'] as Adapter['kinds'],
    access: 'keyless' as const,
    accessNote: 'test',
    envVars: [],
    docs: 'https://x.test',
    terms: 'https://x.test/terms',
    license: 'test',
    rateLimits: 'none',
    ...over,
  };
  return {
    ...meta,
    status: () => ({ ...baseStatus(meta), state: 'active' }),
    ...over,
  };
}

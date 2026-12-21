import { createRequire } from 'node:module';
import { loadConfig, loadMaxConcurrency } from './config.js';
import { createHttp } from './http.js';
import { connectRemote } from './remote.js';
import type { Context } from './types.js';

const require = createRequire(import.meta.url);

export function readVersion(): string {
  // Compiled file lives in dist/src, source in src: both are two levels below package.json.
  const pkg = require('../../package.json') as { version: string };
  return pkg.version;
}

export const REPO_URL = 'https://github.com/derdennis1012/design-scout-mcp';

export function createContext(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Context> = {}): Context {
  const version = readVersion();
  const userAgent = `design-scout-mcp/${version} (+${REPO_URL})`;
  return {
    config: loadConfig(env),
    userAgent,
    http: createHttp({ userAgent, maxConcurrency: loadMaxConcurrency(env) }),
    openRemote: connectRemote(version),
    ...overrides,
  };
}

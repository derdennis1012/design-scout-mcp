import { isAllowed, parseRobots, type RobotsRules } from './robots.js';
import { SourceError, type HttpClient, type RequestOpts } from './types.js';

export const CACHE_TTL_MS = 3 * 60 * 1000;
const CACHE_MAX_ENTRIES = 100;
const REQUEST_TIMEOUT_MS = 15_000;

export interface HttpOptions {
  userAgent: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

interface CacheEntry {
  expires: number;
  value: { status: number; text: string };
}

/**
 * HTTP helper. The cache keeps API responses in memory for a few minutes and nothing else:
 * no disk, no image bytes. Per-host throttling and robots.txt checks apply to opted-in sources.
 */
export function createHttp(options: HttpOptions): HttpClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const cache = new Map<string, CacheEntry>();
  const lastRequest = new Map<string, number>();
  const robots = new Map<string, { expires: number; rules: RobotsRules }>();

  async function throttle(host: string, minIntervalMs: number | undefined): Promise<void> {
    if (!minIntervalMs) return;
    const last = lastRequest.get(host);
    if (last !== undefined) {
      const wait = last + minIntervalMs - now();
      if (wait > 0) {
        // Reserve the slot first so parallel calls queue up instead of racing.
        lastRequest.set(host, last + minIntervalMs);
        await sleep(wait);
        return;
      }
    }
    lastRequest.set(host, now());
  }

  async function rawGet(url: string, headers: Record<string, string>): Promise<{ status: number; text: string }> {
    const res = await fetchImpl(url, {
      headers: { 'user-agent': options.userAgent, accept: 'application/json, text/html;q=0.9, */*;q=0.5', ...headers },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      redirect: 'follow',
    });
    return { status: res.status, text: await res.text() };
  }

  async function checkRobots(url: URL, minIntervalMs: number | undefined): Promise<void> {
    const origin = url.origin;
    let entry = robots.get(origin);
    if (!entry || entry.expires < now()) {
      await throttle(url.host, minIntervalMs);
      const res = await rawGet(`${origin}/robots.txt`, {});
      // A missing robots.txt means no restrictions; a server error is treated as "do not crawl".
      if (res.status >= 500) throw new SourceError(`robots.txt of ${url.host} is unavailable (HTTP ${res.status}); not fetching`);
      const rules = res.status === 200 ? parseRobots(res.text) : { rules: [], contentSignals: {} };
      entry = { expires: now() + CACHE_TTL_MS * 3, rules };
      robots.set(origin, entry);
    }
    if (!isAllowed(entry.rules, url.pathname + url.search)) {
      throw new SourceError(`robots.txt of ${url.host} disallows ${url.pathname}${url.search}; not fetching`);
    }
  }

  async function get(url: string, opts: RequestOpts = {}): Promise<{ status: number; text: string }> {
    const parsed = new URL(url);
    const headers = opts.headers ?? {};
    const key = url + '\n' + JSON.stringify(headers);
    const useCache = opts.cache !== false;
    if (useCache) {
      const hit = cache.get(key);
      if (hit && hit.expires > now()) return hit.value;
    }
    if (opts.respectRobots) await checkRobots(parsed, opts.minIntervalMs);
    await throttle(parsed.host, opts.minIntervalMs);
    let value: { status: number; text: string };
    try {
      value = await rawGet(url, headers);
    } catch (err) {
      throw new SourceError(`request to ${parsed.host} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (useCache && value.status >= 200 && value.status < 300) {
      if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
      cache.set(key, { expires: now() + CACHE_TTL_MS, value });
    }
    return value;
  }

  return {
    async getText(url, opts) {
      return get(url, opts);
    },
    async getJson<T>(url: string, opts?: RequestOpts): Promise<T> {
      const res = await get(url, opts);
      if (res.status < 200 || res.status >= 300) {
        throw new SourceError(`HTTP ${res.status} from ${new URL(url).host}: ${res.text.slice(0, 200)}`, res.status);
      }
      try {
        return JSON.parse(res.text) as T;
      } catch {
        throw new SourceError(`${new URL(url).host} returned a response that is not JSON`, res.status);
      }
    },
  };
}

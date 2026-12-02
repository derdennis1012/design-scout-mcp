import { createHash } from 'node:crypto';
import { isAllowed, parseRobots, type RobotsRules } from './robots.js';
import { SourceError, type HttpClient, type RequestOpts } from './types.js';

export const CACHE_TTL_MS = 3 * 60 * 1000;
export const ROBOTS_TTL_MS = 9 * 60 * 1000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 3;
const CACHE_MAX_ENTRIES = 100;
const REQUEST_TIMEOUT_MS = 15_000;

export interface HttpOptions {
  userAgent: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  maxBytes?: number;
}

type Reply = { status: number; text: string; signals?: Record<string, string> };

async function readLimited(res: Response, maxBytes: number, host: string): Promise<string> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new SourceError(`response from ${host} is larger than ${maxBytes} bytes; not reading it`);
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new SourceError(`response from ${host} is larger than ${maxBytes} bytes; stopped reading`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * HTTP helper. The cache keeps responses in memory for a few minutes and nothing else: no disk,
 * no image bytes. Redirects are followed by hand (max 3, same host only), so every hop passes the
 * robots.txt check and the per-host throttle again.
 */
export function createHttp(options: HttpOptions): HttpClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxBytes = options.maxBytes ?? MAX_RESPONSE_BYTES;
  const cache = new Map<string, { expires: number; value: Reply }>();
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

  /** One request, redirects are returned as they are. */
  async function once(url: URL, headers: Record<string, string>): Promise<{ status: number; location?: string; text: string }> {
    let res: Response;
    try {
      res = await fetchImpl(url.toString(), {
        headers: { 'user-agent': options.userAgent, accept: 'application/json, text/html;q=0.9, */*;q=0.5', ...headers },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        redirect: 'manual',
      });
    } catch (err) {
      throw new SourceError(`request to ${url.host} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    const location = res.status >= 300 && res.status < 400 ? (res.headers.get('location') ?? undefined) : undefined;
    if (location) {
      await res.body?.cancel().catch(() => undefined);
      return { status: res.status, location, text: '' };
    }
    try {
      return { status: res.status, text: await readLimited(res, maxBytes, url.host) };
    } catch (err) {
      if (err instanceof SourceError) throw err;
      throw new SourceError(`reading the response from ${url.host} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function checkRobots(url: URL, minIntervalMs: number | undefined): Promise<void> {
    let entry = robots.get(url.origin);
    if (!entry || entry.expires < now()) {
      const res = await follow(new URL(`${url.origin}/robots.txt`), {}, { minIntervalMs });
      // A missing robots.txt means no restrictions; a server error means we do not crawl.
      if (res.status >= 500) throw new SourceError(`robots.txt of ${url.host} is unavailable (HTTP ${res.status}); not fetching`);
      const rules = res.status === 200 ? parseRobots(res.text) : { rules: [], contentSignals: {} };
      entry = { expires: now() + ROBOTS_TTL_MS, rules };
      robots.set(url.origin, entry);
    }
    if (!isAllowed(entry.rules, url.pathname + url.search)) {
      throw new SourceError(`robots.txt of ${url.host} disallows ${url.pathname}${url.search}; not fetching`);
    }
  }

  async function follow(
    start: URL,
    headers: Record<string, string>,
    opts: { minIntervalMs?: number; respectRobots?: boolean },
  ): Promise<{ status: number; text: string }> {
    let url = start;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (opts.respectRobots) await checkRobots(url, opts.minIntervalMs);
      await throttle(url.host, opts.minIntervalMs);
      const res = await once(url, headers);
      if (!res.location) return res;
      let next: URL;
      try {
        next = new URL(res.location, url);
      } catch {
        throw new SourceError(`${url.host} sent an invalid redirect`);
      }
      if (next.host !== start.host || next.protocol !== 'https:') {
        throw new SourceError(`${start.host} redirected to ${next.host}; redirects to other hosts are not followed`);
      }
      url = next;
    }
    throw new SourceError(`${start.host} redirected more than ${MAX_REDIRECTS} times`);
  }

  async function get(url: string, opts: RequestOpts = {}): Promise<Reply> {
    const parsed = new URL(url);
    const headers = opts.headers ?? {};
    // The key is hashed so a token in the headers never sits in the map as readable text.
    const key = createHash('sha256').update(url + '\n' + JSON.stringify(headers)).digest('hex');
    const useCache = opts.cache !== false;
    if (useCache) {
      const hit = cache.get(key);
      if (hit && hit.expires > now()) return hit.value;
    }
    const res = await follow(parsed, headers, opts);
    const value: Reply = { ...res, signals: opts.respectRobots ? robots.get(parsed.origin)?.rules.contentSignals : undefined };
    if (useCache && res.status >= 200 && res.status < 300) {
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

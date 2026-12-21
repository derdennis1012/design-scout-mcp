import { createHash } from 'node:crypto';
import { Lru } from './lru.js';
import { isAllowed, parseRobots, type RobotsRules } from './robots.js';
import { TRANSIENT_HINT, isTransientStatus } from './util.js';
import { SourceError, type HttpClient, type RequestOpts } from './types.js';

export const CACHE_TTL_MS = 3 * 60 * 1000;
export const ROBOTS_TTL_MS = 9 * 60 * 1000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 3;
/** Upper bound for the per-request `maxBytes` override. Only endpoints that are known to be large use it. */
export const HARD_MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
export const DEFAULT_CACHE_TTL_MS = CACHE_TTL_MS;
const CACHE_MAX_ENTRIES = 100;
/** Upper bound for all cached response texts together (characters, close to bytes for JSON and HTML). */
export const CACHE_MAX_BYTES = 50 * 1024 * 1024;
/** Hosts remembered for the throttle and robots.txt. Old entries are dropped. */
const HOST_MAX_ENTRIES = 500;
const REQUEST_TIMEOUT_MS = 15_000;
/** Retries after the first attempt for transient upstream answers (429, 502, 503, 504, or a busy body). */
export const MAX_RETRIES = 2;
export const RETRY_BASE_MS = 500;
/** A Retry-After longer than this is not waited for; the error goes to the caller, who can decide. */
export const MAX_RETRY_WAIT_MS = 10_000;
/** Retry-After as milliseconds: delta-seconds or an HTTP date (RFC 9110). */
export function parseRetryAfterMs(value: string | undefined, nowMs: number): number | undefined {
  if (!value) return undefined;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Number(v) * 1000;
  const at = Date.parse(v);
  return Number.isNaN(at) ? undefined : Math.max(0, at - nowMs);
}


export interface HttpOptions {
  userAgent: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  maxBytes?: number;
  /** Cap for the response cache as a whole. Default 50 MB. */
  maxCacheBytes?: number;
  /** Random number in [0, 1) for the retry jitter. Tests inject a fixed value. */
  random?: () => number;
}

type Reply = { status: number; text: string; signals?: Record<string, string>; retryAfter?: string };
type RawReply = { status: number; location?: string; text: string; retryAfter?: string };
interface Init {
  method?: 'GET' | 'POST';
  body?: string;
}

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

function parseJsonReply<T>(res: Reply, url: string): T {
  const host = new URL(url).host;
  if (res.status < 200 || res.status >= 300) {
    const wait = res.status === 429 && res.retryAfter ? `; Retry-After: ${res.retryAfter}` : '';
    const transient = isTransientStatus(res.status);
    throw new SourceError(
      `HTTP ${res.status} from ${host}${wait}: ${res.text.slice(0, 200)}${transient ? ` ${TRANSIENT_HINT}` : ''}`,
      res.status,
      res.retryAfter,
      transient,
    );
  }
  try {
    return JSON.parse(res.text) as T;
  } catch {
    throw new SourceError(`${host} returned a response that is not JSON`, res.status);
  }
}

/** HTTP helper. The cache keeps responses in memory for a few minutes and nothing else: no disk,
 * no image bytes. Redirects are followed by hand (max 3, same host only), so every hop passes the
 * robots.txt check and the per-host throttle again.
 */
export function createHttp(options: HttpOptions): HttpClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxBytes = options.maxBytes ?? MAX_RESPONSE_BYTES;
  const maxCacheBytes = options.maxCacheBytes ?? CACHE_MAX_BYTES;
  const random = options.random ?? Math.random;
  const cache = new Map<string, { expires: number; value: Reply; size: number }>();
  let cacheBytes = 0;
  const lastRequest = new Lru<string, number>(HOST_MAX_ENTRIES);
  const robots = new Lru<string, { expires: number; rules: RobotsRules }>(HOST_MAX_ENTRIES);

  const queues = new Map<string, Promise<void>>();

  function dropFromCache(key: string): void {
    const old = cache.get(key);
    if (!old) return;
    cache.delete(key);
    cacheBytes -= old.size;
  }

  /** Requests to one host leave one after another, at least minIntervalMs apart, counted from the moment the previous one left. */
  async function throttle(host: string, minIntervalMs: number | undefined): Promise<void> {
    if (!minIntervalMs) return;
    const turn = (queues.get(host) ?? Promise.resolve()).then(async () => {
      const last = lastRequest.get(host);
      if (last !== undefined) {
        // A timer can fire a few ms early (Node schedules it from a cached loop time), so check the clock again.
        for (let tries = 0, wait = last + minIntervalMs - now(); wait > 0 && tries < 3; tries++, wait = last + minIntervalMs - now()) await sleep(wait);
      }
      lastRequest.set(host, now());
    });
    queues.set(host, turn);
    await turn;
    // Nobody queued behind this turn: forget the host's queue so the map does not grow with every host seen.
    if (queues.get(host) === turn) queues.delete(host);
  }

  /** One request, redirects are returned as they are. */
  async function once(url: URL, headers: Record<string, string>, limit: number, init: Init): Promise<RawReply> {
    let res: Response;
    try {
      res = await fetchImpl(url.toString(), {
        method: init.method ?? 'GET',
        body: init.body,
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
      return { status: res.status, text: await readLimited(res, limit, url.host), retryAfter: res.headers.get('retry-after') ?? undefined };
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
    opts: { minIntervalMs?: number; respectRobots?: boolean; maxBytes?: number },
    init: Init = {},
  ): Promise<RawReply> {
    const limit = opts.maxBytes ? Math.min(opts.maxBytes, HARD_MAX_RESPONSE_BYTES) : maxBytes;
    let url = start;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (opts.respectRobots) await checkRobots(url, opts.minIntervalMs);
      await throttle(url.host, opts.minIntervalMs);
      const res = await once(url, headers, limit, init);
      if (!res.location) return res;
      if (init.method === 'POST') throw new SourceError(`${url.host} answered a POST with a redirect; not following it`);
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

  /**
   * `follow` plus bounded retries for transient answers: 429/502/503/504 and bodies that opts.isBusy flags.
   * Waits for Retry-After when it is short, otherwise exponential backoff (500 ms, 1 s) plus jitter. After the last
   * retry the final reply is returned unchanged, so the caller reports it.
   */
  async function send(
    start: URL,
    headers: Record<string, string>,
    opts: RequestOpts,
    init: Init = {},
  ): Promise<{ res: RawReply; busy: boolean }> {
    for (let attempt = 0; ; attempt++) {
      const res = await follow(start, headers, opts, init);
      const busy = isTransientStatus(res.status) || (res.status >= 200 && res.status < 300 && Boolean(opts.isBusy?.(res.text)));
      if (!busy || attempt >= MAX_RETRIES) return { res, busy };
      const asked = parseRetryAfterMs(res.retryAfter, now());
      if (asked !== undefined && asked > MAX_RETRY_WAIT_MS) return { res, busy };
      const backoff = RETRY_BASE_MS * 2 ** attempt;
      await sleep(Math.max(asked ?? 0, backoff) + Math.floor(random() * 250));
    }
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
    const { res, busy } = await send(parsed, headers, opts);
    const value: Reply = { status: res.status, text: res.text, retryAfter: res.retryAfter, signals: opts.respectRobots ? robots.get(parsed.origin)?.rules.contentSignals : undefined };
    if (useCache && !busy && res.status >= 200 && res.status < 300) {
      const size = res.text.length;
      dropFromCache(key);
      if (size <= maxCacheBytes) {
        while (cache.size >= CACHE_MAX_ENTRIES || cacheBytes + size > maxCacheBytes) dropFromCache(cache.keys().next().value as string);
        cache.set(key, { expires: now() + (opts.cacheTtlMs ?? CACHE_TTL_MS), value, size });
        cacheBytes += size;
      }
    }
    return value;
  }

  return {
    async getText(url, opts) {
      return get(url, opts);
    },
    async getJson<T>(url: string, opts?: RequestOpts): Promise<T> {
      const res = await get(url, opts);
      return parseJsonReply<T>(res, url);
    },
    async postJson<T>(url: string, body: unknown, opts: RequestOpts = {}): Promise<T> {
      const parsed = new URL(url);
      const headers = { 'content-type': 'application/json', ...(opts.headers ?? {}) };
      const { res } = await send(parsed, headers, opts, { method: 'POST', body: JSON.stringify(body) });
      return parseJsonReply<T>({ status: res.status, text: res.text, retryAfter: res.retryAfter }, url);
    },
  };
}

import { SourceError, type Config, type InspirationItem, type ItemLicense } from './types.js';

const TRANSIENT_STATUS = new Set([429, 502, 503, 504]);

/** HTTP statuses that mean "busy right now, try again": rate limit and gateway errors. */
export function isTransientStatus(status: number): boolean {
  return TRANSIENT_STATUS.has(status);
}

export const TRANSIENT_HINT = 'The source is temporarily unavailable; try again in a minute.';

export function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function strArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim() !== '') : [];
}

export function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function truncate(text: string | undefined, max = 280): string | undefined {
  if (!text) return undefined;
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + '…' : flat;
}

export function withUtm(url: string): string {
  const u = new URL(url);
  u.searchParams.set('utm_source', 'design-scout-mcp');
  u.searchParams.set('utm_medium', 'referral');
  return u.toString();
}

/** "Date picker" and "date-pickers" both become "datepicker". */
export function normalizeName(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');
}

export function humanizeSlug(slug: string): string {
  const words = slug.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'");
}

/** Component names match when their normalized forms are equal, or one contains the other. */
export function matchSlugs(slugs: string[], query: string): string[] {
  const q = normalizeName(query);
  if (!q) return [];
  const exact = slugs.filter((s) => normalizeName(s) === q);
  if (exact.length) return exact;
  return slugs.filter((s) => {
    const n = normalizeName(s);
    return n.includes(q) || q.includes(n);
  });
}


/**
 * Evaluates the Content-Signal values a site published in robots.txt. This server only returns
 * titles, links and short metadata (reference use). It stops when the site does not allow search
 * or AI input, and returns the real values for the attribution line.
 */
export function evaluateContentSignals(host: string, signals: Record<string, string> | undefined): string {
  if (!signals || !Object.keys(signals).length) return '';
  for (const key of ['search', 'ai-input']) {
    if (signals[key] === 'no') {
      throw new SourceError(`${host} publishes Content-Signal ${key}=no; not using this source`);
    }
  }
  return `Content-Signal: ${Object.entries(signals).map(([k, v]) => `${k}=${v}`).join(', ')}`;
}

/** Schemes that must never be passed on. Free text such as "Login: step 1" is left alone. */
const NON_HTTP_SCHEME = /^(javascript|vbscript|data|file|blob|about|chrome|intent|ftp|ws|wss):/i;

function cleanUrl(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const v = value.trim();
  if (NON_HTTP_SCHEME.test(v)) return undefined;
  if (!/^https?:\/\//i.test(v)) return undefined;
  return v;
}

function cleanDeep(value: unknown): unknown {
  if (typeof value === 'string') return NON_HTTP_SCHEME.test(value.trim()) ? undefined : value;
  if (Array.isArray(value)) return value.map(cleanDeep).filter((v) => v !== undefined);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .map(([k, v]) => [k, cleanDeep(v)] as const)
        .filter(([, v]) => v !== undefined),
    );
  }
  return value;
}

const PUBLIC_DOMAIN_NAME = /^(cc0|public domain|pdm|cc-pdm)/i;

/** License of a Creative Commons style code as Openverse reports it ("by-nc", "cc0", "pdm") plus its version. */
export function ccLicense(code: string | undefined, version?: string, url?: string): ItemLicense {
  const c = (code ?? '').toLowerCase();
  if (!c) return { name: 'license not stated', commercial_use: 'unknown' };
  const publicDomain = c === 'cc0' || c === 'pdm';
  const name = c === 'cc0' ? `CC0${version ? ` ${version}` : ''}` : c === 'pdm' ? `Public Domain Mark${version ? ` ${version}` : ''}` : `CC ${c.toUpperCase()}${version ? ` ${version}` : ''}`;
  return {
    id: c,
    name,
    ...(url ? { url } : {}),
    commercial_use: !ccFlags(c).nonCommercial,
    attribution_required: !publicDomain,
  };
}

/** Validates the normalized license of an item: a name is required, URLs must be http(s). Returns undefined for nothing usable. */
export function sanitizeLicense(value: unknown): ItemLicense | undefined {
  const l = obj(value);
  const name = truncate(str(l.name), MAX_LICENSE_NAME);
  if (!name) return undefined;
  const id = truncate(str(l.id), 60);
  const url = cleanUrl(str(l.url));
  const commercial = l.commercial_use === true || l.commercial_use === false || l.commercial_use === 'unknown' ? l.commercial_use : undefined;
  return {
    ...(id ? { id } : {}),
    name,
    ...(url ? { url } : {}),
    ...(commercial !== undefined ? { commercial_use: commercial } : {}),
    ...(typeof l.attribution_required === 'boolean' ? { attribution_required: l.attribution_required } : {}),
  };
}

/** Derives a license from the source-specific `extra` fields that adapters have written so far (extra.license and friends). */
export function licenseFromExtra(extra: Record<string, unknown> | undefined): ItemLicense | undefined {
  if (!extra) return undefined;
  const name = str(extra.license) ?? str(extra.license_type);
  if (!name) return undefined;
  const flags = ccFlags(name);
  const publicDomain = PUBLIC_DOMAIN_NAME.test(name);
  const stated = typeof extra.commercial_use_ok === 'boolean' ? extra.commercial_use_ok : undefined;
  let commercial: boolean | 'unknown' = stated ?? (publicDomain ? true : 'unknown');
  if (flags.nonCommercial || extra.non_free === true) commercial = false;
  const url = cleanUrl(str(extra.license_url));
  return {
    name,
    ...(url ? { url } : {}),
    commercial_use: commercial,
    ...(typeof extra.attribution_required === 'boolean' ? { attribution_required: extra.attribution_required } : publicDomain ? { attribution_required: false } : {}),
  };
}

export const MAX_TITLE = 200;
const MAX_LICENSE_NAME = 200;
const MAX_TAGS = 20;
const MAX_TAG = 80;

/** Only http(s) URLs pass. Returns undefined for items without a usable page URL. */
export function sanitizeItem(item: InspirationItem): InspirationItem | undefined {
  const url = cleanUrl(item.url);
  if (!url) return undefined;
  return {
    ...item,
    title: truncate(item.title, MAX_TITLE) ?? '',
    tags: item.tags.slice(0, MAX_TAGS).map((t) => truncate(t, MAX_TAG) ?? '').filter(Boolean),
    url,
    image_url: cleanUrl(item.image_url),
    thumbnail_url: cleanUrl(item.thumbnail_url),
    license: sanitizeLicense(item.license) ?? licenseFromExtra(item.extra),
    extra: item.extra ? (cleanDeep(item.extra) as Record<string, unknown>) : undefined,
  };
}

/** Secrets shorter than this are not redacted: they are not credentials, and they would garble ordinary words. */
export const MIN_SECRET_LENGTH = 8;

/** Removes configured secrets (plain, URL-encoded and JSON-escaped) from text before it leaves the server. */
export function redactSecrets(text: string, config: Config): string {
  let out = text;
  for (const value of Object.values(config)) {
    if (typeof value !== 'string' || value.length < MIN_SECRET_LENGTH) continue;
    for (const form of new Set([value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)])) out = out.split(form).join('[redacted]');
  }
  return out;
}

/** Lowercase words of a query, at least two characters long. */
export function queryTokens(query: string): string[] {
  return query.toLowerCase().split(/[^a-z0-9À-ɏ]+/).filter((t) => t.length >= 2);
}

/** True when every query word appears somewhere in the haystack. */
export function matchesAll(haystack: string, tokens: string[]): boolean {
  const h = haystack.toLowerCase();
  return tokens.length > 0 && tokens.every((t) => h.includes(t));
}

/** Cheap deterministic relevance: query words found in the title (3), tags (2) and description (1). Zero without query words. */
export function relevanceScore(item: InspirationItem, tokens: string[]): number {
  if (!tokens.length) return 0;
  const title = item.title.toLowerCase();
  const tags = item.tags.join(' ').toLowerCase();
  const description = (item.description ?? '').toLowerCase();
  let score = 0;
  for (const t of tokens) {
    if (title.includes(t)) score += 3;
    if (tags.includes(t)) score += 2;
    if (description.includes(t)) score += 1;
  }
  return score;
}

/**
 * Key for "same page": lowercase host without www, no scheme, no fragment, no utm_* parameters, no trailing slash,
 * remaining parameters sorted. Undefined for text that is not a URL.
 */
export function canonicalUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return undefined;
  }
  const params = [...u.searchParams.entries()].filter(([k]) => !k.toLowerCase().startsWith('utm_')).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const query = params.length ? `?${params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}` : '';
  return `${u.host.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${query}`;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Removes HTML tags and decodes entities. For short metadata fields such as the Commons "Artist" value. */
export function stripHtml(html: string | undefined): string | undefined {
  if (!html) return undefined;
  const text = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e.startsWith('#x') || e.startsWith('#X')) return safeCodePoint(parseInt(e.slice(2), 16)) ?? m;
      if (e.startsWith('#')) return safeCodePoint(parseInt(e.slice(1), 10)) ?? m;
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
  return text || undefined;
}

function safeCodePoint(n: number): string | undefined {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : undefined;
}

/** Runs the given tasks one after another, even when they are started in parallel. */
export function createSerial(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>) => {
    const run = tail.then(task, task);
    tail = run.catch(() => undefined);
    return run;
  };
}

/** Parses a JSON text from a getText reply and checks the status. Throws SourceError otherwise. */
export function parseJsonReply<T = unknown>(
  res: { status: number; text: string; retryAfter?: string },
  host: string,
): T {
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
    // Some Google endpoints prefix JSON with )]}' as XSSI protection.
    return JSON.parse(res.text.replace(/^\)\]\}'\s*/, '')) as T;
  } catch {
    throw new SourceError(`${host} returned a response that is not JSON`, res.status);
  }
}

/** The SPDX-ish license code is non-commercial or no-derivatives (Creative Commons). */
export function ccFlags(license: string | undefined): { nonCommercial: boolean; noDerivatives: boolean } {
  const l = (license ?? '').toLowerCase();
  return { nonCommercial: /(^|[-\s])nc($|[-\s])/.test(l), noDerivatives: /(^|[-\s])nd($|[-\s])/.test(l) };
}

/** Returns the value only when it is an http(s) URL. For URLs that are written into attribution text. */
export function httpUrl(value: unknown): string | undefined {
  const v = str(value);
  return v && /^https?:\/\//i.test(v) ? v : undefined;
}

/** Returns the value unchanged when its JSON form fits, otherwise a note and the beginning of the JSON text. */
export function capJson(value: unknown, maxChars: number): unknown {
  const text = JSON.stringify(value) ?? '';
  return text.length <= maxChars ? value : { truncated: true, original_chars: text.length, text: text.slice(0, maxChars) };
}

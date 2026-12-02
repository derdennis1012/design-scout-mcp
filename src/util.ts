import { SourceError, type Config, type InspirationItem } from './types.js';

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

/** Only http(s) URLs pass. Returns undefined for items without a usable page URL. */
export function sanitizeItem(item: InspirationItem): InspirationItem | undefined {
  const url = cleanUrl(item.url);
  if (!url) return undefined;
  return {
    ...item,
    url,
    image_url: cleanUrl(item.image_url),
    thumbnail_url: cleanUrl(item.thumbnail_url),
    extra: item.extra ? (cleanDeep(item.extra) as Record<string, unknown>) : undefined,
  };
}

/** Removes configured secrets from text before it leaves the server. */
export function redactSecrets(text: string, config: Config): string {
  let out = text;
  for (const value of Object.values(config)) {
    if (typeof value === 'string' && value.length >= 4) out = out.split(value).join('[redacted]');
  }
  return out;
}

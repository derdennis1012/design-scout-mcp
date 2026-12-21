import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { evaluateContentSignals, httpUrl, obj, parseJsonReply, str, strArray } from '../util.js';
import { BRAND_NOTICE } from './iconify.js';

const API = 'https://api.svgl.app';
const SITE = 'https://svgl.app';
const MIN_INTERVAL_MS = 300;

/** SVGL gives either one URL or a {light, dark} pair for route and wordmark. */
function variants(value: unknown): { light?: string; dark?: string } {
  if (typeof value === 'string') return { light: httpUrl(value) };
  const o = obj(value);
  return { light: httpUrl(o.light), dark: httpUrl(o.dark) };
}

/** `category` is a string or a list of strings. */
function categories(value: unknown): string[] {
  return typeof value === 'string' ? [value] : strArray(value);
}

export function mapLogo(raw: unknown, signals = ''): InspirationItem | undefined {
  const r = obj(raw);
  const title = str(r.title);
  const route = variants(r.route);
  if (!title || !route.light) return undefined;
  const wordmark = variants(r.wordmark);
  const brandSite = httpUrl(r.url);
  const guidelines = httpUrl(r.brandUrl);
  const cats = categories(r.category);
  const id = typeof r.id === 'number' || typeof r.id === 'string' ? String(r.id) : undefined;
  return {
    source: 'svgl',
    kind: 'icons',
    id,
    title: `${title} (logo)`,
    url: brandSite ?? `${SITE}/?search=${encodeURIComponent(title)}`,
    image_url: route.light,
    thumbnail_url: route.light,
    attribution:
      `${title} logo via SVGL (${SITE}), whose repository is MIT licensed. The logo itself is a trademark of its owner: use it only to refer to the brand` +
      `${guidelines ? ` and follow its brand guidelines (${guidelines})` : ''}.` +
      (signals ? ` ${signals}.` : ''),
    tags: ['brand-logo', ...cats],
    extra: {
      license: 'MIT (SVGL repository); the logo is a trademark of its owner',
      brand_logo: true,
      brand_notice: BRAND_NOTICE,
      brand_guidelines_url: guidelines,
      brand_url: brandSite,
      dark_image_url: route.dark,
      wordmark_image_url: wordmark.light,
      wordmark_dark_image_url: wordmark.dark,
      categories: cats,
    },
  };
}

export const svgl: Adapter = {
  id: 'svgl',
  name: 'SVGL (brand and product logos)',
  kinds: ['icons'],
  access: 'keyless',
  accessNote:
    'Official public SVGL API (no key), about 900 brand and product logos with light and dark variants and wordmarks. The search runs on the server. Complements the brand sets of Iconify with multi-color official logos.',
  envVars: [],
  docs: 'https://svgl.app/docs/api',
  terms: 'https://github.com/pheralb/svgl/blob/main/LICENSE',
  license:
    'The SVGL repository is MIT licensed, but that does not grant any right to the brands. Every logo remains a trademark of its owner: results link the brand site and, where SVGL knows it, the brand guidelines, and carry a trademark notice. Only links to the SVG files are returned, nothing is downloaded.',
  rateLimits:
    'The API is free and needs no authentication; only an abuse rate limit exists and caching for a few minutes is recommended. robots.txt and Content-Signals are respected, at most one request per 300 ms, answers are cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const url = new URL(API);
    url.searchParams.set('search', params.query);
    url.searchParams.set('limit', String(Math.min(params.limit, 30)));
    const res = await ctx.http.getText(url.toString(), { respectRobots: true, minIntervalMs: MIN_INTERVAL_MS });
    const signals = evaluateContentSignals('api.svgl.app', res.signals);
    // No match is HTTP 404 with {"error": "... SVG not found"}; that is an empty result, not a failure.
    if (res.status === 404 && /not found/i.test(res.text)) return [];
    const body = parseJsonReply(res, 'api.svgl.app');
    if (!Array.isArray(body)) throw new SourceError('SVGL returned an unexpected answer (no list of logos)');
    return body
      .map((raw) => mapLogo(raw, signals))
      .filter((i): i is InspirationItem => Boolean(i))
      .slice(0, params.limit);
  },
};

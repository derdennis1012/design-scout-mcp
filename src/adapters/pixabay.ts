import { activeStatus, baseStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { obj, str } from '../util.js';

const API = 'https://pixabay.com/api/';
/** The Pixabay API documentation requires that requests are cached for 24 hours. In memory only. */
export const PIXABAY_CACHE_MS = 24 * 60 * 60 * 1000;

const COLORS: Record<string, string | undefined> = {
  black_and_white: 'grayscale',
  black: 'black',
  white: 'white',
  yellow: 'yellow',
  orange: 'orange',
  red: 'red',
  purple: 'lilac',
  magenta: 'pink',
  green: 'green',
  teal: 'turquoise',
  blue: 'blue',
};

export function mapPixabayHit(raw: unknown): InspirationItem | undefined {
  const h = obj(raw);
  const page = str(h.pageURL);
  if (!page || h.id === undefined) return undefined;
  const user = str(h.user) ?? 'unknown';
  const userId = h.user_id === undefined ? undefined : String(h.user_id);
  const profile = userId && str(h.user) ? `https://pixabay.com/users/${encodeURIComponent(user)}-${userId}/` : undefined;
  const tags = (str(h.tags) ?? '').split(',').map((t) => t.trim()).filter(Boolean);
  return {
    source: 'pixabay',
    kind: 'images',
    id: String(h.id),
    title: tags.slice(0, 3).join(', ') || `Pixabay image ${h.id}`,
    url: page,
    image_url: str(h.webformatURL),
    thumbnail_url: str(h.previewURL),
    attribution: `Image by ${user}${profile ? ` (${profile})` : ''} on Pixabay (https://pixabay.com). Pixabay Content License. The image URLs are for temporary display of search results only and expire after 24 hours: download an image from the page link before using it, do not hotlink it permanently.`,
    license: { id: 'pixabay', name: 'Pixabay Content License', url: 'https://pixabay.com/service/license-summary/', commercial_use: true, attribution_required: false },
    tags,
    extra: { type: str(h.type), user, user_url: profile, width: h.imageWidth, height: h.imageHeight, views: h.views, downloads: h.downloads, likes: h.likes },
  };
}

export const pixabay: Adapter = {
  id: 'pixabay',
  name: 'Pixabay',
  kinds: ['images'],
  access: 'key',
  accessNote: 'Official Pixabay API (free key). Responses are cached in memory for 24 hours as the API documentation requires.',
  envVars: [{ name: 'PIXABAY_API_KEY', description: 'Pixabay API key (free, photos, illustrations, vectors).', secret: true }],
  docs: 'https://pixabay.com/api/docs/',
  terms: 'https://pixabay.com/service/terms/',
  license:
    'Pixabay Content License. Result image URLs may only be hotlinked temporarily to show search results (they expire after 24 hours); download an image before using it. The 24-hour in-memory cache for this adapter is required by the API documentation and is never written to disk.',
  rateLimits: '100 requests per 60 seconds per key; requests must be cached for 24 hours (done in memory); no mass downloads.',
  status(ctx) {
    return ctx.config.pixabayApiKey
      ? activeStatus(this)
      : { ...baseStatus(this), state: 'disabled', reason: 'PIXABAY_API_KEY is not set.', setup: 'Create a free account, then copy your key from https://pixabay.com/api/docs/ and set PIXABAY_API_KEY.' };
  },
  async search(params, ctx) {
    const url = new URL(API);
    url.searchParams.set('key', ctx.config.pixabayApiKey as string);
    url.searchParams.set('q', params.query.slice(0, 100));
    url.searchParams.set('per_page', String(Math.min(Math.max(params.limit, 3), 200)));
    url.searchParams.set('safesearch', 'true');
    if (params.orientation === 'landscape') url.searchParams.set('orientation', 'horizontal');
    else if (params.orientation === 'portrait') url.searchParams.set('orientation', 'vertical');
    const color = params.color ? COLORS[params.color] : undefined;
    if (color) url.searchParams.set('colors', color);
    const body = obj(await ctx.http.getJson(url.toString(), { cacheTtlMs: PIXABAY_CACHE_MS }));
    if (!Array.isArray(body.hits)) throw new SourceError('Pixabay returned an unexpected answer (no hits list)');
    return body.hits.map(mapPixabayHit).filter((i): i is InspirationItem => Boolean(i)).slice(0, params.limit);
  },
};

import { baseStatus } from '../adapter.js';
import type { Adapter, Context, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { obj, str, strArray, truncate } from '../util.js';

/**
 * Dribbble's Terms of Service forbid scraping, so there is no search adapter.
 * Only a search deep link for the browser and the user's own shots via the official v2 API.
 */
export function dribbbleSearchLink(query: string): { url: string; note: string } {
  const term = query.trim();
  if (!term) throw new SourceError('query must not be empty');
  return {
    url: `https://dribbble.com/search/${encodeURIComponent(term)}`,
    note: 'Open this link in a browser. Dribbble results are not fetched by this server (the Dribbble Terms of Service forbid scraping).',
  };
}

export function mapShot(raw: unknown): InspirationItem {
  const s = obj(raw);
  const images = obj(s.images);
  return {
    source: 'dribbble',
    kind: 'images',
    id: s.id === undefined ? undefined : String(s.id),
    title: str(s.title) ?? 'Untitled shot',
    url: str(s.html_url) ?? 'https://dribbble.com',
    image_url: str(images.hidpi) ?? str(images.normal),
    thumbnail_url: str(images.teaser) ?? str(images.normal),
    attribution: 'Your own shot on Dribbble (https://dribbble.com), fetched with your access token.',
    tags: strArray(s.tags),
    description: truncate(str(s.description)?.replace(/<[^>]+>/g, ' ')),
    extra: { published_at: str(s.published_at), width: s.width, height: s.height },
  };
}

export async function dribbbleMyShots(limit: number, ctx: Context): Promise<InspirationItem[]> {
  const token = ctx.config.dribbbleAccessToken;
  if (!token) throw new SourceError('DRIBBBLE_ACCESS_TOKEN is not set.');
  const body = await ctx.http.getJson<unknown[]>(`https://api.dribbble.com/v2/user/shots?per_page=${Math.min(limit, 100)}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  return (Array.isArray(body) ? body : []).slice(0, limit).map(mapShot);
}

export const dribbble: Adapter = {
  id: 'dribbble',
  name: 'Dribbble',
  kinds: ['images'],
  access: 'link-only',
  accessNote: 'Search deep links only; own shots via official API v2 (token). No scraping.',
  envVars: [
    { name: 'DRIBBBLE_ACCESS_TOKEN', description: 'Dribbble API v2 token (scope public) for your own shots.', secret: true },
  ],
  terms: 'https://dribbble.com/terms',
  license: 'Dribbble search results are intentionally not fetched; only your own shots are read through the official API.',
  rateLimits: 'Official API v2 limits apply; one request per call.',
  docs: 'https://developer.dribbble.com/v2/',
  status(ctx) {
    return {
      ...baseStatus(this),
      state: 'link-only',
      reason: ctx.config.dribbbleAccessToken
        ? 'Not part of search_inspiration. Use dribbble_search_link to open a search in the browser and dribbble_my_shots for your own shots.'
        : 'Not part of search_inspiration. Use dribbble_search_link to open a search in the browser. dribbble_my_shots needs DRIBBBLE_ACCESS_TOKEN.',
    };
  },
};

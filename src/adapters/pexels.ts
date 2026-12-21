import { activeStatus, baseStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { httpUrl, obj, str, truncate } from '../util.js';

const API = 'https://api.pexels.com/v1/search';

/** Our color names to the names Pexels accepts. */
const COLORS: Record<string, string | undefined> = {
  black_and_white: undefined,
  black: 'black',
  white: 'white',
  yellow: 'yellow',
  orange: 'orange',
  red: 'red',
  purple: 'violet',
  magenta: 'pink',
  green: 'green',
  teal: 'turquoise',
  blue: 'blue',
};

export function mapPexelsPhoto(raw: unknown): InspirationItem | undefined {
  const p = obj(raw);
  const src = obj(p.src);
  const page = str(p.url);
  if (!page || p.id === undefined) return undefined;
  const photographer = str(p.photographer) ?? 'Unknown photographer';
  const profile = httpUrl(p.photographer_url);
  return {
    source: 'pexels',
    kind: 'images',
    id: String(p.id),
    title: str(p.alt) ?? 'Untitled photo',
    url: page,
    image_url: str(src.large) ?? str(src.original),
    thumbnail_url: str(src.medium) ?? str(src.small),
    attribution: `Photo by ${photographer}${profile ? ` (${profile})` : ''} on Pexels (https://www.pexels.com). Pexels License: free to use, credit appreciated and a link back to Pexels is required for API use.`,
    license: { id: 'pexels', name: 'Pexels License', url: 'https://www.pexels.com/license/', commercial_use: true, attribution_required: false },
    tags: [],
    description: truncate(str(p.alt)),
    extra: { photographer, photographer_url: profile, color: str(p.avg_color), width: p.width, height: p.height },
  };
}

export const pexels: Adapter = {
  id: 'pexels',
  name: 'Pexels',
  kinds: ['images'],
  access: 'key',
  accessNote: 'Official Pexels API (free key).',
  envVars: [{ name: 'PEXELS_API_KEY', description: 'Pexels API key (free, photos).', secret: true }],
  docs: 'https://www.pexels.com/api/documentation/',
  terms: 'https://www.pexels.com/api/terms/',
  license: 'Pexels License. The API terms require a visible link to Pexels and credit to the photographer; both are part of every result.',
  rateLimits: 'Default 200 requests per hour and 20,000 per month. Answers with 429 report Retry-After.',
  status(ctx) {
    return ctx.config.pexelsApiKey
      ? activeStatus(this)
      : { ...baseStatus(this), state: 'disabled', reason: 'PEXELS_API_KEY is not set.', setup: 'Request a free API key at https://www.pexels.com/api/ and set PEXELS_API_KEY.' };
  },
  async search(params, ctx) {
    const url = new URL(API);
    url.searchParams.set('query', params.query);
    url.searchParams.set('per_page', String(Math.min(params.limit, 80)));
    if (params.orientation) url.searchParams.set('orientation', params.orientation === 'squarish' ? 'square' : params.orientation);
    const color = params.color ? COLORS[params.color] : undefined;
    if (color) url.searchParams.set('color', color);
    const body = obj(await ctx.http.getJson(url.toString(), { headers: { authorization: ctx.config.pexelsApiKey as string } }));
    if (!Array.isArray(body.photos)) throw new SourceError('Pexels returned an unexpected answer (no photos list)');
    return body.photos.map(mapPexelsPhoto).filter((i): i is InspirationItem => Boolean(i));
  },
};

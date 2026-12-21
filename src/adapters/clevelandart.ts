import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { httpUrl, obj, str, strArray, truncate } from '../util.js';

const API = 'https://openaccess-api.clevelandart.org/api/artworks/';
const FIELDS = 'id,title,url,images,creators,creation_date,share_license_status,culture,type';
const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
const MAX_LIMIT = 40;

/**
 * Maps one artwork of the Cleveland Museum of Art Open Access API. Only items whose own
 * `share_license_status` is CC0 and that have an image are returned (https://openaccess-api.clevelandart.org/).
 */
export function mapArtwork(raw: unknown): InspirationItem | undefined {
  const r = obj(raw);
  const page = httpUrl(r.url);
  const images = obj(r.images);
  const web = httpUrl(obj(images.web).url);
  const print = httpUrl(obj(images.print).url);
  const id = typeof r.id === 'number' && Number.isInteger(r.id) ? String(r.id) : undefined;
  // The query flag already filters, but the license of every single item decides what this server returns.
  if (!page || !web || str(r.share_license_status) !== 'CC0') return undefined;
  const creators = Array.isArray(r.creators) ? r.creators.map(obj) : [];
  const artist = str(creators[0]?.name) ?? str(creators[0]?.description);
  const title = str(r.title) ?? 'Untitled';
  const date = str(r.creation_date);
  const culture = strArray(r.culture);
  const type = str(r.type);
  const size = obj(images.web);
  return {
    source: 'clevelandart',
    kind: 'images',
    id,
    title,
    url: page,
    image_url: print ?? web,
    thumbnail_url: web,
    attribution: `${artist ? `${artist}, ` : ''}${title}${date ? ` (${date})` : ''}. Cleveland Museum of Art, CC0 1.0 (${CC0}).`,
    tags: [...(type ? [type] : []), ...culture].slice(0, 8),
    description: truncate([type, date, ...culture].filter(Boolean).join(', ') || undefined),
    extra: {
      license: 'CC0 1.0',
      license_url: CC0,
      creator: artist,
      date,
      width: Number(size.width) || undefined,
      height: Number(size.height) || undefined,
      commercial_use_ok: true,
      derivatives_ok: true,
    },
  };
}

export const clevelandart: Adapter = {
  id: 'clevelandart',
  name: 'Cleveland Museum of Art (Open Access)',
  kinds: ['images'],
  access: 'keyless',
  accessNote:
    'Official Cleveland Museum of Art Open Access API, no key. The search is restricted to CC0 items that have an image, and every item is checked for share_license_status CC0 again. One request returns hits, license, image links and the page.',
  envVars: [],
  docs: 'https://openaccess-api.clevelandart.org/',
  terms: 'https://www.clevelandart.org/open-access',
  license:
    'Items with share_license_status CC0 are in the public domain (CC0 1.0, https://www.clevelandart.org/open-access). Only those with an image are returned; images are links to openaccess-cdn.clevelandart.org, nothing is downloaded or stored. Artist, title and the museum are part of the attribution.',
  rateLimits: 'No limit is published. One request per search, at most one per second, results cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const url = new URL(API);
    url.searchParams.set('q', params.query);
    // Flags without a value, as in the API documentation.
    url.search += '&cc0&has_image=1';
    url.searchParams.set('limit', String(Math.min(params.limit, MAX_LIMIT)));
    url.searchParams.set('fields', FIELDS);
    const body = obj(await ctx.http.getJson(url.toString(), { minIntervalMs: 1000 }));
    if (!Array.isArray(body.data)) throw new SourceError('Cleveland Museum of Art returned an unexpected answer (no data list)');
    return body.data
      .map(mapArtwork)
      .filter((i): i is InspirationItem => Boolean(i))
      .slice(0, params.limit);
  },
};

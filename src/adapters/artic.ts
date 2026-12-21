import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { obj, str, strArray, truncate } from '../util.js';

const API = 'https://api.artic.edu/api/v1/artworks/search';
const IIIF = 'https://www.artic.edu/iiif/2';
const PAGE = 'https://www.artic.edu/artworks';
const FIELDS = 'id,title,artist_display,date_display,image_id,is_public_domain,thumbnail,style_titles,classification_titles,api_link';
const MAX_LIMIT = 40;

/**
 * Maps one artwork of the Art Institute of Chicago API. Only public-domain works with an image are returned:
 * their data and images are CC0 (license_text in every API response, https://api.artic.edu/docs/).
 */
export function mapArtwork(raw: unknown): InspirationItem | undefined {
  const r = obj(raw);
  const id = typeof r.id === 'number' && Number.isInteger(r.id) ? String(r.id) : undefined;
  const imageId = str(r.image_id);
  // The IIIF id goes into a URL path, so anything but a UUID-like token is not trusted.
  if (!id || !imageId || !/^[0-9a-f-]{8,64}$/i.test(imageId) || r.is_public_domain !== true) return undefined;
  const artist = str(r.artist_display)?.split('\n')[0]?.trim();
  const title = str(r.title) ?? 'Untitled';
  const date = str(r.date_display);
  const thumb = obj(r.thumbnail);
  return {
    source: 'artic',
    kind: 'images',
    id,
    title,
    url: `${PAGE}/${id}`,
    image_url: `${IIIF}/${imageId}/full/843,/0/default.jpg`,
    thumbnail_url: `${IIIF}/${imageId}/full/400,/0/default.jpg`,
    attribution: `${artist ? `${artist}, ` : ''}${title}${date ? ` (${date})` : ''}. Art Institute of Chicago, public domain (CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/).`,
    tags: [...strArray(r.classification_titles), ...strArray(r.style_titles)].slice(0, 8),
    description: truncate(str(thumb.alt_text)),
    extra: {
      license: 'CC0 1.0',
      license_url: 'https://creativecommons.org/publicdomain/zero/1.0/',
      creator: artist,
      date,
      width: thumb.width,
      height: thumb.height,
      commercial_use_ok: true,
      derivatives_ok: true,
    },
  };
}

export const artic: Adapter = {
  id: 'artic',
  name: 'Art Institute of Chicago',
  kinds: ['images'],
  access: 'keyless',
  accessNote:
    'Official public API of the Art Institute of Chicago, no key. The search is restricted to public-domain works that have an image. The request carries an AIC-User-Agent header, as the API documentation asks.',
  envVars: [],
  docs: 'https://api.artic.edu/docs/',
  terms: 'https://www.artic.edu/terms',
  license:
    'Public-domain works: data and images are CC0 1.0 (license_text of every API response). Only public-domain works with an image are returned; images are IIIF links to artic.edu, nothing is downloaded or stored. Descriptions are CC BY 4.0 and are not returned.',
  rateLimits: 'Anonymous: 60 requests per minute. One request per search; results are cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const limit = Math.min(params.limit, MAX_LIMIT);
    const url = new URL(API);
    url.searchParams.set('q', params.query);
    // Both filters run on the server, so the page is not mostly empty after the public-domain check.
    url.searchParams.set('query[bool][filter][0][term][is_public_domain]', 'true');
    url.searchParams.set('query[bool][filter][1][exists][field]', 'image_id');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('fields', FIELDS);
    const body = obj(await ctx.http.getJson(url.toString(), { headers: { 'AIC-User-Agent': ctx.userAgent }, minIntervalMs: 1100 }));
    if (!Array.isArray(body.data)) throw new SourceError('Art Institute of Chicago returned an unexpected answer (no data list)');
    return body.data
      .map(mapArtwork)
      .filter((i): i is InspirationItem => Boolean(i))
      .slice(0, params.limit);
  },
};

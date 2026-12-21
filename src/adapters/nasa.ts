import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { httpUrl, obj, str, strArray, truncate } from '../util.js';

const API = 'https://images-api.nasa.gov/search';
const PAGE = 'https://images.nasa.gov/details/';
const GUIDELINES = 'https://www.nasa.gov/nasa-brand-center/images-and-media/';
const MAX_LIMIT = 100;

/** Picks the first link URL of a rendition, e.g. "~medium.jpg". The API lists renditions with a `rel` and a file suffix. */
function rendition(links: unknown[], suffix: string): string | undefined {
  for (const l of links) {
    const href = httpUrl(obj(l).href);
    if (href && href.includes(`~${suffix}.`)) return href;
  }
  return undefined;
}

/**
 * Maps one item of the NASA Image and Video Library search (collection+JSON). Items without an id or an image
 * rendition are dropped. Pictures credited to a non-NASA source get the tag "check rights"
 * (https://www.nasa.gov/nasa-brand-center/images-and-media/).
 */
export function mapNasaItem(raw: unknown): InspirationItem | undefined {
  const r = obj(raw);
  const data = obj(Array.isArray(r.data) ? r.data[0] : undefined);
  const id = str(data.nasa_id);
  if (!id || str(data.media_type) !== 'image') return undefined;
  const links = Array.isArray(r.links) ? r.links : [];
  const image = rendition(links, 'medium') ?? rendition(links, 'orig') ?? rendition(links, 'small');
  const thumb = rendition(links, 'thumb') ?? rendition(links, 'small') ?? image;
  if (!image) return undefined;
  const title = str(data.title) ?? 'Untitled';
  const center = str(data.center);
  const credit = str(data.secondary_creator);
  // The media guidelines cover NASA-produced imagery; a credit to someone else may be third-party copyrighted.
  const thirdParty = credit !== undefined && !/nasa/i.test(credit);
  const credits = [credit, center ? `NASA ${center}` : 'NASA'].filter((c): c is string => Boolean(c));
  const date = str(data.date_created)?.slice(0, 10);
  return {
    source: 'nasa',
    kind: 'images',
    id,
    title,
    url: `${PAGE}${encodeURIComponent(id)}`,
    image_url: image,
    thumbnail_url: thumb,
    attribution: `${title}. Credit: ${credits.join(', ')}. NASA Image and Video Library (${PAGE}${encodeURIComponent(id)}). Generally public domain under the NASA media usage guidelines (${GUIDELINES})${thirdParty ? '; the credit names a non-NASA source, check the rights before reuse' : ''}.`,
    tags: [...strArray(data.keywords).slice(0, 8), ...(thirdParty ? ['check rights'] : [])],
    description: truncate(str(data.description)),
    extra: {
      license: 'NASA media usage guidelines, generally public domain; check item credit',
      license_url: GUIDELINES,
      creator: credit,
      center,
      date,
      third_party_credit: thirdParty,
    },
  };
}

export const nasa: Adapter = {
  id: 'nasa',
  name: 'NASA Image and Video Library',
  kinds: ['images'],
  access: 'keyless',
  accessNote:
    'Official, documented NASA Image and Video Library API (images only), no key. robots.txt of images-api.nasa.gov does not exist (HTTP 404), the API is meant for programmatic use.',
  envVars: [],
  docs: 'https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf',
  terms: GUIDELINES,
  license:
    'NASA-produced imagery is generally not copyrighted and may be used without permission (NASA media usage guidelines). Some items carry third-party copyright, and the NASA logo and astronaut likenesses are restricted. Items credited to a non-NASA source get the tag "check rights". Images are links to images-assets.nasa.gov, nothing is downloaded or stored. The credit line and the NASA center are part of the attribution.',
  rateLimits: 'No limit is published. One request per search, at most one every half second, results cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const url = new URL(API);
    url.searchParams.set('q', params.query);
    url.searchParams.set('media_type', 'image');
    url.searchParams.set('page_size', String(Math.min(params.limit, MAX_LIMIT)));
    const body = obj(await ctx.http.getJson(url.toString(), { minIntervalMs: 500 }));
    const items = obj(body.collection).items;
    if (!Array.isArray(items)) throw new SourceError('NASA returned an unexpected answer (no collection.items list)');
    return items
      .map(mapNasaItem)
      .filter((i): i is InspirationItem => Boolean(i))
      .slice(0, params.limit);
  },
};

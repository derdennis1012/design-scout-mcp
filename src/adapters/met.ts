import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { httpUrl, obj, str, truncate } from '../util.js';

const SEARCH = 'https://collectionapi.metmuseum.org/public/collection/v1.1/search';
const OBJECT = 'https://collectionapi.metmuseum.org/public/collection/v1/objects';
const OPEN_ACCESS = 'https://www.metmuseum.org/about-the-met/policies-and-documents/open-access';
/** Parallel object lookups per round. The documented limit is 80 requests per second. */
const BATCH = 6;
/** Upper bound of object lookups for one search. The search flag isPublicDomain is not honored by v1.1, so many hits are filtered out. */
const MAX_LOOKUPS = 36;

/** Maps one object record. Only public-domain objects with an image are returned (Open Access, CC0). */
export function mapObject(raw: unknown): InspirationItem | undefined {
  const r = obj(raw);
  const id = typeof r.objectID === 'number' && Number.isInteger(r.objectID) ? String(r.objectID) : undefined;
  const image = httpUrl(r.primaryImageSmall);
  const page = httpUrl(r.objectURL);
  if (!id || !image || !page || r.isPublicDomain !== true) return undefined;
  const title = str(r.title) ?? 'Untitled';
  const artist = str(r.artistDisplayName);
  const date = str(r.objectDate);
  const credit = str(r.creditLine);
  const tags = [str(r.classification), str(r.objectName), str(r.department), str(r.culture)].filter((t): t is string => Boolean(t));
  return {
    source: 'met',
    kind: 'images',
    id,
    title,
    url: page,
    image_url: image,
    thumbnail_url: image,
    attribution: `${artist ? `${artist}, ` : ''}${title}${date ? ` (${date})` : ''}. The Metropolitan Museum of Art${credit ? `, ${credit}` : ''}. Public domain (CC0 1.0, Open Access: ${OPEN_ACCESS}).`,
    tags: [...new Set(tags)].slice(0, 8),
    description: truncate(str(r.medium)),
    extra: {
      license: 'CC0 1.0',
      license_url: 'https://creativecommons.org/publicdomain/zero/1.0/',
      creator: artist,
      date,
      credit_line: credit,
      commercial_use_ok: true,
      derivatives_ok: true,
    },
  };
}

export const met: Adapter = {
  id: 'met',
  name: 'The Metropolitan Museum of Art (Open Access)',
  kinds: ['images'],
  access: 'keyless',
  accessNote:
    'Official Met Collection API v1.1, no key. The search returns object ids only, so each hit costs one more request; public-domain objects with an image are kept. The retired /v1/search endpoint is not used.',
  envVars: [],
  docs: 'https://metmuseum.github.io/',
  terms: OPEN_ACCESS,
  license:
    'Public-domain objects are Open Access, CC0 1.0. Only objects with isPublicDomain=true and an image are returned; images are links to images.metmuseum.org, nothing is downloaded or stored. The credit line of the museum is part of the attribution.',
  rateLimits: 'Documented limit: 80 requests per second. One search makes one search request plus up to 36 object lookups, six at a time, and stops as soon as enough results are found. Cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const url = new URL(SEARCH);
    url.searchParams.set('q', params.query);
    url.searchParams.set('hasImages', 'true');
    url.searchParams.set('isPublicDomain', 'true');
    const body = obj(await ctx.http.getJson(url.toString()));
    // An empty result is {"total":0,"objectIDs":null}.
    if (body.objectIDs === null) return [];
    if (!Array.isArray(body.objectIDs)) throw new SourceError('The Met returned an unexpected answer (no objectIDs list)');
    const ids = body.objectIDs.filter((i): i is number => Number.isInteger(i) && (i as number) > 0).slice(0, MAX_LOOKUPS);
    const items: InspirationItem[] = [];
    for (let at = 0; at < ids.length && items.length < params.limit; at += BATCH) {
      const round = await Promise.all(
        ids.slice(at, at + BATCH).map(async (id) => {
          try {
            return mapObject(await ctx.http.getJson(`${OBJECT}/${id}`));
          } catch (err) {
            // The search index lists ids whose object record is gone (HTTP 404); that is not a failure of the source.
            if (err instanceof SourceError && err.status === 404) return undefined;
            throw err;
          }
        }),
      );
      items.push(...round.filter((i): i is InspirationItem => Boolean(i)));
    }
    return items.slice(0, params.limit);
  },
};

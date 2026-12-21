import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { httpUrl, obj, str, truncate } from '../util.js';

const SEARCH = 'https://data.rijksmuseum.nl/search/collection';
const RESOLVE = 'https://data.rijksmuseum.nl/';
const POLICY = 'https://www.rijksmuseum.nl/en/data/policy';
/** Resolves per round and per search. The service publishes no rate limit, so a search stays small. */
const BATCH = 4;
const MAX_LOOKUPS = 20;

// Getty AAT ids used by the Rijksmuseum Linked Art records.
const PRIMARY_NAME = 'http://vocab.getty.edu/aat/300404670';
const CREATOR_STATEMENT = 'http://vocab.getty.edu/aat/300435417';
const ENGLISH = 'http://vocab.getty.edu/aat/300388277';

/** Only these rights statements on the image allow free reuse. Anything else (InC, CC BY, ...) is dropped. */
const FREE_RIGHTS: Array<{ re: RegExp; label: string; url: string }> = [
  { re: /^https?:\/\/creativecommons\.org\/publicdomain\/mark\/1\.0\/?$/i, label: 'Public Domain Mark 1.0', url: 'https://creativecommons.org/publicdomain/mark/1.0/' },
  { re: /^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/i, label: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
];

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const hasClass = (node: Record<string, unknown>, id: string): boolean => list(node.classified_as).some((c) => obj(c).id === id);
const isEnglish = (node: Record<string, unknown>): boolean => list(node.language).some((l) => obj(l).id === ENGLISH);

/** Prefers the English entry of a list of Linked Art text nodes, then any entry. */
function preferEnglish(nodes: Array<Record<string, unknown>>): string | undefined {
  return str((nodes.find(isEnglish) ?? nodes[0])?.content);
}

/**
 * Maps one resolved Linked Art object (https://data.rijksmuseum.nl/docs/http). The record carries the title, the
 * creator statement and the image (a IIIF link with its own rights statement). The rights of the image decide: only
 * public-domain and CC0 images are returned.
 */
export function mapObject(raw: unknown): InspirationItem | undefined {
  const r = obj(raw);
  const idMatch = /^https:\/\/id\.rijksmuseum\.nl\/(\d+)$/.exec(str(r.id) ?? '');
  if (!idMatch) return undefined;
  const id = idMatch[1]!;

  let iiif: string | undefined;
  let rights: (typeof FREE_RIGHTS)[number] | undefined;
  let page: string | undefined;
  for (const s of list(r.subject_of)) {
    for (const d of list(obj(s).digitally_carried_by).map(obj)) {
      const point = httpUrl(obj(list(d.access_point)[0]).id);
      if (!point) continue;
      if (str(d.format) === 'text/html') {
        page ??= point;
        continue;
      }
      const statement = list(d.referred_to_by).map((x) => str(obj(x).content) ?? '');
      const found = FREE_RIGHTS.find((f) => statement.some((c) => f.re.test(c)));
      const base = /^(https:\/\/iiif\.micr\.io\/[A-Za-z0-9_-]+)\/full\//.exec(point)?.[1];
      if (found && base && !iiif) {
        iiif = base;
        rights = found;
      }
    }
  }
  if (!iiif || !rights) return undefined;

  const names = list(r.identified_by).map(obj).filter((n) => n.type === 'Name');
  const titles = names.filter((n) => hasClass(n, PRIMARY_NAME));
  const title = preferEnglish(titles.length ? titles : names) ?? 'Untitled';

  const parts = list(obj(r.produced_by).part).map(obj);
  const creators = [
    ...new Set(
      parts
        .map((p) => preferEnglish(list(p.referred_to_by).map(obj).filter((t) => hasClass(t, CREATOR_STATEMENT))))
        .filter((c): c is string => Boolean(c)),
    ),
  ];
  const creator = creators.join('; ') || undefined;
  const type = list(r.classified_as)
    .map((c) => list(obj(c).notation).map(obj).find((n) => n['@language'] === 'en'))
    .map((n) => str(n?.['@value']))
    .find(Boolean);

  const url = page ?? `https://id.rijksmuseum.nl/${id}`;
  return {
    source: 'rijksmuseum',
    kind: 'images',
    id,
    title,
    url,
    image_url: `${iiif}/full/1600,/0/default.jpg`,
    thumbnail_url: `${iiif}/full/640,/0/default.jpg`,
    attribution: `${creator ? `${creator}, ` : ''}${title}. Rijksmuseum, ${rights.label} (${rights.url}). Image: ${url}.`,
    tags: type ? [type] : [],
    description: truncate([type, creator].filter(Boolean).join(', ') || undefined),
    extra: {
      license: rights.label,
      license_url: rights.url,
      creator,
      commercial_use_ok: true,
      derivatives_ok: true,
    },
  };
}

export const rijksmuseum: Adapter = {
  id: 'rijksmuseum',
  name: 'Rijksmuseum (Linked Art search)',
  kinds: ['images'],
  access: 'keyless',
  accessNote:
    'Official Rijksmuseum Data Services (Linked Art search, then the Linked Data resolver), no key. The search matches titles and returns object ids only, so each hit costs one more request; objects whose image is public domain or CC0 are kept. The service does not allow browser requests (no CORS), so it is not part of the website search.',
  envVars: [],
  docs: 'https://data.rijksmuseum.nl/docs/',
  terms: POLICY,
  license:
    'The Rijksmuseum publishes data and public-domain images openly (Public Domain Mark or CC0, https://www.rijksmuseum.nl/en/data/policy). The rights statement of the image itself is read from every object: only Public Domain Mark 1.0 and CC0 images are returned, photographs that are still under copyright (rightsstatements.org InC) and CC BY items are dropped. Images are IIIF links to iiif.micr.io, nothing is downloaded or stored. Creator, title and the museum are part of the attribution; the policy asks to credit the Rijksmuseum.',
  rateLimits:
    'No limit is published. One search request plus at most 20 object lookups, four at a time, stopping as soon as enough results are found. Cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const url = new URL(SEARCH);
    url.searchParams.set('title', params.query);
    url.searchParams.set('imageAvailable', 'true');
    const body = obj(await ctx.http.getJson(url.toString(), { minIntervalMs: 500 }));
    if (!Array.isArray(body.orderedItems)) throw new SourceError('Rijksmuseum returned an unexpected answer (no orderedItems list)');
    const ids = body.orderedItems
      .map((i) => /^https:\/\/id\.rijksmuseum\.nl\/(\d+)$/.exec(str(obj(i).id) ?? '')?.[1])
      .filter((i): i is string => Boolean(i))
      .slice(0, MAX_LOOKUPS);
    const items: InspirationItem[] = [];
    for (let at = 0; at < ids.length && items.length < params.limit; at += BATCH) {
      const round = await Promise.all(
        ids.slice(at, at + BATCH).map(async (id) => {
          try {
            return mapObject(await ctx.http.getJson(`${RESOLVE}${id}`));
          } catch (err) {
            // A search hit can point to a record that is gone; that is not a failure of the source.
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

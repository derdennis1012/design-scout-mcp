import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { matchesAll, obj, queryTokens, str, strArray, truncate } from '../util.js';

const API = 'https://api.polyhaven.com/assets?t=all';
const PAGE = 'https://polyhaven.com/a';
const THUMB = 'https://cdn.polyhaven.com/asset_img/thumbs';
const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
// The whole catalog is one answer of about 2.5 MB (checked 2026-12-21), above the default 2 MB limit.
const MAX_BYTES = 4 * 1024 * 1024;

/** Asset type numbers of the Poly Haven API (https://api.polyhaven.com/types lists hdris, textures, models in this order). */
const TYPES: Record<number, { name: 'hdris' | 'textures' | 'models'; label: string }> = {
  0: { name: 'hdris', label: 'HDRI' },
  1: { name: 'textures', label: 'PBR texture' },
  2: { name: 'models', label: '3D model' },
};
export const POLYHAVEN_TYPES = ['hdris', 'textures', 'models'] as const;

interface Asset {
  item: InspirationItem;
  type: string;
  haystack: string;
  nameHit: string;
}

/** Maps one entry of the catalog map (keyed by asset id). Returns undefined for entries without a usable id or type. */
export function mapAsset(id: string, raw: unknown): Asset | undefined {
  const r = obj(raw);
  // The id goes into URL paths, so only slug characters are trusted.
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(id) || typeof r.type !== 'number') return undefined;
  const type = TYPES[r.type];
  if (!type) return undefined;
  const name = str(r.name) ?? id;
  const authors = Object.keys(obj(r.authors)).slice(0, 5);
  const tags = strArray(r.tags);
  const categories = strArray(r.categories);
  const description = str(r.description);
  return {
    type: type.name,
    haystack: [name, id, ...tags, ...categories, str(r.category), description].filter(Boolean).join(' '),
    nameHit: `${name} ${id}`,
    item: {
      source: 'polyhaven',
      kind: '3d-assets',
      id,
      title: name,
      url: `${PAGE}/${id}`,
      thumbnail_url: `${THUMB}/${id}.png?width=512`,
      attribution: `${authors.length ? `${authors.join(', ')}, ` : ''}${name}. Poly Haven (https://polyhaven.com), CC0 1.0 (${CC0}). No credit is required for the asset; the service is free and funded by donations.`,
      tags: [type.name, ...tags, ...categories].slice(0, 12),
      description: truncate(description),
      extra: {
        license: 'CC0 1.0',
        license_url: CC0,
        asset_type: type.name,
        asset_label: type.label,
        authors,
        max_resolution: Array.isArray(r.max_resolution) ? r.max_resolution.filter((n) => typeof n === 'number') : undefined,
        commercial_use_ok: true,
        derivatives_ok: true,
      },
    },
  };
}

export const polyhaven: Adapter = {
  id: 'polyhaven',
  name: 'Poly Haven',
  kinds: ['3d-assets'],
  access: 'keyless',
  accessNote:
    'Official Poly Haven public API, no key. The catalog (HDRIs, PBR textures and 3D models) comes in one answer and is filtered locally by name, tags and categories. The API terms ask for an identifying User-Agent, which every request carries, and for a visible credit, which is part of every attribution.',
  envVars: [],
  docs: 'https://github.com/Poly-Haven/Public-API',
  terms: 'https://github.com/Poly-Haven/Public-API/blob/master/ToS.md',
  license:
    'Every asset is CC0 1.0 (https://polyhaven.com/license), commercial use included. Results are metadata, a preview image link and the asset page; no asset files are downloaded or stored. The API terms ask that products showing live API content say where it comes from, so every result names Poly Haven and the authors.',
  rateLimits: 'No limit is published. One request fetches the catalog (about 2.5 MB), it is cached in memory for 3 minutes, so repeated searches do not call the API again.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const body = obj(await ctx.http.getJson(API, { maxBytes: MAX_BYTES, minIntervalMs: 1000 }));
    const entries = Object.entries(body);
    if (!entries.length) throw new SourceError('Poly Haven returned an unexpected answer (empty catalog)');
    const tokens = queryTokens(params.query);
    const only = params.category && (POLYHAVEN_TYPES as readonly string[]).includes(params.category) ? params.category : undefined;
    const hits = entries
      .map(([id, raw]) => mapAsset(id, raw))
      .filter((a): a is Asset => Boolean(a) && (!only || a!.type === only) && matchesAll(a!.haystack, tokens));
    // Assets whose name contains every word come first, then the rest in catalog order.
    const byName = (a: Asset) => (matchesAll(a.nameHit, tokens) ? 0 : 1);
    return hits
      .map((a, at) => ({ a, at }))
      .sort((x, y) => byName(x.a) - byName(y.a) || x.at - y.at)
      .slice(0, params.limit)
      .map(({ a }) => a.item);
  },
};

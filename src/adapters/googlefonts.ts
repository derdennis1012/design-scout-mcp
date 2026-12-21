import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { FONT_ID } from '../names.js';
import { evaluateContentSignals, obj, parseJsonReply, str, strArray } from '../util.js';
import { pickFonts } from './fontsource.js';

const METADATA = 'https://fonts.google.com/metadata/fonts';
/** The metadata file is about 2.7 MB. This endpoint alone may exceed the default 2 MB limit, up to 8 MB. */
export const GOOGLE_METADATA_MAX_BYTES = 8 * 1024 * 1024;

export function mapFamily(raw: unknown): InspirationItem | undefined {
  const f = obj(raw);
  const family = str(f.family);
  if (!family) return undefined;
  const designers = strArray(f.designers);
  const weights = Object.keys(obj(f.fonts)).filter((k) => /^\d+$/.test(k)).map(Number);
  const italic = Object.keys(obj(f.fonts)).some((k) => k.endsWith('i'));
  const category = str(f.category);
  const slug = family.toLowerCase().replace(/\s+/g, '-');
  return {
    source: 'googlefonts',
    kind: 'fonts',
    id: family,
    title: family,
    url: `https://fonts.google.com/specimen/${encodeURIComponent(family).replace(/%20/g, '+')}`,
    attribution: `${family}${designers.length ? ` by ${designers.join(', ')}` : ''}, via Google Fonts (https://fonts.google.com). Google Fonts are open source (mostly OFL-1.1); check the license on the specimen page. Metadata and link only.`,
    license: { id: 'open-source', name: 'Open source (mostly OFL-1.1)', url: 'https://fonts.google.com/knowledge/glossary/open_source', commercial_use: true },
    tags: [category, ...strArray(f.subsets).filter((s) => s !== 'menu')].filter((t): t is string => Boolean(t)),
    extra: {
      category,
      designers,
      subsets: strArray(f.subsets).filter((s) => s !== 'menu'),
      weights,
      italic,
      axes: Array.isArray(f.axes) ? f.axes.map((a) => str(obj(a).tag)).filter(Boolean) : [],
      date_added: str(f.dateAdded),
      popularity: typeof f.popularity === 'number' ? f.popularity : undefined,
      npm_alternative: FONT_ID.test(slug) ? `@fontsource/${slug}` : undefined,
    },
  };
}

export const googlefonts: Adapter = {
  id: 'googlefonts',
  name: 'Google Fonts',
  kinds: ['fonts'],
  access: 'keyless',
  accessNote:
    'Metadata file of the Google Fonts website (undocumented, may change without notice). If it fails, Fontsource lists the same fonts. 2.7 MB: the only endpoint with a raised size limit (8 MB).',
  envVars: [],
  docs: 'https://fonts.google.com/',
  terms: 'https://developers.google.com/fonts/faq',
  license: 'Google Fonts are open source (mostly OFL-1.1, some Apache-2.0 or UFL). The specimen link shows the license. Only metadata and links are returned.',
  rateLimits: 'Undocumented. One 2.7 MB request per search at most, cached in memory for 3 minutes; robots.txt respected.',
  status() {
    return activeStatus(this, 'Uses an undocumented endpoint. A failure here is reported per source; Fontsource covers the same fonts.');
  },
  async search(params, ctx) {
    const res = await ctx.http.getText(METADATA, { respectRobots: true, minIntervalMs: 1000, maxBytes: GOOGLE_METADATA_MAX_BYTES });
    const signals = evaluateContentSignals('fonts.google.com', res.signals);
    const body = obj(parseJsonReply(res, 'fonts.google.com'));
    const list = body.familyMetadataList;
    if (!Array.isArray(list)) throw new SourceError('fonts.google.com metadata has an unexpected shape (no familyMetadataList); the undocumented format may have changed. Use Fontsource instead.');
    return pickFonts(
      list.map(obj),
      params,
      (f) => `${str(f.family) ?? ''} ${str(f.category) ?? ''}`,
      (f) => str(f.category),
    )
      .map(mapFamily)
      .filter((i): i is InspirationItem => Boolean(i))
      .map((i) => (signals ? { ...i, attribution: `${i.attribution} ${signals}.` } : i))
      .slice(0, params.limit);
  },
};

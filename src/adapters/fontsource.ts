import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem, SearchParams } from '../types.js';
import { SourceError } from '../types.js';
import { FONT_ID } from '../names.js';
import { styleQuery } from '../font-styles.js';
import { matchesAll, obj, parseJsonReply, queryTokens, str, strArray } from '../util.js';

const LIST = 'https://api.fontsource.org/v1/fonts';

/** Maps the category names of the different sources ("Sans Serif", "sans-serif", "Sans") to one form. */
export function canonicalCategory(category: string): string {
  const c = category.toLowerCase().trim().replace(/[\s_]+/g, '-');
  if (c === 'sans' || c === 'sans-serif') return 'sans';
  if (c === 'mono' || c === 'monospace') return 'mono';
  if (c === 'script' || c === 'handwriting') return 'handwriting';
  return c;
}

export function categoryMatches(category: string | undefined, wanted: string | undefined): boolean {
  if (!wanted) return true;
  return canonicalCategory(category ?? '') === canonicalCategory(wanted);
}

/**
 * Picks the fonts of a list for a query: by family name and category as typed, and only when that finds
 * nothing, by the category a style word stands for ("geometric sans" gives sans-serif fonts).
 */
export function pickFonts<T>(list: T[], params: { query: string; category?: string }, haystack: (f: T) => string, categoryOf: (f: T) => string | undefined): T[] {
  const tokens = queryTokens(params.query);
  const strict = list.filter((f) => matchesAll(haystack(f), tokens) && categoryMatches(categoryOf(f), params.category));
  if (strict.length) return strict;
  const style = styleQuery(params.query, params.category);
  if (!style) return [];
  const inCategory = list.filter((f) => categoryMatches(categoryOf(f), style.category));
  // Words left over ("elegant") narrow the list only while something is left; otherwise they are ignored.
  const named = inCategory.filter((f) => matchesAll(haystack(f), style.tokens));
  return style.tokens.length && named.length ? named : inCategory;
}

export function mapFont(raw: unknown): InspirationItem | undefined {
  const f = obj(raw);
  const id = str(f.id);
  const family = str(f.family);
  if (!id || !family || !FONT_ID.test(id)) return undefined;
  const license = str(f.license) ?? 'unknown';
  const weights = Array.isArray(f.weights) ? f.weights.filter((w): w is number => typeof w === 'number') : [];
  return {
    source: 'fontsource',
    kind: 'fonts',
    id,
    title: family,
    url: `https://fontsource.org/fonts/${id}`,
    attribution: `${family}, license ${license}. Listed by Fontsource (https://fontsource.org), which packages open-source fonts for npm.`,
    license: { id: license, name: license, commercial_use: license === 'unknown' ? 'unknown' : true },
    tags: [str(f.category), f.variable === true ? 'variable' : undefined, ...strArray(f.styles)].filter((t): t is string => Boolean(t)),
    extra: {
      category: str(f.category),
      license,
      subsets: strArray(f.subsets),
      weights,
      styles: strArray(f.styles),
      variable: f.variable === true,
      npm: `@fontsource/${id}`,
      install: `npm install @fontsource/${id}`,
      origin: str(f.type),
    },
  };
}

export const fontsource: Adapter = {
  id: 'fontsource',
  name: 'Fontsource',
  kinds: ['fonts'],
  access: 'keyless',
  accessNote: 'Fontsource public API (no key). 1,500+ open-source fonts, including all Google Fonts, installable from npm as @fontsource/<id>.',
  envVars: [],
  docs: 'https://fontsource.org/docs/api/introduction',
  terms: 'https://fontsource.org/docs/getting-started/introduction',
  license: 'Every font has its own license (mostly OFL-1.1, some Apache-2.0); it is part of each result. Only metadata and links are returned, never font files.',
  rateLimits: 'No documented limit. The font list (about 0.5 MB) is fetched once per search and cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params: SearchParams, ctx) {
    // The API only filters by exact family name, so the list is fetched and matched here.
    const res = await ctx.http.getText(LIST, {});
    const list = parseJsonReply<unknown[]>(res, 'api.fontsource.org');
    if (!Array.isArray(list)) throw new SourceError('api.fontsource.org returned an unexpected list');
    return pickFonts(
      list.map(obj),
      params,
      (f) => `${str(f.family) ?? ''} ${str(f.id) ?? ''} ${str(f.category) ?? ''}`,
      (f) => str(f.category),
    )
      .map(mapFont)
      .filter((i): i is InspirationItem => Boolean(i))
      .slice(0, params.limit);
  },
};

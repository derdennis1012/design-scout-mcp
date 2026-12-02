import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { styleQuery } from '../font-styles.js';
import { obj, parseJsonReply, str, truncate } from '../util.js';
import { categoryMatches } from './fontsource.js';

const API = 'https://api.fontshare.com/v2/fonts';

export function mapFontshare(raw: unknown): InspirationItem | undefined {
  const f = obj(raw);
  const name = str(f.name);
  const slug = str(f.slug);
  if (!name || !slug) return undefined;
  const designers = Array.isArray(f.designers) ? f.designers.map((d) => str(obj(d).name)).filter((d): d is string => Boolean(d)) : [];
  const license = str(f.license_type) ?? 'not stated';
  const styles = Array.isArray(f.styles) ? f.styles.length : undefined;
  const tags = Array.isArray(f.font_tags) ? f.font_tags.map((t) => str(obj(t).name)).filter((t): t is string => Boolean(t)) : [];
  return {
    source: 'fontshare',
    kind: 'fonts',
    id: slug,
    title: name,
    url: `https://www.fontshare.com/fonts/${slug}`,
    attribution: `${name}${designers.length ? ` by ${designers.join(', ')}` : ''}, via Fontshare by Indian Type Foundry (https://www.fontshare.com), license type "${license}". Read the license on the font page before use. Metadata and link only.`,
    tags: [str(f.category), ...tags].filter((t): t is string => Boolean(t)),
    description: truncate(str(f.story)),
    extra: { category: str(f.category), license_type: license, designers, styles_count: styles, script: str(f.script) },
  };
}

export const fontshare: Adapter = {
  id: 'fontshare',
  name: 'Fontshare',
  kinds: ['fonts'],
  access: 'keyless',
  accessNote: 'Fontshare public API (no key, gzip). Metadata and link only.',
  envVars: [],
  docs: 'https://www.fontshare.com/',
  terms: 'https://www.fontshare.com/terms',
  license: 'Fontshare fonts are free under the Indian Type Foundry Free Font License (license_type is returned per font); read it on the font page. No font files are returned.',
  rateLimits: 'Undocumented. One request per search with the query filtered by the server; cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const ask = async (q: string, category: string | undefined): Promise<InspirationItem[]> => {
      const url = new URL(API);
      if (q) url.searchParams.set('q', q);
      const res = await ctx.http.getText(url.toString(), {});
      const body = obj(parseJsonReply(res, 'api.fontshare.com'));
      if (!Array.isArray(body.fonts)) throw new SourceError('api.fontshare.com returned an unexpected answer (no fonts list)');
      return body.fonts
        .filter((raw) => categoryMatches(str(obj(raw).category), category))
        .map(mapFontshare)
        .filter((i): i is InspirationItem => Boolean(i));
    };
    const found = await ask(params.query, params.category);
    if (found.length) return found.slice(0, params.limit);
    // Nothing under that name: ask again without the style words ("geometric sans") and filter by their category.
    const style = styleQuery(params.query, params.category);
    if (!style) return [];
    const named = style.tokens.length ? await ask(style.tokens.join(' '), style.category) : [];
    return (named.length ? named : await ask('', style.category)).slice(0, params.limit);
  },
};

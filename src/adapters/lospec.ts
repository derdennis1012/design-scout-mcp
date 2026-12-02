import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { evaluateContentSignals, obj, parseJsonReply, str, strArray } from '../util.js';
import { parseHex, toHex } from '../palette.js';

const BASE = 'https://lospec.com/palette-list';

export function slugFor(query: string): string {
  return query.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function mapLospec(slug: string, raw: unknown, signals = ''): InspirationItem | undefined {
  const p = obj(raw);
  const name = str(p.name);
  const colors = strArray(p.colors)
    .map((c) => parseHex(c))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map(toHex);
  if (!name || !colors.length) return undefined;
  const author = str(p.author);
  return {
    source: 'lospec',
    kind: 'palettes',
    id: slug,
    title: name,
    url: `${BASE}/${slug}`,
    attribution: `Palette "${name}"${author ? ` by ${author}` : ''}, from the Lospec Palette List (https://lospec.com/palette-list). Check the palette page for the author's terms.${signals ? ` ${signals}.` : ''}`,
    tags: [`${colors.length} colors`],
    extra: { colors, author },
  };
}

export const lospec: Adapter = {
  id: 'lospec',
  name: 'Lospec Palette List',
  kinds: ['palettes'],
  access: 'keyless',
  accessNote:
    'Only the documented single-palette JSON (https://lospec.com/palette-list/<slug>.json). There is no search: the query is turned into a slug, so it finds a palette only when its name is known (for example "pico-8").',
  envVars: [],
  docs: 'https://lospec.com/palettes/api',
  terms: 'https://lospec.com/terms',
  license: 'Palettes are made by the Lospec community; the author is returned with a link to the palette page. Colors are not copyrightable as such, but check the palette page for terms.',
  rateLimits: 'One request per search, at most one per second; robots.txt respected. The undocumented /load endpoint is not used.',
  status() {
    return activeStatus(this, 'Get-by-name only: the query has to be the name of a palette.');
  },
  async search(params, ctx) {
    const slug = slugFor(params.query);
    if (!slug) return [];
    const res = await ctx.http.getText(`${BASE}/${slug}.json`, { respectRobots: true, minIntervalMs: 1000 });
    if (res.status === 404) return [];
    const signals = evaluateContentSignals('lospec.com', res.signals);
    const item = mapLospec(slug, parseJsonReply(res, 'lospec.com'), signals);
    return item ? [item] : [];
  },
};

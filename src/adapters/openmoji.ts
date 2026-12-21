import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { evaluateContentSignals, matchesAll, obj, parseJsonReply, queryTokens, str, truncate } from '../util.js';

const INDEX = 'https://cdn.jsdelivr.net/npm/openmoji@latest/data/openmoji.json';
const ASSET = 'https://cdn.jsdelivr.net/npm/openmoji@latest/color/svg';
const PAGE = 'https://openmoji.org/library';
const LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';
// The index is one file of about 2.2 MB (checked 2026-12-21), above the default 2 MB limit.
const MAX_BYTES = 4 * 1024 * 1024;

export const OPENMOJI_GROUPS = [
  'smileys-emotion',
  'people-body',
  'component',
  'animals-nature',
  'food-drink',
  'travel-places',
  'activities',
  'objects',
  'symbols',
  'flags',
  'extras-openmoji',
  'extras-unicode',
] as const;

interface Emoji {
  item: InspirationItem;
  group: string;
  haystack: string;
  nameHit: string;
}

/** Maps one entry of the index. Skin-tone variants are skipped: the base emoji stands for them. */
export function mapEmoji(raw: unknown): Emoji | undefined {
  const r = obj(raw);
  const hex = str(r.hexcode);
  // The hexcode goes into URL paths, so only code point groups are trusted.
  if (!hex || !/^[0-9A-F]{4,6}(?:-[0-9A-F]{4,6})*$/i.test(hex) || str(r.skintone)) return undefined;
  const name = str(r.annotation);
  if (!name) return undefined;
  const group = str(r.group) ?? 'unknown';
  const subgroup = str(r.subgroups);
  const author = str(r.openmoji_author);
  const tags = [...(str(r.tags) ?? '').split(','), ...(str(r.openmoji_tags) ?? '').split(',')].map((t) => t.trim()).filter(Boolean);
  const unique = [...new Set(tags)];
  const image = `${ASSET}/${hex.toUpperCase()}.svg`;
  return {
    group,
    haystack: [name, group, subgroup, str(r.emoji), ...unique].filter(Boolean).join(' '),
    nameHit: name,
    item: {
      source: 'openmoji',
      kind: 'emoji',
      id: hex.toUpperCase(),
      title: name,
      url: `${PAGE}/emoji-${hex.toUpperCase()}/`,
      image_url: image,
      thumbnail_url: image,
      attribution: `${name}${author ? ` designed by ${author}` : ''}. All emojis designed by OpenMoji, the open-source emoji and icon project (https://openmoji.org). License: CC BY-SA 4.0 (${LICENSE_URL}), ShareAlike: derivatives must use the same license.`,
      tags: ['share-alike', group, ...unique].slice(0, 12),
      description: truncate(subgroup ? `${group} / ${subgroup}` : group),
      extra: {
        license: 'CC BY-SA 4.0',
        license_url: LICENSE_URL,
        share_alike: true,
        attribution_required: true,
        emoji: str(r.emoji),
        hexcode: hex.toUpperCase(),
        group,
        subgroup,
        author,
        date: str(r.openmoji_date),
      },
    },
  };
}

export const openmoji: Adapter = {
  id: 'openmoji',
  name: 'OpenMoji (open-source emoji)',
  kinds: ['emoji'],
  access: 'keyless',
  accessNote:
    'Static OpenMoji index from the public jsDelivr npm CDN (no key). The index of about 4,500 entries is fetched once and filtered locally by name, tags and group; skin-tone variants are left out (the base emoji stands for them).',
  envVars: [],
  docs: 'https://github.com/hfg-gmuend/openmoji#readme',
  terms: 'https://github.com/hfg-gmuend/openmoji/blob/master/LICENSE.md',
  license:
    'OpenMoji graphics are CC BY-SA 4.0: credit "All emojis designed by OpenMoji, the open-source emoji and icon project" plus the license, and share adaptations under the same license (ShareAlike, flagged on every result). The designer of each emoji is named where the index states one. Results are links to the SVG and the OpenMoji page; nothing is downloaded.',
  rateLimits:
    'No limit applies to the static CDN files. The index is cached in memory for 3 minutes, so repeated searches do not fetch it again; robots.txt is respected.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const res = await ctx.http.getText(INDEX, { respectRobots: true, minIntervalMs: 500, maxBytes: MAX_BYTES });
    evaluateContentSignals('cdn.jsdelivr.net', res.signals);
    const body = parseJsonReply(res, 'cdn.jsdelivr.net');
    if (!Array.isArray(body) || !body.length) throw new SourceError('OpenMoji returned an unexpected answer (no emoji list)');
    const tokens = queryTokens(params.query);
    const only = params.category && (OPENMOJI_GROUPS as readonly string[]).includes(params.category) ? params.category : undefined;
    const hits = body
      .map(mapEmoji)
      .filter((e): e is Emoji => Boolean(e) && (!only || e!.group === only) && matchesAll(e!.haystack, tokens));
    // Emoji whose name contains every word come first, then the rest in index order.
    const byName = (e: Emoji) => (matchesAll(e.nameHit, tokens) ? 0 : 1);
    return hits
      .map((e, at) => ({ e, at }))
      .sort((x, y) => byName(x.e) - byName(y.e) || x.at - y.at)
      .slice(0, params.limit)
      .map(({ e }) => e.item);
  },
};

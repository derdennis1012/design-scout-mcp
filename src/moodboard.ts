import { findHexInText } from './palette.js';
import { THIRD_PARTY_NOTICE, dedupeKeys, fanOut, type SourceReport } from './registry.js';
import { queryTokens } from './util.js';
import type { Adapter, Context, InspirationItem, SearchParams } from './types.js';

export const MOODBOARD_KINDS = ['images', 'fonts', 'palettes', 'icons', 'screens'] as const;
export type MoodboardKind = (typeof MOODBOARD_KINDS)[number];

/** Upper bound for the JSON answer of design_brief_moodboard (characters). Items are dropped from the largest section until it fits. */
export const MOODBOARD_MAX_CHARS = 60_000;
export const MOODBOARD_MAX_TERMS = 4;
const DESCRIPTION_MAX = 200;

const STOP_WORDS = new Set(
  `a an and are as at be but by for from has have i in into is it its me my need needs of on or our so that the their them then there these this to us want we which while with within without would
  about above after also any app apps around been being both can could design designs do does each feel feeling for get give had how just like look looking make more most much new not now one only other out over page pages please
  should some such than too under up use used using very was were what when where who why will you your site website`.split(/\s+/),
);

/** Search words of a brief: lowercase words without stop words and hex colors, in order, at most four. No language model involved. */
export function briefTerms(brief: string): string[] {
  const text = brief.replace(/#?\b[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi, ' ');
  const terms: string[] = [];
  for (const token of queryTokens(text)) {
    if (STOP_WORDS.has(token) || /^\d+$/.test(token) || terms.includes(token)) continue;
    terms.push(token);
    if (terms.length >= MOODBOARD_MAX_TERMS) break;
  }
  return terms;
}

export interface MoodboardArgs {
  brief: string;
  kinds?: MoodboardKind[];
  perKind?: number;
  /** Size cap in characters. Default MOODBOARD_MAX_CHARS; tests lower it. */
  maxChars?: number;
  /** Replaces the registered sources. For tests. */
  adapters?: Adapter[];
  license?: Pick<SearchParams, 'licenseFilter' | 'excludeNcNd' | 'allowUnknownLicense' | 'commercial'>;
}

export interface Moodboard {
  notice: string;
  brief: string;
  /** Search words derived from the brief. */
  terms: string[];
  /** Base color used for the computed palette, when the brief or an image carried one. */
  base_color?: string;
  sections: Partial<Record<MoodboardKind, InspirationItem[]>>;
  /** Per requested kind: report of every source that was asked. A failing source is listed here and never fails the call. */
  sources: Partial<Record<MoodboardKind, Record<string, SourceReport>>>;
  skipped: Array<{ kind: MoodboardKind; id: string; state: string; reason?: string }>;
  /** Duplicates dropped inside and across sections. */
  deduplicated: number;
  /** True when items were dropped to stay under the size cap. */
  truncated: boolean;
  max_chars: number;
  hint?: string;
}

/** Items keep source, url, attribution, license and tags; `extra` is dropped and long descriptions are shortened to bound the size. */
function slim(item: InspirationItem): InspirationItem {
  const rest: InspirationItem = { ...item };
  delete rest.extra;
  return rest.description && rest.description.length > DESCRIPTION_MAX ? { ...rest, description: `${rest.description.slice(0, DESCRIPTION_MAX - 1)}…` } : rest;
}

function colorOf(item: InspirationItem | undefined): string | undefined {
  const c = item?.extra?.color;
  return typeof c === 'string' ? findHexInText(c) : undefined;
}

/** Brief to a combined result: one fan-out per kind, in parallel, through the same path (robots, rate limits, timeouts) as the single tools. */
export async function buildMoodboard(args: MoodboardArgs, ctx: Context): Promise<Moodboard> {
  const maxChars = args.maxChars ?? MOODBOARD_MAX_CHARS;
  const kinds = [...new Set(args.kinds?.length ? args.kinds : MOODBOARD_KINDS)];
  const perKind = Math.max(1, Math.min(args.perKind ?? 6, 12));
  const terms = briefTerms(args.brief);
  const words = terms.length ? terms : queryTokens(args.brief).slice(0, MOODBOARD_MAX_TERMS);
  const briefHex = findHexInText(args.brief);
  const query = (n: number) => words.slice(0, n).join(' ');
  const base = { limit: perKind };
  const lic = args.license ?? {};

  const run = (kind: MoodboardKind) => {
    switch (kind) {
      case 'images':
        return fanOut({ ...base, kind: 'images', query: query(3), ...lic }, ctx, undefined, args.adapters);
      case 'fonts':
        return fanOut({ ...base, kind: 'fonts', query: query(2), ...lic }, ctx, undefined, args.adapters);
      case 'icons':
        return fanOut({ ...base, kind: 'icons', query: query(2) }, ctx, undefined, args.adapters);
      case 'screens':
        return fanOut({ ...base, kind: 'screens', query: query(3) }, ctx, undefined, args.adapters);
      case 'palettes':
        return undefined;
    }
  };
  const started = new Map(kinds.map((k) => [k, run(k)]));
  const results = new Map<MoodboardKind, Awaited<ReturnType<typeof fanOut>>>();
  for (const [kind, pending] of started) if (pending) results.set(kind, await pending);

  let baseColor = briefHex;
  if (kinds.includes('palettes')) {
    // Without a color in the brief, the first photo color found stands in for it.
    baseColor ??= results.get('images')?.results.map(colorOf).find(Boolean);
    results.set('palettes', await fanOut({ ...base, kind: 'palettes', query: [query(2), baseColor].filter(Boolean).join(' ') }, ctx, undefined, args.adapters));
  }

  const sections: Moodboard['sections'] = {};
  const sources: Moodboard['sources'] = {};
  const skipped: Moodboard['skipped'] = [];
  const seen = new Set<string>();
  let deduplicated = 0;
  for (const kind of kinds) {
    const res = results.get(kind);
    if (!res) continue;
    deduplicated += res.deduplicated;
    const kept: InspirationItem[] = [];
    for (const item of res.results) {
      const keys = dedupeKeys(item);
      if (keys.some((k) => seen.has(k))) {
        deduplicated++;
        continue;
      }
      keys.forEach((k) => seen.add(k));
      kept.push(slim(item));
    }
    sections[kind] = kept;
    sources[kind] = res.sources;
    skipped.push(...res.skipped.map((s) => ({ kind, ...s })));
  }

  const board: Moodboard = {
    notice: THIRD_PARTY_NOTICE,
    brief: args.brief,
    terms: words,
    ...(baseColor ? { base_color: baseColor } : {}),
    sections,
    sources,
    skipped,
    deduplicated,
    truncated: false,
    max_chars: maxChars,
  };
  // Stay under the cap: drop the last item of the largest section until the answer fits.
  while (JSON.stringify(board).length > maxChars) {
    const largest = kinds.map((k) => sections[k] ?? []).sort((a, b) => b.length - a.length)[0];
    if (!largest?.length) break;
    largest.pop();
    board.truncated = true;
  }
  if (Object.values(sections).every((s) => !s?.length) && !Object.values(sources).some((r) => Object.values(r ?? {}).some((s) => !s.ok))) {
    board.hint = 'No source returned anything. Try a brief with concrete nouns, or add a hex color such as #3366ff for a computed palette.';
  }
  return board;
}

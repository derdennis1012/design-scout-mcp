import { queryTokens } from './util.js';

/**
 * Style words that agents use for fonts ("geometric sans", "coding font", "elegant didone"), mapped to the
 * category the sources know. Fontsource, Google Fonts and Fontshare only describe the family name and a
 * category, so a style word cannot be looked up; this small table is the whole mapping and comes from no
 * outside data. It is only used when no family name matches the query as typed.
 *
 * Categories: sans-serif, serif, monospace, display, handwriting.
 */
export const STYLE_CATEGORIES: Readonly<Record<string, string>> = {
  // sans-serif
  geometric: 'sans-serif',
  grotesk: 'sans-serif',
  grotesque: 'sans-serif',
  humanist: 'sans-serif',
  neutral: 'sans-serif',
  sans: 'sans-serif',
  // serif
  serif: 'serif',
  slab: 'serif',
  didone: 'serif',
  garalde: 'serif',
  transitional: 'serif',
  oldstyle: 'serif',
  // monospace
  mono: 'monospace',
  monospace: 'monospace',
  monospaced: 'monospace',
  coding: 'monospace',
  code: 'monospace',
  typewriter: 'monospace',
  // display
  display: 'display',
  decorative: 'display',
  headline: 'display',
  poster: 'display',
  // handwriting
  handwriting: 'handwriting',
  handwritten: 'handwriting',
  script: 'handwriting',
  cursive: 'handwriting',
  brush: 'handwriting',
  calligraphy: 'handwriting',
};

/** Words that say nothing about the style and are dropped. */
export const FILLER_WORDS: readonly string[] = ['font', 'fonts', 'typeface', 'typefaces', 'family', 'families'];

export interface StyleQuery {
  /** Words left after the style and filler words are removed. They still have to match the family name. */
  tokens: string[];
  category: string;
}

/** Splits a query into a category and the words that are left. Undefined when the query has no style word. */
export function styleQuery(query: string, explicitCategory?: string): StyleQuery | undefined {
  const words = queryTokens(query).filter((w) => !FILLER_WORDS.includes(w));
  const styles = words.filter((w) => w in STYLE_CATEGORIES);
  if (!styles.length) return undefined;
  // "sans serif" is one style, not a sans-serif and a serif word.
  const first = styles.includes('sans') ? 'sans' : (styles[0] as string);
  return { tokens: words.filter((w) => !(w in STYLE_CATEGORIES)), category: explicitCategory ?? (STYLE_CATEGORIES[first] as string) };
}

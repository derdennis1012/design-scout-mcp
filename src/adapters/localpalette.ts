import { activeStatus } from '../adapter.js';
import { SCHEMES, describeColor, findHexInText, scheme, type Scheme } from '../palette.js';
import type { Adapter, InspirationItem } from '../types.js';

const REFERENCE = 'https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html';

export function schemeItem(base: string, kind: Scheme): InspirationItem {
  const colors = scheme(base, kind);
  return {
    source: 'local-palettes',
    kind: 'palettes',
    id: `${kind}:${base}`,
    title: `${kind} scheme for ${base}`,
    url: REFERENCE,
    attribution: 'Computed locally by design-scout-mcp from the given color (HSL hue rotation and RGB mixing). No external service. The link explains the WCAG contrast thresholds.',
    tags: ['generated', kind],
    extra: { base, scheme: kind, colors, details: colors.map(describeColor) },
  };
}

export const localpalette: Adapter = {
  id: 'local-palettes',
  name: 'Local palette generator',
  kinds: ['palettes'],
  access: 'keyless',
  accessNote: 'Computes color schemes (analogous, complementary, triadic, tints, tones, shades) and WCAG contrast locally. Used when the query contains a hex color such as #3366ff. Also available as the generate_palette tool.',
  envVars: [],
  docs: 'https://github.com/derdennis1012/design-scout-mcp/blob/main/docs/SOURCES.md',
  terms: 'https://github.com/derdennis1012/design-scout-mcp/blob/main/LICENSE',
  license: 'Generated values, no third-party content. Replaces calls to The Color API.',
  rateLimits: 'No network requests.',
  status() {
    return activeStatus(this, 'Needs a hex color in the query, for example "#3366ff".');
  },
  async search(params) {
    const base = findHexInText(params.query);
    if (!base) return [];
    return SCHEMES.map((kind) => schemeItem(base, kind)).slice(0, params.limit);
  },
};

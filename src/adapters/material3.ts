import { baseStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { evaluateContentSignals, humanizeSlug, matchSlugs, matchesAll, queryTokens } from '../util.js';

const BASE = 'https://m3.material.io';
const MAX_COMPONENTS = 3;

/** Component slugs from the public sitemap (pages ending in /overview). */
export function parseSitemap(xml: string): string[] {
  const slugs = new Set<string>();
  for (const m of xml.matchAll(/<loc>https:\/\/m3\.material\.io\/components\/([a-z0-9-]+)\/overview<\/loc>/g)) {
    slugs.add(m[1] as string);
  }
  return [...slugs];
}

export const material3: Adapter = {
  id: 'material3',
  name: 'Material Design 3',
  kinds: ['components', 'design-systems'],
  access: 'keyless',
  accessNote: 'Link reference from the public sitemap (no key, robots.txt respected)',
  envVars: [],
  terms: 'https://m3.material.io',
  license: 'Links to the official guideline pages only; no page content is returned. Content-Signals are evaluated.',
  rateLimits: '1 request per second; the sitemap is fetched once per search.',
  docs: 'https://m3.material.io',
  status() {
    return {
      ...baseStatus(this),
      state: 'active',
      reason: 'Reference source: returns links to the official guideline pages, no page content.',
    };
  },
  async search(params, ctx) {
    if (params.kind === 'design-systems') {
      // The system itself, without a request: only when the query names it.
      if (!matchesAll('material design 3 m3 google', queryTokens(params.query))) return [];
      return [
        {
          source: 'material3',
          kind: 'design-systems',
          id: 'material3',
          title: 'Material Design 3',
          url: BASE,
          attribution: 'Material Design 3 documentation (https://m3.material.io), Google. Link only.',
          tags: ['design system', 'material'],
          description: 'Google\'s open-source design system: guidelines, components, styles and foundations.',
          extra: { components: `${BASE}/components`, styles: `${BASE}/styles`, foundations: `${BASE}/foundations` },
        },
      ];
    }
    const res = await ctx.http.getText(`${BASE}/sitemap.xml`, { respectRobots: true, minIntervalMs: 1000 });
    if (res.status !== 200) throw new SourceError(`m3.material.io returned HTTP ${res.status}`, res.status);
    const signals = evaluateContentSignals('m3.material.io', res.signals);
    return matchSlugs(parseSitemap(res.text), params.query)
      .slice(0, MAX_COMPONENTS)
      .map(
        (slug): InspirationItem => ({
          source: 'material3',
          kind: 'components',
          title: `Material Design 3: ${humanizeSlug(slug)}`,
          url: `${BASE}/components/${slug}/overview`,
          attribution: `Material Design 3 documentation (https://m3.material.io), Google. Link only.${signals ? ` ${signals}.` : ''}`,
          tags: ['design system', 'material'],
          extra: {
            guidelines: `${BASE}/components/${slug}/guidelines`,
            specs: `${BASE}/components/${slug}/specs`,
            accessibility: `${BASE}/components/${slug}/accessibility`,
          },
        }),
      )
      .slice(0, params.limit);
  },
};

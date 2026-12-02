import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { evaluateContentSignals, humanizeSlug, matchSlugs } from '../util.js';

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
  kinds: ['components'],
  access: 'Link reference from the public sitemap (no key, robots.txt respected)',
  env: [],
  docs: 'https://m3.material.io',
  status() {
    return {
      id: this.id,
      name: this.name,
      kinds: this.kinds,
      access: this.access,
      env: this.env,
      docs: this.docs,
      state: 'active',
      reason: 'Reference source: returns links to the official guideline pages, no page content.',
    };
  },
  async search(params, ctx) {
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

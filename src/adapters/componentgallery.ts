import { baseStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { decodeEntities, evaluateContentSignals, matchSlugs } from '../util.js';

const BASE = 'https://component.gallery';
const MIN_INTERVAL_MS = 1500;
const MAX_COMPONENTS = 2;

export function parseComponentIndex(html: string): string[] {
  const slugs = new Set<string>();
  for (const m of html.matchAll(/href="\/components\/([a-z0-9-]+)\/?"/g)) slugs.add(m[1] as string);
  return [...slugs];
}

/** Reads only the metadata attributes of the example list (name, link, design system, tech). */
export function parseExamples(html: string, slug: string, signals = ''): InspirationItem[] {
  const items: InspirationItem[] = [];
  for (const m of html.matchAll(/<li\b[^>]*\bdata-component-url="([^"]+)"[^>]*>/g)) {
    const tag = m[0];
    const attr = (name: string) => {
      const v = new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
      return v === undefined ? undefined : decodeEntities(v);
    };
    const url = attr('data-component-url');
    const name = attr('data-component-name') ?? slug;
    const system = attr('data-design-system-name');
    if (!url || !system) continue;
    const split = (v: string | undefined) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
    items.push({
      source: 'component.gallery',
      kind: 'components',
      title: `${system}: ${name}`,
      url,
      attribution: `Listed on The Component Gallery (${BASE}/components/${slug}/). Link to the documentation of ${system}; content stays with its owners.${signals ? ` ${signals}.` : ''}`,
      tags: [...split(attr('data-tech')), ...split(attr('data-features'))],
      extra: { design_system: system, component: name, gallery_page: `${BASE}/components/${slug}/` },
    });
  }
  return items;
}

export const componentgallery: Adapter = {
  id: 'component.gallery',
  name: 'The Component Gallery',
  kinds: ['components'],
  access: 'keyless',
  accessNote: 'HTML reference (no key; links and metadata only, robots.txt respected, throttled)',
  envVars: [],
  terms: 'https://component.gallery/about/',
  license: 'Only titles, links and short metadata of design system examples; the content stays with its owners.',
  rateLimits: '1 request per 1.5 s to the host, at most 2 component pages per search.',
  docs: 'https://component.gallery',
  status() {
    return {
      ...baseStatus(this),
      state: 'active',
      reason: 'Reference source: returns title, link and short metadata of design system examples, never their content.',
    };
  },
  async search(params, ctx) {
    const opts = { respectRobots: true, minIntervalMs: MIN_INTERVAL_MS };
    const index = await ctx.http.getText(`${BASE}/components/`, opts);
    if (index.status !== 200) throw new SourceError(`component.gallery returned HTTP ${index.status}`, index.status);
    const signals = evaluateContentSignals('component.gallery', index.signals);
    const slugs = matchSlugs(parseComponentIndex(index.text), params.query).slice(0, MAX_COMPONENTS);
    if (!slugs.length) return [];
    const out: InspirationItem[] = [];
    for (const slug of slugs) {
      const page = await ctx.http.getText(`${BASE}/components/${slug}/`, opts);
      if (page.status !== 200) throw new SourceError(`component.gallery returned HTTP ${page.status} for ${slug}`, page.status);
      out.push(...parseExamples(page.text, slug, signals));
    }
    return out.slice(0, params.limit);
  },
};

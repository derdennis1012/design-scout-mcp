import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { decodeEntities, normalizeName } from '../util.js';

const BASE = 'https://component.gallery';
const MIN_INTERVAL_MS = 1500;
const MAX_COMPONENTS = 2;

export function parseComponentIndex(html: string): string[] {
  const slugs = new Set<string>();
  for (const m of html.matchAll(/href="\/components\/([a-z0-9-]+)\/?"/g)) slugs.add(m[1] as string);
  return [...slugs];
}

export function matchSlugs(slugs: string[], query: string): string[] {
  const q = normalizeName(query);
  if (!q) return [];
  const exact = slugs.filter((s) => normalizeName(s) === q);
  if (exact.length) return exact;
  return slugs.filter((s) => {
    const n = normalizeName(s);
    return n.includes(q) || q.includes(n);
  });
}

/** Reads only the metadata attributes of the example list (name, link, design system, tech). */
export function parseExamples(html: string, slug: string): InspirationItem[] {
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
      attribution: `Listed on The Component Gallery (${BASE}/components/${slug}/). Link to the documentation of ${system}; content stays with its owners (Content-Signal: ai-train=no, use=reference).`,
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
  access: 'HTML reference (no key; links and metadata only, robots.txt respected, throttled)',
  env: [],
  docs: 'https://component.gallery',
  status() {
    return {
      id: this.id,
      name: this.name,
      kinds: this.kinds,
      access: this.access,
      env: this.env,
      docs: this.docs,
      state: 'active',
      reason: 'Reference source: returns title, link and short metadata of design system examples, never their content.',
    };
  },
  async search(params, ctx) {
    const opts = { respectRobots: true, minIntervalMs: MIN_INTERVAL_MS };
    const index = await ctx.http.getText(`${BASE}/components/`, opts);
    if (index.status !== 200) throw new SourceError(`component.gallery returned HTTP ${index.status}`, index.status);
    const slugs = matchSlugs(parseComponentIndex(index.text), params.query).slice(0, MAX_COMPONENTS);
    if (!slugs.length) return [];
    const out: InspirationItem[] = [];
    for (const slug of slugs) {
      const page = await ctx.http.getText(`${BASE}/components/${slug}/`, opts);
      if (page.status !== 200) throw new SourceError(`component.gallery returned HTTP ${page.status} for ${slug}`, page.status);
      out.push(...parseExamples(page.text, slug));
    }
    return out.slice(0, params.limit);
  },
};

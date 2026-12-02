import { baseStatus } from '../adapter.js';
import type { Adapter, InspirationItem, Kind } from '../types.js';
import { SourceError } from '../types.js';
import { decodeEntities, evaluateContentSignals, humanizeSlug } from '../util.js';

const BASE = 'https://land-book.com';
const MIN_INTERVAL_MS = 2000;

/** Category and section pages named in https://land-book.com/llms.txt. Never search or filter URLs. */
export const SECTIONS: Record<string, string[]> = {
  hero: ['hero', 'header', 'above the fold'],
  'value-proposition': ['value proposition', 'value prop'],
  features: ['feature', 'features'],
  'how-it-works': ['how it works', 'steps'],
  testimonial: ['testimonial', 'testimonials', 'review', 'reviews', 'social proof'],
  brands: ['brands', 'logos', 'logo cloud', 'clients'],
  stats: ['stats', 'statistics', 'numbers', 'metrics'],
  pricing: ['pricing', 'plans', 'price'],
  resources: ['resources', 'blog section'],
  faq: ['faq', 'questions'],
  'call-to-action': ['cta', 'call to action'],
  footer: ['footer'],
  'about-us': ['about us', 'about', 'team'],
  'case-study': ['case study', 'case studies'],
};

export const CATEGORIES: Record<string, string[]> = {
  'landing-page': ['landing page', 'landing', 'saas'],
  portfolio: ['portfolio'],
  ecommerce: ['ecommerce', 'e-commerce', 'shop', 'store'],
  blog: ['blog', 'editorial'],
};

export function resolvePath(query: string): { path: string; label: string } | undefined {
  const q = ` ${query.toLowerCase().replace(/[^a-z0-9- ]/g, ' ').replace(/\s+/g, ' ')} `;
  for (const [slug, words] of Object.entries(SECTIONS)) {
    if (words.some((w) => q.includes(` ${w} `))) return { path: `/sections/${slug}`, label: `${humanizeSlug(slug)} sections` };
  }
  for (const [slug, words] of Object.entries(CATEGORIES)) {
    if (words.some((w) => q.includes(` ${w} `))) return { path: `/design/${slug}`, label: `${humanizeSlug(slug)} designs` };
  }
  return undefined;
}

export function isChallenge(status: number, html: string): boolean {
  return status === 403 || status === 503 || /<title>\s*Just a moment/i.test(html);
}

/** Extracts gallery cards: anchors to /websites/<id-slug> that contain an image. */
export function parseCards(html: string): Array<{ href: string; image?: string; title: string }> {
  const cards: Array<{ href: string; image?: string; title: string }> = [];
  const seen = new Set<string>();
  const anchor = /<a\b[^>]*\bhref="(\/websites\/[^"?#]+)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(anchor)) {
    const href = m[1] as string;
    if (seen.has(href)) continue;
    const inner = m[2] ?? '';
    const img = /<img\b[^>]*>/i.exec(inner)?.[0];
    if (!img) continue;
    const src = /\b(?:data-src|src)="(https?:\/\/[^"]+)"/i.exec(img)?.[1];
    const alt = /\balt="([^"]*)"/i.exec(img)?.[1];
    const slug = href.split('/').pop() ?? '';
    const title = decodeEntities(alt?.trim() || humanizeSlug(slug.replace(/^\d+-/, '')));
    seen.add(href);
    cards.push({ href, image: src ? decodeEntities(src) : undefined, title });
  }
  return cards;
}

export const landbook: Adapter = {
  id: 'landbook',
  name: 'Land-book',
  kinds: ['websites', 'screens'],
  access: 'keyless',
  accessNote: 'HTML category and section pages only (opt-in, robots.txt respected, 1 request per 2 s)',
  envVars: [
    { name: 'DESIGN_SCOUT_ENABLE_LANDBOOK', description: 'Set to 1 to enable the Land-book adapter (category and section pages, robots.txt respected).', secret: false },
  ],
  terms: 'https://land-book.com/terms',
  license: 'Designs belong to the respective site owners and studios; title, link and thumbnail only. Opt-in.',
  rateLimits: '1 request per 2 s; bot challenges are reported, never bypassed.',
  experimental: 'Land-book sits behind a Cloudflare bot challenge that blocks most non-browser clients (HTTP 403). Expect errors; the challenge is reported and never bypassed. Use the website in a browser if this fails.',
  docs: 'https://land-book.com/llms.txt',
  status(ctx) {
    const base = baseStatus(this);
    return ctx.config.enableLandbook
      ? {
          ...base,
          state: 'active',
          reason:
            'Only category and section pages are read: the query must contain a section or category keyword such as "hero", "pricing" or "landing page", otherwise nothing is requested. Land-book serves a bot challenge to many non-browser clients; in that case the source reports an error and is not bypassed.',
        }
      : {
          ...base,
          state: 'disabled',
          reason: 'Opt-in. HTML source, off by default.',
          setup: 'Set DESIGN_SCOUT_ENABLE_LANDBOOK=1 to enable.',
        };
  },
  async search(params, ctx) {
    const target = resolvePath(params.query);
    // Land-book is only read through category and section pages, never through search or filter URLs.
    // A query without a matching keyword simply has no result here.
    if (!target) return [];
    const url = BASE + target.path;
    const res = await ctx.http.getText(url, { respectRobots: true, minIntervalMs: MIN_INTERVAL_MS });
    const signals = evaluateContentSignals('land-book.com', res.signals);
    if (isChallenge(res.status, res.text)) {
      throw new SourceError(
        `Land-book answered with a bot challenge (HTTP ${res.status}); this server does not try to bypass it. Open ${url} in a browser instead.`,
        res.status,
      );
    }
    if (res.status !== 200) throw new SourceError(`Land-book returned HTTP ${res.status} for ${target.path}`, res.status);
    const kind: Kind = target.path.startsWith('/sections/') ? 'screens' : 'websites';
    return parseCards(res.text)
      .slice(0, params.limit)
      .map(
        (c): InspirationItem => ({
          source: 'landbook',
          kind,
          title: c.title,
          url: BASE + c.href,
          image_url: c.image,
          thumbnail_url: c.image,
          attribution: `Via Land-book (https://land-book.com). Designs belong to the respective site owners and studios.${signals ? ` ${signals}.` : ''}`,
          tags: [target.label],
          platform: 'web',
        }),
      );
  },
};

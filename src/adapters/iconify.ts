import { activeStatus } from '../adapter.js';
import { SourceError, type Adapter, type Context, type InspirationItem } from '../types.js';
import { evaluateContentSignals, obj, parseJsonReply, str } from '../util.js';

const API = 'https://api.iconify.design';
const SITE = 'https://icon-sets.iconify.design';
const MIN_INTERVAL_MS = 300;
const ICON_ID = /^([a-z0-9]+(?:-[a-z0-9]+)*):([a-z0-9]+(?:[-_][a-z0-9]+)*)$/;

/** Icon sets that are logos of companies or products. Their marks are trademarks, whatever the file license says. */
const BRAND_SETS = new Set(['simple-icons', 'logos', 'cib', 'fa-brands', 'fa6-brands', 'fa7-brands', 'devicon', 'devicon-plain', 'skill-icons', 'vscode-icons', 'file-icons', 'brandico', 'entypo-social', 'mdi-brand']);
export const BRAND_NOTICE =
  'This set contains brand logos. The icon file license (for example CC0) does not grant rights to the trademark: use the logo only to refer to the brand and follow its brand guidelines.';

export function isBrandSet(prefix: string, category?: string): boolean {
  return BRAND_SETS.has(prefix) || /logo|brand/i.test(category ?? '') || /brands?$/.test(prefix);
}

interface Collection {
  name?: string;
  author?: { name?: string; url?: string };
  license?: { title?: string; spdx?: string; url?: string };
  category?: string;
}

export function describeCollection(prefix: string, raw: unknown): { setName: string; attribution: string; license: Record<string, string | undefined>; author?: string; brand: boolean } {
  const c = obj(raw) as Collection;
  const author = str(obj(c.author).name);
  const authorUrl = str(obj(c.author).url);
  const lic = obj(c.license);
  const licenseName = str(lic.spdx) ?? str(lic.title) ?? 'license not stated';
  const setName = str(c.name) ?? prefix;
  const brand = isBrandSet(prefix, str(c.category));
  const attribution =
    `Icon from ${setName}${author ? ` by ${author}${authorUrl ? ` (${authorUrl})` : ''}` : ''}, license ${licenseName}${str(lic.url) ? ` (${str(lic.url)})` : ''}. Served by Iconify (https://iconify.design).` +
    (brand ? ` Brand notice: ${BRAND_NOTICE}` : '');
  return { setName, attribution, license: { spdx: str(lic.spdx), title: str(lic.title), url: str(lic.url) }, author, brand };
}

export function mapIcon(id: string, collections: Record<string, unknown>, signals = ''): InspirationItem | undefined {
  const m = ICON_ID.exec(id);
  if (!m) return undefined;
  const [, prefix, name] = m as unknown as [string, string, string];
  const info = describeCollection(prefix, collections[prefix]);
  return {
    source: 'iconify',
    kind: 'icons',
    id,
    title: `${name.replace(/[-_]/g, ' ')} (${info.setName})`,
    url: `${SITE}/${prefix}/${name}/`,
    image_url: `${API}/${prefix}/${name}.svg`,
    thumbnail_url: `${API}/${prefix}/${name}.svg`,
    attribution: info.attribution + (signals ? ` ${signals}.` : ''),
    tags: [prefix, ...(info.brand ? ['brand-logo'] : [])],
    extra: { prefix, name, set: info.setName, license: info.license, author: info.author, brand_logo: info.brand, ...(info.brand ? { brand_notice: BRAND_NOTICE } : {}) },
  };
}

export const iconify: Adapter = {
  id: 'iconify',
  name: 'Iconify',
  kinds: ['icons'],
  access: 'keyless',
  accessNote: 'Public Iconify API (no key). Searches 200+ open-source icon sets: Lucide, Tabler, Heroicons, Phosphor, Simple Icons, Material Symbols and more.',
  envVars: [],
  docs: 'https://iconify.design/docs/api/',
  terms: 'https://iconify.design/docs/api/',
  license: 'Every set has its own license (MIT, ISC, Apache-2.0, CC BY, CC0 and others). License, author and link are part of every result. Brand logo sets (for example Simple Icons) carry an extra trademark notice.',
  rateLimits: 'No documented limit for normal use; robots.txt and Content-Signals respected, at most one request per 300 ms.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const url = new URL(`${API}/search`);
    url.searchParams.set('query', params.query);
    // The API returns at least 32 icons per request, the result is cut to the limit below.
    url.searchParams.set('limit', String(Math.max(32, Math.min(params.limit, 999))));
    if (params.prefixes?.length) {
      const prefixes = params.prefixes.filter((p) => /^[a-z0-9-]+$/.test(p));
      if (prefixes.length) url.searchParams.set('prefixes', prefixes.join(','));
    }
    const res = await ctx.http.getText(url.toString(), { respectRobots: true, minIntervalMs: MIN_INTERVAL_MS });
    const signals = evaluateContentSignals('api.iconify.design', res.signals);
    const body = obj(parseJsonReply(res, 'api.iconify.design'));
    const collections = obj(body.collections);
    const ids = Array.isArray(body.icons) ? body.icons.filter((i): i is string => typeof i === 'string') : [];
    return ids
      .map((id) => mapIcon(id, collections, signals))
      .filter((i): i is InspirationItem => Boolean(i))
      .slice(0, params.limit);
  },
};

/** Elements that can run code, load other content or animate attributes into something else. */
const FORBIDDEN_ELEMENTS = /<\s*(script|style|use|image|animate\w*|set|foreignObject|iframe|embed|object|link|meta|audio|video|handler)[\s/>]/i;
/** An href that is not a pure in-document reference, and url() that leaves the document. */
const EXTERNAL_REFERENCE = /\bhref\s*=\s*["']?\s*(?!#)|url\(\s*["']?\s*(?!#)|@import|javascript:|data:/i;

/**
 * The SVG itself is third-party content. It is returned only when it is plain drawing markup: no scripts,
 * event handlers, character references (they can hide any of the other patterns), style, use, image,
 * animation elements or references to other documents.
 */
export function checkSvg(svg: string): void {
  if (!/^\s*<svg[\s>]/i.test(svg)) throw new SourceError('the answer is not an SVG');
  if (/\son[a-z]+\s*=|&#/i.test(svg) || FORBIDDEN_ELEMENTS.test(svg) || EXTERNAL_REFERENCE.test(svg)) {
    throw new SourceError('the SVG contains active or external content (script, event handler, character reference, style, use, image, animation, foreignObject or an external link); not returning it');
  }
}

export interface IconSvg {
  id: string;
  svg: string;
  license: Record<string, string | undefined>;
  author?: string;
  attribution: string;
  brand_notice?: string;
  url: string;
}

/** Fetches the SVG of one icon (id "prefix:name", for example "lucide:arrow-right") with its license. */
export async function getIconSvg(id: string, ctx: Context): Promise<IconSvg> {
  const m = ICON_ID.exec(id.trim().toLowerCase());
  if (!m) throw new SourceError('icon id must look like "lucide:arrow-right" (set prefix, colon, icon name)');
  const [, prefix, name] = m as unknown as [string, string, string];
  const opts = { respectRobots: true, minIntervalMs: MIN_INTERVAL_MS };
  const svgRes = await ctx.http.getText(`${API}/${prefix}/${name}.svg`, opts);
  if (svgRes.status === 404) throw new SourceError(`icon ${prefix}:${name} does not exist on Iconify`, 404);
  if (svgRes.status !== 200) throw new SourceError(`Iconify returned HTTP ${svgRes.status}`, svgRes.status);
  evaluateContentSignals('api.iconify.design', svgRes.signals);
  checkSvg(svgRes.text);
  const infoRes = await ctx.http.getText(`${API}/collection?prefix=${prefix}&info=true`, { ...opts, maxBytes: 4 * 1024 * 1024 });
  const info = describeCollection(prefix, obj(parseJsonReply(infoRes, 'api.iconify.design')).info);
  return {
    id: `${prefix}:${name}`,
    svg: svgRes.text.trim(),
    license: info.license,
    author: info.author,
    attribution: info.attribution,
    ...(info.brand ? { brand_notice: BRAND_NOTICE } : {}),
    url: `${SITE}/${prefix}/${name}/`,
  };
}

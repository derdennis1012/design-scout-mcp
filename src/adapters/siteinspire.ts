import { baseStatus } from '../adapter.js';
import { callRemoteJson } from '../remote.js';
import { findList, firstImage, pickQueryProperty } from '../remote-map.js';
import type { Adapter, InspirationItem } from '../types.js';
import { obj, str, strArray, truncate } from '../util.js';

export const SITEINSPIRE_URL = 'https://www.siteinspire.com/api/mcp';
const ATTRIBUTION =
  'Via Siteinspire (https://www.siteinspire.com). Screenshots and descriptions are copyright Siteinspire and the credited studios.';

export function mapWebsite(raw: unknown): InspirationItem | undefined {
  const r = obj(raw);
  const page = str(r.url);
  const title = str(r.title) ?? str(r.name);
  if (!page || !title) return undefined;
  const categories = Array.isArray(r.categories)
    ? r.categories.map((c) => (typeof c === 'string' ? c : str(obj(c).name) ?? str(obj(c).title))).filter((c): c is string => Boolean(c))
    : strArray(r.tags);
  const image = firstImage(r);
  return {
    source: 'siteinspire',
    kind: 'websites',
    id: r.id === undefined ? undefined : String(r.id),
    title,
    url: page,
    image_url: image,
    thumbnail_url: image,
    attribution: ATTRIBUTION,
    tags: categories,
    platform: 'web',
    description: truncate(str(r.description)),
    extra: { live_site: str(r.websiteUrl) },
  };
}

export const siteinspire: Adapter = {
  id: 'siteinspire',
  name: 'Siteinspire',
  kinds: ['websites'],
  access: 'oauth',
  accessNote: 'Official remote MCP (free account, OAuth access token)',
  envVars: [
    { name: 'SITEINSPIRE_TOKEN', description: 'Siteinspire MCP OAuth access token (free account).', secret: true },
  ],
  terms: 'https://www.siteinspire.com/terms',
  license: 'Screenshots and descriptions are copyright Siteinspire and the credited studios; link and metadata only.',
  rateLimits: 'Per Siteinspire account; 15 s time budget per call.',
  docs: 'https://www.siteinspire.com/llms.txt',
  status(ctx) {
    const base = baseStatus(this);
    return ctx.config.siteinspireToken
      ? { ...base, state: 'active' }
      : {
          ...base,
          state: 'disabled',
          reason:
            'SITEINSPIRE_TOKEN is not set. Siteinspire MCP requires signing in with a free Siteinspire account (OAuth). The /api/ REST endpoints are disallowed in robots.txt for crawlers and are not used.',
          setup:
            'Set SITEINSPIRE_TOKEN to an OAuth access token of your free account, or add https://www.siteinspire.com/api/mcp to your MCP client directly and let it handle the sign-in.',
        };
  },
  async search(params, ctx) {
    const remote = await ctx.openRemote(SITEINSPIRE_URL, ctx.config.siteinspireToken as string);
    try {
      const prop = await pickQueryProperty(remote, 'search_sites');
      const body = await callRemoteJson(remote, 'search_sites', { [prop]: params.query });
      return findList(body)
        .map(mapWebsite)
        .filter((i): i is InspirationItem => Boolean(i))
        .slice(0, params.limit);
    } finally {
      await remote.close();
    }
  },
};

export { pickQueryProperty };

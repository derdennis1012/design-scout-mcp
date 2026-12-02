import { callRemoteJson } from '../remote.js';
import type { Adapter, InspirationItem, RemoteMcp } from '../types.js';
import { SourceError } from '../types.js';
import { obj, str, strArray, truncate } from '../util.js';

export const SITEINSPIRE_URL = 'https://www.siteinspire.com/api/mcp';
const ATTRIBUTION =
  'Via Siteinspire (https://www.siteinspire.com). Screenshots and descriptions are copyright Siteinspire and the credited studios.';

/**
 * Siteinspire documents the tool names but not their input or output schemas
 * (https://www.siteinspire.com/llms.txt). The input property is therefore read from the tool's
 * own inputSchema at runtime, and results are mapped defensively.
 */
export async function pickQueryProperty(remote: RemoteMcp, tool: string): Promise<string> {
  const tools = await remote.listTools();
  const schema = tools.find((t) => t.name === tool)?.inputSchema;
  if (!schema) throw new SourceError(`Siteinspire MCP does not offer the tool ${tool}`);
  const props = Object.keys(schema.properties ?? {});
  for (const candidate of ['query', 'q', 'search', 'text', 'term']) {
    if (props.includes(candidate)) return candidate;
  }
  const required = schema.required?.[0];
  if (required) return required;
  throw new SourceError(`could not find a text input in the schema of ${tool}`);
}

function findList(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  const o = obj(body);
  for (const key of ['websites', 'results', 'items', 'data', 'records', 'hits']) {
    const v = o[key];
    if (Array.isArray(v)) return v;
    const nested = obj(v);
    for (const inner of ['websites', 'items', 'results', 'hits']) {
      if (Array.isArray(nested[inner])) return nested[inner] as unknown[];
    }
  }
  return [];
}

function firstImage(r: Record<string, unknown>): string | undefined {
  for (const [key, value] of Object.entries(r)) {
    if (/image|screenshot|thumbnail|thumb|preview/i.test(key)) {
      const direct = str(value);
      if (direct?.startsWith('http')) return direct;
      const nested = obj(value);
      const nestedUrl = str(nested.url) ?? str(nested.src);
      if (nestedUrl?.startsWith('http')) return nestedUrl;
    }
  }
  return undefined;
}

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
  access: 'Official remote MCP (free account, OAuth access token)',
  env: ['SITEINSPIRE_TOKEN'],
  docs: 'https://www.siteinspire.com/llms.txt',
  status(ctx) {
    const base = { id: this.id, name: this.name, kinds: this.kinds, access: this.access, env: this.env, docs: this.docs };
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

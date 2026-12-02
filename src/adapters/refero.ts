import { baseStatus } from '../adapter.js';
import { callRemoteJson } from '../remote.js';
import type { Adapter, InspirationItem, Kind, SearchParams } from '../types.js';
import { SourceError } from '../types.js';
import { capJson, obj, str, strArray, truncate } from '../util.js';

export const REFERO_URL = 'https://api.refero.design/mcp';
const ATTRIBUTION = 'Via Refero (https://refero.design). Screenshots belong to the respective product owners.';

function records(body: unknown): Record<string, unknown>[] {
  const list = obj(body).records;
  return Array.isArray(list) ? list.map(obj) : [];
}

function siteName(r: Record<string, unknown>): string {
  const owner = obj(r.site ?? r.app);
  return str(owner.name) ?? str(owner.domain) ?? 'Unknown product';
}

export function mapScreen(raw: Record<string, unknown>): InspirationItem {
  const types = strArray(raw.page_types);
  const content = obj(raw.content);
  return {
    source: 'refero',
    kind: 'screens',
    id: str(raw.uuid),
    title: types.length ? `${siteName(raw)}: ${types.join(', ')}` : siteName(raw),
    url: str(raw.refero_url) ?? 'https://refero.design',
    image_url: str(raw.preview_url) ?? str(raw.thumbnail_url),
    thumbnail_url: str(raw.thumbnail_url),
    attribution: ATTRIBUTION,
    tags: [...types, ...strArray(raw.ux_patterns), ...strArray(raw.ui_elements)],
    platform: str(raw.platform),
    description: truncate(str(content.description)),
    extra: { original_page: str(raw.page_url), fonts: strArray(raw.fonts) },
  };
}

export function mapFlow(raw: Record<string, unknown>): InspirationItem {
  const steps = strArray(raw.steps);
  return {
    source: 'refero',
    kind: 'flows',
    id: raw.id === undefined ? undefined : String(raw.id),
    title: `${siteName(raw)}: ${str(raw.name) ?? 'Flow'}`,
    url: str(raw.refero_url) ?? 'https://refero.design',
    attribution: ATTRIBUTION,
    tags: steps.slice(0, 8),
    platform: str(raw.platform),
    description: truncate(str(raw.description)),
    extra: { screens_count: raw.screens_count, steps },
  };
}

export function mapSite(raw: Record<string, unknown>): InspirationItem {
  return {
    source: 'refero',
    kind: 'websites',
    id: raw.id === undefined ? undefined : String(raw.id),
    title: str(raw.name) ?? str(raw.domain) ?? 'Unknown site',
    url: str(raw.refero_url) ?? 'https://refero.design',
    image_url: str(raw.background_url),
    thumbnail_url: str(raw.background_url),
    attribution: ATTRIBUTION,
    tags: strArray(raw.categories),
    description: truncate(str(raw.description)),
    extra: { domain: str(raw.domain) },
  };
}

export function mapStyle(raw: Record<string, unknown>): InspirationItem {
  const site = obj(raw.site);
  const palette = Array.isArray(raw.palette) ? raw.palette.map((c) => str(obj(c).value)).filter(Boolean) : [];
  return {
    source: 'refero',
    kind: 'styles',
    id: str(raw.uuid),
    title: str(raw.name) ?? 'Style',
    url: str(site.url) ?? 'https://refero.design',
    thumbnail_url: str(raw.preview_url),
    attribution: ATTRIBUTION,
    tags: strArray(raw.fonts),
    description: truncate(str(raw.intent)),
    extra: { palette, fonts: strArray(raw.fonts) },
  };
}

const TOOL_BY_KIND: Partial<Record<Kind, { tool: string; map: (r: Record<string, unknown>) => InspirationItem; needsPlatform: boolean }>> = {
  screens: { tool: 'refero_search_screens', map: mapScreen, needsPlatform: true },
  flows: { tool: 'refero_search_flows', map: mapFlow, needsPlatform: true },
  websites: { tool: 'refero_search_sites', map: mapSite, needsPlatform: false },
  styles: { tool: 'refero_search_styles', map: mapStyle, needsPlatform: false },
};

/** Upper bound for the raw detail answer of get_item, in characters of JSON. */
const MAX_DETAIL_CHARS = 20_000;

export const refero: Adapter = {
  id: 'refero',
  name: 'Refero',
  kinds: ['screens', 'flows', 'websites', 'styles'],
  access: 'token',
  accessNote: 'Official remote MCP (paid plan, Bearer token)',
  envVars: [
    { name: 'REFERO_TOKEN', description: 'Refero MCP Bearer token (paid Refero plan).', secret: true },
  ],
  terms: 'https://refero.design/terms',
  license: 'Screenshots belong to the respective product owners; the Refero link is always returned.',
  rateLimits: 'Per Refero plan; 15 s time budget per call.',
  docs: 'https://doc.refero.design/mcp/getting-started.md',
  status(ctx) {
    const base = baseStatus(this);
    return ctx.config.referoToken
      ? { ...base, state: 'active' }
      : {
          ...base,
          state: 'disabled',
          reason: 'REFERO_TOKEN is not set. Refero MCP needs a paid Refero plan (Pro, Team or Lifetime).',
          setup: 'Create a token at https://refero.design/mcp and set REFERO_TOKEN.',
        };
  },
  async search(params: SearchParams, ctx) {
    const kinds: Kind[] = params.kind === 'any' ? ['screens', 'websites'] : [params.kind];
    const remote = await ctx.openRemote(REFERO_URL, ctx.config.referoToken as string);
    try {
      const out: InspirationItem[] = [];
      for (const kind of kinds) {
        const spec = TOOL_BY_KIND[kind];
        if (!spec) continue;
        const args: Record<string, unknown> = { query: params.query, response_format: 'json' };
        if (spec.needsPlatform) args.platform = params.platform ?? 'web';
        const body = await callRemoteJson(remote, spec.tool, args);
        out.push(...records(body).slice(0, params.limit).map(spec.map));
      }
      return out;
    } finally {
      await remote.close();
    }
  },
  async getItem(id, ctx, options) {
    const type = options?.type ?? 'screen';
    const call: Record<string, { tool: string; arg: string; map: (r: Record<string, unknown>) => InspirationItem }> = {
      screen: { tool: 'refero_get_screen', arg: 'screen_id', map: mapScreen },
      flow: { tool: 'refero_get_flow', arg: 'flow_id', map: mapFlow },
      style: { tool: 'refero_get_style', arg: 'style_id', map: mapStyle },
    };
    const spec = call[type];
    if (!spec) throw new SourceError(`unknown type "${type}" for refero, use screen, flow or style`);
    const valid = type === 'flow' ? /^\d{1,12}$/.test(id) : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    if (!valid) throw new SourceError(type === 'flow' ? 'a Refero flow id is a number' : `a Refero ${type} id is a UUID`);
    const remote = await ctx.openRemote(REFERO_URL, ctx.config.referoToken as string);
    try {
      const value = type === 'flow' ? Number(id) : id;
      const body = await callRemoteJson(remote, spec.tool, { [spec.arg]: value, response_format: 'json' });
      const mapped = spec.map(obj(body));
      return { ...mapped, extra: { ...mapped.extra, detail: capJson(body, MAX_DETAIL_CHARS) } };
    } finally {
      await remote.close();
    }
  },
};

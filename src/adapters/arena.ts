import { baseStatus } from '../adapter.js';
import type { Adapter, Context, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { SAFE_ID } from '../names.js';
import { obj, str, truncate } from '../util.js';

const API = 'https://api.are.na/v3';

function headers(ctx: Context): Record<string, string> {
  return ctx.config.arenaToken ? { authorization: `Bearer ${ctx.config.arenaToken}` } : {};
}

export function mapBlock(raw: unknown): InspirationItem | undefined {
  const b = obj(raw);
  const type = str(b.type);
  if (!type || b.base_type !== 'Block' || b.id === undefined) return undefined;
  const image = obj(b.image);
  const user = obj(b.user);
  const source = obj(b.source);
  const description = obj(b.description);
  const owner = str(user.name) ?? 'an Are.na user';
  const slug = str(user.slug);
  const imageUrl = str(obj(image.large).src) ?? str(image.src);
  return {
    source: 'arena',
    kind: 'images',
    id: String(b.id),
    title: str(b.title) ?? str(source.title) ?? `${type} block ${b.id}`,
    url: `https://www.are.na/block/${b.id}`,
    image_url: imageUrl,
    thumbnail_url: str(obj(image.small).src) ?? imageUrl,
    attribution: `Are.na block added by ${owner}${slug ? ` (https://www.are.na/${slug})` : ''}. The content belongs to its original creator${str(source.url) ? `, source: ${str(source.url)}` : ''}.`,
    // Are.na hosts what users save; the rights stay with the original creator, so nothing is assumed.
    license: { id: 'unspecified', name: 'Rights held by the original creator', commercial_use: 'unknown' },
    tags: [type],
    description: truncate(str(description.markdown)),
    extra: { original_source: str(source.url) },
  };
}

export const arena: Adapter = {
  id: 'arena',
  name: 'Are.na',
  kinds: ['images'],
  access: 'token',
  accessNote: 'Official API v3 (token; search needs an Are.na Premium account)',
  envVars: [
    { name: 'ARENA_TOKEN', description: 'Are.na personal access token (search needs Premium; public channels work without).', secret: true },
  ],
  terms: 'https://www.are.na/terms',
  license: 'Blocks belong to their original creators; the block owner and source URL are returned as attribution.',
  rateLimits: 'Are.na API limits depend on the plan; one request per call, results are cached in memory for 3 minutes.',
  docs: 'https://www.are.na/developers',
  status(ctx) {
    const base = baseStatus(this);
    return ctx.config.arenaToken
      ? { ...base, state: 'active' }
      : {
          ...base,
          state: 'disabled',
          reason:
            'ARENA_TOKEN is not set. The Are.na search endpoint requires authentication and a Premium subscription. Reading a known channel (tool arena_channel_contents) works without a token.',
          setup: 'Create a personal access token at https://www.are.na/settings/personal-access-tokens and set ARENA_TOKEN.',
        };
  },
  async search(params, ctx) {
    const url = new URL(`${API}/search`);
    url.searchParams.set('query', params.query);
    url.searchParams.set('type', 'Image,Link');
    url.searchParams.set('per', String(Math.min(params.limit, 50)));
    const body = obj(await ctx.http.getJson(url.toString(), { headers: headers(ctx) }));
    const data = Array.isArray(body.data) ? body.data : [];
    return data.map(mapBlock).filter((i): i is InspirationItem => Boolean(i)).slice(0, params.limit);
  },
};

/** Contents of one public channel, for example "arena-influences". Works without a token. */
export async function arenaChannelContents(slug: string, limit: number, ctx: Context): Promise<InspirationItem[]> {
  if (!SAFE_ID.test(slug)) throw new SourceError('channel must be a slug or numeric id (letters, digits, - and _, at most 64 characters), not a URL');
  const url = `${API}/channels/${encodeURIComponent(slug)}/contents?per=${Math.min(limit, 50)}`;
  const body = obj(await ctx.http.getJson(url, { headers: headers(ctx) }));
  const data = Array.isArray(body.data) ? body.data : [];
  return data.map(mapBlock).filter((i): i is InspirationItem => Boolean(i)).slice(0, limit);
}

import { activeStatus, baseStatus } from '../adapter.js';
import { SourceError, type Adapter, type Context, type InspirationItem, type Kind } from '../types.js';
import { matchesAll, obj, queryTokens, str, truncate } from '../util.js';

const API = 'https://api.figma.com/v1';
const PAGE_SIZE = 500;
const MAX_PAGES = 4;
const FILE_KEY = /^[A-Za-z0-9]{10,60}$/;
const TEAM_ID = /^[0-9]{1,30}$/;

function headers(ctx: Context): Record<string, string> {
  return { 'x-figma-token': ctx.config.figmaToken as string };
}

export function figmaUrl(fileKey: string, nodeId: string | undefined): string {
  const base = `https://www.figma.com/design/${encodeURIComponent(fileKey)}`;
  return nodeId ? `${base}?node-id=${encodeURIComponent(nodeId.replace(':', '-'))}` : base;
}

export function mapFigma(raw: unknown, kind: 'components' | 'styles'): InspirationItem | undefined {
  const c = obj(raw);
  const key = str(c.key);
  const name = str(c.name);
  const fileKey = str(c.file_key);
  if (!key || !name || !fileKey) return undefined;
  const styleType = str(c.style_type);
  const frame = str(obj(c.containing_frame).name);
  return {
    source: 'figma',
    kind,
    id: key,
    title: name,
    url: figmaUrl(fileKey, str(c.node_id)),
    thumbnail_url: str(c.thumbnail_url),
    attribution: `From your own Figma library (file ${fileKey}). Your team owns this content; it is not a third-party source.`,
    tags: [styleType, frame, str(obj(c.containing_frame).pageName)].filter((t): t is string => Boolean(t)),
    description: truncate(str(c.description)),
    extra: { file_key: fileKey, node_id: str(c.node_id), style_type: styleType, updated_at: str(c.updated_at) },
  };
}

interface Page {
  meta?: { components?: unknown[]; styles?: unknown[]; cursor?: { after?: number | string } };
}

async function getPages(ctx: Context, path: string, listKey: 'components' | 'styles', paged: boolean): Promise<unknown[]> {
  const out: unknown[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < (paged ? MAX_PAGES : 1); page++) {
    const url = new URL(`${API}${path}`);
    if (paged) {
      url.searchParams.set('page_size', String(PAGE_SIZE));
      if (cursor) url.searchParams.set('after', cursor);
    }
    const body = (await ctx.http.getJson<Page>(url.toString(), { headers: headers(ctx), minIntervalMs: 250 })) ?? {};
    const meta = obj(body.meta);
    const list = meta[listKey];
    if (!Array.isArray(list)) throw new SourceError('Figma returned an unexpected answer (no list in meta)');
    out.push(...list);
    const after = obj(meta.cursor).after;
    if (!paged || after === undefined || list.length === 0) break;
    cursor = String(after);
  }
  return out;
}

/** Components of one file, with the query applied here because the Figma API has no search. */
export async function figmaFileComponents(fileKey: string, query: string | undefined, limit: number, ctx: Context): Promise<InspirationItem[]> {
  if (!ctx.config.figmaToken) throw new SourceError('FIGMA_TOKEN is not set.');
  if (!FILE_KEY.test(fileKey)) throw new SourceError('file_key must be the key from the Figma file URL (figma.com/design/<file_key>/...), not the whole URL');
  const list = await getPages(ctx, `/files/${fileKey}/components`, 'components', false);
  const tokens = query ? queryTokens(query) : [];
  return list
    .map((raw) => {
      const c = obj(raw);
      // The file endpoint does not repeat the file key in each entry.
      return mapFigma({ ...c, file_key: str(c.file_key) ?? fileKey }, 'components');
    })
    .filter((i): i is InspirationItem => Boolean(i))
    .filter((i) => !tokens.length || matchesAll(`${i.title} ${i.description ?? ''} ${i.tags.join(' ')}`, tokens))
    .slice(0, limit);
}

export const figma: Adapter = {
  id: 'figma',
  name: 'Figma (your team library)',
  kinds: ['components', 'styles'],
  access: 'token',
  accessNote:
    'Official Figma REST API with a personal access token. Searches the published components and styles of the team in FIGMA_TEAM_ID (the API has no search, so names are filtered here). Without a team id use the figma_file_components tool for one file.',
  envVars: [
    { name: 'FIGMA_TOKEN', description: 'Figma personal access token (scopes library_content:read and file_content:read).', secret: true },
    { name: 'FIGMA_TEAM_ID', description: 'Figma team id whose published library is searched (the number in figma.com/files/team/<id>).', secret: false },
  ],
  docs: 'https://www.figma.com/developers/api',
  terms: 'https://www.figma.com/developer-terms/',
  license: 'Your own team content. Nothing is stored; results are cached in memory for 3 minutes.',
  rateLimits: 'Figma rate limits depend on plan and seat. Up to 4 pages of 500 entries per search. A 429 answer reports Retry-After.',
  status(ctx) {
    if (!ctx.config.figmaToken) {
      return { ...baseStatus(this), state: 'disabled', reason: 'FIGMA_TOKEN is not set.', setup: 'Create a personal access token in your Figma account settings and set FIGMA_TOKEN (and FIGMA_TEAM_ID for team search).' };
    }
    return activeStatus(
      this,
      ctx.config.figmaTeamId ? undefined : 'FIGMA_TEAM_ID is not set, so search_inspiration has nothing to search. Use the figma_file_components tool with a file key.',
    );
  },
  async search(params, ctx) {
    const team = ctx.config.figmaTeamId;
    if (!team) return [];
    if (!TEAM_ID.test(team)) throw new SourceError('FIGMA_TEAM_ID must be the numeric team id');
    const wanted: Array<'components' | 'styles'> = params.kind === 'styles' ? ['styles'] : params.kind === 'components' ? ['components'] : ['components', 'styles'];
    const tokens = queryTokens(params.query);
    const out: InspirationItem[] = [];
    for (const kind of wanted) {
      const list = await getPages(ctx, `/teams/${team}/${kind}`, kind, true);
      out.push(
        ...list
          .map((raw) => mapFigma(raw, kind as Kind & ('components' | 'styles')))
          .filter((i): i is InspirationItem => Boolean(i))
          .filter((i) => matchesAll(`${i.title} ${i.description ?? ''} ${i.tags.join(' ')}`, tokens)),
      );
    }
    return out.slice(0, params.limit);
  },
};

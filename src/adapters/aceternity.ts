import { activeStatus } from '../adapter.js';
import { SourceError, type Adapter, type InspirationItem } from '../types.js';
import { ITEM_NAME } from '../names.js';
import { evaluateContentSignals, matchesAll, obj, parseJsonReply, queryTokens, str, strArray, truncate } from '../util.js';

const API = 'https://ui.aceternity.com/api/components';

function categoriesOf(map: Record<string, unknown>, name: string): string[] {
  return Object.entries(map)
    .filter(([, names]) => strArray(names).includes(name))
    .map(([category]) => category);
}

export function mapAceternity(raw: unknown, group: string, categoryMap: Record<string, unknown>): InspirationItem | undefined {
  const c = obj(raw);
  const name = str(c.name);
  if (!name || !ITEM_NAME.test(name)) return undefined;
  // The install command is built here; an installCommand in the index is never passed on.
  const install = `npx shadcn@latest add @aceternity/${name}`;
  return {
    source: 'aceternity',
    kind: 'code-components',
    id: name,
    title: str(c.title) ?? name,
    url: str(c.documentationUrl) ?? `https://ui.aceternity.com/${group}/${name}`,
    thumbnail_url: str(c.image),
    attribution: 'Aceternity UI (https://ui.aceternity.com). Metadata and link only: no source code is returned because the license terms of the components are not clear. Use the link and the install command yourself.',
    tags: [group, ...categoriesOf(categoryMap, name)],
    description: truncate(str(c.description)),
    extra: { install, dependencies: strArray(c.dependencies), license: 'not stated: code is intentionally not provided' },
  };
}

export const aceternity: Adapter = {
  id: 'aceternity',
  name: 'Aceternity UI',
  kinds: ['code-components'],
  access: 'keyless',
  accessNote: 'Component index JSON of Aceternity UI. The robots.txt of the site explicitly allows exactly this path (/api/components). Metadata, link and install command only; never source code.',
  envVars: [],
  docs: 'https://ui.aceternity.com/components',
  terms: 'https://ui.aceternity.com/pricing',
  license: 'Not clear from the site. Therefore no code is delivered: only title, description, link and the install command.',
  rateLimits: 'One request per search to a path that is served from a CDN cache (about 65 KB); cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const res = await ctx.http.getText(API, { respectRobots: true, minIntervalMs: 500 });
    evaluateContentSignals('ui.aceternity.com', res.signals);
    const body = obj(parseJsonReply(res, 'ui.aceternity.com'));
    const categories = obj(body.categories);
    const tokens = queryTokens(params.query);
    const out: InspirationItem[] = [];
    for (const group of ['components', 'blocks', 'hooks'] as const) {
      const list = body[group];
      if (list === undefined) continue;
      if (!Array.isArray(list)) throw new SourceError(`the Aceternity index has an unexpected shape (${group})`);
      for (const raw of list) {
        const c = obj(raw);
        const hay = `${str(c.name) ?? ''} ${str(c.title) ?? ''} ${str(c.description) ?? ''} ${categoriesOf(categories, str(c.name) ?? '').join(' ')}`.replace(/-/g, ' ');
        if (!matchesAll(hay, tokens)) continue;
        const item = mapAceternity(raw, group, categories);
        if (item) out.push(item);
      }
    }
    return out.slice(0, params.limit);
  },
};

import { activeStatus } from '../adapter.js';
import { SourceError, type Adapter, type Context, type InspirationItem } from '../types.js';
import { evaluateContentSignals, matchesAll, obj, parseJsonReply, queryTokens, str, strArray, truncate } from '../util.js';
import { ITEM_NAME } from '../names.js';
import { toResult, type CodeComponentResult } from './shadcn.js';

const BASE = 'https://magicui.design';
const OPTS = { respectRobots: true, minIntervalMs: 500 };

export function mapMagicItem(raw: unknown): InspirationItem | undefined {
  const c = obj(raw);
  const name = str(c.name);
  const type = str(c.type);
  // Only components: the registry also lists the base style, helper libs and demo examples.
  if (!name || type !== 'registry:ui' || !ITEM_NAME.test(name)) return undefined;
  return {
    source: 'magicui',
    kind: 'code-components',
    id: name,
    title: str(c.title) ?? name,
    url: `${BASE}/docs/components/${name}`,
    attribution: 'Magic UI (https://magicui.design), MIT license.',
    tags: ['animated', ...strArray(c.dependencies).slice(0, 4)],
    description: truncate(str(c.description)),
    extra: {
      license: 'MIT',
      install: `npx shadcn@latest add "${BASE}/r/${name}"`,
      dependencies: strArray(c.dependencies),
      registry_dependencies: strArray(c.registryDependencies),
      code: `get_code_component with source "magicui" and name "${name}"`,
    },
  };
}

export const magicui: Adapter = {
  id: 'magicui',
  name: 'Magic UI',
  kinds: ['code-components'],
  access: 'keyless',
  accessNote: 'Public registry JSON of Magic UI (animated React components, robots.txt respected).',
  envVars: [],
  docs: 'https://magicui.design/docs',
  terms: 'https://github.com/magicuidesign/magicui/blob/main/LICENSE',
  license: 'MIT. Source code of a component is only returned by get_code_component, together with the license.',
  rateLimits: 'At most one request per 500 ms. The registry list (about 0.1 MB) is cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const res = await ctx.http.getText(`${BASE}/r/registry.json`, OPTS);
    evaluateContentSignals('magicui.design', res.signals);
    const body = obj(parseJsonReply(res, 'magicui.design'));
    if (!Array.isArray(body.items)) throw new SourceError('the Magic UI registry has an unexpected shape');
    const tokens = queryTokens(params.query);
    return body.items
      .filter((raw) => {
        const c = obj(raw);
        return matchesAll(`${str(c.name) ?? ''} ${str(c.title) ?? ''} ${str(c.description) ?? ''}`.replace(/-/g, ' '), tokens);
      })
      .map(mapMagicItem)
      .filter((i): i is InspirationItem => Boolean(i))
      .slice(0, params.limit);
  },
};

export async function getMagicUiComponent(name: string, ctx: Context): Promise<CodeComponentResult> {
  if (!ITEM_NAME.test(name)) throw new SourceError('name must be a component name such as "marquee", not a URL');
  const url = `${BASE}/r/${name}.json`;
  const res = await ctx.http.getText(url, OPTS);
  evaluateContentSignals('magicui.design', res.signals);
  return toResult('magicui', 'MIT (Magic UI, https://magicui.design)', url, `npx shadcn@latest add "${BASE}/r/${name}"`, parseJsonReply(res, 'magicui.design'));
}

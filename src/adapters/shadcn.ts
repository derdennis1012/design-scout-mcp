import { activeStatus } from '../adapter.js';
import { SourceError, type Adapter, type Context, type InspirationItem } from '../types.js';
import { assertPublicHost } from '../hostcheck.js';
import { ITEM_NAME, REGISTRY_NAME } from '../names.js';
import { MAX_TITLE, evaluateContentSignals, matchesAll, obj, parseJsonReply, queryTokens, str, strArray, truncate } from '../util.js';

const BASE = 'https://ui.shadcn.com';
/** Style of the registry items that get_code_component returns. */
export const SHADCN_STYLE = 'new-york-v4';
const MIN_INTERVAL_MS = 500;
const MAX_REGISTRIES_IN_SEARCH = 3;
const OPTS = { respectRobots: true, minIntervalMs: MIN_INTERVAL_MS };
export { ITEM_NAME };

export interface RegistryEntry {
  name: string;
  homepage?: string;
  url: string;
  description?: string;
}

export interface CodeComponentResult {
  source: string;
  name: string;
  title?: string;
  description?: string;
  type?: string;
  license: string;
  dependencies: string[];
  dev_dependencies: string[];
  registry_dependencies: string[];
  files: Array<{ path: string; type?: string; content: string }>;
  install: string;
  origin: string;
  /** Code from a third-party registry is not verified by anyone here. */
  trust: 'first-party-registry' | 'unverified-third-party-code';
  review?: string;
  /** True when the files were cut to MAX_CODE_CHARS in total. */
  truncated: boolean;
}

/** Upper bound for the file contents of one component, in characters. */
export const MAX_CODE_CHARS = 200_000;

async function getJson<T>(ctx: Context, url: string): Promise<{ body: T; signals: string }> {
  const res = await ctx.http.getText(url, OPTS);
  const host = new URL(url).host;
  const signals = evaluateContentSignals(host, res.signals);
  return { body: parseJsonReply<T>(res, host), signals };
}

/** The directory of third-party registries (https://ui.shadcn.com/docs/directory). */
export async function loadDirectory(ctx: Context): Promise<RegistryEntry[]> {
  const { body } = await getJson<unknown>(ctx, `${BASE}/r/registries.json`);
  if (!Array.isArray(body)) throw new SourceError('the shadcn registry directory has an unexpected shape');
  return body
    .map((raw): RegistryEntry | undefined => {
      const e = obj(raw);
      const name = str(e.name);
      const url = str(e.url);
      if (!name || !url || !REGISTRY_NAME.test(name) || !url.startsWith('https://') || !url.includes('{name}')) return undefined;
      return { name, homepage: str(e.homepage), url, description: str(e.description) };
    })
    .filter((e): e is RegistryEntry => Boolean(e));
}

export function normalizeRegistryName(name: string): string {
  const n = name.trim().toLowerCase();
  return n.startsWith('@') ? n : `@${n}`;
}

export async function findRegistry(ctx: Context, name: string): Promise<RegistryEntry> {
  const wanted = normalizeRegistryName(name);
  const entry = (await loadDirectory(ctx)).find((e) => e.name.toLowerCase() === wanted);
  if (!entry) throw new SourceError(`${wanted} is not in the shadcn registry directory (https://ui.shadcn.com/docs/directory); only registries listed there are fetched`);
  return entry;
}

/** Item URL from the directory template. Only the item name is substituted, and the host never changes. */
export function registryItemUrl(entry: RegistryEntry, itemName: string): string {
  if (!ITEM_NAME.test(itemName)) throw new SourceError('invalid item name');
  const url = new URL(entry.url.replace('{name}', itemName));
  const template = new URL(entry.url.replace('{name}', 'x'));
  if (url.protocol !== 'https:' || url.host !== template.host) throw new SourceError('registry URL must stay on its own https host');
  return url.toString();
}

function installFor(name: string): string {
  return `npx shadcn@latest add ${name}`;
}

export function mapCoreItem(raw: unknown): InspirationItem | undefined {
  const c = obj(raw);
  const name = str(c.name);
  if (!name || !ITEM_NAME.test(name)) return undefined;
  const links = obj(obj(obj(c.meta).links));
  const docs = str(obj(links.radix).docs) ?? str(obj(links.base).docs) ?? `${BASE}/docs/components/${name}`;
  return {
    source: 'shadcn',
    kind: 'code-components',
    id: name,
    title: name.replace(/-/g, ' '),
    url: docs,
    attribution: 'shadcn/ui (https://ui.shadcn.com), MIT license, copyright shadcn. Source: https://github.com/shadcn-ui/ui',
    tags: [str(c.type)?.replace('registry:', '')].filter((t): t is string => Boolean(t)),
    extra: {
      license: 'MIT',
      install: installFor(name),
      dependencies: strArray(c.dependencies),
      registry_dependencies: strArray(c.registryDependencies),
      code: `get_code_component with source "shadcn" and name "${name}"`,
    },
  };
}

export function mapForeignItem(entry: RegistryEntry, raw: unknown): InspirationItem | undefined {
  const c = obj(raw);
  const name = str(c.name);
  if (!name || !ITEM_NAME.test(name)) return undefined;
  return {
    source: 'shadcn',
    kind: 'code-components',
    id: `${entry.name}/${name}`,
    title: truncate(str(c.title) ?? name, MAX_TITLE) ?? name,
    url: entry.homepage ?? 'https://ui.shadcn.com/docs/directory',
    attribution: `Item of the third-party registry ${entry.name}${entry.homepage ? ` (${entry.homepage})` : ''}, listed in the official shadcn registry directory. License: see the registry; not verified here.`,
    tags: [entry.name, str(c.type)?.replace('registry:', '')].filter((t): t is string => Boolean(t)),
    description: truncate(str(c.description)),
    extra: {
      registry: entry.name,
      license: 'see the registry (not verified)',
      install: installFor(`${entry.name}/${name}`),
      code: `get_code_component with source "shadcn", registry "${entry.name}" and name "${name}"`,
    },
  };
}

export function mapRegistryEntry(entry: RegistryEntry): InspirationItem {
  return {
    source: 'shadcn',
    kind: 'code-components',
    id: entry.name,
    title: `Registry ${entry.name}`,
    url: entry.homepage ?? 'https://ui.shadcn.com/docs/directory',
    attribution: 'Third-party registry listed in the official shadcn registry directory (https://ui.shadcn.com/docs/directory). License: see the registry; not verified here.',
    tags: ['registry', entry.name],
    description: truncate(entry.description),
    extra: { registry: entry.name, browse: 'search_code_components with registry set to this name', install: installFor(`${entry.name}/<item>`) },
  };
}

export const shadcn: Adapter = {
  id: 'shadcn',
  name: 'shadcn/ui and registries',
  kinds: ['code-components'],
  access: 'keyless',
  accessNote:
    'Public registry JSON of shadcn/ui (robots.txt respected). The official registry directory lists third-party registries; with the registry option their registry.json can be searched. Only URLs from that directory are fetched, https only, no free URL input.',
  envVars: [],
  docs: 'https://ui.shadcn.com/docs/registry',
  terms: 'https://github.com/shadcn-ui/ui/blob/main/LICENSE.md',
  license: 'shadcn/ui is MIT. Third-party registries have their own licenses, which are not verified here: every result names the registry and its URL.',
  rateLimits: 'At most one request per 500 ms per host. The directory (about 0.5 MB) is fetched at most once per search and cached in memory for 3 minutes.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const tokens = queryTokens(params.query);
    if (params.registry) {
      const entry = await findRegistry(ctx, params.registry);
      const registryUrl = registryItemUrl(entry, 'registry');
      await assertPublicHost(ctx, new URL(registryUrl).host);
      const { body } = await getJson<unknown>(ctx, registryUrl);
      const items = Array.isArray(obj(body).items) ? (obj(body).items as unknown[]) : [];
      return items
        .filter((raw) => {
          const c = obj(raw);
          return matchesAll(`${str(c.name) ?? ''} ${str(c.title) ?? ''} ${str(c.description) ?? ''}`.replace(/-/g, ' '), tokens);
        })
        .map((raw) => mapForeignItem(entry, raw))
        .filter((i): i is InspirationItem => Boolean(i))
        .slice(0, params.limit);
    }
    const { body } = await getJson<unknown>(ctx, `${BASE}/r/index.json`);
    if (!Array.isArray(body)) throw new SourceError('the shadcn index has an unexpected shape');
    const core = body
      .filter((raw) => matchesAll(`${str(obj(raw).name) ?? ''}`.replace(/-/g, ' '), tokens))
      .map(mapCoreItem)
      .filter((i): i is InspirationItem => Boolean(i));
    let registries: InspirationItem[] = [];
    try {
      registries = (await loadDirectory(ctx))
        .filter((e) => matchesAll(`${e.name} ${e.description ?? ''}`, tokens))
        .slice(0, MAX_REGISTRIES_IN_SEARCH)
        .map(mapRegistryEntry);
    } catch {
      // The directory is a bonus: core results are still useful when it is unavailable.
    }
    return [...core, ...registries].slice(0, params.limit);
  },
};

export function toResult(source: string, license: string, origin: string, install: string, raw: unknown): CodeComponentResult {
  const c = obj(raw);
  const files = Array.isArray(c.files) ? c.files : [];
  let budget = MAX_CODE_CHARS;
  let truncated = false;
  const kept: CodeComponentResult['files'] = [];
  for (const f of files) {
    const path = str(obj(f).path);
    if (!path) continue;
    const content = typeof obj(f).content === 'string' ? (obj(f).content as string) : '';
    if (content.length > budget) truncated = true;
    kept.push({ path, type: str(obj(f).type), content: content.slice(0, budget) });
    budget -= Math.min(content.length, budget);
  }
  const foreign = source.startsWith('shadcn:');
  return {
    source,
    name: str(c.name) ?? '',
    title: truncate(str(c.title), MAX_TITLE),
    description: truncate(str(c.description), 600),
    type: str(c.type),
    license,
    dependencies: strArray(c.dependencies),
    dev_dependencies: strArray(c.devDependencies),
    registry_dependencies: strArray(c.registryDependencies),
    files: kept,
    install,
    origin,
    trust: foreign ? 'unverified-third-party-code' : 'first-party-registry',
    ...(foreign ? { review: 'Code from a third-party registry that nobody here has checked: review before installing. Read every file, the dependencies and the install command first.' } : {}),
    truncated,
  };
}

/** Source code of one shadcn/ui component, or of an item of a third-party registry from the directory. */
export async function getShadcnComponent(name: string, registry: string | undefined, ctx: Context): Promise<CodeComponentResult> {
  if (!ITEM_NAME.test(name)) throw new SourceError('name must be a component name such as "button", not a URL');
  if (registry) {
    const entry = await findRegistry(ctx, registry);
    const url = registryItemUrl(entry, name);
    await assertPublicHost(ctx, new URL(url).host);
    const { body } = await getJson<unknown>(ctx, url);
    return toResult(`shadcn:${entry.name}`, 'see the registry (not verified here)', url, installFor(`${entry.name}/${name}`), body);
  }
  const url = `${BASE}/r/styles/${SHADCN_STYLE}/${name}.json`;
  const { body } = await getJson<unknown>(ctx, url);
  return toResult('shadcn', 'MIT (shadcn/ui, https://github.com/shadcn-ui/ui)', url, installFor(name), body);
}

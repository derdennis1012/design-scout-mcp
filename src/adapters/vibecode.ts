import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem, Kind, SearchParams } from '../types.js';
import { SourceError } from '../types.js';
import { httpUrl, obj, queryTokens, str, strArray, truncate } from '../util.js';

const HOST = 'design-library.staticfiles.net';
const ROOT = `https://${HOST}/`;
const CATALOG = `${ROOT}catalog.json`;
const LIBRARY = 'https://www.vibecodeapp.com/design-library';
/** The catalog is about 4 MB and a group file up to 2 MB. Both stay well below the hard limit of the HTTP client. */
const MAX_BYTES = 6 * 1024 * 1024;
const MIN_INTERVAL_MS = 1000;
/** Group files read per search. Each one is a separate request. */
const MAX_GROUPS = 4;
const OPTS = { respectRobots: true, minIntervalMs: MIN_INTERVAL_MS, maxBytes: MAX_BYTES };

type GroupKind = 'screen' | 'flow' | 'page' | 'section';
const KIND_OF: Record<GroupKind, Kind> = { screen: 'screens', flow: 'flows', page: 'websites', section: 'websites' };

interface Group {
  name: string;
  kind: GroupKind;
  file: string;
  count: number;
  tags: string[];
}

/** Only files and media of the archive host are used. Anything else in the data is dropped. */
function archiveUrl(value: unknown): string | undefined {
  const v = httpUrl(value);
  if (!v) return undefined;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && u.host === HOST ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

function groupFile(file: string): string | undefined {
  if (!/^groups\/(screen|flow|page|section)\/[a-z0-9]+\.json$/i.test(file)) return undefined;
  return new URL(file, ROOT).toString();
}

export function parseCatalog(body: unknown): Group[] {
  const raw = obj(body).groups;
  if (!Array.isArray(raw)) throw new SourceError('the Vibecode Design Library catalog has an unexpected shape');
  const out: Group[] = [];
  for (const g of raw) {
    const r = obj(g);
    const kind = str(r.kind) as GroupKind | undefined;
    const name = str(r.name);
    const file = str(r.file);
    if (!kind || !(kind in KIND_OF) || !name || !file || !groupFile(file)) continue;
    out.push({ name, kind, file, count: Number(r.count) || 0, tags: strArray(r.tags) });
  }
  return out;
}

function wantedKinds(kind: SearchParams['kind']): GroupKind[] {
  if (kind === 'screens') return ['screen'];
  if (kind === 'flows') return ['flow'];
  if (kind === 'websites') return ['page', 'section'];
  // "any" covers screens, flows and websites; the other kinds are not offered by this source.
  return ['screen', 'flow', 'page', 'section'];
}

const normalize = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Picks the groups (one product and one kind each) worth reading: product name hits first, then the number of
 * tag hits; kinds alternate so a screens query does not use up all slots on one kind. Cheaper groups win ties.
 */
export function pickGroups(groups: Group[], tokens: string[], kinds: GroupKind[]): Group[] {
  const scored = new Map<GroupKind, Array<{ g: Group; score: number }>>();
  for (const g of groups) {
    if (!kinds.includes(g.kind)) continue;
    const name = normalize(g.name);
    const tags = g.tags.map(normalize);
    const hay = `${name} ${tags.join(' ')}`;
    if (!tokens.every((t) => hay.includes(t))) continue;
    const score = tokens.reduce((s, t) => s + (name.includes(t) ? 10 : 0) + tags.filter((x) => x.includes(t)).length, 0);
    (scored.get(g.kind) ?? scored.set(g.kind, []).get(g.kind)!).push({ g, score });
  }
  const lists = kinds.map((k) => (scored.get(k) ?? []).sort((a, b) => b.score - a.score || a.g.count - b.g.count).map((x) => x.g));
  const picked: Group[] = [];
  for (let i = 0; picked.length < MAX_GROUPS; i++) {
    let advanced = false;
    for (const list of lists) {
      const g = list[i];
      if (!g) continue;
      advanced = true;
      if (picked.length < MAX_GROUPS) picked.push(g);
    }
    if (!advanced) break;
  }
  return picked;
}

function platformOf(tags: string[], details: unknown): string | undefined {
  const fromDetails = Array.isArray(details) ? details.map(obj).find((d) => str(d.k) === 'Platform') : undefined;
  const v = str(fromDetails?.v);
  if (v) return v;
  const lower = tags.map((t) => t.toLowerCase());
  return lower.includes('ios') ? 'iOS' : lower.includes('android') ? 'Android' : lower.includes('web') ? 'web' : undefined;
}

export function mapRecord(raw: unknown): InspirationItem | undefined {
  const r = obj(raw);
  const kind = str(r.kind) as GroupKind | undefined;
  const name = str(r.name);
  const image = archiveUrl(r.image);
  if (!kind || !(kind in KIND_OF) || !name || !image) return undefined;
  const title = str(r.title);
  const tags = strArray(r.tags);
  const product = httpUrl(r.product);
  // The library pages of Vibecode are the stable link: the origin site (Inspicado) can be offline.
  const slug = normalize(name).replace(/ /g, '-');
  const page = (kind === 'screen' || kind === 'flow') && slug ? `${LIBRARY}/apps/${slug}` : LIBRARY;
  const steps = Array.isArray(r.steps) ? r.steps.map(archiveUrl).filter((s): s is string => Boolean(s)) : [];
  const what = kind === 'flow' ? 'user flow' : kind === 'screen' ? 'app screen' : kind === 'page' ? 'web page' : 'web page section';
  return {
    source: 'vibecode',
    kind: KIND_OF[kind],
    id: str(r.id),
    title: title ? `${name}: ${title}` : name,
    url: page,
    image_url: image,
    thumbnail_url: archiveUrl(r.thumbnail),
    attribution: `${name} ${what} from the Vibecode Design Library (${LIBRARY}), catalogued from Inspicado. The screenshot belongs to the owner of ${name}; it is shown for design research and no license is granted.`,
    tags: tags.slice(0, 12),
    platform: platformOf(tags, r.details),
    description: truncate(str(r.description)),
    extra: {
      license: 'Screenshot belongs to the product owner (no license granted)',
      origin_page: product,
      ...(steps.length ? { steps, steps_count: steps.length } : {}),
      width: Number(r.width) || undefined,
      height: Number(r.height) || undefined,
    },
  };
}

export const vibecode: Adapter = {
  id: 'vibecode',
  name: 'Vibecode Design Library',
  kinds: ['screens', 'flows', 'websites'],
  access: 'keyless',
  accessNote:
    'Public JSON archive that Vibecode publishes for agents (catalog.json and per-product group files, no login, no key; see its design-library agent skill). Screens, flows, web pages and sections are searched by product name and tags; ads and videos are not used. Images are hotlinked from the archive, never downloaded.',
  envVars: [],
  docs: 'https://www.vibecodeapp.com/design-library',
  terms: 'https://www.vibecodeapp.com/terms',
  license:
    'No license is granted. The screenshots belong to the owners of the products; the library credits Inspicado as its origin. Results carry the product name, the original product page and a note that they are for design research. Do not copy a design: take the patterns, not the pixels.',
  rateLimits:
    'Not published. One catalog request (about 4 MB, cached for 3 minutes) and at most 4 group files per search, one request per second to the archive host. A group file of a large product can be up to 2 MB.',
  status() {
    return activeStatus(this, 'Search covers products and tags of the catalog snapshot; for a product that is missed, search its name.');
  },
  async search(params, ctx) {
    const tokens = queryTokens(params.query).map(normalize).filter(Boolean);
    if (!tokens.length) return [];
    const catalog = await ctx.http.getJson<unknown>(CATALOG, OPTS);
    const groups = pickGroups(parseCatalog(catalog), tokens, wantedKinds(params.kind));
    if (!groups.length) return [];

    const rows: Array<{ item: InspirationItem; score: number }> = [];
    let failed = 0;
    for (const g of groups) {
      const url = groupFile(g.file);
      if (!url) continue;
      let body: unknown;
      try {
        body = await ctx.http.getJson<unknown>(url, OPTS);
      } catch (err) {
        failed++;
        if (failed === groups.length) throw err;
        continue;
      }
      if (!Array.isArray(body)) {
        failed++;
        if (failed === groups.length) throw new SourceError('a Vibecode Design Library group file has an unexpected shape');
        continue;
      }
      for (const raw of body) {
        const item = mapRecord(raw);
        if (!item) continue;
        if (params.platform && !(item.platform ?? '').toLowerCase().includes(params.platform)) continue;
        const hay = normalize([item.title, ...item.tags, item.description ?? ''].join(' '));
        if (!tokens.every((t) => hay.includes(t))) continue;
        const name = normalize(item.title.split(':')[0] ?? '');
        rows.push({ item, score: tokens.reduce((s, t) => s + (name.includes(t) ? 8 : 0) + (item.tags.some((x) => normalize(x).includes(t)) ? 2 : 0), 0) });
      }
    }
    // One result per product first so a large product does not crowd out the others, then the rest.
    rows.sort((a, b) => b.score - a.score);
    const firstOfProduct = new Map<string, InspirationItem>();
    for (const r of rows) {
      const key = `${r.item.kind}|${r.item.title.split(':')[0]}`;
      if (!firstOfProduct.has(key)) firstOfProduct.set(key, r.item);
    }
    const lead = [...firstOfProduct.values()];
    const rest = rows.map((r) => r.item).filter((i) => !lead.includes(i));
    return [...lead, ...rest].slice(0, params.limit);
  },
};

import { activeStatus } from '../adapter.js';
import { SourceError, type Adapter, type InspirationItem } from '../types.js';
import { evaluateContentSignals, matchesAll, queryTokens, truncate } from '../util.js';

const MAX_DOC_LINKS_PER_SYSTEM = 3;
/** One slow site must not take the whole source down with the 20 s source timeout: its answer is left out after this. */
export const SYSTEM_DEADLINE_MS = 12_000;

export function withDeadline<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SourceError(`${label} did not answer within ${ms / 1000} s`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export interface SystemDoc {
  id: string;
  name: string;
  /** Site of the design system. */
  site: string;
  /** Location of its llms.txt. Exact URL, no discovery. */
  llms: string;
}

/** llms.txt files verified on 2026-12-02 (the first seven) and 2026-12-21 (the rest). The hosts are given exactly: a redirect to another host is not followed,
 * and links to other hosts inside an llms.txt are dropped. */
export const DESIGN_SYSTEM_DOCS: SystemDoc[] = [
  { id: 'carbon', name: 'Carbon Design System (IBM)', site: 'https://www.carbondesignsystem.com', llms: 'https://www.carbondesignsystem.com/llms.txt' },
  { id: 'atlassian', name: 'Atlassian Design System', site: 'https://atlassian.design', llms: 'https://atlassian.design/llms.txt' },
  { id: 'ant-design', name: 'Ant Design', site: 'https://ant.design', llms: 'https://ant.design/llms.txt' },
  { id: 'base-ui', name: 'Base UI', site: 'https://base-ui.com', llms: 'https://base-ui.com/llms.txt' },
  { id: 'chakra-ui', name: 'Chakra UI', site: 'https://chakra-ui.com', llms: 'https://chakra-ui.com/llms.txt' },
  { id: 'mantine', name: 'Mantine', site: 'https://mantine.dev', llms: 'https://mantine.dev/llms.txt' },
  { id: 'heroui', name: 'HeroUI', site: 'https://heroui.com', llms: 'https://heroui.com/llms.txt' },
  { id: 'ark-ui', name: 'Ark UI', site: 'https://ark-ui.com', llms: 'https://ark-ui.com/llms.txt' },
  { id: 'react-spectrum', name: 'React Spectrum S2 / React Aria (Adobe)', site: 'https://react-spectrum.adobe.com', llms: 'https://react-spectrum.adobe.com/llms.txt' },
  { id: 'fluentui', name: 'Fluent UI React v9 (Microsoft)', site: 'https://react.fluentui.dev', llms: 'https://storybooks.fluentui.dev/react/llms.txt' },
  { id: 'vuetify', name: 'Vuetify', site: 'https://vuetifyjs.com', llms: 'https://vuetifyjs.com/llms.txt' },
  { id: 'nuxt-ui', name: 'Nuxt UI', site: 'https://ui.nuxt.com', llms: 'https://ui.nuxt.com/llms.txt' },
  { id: 'quasar', name: 'Quasar Framework', site: 'https://quasar.dev', llms: 'https://quasar.dev/llms.txt' },
  { id: 'element-plus', name: 'Element Plus', site: 'https://element-plus.org', llms: 'https://element-plus.org/llms.txt' },
  { id: 'naive-ui', name: 'Naive UI', site: 'https://www.naiveui.com', llms: 'https://www.naiveui.com/llms.txt' },
  { id: 'bits-ui', name: 'Bits UI (Svelte)', site: 'https://bits-ui.com', llms: 'https://bits-ui.com/llms.txt' },
  { id: 'web-awesome', name: 'Web Awesome (Shoelace successor)', site: 'https://webawesome.com', llms: 'https://webawesome.com/llms.txt' },
  { id: 'kobalte', name: 'Kobalte (SolidJS)', site: 'https://kobalte.dev', llms: 'https://kobalte.dev/llms.txt' },
  { id: 'bootstrap', name: 'Bootstrap', site: 'https://getbootstrap.com', llms: 'https://getbootstrap.com/llms.txt' },
  { id: 'unocss', name: 'UnoCSS', site: 'https://unocss.dev', llms: 'https://unocss.dev/llms.txt' },
  { id: 'uswds', name: 'U.S. Web Design System (USWDS)', site: 'https://designsystem.digital.gov', llms: 'https://designsystem.digital.gov/llms.txt' },
  { id: 'salt', name: 'Salt Design System (J.P. Morgan)', site: 'https://www.saltdesignsystem.com', llms: 'https://www.saltdesignsystem.com/llms.txt' },
];

export interface LlmsDoc {
  title?: string;
  summary?: string;
  links: Array<{ title: string; url: string; description?: string }>;
}

/** Reads the title, the summary and the "- [Title](url): description" lines of an llms.txt. */
export function parseLlmsTxt(text: string, base: string): LlmsDoc {
  const doc: LlmsDoc = { links: [] };
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!doc.title && line.startsWith('# ')) {
      doc.title = line.slice(2).trim();
      continue;
    }
    if (!doc.summary && line.startsWith('> ')) {
      doc.summary = line.slice(2).trim();
      continue;
    }
    const plain = line.replace(/^[-*]\s+/, '');
    if (!doc.summary && !doc.links.length && plain.length > 30 && !plain.startsWith('#') && !plain.startsWith('[') && !plain.startsWith('http') && !plain.startsWith('```')) {
      // No "> summary" line: the first plain sentence before the link lists describes the system.
      doc.summary = plain;
      continue;
    }
    const m = /^[-*]\s*\[([^\]]{1,200})\]\(([^)\s]+)\)\s*(?::\s*(.{1,400}))?$/.exec(line);
    if (!m) continue;
    let url: string;
    try {
      url = new URL(m[2] as string, base).toString();
    } catch {
      continue;
    }
    if (!/^https?:\/\//.test(url) || seen.has(url)) continue;
    seen.add(url);
    doc.links.push({ title: (m[1] as string).trim(), url, description: m[3]?.trim() });
  }
  return doc;
}

export function mapSystem(sys: SystemDoc, doc: LlmsDoc, signals: string): InspirationItem {
  return {
    source: 'design-system-docs',
    kind: 'design-systems',
    id: sys.id,
    title: sys.name,
    url: sys.site,
    attribution: `${sys.name} documentation (${sys.site}). Link and short description only; content stays with its owners. Index: ${sys.llms}.${signals ? ` ${signals}.` : ''}`,
    tags: ['design system', sys.id],
    description: truncate(doc.summary),
    extra: { llms_txt: sys.llms, doc_pages: doc.links.length },
  };
}

export function mapDocLink(sys: SystemDoc, link: LlmsDoc['links'][number], signals: string): InspirationItem {
  return {
    source: 'design-system-docs',
    kind: 'design-systems',
    id: `${sys.id}:${link.url}`,
    title: `${sys.name}: ${link.title}`,
    url: link.url,
    attribution: `Page of the ${sys.name} documentation (${sys.site}), listed in its llms.txt. Link and short description only.${signals ? ` ${signals}.` : ''}`,
    tags: ['design system', sys.id, 'docs'],
    description: truncate(link.description),
    extra: { llms_txt: sys.llms },
  };
}

export const designsystems: Adapter = {
  id: 'design-system-docs',
  name: 'Design system docs (llms.txt)',
  kinds: ['design-systems'],
  access: 'keyless',
  accessNote:
    'The llms.txt files that Carbon, Atlassian, Ant Design, Base UI, Chakra UI, Mantine, HeroUI, Ark UI, React Spectrum, Fluent UI, Vuetify, Nuxt UI, Quasar, Element Plus, Naive UI, Bits UI, Web Awesome, Kobalte, Bootstrap, UnoCSS, USWDS and Salt publish for AI tools (exact URLs, robots.txt and Content-Signals respected). Returns system name, link, short description and matching documentation pages.',
  envVars: [],
  docs: 'https://llmstxt.org/',
  terms: 'https://llmstxt.org/',
  license: 'Documentation belongs to the respective projects (mostly open source, see their repositories). Only titles, links and one-line descriptions are returned.',
  rateLimits: 'One request per system and search (22 in total, to 22 different hosts, 1 per second per host, at most 8 in flight), plus robots.txt per host; cached in memory for 3 minutes. A site that does not answer within 12 seconds is left out. Files are up to 512 KB (enforced).',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const tokens = queryTokens(params.query);
    const searchOne = async (sys: SystemDoc): Promise<InspirationItem[]> => {
      const res = await ctx.http.getText(sys.llms, { respectRobots: true, minIntervalMs: 1000, maxBytes: 512 * 1024 });
      if (res.status !== 200) throw new SourceError(`${new URL(sys.llms).host} returned HTTP ${res.status}`, res.status);
      const signals = evaluateContentSignals(new URL(sys.llms).host, res.signals);
      const doc = parseLlmsTxt(res.text, sys.site);
      // Only pages on the hosts of this entry: an llms.txt may also link to GitHub, Figma or other projects.
      const hosts = new Set([new URL(sys.llms).host, new URL(sys.site).host]);
      doc.links = doc.links.filter((l) => hosts.has(new URL(l.url).host));
      const items: InspirationItem[] = [];
      if (matchesAll(`${sys.name} ${sys.id}`, tokens) || matchesAll(`${sys.name} ${doc.summary ?? ''}`, tokens)) items.push(mapSystem(sys, doc, signals));
      for (const link of doc.links.filter((l) => matchesAll(`${l.title} ${l.description ?? ''}`, tokens)).slice(0, MAX_DOC_LINKS_PER_SYSTEM)) {
        items.push(mapDocLink(sys, link, signals));
      }
      return items;
    };
    // The shared client allows 8 requests in flight, so the 22 sites are fetched in waves; the file is cached for 3 minutes.
    const settled = await Promise.allSettled(DESIGN_SYSTEM_DOCS.map((sys) => withDeadline(searchOne(sys), SYSTEM_DEADLINE_MS, new URL(sys.llms).host)));
    const failures = settled.filter((s): s is PromiseRejectedResult => s.status === 'rejected');
    if (failures.length === settled.length) throw failures[0]?.reason instanceof Error ? failures[0].reason : new SourceError('all llms.txt requests failed');
    // Round-robin across the systems so that one large documentation does not push out the others.
    const lists = settled.map((s) => (s.status === 'fulfilled' ? s.value : []));
    const out: InspirationItem[] = [];
    for (let i = 0; out.length < params.limit; i++) {
      let added = false;
      for (const list of lists) {
        const item = list[i];
        if (item && out.length < params.limit) {
          out.push(item);
          added = true;
        }
      }
      if (!added) break;
    }
    return out;
  },
};

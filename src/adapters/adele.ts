import { createRequire } from 'node:module';
import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { matchesAll, queryTokens } from '../util.js';

export interface AdeleEntry {
  company: string;
  system: string;
  url: string;
  repository?: string;
  code_depth?: string;
  js?: string;
  typescript?: string;
  web_components?: string;
  design_tokens?: string;
  ui_kit?: string;
  deprecated?: boolean;
  brand_guidelines?: string;
  color_palette?: string;
  typography?: string;
  icons?: string;
}

export interface AdeleSnapshot {
  _meta: { source: string; license: string; copyright: string; snapshot_date: string; commit: string; entries: number };
  systems: AdeleEntry[];
}

const require = createRequire(import.meta.url);

/** Snapshot of the UXPin Adele directory (MIT). Created by scripts/update-adele.mjs, never loaded from the network. */
export function loadAdele(): AdeleSnapshot {
  // dist/src/adapters -> package root
  return require('../../../data/adele.json') as AdeleSnapshot;
}

export function mapAdele(e: AdeleEntry, meta: AdeleSnapshot['_meta']): InspirationItem {
  const tags = ['design system', e.company, e.js && e.js !== 'no' ? e.js : undefined, e.typescript === 'yes' ? 'typescript' : undefined, e.web_components === 'yes' ? 'web components' : undefined, e.design_tokens === 'yes' ? 'design tokens' : undefined].filter((t): t is string => Boolean(t));
  return {
    source: 'adele',
    kind: 'design-systems',
    id: `${e.company}/${e.system}`,
    title: `${e.system} (${e.company})${e.deprecated ? ' [deprecated]' : ''}`,
    url: e.url,
    attribution: `Listed in UXPin Adele (https://adele.uxpin.com), MIT license, snapshot of ${meta.snapshot_date}. The design system belongs to ${e.company}.`,
    tags,
    extra: { ...e },
  };
}

export const adele: Adapter = {
  id: 'adele',
  name: 'UXPin Adele directory',
  kinds: ['design-systems'],
  access: 'keyless',
  accessNote: 'Embedded snapshot of the UXPin Adele design system directory (data/adele.json, MIT). Not loaded live; refresh with npm run update:adele.',
  envVars: [],
  docs: 'https://github.com/UXPin/adele',
  terms: 'https://github.com/UXPin/adele/blob/master/LICENSE',
  license: 'Adele is MIT licensed (UXPin). The snapshot header names source, license and date. The listed design systems belong to their companies.',
  rateLimits: 'No network requests.',
  status() {
    return activeStatus(this);
  },
  async search(params) {
    const snap = loadAdele();
    const tokens = queryTokens(params.query);
    return snap.systems
      .filter((e) => matchesAll(`${e.system} ${e.company} ${e.js ?? ''} ${e.code_depth ?? ''}`, tokens))
      .slice(0, params.limit)
      .map((e) => mapAdele(e, snap._meta));
  },
};


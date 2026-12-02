import { arena } from './adapters/arena.js';
import { componentgallery } from './adapters/componentgallery.js';
import { dribbble } from './adapters/dribbble.js';
import { landbook } from './adapters/landbook.js';
import { material3 } from './adapters/material3.js';
import { mobbin } from './adapters/mobbin.js';
import { onepagelove } from './adapters/onepagelove.js';
import { refero } from './adapters/refero.js';
import { siteinspire } from './adapters/siteinspire.js';
import { unsplash } from './adapters/unsplash.js';
import type { Adapter, Context, InspirationItem, SearchKind, SearchParams, SourceStatus } from './types.js';

export const ADAPTERS: Adapter[] = [
  unsplash,
  refero,
  siteinspire,
  onepagelove,
  arena,
  landbook,
  componentgallery,
  material3,
  dribbble,
  mobbin,
];

export function listSources(ctx: Context, adapters: Adapter[] = ADAPTERS): SourceStatus[] {
  return adapters.map((a) => a.status(ctx));
}

export interface SourceReport {
  ok: boolean;
  count: number;
  error?: string;
}

export interface SearchResult {
  query: string;
  kind: SearchKind;
  results: InspirationItem[];
  sources: Record<string, SourceReport>;
  skipped: Array<{ id: string; state: string; reason?: string }>;
}

/** Fans out to all matching active adapters in parallel. A failing source never fails the call. */
export async function fanOut(
  params: SearchParams,
  ctx: Context,
  only?: string[],
  adapters: Adapter[] = ADAPTERS,
): Promise<SearchResult> {
  const sources: Record<string, SourceReport> = {};
  const skipped: SearchResult['skipped'] = [];
  const runnable: Adapter[] = [];

  for (const adapter of adapters) {
    if (only?.length && !only.includes(adapter.id)) continue;
    const status = adapter.status(ctx);
    const kindMatches = params.kind === 'any' || adapter.kinds.includes(params.kind);
    if (!kindMatches) continue;
    if (status.state === 'active' && adapter.search) runnable.push(adapter);
    else skipped.push({ id: adapter.id, state: status.state, reason: status.reason });
  }

  for (const id of only ?? []) {
    if (!adapters.some((a) => a.id === id)) sources[id] = { ok: false, count: 0, error: 'unknown source id' };
  }

  const settled = await Promise.all(
    runnable.map(async (adapter) => {
      try {
        const items = await (adapter.search as NonNullable<Adapter['search']>)(params, ctx);
        const filtered = params.kind === 'any' ? items : items.filter((i) => i.kind === params.kind);
        return { adapter, items: filtered.slice(0, params.limit) };
      } catch (err) {
        return { adapter, error: err instanceof Error ? err.message : String(err) };
      }
    }),
  );

  const lists: InspirationItem[][] = [];
  for (const s of settled) {
    if ('error' in s) {
      sources[s.adapter.id] = { ok: false, count: 0, error: s.error };
    } else {
      sources[s.adapter.id] = { ok: true, count: s.items.length };
      lists.push(s.items);
    }
  }

  // Round-robin so one chatty source does not crowd out the others.
  const results: InspirationItem[] = [];
  for (let i = 0; results.length < params.limit; i++) {
    let added = false;
    for (const list of lists) {
      const item = list[i];
      if (item && results.length < params.limit) {
        results.push(item);
        added = true;
      }
    }
    if (!added) break;
  }

  return { query: params.query, kind: params.kind, results, sources, skipped };
}

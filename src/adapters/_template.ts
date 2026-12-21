/**
 * Template for a new source. Copy this file to src/adapters/<name>.ts, rename the export, fill in the
 * metadata, and register the adapter in src/registry.ts. This file itself is NOT registered.
 * Guide and checklist: docs/ADDING_A_SOURCE.md
 */
import { activeStatus, baseStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { evaluateContentSignals, obj, parseJsonReply, str, strArray, truncate } from '../util.js';

const API = 'https://api.example.test/v1/search';

/** Mapping is a pure function: easy to test with a recorded fixture. Unknown fields are ignored. */
export function mapExample(raw: unknown): InspirationItem | undefined {
  const r = obj(raw);
  const page = str(r.page_url);
  if (!page) return undefined; // an item without an original page URL is not returned
  return {
    source: 'example',
    kind: 'images',
    id: str(r.id),
    title: str(r.title) ?? 'Untitled',
    url: page,
    image_url: str(r.image),
    thumbnail_url: str(r.thumb),
    // Credit the creator, name the license, link back to the source. Do not write unchecked URLs into this text (use httpUrl).
    // Normalized license: name is required, commercial_use must be 'unknown' unless the source states it. The server drops non-http(s) links.
    license: { name: str(r.license) ?? 'license not stated', commercial_use: 'unknown' },
    attribution: `By ${str(r.author) ?? 'unknown'} via Example (https://example.test). License: ${str(r.license) ?? 'not stated'}.`,
    tags: strArray(r.tags),
    description: truncate(str(r.description)),
    extra: { license: str(r.license) },
  };
}

export const exampleSource: Adapter = {
  // Metadata: docs/SOURCES.md, the README tables and server.json are generated from these fields (npm run docs:sources).
  id: 'example',
  name: 'Example',
  kinds: ['images'],
  access: 'key', // keyless | key | token | oauth | link-only | external | unavailable
  accessNote: 'Official Example API (free key).',
  envVars: [{ name: 'EXAMPLE_API_KEY', description: 'Example API key (free).', secret: true }],
  docs: 'https://example.test/docs/api',
  terms: 'https://example.test/terms',
  license: 'What is known about the license of the content, and what this server does about it.',
  rateLimits: 'The limits of the source and how this server stays below them.',
  status(ctx) {
    // Unconfigured sources must say what is missing and how to set it up. Do not fail.
    // (Add EXAMPLE_API_KEY to loadConfig in src/config.ts and to Config in src/types.ts first.)
    const key = (ctx.config as unknown as Record<string, string | undefined>).exampleApiKey;
    return key
      ? activeStatus(this)
      : { ...baseStatus(this), state: 'disabled', reason: 'EXAMPLE_API_KEY is not set.', setup: 'Create a free key at https://example.test/keys and set EXAMPLE_API_KEY.' };
  },
  async search(params, ctx) {
    const url = new URL(API);
    url.searchParams.set('q', params.query);
    url.searchParams.set('per_page', String(Math.min(params.limit, 30)));
    // Websites: respectRobots + minIntervalMs, then evaluateContentSignals. Official documented APIs: use their documented limits instead.
    const res = await ctx.http.getText(url.toString(), { respectRobots: true, minIntervalMs: 1000 });
    const signals = evaluateContentSignals('api.example.test', res.signals);
    const body = obj(parseJsonReply(res, 'api.example.test')); // 401/403/429 (with Retry-After) and broken JSON become a SourceError
    if (!Array.isArray(body.results)) throw new SourceError('Example returned an unexpected answer (no results list)');
    return body.results
      .map(mapExample)
      .filter((i): i is InspirationItem => Boolean(i))
      .map((i) => (signals ? { ...i, attribution: `${i.attribution} ${signals}.` } : i))
      .slice(0, params.limit);
  },
};

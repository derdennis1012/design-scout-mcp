import { SourceError, type InspirationItem, type RemoteMcp } from './types.js';
import { MAX_TITLE, obj, str, strArray, truncate } from './util.js';

/**
 * Siteinspire documents the tool names but not their input or output schemas
 * (https://www.siteinspire.com/llms.txt). The input property is therefore read from the tool's
 * own inputSchema at runtime, and results are mapped defensively.
 */
export async function pickQueryProperty(remote: RemoteMcp, tool: string): Promise<string> {
  const tools = await remote.listTools();
  const schema = tools.find((t) => t.name === tool)?.inputSchema;
  if (!schema) throw new SourceError(`the remote MCP server does not offer the tool ${tool}`);
  const props = Object.keys(schema.properties ?? {});
  for (const candidate of ['query', 'q', 'search', 'text', 'term']) {
    if (props.includes(candidate)) return candidate;
  }
  const required = schema.required?.[0];
  if (required) return required;
  throw new SourceError(`could not find a text input in the schema of ${tool}`);
}

export function findList(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  const o = obj(body);
  for (const key of ['websites', 'results', 'items', 'data', 'records', 'hits']) {
    const v = o[key];
    if (Array.isArray(v)) return v;
    const nested = obj(v);
    for (const inner of ['websites', 'items', 'results', 'hits']) {
      if (Array.isArray(nested[inner])) return nested[inner] as unknown[];
    }
  }
  return [];
}

export function firstImage(r: Record<string, unknown>): string | undefined {
  for (const [key, value] of Object.entries(r)) {
    if (/image|screenshot|thumbnail|thumb|preview/i.test(key)) {
      const direct = str(value);
      if (direct?.startsWith('http')) return direct;
      const nested = obj(value);
      const nestedUrl = str(nested.url) ?? str(nested.src);
      if (nestedUrl?.startsWith('http')) return nestedUrl;
    }
  }
  return undefined;
}


/** Markdown links "[title](https://…)" from a plain-text tool answer, as a fallback for servers that do not return JSON. */
export function linksFromText(text: string): Array<{ title: string; url: string; description?: string }> {
  const out: Array<{ title: string; url: string; description?: string }> = [];
  for (const m of text.matchAll(/\[([^\]\n]{1,200})\]\((https?:\/\/[^)\s]+)\)(?:\s*[:\-–]\s*([^\n]{1,300}))?/g)) {
    out.push({ title: m[1] as string, url: m[2] as string, description: m[3]?.trim() });
  }
  return out;
}

/** Picks the first tool of a remote server whose name matches one of the candidates (in order), else the first tool matching the pattern. */
export async function pickTool(remote: RemoteMcp, candidates: string[], pattern: RegExp): Promise<{ name: string; inputSchema?: { properties?: Record<string, unknown>; required?: string[] } }> {
  const tools = await remote.listTools();
  for (const c of candidates) {
    const hit = tools.find((t) => t.name === c);
    if (hit) return hit;
  }
  const byPattern = tools.find((t) => pattern.test(t.name));
  if (byPattern) return byPattern;
  throw new SourceError(`none of the tools of the remote MCP server matches (${candidates.join(', ')}); it offers: ${tools.map((t) => t.name).join(', ') || 'no tools'}`);
}

/** Like pickQueryProperty, for a schema that was already read. */
export function queryPropertyOf(tool: { name: string; inputSchema?: { properties?: Record<string, unknown>; required?: string[] } }): string {
  const props = Object.keys(tool.inputSchema?.properties ?? {});
  for (const candidate of ['query', 'q', 'search', 'text', 'term', 'prompt']) if (props.includes(candidate)) return candidate;
  const required = tool.inputSchema?.required?.[0];
  if (required) return required;
  throw new SourceError(`could not find a text input in the schema of ${tool.name}`);
}

export interface RemoteSpec {
  source: string;
  kind: InspirationItem['kind'];
  attribution: string;
  platform?: string;
}

/** Calls a tool and returns its answer as JSON when possible, else as text. */
export async function callRemoteBody(remote: RemoteMcp, tool: string, args: Record<string, unknown>): Promise<{ body?: unknown; text: string }> {
  const res = await remote.callTool(tool, args);
  if (res.isError) throw new SourceError(`${tool} failed: ${res.text.slice(0, 300)}`);
  try {
    return { body: JSON.parse(res.text), text: res.text };
  } catch {
    return { text: res.text };
  }
}

/** Optional result-count argument of a tool, read from its schema. */
export function limitArgs(tool: { inputSchema?: { properties?: Record<string, unknown> } }, limit: number): Record<string, unknown> {
  const props = Object.keys(tool.inputSchema?.properties ?? {});
  const name = ['limit', 'per_page', 'count', 'max_results', 'top_k'].find((p) => props.includes(p));
  return name ? { [name]: limit } : {};
}

/** Defensive mapping of an unknown remote answer: JSON lists with title and url, or markdown links in plain text. */
export function mapRemoteAnswer(answer: { body?: unknown; text: string }, spec: RemoteSpec): InspirationItem[] {
  const out: InspirationItem[] = [];
  for (const raw of findList(answer.body)) {
    const r = obj(raw);
    const url = ['url', 'link', 'pageUrl', 'page_url', 'href', 'sourceUrl', 'source_url', 'website', 'websiteUrl'].map((k) => str(r[k])).find((u) => u?.startsWith('http'));
    const title = str(r.title) ?? str(r.name);
    if (!url || !title) continue;
    const image = firstImage(r);
    out.push({
      source: spec.source,
      kind: spec.kind,
      id: r.id === undefined ? undefined : String(r.id),
      title: truncate(title, MAX_TITLE) ?? title,
      url,
      image_url: image,
      thumbnail_url: image,
      attribution: spec.attribution,
      tags: strArray(r.tags).length ? strArray(r.tags) : strArray(r.categories),
      platform: spec.platform,
      description: truncate(str(r.description) ?? str(r.summary)),
    });
  }
  if (out.length || answer.body !== undefined) return out;
  return linksFromText(answer.text).map((l) => ({
    source: spec.source,
    kind: spec.kind,
    title: truncate(l.title, MAX_TITLE) ?? l.title,
    url: l.url,
    attribution: spec.attribution,
    tags: [],
    platform: spec.platform,
    description: truncate(l.description),
  }));
}

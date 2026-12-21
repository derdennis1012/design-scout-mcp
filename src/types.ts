export type Kind =
  | 'screens'
  | 'flows'
  | 'websites'
  | 'components'
  | 'images'
  | 'styles'
  | 'icons'
  | 'fonts'
  | 'palettes'
  | 'code-components'
  | 'design-systems'
  | '3d-assets'
  | 'emoji';

/** Kinds that `kind: "any"` covers. The newer kinds have to be requested explicitly. */
export const ANY_KINDS: readonly Kind[] = ['screens', 'flows', 'websites', 'components', 'images', 'styles'];

export type SearchKind = Kind | 'any';

/** commercial-ok: commercial use allowed. attribution-free: commercial use allowed and no credit required. */
export type LicenseFilter = 'commercial-ok' | 'attribution-free' | 'any';

/**
 * Normalized license of one item. `name` is always set; the rest is only filled in when the source states it.
 * `commercial_use: 'unknown'` means the license is not known well enough to decide (never assume it is allowed).
 */
export interface ItemLicense {
  /** Short machine-friendly id, for example "by-sa", "cc0", "unsplash". */
  id?: string;
  /** Human-readable name, for example "CC BY-SA 4.0". */
  name: string;
  /** http(s) link to the license text. */
  url?: string;
  commercial_use?: boolean | 'unknown';
  attribution_required?: boolean;
}

/** Unified result item. Every item carries its source, the original URL and attribution. */
export interface InspirationItem {
  source: string;
  kind: Kind;
  title: string;
  /** Original page on the source (never a mirror). */
  url: string;
  /** Hotlinked image, as served by the source. Never downloaded or stored by this server. */
  image_url?: string;
  thumbnail_url?: string;
  attribution: string;
  /** Normalized license. Set by the adapter, derived from `extra.license`, or the adapter-level license text as a last resort. */
  license?: ItemLicense;
  tags: string[];
  platform?: string;
  description?: string;
  /** Source-specific id, usable with get_item or track_image_use. */
  id?: string;
  /** Other sources that returned the same item (same page or same image). Set by the fan-out when deduplicating. */
  also_in?: string[];
  extra?: Record<string, unknown>;
}

export interface SearchParams {
  query: string;
  kind: SearchKind;
  limit: number;
  platform?: 'web' | 'ios';
  orientation?: 'landscape' | 'portrait' | 'squarish';
  color?: string;
  /** Images: only licenses that allow commercial use. Openverse filters upstream, every other source locally (see licenseFilter). */
  commercial?: boolean;
  /** Fan-out only: drop items whose license does not fit. Adapters ignore it. Default "any". */
  licenseFilter?: LicenseFilter;
  /** Fan-out only: drop items under NC, ND or non-free licenses. */
  excludeNcNd?: boolean;
  /** Fan-out only: keep items whose license is unknown while a license filter is active (default false). */
  allowUnknownLicense?: boolean;
  /** Icons: restrict to these icon set prefixes, for example ["lucide", "tabler"]. */
  prefixes?: string[];
  /** Category filter: font category ("serif", "monospace" ...), Poly Haven asset type or OpenMoji group. */
  category?: string;
  /** Code components: name of a third-party shadcn registry from the official directory. */
  registry?: string;
  /** Fan-out only: drop results that other sources already returned (default true). Adapters ignore it. */
  dedupe?: boolean;
}

export type SourceState =
  /** Searched by search_inspiration. */
  | 'active'
  /** Needs configuration (key, token or opt-in). */
  | 'disabled'
  /** Offered by the source only in a form this server cannot use yet. */
  | 'unavailable'
  /** Provides links or dedicated tools only, never part of the fan-out search. */
  | 'link-only'
  /** Has its own official MCP server, which should be connected in parallel. */
  | 'external';

/** How a source is reached. */
export type AccessType = 'keyless' | 'key' | 'token' | 'oauth' | 'link-only' | 'external' | 'unavailable';

export interface EnvVar {
  name: string;
  description: string;
  secret: boolean;
}

export interface SourceStatus {
  id: string;
  name: string;
  state: SourceState;
  kinds: Kind[];
  access: AccessType;
  access_note: string;
  /** Environment variables that configure this source. */
  env: string[];
  license: string;
  terms: string;
  rate_limits: string;
  /** Present when the source is experimental: why it may fail. */
  experimental?: string;
  reason?: string;
  setup?: string;
  docs?: string;
}

/** Static facts about a source. Generated docs (docs/SOURCES.md, README tables, server.json) are built from these. */
export interface AdapterMeta {
  id: string;
  name: string;
  kinds: Kind[];
  access: AccessType;
  /** One line on how the source is reached and what it needs. */
  accessNote: string;
  envVars: EnvVar[];
  /** Documentation of the source's API or site. */
  docs: string;
  /** Terms of service or API terms. */
  terms: string;
  /** What is known about the license of the content, and what this server does about it. */
  license: string;
  /** Limits of the source and how this server stays below them. */
  rateLimits: string;
  /** Set when the source is known to work only sometimes. States why. Shown in the status and the docs. */
  experimental?: string;
}

export interface Adapter extends AdapterMeta {
  /** True when search() narrows results to commercial licenses at the source (params.commercial). Others are filtered locally. */
  filtersCommercialUpstream?: boolean;
  status(ctx: Context): SourceStatus;
  /** Only called when status().state is "active". Rejects with a SourceError; the caller reports it per source. */
  search?(params: SearchParams, ctx: Context): Promise<InspirationItem[]>;
  getItem?(id: string, ctx: Context, options?: { type?: string }): Promise<InspirationItem | Record<string, unknown>>;
}

export interface RemoteMcp {
  listTools(): Promise<Array<{ name: string; inputSchema?: { properties?: Record<string, unknown>; required?: string[] } }>>;
  callTool(name: string, args: Record<string, unknown>): Promise<{ isError?: boolean; text: string }>;
  close(): Promise<void>;
}

export interface Config {
  unsplashAccessKey?: string;
  referoToken?: string;
  siteinspireToken?: string;
  onePageLoveApiKey?: string;
  arenaToken?: string;
  dribbbleAccessToken?: string;
  enableLandbook: boolean;
  enableColormind: boolean;
  pexelsApiKey?: string;
  pixabayApiKey?: string;
  lazywebToken?: string;
  twentyFirstApiKey?: string;
  figmaToken?: string;
  figmaTeamId?: string;
}

export interface HttpClient {
  getJson<T = unknown>(url: string, opts?: RequestOpts): Promise<T>;
  getText(url: string, opts?: RequestOpts): Promise<{ status: number; text: string; signals?: Record<string, string>; retryAfter?: string; stale?: true }>;
  postJson<T = unknown>(url: string, body: unknown, opts?: RequestOpts): Promise<T>;
}

export interface RequestOpts {
  headers?: Record<string, string>;
  /** Cache the response in memory for the standard short time. Default true for GET. */
  cache?: boolean;
  /** Minimum milliseconds between two requests to the same host. */
  minIntervalMs?: number;
  /** Check robots.txt of the host before requesting. */
  respectRobots?: boolean;
  /** Raise the response size limit (default 2 MB, hard maximum 8 MB). Only for endpoints known to be large. */
  maxBytes?: number;
  /** How long a successful response stays in the in-memory cache. Default 3 minutes. */
  cacheTtlMs?: number;
  /**
   * For APIs that answer HTTP 200 with a "busy" error in the body (Wikimedia, maxlag). Receives the response
   * text; true means the source is temporarily busy: the request is retried with backoff and the answer is not cached.
   */
  isBusy?: (text: string) => boolean;
  /** Aborts the request, also while it waits in the rate limiter or the concurrency queue. Set by the fan-out when a source times out. */
  signal?: AbortSignal;
}

export interface Context {
  config: Config;
  http: HttpClient;
  userAgent: string;
  openRemote(url: string, token: string): Promise<RemoteMcp>;
  /** Addresses a host name resolves to. Tests replace it; the default uses the system resolver. */
  resolveHost?(host: string): Promise<string[]>;
}

export class SourceError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** Value of the Retry-After header of a 429 answer. */
    readonly retryAfter?: string,
    /** The source is busy or overloaded right now (retries were used up). Trying again later may work. */
    readonly transient = false,
  ) {
    super(message);
    this.name = 'SourceError';
  }
}

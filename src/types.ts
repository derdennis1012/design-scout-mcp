export type Kind = 'screens' | 'flows' | 'websites' | 'components' | 'images' | 'styles';

export type SearchKind = Kind | 'any';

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
  tags: string[];
  platform?: string;
  description?: string;
  /** Source-specific id, usable with get_item or track_image_use. */
  id?: string;
  extra?: Record<string, unknown>;
}

export interface SearchParams {
  query: string;
  kind: SearchKind;
  limit: number;
  platform?: 'web' | 'ios';
  orientation?: 'landscape' | 'portrait' | 'squarish';
  color?: string;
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

export interface SourceStatus {
  id: string;
  name: string;
  state: SourceState;
  kinds: Kind[];
  access: string;
  /** Environment variables that configure this source. */
  env: string[];
  reason?: string;
  setup?: string;
  docs?: string;
}

export interface Adapter {
  id: string;
  name: string;
  kinds: Kind[];
  access: string;
  env: string[];
  docs: string;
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
}

export interface HttpClient {
  getJson<T = unknown>(url: string, opts?: RequestOpts): Promise<T>;
  getText(url: string, opts?: RequestOpts): Promise<{ status: number; text: string; signals?: Record<string, string> }>;
}

export interface RequestOpts {
  headers?: Record<string, string>;
  /** Cache the response in memory for the standard short time. Default true for GET. */
  cache?: boolean;
  /** Minimum milliseconds between two requests to the same host. */
  minIntervalMs?: number;
  /** Check robots.txt of the host before requesting. */
  respectRobots?: boolean;
}

export interface Context {
  config: Config;
  http: HttpClient;
  userAgent: string;
  openRemote(url: string, token: string): Promise<RemoteMcp>;
}

export class SourceError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'SourceError';
  }
}

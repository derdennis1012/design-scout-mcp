# Architecture

```text
MCP client ──stdio──▶ server.ts (tools, input validation, redaction)
                          │
                          ▼
                    registry.ts  ── fan-out in parallel, per-source time budget
                          │
        ┌─────────────────┼──────────────────┐
        ▼                 ▼                  ▼
   adapters/*.ts      remote.ts          palette.ts
   (one per source)   (sources that      (local color math)
        │              are MCP servers)
        ▼                 ▼
      http.ts  ──▶ cache, throttle, robots.txt, size limits, manual redirects
```

## Adapters

A source is one file in `src/adapters/`. It exports an object with three parts: **metadata** (id, name, kinds, access
type, environment variables, license notes, terms, rate limits, docs), a **status** function (`active`, `disabled`,
`link-only`, `external`, `unavailable`, with a setup hint) and a **search** function that maps the source's answer to the
unified result item. Some adapters also fetch one item (`getItem`). Nothing else is needed to register a source.

The metadata is the single source of truth. `npm run docs:sources` generates `docs/SOURCES.md`, the README tables,
`docs/tools.md`, the variable list in `server.json` and the data of the project website from it, and `npm run docs:check`
fails CI when they are stale.

All results share one shape: `source`, `kind`, `title`, `url` (the original page), `image_url`, `thumbnail_url`,
`attribution`, `tags`, `platform`, `description`, `id` and `extra` (license fields, install commands and similar).

## Fan-out

`search_inspiration` and the kind-specific tools call `fanOut` in `registry.ts`. It runs every active adapter that serves
the requested kind in parallel, with a time budget of 20 seconds per source. A failing source is reported under `sources`
and never fails the call; sources that were not searched are listed under `skipped` with the reason. Every item passes
`sanitizeItem` (only `http(s)` URLs, bounded strings) before it is returned.

## HTTP layer

All adapters go through `http.ts`. It provides:

- **Honest user agent:** `design-scout-mcp/<version> (+repository URL)`.
- **Throttle:** requests to one host leave one after another, at least `minIntervalMs` apart (Wikimedia: one at a time, as
  its robot policy asks).
- **robots.txt and Content-Signals:** for sources that are websites, `robots.txt` is read at runtime (cached nine minutes)
  and evaluated with RFC 9309 matching (longest rule wins, allow wins ties; no regular expressions). `search=no` or
  `ai-input=no` stops the source. Documented public APIs are used as their documentation describes and are not checked
  against `robots.txt`, which on those hosts is meant for search engines.
- **Cache:** in memory only, three minutes (Pixabay: 24 hours, because its API terms require caching), at most 100
  entries and 50 MB. The cache key is a hash of URL and request headers, so a token is not kept in it as text. No disk.
  Identical concurrent GETs share one upstream request. When a refresh fails with 429, 5xx or a network error, an entry
  that expired less than 15 minutes ago is served instead and the reply carries `stale: true` (`getText`).
- **Concurrency and cancellation:** at most `DESIGN_SCOUT_MAX_CONCURRENCY` (default 8) requests are in flight at once. When a
  source hits its 20 second budget, the fan-out aborts its requests, which also frees its place in the throttle and the queue.
- **Limits:** responses are limited to 2 MB (8 MB for the one Google Fonts metadata file), requests time out after 15 seconds.
- **Redirects:** followed by hand, at most three, same host only, https only, so every hop passes robots.txt and the
  throttle again. The remote MCP client follows no redirect at all.
- **Third-party registry hosts** (shadcn directory) must resolve to public addresses (`hostcheck.ts`).

## Remote sources

Refero, Siteinspire, Lazyweb and 21st.dev offer MCP servers. `remote.ts` connects to them as an MCP client, reads their
`tools/list` at runtime and `remote-map.ts` maps their answers defensively into the unified item. Their tokens are sent only
to their own host.

## Local color math

`generate_palette` and the local part of `search_palettes` run in `palette.ts`: analogous, complementary,
split-complementary, triadic, tetradic, tints, tones and shades, each with WCAG contrast ratios against white and black and
optionally a second color. No network, no data.

## Security model

- **Keys stay local.** They come from environment variables, are never written or logged, and are sent only to the host of
  their own source ([SECURITY.md](../SECURITY.md) lists each one).
- **Redaction.** Configured keys of 8 or more characters (also URL-encoded and JSON-escaped) are removed from every answer.
- **Foreign content is data.** Results carry a `notice`. Install commands are built by the server from names that match
  strict patterns; a foreign `installCommand` is ignored. Third-party registry code is marked `unverified-third-party-code`.
- **Input limits.** Queries 200 characters, ids 100, `sources` 40 entries, results 1 to 30.
- **No telemetry, no hosted component, no storage.**

## Tests

`npm test` runs offline unit tests against fixtures recorded from the real responses (`test/fixtures/README.md` lists URL and
date). `npm run test:e2e` drives the built server over stdio like an agent and installs the packed tarball into a temporary
directory. `npm run test:live` makes one real request per key-free source.

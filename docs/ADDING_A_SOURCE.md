# Adding a source

A source is one file in `src/adapters/`. It describes itself (metadata), searches (and maybe fetches one item), and is
registered in `src/registry.ts`. The docs are generated from the metadata, so you never edit `docs/SOURCES.md`, the
README tables or the `server.json` variable list by hand.

Start from [`src/adapters/_template.ts`](../src/adapters/_template.ts). It is compiled and linted but not registered.

## Checklist before you write code

Answer these in the pull request. If an answer is "no" or "unknown", the source cannot be added as a searchable source;
it can still be listed with the state `link-only`, `external` or `unavailable` (see `dribbble`, `mobbin`, `onepagelove`).

- [ ] **Terms of service.** Read them. Does an official API, MCP server or documented feed exist? Is automated access
      allowed? Link the terms in `terms`.
- [ ] **robots.txt and Content-Signals.** Fetch `https://<host>/robots.txt`.
      - Websites and undocumented endpoints: use `respectRobots: true` and `evaluateContentSignals`, with
        `minIntervalMs`. The adapter then stops when robots.txt disallows the path or the site publishes
        `search=no` or `ai-input=no`.
      - Documented public APIs for programmatic use (Unsplash, Openverse, Wikimedia, Fontsource ...): follow the API
        documentation and its rate limits instead. Say so in `accessNote` when the host's robots.txt blocks crawlers
        anyway (Openverse and Wikimedia do).
- [ ] **License of the content.** What may the user do with a result? Put the answer in `license` and into every
      item's `attribution` (creator, license name, license link). Set the item's `license` object (`name`, and where the source states it `url`, `commercial_use`, `attribution_required`; use `commercial_use: 'unknown'` when unsure, the license filter then drops the item). Flag restrictions (non-commercial, no derivatives,
      trademarks, attribution required) in `tags`, `extra` and the attribution text. Unclear license: return metadata
      and a link only, never the content (see `aceternity`).
- [ ] **Rate limits.** Write them into `rateLimits`, and stay below them (`minIntervalMs`, small `limit`, cache).
- [ ] **Keys.** Keys and tokens come from environment variables, run locally, and are never logged or returned. A new
      secret goes into `Config` (`src/types.ts`) and `loadConfig` (`src/config.ts`) so it is redacted from errors.
- [ ] **No storage.** No disk cache, no image or font downloads. The shared in-memory cache is enough (3 minutes). A
      longer cache needs a written reason in the terms of the source (Pixabay: 24 hours) and a `cacheTtlMs` on that call only.
- [ ] **Size.** The response limit is 2 MB. If one endpoint is larger, raise it for that call with `maxBytes` (hard
      maximum 8 MB) and document why (see `googlefonts`).
- [ ] **Undocumented endpoints** are a last resort: say so in `accessNote`, fail with a clear message when the shape
      changes, and name a fallback.

## Steps

1. Copy `_template.ts`, rename the file and the export.
2. Fill in the metadata: `id`, `name`, `kinds`, `access` (`keyless | key | token | oauth | link-only | external |
   unavailable`), `accessNote`, `envVars` (name, description, `secret`), `docs`, `terms`, `license`, `rateLimits`.
   A metadata test fails when a field is empty, when a keyless source has a secret variable, or when a keyed source has none.
3. Implement `status(ctx)`: `activeStatus(this)` when usable, otherwise `{ ...baseStatus(this), state: 'disabled', reason, setup }`.
4. Implement `search(params, ctx)`. Return `InspirationItem[]`; throw `SourceError` for failures (status codes, broken JSON
   and `Retry-After` are handled by `parseJsonReply` and `ctx.http.getJson`; 429/502/503/504 are retried twice and marked `transient`. If the API reports "busy" with HTTP 200, pass `isBusy` in the request options and throw a `transient` SourceError, see `wikimedia`). Only the original page `url` is required
   to be http(s); items without one are dropped. Honor `params.limit`. Use `params.kind` when the adapter has several kinds.
   Optional: `getItem(id, ctx)` for one result.
5. Register it in `ADAPTERS` in `src/registry.ts`. New kinds go into `Kind` in `src/types.ts` and need a tool in
   `src/server.ts`; `search_inspiration` with `kind: "any"` only covers the original six kinds.
6. **Fixture.** Make one real call with an honest user agent and record it, trimmed:
   `node scripts/record-fixture.mjs '<url>' <source>-search.json --limit-arrays 5`. The script stores the URL and date in
   `test/fixtures/manifest.json` and `README.md`. Sources that need a key cannot be recorded: write the fixture by hand
   from the official documentation and list it under "Hand-written" in `test/fixtures/README.md`. Never record
   anything that contains a key or personal data. Key-free sources must use recorded fixtures.
7. **Tests** (`test/<area>.test.ts`): mapping with the fixture (title, url, attribution, license fields), the status
   with and without configuration, the request URL and headers, and the error cases (401, 403, 429 with `Retry-After`,
   timeout, broken JSON, empty result). Add the adapter to the table in `test/errors.test.ts`. Add one line to
   `test/live/sources.test.ts` for key-free sources.
8. `npm run docs:sources` to regenerate the docs, then `npm run check`.
9. Add a line to `CHANGELOG.md`.

## Style

- Map defensively: use `obj`, `str`, `strArray`, `truncate` from `src/util.ts`; ignore unknown fields; never trust a
  shape you have not seen. Return `undefined` from a mapper for broken items instead of throwing.
- Do not write unchecked URLs into attribution text (use `httpUrl`). The server drops non-http(s) URLs from URL fields.
- Comments say why, not what. Name the document that describes the behavior you rely on.

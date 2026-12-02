# Contributing

Thanks for helping. Issues and pull requests are welcome. By taking part you agree to the
[Code of Conduct](CODE_OF_CONDUCT.md).

> **Never** put API keys, tokens or captured authenticated responses into issues, pull requests or test fixtures.

## Ground rules for new sources

A source is an adapter in `src/adapters/`. The step by step guide and the checklist (terms of service, robots.txt,
content license, rate limits) are in [docs/ADDING_A_SOURCE.md](docs/ADDING_A_SOURCE.md); the template is
`src/adapters/_template.ts`. In short, before adding one:

1. Use the official API or MCP if there is one. Read its terms and `robots.txt`.
2. No scraping where the terms forbid it. If a source cannot be used legitimately, add a status entry that says so.
3. Return source, original URL and attribution for every item. No image downloads, no stored data.
4. Sources need user configuration (key, token or opt-in) unless they are plain references. Unconfigured
   sources must report `disabled` with a setup hint.
5. Do not guess undocumented endpoints or schemas. Say what is unknown.

## Layout

```
src/
  index.ts        stdio entry (bin)
  server.ts       MCP tools
  registry.ts     adapter list and parallel fan-out
  adapter.ts      status helpers for adapters
  http.ts         fetch helper: cache, throttle, robots.txt, size limits
  robots.ts       robots.txt parser
  remote.ts       client for remote MCP sources (remote-map.ts: tolerant answer mapping)
  palette.ts      local color math (schemes, WCAG contrast)
  excluded.ts     sources that were considered and not added
  adapters/       one file per source, with its metadata (docs are generated from it)
data/             embedded Adele design system snapshot (scripts/update-adele.mjs)
docs/             guides; SOURCES.md and tools.md are generated
site/             project website (Vite), data generated from the adapters
assets/           brand assets and screenshots (rendered by scripts/screenshots)
scripts/          docs generator, fixture recorder, Adele updater, stdio smoke test,
                  screenshots/ (capture real tool output, render images)
test/             offline tests, fixtures in test/fixtures, live checks in test/live
```

## Setup

Node.js 20 or newer (`.nvmrc` pins the development version).

| Command | What it does |
|---|---|
| `npm run build` | Compiles TypeScript to `dist/` |
| `npm test` | Builds and runs the offline tests (no network, no keys) |
| `npm run lint` | ESLint |
| `npm run check` | Lint, tests and the docs check, as CI does |
| `npm run docs:sources` | Regenerates `docs/SOURCES.md`, the README tables and `server.json` variables from the adapter metadata. CI fails when they are stale (`npm run docs:check`) |
| `npm run test:live` | Optional: one real request per key-free source (`DESIGN_SCOUT_LIVE=1`). Also runs nightly in CI (`live.yml`), which only reports |
| `npm run test:e2e` | Drives the built server over stdio like an agent and tests the packed tarball. Offline by default; `DESIGN_SCOUT_LIVE=1` adds about 120 live requests (use sparingly) |
| `npm run smoke:stdio` | Starts the built server over stdio and calls every tool once |
| `node scripts/record-fixture.mjs <url> <name>` | Records and trims a real response as a fixture |

Adapter tests use fixtures. Record them from public, key-free responses with `scripts/record-fixture.mjs` (URL and date
are tracked), or write them by hand from the official documentation when a key is needed, and say so in
`test/fixtures/README.md`.

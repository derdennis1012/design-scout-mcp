# Contributing

Thanks for helping. Issues and pull requests are welcome. By taking part you agree to the
[Code of Conduct](CODE_OF_CONDUCT.md).

> **Never** put API keys, tokens or captured authenticated responses into issues, pull requests or test fixtures.

## Ground rules for new sources

A source is an adapter in `src/adapters/`. Before adding one:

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
  http.ts         fetch helper: cache, throttle, robots.txt
  robots.ts       robots.txt parser
  remote.ts       client for remote MCP sources
  adapters/       one file per source
test/             offline tests, fixtures in test/fixtures, optional live smoke test in test/live
```

## Setup

Node.js 20 or newer (`.nvmrc` pins the development version).

| Command | What it does |
|---|---|
| `npm run build` | Compiles TypeScript to `dist/` |
| `npm test` | Builds and runs the offline tests (no network, no keys) |
| `npm run lint` | ESLint |
| `npm run check` | Lint and tests, as CI does |
| `npm run test:live` | Optional smoke test against key-free sources (`DESIGN_SCOUT_LIVE=1`) |

Adapter tests use fixtures. Record them from public, key-free responses or write them by hand from the
official documentation, and say which in `test/fixtures/README.md`.

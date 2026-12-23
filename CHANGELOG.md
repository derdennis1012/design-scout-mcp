# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project aims to follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) once it reaches 1.0.

## [Unreleased]

### Added

- Vibecode Design Library (`vibecode`): real app screens, user flows and web pages from the public JSON archive that Vibecode
  publishes for agents (no key). Searches by product name and tags, hotlinks images from the archive host only, and links to the
  library page of the product because the origin site (Inspicado) is offline at the moment. No license is granted for the
  screenshots; results say so.
- Pixlpin (`pixlpin`): listed as an external source with the setup for its own MCP server (OAuth sign-in, free plan), like Mobbin.
- Considered and excluded: UI Catalogue (an unauthorized copy of the paid Pixlpin catalogue), Flowscope (fictional screens), Inspo AI.
- Design system docs: 15 more UI libraries from their `llms.txt` (exact hosts, robots.txt and Content-Signals respected, verified
  2026-12-21): Ark UI, React Spectrum / React Aria, Fluent UI React v9 (canonical `storybooks.fluentui.dev` host), Vuetify,
  Nuxt UI, Quasar, Element Plus, Naive UI, Bits UI, Web Awesome, Kobalte, Bootstrap, UnoCSS, USWDS and Salt. Links to other
  hosts inside an `llms.txt` (GitHub, Figma, other projects) are dropped, and a site that does not answer within 12 seconds is
  left out instead of failing the whole source. At most 8 requests are in flight, each file is cached for 3 minutes.
- New tool `design_brief_moodboard({ brief, kinds?, per_kind?, license_filter? })`: derives 2 to 4 search words from a brief
  locally (no language model), searches images, fonts, palettes, icons and screens in parallel through the existing fan-out
  (robots.txt, rate limits and timeouts unchanged) and returns one section per requested kind, each item with source, url,
  attribution and license, plus a report per source and kind. A hex color in the brief, or the color of the first photo,
  adds a computed palette. The answer is capped at 60000 characters. Read-only; no new upstream access.
- HTTP client: identical concurrent GETs share one upstream request; a response that expired less than 15 minutes ago is
  served with `stale: true` (in `getText`) when the refresh fails with 429, 5xx or a network error; the new
  `DESIGN_SCOUT_MAX_CONCURRENCY` (default 8) caps requests in flight; a source that times out in the fan-out now aborts
  its requests (`RequestOpts.signal`) and frees its rate-limiter slot.
- Structured output: the search tools declare an `outputSchema` and answer with `structuredContent` next to the existing
  text block (secrets are redacted in both). Every result can carry a normalized `license` object (`name`, `id`, `url`,
  `commercial_use`, `attribution_required`), set by the image and font sources, derived from `extra.license` for the others,
  and `unknown` where a source states nothing. `sanitizeItem` drops non-http(s) license links.
- License filter for `search_images`, `search_fonts` and `search_inspiration`: `license_filter` (`commercial-ok`,
  `attribution-free`, `any`), `exclude_nc_nd` and `allow_unknown_license`. `commercial: true` now also works for Wikimedia,
  Unsplash, Pexels, Pixabay and the others (it was only honored by Openverse) and no longer returns NonCommercial,
  NoDerivatives or non-free items. The answer reports `filtered_out`, and per source whether the filter ran upstream or locally.
- `search_inspiration` (and the other fan-out tools) drops results that several sources return (same page after
  ignoring `www`, scheme, fragment, `utm_*` and trailing slash, or the same image under the same title). The kept
  result lists the other sources in the new `also_in` field and keeps its own attribution; the answer reports
  `deduplicated: n`. New optional parameter `dedupe` (default `true`) on `search_inspiration`. Within each source,
  results that match the query words in title, tags or description now come first.
- Sources: Art Institute of Chicago (`artic`) and The Metropolitan Museum of Art Open Access (`met`), both keyless
  and limited to public-domain (CC0) works with an image. They answer `search_images` and `search_inspiration`.
- Sources: Cleveland Museum of Art Open Access (`clevelandart`, keyless, CC0 items with an image, license checked per item)
  and Poly Haven (`polyhaven`, keyless, CC0 HDRIs, PBR textures and 3D models). Poly Haven comes with a new kind
  `3d-assets` and the tool `search_3d_assets`; it is not part of `kind: "any"`.
- Sources: NASA Image and Video Library (`nasa`, keyless, license "generally public domain", credit in the attribution,
  tag `check rights` for non-NASA credits) and the Rijksmuseum (`rijksmuseum`, keyless, Linked Art search plus resolver,
  only images with a Public Domain Mark or CC0 rights statement).
- Sources: SVGL (`svgl`, keyless, about 900 brand and product logos with light and dark variants and wordmarks; answers
  `search_icons`, every result carries a trademark notice and the brand guidelines link where known) and OpenMoji
  (`openmoji`, keyless, CC BY-SA 4.0 emoji filtered locally from the static index; ShareAlike and the designer are in
  every attribution). OpenMoji comes with a new kind `emoji` and the tool `search_emoji`; it is not part of `kind: "any"`.
- Project website (`site/`, Vite) on GitHub Pages, generated from the adapter metadata and the tool definitions.
- Brand assets (`assets/brand`: logo light and dark, mark, 512 px icon, 1280x640 social preview) and screenshots rendered
  from real tool output (`assets/screenshots`, `scripts/screenshots`).
- Docs: getting started, configuration, MCP clients, tool reference (generated, with real example answers), architecture,
  FAQ, troubleshooting, source notes.
- README tables for sources (compact, by kind) and tools are generated; `docs:check` covers `docs/tools.md` too.
- Funding file, pull request template.

### Changed

- Transient upstream answers (HTTP 429, 502, 503, 504, and Wikimedia's HTTP 200 `maxlag` and `cirrussearch-too-busy-error`)
  are retried twice with exponential backoff, jitter and a short `Retry-After`. A `Retry-After` over 10 seconds is not
  waited for. When retries run out, the `SourceError` says the source is temporarily unavailable (`transient: true`).
  Busy answers are never cached.
- The live check reports a source that is temporarily busy as skipped, with a message, instead of failing. Contract breaks
  still fail (issue #6).
- README rewritten; npm `homepage` points to the website.

## [0.2.0] - 2026-12-02

### Added

- `npm run test:e2e`: drives the built server over stdio like an agent (every tool, edge cases, missing and fake keys, parallel
  calls) and installs the packed tarball into a temporary directory to start the binary. `DESIGN_SCOUT_LIVE=1` adds about
  120 requests against the real sources, measures throttle gaps and checks a sample of result URLs.
- `list_sources` is short by default (about a third of the size). `detailed: true` adds license, terms, rate limits, docs and
  access notes; `source: "<id>"` returns one source with all details.
- Empty font and palette searches carry a `hint` that says what those sources can match.
- Font searches map style words (geometric, slab, mono, handwriting, display ...) to a category when no family name matches.
- Land-book is marked `experimental` in its status and in the docs (Cloudflare bot challenge); it stays opt-in.

### Changed

- Tool answers are compact JSON instead of pretty-printed (about 40 percent fewer characters).
- Queries are limited to 200 characters, ids to 100 and `sources` to 40 entries. Longer input is a validation error.

### Security

- Install commands are built only from names that match strict patterns (registry, item, font, npm); a foreign
  `installCommand` is ignored and entries with other names are dropped.
- robots.txt patterns are matched without a regular expression (eight wildcards used to block the event loop for 24 s).
- `get_code_component`: `trust` field, `review before installing` notice for third-party registries, file contents capped at
  200 000 characters in total (`truncated`). Titles, tags and the Refero detail are capped; the third-party notice names code,
  dependencies, install commands and error texts.
- Third-party registry hosts that resolve to private, loopback or link-local addresses are refused.
- Icon SVGs: character references, `style`, `use`, `image`, animation elements and external links are refused.
- The remote MCP client follows no redirects; remote answers are cut at 1 000 000 characters. SDK floor is `^1.32.2`.
- Secrets are redacted from successful answers as well. Photo ids, channel slugs and the Unsplash download path are validated.
- The response cache is capped at 50 MB; host maps are bounded. Workflows pin actions to commits, the publish job uses a
  fixed npm version and `npm ci --ignore-scripts`.

### Fixed

- Throttle: the interval is measured between actual departures and re-checked after the sleep. Timers that fired early had
  shortened the gap (1433 ms against 1500 ms on component.gallery).
- Redaction only touches secrets of 8 or more characters and also catches their URL-encoded form. Per-source timeout errors name
  the source and the reason.
- Remix Icon (`ri`) is no longer flagged as a brand logo set.

### Added (sources and tools)

- New kinds: `icons`, `fonts`, `palettes`, `code-components`, `design-systems`. `search_inspiration` with `kind: "any"` still
  covers the original six kinds; the new kinds are requested explicitly.
- New tools: `search_icons`, `get_icon_svg`, `search_fonts`, `search_palettes`, `generate_palette`, `search_code_components`,
  `get_code_component`, `search_design_systems`, `figma_file_components`. `search_images` got a `commercial` filter.
- Key-free sources: Iconify, Fontsource, Google Fonts (metadata), Fontshare, Openverse, Wikimedia Commons, shadcn/ui (with
  the official registry directory and third-party registries), Magic UI, Aceternity UI (metadata only), design system docs
  from Carbon, Atlassian, Ant Design, Base UI, Chakra UI, Mantine and HeroUI (`llms.txt`), UXPin Adele (embedded snapshot),
  Lospec (palette by name), local color schemes with WCAG contrast. Material 3 is also listed as a design system.
- Sources with a key or token: Pexels, Pixabay (24-hour in-memory cache as its API requires), Lazyweb and 21st.dev
  (remote MCP, schemas read at runtime), Figma team library and files. Colormind as opt-in (non-commercial only).
- Adapter metadata (`access`, `envVars`, `license`, `terms`, `rateLimits`) on every adapter; `list_sources` returns it.
  `docs/SOURCES.md`, the README source and configuration tables and the `server.json` variable list are generated from it
  (`npm run docs:sources`, checked in CI).
- `docs/ADDING_A_SOURCE.md`, an adapter template, `scripts/record-fixture.mjs`, `scripts/update-adele.mjs`,
  `scripts/stdio-smoke.mjs`, an issue template for new sources and a nightly live check workflow that only reports.
- HTTP layer: `postJson`, per-request `maxBytes` (hard maximum 8 MB) and `cacheTtlMs`, `Retry-After` on 429 answers.
- Tests for every adapter with recorded fixtures, error cases (401, 403, 429, timeout, broken JSON, empty), palette math
  against WCAG reference values and the Adele snapshot.

### Changed (architecture)

- `SourceStatus` has `access` as a type (`keyless`, `key`, `token`, `oauth`, `link-only`, `external`, `unavailable`) and
  the former description as `access_note`, plus `license`, `terms` and `rate_limits`.
- CI runs on Node 20, 22 and 24 with build, lint, tests and the docs check.

### Hardening (made after 0.1.0, before the new sources)

- Redirects are followed by hand (3 hops, same host), responses are limited to 2 MB, robots.txt failures name the host.
- Per-source time budget of 20 s in `search_inspiration`, 15 s for remote MCP calls.
- Content signals are read from robots.txt at runtime; `search=no` and `ai-input=no` stop a source.
- `track_image_use` uses the photo's `download_location` and only calls `api.unsplash.com`.
- Only `http(s)` URLs are passed on; results carry a third-party content notice; secrets are removed from errors.
- Land-book returns an empty result for queries without section or category keyword.
- robots.txt matching: exact user-agent token, empty agents ignored, paths normalized.
- Release and CodeQL workflows added.

## [0.1.0] - 2026-12-02

### Added

- MCP server with the tools `list_sources`, `search_inspiration`, `search_components`, `search_images`,
  `track_image_use`, `get_item`, `arena_channel_contents`, `dribbble_search_link` and `dribbble_my_shots`.
- Adapters: Unsplash, Refero (remote MCP), Siteinspire (remote MCP), Are.na, Land-book (opt-in),
  The Component Gallery, Material Design 3, Dribbble (link and own shots). One Page Love is listed as
  unavailable until its API is documented; Mobbin is listed with setup instructions for its own MCP.
- robots.txt evaluation, per-host throttling, honest user agent and a three-minute in-memory response cache.

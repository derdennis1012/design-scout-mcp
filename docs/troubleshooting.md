# Troubleshooting

Start with `list_sources`. It shows every source with its state and what to set up. A search answer has two more
places to look: `sources` (which sources answered, which failed and why) and `skipped` (which were not used, and why).

## A search returns nothing

- A source with `state: "disabled"` needs its variable ([Configuration](configuration.md)).
- Look at `sources` in the answer. A failing source is reported there and never fails the call.
- `search_inspiration` with `kind: "any"` covers screens, flows, websites, components, images and styles only. Icons,
  fonts, palettes, code components and design systems have their own tools, or must be requested with `kind`.
- Fonts: the font sources know family names and a category, not style. "friendly" cannot be searched. Style words such
  as geometric, grotesk, slab, mono or handwriting are mapped to a category; `geometric sans` therefore lists sans-serif
  fonts, not only geometric ones. An empty answer carries a `hint`.
- Lospec finds a palette by its name (`pico-8`), not by searching.
- Land-book needs a section or category word in the query (hero, pricing, landing page).

## `HTTP 429`

A source rate-limited you. The message contains `Retry-After` when the source sent it. Wait that long. Openverse allows
100 requests per minute and 1,000 per day without a key, Pixabay 100 per minute, Pexels 200 per hour, Unsplash demo apps
50 per hour. The server throttles per host, but cannot see limits that are shared with other users of your IP address.

Busy answers (429, 502, 503, 504, and Wikimedia's `maxlag` and `cirrussearch-too-busy-error`) are retried twice with
a short backoff first. A `Retry-After` of more than 10 seconds is not waited for. If the message ends with "temporarily
unavailable", the source is overloaded right now; the same call usually works a minute later.

## `robots.txt ... disallows`

A source that is a website forbids automated access to that path. The server does not bypass it. Use the source's own
API or website.

## `publishes Content-Signal search=no`

The site opted out of search use. The source is skipped on purpose.

## Google Fonts fails

It uses an undocumented metadata file of the Google Fonts website that can change without notice. Fontsource lists the
same families; use it.

## Lazyweb or 21st.dev report a tool or schema error

Both are remote MCP servers. Their tool names and argument schemas are read at runtime and their answers are mapped
defensively, but the mapping has not been verified against the live services. Open an issue with the error text (without
your key).

## Figma shows nothing

Set `FIGMA_TEAM_ID` for team search, or use `figma_file_components` with a file key. The token needs read access to library
content.

## The client does not list the server

- Restart the client completely after editing its configuration.
- Run `npx -y design-scout-mcp` in a terminal. It should start and wait silently (stdout carries the protocol; press
  Ctrl+C). An error here is the real error.
- Node.js 20 or newer is required (`node -v`).
- `npx` not found by the client: use the absolute path, see [MCP clients](mcp-clients.md).

## Debug one tool

From a checkout, `npm run smoke:stdio` starts the built server over stdio and calls every tool once.

## Still stuck

Open an [issue](https://github.com/derdennis1012/design-scout-mcp/issues/new/choose) with the tool call and the `sources`
part of the answer. Never paste keys or tokens.

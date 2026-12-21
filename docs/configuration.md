# Configuration

Everything is configured through environment variables. All of them are optional. A source that needs a variable is
`disabled` until you set it, and `list_sources` tells you which one.

Variables go into the `env` block of your MCP client ([MCP clients](mcp-clients.md)), or `-e NAME=value` for Claude Code.
There are no configuration files, and nothing is written to disk.

<!-- env:start -->
| Variable | Type | Description | Used by |
| --- | --- | --- | --- |
| `UNSPLASH_ACCESS_KEY` | secret | Unsplash API access key (photos). | Unsplash |
| `PEXELS_API_KEY` | secret | Pexels API key (free, photos). | Pexels |
| `PIXABAY_API_KEY` | secret | Pixabay API key (free, photos, illustrations, vectors). | Pixabay |
| `ARENA_TOKEN` | secret | Are.na personal access token (search needs Premium; public channels work without). | Are.na |
| `DRIBBBLE_ACCESS_TOKEN` | secret | Dribbble API v2 token (scope public) for your own shots. | Dribbble |
| `REFERO_TOKEN` | secret | Refero MCP Bearer token (paid Refero plan). | Refero |
| `LAZYWEB_TOKEN` | secret | Lazyweb MCP token (Bearer). | Lazyweb |
| `SITEINSPIRE_TOKEN` | secret | Siteinspire MCP OAuth access token (free account). | Siteinspire |
| `ONEPAGELOVE_API_KEY` | secret | One Page Love API key. No effect until their API is documented. | One Page Love |
| `DESIGN_SCOUT_ENABLE_LANDBOOK` | flag or id | Set to 1 to enable the Land-book adapter (category and section pages, robots.txt respected). | Land-book |
| `FIGMA_TOKEN` | secret | Figma personal access token (scopes library_content:read and file_content:read). | Figma (your team library) |
| `FIGMA_TEAM_ID` | flag or id | Figma team id whose published library is searched (the number in figma.com/files/team/<id>). | Figma (your team library) |
| `TWENTYFIRST_API_KEY` | secret | 21st.dev API key (https://21st.dev/mcp). | 21st.dev |
| `DESIGN_SCOUT_ENABLE_COLORMIND` | flag or id | Set to 1 to enable Colormind palette generation. Colormind is for non-commercial use only. | Colormind |
<!-- env:end -->

## Where to get the keys

| Source | Where | Cost |
| --- | --- | --- |
| Unsplash | <https://unsplash.com/oauth/applications>, copy the Access Key | free (demo apps: 50 requests per hour) |
| Pexels | <https://www.pexels.com/api/> | free |
| Pixabay | <https://pixabay.com/api/docs/> | free |
| Are.na | <https://www.are.na/developers>, a personal access token (search needs Premium; public channels work without) | free / Premium |
| Dribbble | <https://developer.dribbble.com/v2/>, scope `public`, for your own shots | free |
| Refero | your Refero account, paid plan | paid |
| Lazyweb | <https://www.lazyweb.com/agents/agent-access> | see the source |
| Siteinspire | its MCP needs an OAuth sign-in; this server accepts the resulting access token | free account |
| Figma | a personal access token with the scopes `library_content:read` and `file_content:read`, and the team id from `figma.com/files/team/<id>` | free |
| 21st.dev | <https://21st.dev/mcp> | see the source |

## Opt-in sources

`DESIGN_SCOUT_ENABLE_LANDBOOK=1` enables Land-book (experimental: Cloudflare serves a bot challenge to many non-browser
clients, the source then reports an error and does not try to get around it). `DESIGN_SCOUT_ENABLE_COLORMIND=1` enables
Colormind (non-commercial use only).

## Concurrency

`DESIGN_SCOUT_MAX_CONCURRENCY` sets how many upstream requests may be in flight at the same time, over all hosts
(default 8, allowed 1 to 64; an invalid value is ignored). It keeps a `kind: "any"` search, which starts about 15 sources
at once, from opening all connections together. Requests above the cap wait in a queue; a source that times out leaves it.

## Fixed limits

These are not configurable, by design.

| Limit | Value |
| --- | --- |
| Response cache | 3 minutes in memory (robots.txt: 9 minutes; Pixabay: 24 hours, as its API terms require). A response up to 15 minutes past its expiry is served with `stale: true` when the refresh fails (429, 5xx, network error) |
| Response size | 2 MB (8 MB for the one Google Fonts metadata file) |
| Time budget | 20 seconds per source |
| Redirects | 3, same host only, https only |
| Query length | 200 characters |
| Results per call | 1 to 30, default 10 |

## Per source details

License notes, terms and rate limits of every source are in [SOURCES.md](SOURCES.md).

# Security policy

## Reporting a vulnerability

Please report security problems **privately** through GitHub private vulnerability reporting:
open the repository's **Security** tab and choose **Report a vulnerability**
(<https://github.com/derdennis1012/design-scout-mcp/security/advisories/new>).

Do not open a public issue for a vulnerability. This is a volunteer project, so there is no guaranteed
response time and no bug bounty. Supported versions: only the latest release.

## How keys and tokens are handled

- Keys and tokens are read from environment variables only. They are never written to disk and never logged.
- Each key or token is sent only to the host of its own source:

  | Variable | Sent to | How |
  | --- | --- | --- |
  | `UNSPLASH_ACCESS_KEY` | `api.unsplash.com` | `Authorization: Client-ID` header; the download call only to `/photos/<id>/download` |
  | `PEXELS_API_KEY` | `api.pexels.com` | `Authorization` header (the key itself, as Pexels documents) |
  | `PIXABAY_API_KEY` | `pixabay.com` | query parameter `key` (the only way the Pixabay API accepts it, so it can appear in that service's logs) |
  | `ARENA_TOKEN` | `api.are.na` | `Authorization: Bearer` header |
  | `DRIBBBLE_ACCESS_TOKEN` | `api.dribbble.com` | `Authorization: Bearer` header |
  | `FIGMA_TOKEN` | `api.figma.com` | `X-Figma-Token` header (`FIGMA_TEAM_ID` is an id, not a secret) |
  | `REFERO_TOKEN` | `api.refero.design` (MCP) | `Authorization: Bearer` header |
  | `SITEINSPIRE_TOKEN` | `www.siteinspire.com` (MCP) | `Authorization: Bearer` header |
  | `LAZYWEB_TOKEN` | `www.lazyweb.com` (MCP) | `Authorization: Bearer` header |
  | `TWENTYFIRST_API_KEY` | `21st.dev` (MCP) | `Authorization: Bearer` header |
  | `ONEPAGELOVE_API_KEY` | nowhere | accepted, but One Page Love has no documented API yet, so no request is made |

- Redirects: the HTTP client follows at most three redirects, only on the same host and only to https; a redirect to
  another host is an error. The remote MCP client (Refero, Siteinspire, Lazyweb, 21st.dev) follows no redirect at all, so
  a token never reaches a second host.
- There is no telemetry and no hosted component. Search queries go to the sources you enabled.
- Responses are cached in memory for three minutes (robots.txt for nine) and never written to disk. The cache key is a
  hash of URL and request headers, so a token is not kept in it as text.
- Configured keys and tokens of 8 or more characters (also URL-encoded and JSON-escaped) are removed from every answer,
  successful or not, before it is returned to the client.
- Foreign content is data, not instructions: names are checked before they appear in install commands (the commands are
  built by this server), third-party registry code is marked `unverified-third-party-code`, and third-party registry hosts
  must resolve to public addresses.
- Keys passed through your MCP client configuration are visible to that client. Use keys with the least scope
  (Are.na `read`, Dribbble `public`).

## Never attach or paste

API keys, tokens, `Authorization` headers or MCP client configs that contain them, in issues, pull requests or logs.

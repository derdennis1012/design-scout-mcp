# Security policy

## Reporting a vulnerability

Please report security problems **privately** through GitHub private vulnerability reporting:
open the repository's **Security** tab and choose **Report a vulnerability**
(<https://github.com/derdennis1012/design-scout-mcp/security/advisories/new>).

Do not open a public issue for a vulnerability. This is a volunteer project, so there is no guaranteed
response time and no bug bounty. Supported versions: only the latest release.

## How keys and tokens are handled

- Keys and tokens are read from environment variables only. They are never written to disk and never logged.
- Each token is sent only to the host of its own source (Unsplash, Refero, Siteinspire, Are.na, Dribbble).
- There is no telemetry and no hosted component. Search queries go to the sources you enabled.
- Responses are cached in memory for three minutes (robots.txt for nine) and never written to disk. The cache key is a
  hash of URL and request headers, so a token is not kept in it as text.
- Configured keys and tokens are removed from error messages before anything is returned to the client.
- Redirects to other hosts are never followed, so a token cannot be sent to a different host. The Unsplash download
  call is only made to `api.unsplash.com`.
- Keys passed through your MCP client configuration are visible to that client. Use keys with the least scope
  (Are.na `read`, Dribbble `public`).

## Never attach or paste

API keys, tokens, `Authorization` headers or MCP client configs that contain them, in issues, pull requests or logs.

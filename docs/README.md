# Documentation

| Page | Contents |
| --- | --- |
| [Getting started](getting-started.md) | Install, first call, what to ask, how to see which sources work |
| [MCP clients](mcp-clients.md) | Configuration for Claude Code, Claude Desktop, Cursor, VS Code and Windsurf |
| [Configuration](configuration.md) | Every environment variable and where to get the key |
| [Tool reference](tools.md) | All tools with parameters and a real example call and answer |
| [Sources](SOURCES.md) | Every source: access, license notes, terms, rate limits, and the sources that were not added |
| [Source notes](source-notes.md) | What is verified against live services, quirks per source |
| [Architecture](architecture.md) | Adapters, the HTTP layer, throttle, robots.txt, caching, security model |
| [Troubleshooting](troubleshooting.md) | Empty results, 429, robots.txt, disabled sources |
| [FAQ](faq.md) | Why no Dribbble search, why no Behance or Pinterest, is this legal |
| [Adding a source](ADDING_A_SOURCE.md) | Checklist and walkthrough for contributors |

`SOURCES.md` and `tools.md` are generated from the code (`npm run docs:sources`), so they cannot drift from what the
server really does. The same data feeds the [project website](https://derdennis1012.github.io/design-scout-mcp/).

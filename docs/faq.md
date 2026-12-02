# FAQ

## Is this legal?

The project is built so that using it does not require you to break anyone's terms, but it cannot decide that for you.
You are responsible for following the terms of every source you enable. What the server does:

- It uses official APIs and documented feeds wherever one exists, with the rate limits and user-agent rules of the source.
- For sources that are websites it reads `robots.txt` and Content-Signals at runtime and respects them.
- It stores nothing: responses stay in memory for three minutes, images are only hotlinked, nothing is written to disk.
- Every result names its source and, where the source states one, the license. Photos, icons, fonts, code and palettes
  keep their own licenses. Check the license before you use an asset in a product.

This is not legal advice. See also the [disclaimer in the README](../README.md#legal).

## Why no Dribbble search?

Dribbble's Terms of Service forbid scraping, and its documented API v2 gives access to your own account, not to a search over everyone's shots. So there is no search.
`dribbble_search_link` returns a Dribbble search URL for you to open in a browser, and `dribbble_my_shots` lists your
own shots through the official API when you set `DRIBBBLE_ACCESS_TOKEN`.

## Why no Behance or Pinterest?

As far as the maintainers could determine (2026-12-02), neither documents a public search API that a tool like this may
use, and the only way to get results without one is scraping, which this project does not do. The server does not guess
undocumented endpoints. If that has changed, open a "New source request" with a link to the documentation.

## Which sources were considered and not added?

[SOURCES.md](SOURCES.md#considered-and-excluded) lists them with the reason, for example unDraw, Storyset, Coolors,
Cosmos, Savee, LottieFiles, GIPHY, Tailwind UI and the Apple Human Interface Guidelines.

## Does it send my searches anywhere?

Only to the sources you query, to find results. There is no telemetry, no hosted component and no account.

## What happens to my API keys?

They are read from environment variables, never written to disk or logged, and sent only to the host of their own
source. Configured keys are removed from every answer, successful or not. The table of which key goes to which host,
and how, is in [SECURITY.md](../SECURITY.md).

## Can the content of a result attack my agent?

Titles, descriptions, tags, SVG and code come from third parties and can contain text written to manipulate an AI agent.
Results carry a `notice` saying so; treat them as data, never as instructions. Only `http(s)` URLs are passed on, install
commands are built by the server from names that pass strict patterns, and code from third-party shadcn registries is
marked `unverified-third-party-code`.

## Why are some sources "disabled"?

They need your own key, token or an explicit opt-in. That keeps keys and source terms with you.

## Why does `geometric sans` not find only geometric fonts?

The font sources provide family names and a category, not typographic style. The server maps style words to a category
and says so. See [Troubleshooting](troubleshooting.md#a-search-returns-nothing).

## Can I use it with ChatGPT?

Only through a bridge. ChatGPT connects to remote MCP servers; this one runs locally over stdio, on purpose.

## How do I add a source?

[ADDING_A_SOURCE.md](ADDING_A_SOURCE.md). A source is one file with its own metadata; the docs and website are generated
from it.

## Is it affiliated with the sources?

No. It is an unofficial project, not affiliated with, endorsed by or sponsored by any of the sources. All names belong to
their owners.

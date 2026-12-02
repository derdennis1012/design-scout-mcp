# Getting started

Design Scout MCP is an MCP server. Your AI client starts it as a local process and calls its tools. You need Node.js 20
or newer. No account and no key is needed for the first call: about half of the sources work without one.

## 1. Add the server

Claude Code:

```bash
claude mcp add design-scout -- npx -y design-scout-mcp
```

Other clients (Claude Desktop, Cursor, VS Code, Windsurf) need a few lines of JSON, see [MCP clients](mcp-clients.md).
Restart the client afterwards.

## 2. Ask for something

You do not call tools by hand. Describe what you need, and the agent picks the tool:

- "Find a Lucide arrow icon and give me the SVG." (`search_icons`, `get_icon_svg`)
- "Show serif fonts that pair with Inter." (`search_fonts`)
- "Make a triadic palette for #3366ff and check the contrast." (`generate_palette`)
- "Which shadcn component fits a date picker, and what is its code?" (`search_code_components`, `get_code_component`)
- "Find a photo of a coworking office I may use commercially." (`search_images` with `commercial: true`)
- "How do the big design systems describe a date picker?" (`search_design_systems`, `search_components`)

Each result carries the source, the original link, the license where the source states one, and an attribution line.
Ask your agent to show the attribution when it uses a result.

## 3. See what is active

```text
list_sources
```

It shows every source with its state (`active`, `disabled`, `link-only`, `external`, `unavailable`), what it provides
and what to set up. A `disabled` source needs a key or an opt-in variable, see [Configuration](configuration.md).

## 4. Add keys for more sources (optional)

Keys go into the `env` block of your client configuration. Add only the ones you have:

```bash
claude mcp add design-scout -e UNSPLASH_ACCESS_KEY=... -e PEXELS_API_KEY=... -- npx -y design-scout-mcp
```

Keys are sent only to the host of their own source and are removed from every answer. Details in
[Architecture](architecture.md#security-model) and [SECURITY.md](../SECURITY.md).

## Check it works without a client

From a checkout, `npm run smoke:stdio` starts the built server over stdio and calls every tool once.

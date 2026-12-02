# MCP clients

The server speaks MCP over stdio. Every client needs the same three things: a command (`npx`), its arguments
(`-y design-scout-mcp`) and optionally environment variables. After you change a client configuration, restart the client.

If `npx` is not found (common with Node version managers), use the absolute path of the binary (`which npx`). On
Windows, if a client cannot launch `npx` directly, use `"command": "cmd"` with `"args": ["/c", "npx", "-y", "design-scout-mcp"]`.

Add only the keys you have; every variable is optional ([Configuration](configuration.md)).

## Claude Code

```bash
claude mcp add design-scout -- npx -y design-scout-mcp
```

With keys (everything after `--` is the server command):

```bash
claude mcp add design-scout -e UNSPLASH_ACCESS_KEY=... -e PEXELS_API_KEY=... -- npx -y design-scout-mcp
```

Add `--scope user` to make it available in every project. Check with `claude mcp list`.

## Claude Desktop

Settings, Developer, Edit Config opens `claude_desktop_config.json`. Then quit and restart Claude Desktop completely.

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "design-scout": {
      "command": "npx",
      "args": ["-y", "design-scout-mcp"],
      "env": { "UNSPLASH_ACCESS_KEY": "your key" }
    }
  }
}
```

## Cursor

`~/.cursor/mcp.json` for all projects or `.cursor/mcp.json` in one project. Same format as Claude Desktop:

```json
{
  "mcpServers": {
    "design-scout": { "command": "npx", "args": ["-y", "design-scout-mcp"] }
  }
}
```

## VS Code

Command palette, **MCP: Open User Configuration**, or `.vscode/mcp.json` in a workspace. The top-level key is `servers`
(not `mcpServers`) and a stdio entry carries `"type": "stdio"`:

```json
{
  "servers": {
    "design-scout": { "type": "stdio", "command": "npx", "args": ["-y", "design-scout-mcp"] }
  }
}
```

Newer VS Code and Copilot builds also read a portable `.mcp.json` with the `mcpServers` key. See the
[VS Code MCP documentation](https://code.visualstudio.com/docs/agents/reference/mcp-configuration).

## Windsurf

`~/.codeium/windsurf/mcp_config.json` (Cascade, MCP, Open MCP config file). Format as in Claude Desktop:

```json
{
  "mcpServers": {
    "design-scout": { "command": "npx", "args": ["-y", "design-scout-mcp"] }
  }
}
```

See the [Windsurf MCP documentation](https://docs.windsurf.com/plugins/cascade/mcp). The paths and formats on this page
follow each vendor's documentation as of 2026-12-02; clients change, so check the vendor docs if a setting is not found.

## Other clients

Any client that can start a stdio server works: `command: npx`, `args: ["-y", "design-scout-mcp"]`. The server logs to
stderr only; stdout carries the protocol.

## ChatGPT and claude.ai

These connect to remote MCP servers over HTTP. This server runs locally over stdio and there is no hosted endpoint, on
purpose: keys and source terms stay with you. Use a client that supports stdio servers, or a local MCP bridge.

## Using Mobbin next to it

Mobbin ships its own MCP server (Pro plan or higher), so it is not rebuilt here. Connect both:

```bash
claude mcp add --transport http mobbin https://api.mobbin.com/mcp
```

Other clients: add `https://api.mobbin.com/mcp` as a remote MCP server and sign in. See <https://mobbin.com/mcp.md>.

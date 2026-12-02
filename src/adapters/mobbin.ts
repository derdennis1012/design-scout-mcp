import type { Adapter } from '../types.js';

export const mobbin: Adapter = {
  id: 'mobbin',
  name: 'Mobbin',
  kinds: ['screens', 'flows'],
  access: 'Has its own official MCP server (OAuth, Pro/Team/Enterprise). Connect it in parallel.',
  env: [],
  docs: 'https://mobbin.com/mcp.md',
  status() {
    return {
      id: this.id,
      name: this.name,
      kinds: this.kinds,
      access: this.access,
      env: this.env,
      docs: this.docs,
      state: 'external',
      reason: 'Mobbin provides an official MCP server, so it is not rebuilt here.',
      setup:
        'Claude Code: claude mcp add --transport http mobbin https://api.mobbin.com/mcp . Other clients: add the URL https://api.mobbin.com/mcp as a remote MCP server and sign in with your Mobbin account. Tools: search_screens, search_flows, search_sections.',
    };
  },
};

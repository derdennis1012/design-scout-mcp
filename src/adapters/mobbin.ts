import { baseStatus } from '../adapter.js';
import type { Adapter } from '../types.js';

export const mobbin: Adapter = {
  id: 'mobbin',
  name: 'Mobbin',
  kinds: ['screens', 'flows'],
  access: 'external',
  accessNote: 'Has its own official MCP server (OAuth, Pro/Team/Enterprise). Connect it in parallel.',
  envVars: [],
  terms: 'https://mobbin.com/terms',
  license: "Not accessed by this server; use Mobbin's own MCP server.",
  rateLimits: 'Not applicable.',
  docs: 'https://mobbin.com/mcp.md',
  status() {
    return {
      ...baseStatus(this),
      state: 'external',
      reason: 'Mobbin provides an official MCP server, so it is not rebuilt here.',
      setup:
        'Claude Code: claude mcp add --transport http mobbin https://api.mobbin.com/mcp . Other clients: add the URL https://api.mobbin.com/mcp as a remote MCP server and sign in with your Mobbin account. Tools: search_screens, search_flows, search_sections.',
    };
  },
};

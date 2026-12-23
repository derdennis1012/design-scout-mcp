import { baseStatus } from '../adapter.js';
import type { Adapter } from '../types.js';

export const PIXLPIN_MCP_URL = 'https://pixlpin.com/api/mcp';

export const pixlpin: Adapter = {
  id: 'pixlpin',
  name: 'Pixlpin',
  kinds: ['screens', 'flows'],
  access: 'external',
  accessNote:
    'Has its own MCP server (OAuth sign-in with a free Pixlpin account; the free plan allows 2 requests a day, paid plans more). Connect it in parallel.',
  envVars: [],
  terms: 'https://pixlpin.com/info',
  license: "Not accessed by this server; use Pixlpin's own MCP server. Pixlpin credits every creator and links back to the original source.",
  rateLimits: 'Not applicable.',
  docs: 'https://pixlpin.com/mcp',
  status() {
    return {
      ...baseStatus(this),
      state: 'external',
      reason: 'Pixlpin provides its own MCP server, and its robots.txt keeps automated clients away from everything but that server, so it is not rebuilt here.',
      setup: `Claude Code: claude mcp add --transport http pixlpin ${PIXLPIN_MCP_URL} . Other clients: add the URL ${PIXLPIN_MCP_URL} as a remote MCP server and sign in with your Pixlpin account (free plan, no card). Details: https://pixlpin.com/mcp`,
    };
  },
};

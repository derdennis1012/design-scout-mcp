import { activeStatus, baseStatus } from '../adapter.js';
import { callRemoteBody, limitArgs, mapRemoteAnswer, pickTool, queryPropertyOf } from '../remote-map.js';
import type { Adapter } from '../types.js';

export const LAZYWEB_URL = 'https://www.lazyweb.com/mcp';

export const lazyweb: Adapter = {
  id: 'lazyweb',
  name: 'Lazyweb',
  kinds: ['screens'],
  access: 'token',
  accessNote: 'Remote MCP of Lazyweb (Bearer token). Tool names and schemas are read from tools/list at runtime.',
  envVars: [{ name: 'LAZYWEB_TOKEN', description: 'Lazyweb MCP token (Bearer).', secret: true }],
  docs: 'https://www.lazyweb.com/agents/agent-access',
  terms: 'https://www.lazyweb.com/',
  license: 'Screenshots belong to the respective product owners and Lazyweb. Title, link and thumbnail are returned; the Lazyweb link is always included.',
  rateLimits: 'Per Lazyweb account; 15 s time budget per call. Not verified against the live service (needs a token); the mapper is defensive.',
  status(ctx) {
    return ctx.config.lazywebToken
      ? activeStatus(this)
      : { ...baseStatus(this), state: 'disabled', reason: 'LAZYWEB_TOKEN is not set.', setup: 'Get a token from your Lazyweb account (see https://www.lazyweb.com/agents/agent-access) and set LAZYWEB_TOKEN.' };
  },
  async search(params, ctx) {
    const remote = await ctx.openRemote(LAZYWEB_URL, ctx.config.lazywebToken as string);
    try {
      const tool = await pickTool(remote, ['lazyweb_search', 'search'], /^(?!.*(ask|faq)).*search/i);
      const answer = await callRemoteBody(remote, tool.name, { [queryPropertyOf(tool)]: params.query, ...limitArgs(tool, params.limit) });
      return mapRemoteAnswer(answer, {
        source: 'lazyweb',
        kind: 'screens',
        attribution: 'Via Lazyweb (https://www.lazyweb.com). Screenshots belong to the respective product owners.',
      }).slice(0, params.limit);
    } finally {
      await remote.close();
    }
  },
};

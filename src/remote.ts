import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SourceError, type RemoteMcp } from './types.js';

/** Connects to a remote streamable-HTTP MCP server with a Bearer token. */
export const REMOTE_TIMEOUT_MS = 15_000;
/** The SDK cannot limit an answer while it is received, so the text is cut afterwards. */
export const MAX_REMOTE_TEXT_CHARS = 1_000_000;
const MAX_REMOTE_TOOLS = 200;

export function limitRemoteText(text: string): string {
  return text.length > MAX_REMOTE_TEXT_CHARS ? text.slice(0, MAX_REMOTE_TEXT_CHARS) : text;
}

/** fetch that never follows a redirect: a token must not be sent to another host, and a remote MCP server has no reason to redirect. */
const noRedirectFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, { ...init, redirect: 'manual' });
  if (res.status >= 300 && res.status < 400) {
    await res.body?.cancel().catch(() => undefined);
    throw new Error(`the server answered with a redirect (HTTP ${res.status}); redirects are not followed`);
  }
  return res;
};

export function connectRemote(clientVersion: string, timeoutMs = REMOTE_TIMEOUT_MS) {
  return async function openRemote(url: string, token: string): Promise<RemoteMcp> {
    const client = new Client({ name: 'design-scout-mcp', version: clientVersion });
    const transport = new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
      fetch: noRedirectFetch,
    });
    try {
      await client.connect(transport, { timeout: timeoutMs });
    } catch (err) {
      await client.close().catch(() => undefined);
      throw new SourceError(`could not connect to ${new URL(url).host}: ${err instanceof Error ? err.message : String(err)}`);
    }
    return {
      async listTools() {
        const res = await client.listTools(undefined, { timeout: timeoutMs });
        return res.tools.slice(0, MAX_REMOTE_TOOLS).map((t) => ({
          name: t.name,
          inputSchema: t.inputSchema as { properties?: Record<string, unknown>; required?: string[] },
        }));
      },
      async callTool(name, args) {
        const res = await client.callTool({ name, arguments: args }, undefined, { timeout: timeoutMs });
        const content = Array.isArray(res.content) ? res.content : [];
        const text = content
          .filter((c): c is { type: 'text'; text: string } => c?.type === 'text' && typeof c.text === 'string')
          .map((c) => c.text)
          .join('\n');
        return { isError: Boolean(res.isError), text: limitRemoteText(text) };
      },
      async close() {
        await client.close().catch(() => undefined);
      },
    };
  };
}

/** Runs one tool call on a remote MCP server and returns the parsed JSON text. */
export async function callRemoteJson(
  remote: RemoteMcp,
  tool: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const res = await remote.callTool(tool, args);
  if (res.isError) throw new SourceError(`${tool} failed: ${res.text.slice(0, 300)}`);
  try {
    return JSON.parse(res.text);
  } catch {
    throw new SourceError(`${tool} returned text that is not JSON`);
  }
}

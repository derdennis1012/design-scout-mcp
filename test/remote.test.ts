import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { connectRemote } from '../src/remote.js';

test('remote MCP client sends the bearer token and calls tools over streamable HTTP', async () => {
  const seenAuth: Array<string | undefined> = [];
  const http = createHttpServer(async (req, res) => {
    seenAuth.push(req.headers.authorization);
    if (req.headers.authorization !== 'Bearer secret') {
      res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":"unauthorized"}');
      return;
    }
    const mcp = new McpServer({ name: 'fake-refero', version: '0' });
    mcp.registerTool('echo', { inputSchema: { query: z.string() } }, async ({ query }) => ({
      content: [{ type: 'text', text: JSON.stringify({ records: [{ name: query }] }) }],
    }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => void transport.close());
    await mcp.connect(transport);
    await transport.handleRequest(req, res);
  });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`;
  try {
    const open = connectRemote('0.0.0');
    const remote = await open(url, 'secret');
    const tools = await remote.listTools();
    assert.deepEqual(tools.map((t) => t.name), ['echo']);
    const res = await remote.callTool('echo', { query: 'hello' });
    assert.equal(res.isError, false);
    assert.equal(JSON.parse(res.text).records[0].name, 'hello');
    await remote.close();
    assert.ok(seenAuth.length > 0 && seenAuth.every((a) => a === 'Bearer secret'));
    await assert.rejects(open(url, 'wrong'), /could not connect/);
  } finally {
    http.closeAllConnections();
    await new Promise((r) => http.close(r));
  }
});

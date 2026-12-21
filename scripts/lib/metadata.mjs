/**
 * Single place that reads what the docs generator and the website need from the built server:
 * the adapter metadata, the list of excluded sources and the real MCP tool definitions
 * (names, descriptions, parameters), listed over an in-memory MCP connection.
 * Needs `npm run build` first.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const ACCESS_LABEL = {
  keyless: 'no key',
  key: 'API key',
  token: 'token',
  oauth: 'OAuth token',
  'link-only': 'links only',
  external: 'own MCP server',
  unavailable: 'not available',
};

export const KIND_ORDER = ['screens', 'flows', 'websites', 'components', 'images', 'styles', 'icons', 'fonts', 'palettes', 'code-components', 'design-systems', '3d-assets', 'emoji'];

export async function loadMetadata() {
  const registryPath = join(root, 'dist', 'src', 'registry.js');
  if (!existsSync(registryPath)) {
    console.error('dist/ is missing. Run `npm run build` first.');
    process.exit(2);
  }
  const { ADAPTERS } = await import(pathToFileURL(registryPath).href);
  const { EXCLUDED_SOURCES } = await import(pathToFileURL(join(root, 'dist', 'src', 'excluded.js')).href);
  const { createServer } = await import(pathToFileURL(join(root, 'dist', 'src', 'server.js')).href);
  const { createContext } = await import(pathToFileURL(join(root, 'dist', 'src', 'context.js')).href);

  const server = createServer(createContext({}));
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'metadata', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const listed = (await client.listTools()).tools;
  await client.close();

  const tools = listed.map((t) => {
    const props = t.inputSchema?.properties ?? {};
    const required = new Set(t.inputSchema?.required ?? []);
    return {
      name: t.name,
      title: t.title ?? t.name,
      description: t.description ?? '',
      readOnly: Boolean(t.annotations?.readOnlyHint),
      params: Object.entries(props).map(([name, p]) => ({
        name,
        required: required.has(name),
        type: p.enum ? p.enum.join(' | ') : p.type === 'array' ? `${p.items?.type ?? 'string'}[]` : (p.type ?? 'any'),
        default: p.default,
        description: p.description ?? '',
      })),
    };
  });
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  const keyFree = ADAPTERS.filter((x) => x.access === 'keyless' && !x.envVars.length).length;
  return { adapters: ADAPTERS, excluded: EXCLUDED_SOURCES, tools, version, keyFree };
}

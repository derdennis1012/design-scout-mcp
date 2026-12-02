// Writes site/src/data/generated.json from the adapter metadata and the real tool definitions of the built server,
// and copies the brand assets and screenshots into public/img. Nothing here is maintained by hand.
// Needs `npm ci && npm run build` in the repository root first.
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCESS_LABEL, KIND_ORDER, loadMetadata, root } from '../../scripts/lib/metadata.mjs';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const { adapters, tools, version, keyFree, excluded } = await loadMetadata();

const data = {
  version,
  counts: { sources: adapters.length, tools: tools.length, keyFree, excluded: excluded.length },
  kindOrder: KIND_ORDER,
  sources: adapters.map((a) => ({
    id: a.id,
    name: a.name,
    kinds: a.kinds,
    access: a.access,
    accessLabel: ACCESS_LABEL[a.access],
    optIn: a.access === 'keyless' && a.envVars.length > 0,
    experimental: Boolean(a.experimental),
    env: a.envVars.map((v) => v.name),
    docs: a.docs,
  })),
  tools: tools.map((t) => ({
    name: t.name,
    readOnly: t.readOnly,
    summary: (t.description.match(/^(.+?[.!?])(\s|$)/)?.[1] ?? t.description).replace(/\s+/g, ' ').trim(),
    params: t.params.map((p) => p.name),
  })),
  env: [...new Map(adapters.flatMap((a) => a.envVars.map((v) => [v.name, { name: v.name, secret: v.secret }]))).values()],
};
mkdirSync(join(site, 'src', 'data'), { recursive: true });
writeFileSync(join(site, 'src', 'data', 'generated.json'), JSON.stringify(data, null, 2) + '\n');

const img = join(site, 'public', 'img');
mkdirSync(img, { recursive: true });
for (const f of readdirSync(join(root, 'assets', 'screenshots'))) if (f.endsWith('.png')) copyFileSync(join(root, 'assets', 'screenshots', f), join(img, f));
for (const f of ['logo.svg', 'logo-dark.svg', 'mark.svg', 'social-preview.png', 'icon-512.png']) copyFileSync(join(root, 'assets', 'brand', f), join(img, f));
copyFileSync(join(root, 'assets', 'brand', 'mark.svg'), join(site, 'public', 'favicon.svg'));
console.log(`site data: ${data.counts.sources} sources, ${data.counts.tools} tools, v${version}`);

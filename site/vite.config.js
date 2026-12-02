import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { fragments } from './scripts/fragments.mjs';

// Replaces <!--@name--> in index.html with HTML generated from src/data/generated.json (see scripts/sync-data.mjs).
function generated() {
  return {
    name: 'generated-fragments',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const data = JSON.parse(readFileSync(new URL('./src/data/generated.json', import.meta.url), 'utf8'));
        const f = fragments(data);
        return html.replace(/<!--@(\w+)-->/g, (_, name) => {
          if (!(name in f)) throw new Error(`unknown fragment <!--@${name}-->`);
          return f[name];
        });
      },
    },
  };
}

export default defineConfig({
  base: '/design-scout-mcp/',
  plugins: [tailwindcss(), generated()],
  build: { target: 'es2022', assetsInlineLimit: 0 },
});

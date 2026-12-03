import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
        // The larger part of the icon wall is served as its own file and appended by src/main.js.
        const stage = new URL('./public/stage/', import.meta.url);
        mkdirSync(stage, { recursive: true });
        writeFileSync(new URL('wall-rest.html', stage), f.WALL_REST);
        return html.replace(/<!--@(\w+)-->/g, (_, name) => {
          if (!(name in f)) throw new Error(`unknown fragment <!--@${name}-->`);
          return f[name];
        });
      },
    },
  };
}

// Puts the built stylesheet into index.html, which saves a render-blocking request on slow connections.
function inlineCss() {
  return {
    name: 'inline-css',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html'];
      if (!html) return;
      for (const [name, asset] of Object.entries(bundle)) {
        if (!name.endsWith('.css')) continue;
        const tag = new RegExp(`<link rel="stylesheet"[^>]*href="[^"]*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`);
        if (!tag.test(html.source)) continue;
        html.source = html.source.replace(tag, () => `<style>${asset.source}</style>`);
        delete bundle[name];
      }
    },
  };
}

export default defineConfig({
  base: '/design-scout-mcp/',
  plugins: [tailwindcss(), generated(), inlineCss()],
  build: { target: 'es2022', assetsInlineLimit: 0 },
  // The playground imports the server's color code from ../src/palette.ts.
  server: { fs: { allow: ['..'] } },
});

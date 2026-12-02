// HTML fragments for index.html, generated from the adapter metadata and the tool definitions.
export const SITE = 'https://derdennis1012.github.io/design-scout-mcp/';
export const REPO = 'https://github.com/derdennis1012/design-scout-mcp';
const DOCS = `${REPO}/blob/main/docs/`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const KIND_NOTE = {
  screens: 'App and web UI screens',
  flows: 'Multi-step user journeys',
  websites: 'Curated websites',
  components: 'Component examples and guidelines',
  images: 'Photos and image collections',
  styles: 'Style and token references',
  icons: 'Open-source icon sets',
  fonts: 'Typefaces with license',
  palettes: 'Color palettes and schemes',
  'code-components': 'Installable component code',
  'design-systems': 'Design system documentation',
};

// Access types and how the site marks them. `free` works without any setup.
function access(s) {
  if (s.access === 'keyless' && !s.optIn) return { cls: 'free', label: 'no key' };
  if (s.optIn) return { cls: 'opt', label: 'opt-in' };
  const map = { key: 'API key', token: 'token', oauth: 'sign-in', 'link-only': 'links only', external: 'own MCP', unavailable: 'not available' };
  return { cls: s.access === 'external' || s.access === 'link-only' || s.access === 'unavailable' ? 'other' : 'key', label: map[s.access] };
}

function sourcesByKind(data) {
  return data.kindOrder
    .map((kind) => {
      const list = data.sources.filter((s) => s.kinds.includes(kind));
      if (!list.length) return '';
      const items = list
        .map((s) => {
          const a = access(s);
          return `<li class="src src-${a.cls}"><a href="${esc(s.docs)}" rel="noopener">${esc(s.name)}</a><span class="src-note"><i aria-hidden="true"></i>${esc(a.label)}${s.experimental ? ', experimental' : ''}</span></li>`;
        })
        .join('');
      return `<div class="kind-row"><div class="kind-head"><h3>${esc(kind)}</h3><p>${esc(KIND_NOTE[kind] ?? '')}</p></div><ul class="src-list">${items}</ul></div>`;
    })
    .join('\n');
}

function toolsList(data) {
  return data.tools
    .map((t) => `<li><code class="tool-name">${esc(t.name)}</code><p>${esc(t.summary)}</p></li>`)
    .join('\n');
}

const entry = { command: 'npx', args: ['-y', 'design-scout-mcp'] };
const json = (v) => JSON.stringify(v, null, 2).replace(/\[\n\s*([^\[\]{}]*?)\n\s*\]/g, (m, inner) => `[${inner.replace(/\n\s*/g, ' ')}]`);

export const CONFIGS = [
  { id: 'claude-code', label: 'Claude Code', where: 'One command. Add <code>--scope user</code> for every project.', code: 'claude mcp add design-scout -- npx -y design-scout-mcp' },
  { id: 'claude-desktop', label: 'Claude Desktop', where: 'Settings, Developer, Edit Config. Restart Claude afterwards.', code: json({ mcpServers: { 'design-scout': entry } }) },
  { id: 'cursor', label: 'Cursor', where: '<code>~/.cursor/mcp.json</code>, or <code>.cursor/mcp.json</code> in a project.', code: json({ mcpServers: { 'design-scout': entry } }) },
  { id: 'vscode', label: 'VS Code', where: 'Command palette: MCP: Open User Configuration, or <code>.vscode/mcp.json</code>. Note the key <code>servers</code> and the <code>type</code>.', code: json({ servers: { 'design-scout': { type: 'stdio', ...entry } } }) },
  { id: 'windsurf', label: 'Windsurf', where: '<code>~/.codeium/windsurf/mcp_config.json</code>.', code: json({ mcpServers: { 'design-scout': entry } }) },
];

const copyBtn = (label) => `<button type="button" class="copy" data-copy aria-label="Copy ${esc(label)}"><span class="copy-idle">Copy</span><span class="copy-done" aria-hidden="true">Copied</span></button>`;

function configTabs() {
  const tabs = CONFIGS.map((c, i) => `<button type="button" role="tab" id="tab-${c.id}" aria-controls="panel-${c.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(c.label)}</button>`).join('');
  const panels = CONFIGS.map(
    (c, i) => `<div role="tabpanel" id="panel-${c.id}" aria-labelledby="tab-${c.id}" class="cfg-panel"${i === 0 ? '' : ' data-js-hidden'}>
      <p class="cfg-where">${c.where}</p>
      <div class="code"><pre><code>${esc(c.code)}</code></pre>${copyBtn(c.label + ' configuration')}</div></div>`,
  ).join('\n');
  return `<div class="tabs" role="tablist" aria-label="MCP client">${tabs}</div>${panels}`;
}

export function fragments(data) {
  const c = data.counts;
  return {
    SITE_URL: SITE,
    REPO_URL: REPO,
    DOCS_URL: DOCS,
    VERSION: esc(data.version),
    N_SOURCES: String(c.sources),
    N_TOOLS: String(c.tools),
    N_KEYFREE: String(c.keyFree),
    N_EXCLUDED: String(c.excluded),
    SOURCES: sourcesByKind(data),
    TOOLS: toolsList(data),
    CONFIGS: configTabs(),
    COPY_INSTALL: copyBtn('install command'),
  };
}

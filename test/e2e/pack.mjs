#!/usr/bin/env node
/**
 * Packs the project like `npm publish` would, installs the tarball into a temporary directory
 * (like `npx` does) and starts the installed binary: the tool list must come back and the
 * server version must match package.json. Needs the npm registry for the dependencies.
 * Without DESIGN_SCOUT_LIVE=1 an install failure (offline machine) is reported and skipped.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIVE, connect, createReport, root } from './lib.mjs';

const R = createReport();
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'ds-pack-'));
const packDir = join(work, 'tarball');
const installDir = join(work, 'install');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

try {
  run('mkdir', ['-p', packDir, installDir]);
  const packed = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', packDir], root));
  const files = packed[0].files.map((f) => f.path);
  const tarball = join(packDir, packed[0].filename);
  R.check('tarball contains the compiled entry point', files.includes('dist/src/index.js'));
  R.check('tarball contains the data files', files.some((f) => f.startsWith('data/')));
  R.check('tarball contains README, LICENSE and CHANGELOG', ['README.md', 'LICENSE', 'CHANGELOG.md'].every((f) => files.includes(f)));
  R.check('tarball contains no tests, sources, scripts or env files', !files.some((f) => /^(test|src|scripts|dist\/test)\/|\.env|\.map$/.test(f)), files.filter((f) => /^(test|src|scripts|dist\/test)\/|\.env|\.map$/.test(f)).slice(0, 5).join(','));
  R.check('tarball has no stray files above 1 MB except data', packed[0].files.every((f) => f.size < 1024 * 1024 || f.path.startsWith('data/')), packed[0].files.filter((f) => f.size >= 1024 * 1024).map((f) => f.path).join(','));

  run('npm', ['init', '-y'], installDir);
  let installed = true;
  try {
    run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error', tarball], installDir);
  } catch (err) {
    installed = false;
    const msg = String(err.stderr ?? err.message).slice(0, 300);
    if (LIVE) R.check('npm install of the tarball works', false, msg);
    else console.log(`npm install failed (offline?), skipping the start check: ${msg}`);
  }
  if (installed) {
    const bin = join(installDir, 'node_modules', '.bin', 'design-scout-mcp');
    R.check('the bin link design-scout-mcp exists after install', existsSync(bin));
    // Start the installed package from a directory that is not the repo, with the symlinked bin.
    const s = await connect({}, { logFetch: false, bin, cwd: installDir });
    const { tools } = await s.client.listTools();
    R.check('installed binary lists 18 tools', tools.length === 18, `got ${tools.length}`);
    const info = s.client.getServerVersion();
    R.check('server reports the package version', info?.version === pkg.version, `${info?.version} vs ${pkg.version}`);
    R.check('server reports its name', info?.name === 'design-scout-mcp', info?.name);
    const ls = await s.call('list_sources', {});
    R.check('installed binary finds its data files (list_sources works)', !ls.isError && ls.data?.sources?.length >= 29, ls.text.slice(0, 120));
    const design = await s.call('search_design_systems', { query: 'carbon', sources: ['adele'], limit: 3 });
    R.check('installed binary reads the bundled Adele data offline', !design.isError && design.data?.results?.length > 0, design.text.slice(0, 160));
    R.check('installed binary wrote nothing to stderr', s.stderr().trim() === '', s.stderr().slice(0, 200));
    await s.close();
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
process.exit(R.summary() ? 1 : 0);

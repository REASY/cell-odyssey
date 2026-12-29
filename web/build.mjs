import { execFileSync } from 'node:child_process';
import { licenses } from './licenses.mjs';
import { offline } from './offline.mjs';
import { cp, access, readdir, unlink, readFile, writeFile, rm } from 'node:fs/promises';
import { build } from 'esbuild';
import { buildStandalone } from './standalone.mjs';

const workers = {
  worker: 'src/worker.ts',
  'cell.worker': 'src/cell.worker.ts',
  'metabolism.worker': 'src/space/metabolism.worker.ts',
  'field.worker': 'src/space/field.worker.ts',
};

await access('public/pkg/vita_wasm_bg.wasm');
await cp('public', 'dist', { recursive: true });
// Both apps share the viewport and its controls. Include only the active
// experiment's inspector and overlays before packaging either distribution.
const viewer = await readFile('viewer.html', 'utf8');
for (const [file, mode] of [
  ['index.html', 'cell'],
  ['lab.html', 'diffusion'],
]) {
  const html = await readFile('public/' + file, 'utf8');
  const slot = '<!-- viewer:' + mode + ' -->';
  const content = viewer.replace(
    /<!-- (cell|diffusion) -->([\s\S]*?)<!-- end -->/g,
    (_, owner, body) => (owner === mode ? body : ''),
  );
  if (!html.includes(slot) || content.includes('<!-- end -->'))
    throw new Error('Invalid viewer template in ' + file);
  await writeFile(
    'dist/' + file,
    html.replace(slot, () => content),
  );
}
// Remove files from the former five-scene build.
await rm('dist/previews/diffusion.webp', { force: true });
await rm('dist/main.js', { force: true });

const result = await build({
  entryPoints: {
    lab: 'src/lab.ts',
    cinema: 'src/cinema.ts',
    launch: 'src/launch.ts',
    'preview.worker': 'src/preview.worker.ts',
    ...workers,
  },
  define: { VITA_WASM: 'undefined', VITA_WORKERS: 'undefined' },
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  splitting: true,
  chunkNames: 'chunk-[hash]',
  minify: true,
  metafile: true,
});
// Keep only the generated shared chunks used by this build.
for (const file of await readdir('dist')) {
  if (/^chunk-[A-Z0-9]+\.js$/.test(file) && !(`dist/${file}` in result.metafile.outputs)) {
    await unlink(`dist/${file}`);
  }
}
const notices = await licenses();
await writeFile('dist/licenses.txt', notices);
await buildStandalone(workers, notices);
const assets = await offline(result.metafile.outputs);
if (process.argv.includes('--release')) {
  execFileSync('python3', ['release.py', ...assets], { stdio: 'inherit' });
}

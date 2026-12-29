import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { relative } from 'node:path';

// Only ship inputs needed at runtime. The distribution can also contain
// snapshots, the self-contained HTML and files left by earlier builds.
export async function offline(outputs) {
  const assets = [
    'index.html',
    'cinema.html',
    'lab.html',
    'intro.css',
    'about.css',
    'lab-nav.css',
    'diffusion.css',
    ...(await readdir('dist/previews'))
      .filter((name) => name.endsWith('.webp'))
      .map((name) => 'previews/' + name),
    'explorer.css',
    'cinema.css',
    'quality.css',
    'style.css',
    'install.js',
    'app.webmanifest',
    'cell-odyssey.svg',
    'icon-192.png',
    'icon-512.png',
    'pkg/vita_wasm.js',
    'pkg/vita_wasm_bg.wasm',
    ...Object.keys(outputs).map((file) => relative('dist', file).replaceAll('\\', '/')),
  ].sort();
  const source = await readFile('service-worker.js', 'utf8');
  const revision = createHash('sha256').update(source);
  for (const name of assets) revision.update(name).update(await readFile('dist/' + name));
  const version = revision.digest('hex').slice(0, 20);
  await writeFile(
    'dist/sw.js',
    `const revision = '${version}';\nconst assets = ${JSON.stringify(assets)};\n${source}`,
  );
  return assets;
}

import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// Use the exact crates resolved by the Wasm build. Cargo has already
// downloaded their sources, so collecting notices needs no network access.
export async function licenses() {
  const { packages } = JSON.parse(
    execFileSync(
      'cargo',
      [
        'metadata',
        '--format-version',
        '1',
        '--locked',
        '--offline',
        '--filter-platform',
        'wasm32-unknown-unknown',
      ],
      { encoding: 'utf8' },
    ),
  );
  const texts = ['A Cell Odyssey · Original code', await readFile('../LICENSE', 'utf8')];
  for (const name of ['three', 'zod']) {
    texts.push(name, await readFile(`node_modules/${name}/LICENSE`, 'utf8'));
  }
  for (const pkg of packages) {
    if (!pkg.source) continue;
    const directory = dirname(pkg.manifest_path);
    const files = await readdir(directory);
    const name = files.includes('LICENSE-MIT') ? 'LICENSE-MIT' : 'LICENSE';
    texts.push(pkg.name + ' ' + pkg.version, await readFile(join(directory, name), 'utf8'));
    if (files.includes('LICENSE-UNICODE'))
      texts.push(await readFile(join(directory, 'LICENSE-UNICODE'), 'utf8'));
  }
  return texts.join('\n\n');
}

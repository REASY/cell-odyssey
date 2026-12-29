// Generate bindings before checking the host types. Never serve stale model data.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const { target_directory: target } = JSON.parse(
  execFileSync('cargo', ['metadata', '--locked', '--no-deps', '--format-version', '1'], { cwd }),
);
const platform = 'wasm32-unknown-unknown';
const options = { cwd, stdio: 'inherit' };
execFileSync('cargo', ['build', '--release', '--locked', '-p', 'vita-wasm', '--target', platform], options);
execFileSync('wasm-bindgen', [
  '--target', 'web', '--out-dir', 'web/public/pkg', join(target, platform, 'release', 'vita_wasm.wasm'),
], options);

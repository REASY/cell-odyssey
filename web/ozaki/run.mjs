// Run a fresh browser. Playwright serves a fixed list of local files only.
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cpus } from 'node:os';
import { createHash } from 'node:crypto';
import { layout } from './device.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url));
const options = { shapes: [], repeats: 30, both: false, noTiming: false };
let output;
for (const arg of process.argv.slice(2)) {
  if (arg === '--both') options.both = true;
  else if (arg === '--suite')
    options.shapes.push(
      [119, 102, 1],
      [119, 102, 32],
      ...[128, 256, 320, 384, 448, 512, 640, 768, 1024].map((n) => [n, n, n]),
      [512, 64, 512],
      [128, 1024, 128],
      [128, 4096, 128],
      [1024, 1024, 16],
      [513, 511, 509],
    );
  else if (arg === '--render') options.render = true;
  else if (arg === '--no-timing') options.noTiming = true;
  else if (arg.startsWith('--out=')) output = arg.slice(6);
  else if (/^--repeats=\d+$/.test(arg)) options.repeats = Number(arg.split('=')[1]);
  else if (/^\d+x\d+x\d+$/.test(arg)) {
    const shape = arg.split('x').map(Number);
    layout(...shape);
    options.shapes.push(shape);
  } else
    throw Error('Expect MxKxN, --suite, --both, --render, --no-timing, --repeats=N, --out=file');
}
if (options.repeats < 1 || options.repeats > 1000) throw Error('Repeats must be in 1..1000');
const run = (cmd, args) =>
  execFileSync(cmd, args, {
    cwd: root,
    env: { ...process.env, RUSTFLAGS: '-C target-feature=+simd128' },
    stdio: 'inherit',
  });
run('cargo', [
  'build',
  '--release',
  '--locked',
  '-p',
  'ozaki-bench',
  '--target',
  'wasm32-unknown-unknown',
]);
run('wasm-bindgen', [
  '--target',
  'web',
  '--no-typescript',
  '--out-dir',
  'target/ozaki-bindings',
  'target/wasm32-unknown-unknown/release/ozaki_bench.wasm',
]);
const sources = {};
const digest = createHash('sha256');
for (const name of ['encode', 'multiply', 'decode']) {
  sources[name] = await readFile(new URL(name + '.wgsl', import.meta.url), 'utf8');
  digest.update(sources[name]);
}
const raw = await readFile(root + 'docs/science/data/r1-stoichiometry.tsv', 'utf8');
const rows = raw
  .trimEnd()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => line.split('\t').slice(3));
if (
  rows.length !== 119 ||
  rows.some((row) => row.length !== 102 || row.some((x) => !/^[-]?\d+$/.test(x)))
)
  throw Error('Invalid R1 dimensions or coefficients');
sources.r1 = rows.flat().map(Number);
if (sources.r1.filter((x) => x !== 0).length !== 391 || sources.r1.some((x) => Math.abs(x) > 10))
  throw Error('Unexpected R1 coefficient range or sparsity');
digest.update(raw);
const files = new Map();
for (const path of [
  'bench.mjs',
  'device.mjs',
  'kernels.mjs',
  'oracle.mjs',
  'pkg/ozaki_bench.js',
  'pkg/ozaki_bench_bg.wasm',
]) {
  const data = await readFile(
    new URL(path.replace('pkg/', '../../target/ozaki-bindings/'), import.meta.url),
  );
  files.set('/' + path, data);
  digest.update(data);
}
const args =
  process.platform === 'linux'
    ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface', '--enable-gpu']
    : [];
const browser = await chromium.launch({ channel: 'chrome', args });
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log(m.text().slice(0, 900)));
  page.on('pageerror', (e) => console.error(e));
  await page.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/')
      return route.fulfill({
        body: '<!doctype html><title>Ozaki II</title>',
        contentType: 'text/html',
        headers: {
          'Cross-Origin-Opener-Policy': 'same-origin',
          'Cross-Origin-Embedder-Policy': 'require-corp',
        },
      });
    if (!files.has(path)) return route.abort();
    return route.fulfill({
      body: files.get(path),
      contentType: path.endsWith('wasm') ? 'application/wasm' : 'text/javascript',
    });
  });
  await page.goto('http://127.0.0.1:4747/');
  await page.waitForTimeout(2000);
  let scene;
  const sceneState = async () =>
    scene.evaluate(() => ({
      engine: document.querySelector('#engine').textContent,
      fps: document.querySelector('#fps').textContent,
      size: [document.querySelector('#cell').width, document.querySelector('#cell').height],
      time: document.querySelector('#now').textContent,
      visibility: document.visibilityState,
    }));
  if (options.render) {
    scene = await browser.newPage({ viewport: { width: 1180, height: 720 } });
    await scene.goto(new URL('../dist/cell-odyssey.html#explorer', import.meta.url).href);
    await scene.locator('#play:enabled').waitFor();
    await scene.locator('#quality').click();
    await scene.locator('[data-quality=high]').click();
    await scene.keyboard.press('Escape');
    await scene.waitForFunction(
      () =>
        document.querySelector('#engine').textContent === 'WebGPU' &&
        parseInt(document.querySelector('#fps').textContent) > 0,
      null,
      { timeout: 15000 },
    );
    await scene.waitForTimeout(2000);
  }
  const before = scene ? await sceneState() : null;
  const result = await page.evaluate(
    async (args) => (await import('./bench.mjs')).start(...args),
    [sources, options],
  );
  if (scene) {
    const after = await sceneState();
    if (
      !parseInt(after.fps) ||
      after.engine !== 'WebGPU' ||
      after.visibility !== 'visible' ||
      before.time === after.time
    )
      throw Error('Expected active WebGPU scene: ' + JSON.stringify({ before, after }));
    result.render = { before, after };
  }
  const record = {
    date: new Date().toISOString(),
    browser: browser.version(),
    args,
    cpu: cpus()[0].model,
    platform: process.platform,
    sourceSha256: digest.digest('hex'),
    options,
    ...result,
  };
  if (output)
    await writeFile(
      output,
      JSON.stringify(record, (_, v) =>
        typeof v === 'number' && Math.abs(v) >= 1e-5 ? Number(v.toFixed(6)) : v,
      ) + '\n',
    );
} finally {
  await browser.close();
}

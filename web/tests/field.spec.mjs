import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { initSync, Tracer } from '../public/pkg/vita_wasm.js';
import { cytosol, STRIDE } from '../src/space/field-grid.ts';
import { tracerMap } from '../src/space/tracer-map.ts';

const entry = fileURLToPath(new URL('../src/space/field.ts', import.meta.url));
let TracerField;
test.beforeAll(async () => {
  initSync({ module: readFileSync(new URL('../public/pkg/vita_wasm_bg.wasm', import.meta.url)) });
  // Mirror the bundle's layout in memory while exercising the real generated bindings.
  const bundle = await build({
    entryPoints: [entry],
    write: false,
    bundle: true,
    format: 'esm',
    define: {
      'import.meta.url': JSON.stringify(new URL('../public/explorer.js', import.meta.url).href),
    },
  });
  const data = Buffer.from(bundle.outputFiles[0].contents).toString('base64');
  ({ TracerField } = await import('data:text/javascript;base64,' + data));
});

test('CPU field topology reflects at both organelles and exchanges only at the membrane', () => {
  const handle = new Tracer();
  const { count, positions, mesh, sites } = cytosol(handle);
  handle.free();
  expect(count).toBe(12_199);
  expect(sites.filter((x) => x > 0)).toHaveLength(497);
  let wrong = 0,
    inlet = 0,
    outlet = 0;
  for (let i = 0; i < count; i++) {
    const [x, y, z] = positions.subarray(3 * i, 3 * i + 3);
    const outer = (a, b, c) => (a / 2.55) ** 2 + (b / 2.28) ** 2 + (c / 2.22) ** 2 > 1;
    if (
      outer(x, y, z) ||
      Math.hypot(x + 0.73, y - 0.42, z - 0.18) <= 0.79 ||
      Math.hypot(x - 0.87, y + 0.56, z - 0.04) <= 0.78
    )
      wrong++;
    let faces = 0;
    for (let d = 0; d < 6; d++) {
      const j = mesh[STRIDE * i + d];
      const xyz = [x, y, z];
      xyz[d >> 1] += d % 2 ? -0.16 : 0.16;
      if (outer(...xyz)) faces++;
      if (i === j) continue;
      if (
        mesh[STRIDE * j + (d ^ 1)] !== i ||
        xyz.some((q, k) => Math.abs(q - positions[3 * j + k]) > 1e-6)
      )
        wrong++;
    }
    if (mesh[STRIDE * i + 7] !== faces || mesh[STRIDE * i + 6] !== (x < -1.6 && z > 0 ? faces : 0))
      wrong++;
    inlet += mesh[STRIDE * i + 6];
    outlet += mesh[STRIDE * i + 7];
  }
  expect({ wrong, inlet, outlet }).toEqual({ wrong: 0, inlet: 356, outlet: 4064 });
});

test('CPU field rejects untrusted GPU candidates atomically in Wasm', () => {
  const handle = new Tracer();
  const original = handle.report();
  const rejected = (v, code) => {
    let failure;
    try {
      handle.advance(1, true, true, true, v);
    } catch (error) {
      failure = JSON.parse(error);
    }
    expect(failure?.code).toBe(code);
    expect(handle.report()).toBe(original);
  };
  rejected(new Float32Array(4), 'FieldSize');
  const second = new Tracer();
  second.advance(1, true, true, true);
  const good = second.values();
  const bad = good.slice();
  bad[1] = 5;
  rejected(bad, 'InvalidInventory');
  bad[1] = NaN;
  rejected(bad, 'InvalidInventory');
  bad[1] = 0;
  bad[3] += 0.01;
  rejected(bad, 'GpuMismatch');
  const biased = good.slice();
  for (let i = 0; i < biased.length; i += 4) biased[i] += 1e-5;
  rejected(biased, 'BalanceError');
  handle.advance(1, true, true, true, good);
  expect(JSON.parse(handle.report()).steps).toBe(1);
  handle.free();
  second.free();
});

test('CPU field closes the open-system balance, reverses flow and preserves occupancy bounds', async () => {
  const f = await TracerField.create({ backend: 'cpu' });
  let x;
  for (let i = 0; i < 4; i++) x = await f.advance(64);
  expect(x.timeS).toBe(2.56);
  expect(x.diagnostics.netIn).toBeCloseTo(33.4134509794, 8);
  expect(x.diagnostics.bound).toBeCloseTo(2.9252444134, 8);
  expect(x.diagnostics.product).toBeCloseTo(2.3792271571, 8);
  expect(x.bound.every((b, i) => b >= 0 && b <= x.sites[i])).toBe(true);
  const map = tracerMap(x);
  expect(x.inlet.reduce((sum, faces) => sum + faces, 0)).toEqual(356);
  expect(map.exchange(x)).toBe('in');
  expect(map.occupancy(x, 'near')).toBeGreaterThan(map.occupancy(x, 'far'));
  expect(() => tracerMap({ ...x, inlet: new Uint8Array(x.inlet.length) })).toThrow(/landmark/);
  f.setControls({ pulse: false });
  expect(map.exchange(f.snapshot())).toBe('out');
  const wash = await f.advance(64);
  expect(wash.diagnostics.netIn).toBeLessThan(x.diagnostics.netIn);
  f.setControls({ transport: false });
  const closed = await f.advance(64);
  expect(map.exchange(closed)).toBe('closed');
  expect(closed.diagnostics.netIn).toEqual(wash.diagnostics.netIn);
  expect(closed.diagnostics.product).toBeGreaterThan(wash.diagnostics.product);
  expect(Math.abs(closed.diagnostics.residual)).toBeLessThan(1e-10);
  f.setControls({ processing: false });
  f.reset();
  const capture = await f.advance(64);
  expect(capture.diagnostics.bound).toBeGreaterThan(0);
  expect(capture.diagnostics.product).toBe(0);
  expect(capture.diagnostics.netIn).toBe(0);
  expect(Math.abs(capture.diagnostics.residual)).toBeLessThan(1e-10);
  f.dispose();
});

test('CPU field rejects malformed inputs, isolates public arrays and replays deterministically', async () => {
  await expect(TracerField.create({ backend: 'other' })).rejects.toMatchObject({
    code: 'InvalidInput',
  });
  await expect(TracerField.create({ puls: false })).rejects.toMatchObject({ code: 'InvalidInput' });
  const f = await TracerField.create({ backend: 'cpu' });
  for (const bad of [null, [], { pulse: 'false' }, { processing: undefined }, { newKey: 1 }]) {
    expect(() => f.setControls(bad)).toThrow(/InvalidInput/);
  }
  for (const bad of [0, -1, 1.1, '2', 3n, NaN, Infinity, 65]) {
    await expect(f.advance(bad)).rejects.toMatchObject({ code: 'InvalidInput' });
  }
  const initial = f.snapshot();
  expect(initial.steps).toBe(0);
  initial.positions.fill(NaN);
  initial.substrate.fill(0);
  initial.sites.fill(-1);
  const split = await f.advance(7);
  expect(split.positions.every(Number.isFinite)).toBe(true);
  expect(split.sites.every((x) => x >= 0)).toBe(true);
  const after = await f.advance(9);
  f.reset();
  const replay = await f.advance(16);
  for (const key of ['substrate', 'bound', 'product']) {
    expect(replay[key].every((x, i) => x === after[key][i])).toBe(true);
  }
  f.dispose();
  expect(() => f.snapshot()).toThrow(/Disposed/);
  await expect(f.advance()).rejects.toMatchObject({ code: 'Disposed' });
});

test('WebGPU field agrees with a full CPU replay, cancels stale work and recovers from loss', async ({
  page,
}) => {
  test.skip(!process.env.WEBGPU, 'Opt in to the non-fallback adapter with WEBGPU=1');
  // This compute test needs a secure origin. The real Wasm engine runs without a renderer.
  await page.route('**/__field__', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<html></html>' }),
  );
  await page.waitForTimeout(1900); // Linux Vulkan discovery after cold browser launch.
  await page.goto('/__field__');
  const bundle = await build({
    entryPoints: [entry],
    define: { 'import.meta.url': 'location.href' },
    write: false,
    bundle: true,
    format: 'iife',
    globalName: 'lab',
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const evidence = await page.evaluate(async () => {
    let device;
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...args) {
      device = await request.apply(this, args);
      return device;
    };
    const gpu = await lab.TracerField.create({ backend: 'webgpu' });
    GPUAdapter.prototype.requestDevice = request;
    const cpu = await lab.TracerField.create({ backend: 'cpu' });
    let max = 0,
      residual = 0;
    for (let i = 0; i < 16; i++) {
      const change =
        i === 4
          ? { pulse: false }
          : i === 8
            ? { transport: false }
            : i === 12
              ? { processing: false }
              : {};
      gpu.setControls(change);
      cpu.setControls(change);
      const n = 64 - (i % 2);
      const a = await gpu.advance(n),
        b = await cpu.advance(n);
      if (a.backend !== 'webgpu') throw new Error(a.fallbackReason);
      for (const key of ['substrate', 'bound', 'product']) {
        for (let j = 0; j < a[key].length; j++)
          max = Math.max(max, Math.abs(a[key][j] - b[key][j]));
      }
      residual = Math.max(residual, Math.abs(a.diagnostics.residual));
    }
    const steps = gpu.snapshot().steps;
    const pending = gpu.advance(4);
    const busy = gpu.advance(1).catch((error) => error.code);
    gpu.reset();
    const canceled = await pending;
    cpu.reset();
    device.destroy();
    await device.lost;
    const recovered = await gpu.advance(5),
      expected = await cpu.advance(5);
    gpu.dispose();
    cpu.dispose();
    return {
      steps,
      max,
      residual,
      busy: await busy,
      resetStep: canceled.steps,
      fallback: recovered.fallbackReason,
      backend: recovered.backend,
      step: recovered.steps,
      exact: ['substrate', 'bound', 'product'].every((k) =>
        recovered[k].every((x, i) => x === expected[k][i]),
      ),
    };
  });
  console.log('WebGPU tracer', evidence);
  expect(evidence).toMatchObject({
    steps: 1016,
    busy: 'Busy',
    resetStep: 0,
    backend: 'cpu',
    step: 5,
    exact: true,
  });
  expect(evidence.fallback).toContain('WebGPU steps 0–5');
  expect(evidence.max).toBeLessThan(1e-4);
  expect(evidence.residual).toBeLessThan(1e-4);
});

test('field worker freezes controls, orders a reset behind in-flight work and isolates projections', async ({
  page,
}) => {
  await page.route('**/__field__', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<html></html>' }),
  );
  if (process.env.WEBGPU) await page.waitForTimeout(1900);
  await page.goto('/__field__');
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('../src/space/field-client.ts', import.meta.url))],
    write: false,
    bundle: true,
    format: 'iife',
    globalName: 'lab',
    define: { 'import.meta.url': 'location.href' },
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const client = await lab.FieldClient.create();
    const initial = client.snapshot();
    initial.positions.fill(NaN);
    initial.substrate.fill(0);
    const advancing = client.advance(4);
    const busy = client.advance(1).catch((error) => error.code);
    client.setControls({ transport: false, processing: false });
    const open = await advancing;
    const stale = client.advance(32);
    client.reset();
    const fresh = client.snapshot();
    const closed = await client.advance(5);
    const interrupted = client.advance(2).catch((error) => error.code);
    client.dispose();
    return {
      backend: open.backend,
      fallback: open.fallbackReason,
      entered: open.diagnostics.netIn,
      busy: await busy,
      stale: (await stale).steps,
      reset: fresh.steps,
      closed: closed.steps,
      uptake: closed.diagnostics.netIn,
      product: closed.diagnostics.product,
      bound: closed.diagnostics.bound,
      disposed: await interrupted,
      intact: fresh.positions.every(Number.isFinite) && fresh.substrate.some((x) => x > 0),
    };
  });
  expect(result).toMatchObject({
    busy: 'Busy',
    stale: 0,
    reset: 0,
    closed: 5,
    uptake: 0,
    product: 0,
    disposed: 'Disposed',
    intact: true,
  });
  expect(result.entered).toBeGreaterThan(0);
  expect(result.bound).toBeGreaterThan(0);
  if (process.env.WEBGPU) expect(result.backend, result.fallback ?? '').toBe('webgpu');
});

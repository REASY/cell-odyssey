import init, { Product } from './pkg/ozaki_bench.js';
import { pipelines, workload, layout } from './device.mjs';
import { exact, fixtures, inputs } from './oracle.mjs';

const assert = (ok, why) => {
  if (!ok) throw Error(why);
};
const now = () => performance.now();
function finite(values) {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += Math.abs(values[i]);
  assert(Number.isFinite(sum), 'Nonfinite matrix output');
  return sum;
}

async function checks(device, programs, timing) {
  const report = [];
  for (const {
    id,
    shape,
    ab: [a, b],
  } of fixtures()) {
    const cpu = new Product(...shape, a, b);
    assert(cpu.simd(), 'Rebuild Wasm with SIMD128');
    const gpu = workload(device, programs, shape, timing);
    try {
      cpu.multiply();
      const reference = cpu.result();
      const { values, truncated } = await gpu.run(a, b);
      const repeated = await gpu.run(a, b, true);
      let lost = 0,
        maxError = 0,
        cpuError = 0;
      for (let i = 0; i < values.length; i++) {
        const quantized = exact(a, b, shape, i, true),
          full = exact(a, b, shape, i, false);
        assert(
          Object.is(values[i], quantized) && Object.is(values[i], repeated.values[i]),
          id + '[' + i + '] GPU ' + values[i] + ' != quantized oracle ' + quantized,
        );
        const [, k, n] = shape;
        let sequential = 0;
        for (let p = 0; p < k; p++)
          sequential += a[Math.floor(i / n) * k + p] * b[p * n + (i % n)];
        assert(reference[i] === sequential, id + ' CPU SIMD mismatch at ' + i);
        if (full !== values[i]) lost++;
        maxError = Math.max(maxError, Math.abs(full - values[i]));
        cpuError = Math.max(cpuError, Math.abs(full - reference[i]));
      }
      assert(
        truncated === repeated.truncated &&
          truncated ===
            ['cancellation', 'extreme exponents', 'exponent spread', 'discarded low bit'].includes(
              id,
            ),
        id + ' truncation flag',
      );
      if (id === 'cancellation')
        assert(values[0] === 0 && exact(a, b, shape, 0, false) === 2 ** -60, 'lost term');
      else if (!truncated) assert(!lost, id + ' unexpected truncation');
      report.push({ id, truncated, outputs: values.length, lost, maxError, cpuError });
    } finally {
      gpu.destroy();
      cpu.free();
    }
  }
  return report;
}

export async function start(sources, options) {
  const begin = now();
  if (new Uint8Array(Uint32Array.of(1).buffer)[0] !== 1) throw Error('Little endian host required');
  await init();
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter || adapter.info.isFallbackAdapter) throw Error('No hardware WebGPU adapter');
  const { vendor, architecture, description } = adapter.info;
  const timing = adapter.features.has('timestamp-query') && !options.noTiming;
  const packed = navigator.gpu.wgslLanguageFeatures?.has('packed_4x8_integer_dot_product') === true;
  const needed = Math.max(
    0,
    ...options.shapes.flatMap((shape) => Object.values(layout(...shape).sizes)),
  );
  const limit = Math.min(adapter.limits.maxStorageBufferBindingSize, adapter.limits.maxBufferSize);
  if (needed > limit) throw Error('Insufficient adapter buffer limit: ' + limit + ' < ' + needed);
  const device = await adapter.requestDevice({
    requiredFeatures: timing ? ['timestamp-query'] : [],
    requiredLimits:
      needed > 134217728
        ? { maxStorageBufferBindingSize: needed, maxBufferSize: Math.max(268435456, needed) }
        : {},
  });
  let error;
  device.lost.then((info) => (error = 'GPU device lost: ' + info.message));
  device.onuncapturederror = (e) => {
    error = e.error.message;
  };
  const deviceMs = now() - begin;
  // Exercise both full SIMD tiles and edge paths before selecting test shapes.
  const warm = [129, 128, 129];
  const baseline = new Product(...warm, ...inputs(warm, 'exact'));
  try {
    for (let i = 0; i < 256; i++) baseline.multiply();
    finite(baseline.result());
  } finally {
    baseline.free();
  }
  const results = {
    vendor,
    architecture,
    description,
    timing,
    packed,
    limit,
    deviceMs,
    workgroupStorageLimit: device.limits.maxComputeWorkgroupStorageSize,
    crossOriginIsolated,
    variants: [],
  };
  try {
    for (const usePacked of packed ? [true, false] : [false]) {
      const compile = now();
      const programs = await pipelines(device, sources, usePacked);
      const compileMs = now() - compile;
      const t = now();
      const validation = await checks(device, programs, timing);
      if (error) throw Error(error);
      const variant = {
        kernel: usePacked ? 'packed' : 'scalar',
        compileMs,
        validationMs: now() - t,
        validation,
        measurements: [],
      };
      results.variants.push(variant);
      console.log('Verified ' + variant.kernel + ' on ' + vendor + ' ' + architecture);
      for (const shape of options.shapes) {
        if (!usePacked && packed && !options.both) continue;
        const result = await measure(device, programs, timing, shape, options, sources.r1);
        if (error) throw Error(error);
        variant.measurements.push(result);
        console.log(variant.kernel + ' ' + shape.join('x') + ' ' + JSON.stringify(result.summary));
      }
    }
    return results;
  } finally {
    device.destroy();
  }
}

// Nearest-rank p95. Use the ratio of each pair before taking the median.
function quantile(raw, p) {
  const s = raw.slice().sort((a, b) => a - b),
    n = s.length;
  return p === 0.5 ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : s[Math.ceil(p * n) - 1];
}
function statistics(samples) {
  const col = (i) => samples.map((x) => x[i]);
  const q = (i, p = 0.5) => quantile(col(i), p);
  const speed = quantile(
    samples.map((x) => x[0] / x[1]),
    0.5,
  );
  return {
    cpu: q(0),
    gpu: q(1),
    p95cpu: q(0, 0.95),
    p95gpu: q(1, 0.95),
    speed,
    passes: samples[0].slice(2).map((_, i) => q(i + 2)),
  };
}
async function measure(device, programs, timing, shape, options, r1) {
  const [a, b] = inputs(shape, 'exact');
  const reaction = shape[0] === 119 && shape[1] === 102;
  if (reaction) a.set(r1);
  const begin = now();
  const cpu = new Product(...shape, a, b);
  const cpuSetupMs = now() - begin;
  const initStart = now();
  const gpu = workload(device, programs, shape, timing);
  const gpuSetupMs = now() - initStart;
  try {
    let normCpu, normGpu;
    let cv, gv;
    function host() {
      const t = now();
      cpu.multiply();
      cv = cpu.result();
      const norm = finite(cv);
      const elapsed = now() - t;
      if (normCpu !== undefined) assert(norm === normCpu, 'Nondeterministic CPU result');
      normCpu = norm;
      return elapsed;
    }
    async function accelerator() {
      const t = now();
      const { values, ms, truncated } = await gpu.run(a, b);
      assert(!truncated, 'Unexpected input loss in timed workload');
      gv = values;
      const norm = finite(gv);
      const elapsed = now() - t;
      if (normGpu !== undefined) assert(norm === normGpu, 'Nondeterministic GPU result');
      normGpu = norm;
      return [elapsed, ...ms];
    }
    const first = [host(), ...(await accelerator())];
    const checked = Math.min(32, gv.length);
    let cpuMaxError = 0;
    for (let j = 0; j < checked; j++) {
      const index = Math.floor((j * (gv.length - 1)) / Math.max(1, checked - 1));
      const expected = exact(a, b, shape, index, false);
      assert(gv[index] === expected, 'Incorrect GPU sample ' + index + ' for ' + shape.join('x'));
      cpuMaxError = Math.max(cpuMaxError, Math.abs(cv[index] - expected));
    }
    let maxDifference = 0;
    for (let i = 0; i < gv.length; i++)
      maxDifference = Math.max(maxDifference, Math.abs(gv[i] - cv[i]));
    // Bound the binary64 sequential multiply/add error using |AB| <= 4K
    // for the dense fixture, 20K for the integer reaction coefficients.
    assert(
      maxDifference <= (2 * shape[1] + 2) * Number.EPSILON * (reaction ? 20 : 4) * shape[1],
      'Outside CPU forward error bound',
    );
    for (let j = 0; j < 3; j++) {
      host();
      await accelerator();
    }
    const rows = [];
    for (let j = 0; j < options.repeats; j++) {
      if (j % 2 === 0) rows.push([host(), ...(await accelerator())]);
      else {
        const result = await accelerator();
        rows.push([host(), ...result]);
      }
    }
    return {
      shape,
      reaction,
      deviceBufferBytes: gpu.bytes,
      cpuSetupMs,
      gpuSetupMs,
      first,
      checked,
      cpuMaxError,
      maxDifference,
      summary: statistics(rows),
      rows,
    };
  } finally {
    cpu.free();
    gpu.destroy();
  }
}

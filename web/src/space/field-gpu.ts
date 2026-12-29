/// <reference types="@webgpu/types" />
import { STRIDE, type Grid } from './field-grid';

const WIDTH = 64;
const header = `
struct Params { transport: vec4f, chemistry: vec4f }
@group(0) @binding(0) var<storage, read> src: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> dst: array<vec4f>;
@group(0) @binding(2) var<storage, read> mesh: array<u32>;
@group(0) @binding(3) var<uniform> params: Params;
@compute @workgroup_size(${WIDTH})
fn advance(@builtin(global_invocation_id) id: vec3u) {
  let n = id.x;
  if (n >= arrayLength(&src)) { return; }
`;
const shader =
  header +
  `
  let i = n * ${STRIDE}u;
  let old = src[n];
  let t = params.transport;
  let k = params.chemistry;
  var lap = vec2f(0.0);
  for (var d = 0u; d < 6u; d++) {
    lap += src[mesh[i+d]].xz - old.xz;
  }
  let exchange = vec2f(t.z * f32(mesh[i+6]) * (k.w - old.x), -t.w * f32(mesh[i+7]) * old.z);
  let moved = old.xz + t.xy * lap + exchange;
  let free = f32(mesh[i+8]) - old.y;
  let capture = k.x * moved.x * free / (1.0 + k.x * (moved.x + free));
  let release = k.y * old.y;
  let converted = k.z * old.y;
  dst[n] = vec4f(moved.x - capture + release, old.y + capture - release - converted,
                 moved.y + converted, old.w + exchange.x + exchange.y);
}`;

// Independent x-fastest, no-flux 3³ grids. The z and w lanes carry
// per-cell mobility and inlet coefficients through every dispatch.
const populationShader =
  header +
  `
  let i = mesh[n];
  let old = src[n];
  let t = params.transport;
  var lap = vec2f(0.0);
  for (var stride = 1u; stride <= 9u; stride *= 3u) {
    let axis = (i / stride) % 3u;
    if (axis > 0u) { lap += src[n-stride].xy - old.xy; }
    if (axis < 2u) { lap += src[n+stride].xy - old.xy; }
  }
  var next = old.xy + t.xy * old.z * lap;
  if (i % 3u == 0u) { next.x += t.z * old.w; }
  if (i < 9u) { next.y += t.w * old.w; }
  if (i % 3u == 2u) { next.x -= params.chemistry.x * old.x; }
  if (i >= 12u && i <= 14u) { next.y -= params.chemistry.y * old.y; }
  dst[n] = vec4f(next, old.zw);
}`;

async function deadline<T>(pending: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('WebGPU timeout after 10 s')), 10_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function checked<T>(device: GPUDevice, work: () => Promise<T>) {
  device.pushErrorScope('out-of-memory');
  device.pushErrorScope('validation');
  try {
    return await work();
  } finally {
    const [validation, memory] = await Promise.all([
      device.popErrorScope(),
      device.popErrorScope(),
    ]);
    const error = validation ?? memory;
    if (error) throw new Error(error.message, { cause: error });
  }
}

/** The owner validates readback before publishing. No shader invocation writes
 * a neighbour's storage and each ordered dispatch swaps the buffer roles. */
export async function openGpu(
  grid: Pick<Grid, 'count' | 'mesh'>,
  mode: 'tracer' | 'population' = 'tracer',
) {
  if (!globalThis.navigator?.gpu) throw new Error('WebGPU unavailable');
  const adapter = await deadline(navigator.gpu.requestAdapter());
  if (!adapter) throw new Error('No WebGPU adapter');
  if (mode === 'tracer' && adapter.info?.isFallbackAdapter) throw new Error('Software adapter');
  const pending = adapter.requestDevice();
  const device = await deadline(pending).catch((error) => {
    void pending.then(
      (late) => late.destroy(),
      () => {},
    );
    throw error;
  });
  let failure: string | undefined;
  void device.lost.then((info) => {
    failure = `WebGPU device lost (${info.reason}) ${info.message}`;
  });
  device.addEventListener('uncapturederror', (event) => {
    failure = event.error.message;
  });
  const ensureLive = () => {
    if (failure !== undefined) throw new Error(failure);
  };

  try {
    return await deadline(
      checked(device, async () => {
        const groups = Math.ceil(grid.count / WIDTH);
        const size = 16 * grid.count;
        const limit = device.limits;
        if (
          groups > limit.maxComputeWorkgroupsPerDimension ||
          WIDTH > limit.maxComputeWorkgroupSizeX ||
          WIDTH > limit.maxComputeInvocationsPerWorkgroup ||
          Math.max(size, grid.mesh.byteLength) >
            Math.min(limit.maxBufferSize, limit.maxStorageBufferBindingSize)
        ) {
          throw new Error('Field exceeds WebGPU device limits');
        }
        const module = device.createShaderModule({
          code: mode === 'population' ? populationShader : shader,
        });
        const pipeline = await device.createComputePipelineAsync({
          layout: 'auto',
          compute: { module, entryPoint: 'advance' },
        });
        const { COPY_SRC, COPY_DST, STORAGE, MAP_READ, UNIFORM } = GPUBufferUsage;
        const mesh = device.createBuffer({ size: grid.mesh.byteLength, usage: STORAGE | COPY_DST });
        device.queue.writeBuffer(mesh, 0, grid.mesh.slice());
        const params = device.createBuffer({ size: 32, usage: UNIFORM | COPY_DST });
        const a = device.createBuffer({ size, usage: STORAGE | COPY_SRC | COPY_DST });
        const b = device.createBuffer({ size, usage: STORAGE | COPY_SRC });
        const read = device.createBuffer({ size, usage: MAP_READ | COPY_DST });
        const bind = (src: GPUBuffer, dst: GPUBuffer) =>
          device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [src, dst, mesh, params].map((buffer, binding) => ({
              binding,
              resource: { buffer },
            })),
          });
        const forward = bind(a, b),
          backward = bind(b, a);
        ensureLive();
        return {
          software: !!adapter.info?.isFallbackAdapter,
          dispose: () => device.destroy(),
          trial: (source: Float32Array, r: Float32Array, steps: number) =>
            deadline(
              checked(device, async () => {
                ensureLive();
                const input = new Float32Array(source);
                if (mode === 'tracer') for (let n = 3; n < input.length; n += 4) input[n] = 0;
                device.queue.writeBuffer(a, 0, input);
                device.queue.writeBuffer(params, 0, r.slice());
                const encoder = device.createCommandEncoder();
                const pass = encoder.beginComputePass();
                pass.setPipeline(pipeline);
                for (let n = 0; n < steps; n++) {
                  pass.setBindGroup(0, n % 2 ? backward : forward);
                  pass.dispatchWorkgroups(groups);
                }
                pass.end();
                encoder.copyBufferToBuffer(steps % 2 ? b : a, 0, read, 0, size);
                device.queue.submit([encoder.finish()]);
                await read.mapAsync(GPUMapMode.READ);
                try {
                  ensureLive();
                  return new Float32Array(read.getMappedRange()).slice();
                } finally {
                  read.unmap();
                }
              }),
            ),
        };
      }),
    );
  } catch (error) {
    device.destroy();
    throw error;
  }
}

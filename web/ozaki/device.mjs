import { shaders, primes, maxK } from './kernels.mjs';
const align = (n) => Math.ceil(n / 32) * 32;

export function layout(m, k, n) {
  if (
    ![m, k, n].every(Number.isSafeInteger) ||
    m < 1 ||
    m > 2048 ||
    k < 1 ||
    k > maxK ||
    n < 1 ||
    n > 2048
  )
    throw new RangeError('InvalidShape: ' + [m, k, n].join('x'));
  const pm = align(m),
    pn = align(n),
    q = align(k) / 4,
    axes = pm + pn,
    plane = q * axes;
  return {
    dims: Uint32Array.of(m, k, n, pm, pn, q, axes, plane),
    sizes: {
      a: m * k * 8,
      b: k * n * 8,
      scale: axes * 4,
      loss: 4,
      packed: plane * 4 * primes.length,
      dots: pm * pn * 4 * primes.length,
      out: m * n * 8,
    },
    groups: [
      [axes],
      [axes / 8, q / 8],
      [pn / 32, pm / 32, primes.length],
      [Math.ceil(n / 8), Math.ceil(m / 8)],
    ],
  };
}

export async function pipelines(device, sources, packed) {
  const modules = shaders(sources, packed).map((code) => device.createShaderModule({ code }));
  for (const module of modules) {
    const errors = (await module.getCompilationInfo()).messages.filter((x) => x.type === 'error');
    if (errors.length) throw Error(errors.map((x) => x.lineNum + ': ' + x.message).join('\n'));
  }
  return Promise.all(
    ['scale', 'encode', 'multiply', 'decode'].map((entryPoint, i) =>
      device.createComputePipelineAsync({
        label: entryPoint,
        layout: 'auto',
        compute: { module: modules[[0, 0, 1, 2][i]], entryPoint },
      }),
    ),
  );
}

export function workload(device, pipelines, shape, timing) {
  const { sizes, dims, groups } = layout(...shape);
  const { STORAGE, UNIFORM, COPY_SRC, COPY_DST, MAP_READ, QUERY_RESOLVE } = GPUBufferUsage;
  for (const [label, size] of Object.entries(sizes)) {
    if (size > Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize))
      throw RangeError('BufferLimit: ' + label + ' requires ' + size + ' bytes');
  }
  const allocated = [];
  function buffer(label, size, usage) {
    const b = device.createBuffer({ label, size, usage });
    allocated.push(b);
    return b;
  }
  const params = buffer('shape', dims.byteLength, UNIFORM | COPY_DST);
  device.queue.writeBuffer(params, 0, dims);
  const b = Object.fromEntries(
    Object.entries(sizes).map(([key, size]) => [
      key,
      buffer(
        key,
        size,
        STORAGE |
          (key === 'loss'
            ? COPY_SRC | COPY_DST
            : ['a', 'b'].includes(key)
              ? COPY_DST
              : key === 'out'
                ? COPY_SRC
                : 0),
      ),
    ]),
  );
  const entries = [
    [params, b.a, b.b, b.scale],
    [params, b.a, b.b, b.scale, b.packed, b.loss],
    [params, b.packed, b.dots],
    [params, b.dots, b.scale, b.out],
  ];
  const bindings = pipelines.map((pipe, i) =>
    device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: entries[i].map((buffer, binding) => ({ binding, resource: { buffer } })),
    }),
  );
  const querySet = timing ? device.createQuerySet({ type: 'timestamp', count: 8 }) : null;
  const timestamps = timing ? buffer('timestamps', 64, QUERY_RESOLVE | COPY_SRC) : null;
  const stage = buffer('stage', sizes.out + 8 + (timing ? 64 : 0), COPY_DST | MAP_READ);
  const bytes = allocated.reduce((s, buf) => s + buf.size, 0);
  let filled = false;
  async function run(a, right, reuse = false) {
    if (reuse && !filled) throw Error('Uninitialized packed operands');
    if (!reuse) {
      if (a.byteLength !== sizes.a || right.byteLength !== sizes.b)
        throw Error('Invalid matrix byte lengths');
      device.queue.writeBuffer(b.a, 0, a);
      device.queue.writeBuffer(b.b, 0, right);
    }
    const encoder = device.createCommandEncoder();
    if (!reuse) encoder.clearBuffer(b.loss);
    for (let i = reuse ? 2 : 0; i < 4; i++) {
      const pass = encoder.beginComputePass(
        timing
          ? {
              timestampWrites: {
                querySet,
                beginningOfPassWriteIndex: 2 * i,
                endOfPassWriteIndex: 2 * i + 1,
              },
            }
          : {},
      );
      pass.setPipeline(pipelines[i]);
      pass.setBindGroup(0, bindings[i]);
      pass.dispatchWorkgroups(...groups[i]);
      pass.end();
    }
    encoder.copyBufferToBuffer(b.out, 0, stage, 0, sizes.out);
    encoder.copyBufferToBuffer(b.loss, 0, stage, sizes.out, 4);
    if (timing) {
      const start = reuse ? 4 : 0;
      encoder.resolveQuerySet(querySet, start, 8 - start, timestamps, 0);
      encoder.copyBufferToBuffer(timestamps, 0, stage, sizes.out + 8 + start * 8, (8 - start) * 8);
    }
    device.queue.submit([encoder.finish()]);
    await stage.mapAsync(GPUMapMode.READ);
    try {
      const memory = stage.getMappedRange();
      const values = new Float64Array(memory, 0, sizes.out / 8).slice();
      const ms = [];
      if (timing) {
        const ts = new BigUint64Array(memory, sizes.out + 8, 8);
        for (let i = 0; i < 8; i += 2)
          ms.push(reuse && i < 4 ? 0 : Number(ts[i + 1] - ts[i]) / 1e6);
      }
      filled = true;
      return { values, ms, truncated: new Uint32Array(memory, sizes.out, 1)[0] !== 0 };
    } finally {
      stage.unmap();
    }
  }
  return {
    run,
    bytes,
    destroy() {
      querySet?.destroy();
      for (const b of allocated) b.destroy();
    },
  };
}

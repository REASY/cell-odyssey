import { z } from 'zod';
import { loadWasm } from '../runtime';
import { cytosol, FIELD_DT_S, type FieldControls, type Grid } from './field-grid';
import type { Tracer } from '../../public/pkg/vita_wasm.js';
import { openGpu } from './field-gpu';
import { controls, count, report } from './field-protocol';

export { FIELD_DT_S, type FieldControls };

const options = z.strictObject({
  backend: z.enum(['auto', 'cpu', 'webgpu']).default('auto'),
  transport: z.boolean().default(true),
  pulse: z.boolean().default(true),
  processing: z.boolean().default(true),
});

type Failure = 'InvalidInput' | 'Busy' | 'Disposed' | 'EngineFailure';
export class FieldError extends Error {
  readonly code: Failure;
  readonly step: number;
  constructor(code: Failure, step: number, detail: string, cause?: unknown) {
    super(`${code} at tracer step ${step} · ${detail}`, { cause });
    this.name = 'FieldError';
    this.code = code;
    this.step = step;
  }
}

type Diagnostics = Readonly<{
  /** Amounts in µM·µm³. netIn is signed substrate entry minus product efflux. */
  substrate: number;
  bound: number;
  product: number;
  initial: number;
  netIn: number;
  residual: number;
  /** Largest voxel discrepancy in µM across accepted GPU intervals since reset. */
  maxGpuError: number;
}>;
export type FieldSnapshot = Readonly<{
  steps: number;
  timeS: number;
  backend: 'cpu' | 'webgpu';
  fallbackReason: string | null;
  controls: FieldControls;
  diagnostics: Diagnostics;
  /** Exposed substrate exchange faces per voxel and the two bath levels in µM. */
  inlet: Uint8Array<ArrayBuffer>;
  bath: Readonly<{ high: number; low: number }>;
  /** Copy of xyz triplets in µm, one per cytosolic voxel. All four fields use µM. */
  positions: Float32Array<ArrayBuffer>;
  sites: Float32Array<ArrayBuffer>;
  substrate: Float32Array<ArrayBuffer>;
  bound: Float32Array<ArrayBuffer>;
  product: Float32Array<ArrayBuffer>;
}>;

/** An isolated tracer experiment. Each advance freezes one control interval.
 * GPU and CPU trials start from the same accepted inventory, including rounding. */
export class TracerField {
  readonly #grid: Grid;
  readonly #engine: Tracer;
  readonly #coefficients: typeof Tracer.coefficients;
  readonly #bath: FieldSnapshot['bath'];
  #gpu?: Awaited<ReturnType<typeof openGpu>>;
  #fallback: string | null = null;
  #steps = 0;
  #busy = false;
  #disposed = false;
  #generation = 0;
  #controls: FieldControls;

  private constructor(
    initial: FieldControls,
    engine: Tracer,
    coefficients: typeof Tracer.coefficients,
  ) {
    this.#controls = initial;
    this.#engine = engine;
    this.#grid = cytosol(engine);
    this.#coefficients = coefficients;
    this.#bath = {
      high: coefficients(true, true, true)[7]!,
      low: coefficients(true, false, true)[7]!,
    };
  }

  static async create(input: z.input<typeof options> = {}): Promise<TracerField> {
    const parsed = options.safeParse(input);
    if (!parsed.success)
      throw new FieldError('InvalidInput', 0, parsed.error.message, parsed.error);
    const { backend, ...initial } = parsed.data;
    const binding = await loadWasm();
    const engine = new binding.Tracer();
    let field: TracerField;
    try {
      field = new TracerField(initial, engine, binding.Tracer.coefficients);
    } catch (cause) {
      engine.free();
      throw cause;
    }
    if (backend !== 'cpu') {
      try {
        field.#gpu = await openGpu(field.#grid);
      } catch (cause) {
        field.#fallback = `WebGPU setup · ${String(cause)}`;
      }
    }
    return field;
  }

  #live() {
    if (this.#disposed) throw new FieldError('Disposed', this.#steps, 'Experiment closed');
  }

  setControls(patch: Partial<FieldControls>) {
    this.#live();
    const parsed = controls.safeParse({ ...this.#controls, ...patch });
    if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !parsed.success) {
      throw new FieldError(
        'InvalidInput',
        this.#steps,
        'Expected a patch of tracer booleans',
        parsed.error,
      );
    }
    this.#controls = parsed.data;
  }

  snapshot(): FieldSnapshot {
    this.#live();
    const { count, sites, positions } = this.#grid;
    const { steps, ...diagnostics } = report.parse(JSON.parse(this.#engine.report()));
    const values = this.#engine.values();
    if (steps !== this.#steps || values.length !== 4 * count) {
      throw new FieldError('EngineFailure', this.#steps, 'Inconsistent tracer projection');
    }
    const substrate = new Float32Array(count),
      bound = new Float32Array(count),
      product = new Float32Array(count);
    for (let n = 0; n < count; n++) {
      substrate[n] = values[4 * n]!;
      bound[n] = values[4 * n + 1]!;
      product[n] = values[4 * n + 2]!;
    }
    return {
      steps: this.#steps,
      timeS: this.#steps * FIELD_DT_S,
      backend: this.#gpu ? 'webgpu' : 'cpu',
      fallbackReason: this.#fallback,
      controls: { ...this.#controls },
      diagnostics,
      inlet: this.#grid.inlet.slice(),
      bath: { ...this.#bath },
      positions: positions.slice(),
      sites: sites.slice(),
      substrate,
      bound,
      product,
    };
  }

  async advance(steps = 1): Promise<FieldSnapshot> {
    this.#live();
    if (this.#busy)
      throw new FieldError('Busy', this.#steps, 'One pending interval per experiment');
    if (!count.safeParse(steps).success || !Number.isSafeInteger(this.#steps + steps)) {
      throw new FieldError('InvalidInput', this.#steps, 'Expected 1–64 whole steps');
    }
    const stop = this.#steps + steps;
    const revision = this.#generation;
    const { transport, pulse, processing } = this.#controls;
    this.#busy = true;
    try {
      if (this.#gpu) {
        try {
          const r = this.#coefficients(transport, pulse, processing);
          const trial = await this.#gpu.trial(this.#engine.values(), r, steps);
          if (revision !== this.#generation) return this.snapshot();
          this.#engine.advance(steps, transport, pulse, processing, trial);
        } catch (cause) {
          if (revision !== this.#generation) return this.snapshot();
          this.#gpu.dispose();
          this.#gpu = undefined;
          this.#fallback = `WebGPU steps ${this.#steps}–${stop} · ${String(cause)}`;
        }
      }
      if (!this.#gpu) {
        try {
          this.#engine.advance(steps, transport, pulse, processing);
        } catch (cause) {
          throw new FieldError('EngineFailure', this.#steps, String(cause), cause);
        }
      }
      this.#steps = stop;
      return this.snapshot();
    } finally {
      this.#busy = false;
    }
  }

  reset() {
    this.#live();
    this.#generation++;
    this.#steps = 0;
    this.#engine.reset();
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#engine.free();
    this.#generation++;
    this.#gpu?.dispose();
    this.#gpu = undefined;
  }
}

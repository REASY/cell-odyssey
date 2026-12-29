import { z } from 'zod';
import { END, command, isLower, type Pair } from '../protocol';
import { loadWasm, simulationWorker } from '../runtime';
import { projection, type DisplayManifest, type Projection } from './projection';
import type { Life } from '../../public/pkg/vita_wasm.js';

function lowerPair(row: Pair) {
  if (!isLower(row)) throw new Error('Missing M9 lower glycolysis data');
  Object.freeze(row.control);
  Object.freeze(row.interruption);
  return row;
}

type LowerPair = ReturnType<typeof lowerPair>;
export type MetaboliteSample = LowerPair['control'];
/** Signed instantaneous µmol/(g dry biomass s), positive along the written arrow. */
export type Reaction = Readonly<DisplayManifest[number] & { rate: number }>;
type Arm = 'control' | 'interruption';
type Row = {
  sample: LowerPair;
  rates: Projection['rates'][number];
  views: Partial<Record<Arm, readonly Reaction[]>>;
};

class MetabolismError extends Error {
  constructor(sequence: number, last: number, cause: unknown) {
    super(
      'M9 request ' +
        sequence +
        ' · last accepted second ' +
        (last < 0 ? 'none' : last) +
        ' · ' +
        String(cause),
      { cause },
    );
    this.name = 'M9ProjectionFailure';
  }
}

/** Paired M9 samples, indexed by accepted solver second. No frame interpolation. */
export class Metabolism {
  readonly #rows: Row[] = [];
  #manifest: DisplayManifest = [];
  readonly #run = crypto.randomUUID();
  #sequence = 0;
  #worker?: Worker;

  constructor(onUpdate: () => void, onFailure: (error: Error) => void) {
    const fail = (cause: unknown) => {
      this.#stop();
      onFailure(new MetabolismError(this.#sequence, this.last, cause));
    };
    try {
      const worker = simulationWorker('metabolism.worker.js');
      this.#worker = worker;
      worker.onerror = (e) => fail(new Error(e.message || 'M9 worker failed'));
      worker.onmessageerror = () => fail(new Error('Cannot decode M9 worker response'));
      worker.onmessage = (event: MessageEvent<unknown>) => {
        try {
          this.#accept(event.data);
          onUpdate();
          if (this.last === END) this.#stop();
          else this.#request();
        } catch (cause) {
          fail(cause);
        }
      };
      this.#request();
    } catch (cause) {
      fail(cause);
    }
  }

  get last(): number {
    return this.#rows.length - 1;
  }

  sample(second: number, arm: Arm): MetaboliteSample | undefined {
    return this.#rows[second]?.sample[arm];
  }

  reactions(second: number, arm: Arm): readonly Reaction[] {
    const row = this.#rows[second];
    if (!row) return [];
    // Keep the compact numeric arrays until this instant is inspected.
    return (row.views[arm] ??= Object.freeze(
      this.#manifest.map((reaction, i) => Object.freeze({ ...reaction, rate: row.rates[arm][i]! })),
    ));
  }

  #request() {
    const load = this.last < 0;
    this.#worker?.postMessage(
      command.parse({
        v: 1,
        run: this.#run,
        sequence: ++this.#sequence,
        generation: load ? 0 : 1,
        ack: load ? null : this.last,
        ...(load ? { op: 'load', stage: 'm9' } : { op: 'advance' }),
      }),
    );
  }

  #accept(data: unknown) {
    const { reply: msg, manifest, rates } = projection.parse(data);
    const load = this.last < 0;
    if (
      msg.run !== this.#run ||
      msg.sequence !== this.#sequence ||
      msg.op !== (load ? 'load' : 'advance')
    ) {
      throw new Error('Unexpected M9 request identity');
    }
    if (msg.kind === 'failure') {
      throw new Error(`${msg.code} · ${msg.op} #${msg.sequence} · ${msg.detail}`, { cause: msg });
    }
    const end = this.last + msg.records.length;
    if (
      msg.generation !== 1 ||
      msg.stage !== 'm9' ||
      !msg.records.length ||
      (load && (!msg.verification?.ok || !msg.observations || msg.records.length !== 1)) ||
      msg.status !== (load ? 'ready' : end === END ? 'complete' : 'running') ||
      msg.records.some((row, i) => row.control.seconds !== this.last + 1 + i)
    ) {
      throw new Error('Unexpected M9 stage, sample time or batch status');
    }
    const entries = manifest ?? this.#manifest;
    if (
      load !== !!manifest ||
      rates.length !== msg.records.length ||
      rates.some(
        (r) => r.control.length !== entries.length || r.interruption.length !== entries.length,
      )
    ) {
      throw new Error('M9 reaction projection does not match the accepted batch');
    }
    const rows = msg.records.map((r, i) => ({ sample: lowerPair(r), rates: rates[i]!, views: {} }));
    this.#manifest = entries;
    this.#rows.push(...rows);
  }

  #stop() {
    const worker = this.#worker;
    if (!worker) return;
    this.#worker = undefined;
    worker.onmessage = worker.onerror = worker.onmessageerror = null;
    worker.terminate();
  }

  dispose(): void {
    this.#stop();
    this.#rows.length = 0;
    this.#manifest = [];
  }
}

const environment = z.enum(['rich', 'limited', 'starved', 'oxidative']);
const fraction = z.number().min(0).max(1);
const lifeState = z
  .strictObject({
    schema: z.literal('vita.life.v1'),
    minutes: z.int().min(0).max(0xffff_ffff),
    environment,
    phase: z.enum(['budding', 'segregating', 'separating', 'divided', 'dead']),
    progress: fraction,
    bud_radius: fraction.positive(),
    nucleus: fraction,
    separation: fraction,
    damage: fraction,
    adaptation: fraction,
    reserve: fraction,
    energy: fraction,
    mother_mass: z.number().positive(),
    bud_mass: z.number().positive(),
    reserve_mass: z.number().nonnegative(),
    imported_mass: z.number().nonnegative(),
    waste_mass: z.number().nonnegative(),
    mass_error: z.literal(0),
  })
  .readonly();

export type Environment = z.infer<typeof environment>;
export type LifeState = z.infer<typeof lifeState>;

function start(LifeClass: typeof Life) {
  const handle = new LifeClass();
  try {
    const state = lifeState.parse(JSON.parse(handle.sample()));
    if (state.minutes !== 0) throw new Error('Unexpected M17 starting minute');
    return { handle, state };
  } catch (cause) {
    handle.free();
    throw cause;
  }
}

/** Independent M17 minute clock. Only explicit advance requests spend resources. */
export class Growth {
  #cycle?: ReturnType<typeof start>;

  private constructor(private readonly LifeClass: typeof Life) {
    this.#cycle = start(LifeClass);
  }

  static async create(): Promise<Growth> {
    const binding = await loadWasm();
    return new Growth(binding.Life);
  }

  #active() {
    if (!this.#cycle) throw new Error('M17 handle was disposed');
    return this.#cycle;
  }

  sample(): LifeState {
    return this.#active().state;
  }

  advance(choice: Environment): LifeState {
    return this.#step(choice, 'advance');
  }

  preview(choice: Environment): LifeState {
    return this.#step(choice, 'preview');
  }

  #step(choice: Environment, operation: 'advance' | 'preview'): LifeState {
    const cycle = this.#active();
    const selected = environment.parse(choice);
    if (cycle.state.phase === 'dead' || cycle.state.phase === 'divided') return cycle.state;
    const next = lifeState.parse(JSON.parse(cycle.handle[operation](selected)));
    if (next.minutes !== cycle.state.minutes + 1 || next.environment !== selected) {
      throw new Error('Unexpected M17 minute or environment');
    }
    if (operation === 'advance') cycle.state = next;
    return next;
  }

  reset(): void {
    const previous = this.#active();
    this.#cycle = start(this.LifeClass);
    previous.handle.free();
  }

  dispose(): void {
    this.#cycle?.handle.free();
    this.#cycle = undefined;
  }
}

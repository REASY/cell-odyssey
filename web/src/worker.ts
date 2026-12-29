import { z } from 'zod';
import {
  BATCH,
  END,
  REVISION,
  SIZE,
  command,
  diagnostic,
  hypothesis,
  illustrative,
  layout,
  observations,
  pack,
  pairFor,
  release,
  saved,
  type Command,
  type Pair,
  type Response,
  type Saved,
  type Stage,
} from './protocol';
import type { Simulation } from '../public/pkg/vita_wasm.js';
import { loadWasm } from './runtime';

type Binding = typeof import('../public/pkg/vita_wasm.js');
let wasm: Binding | undefined;
let verification: { ok: true } | undefined;

async function boot() {
  if (wasm) return wasm;
  const binding = await loadWasm();
  verification = z
    .object({ ok: z.literal(true) })
    .passthrough()
    .parse(JSON.parse(binding.synthetic_check()));
  wasm = binding;
  return binding;
}

class Experiment {
  readonly #interruption: Simulation;
  readonly #control: Simulation;
  readonly stage: Stage;
  current: Pair;

  constructor(pkg: Binding, stage: Stage, data?: Saved) {
    this.stage = stage;
    const make = (arm: 'interruption' | 'control') => {
      if (!data) return new pkg.Simulation(stage, arm);
      return pkg.Simulation.restore(data[arm]);
    };
    this.#interruption = make('interruption');
    try {
      this.#control = make('control');
      try {
        const identity = z.object({
          stage: z.literal(stage),
          seconds: z.literal(data?.seconds ?? 0),
          revision: z.literal(REVISION),
          hypothesis: z.literal(hypothesis(stage)),
        });
        identity
          .extend({ scenario: z.literal('interruption') })
          .parse(JSON.parse(this.#interruption.identity()));
        identity
          .extend({ scenario: z.literal('control') })
          .parse(JSON.parse(this.#control.identity()));
        this.current = this.#read('sample', data?.seconds ?? 0);
      } catch (e) {
        this.#control.free();
        throw e;
      }
    } catch (e) {
      this.#interruption.free();
      throw e;
    }
  }

  #read(method: 'sample' | 'advance', expected: number): Pair {
    const row = pairFor(this.stage).parse({
      interruption: JSON.parse(this.#interruption[method]()),
      control: JSON.parse(this.#control[method]()),
    });
    if (row.interruption.seconds !== expected) throw new Error('Unexpected accepted time');
    return row;
  }
  advance() {
    return (this.current = this.#read('advance', this.seconds + 1));
  }
  get seconds() {
    return this.current.interruption.seconds;
  }
  observations() {
    return observations.parse(JSON.parse(this.#interruption.observations()));
  }
  checkpoint(): Saved {
    return saved.parse({
      stage: this.stage,
      ...(illustrative(this.stage) ? {} : { hypothesis: hypothesis(this.stage) }),
      seconds: this.seconds,
      interruption: this.#interruption.checkpoint(),
      control: this.#control.checkpoint(),
    });
  }
  free() {
    this.#interruption.free();
    this.#control.free();
  }
}

let live: Experiment | undefined;
let run = '';
let generation = 0;
let sequence = 0;
let busy = false;
const slots = new Map<number, { buffer: ArrayBuffer; sequence: number }>();

function project(request: Command, experiment: Experiment) {
  for (const [slot, state] of slots) {
    if (state.buffer.byteLength === 0) continue;
    pack(state.buffer, experiment.current);
    state.sequence = request.sequence;
    postMessage(
      {
        v: 1,
        run,
        generation,
        sequence: request.sequence,
        op: 'display',
        slot,
        layout,
        buffer: state.buffer,
        seconds: experiment.seconds,
        stage: experiment.stage,
        hypothesis: hypothesis(experiment.stage),
      },
      { transfer: [state.buffer] },
    );
    return;
  }
}

function send(reply: Response) {
  postMessage(reply);
}

async function processCommand(req: Command) {
  const head = { v: 1, run: req.run, sequence: req.sequence, op: req.op } as const;
  if (
    req.generation !== generation ||
    req.sequence !== sequence + 1 ||
    (run && req.run !== run) ||
    req.ack !== (live?.seconds ?? null)
  ) {
    send({
      ...head,
      generation: req.generation,
      kind: 'failure',
      code: 'StaleRunHandle',
      detail: JSON.stringify({ run, generation, sequence }),
      seconds: live?.seconds ?? null,
    });
    return;
  }

  sequence = req.sequence;
  run = req.run;
  let code = 'EngineFailure';
  try {
    if (req.op === 'load' || req.op === 'restore') {
      code = 'WasmInitializationFailed';
      const pkg = await boot();
      code = req.op === 'load' ? 'LoadFailed' : 'InvalidCheckpoint';
      const next =
        req.op === 'load'
          ? new Experiment(pkg, req.stage)
          : new Experiment(pkg, req.data.stage, req.data);
      let measured;
      try {
        measured = next.observations();
      } catch (e) {
        next.free();
        throw e;
      }
      live?.free();
      live = next;
      generation++;
      for (let i = 0; i < 3; i++) slots.set(i, { buffer: new ArrayBuffer(SIZE), sequence: 0 });
      send({
        ...head,
        generation,
        kind: 'result',
        stage: live.stage,
        hypothesis: hypothesis(live.stage),
        records: [live.current],
        status: live.seconds === END ? 'complete' : 'ready',
        observations: measured,
        verification,
      });
    } else {
      if (!live || !wasm) throw new Error('Load an experiment first');
      const stage = live.stage;
      if (req.op === 'cancel') {
        live.free();
        live = undefined;
        generation++;
        slots.clear();
        send({
          ...head,
          generation,
          kind: 'result',
          stage,
          hypothesis: hypothesis(stage),
          records: [],
          status: 'cancelled',
        });
        return;
      }
      const records: Pair[] = [];
      if (req.op === 'advance' || req.op === 'step') {
        // One scientific chunk is outstanding at a time. If either arm fails,
        // recover both at the last acknowledged boundary before replying.
        const before = live.checkpoint();
        const start = performance.now();
        try {
          const count = req.op === 'step' ? 1 : BATCH;
          while (records.length < count && live.seconds < END) {
            records.push(live.advance());
            if (performance.now() - start >= 4) break;
          }
        } catch (cause) {
          const previous = new Experiment(wasm, stage, before);
          live.free();
          live = previous;
          throw cause;
        }
      }
      const data = req.op === 'save' ? live.checkpoint() : undefined;
      send({
        ...head,
        generation,
        kind: 'result',
        stage,
        hypothesis: hypothesis(stage),
        records,
        data,
        status: live.seconds === END ? 'complete' : req.op === 'advance' ? 'running' : 'paused',
      });
    }
  } catch (cause) {
    send({
      ...head,
      generation,
      kind: 'failure',
      seconds: live?.seconds ?? null,
      ...diagnostic(cause, code),
    });
    return;
  }
  if (live) project(req, live);
}

globalThis.addEventListener('message', (event: MessageEvent<unknown>) => {
  const returned = release.safeParse(event.data);
  if (returned.success) {
    const r = returned.data;
    const state = slots.get(r.slot);
    if (
      state?.sequence === r.sequence &&
      state.buffer.byteLength === 0 &&
      r.run === run &&
      r.generation === generation
    )
      state.buffer = r.buffer;
    return;
  }
  const parsed = command.safeParse(event.data);
  if (!parsed.success || busy) {
    const raw = z
      .object({ run: z.uuid(), sequence: z.int().nonnegative(), op: z.string().max(32) })
      .safeParse(event.data);
    send({
      v: 1,
      run: raw.data?.run ?? (run || crypto.randomUUID()),
      generation,
      sequence: raw.data?.sequence ?? 0,
      op: raw.data?.op ?? 'unknown',
      kind: 'failure',
      code: busy ? 'QueueFull' : 'InvalidCommand',
      detail: parsed.error?.message.slice(0, 4096) ?? 'Unacknowledged command',
      seconds: live?.seconds ?? null,
    });
    return;
  }
  busy = true;
  void processCommand(parsed.data).finally(() => {
    busy = false;
  });
});

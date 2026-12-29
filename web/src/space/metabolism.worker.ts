import { z } from 'zod';
import { loadWasm } from '../runtime';
import {
  BATCH,
  END,
  REVISION,
  command,
  diagnostic,
  hypothesis,
  observations,
  pairFor,
  type Command,
  type Pair,
} from '../protocol';
import type { Simulation } from '../../public/pkg/vita_wasm.js';
import { manifest, vector, type Manifest, type Projection } from './projection';

const stage = 'm9';
const model = { stage, hypothesis: hypothesis(stage) } as const;
const pair = pairFor(stage);
let control: Simulation | undefined, interruption: Simulation | undefined;
let run = '',
  sequence = 0,
  accepted: number | null = null;
let busy = false;

function free() {
  control?.free();
  interruption?.free();
  control = interruption = undefined;
}

function check(handle: Simulation, scenario: 'control' | 'interruption'): Manifest {
  z.strictObject({
    stage: z.literal(stage),
    hypothesis: z.literal(model.hypothesis),
    scenario: z.literal(scenario),
    seconds: z.literal(0),
    revision: z.literal(REVISION),
  }).parse(JSON.parse(handle.identity()));
  return manifest.parse(JSON.parse(handle.reaction_manifest()));
}

async function processCommand(req: Command) {
  const load = req.op === 'load';
  if (
    req.sequence !== sequence + 1 ||
    req.ack !== accepted ||
    req.generation !== Number(accepted !== null) ||
    (load ? accepted !== null || req.stage !== stage : req.op !== 'advance' || req.run !== run)
  ) {
    throw new Error('Unexpected M9 command, run or acknowledged second');
  }
  run = req.run;
  sequence = req.sequence;
  let info: Manifest | undefined, measured, verification;
  if (load) {
    const wasm = await loadWasm();
    verification = z.object({ ok: z.literal(true) }).parse(JSON.parse(wasm.synthetic_check()));
    control = new wasm.Simulation(stage, 'control');
    interruption = new wasm.Simulation(stage, 'interruption');
    info = check(control, 'control');
    const other = check(interruption, 'interruption');
    if (
      info.length !== other.length ||
      info.some((item, i) => item.id !== other[i]?.id || item.equation !== other[i]?.equation)
    ) {
      throw new Error('M9 arms have different reaction manifests');
    }
    measured = observations.parse(JSON.parse(interruption.observations()));
  }
  if (!control || !interruption) throw new Error('M9 worker needs a fresh load');

  const records: Pair[] = [];
  const rates: Projection['rates'] = [];
  const method = load ? 'sample' : 'advance';
  let second = accepted ?? -1;
  const start = performance.now();
  do {
    const row = pair.parse({
      control: JSON.parse(control[method]()),
      interruption: JSON.parse(interruption[method]()),
    });
    second++;
    if (row.control.seconds !== second) throw new Error('Unexpected M9 solver second');
    records.push(row);
    // Read the same two handles before either advances. wasm-bindgen copies
    // each returned Vec into its own transferable Float64Array.
    rates.push({
      control: vector.parse(control.reaction_rates_umol_g_s()),
      interruption: vector.parse(interruption.reaction_rates_umol_g_s()),
    });
  } while (!load && second < END && records.length < BATCH && performance.now() - start < 4);

  const data: Projection = {
    reply: {
      v: 1,
      run,
      sequence,
      generation: 1,
      op: req.op,
      kind: 'result',
      ...model,
      status: load ? 'ready' : second === END ? 'complete' : 'running',
      records,
      observations: measured,
      verification,
    },
    manifest: info,
    rates,
  };
  postMessage(data, { transfer: rates.flatMap((r) => [r.control.buffer, r.interruption.buffer]) });
  accepted = second;
  if (second === END) free();
}

globalThis.addEventListener('message', async (event: MessageEvent<unknown>) => {
  const parsed = command.safeParse(event.data);
  if (!parsed.success || busy) {
    // This private worker accepts one request at a time. Any broken stream
    // ends the experiment, without publishing a partial pair or retrying.
    free();
    const data: Projection = {
      reply: {
        v: 1,
        run: run || crypto.randomUUID(),
        generation: Number(accepted !== null),
        sequence: sequence + 1,
        op: accepted === null ? 'load' : 'advance',
        kind: 'failure',
        seconds: accepted,
        code: busy ? 'QueueFull' : 'InvalidCommand',
        detail: parsed.error?.message.slice(0, 4096) ?? 'Overlapping M9 commands',
      },
      rates: [],
    };
    postMessage(data);
    close();
    return;
  }
  busy = true;
  const req = parsed.data;
  try {
    await processCommand(req);
  } catch (error) {
    free();
    const data: Projection = {
      reply: {
        v: 1,
        run: req.run,
        generation: req.generation,
        sequence: req.sequence,
        op: req.op,
        kind: 'failure',
        seconds: accepted,
        ...diagnostic(error, 'M9ProjectionFailure'),
      },
      rates: [],
    };
    postMessage(data);
  } finally {
    busy = false;
  }
});

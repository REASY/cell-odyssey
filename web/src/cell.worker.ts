import { cellRequest } from './cell-protocol';
import { BATCH, diagnostic } from './protocol';
import { loadWasm } from './runtime';
import { openGpu } from './space/field-gpu';
import type { RegulatedStudy } from '../public/pkg/vita_wasm.js';

async function population(run: RegulatedStudy) {
  try {
    const initial = run.initial();
    const count = initial.length / 4;
    const mesh = Uint32Array.from({ length: count }, (_, i) => i % 27);
    const gpu = await openGpu({ count, mesh }, 'population');
    try {
      const trial = await gpu.trial(initial, run.coefficients(), run.steps());
      return { population: JSON.parse(run.accept(trial)), software: gpu.software };
    } finally {
      gpu.dispose();
    }
  } catch (error) {
    return {
      population: JSON.parse(run.reference()),
      recovery: diagnostic(error, 'PopulationGpuFailure'),
    };
  }
}

// One bounded, versioned request per worker. No mutable handles are shared.
let accepted = false;
self.onmessage = async (event: MessageEvent<unknown>) => {
  const parsed = cellRequest.safeParse(event.data);
  if (!parsed.success || accepted) return;
  accepted = true;
  const request = parsed.data;
  try {
    const wasm = await loadWasm();
    if (request.model === 'scene') {
      const run = new wasm.SceneStream(request.experiment);
      try {
        const manifest = JSON.parse(run.manifest());
        let offset = 0;
        for (;;) {
          const frames = [];
          do {
            const frame = JSON.parse(run.next_frame());
            frames.push(frame);
            if (frame.finished) break;
          } while (offset > 0 && frames.length < BATCH);
          self.postMessage({
            ...request,
            kind: 'scene',
            manifest: offset === 0 ? manifest : undefined,
            offset,
            frames,
          });
          if (frames.at(-1).finished) break;
          offset += frames.length;
        }
      } finally {
        run.free();
      }
    } else if (request.model === 'regulated') {
      const run = new wasm.RegulatedStudy(request.experiment);
      try {
        const json = run.report();
        const lineage = request.experiment === 'control' ? JSON.parse(run.lineage()) : undefined;
        self.postMessage({ ...request, kind: 'result', json, lineage, ...(await population(run)) });
      } finally {
        run.free();
      }
    } else {
      const json = wasm.coupled_cell(request.experiment);
      self.postMessage({ ...request, kind: 'result', json });
    }
  } catch (cause) {
    self.postMessage({ ...request, kind: 'failure', ...diagnostic(cause, 'CellWorkerFailure') });
  }
};

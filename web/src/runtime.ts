type Binding = typeof import('../public/pkg/vita_wasm.js');
type WorkerFile = 'cell.worker.js' | 'worker.js' | 'metabolism.worker.js' | 'field.worker.js';

// The standalone packager supplies these in the page and passes the same
// Wasm bytes to each worker. The hosted build removes the embedded paths.
declare const VITA_WASM: string;
declare const VITA_WORKERS: Readonly<Record<WorkerFile, string>>;

export async function loadWasm(): Promise<Binding> {
  if (typeof VITA_WASM !== 'undefined') {
    const binding = await import('../public/pkg/vita_wasm.js');
    const bytes = Uint8Array.from(atob(VITA_WASM), (c) => c.charCodeAt(0));
    await binding.default({ module_or_path: bytes });
    return binding;
  }
  const binding: Binding = await import(new URL('./pkg/vita_wasm.js', import.meta.url).href);
  await binding.default();
  return binding;
}

// Reuse a bounded set of blob URLs until document teardown. Revoking one
// immediately after construction can race an asynchronously starting worker.
const workerUrls = new Map<WorkerFile, string>();

export function simulationWorker(file: WorkerFile): Worker {
  if (typeof VITA_WORKERS === 'undefined') {
    return new Worker(new URL(file, import.meta.url), { type: 'module' });
  }
  let url = workerUrls.get(file);
  if (!url) {
    const source = new Blob(['const VITA_WASM="', VITA_WASM, '";\n', VITA_WORKERS[file]], {
      type: 'text/javascript',
    });
    url = URL.createObjectURL(source);
    workerUrls.set(file, url);
  }
  // Chromium rejects module workers from blob:null on a file: page.
  return new Worker(url);
}

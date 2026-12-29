import { simulationWorker } from '../runtime';
import { FieldError, type FieldControls, type FieldSnapshot } from './field';
import { FIELD_DT_S } from './field-grid';
import { controls, count, response, type FieldRequest, type FieldResponse } from './field-protocol';

type Pending = {
  command: FieldRequest;
  resolve: (value: FieldSnapshot) => void;
  reject: (reason: FieldError) => void;
};

/** Dedicated tracer worker, with one live request and one cached display frame.
 * Reset invalidates the old presentation even while the GPU is still running. */
export class FieldClient {
  readonly #worker = simulationWorker('field.worker.js');
  #initial!: FieldSnapshot;
  #latest!: FieldSnapshot;
  #controls: FieldControls = { transport: true, pulse: true, processing: true };
  #sequence = 0;
  #cancelled = -1;
  #reset = false;
  #pending?: Pending;
  #failure?: FieldError;

  private constructor() {
    this.#worker.onmessage = (event: MessageEvent<unknown>) => {
      try {
        this.#receive(response.parse(event.data));
      } catch (cause) {
        this.#stop(new FieldError('EngineFailure', this.#latest?.steps ?? 0, String(cause), cause));
      }
    };
    this.#worker.onerror = (e) =>
      this.#stop(new FieldError('EngineFailure', this.#latest?.steps ?? 0, e.message, e));
    this.#worker.onmessageerror = () =>
      this.#stop(
        new FieldError('EngineFailure', this.#latest?.steps ?? 0, 'Unreadable worker reply'),
      );
  }

  static async create(): Promise<FieldClient> {
    const client = new FieldClient();
    await client.#send({ op: 'load', sequence: 0 });
    return client;
  }

  #live() {
    if (this.#failure) throw this.#failure;
  }

  snapshot(): FieldSnapshot {
    this.#live();
    return structuredClone({ ...this.#latest, controls: this.#controls });
  }

  setControls(patch: Partial<FieldControls>) {
    this.#live();
    const parsed = controls.safeParse({ ...this.#controls, ...patch });
    if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !parsed.success) {
      throw new FieldError(
        'InvalidInput',
        this.#latest.steps,
        'Expected a patch of tracer booleans',
        parsed.error,
      );
    }
    this.#controls = parsed.data;
  }

  async advance(steps: number): Promise<FieldSnapshot> {
    this.#live();
    if (this.#pending)
      throw new FieldError('Busy', this.#latest.steps, 'One pending tracer interval');
    if (!count.safeParse(steps).success)
      throw new FieldError('InvalidInput', this.#latest.steps, 'Expected 1–64 whole steps');
    const reset = this.#reset;
    this.#reset = false;
    return this.#send({
      op: 'advance',
      sequence: ++this.#sequence,
      start: this.#latest.steps,
      steps,
      reset,
      controls: this.#controls,
    });
  }

  reset() {
    this.#live();
    this.#reset = true;
    const { backend, fallbackReason } = this.#latest;
    this.#latest = { ...this.#initial, backend, fallbackReason };
    if (this.#pending) {
      this.#cancelled = this.#pending.command.sequence;
      this.#pending.resolve(this.snapshot());
      this.#pending = undefined;
    }
  }

  dispose() {
    this.#stop(new FieldError('Disposed', this.#latest.steps, 'Experiment closed'));
  }

  #send(command: FieldRequest): Promise<FieldSnapshot> {
    return new Promise((resolve, reject) => {
      this.#pending = { command, resolve, reject };
      try {
        this.#worker.postMessage(command);
      } catch (cause) {
        this.#stop(new FieldError('EngineFailure', this.#latest?.steps ?? 0, String(cause), cause));
      }
    });
  }

  #receive(reply: FieldResponse) {
    if (reply.kind === 'failure') {
      throw new FieldError('EngineFailure', reply.steps, `${reply.code} · ${reply.detail}`, reply);
    }
    if (reply.sequence <= this.#cancelled) return;
    const pending = this.#pending;
    if (!pending || reply.sequence !== pending.command.sequence)
      throw new Error('Unexpected tracer sequence');
    const { command } = pending;
    if (
      (command.op === 'load') !== (reply.kind === 'ready') ||
      reply.steps !== (command.op === 'load' ? 0 : command.start + command.steps)
    ) {
      throw new Error('Unexpected tracer interval');
    }
    const { positions, sites, inlet, bath } = reply.kind === 'ready' ? reply : this.#initial;
    const { steps, diagnostics, backend, fallbackReason, substrate, bound, product } = reply;
    const n = sites.length;
    if (
      !n ||
      n > 32 ** 3 ||
      positions.length !== 3 * n ||
      inlet.length !== n ||
      substrate.length !== n ||
      bound.length !== n ||
      product.length !== n ||
      (reply.kind === 'ready' &&
        (!positions.every(Number.isFinite) ||
          !sites.every((s) => s === 0 || s === 4) ||
          !inlet.every((faces) => faces <= 6) ||
          !inlet.some(Boolean) ||
          bath.high <= bath.low))
    ) {
      throw new Error('Invalid tracer projection geometry');
    }
    for (let i = 0; i < n; i++) {
      const a = substrate[i]!,
        b = bound[i]!,
        c = product[i]!;
      if (!Number.isFinite(a + b + c) || a < 0 || b < 0 || c < 0 || b > sites[i]!) {
        throw new Error(`Invalid tracer projection at voxel ${i}`);
      }
    }
    this.#latest = {
      steps,
      timeS: steps * FIELD_DT_S,
      diagnostics,
      controls: this.#controls,
      backend,
      fallbackReason,
      positions,
      sites,
      inlet,
      bath,
      substrate,
      bound,
      product,
    };
    if (reply.kind === 'ready') this.#initial = this.#latest;
    pending.resolve(this.snapshot());
    this.#pending = undefined;
  }

  #stop(error: FieldError) {
    if (this.#failure) return;
    this.#failure = error;
    this.#worker.terminate();
    this.#pending?.reject(error);
    this.#pending = undefined;
  }
}

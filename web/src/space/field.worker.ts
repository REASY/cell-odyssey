import { FieldError, TracerField } from './field';
import { request, type FieldResponse } from './field-protocol';

let field: TracerField | undefined;
let sequence = 0,
  accepted = 0;
let closed = false;

async function processRequest(data: unknown) {
  if (closed) return;
  try {
    const command = request.parse(data);
    if (command.sequence !== sequence) throw new Error('Unexpected tracer request sequence');
    if (command.op === 'load') {
      if (field) throw new Error('Duplicate tracer initialization');
      field = await TracerField.create();
    } else {
      if (!field || command.start !== (command.reset ? 0 : accepted)) {
        throw new Error('Unexpected tracer start step');
      }
      if (command.reset) field.reset();
      field.setControls(command.controls);
    }
    const state = command.op === 'load' ? field.snapshot() : await field.advance(command.steps);
    const {
      steps,
      diagnostics,
      backend,
      fallbackReason,
      substrate,
      bound,
      product,
      positions,
      sites,
    } = state;
    const sample = {
      sequence,
      steps,
      diagnostics,
      backend,
      fallbackReason,
      substrate,
      bound,
      product,
    };
    const transfer = [substrate.buffer, bound.buffer, product.buffer];
    let reply: FieldResponse;
    if (command.op === 'load') {
      const { inlet, bath } = state;
      reply = { ...sample, kind: 'ready', positions, sites, inlet, bath };
      transfer.push(positions.buffer, sites.buffer, inlet.buffer);
    } else {
      reply = { ...sample, kind: 'advanced' };
    }
    postMessage(reply, { transfer });
    accepted = steps;
    sequence++;
  } catch (cause) {
    closed = true;
    field?.dispose();
    const failure: FieldResponse = {
      kind: 'failure',
      sequence,
      steps: accepted,
      code: cause instanceof FieldError ? cause.code : 'FieldWorkerFailure',
      detail: String(cause).slice(0, 4096),
    };
    postMessage(failure);
    close();
  }
}

// A reset can invalidate presentation while the previous dispatch is still
// pending. Always finish that dispatch before resetting the worker-owned state.
let serial = Promise.resolve();
globalThis.addEventListener('message', (event: MessageEvent<unknown>) => {
  serial = serial.then(() => processRequest(event.data));
});

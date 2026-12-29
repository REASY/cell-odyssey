import { z } from 'zod';
import { diagnostic } from './protocol';
import { icon } from './space/catalog';
import { FIELD_DT_S, type FieldSnapshot } from './space/field';
import { FieldClient } from './space/field-client';
import { TracerGuide } from './space/tracer-guide';
import { Traffic } from './space/traffic';
import {
  get,
  button,
  input,
  select,
  dialog,
  fixed,
  metric,
  pressed,
  phone,
  drawer,
  enableControls,
  viewport,
} from './space/viewport';

const pulse = z.enum(['high', 'low']);
const speed = z.coerce.number().min(0.1).max(2);
let playing = false;
let pending = false;
let dirty = true;
let time = 0;
let rate = 1;
let tracer: FieldSnapshot;
let field: FieldClient;
const refresh = () => {
  dirty = true;
};
const guide = new TracerGuide(refresh, () => {
  if (pressed('expand')) return;
  if (phone.matches) drawer(true);
  get('probe-panel').scrollIntoView({ block: 'nearest' });
});
const stage = viewport({
  refresh,
  guide,
  pause: () => play(false),
  structures: ['nucleus', 'vacuole', 'envelope'],
  describe: (part) =>
    part === 'envelope'
      ? 'Free tracer can cross the entry patch. Product can leave anywhere on the membrane.'
      : 'Tracer diffuses around the ' + part + '. It cannot enter this compartment.',
  filename: 'cell-odyssey-diffusion.png',
});
const { view } = stage;
// Only the tracer field changes. Keep the two reflecting boundaries fixed.
const geometry = {
  budRadius: 0.31,
  nucleus: 0,
  separation: 0,
  damage: 0,
  voltage: 0,
  uptake: 0,
  flow: 0,
  atp: 0,
  pyruvate: 0,
  traffic: new Traffic().snapshot(),
};

function play(running: boolean) {
  playing = running;
  const action = running ? 'Pause' : 'Play';
  button('play').innerHTML = icon(running ? 'pause' : 'play');
  button('play').setAttribute('aria-label', action);
  button('play').title = action;
}

function fail(cause: unknown) {
  const f = diagnostic(cause, 'SimulationError');
  play(false);
  enableControls(false);
  get('error').textContent = f.code + ' · ' + f.detail;
  get('error').hidden = false;
  get('loading').hidden = true;
}

function explain() {
  play(false);
  get('diagnostics').textContent = JSON.stringify(
    {
      rendering: view.backend,
      renderFallback: view.reason || undefined,
      mode: 'diffusion',
      compute: tracer?.backend,
      reason: tracer?.fallbackReason,
      ...tracer?.diagnostics,
      lastFailure: get('error').textContent || undefined,
    },
    null,
    2,
  );
  dialog.showModal();
}
button('about').onclick = explain;
button('evidence').onclick = explain;

function updateInfo() {
  guide.update(tracer);
  const voxel = guide.voxel;
  const d = tracer.diagnostics;
  const amount = (v: number) => fixed(v, 2) + ' zmol';
  get('metrics').innerHTML =
    metric('Free tracer', amount(d.substrate), '#62f8e8') +
    metric('Bound', amount(d.bound), '#ffb315') +
    metric('Product', amount(d.product), '#aa80ff') +
    metric('Net change since start', amount(d.netIn));
  get('probe-values').innerHTML =
    metric('Free tracer', fixed(tracer.substrate[voxel]!, 3) + ' µM') +
    metric('Bound', fixed(tracer.bound[voxel]!, 3) + ' µM') +
    metric('Product', fixed(tracer.product[voxel]!, 3) + ' µM');
  get('now').textContent = fixed(tracer.timeS) + ' s';
  get('end').textContent = tracer.backend === 'cpu' ? 'CPU' : 'WebGPU';
  const progress = d.bound / Math.max(d.product + d.substrate + d.bound, 0.0001);
  get('event').textContent = fixed(100 * progress, 1) + '% bound';
  (get('progress') as HTMLProgressElement).value = progress;
}

function updateField() {
  field.setControls({
    pulse: pulse.parse(select('scenario').value) === 'high',
    transport: input('transport').checked,
    processing: input('processing').checked,
  });
  tracer = field.snapshot();
  refresh();
}

async function advance(delta: number, single = false) {
  if (pending) return;
  time = single ? tracer.timeS + FIELD_DT_S : time + delta;
  const steps = single ? 1 : Math.min(64, Math.floor(time / FIELD_DT_S) - tracer.steps);
  if (steps < 1) return;
  button('next').disabled = pending = true;
  try {
    tracer = await field.advance(steps);
    refresh();
    button('next').disabled = pending = false;
  } catch (error) {
    fail(error);
  }
}

let last = 0;
function frame(now: number) {
  if (view.budget.due(now)) {
    const dt = last ? Math.min(0.26, (now - last) / 1000) : 0;
    last = now;
    if (!stage.renders.busy) {
      try {
        if (playing) void advance(dt * rate);
        if (dirty) updateInfo();
        stage.present(now, dt, dirty ? geometry : undefined);
        dirty = false;
      } catch (error) {
        fail(error);
        return;
      }
    }
  }
  requestAnimationFrame(frame);
}

async function init() {
  enableControls(false);
  select('scenario').replaceChildren(
    new Option('High substrate', 'high'),
    new Option('Low substrate', 'low'),
  );
  select('speed').replaceChildren(
    ...[0.1, 0.25, 0.5, 1, 2].map((v) => new Option(v + '×', String(v))),
  );
  select('speed').value = '1';
  get('progress').hidden = false;
  get('progress').setAttribute('aria-label', 'Bound tracer fraction');
  get('evidence').querySelector('span')!.textContent = 'Illustrative tracer field';
  await view.init();
  stage.select('envelope');
  field = await FieldClient.create();
  tracer = field.snapshot();
  button('restart').onclick = () => {
    play(false);
    time = 0;
    field.reset();
    updateField();
  };
  button('play').onclick = () => play(!playing);
  button('next').onclick = () => {
    play(false);
    void advance(0, true);
  };
  select('speed').onchange = () => {
    rate = speed.parse(select('speed').value);
  };
  select('scenario').onchange = updateField;
  input('transport').onchange = updateField;
  input('processing').onchange = updateField;
  view.home();
  enableControls(true);
  get('loading').hidden = true;
  play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  requestAnimationFrame(frame);
}
void init().catch(fail);

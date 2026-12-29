import './cell-study';
import {
  BATCH,
  END,
  REVISION,
  STAGE,
  channels,
  command,
  diagnostic,
  display,
  fields,
  hypothesis,
  illustrative,
  isLower,
  isOnset,
  picture,
  response,
  saved,
  type Channel,
  type Command,
  type Pair,
  type Observation,
  type Result,
  type Stage,
} from './protocol';
import { plot } from './plot';
import { simulationWorker } from './runtime';
import { frameRate } from './frame-rate';
import { readRecord, writeRecord } from './browser-storage';

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => get<HTMLButtonElement>(id);
const stage = get<HTMLSelectElement>('stage');
const speed = get<HTMLSelectElement>('speed');
const chart = plot(get('plot'), get('backend'), frameRate(get('fps')));
const worker = simulationWorker('worker.js');
const run = crypto.randomUUID();
let generation = 0,
  sequence = 0,
  pending: Command | undefined;
let playing = false,
  advancingToTen = false,
  reviewingTen = false,
  timer = 0,
  askPause = false,
  autoSave = false;
let series: Pair[] = [],
  observed: Observation[] = [],
  channel: Channel = 'atp',
  model: Stage = 'm3';
let verification: Result['verification'];
let marker: Float32Array | undefined;
const key = 'r1.paired.v1';

function evidence(stage: Stage) {
  if (stage === 'm9') {
    return 'Retrospective, unvalidated, fixed dry mass. Lower glycolysis, based on M8. No ATP or redox fit.';
  }
  if (stage === 'm8') {
    return 'Retrospective, unvalidated, fixed dry mass. First 10 seconds, based on M6. Free cytosolic Pi is unbuffered. No ATP or redox fit.';
  }
  if (stage === 'm7') {
    return 'Retrospective, unvalidated, fixed dry mass. Combined M7 supply hypothesis. Recovery disagrees with the data. No ATP or redox fit.';
  }
  if (stage === 'm6') {
    return 'Retrospective, unvalidated, fixed dry mass. Hypothetical RNA turnover with regulated ATP demand. No ATP fit.';
  }
  if (stage === 'm5') {
    return 'Retrospective, unvalidated, fixed dry mass. Steady exchange and early carbon only. Post-baseline ATP held out.';
  }
  return 'Uncalibrated, fixed dry mass';
}

function hasOnset(stage: Stage) {
  return stage === 'm8' || stage === 'm9';
}

function last() {
  return series.at(-1)?.interruption.seconds;
}
function request(cmd: Pick<Command, 'op'> & { stage?: Stage; data?: unknown }) {
  if (pending) return;
  clearTimeout(timer);
  pending = command.parse({
    ...cmd,
    v: 1,
    run,
    generation,
    sequence: ++sequence,
    ack: last() ?? null,
  });
  worker.postMessage(pending);
  controls();
}
function savedData() {
  const raw = readRecord(key);
  if (!raw || raw.length > 300000) throw new Error('Missing or oversized saved record');
  return saved.parse(JSON.parse(raw));
}
function controls() {
  const blocked = !!pending || playing,
    ready = !!series.length;
  const end = last() === END;
  button('run').disabled = !ready || (!playing && (!!pending || end));
  button('run').textContent = end ? 'Done' : playing ? 'Pause' : last() ? 'Resume' : 'Run';
  button('step').disabled = blocked || !ready || end;
  button('to-ten').disabled = blocked || !ready || !hasOnset(model) || (last() ?? 0) >= 10;
  button('save').disabled = blocked || !ready;
  button('reset').disabled = blocked;
  button('export').disabled = !ready;
  stage.disabled = blocked;
  try {
    button('restore').disabled = blocked || !readRecord(key);
  } catch {
    button('restore').disabled = true;
  }
}
function fail(code: string, detail: string) {
  playing = false;
  advancingToTen = false;
  askPause = false;
  autoSave = false;
  pending = undefined;
  clearTimeout(timer);
  stage.value = model;
  get('failure').hidden = false;
  get('failure').textContent = code + ' · ' + detail;
  get('status').textContent = 'Stopped';
  controls();
}
const picks = fields.map((field) => {
  const b = document.createElement('button');
  b.innerHTML = '<span>' + channels[field] + '</span><b>—</b><b>—</b>';
  get('channels').append(b);
  b.onclick = () => {
    channel = field;
    refresh();
  };
  return { field, b };
});
const details = document.querySelector('details')!;
function table() {
  if (!details.open) return;
  const at = new Map(observed.map((o) => [o.seconds, o]));
  const list = new Map(series.map((r) => [r.interruption.seconds, r]));
  get('readings').replaceChildren();
  for (const t of [...new Set([...at.keys(), ...list.keys()])].sort((a, b) => a - b)) {
    const obs = at.get(t),
      row = list.get(t);
    const tr = document.createElement('tr');
    for (const value of [
      String(t),
      row?.interruption[channel].toFixed(4),
      row?.control[channel].toFixed(4),
      obs?.[channel].toFixed(4),
      obs?.replicates.join(', '),
    ]) {
      const td = document.createElement('td');
      td.textContent = value ?? '—';
      tr.append(td);
    }
    get('readings').append(tr);
  }
}
details.ontoggle = table;
function graph() {
  chart(channel, series, observed, marker?.[fields.indexOf(channel)]);
}
function formatSupply(value: number, decimals: number) {
  const fixed = value.toFixed(decimals);
  return value !== 0 && Number(fixed) === 0 ? value.toExponential(2) : fixed;
}
function pairedRows<Field extends string>(fields: [Field, string][]) {
  const pools: HTMLTableRowElement[] = [];
  const rates: HTMLTableRowElement[] = [];
  const rows = fields.map(([field, label]) => {
    const rate = field.endsWith('_g_s');
    const row = document.createElement('tr');
    row.dataset.field = field;
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = label;
    row.append(heading);
    (rate ? rates : pools).push(row);
    return {
      field,
      places: rate ? 4 : 3,
      interruption: row.insertCell(),
      control: row.insertCell(),
    };
  });
  return {
    mount() {
      get('onset-pools').replaceChildren(...pools);
      get('onset-rates').replaceChildren(get('rates-heading'), ...rates);
    },
    show(pair: { interruption: Record<Field, number>; control: Record<Field, number> }) {
      for (const { field, places, interruption, control } of rows) {
        interruption.textContent = formatSupply(pair.interruption[field], places);
        control.textContent = formatSupply(pair.control[field], places);
      }
    },
  };
}
const onsetRows = pairedRows([
  ['atp', 'ATP'],
  ['g6p_umol_g', 'Cytosolic G6P'],
  ['fbp_umol_g', 'Cytosolic FBP'],
  ['pyruvate_umol_g', 'Whole-cell pyruvate'],
  ['cytosolic_pi_umol_g', 'Free cytosolic Pi'],
  ['nadh_umol_g', 'Whole-cell NADH'],
  ['glucose_uptake_umol_g_s', 'Glucose uptake · G00'],
  ['net_atp_supply_umol_g_s', 'Net ATP supply'],
]);
const lowerRows = pairedRows([
  ['pg_umol_g', '2PG + 3PG'],
  ['pep_umol_g', 'PEP'],
  ['pyruvate_umol_g', 'Whole-cell pyruvate'],
  ['nadh_umol_g', 'Whole-cell NADH'],
  ['pgk_umol_g_s', 'PGK · G07'],
  ['pyk_umol_g_s', 'Pyruvate supply · PYK'],
  ['pyruvate_consumption_umol_g_s', 'Pyruvate consumption'],
  ['nadh_production_umol_g_s', 'NADH production'],
  ['nadh_oxidation_umol_g_s', 'NADH oxidation'],
]);
let lowerView = false;
function selectPairedView(lower: boolean) {
  lowerView = lower;
  button('lower-view').setAttribute('aria-pressed', String(lower));
  button('onset-view').setAttribute('aria-pressed', String(!lower));
  (lower ? lowerRows : onsetRows).mount();
}
function onsetTable(current: Pair) {
  const now = current.interruption.seconds;
  const atTen = series.find((row) => row.interruption.seconds === 10);
  const shown = reviewingTen && atTen ? atTen : current;
  if (!isOnset(shown)) return;
  button('to-ten').hidden = now >= 10;
  button('review-ten').hidden = now <= 10 || !atTen;
  button('review-ten').textContent = reviewingTen ? 'Show current' : 'Show 10 s';
  get('onset-time').textContent = String(shown.interruption.seconds);
  const observation = observed.find((o) => o.seconds === shown.interruption.seconds);
  const assay = observation
    ? 'Observed ATP mean ' +
      observation.atp.toFixed(3) +
      ' µmol/g (' +
      observation.replicates.join(', ') +
      ')'
    : 'No ATP assay at this second';
  get('onset-context').textContent =
    'Estimated bath glucose ' + shown.interruption.glucose_umol_l.toFixed(1) + ' µmol/L · ' + assay;
  if (lowerView && isLower(shown)) lowerRows.show(shown);
  else onsetRows.show(shown);
}
function refresh() {
  const row = series.at(-1);
  for (const { b, field } of picks) {
    b.setAttribute('aria-pressed', String(field === channel));
    b.children[1]!.textContent = row?.interruption[field].toFixed(3) ?? '—';
    b.children[2]!.textContent = row?.control[field].toFixed(3) ?? '—';
  }
  get('metric').textContent = channels[channel];
  get('units').textContent = channel === 'energy_charge' ? 'dimensionless' : 'µmol/g dry mass';
  get('caption').textContent = channels[channel] + ' · ' + get('units').textContent;
  get('count').textContent = series.length + ' paired sample' + (series.length === 1 ? '' : 's');
  if (row) {
    const s = row.interruption;
    get('feed').textContent = s.seconds < 120 ? 'Off' : 'Resumed';
    get('time').textContent = String(s.seconds);
    get('glucose').textContent = s.glucose_umol_l.toFixed(1) + ' µmol/L';
    get('potential').textContent =
      s.membrane_mv === null ? 'Unavailable' : s.membrane_mv.toFixed(1) + ' mV';
    get('turnover').hidden = !('rna_adenylate_umol_g' in s);
    if ('rna_adenylate_umol_g' in s) {
      get('rna').textContent = s.rna_adenylate_umol_g.toFixed(3);
      get('purine-error').textContent = s.purine_balance_error_umol_g.toExponential(2);
    }
    get('supply').hidden = model !== 'm7';
    if (model === 'm7' && 'net_atp_supply_umol_g_s' in s) {
      get('atp-rate').textContent = formatSupply(s.net_atp_supply_umol_g_s, 4);
      get('pi').textContent = formatSupply(s.cytosolic_pi_umol_g, 3);
      get('nadh').textContent = formatSupply(s.nadh_umol_g, 3);
    }
    if (hasOnset(model)) onsetTable(row);
  }
  controls();
  graph();
  table();
}

worker.onerror = (e) => fail('WorkerFailure', e.message);
worker.onmessageerror = () => fail('WorkerDecodeFailed', 'The response could not be decoded');
worker.onmessage = (event: MessageEvent<unknown>) => {
  if (picture.safeParse(event.data).success) {
    const frame = display.safeParse(event.data);
    if (!frame.success) {
      get('message').textContent = 'Invalid display snapshot skipped.';
      return;
    }
    const f = frame.data;
    if (
      f.run === run &&
      f.generation === generation &&
      f.sequence === sequence &&
      f.stage === model &&
      f.seconds === last()
    ) {
      const count = fields.length * 2;
      const values = new Float32Array(f.buffer, 0, count);
      const mask = new Uint8Array(f.buffer, values.byteLength);
      marker = mask.every((b) => b === 1) ? values.slice() : undefined;
      graph();
    }
    if (f.run === run && f.generation === generation) {
      const { stage: _, seconds: __, hypothesis: ___, ...slot } = f;
      worker.postMessage({ ...slot, op: 'release' }, [f.buffer]);
    }
    return;
  }
  const parsed = response.safeParse(event.data);
  if (!parsed.success) {
    fail('InvalidResponse', parsed.error.message.slice(0, 500));
    return;
  }
  const msg = parsed.data;
  if (!pending || msg.run !== run || msg.sequence !== pending.sequence || msg.op !== pending.op)
    return;
  const req = pending;
  if (msg.kind === 'failure') {
    if (msg.generation !== generation) return;
    fail(
      msg.code,
      msg.op +
        ' #' +
        msg.sequence +
        ' at ' +
        (msg.seconds === null ? 'initialization' : msg.seconds + ' s') +
        ' · ' +
        msg.detail,
    );
    return;
  }
  const replace = req.op === 'load' || req.op === 'restore';
  const first = replace ? (req.op === 'restore' ? req.data.seconds : 0) : (last() ?? -1) + 1;
  const expected = req.op === 'load' ? req.stage : req.op === 'restore' ? req.data.stage : model;
  if (
    msg.generation !== generation + Number(replace) ||
    msg.stage !== expected ||
    (msg.data && msg.data.seconds !== last()) ||
    (replace && (!msg.observations || msg.records.length !== 1)) ||
    (req.op === 'step' && msg.records.length !== 1) ||
    msg.records.some((r, i) => r.interruption.seconds !== first + i) ||
    (req.op === 'advance' && msg.records.length === 0)
  ) {
    fail('ProtocolMismatch', 'Unexpected model, generation or sample time');
    return;
  }
  pending = undefined;
  get('failure').hidden = true;
  if (replace) {
    generation = msg.generation;
    model = msg.stage;
    stage.value = model;
    get('evidence').textContent = illustrative(model)
      ? 'Illustrative model · Uncalibrated'
      : 'Retrospective · Unvalidated';
    get('constraints').hidden = model !== 'm5';
    get('turnover-note').hidden = model !== 'm6';
    get('supply-note').hidden = model !== 'm7';
    get('supply-method').hidden = model !== 'm7';
    reviewingTen = false;
    get('onset').hidden = !hasOnset(model);
    get('onset-note').hidden = model !== 'm8';
    get('onset-method').hidden = !hasOnset(model);
    get('lower-note').hidden = model !== 'm9';
    get('lower-method').hidden = model !== 'm9';
    get('paired-views').hidden = model !== 'm9';
    if (hasOnset(model)) selectPairedView(model === 'm9');
    observed = msg.observations!;
    series = [];
    marker = undefined;
    verification = msg.verification;
    get('verification').textContent = verification?.ok ? 'Solver checks passed' : '';
    get('message').textContent =
      req.op === 'restore' ? 'Restored at ' + first + ' s. A new series starts here.' : '';
  }
  if (msg.records.length) marker = undefined;
  series.push(...msg.records);
  if (msg.data) {
    try {
      writeRecord(key, JSON.stringify(msg.data));
      get('message').textContent = 'Checkpoint saved on this device at ' + msg.data.seconds + ' s.';
    } catch (e) {
      fail('StorageFailed', String(e));
      return;
    }
  }
  if (last() === END || (advancingToTen && last() === 10)) {
    playing = false;
    advancingToTen = false;
  }
  get('status').textContent =
    last() === END ? 'Complete' : playing ? 'Running' : last() ? 'Paused' : 'Ready';
  refresh();
  if (askPause) {
    askPause = false;
    request({ op: 'pause' });
  } else if (autoSave) {
    autoSave = false;
    request({ op: 'save' });
  } else if (advancingToTen) {
    // Only one acknowledged scientific second at a time. Playback speed has no effect.
    request({ op: 'step' });
  } else if (playing) {
    const delay = (1000 * (msg.records.length || BATCH)) / Number(speed.value);
    timer = window.setTimeout(
      () => request({ op: Number(speed.value) === 1 ? 'step' : 'advance' }),
      delay,
    );
  }
};
function pause() {
  playing = false;
  advancingToTen = false;
  clearTimeout(timer);
  if (pending) askPause = true;
  else request({ op: 'pause' });
}
button('run').onclick = () => {
  if (playing) {
    pause();
    return;
  }
  playing = true;
  request({ op: Number(speed.value) === 1 ? 'step' : 'advance' });
};
button('step').onclick = () => request({ op: 'step' });
button('to-ten').onclick = () => {
  advancingToTen = true;
  playing = true;
  request({ op: 'step' });
};
button('review-ten').onclick = () => {
  reviewingTen = !reviewingTen;
  const current = series.at(-1);
  if (current) onsetTable(current);
};
for (const id of ['lower-view', 'onset-view']) {
  button(id).onclick = () => {
    selectPairedView(id === 'lower-view');
    const current = series.at(-1);
    if (current) onsetTable(current);
  };
}
button('reset').onclick = () => request({ op: 'load', stage: model });
stage.onchange = () => request({ op: 'load', stage: STAGE.parse(stage.value) });
button('save').onclick = () => request({ op: 'save' });
button('restore').onclick = () => {
  try {
    request({ op: 'restore', data: savedData() });
  } catch (e) {
    const error = diagnostic(e, 'InvalidCheckpoint');
    fail(error.code, error.detail);
  }
};
button('export').onclick = () => {
  const blob = new Blob(
    [
      JSON.stringify({
        version: 1,
        run,
        generation,
        stage: model,
        revision: REVISION,
        hypothesis: hypothesis(model),
        evidence: evidence(model),
        verification,
        units: {
          seconds: 's',
          glucose_umol_l: 'µmol/L',
          membrane_mv: 'mV',
          energy_charge: '1',
          atp: 'µmol/gDMB',
          adp: 'µmol/gDMB',
          amp: 'µmol/gDMB',
          adenylates: 'µmol/gDMB',
          oxygen_used: 'µmol/gDMB',
          ethanol: 'µmol/gDMB',
          ...(model === 'm6' || model === 'm7' || hasOnset(model)
            ? {
                rna_adenylate_umol_g: 'µmol/gDMB',
                purine_balance_error_umol_g: 'µmol/gDMB',
              }
            : {}),
          ...(model === 'm7' || hasOnset(model)
            ? {
                net_atp_supply_umol_g_s: 'µmol/(gDMB s)',
                cytosolic_pi_umol_g: 'µmol/gDMB',
                nadh_umol_g: 'µmol/gDMB',
              }
            : {}),
          ...(hasOnset(model)
            ? {
                glucose_uptake_umol_g_s: 'µmol/(gDMB s)',
                g6p_umol_g: 'µmol/gDMB',
                fbp_umol_g: 'µmol/gDMB',
                pyruvate_umol_g: 'µmol/gDMB',
              }
            : {}),
          ...(model === 'm9'
            ? {
                pg_umol_g: 'µmol/gDMB',
                pep_umol_g: 'µmol/gDMB',
                pgk_umol_g_s: 'µmol/(gDMB s)',
                pyk_umol_g_s: 'µmol/(gDMB s)',
                pyruvate_consumption_umol_g_s: 'µmol/(gDMB s)',
                nadh_production_umol_g_s: 'µmol/(gDMB s)',
                nadh_oxidation_umol_g_s: 'µmol/(gDMB s)',
              }
            : {}),
        },
        records: series,
        observations: observed,
      }),
    ],
    { type: 'application/json' },
  );
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'cell-odyssey-' + model + '-' + last() + 's.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
document.onvisibilitychange = () => {
  if (document.hidden && playing) {
    autoSave = true;
    pause();
  }
};
request({ op: 'load', stage: model });

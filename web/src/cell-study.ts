import {
  cellRequest,
  cellResponse,
  decodeCell,
  type CellStudy,
  type Lineage,
} from './cell-protocol';
import { REVISION, END } from './protocol';
import { simulationWorker } from './runtime';

const run = document.querySelector<HTMLButtonElement>('#cell-run')!;
const save = document.querySelector<HTMLButtonElement>('#cell-export')!;
const model = document.querySelector<HTMLSelectElement>('#cell-model')!;
const fields = document.querySelector<HTMLElement>('#cell-fields')!;
const population = document.querySelector<HTMLElement>('#cell-population')!;
const arm = document.querySelector<HTMLSelectElement>('#cell-arm')!;
const status = document.querySelector('#cell-status')!;
const result = document.querySelector<HTMLElement>('#cell-result')!;
const time = document.querySelector<HTMLInputElement>('#cell-time')!;
const chart = document.querySelector<SVGSVGElement>('#cell-chart')!;
const tree = document.querySelector<HTMLDetailsElement>('#cell-lineage')!;
function showLineage(lineage?: Lineage) {
  tree.hidden = !lineage;
  if (!lineage) return;
  const rows = tree.querySelector('tbody')!;
  rows.replaceChildren();
  for (const c of lineage.cycles) {
    const row = rows.insertRow();
    row.insertCell().textContent = String(c.birth.id);
    for (const s of [c.birth.seconds, c.start_s, c.replication_complete_s, c.division_s]) {
      row.insertCell().textContent = (s / 3600).toFixed(2);
    }
  }
  const masses = lineage.final_generation.map((f) => f.body.carbon_fmol);
  tree.querySelector('#lineage-result')!.textContent =
    '8 descendants · ' +
    Math.min(...masses).toFixed(1) +
    ' – ' +
    Math.max(...masses).toFixed(1) +
    ' fmol carbon per cell. Total carbon residual ' +
    lineage.carbon_residual_fmol.toExponential(1) +
    ' fmol.';
}
let sequence = 0;
let active: CellStudy | undefined;

function plot(study: CellStudy) {
  const width = Math.max(240, chart.clientWidth);
  chart.replaceChildren();
  const draw = (tag: string, attrs: Record<string, number | string>, text?: string) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
    if (text) el.textContent = text;
    chart.append(el);
  };
  const rows = study.samples;
  const x = (seconds: number) => 30 + (seconds / END) * (width - 56);
  const y = (atp: number) => 150 - 13.5 * atp;
  for (const n of [0, 5, 10]) {
    draw('line', { x1: 30, y1: y(n), x2: x(END), y2: y(n), stroke: 'var(--soft)' });
    draw('text', { x: 2, y: y(n) + 4, fill: 'currentColor' }, n.toString());
  }
  for (const n of [0, 120, 300, END]) {
    draw('text', { x: x(n), y: 170, 'text-anchor': 'middle', fill: 'currentColor' }, n + ' s');
  }
  if (study.experiment === 'interruption' || study.experiment === 'refeed') {
    draw('rect', {
      x: x(0),
      y: y(10),
      width: x(120) - x(0),
      height: 135,
      fill: 'var(--orange)',
      opacity: 0.09,
    });
  }
  const row = rows[time.valueAsNumber]!;
  const current = x(row.chemistry_per_initial_g.seconds);
  draw('line', {
    x1: current,
    x2: current,
    y1: y(10),
    y2: y(0),
    stroke: 'var(--teal)',
    'stroke-dasharray': '4 3',
  });
  draw('polyline', {
    fill: 'none',
    stroke: 'var(--teal)',
    'stroke-width': 2.5,
    points: rows
      .map((s) => x(s.chemistry_per_initial_g.seconds) + ',' + y(s.atp_umol_per_current_g))
      .join(' '),
  });
  draw('circle', { cx: current, cy: y(row.atp_umol_per_current_g), r: 5, fill: 'var(--teal)' });
  for (const s of rows) {
    if (s.observed_atp_umol_g !== null) {
      draw('circle', {
        cx: x(s.chemistry_per_initial_g.seconds),
        cy: y(s.observed_atp_umol_g),
        r: 3.5,
        fill: 'var(--violet)',
      });
    }
  }
}

// Compare equal-volume voxels within one species at one instant. Titles
// preserve the absolute amount so that even weak gradients remain legible.
function slices(label: string, amounts: number[]) {
  const group = document.createElement('div');
  const lo = Math.min(...amounts),
    hi = Math.max(...amounts);
  const title = document.createElement('strong');
  title.textContent = label + ' · ' + lo.toPrecision(4) + ' – ' + hi.toPrecision(4) + ' µmol/g₀';
  group.append(title);
  for (let z = 0; z < 3; z++) {
    const plane = document.createElement('div');
    plane.className = 'slice';
    for (let n = 0; n < 9; n++) {
      const value = amounts[9 * z + n]!;
      const voxel = document.createElement('span');
      voxel.style.opacity = String(hi === lo ? 0.6 : 0.14 + (0.86 * (value - lo)) / (hi - lo));
      voxel.title =
        '(' + [n % 3, Math.floor(n / 3), z].join(', ') + ') · ' + value.toPrecision(7) + ' µmol/g₀';
      plane.append(voxel);
    }
    group.append(plane);
  }
  fields.append(group);
}
function inspect(study: CellStudy) {
  const s = study.samples[time.valueAsNumber]!;
  const c = s.chemistry_per_initial_g;
  const w = s.work_atp_umol_g0;
  const values = document.querySelector('#cell-values')!;
  values.replaceChildren();
  const show = (label: string, value: string) => {
    const box = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value;
    box.append(dt, dd);
    values.append(box);
  };
  document.querySelector('#cell-second')!.textContent = c.seconds + ' s';
  show('Simulated ATP', s.atp_umol_per_current_g.toFixed(3) + ' µmol/g');
  if (study.experiment === 'interruption') {
    show(
      'R1 ATP mean',
      s.observed_atp_umol_g === null ? 'No assay' : s.observed_atp_umol_g.toFixed(3) + ' µmol/g',
    );
  }
  show('Bath glucose', c.glucose_umol_l.toFixed(2) + ' µmol/L');
  show(
    'Glucose · outer / middle / inner',
    s.glucose_outer_middle_inner_umol_g0.map((n) => n.toFixed(4)).join(' / '),
  );
  show(
    'Glycolysis · invested / made',
    s.atp_balance_umol_g0.glycolytic_investment.toFixed(2) +
      ' / ' +
      s.atp_balance_umol_g0.glycolytic_payoff.toFixed(2),
  );
  show(
    'ATP · synthase / exchange',
    s.synthase_atp_umol_g0.toFixed(2) + ' / ' + s.exchanged_atp_umol_g0.toFixed(2),
  );
  const r = s.regulation;
  fields.replaceChildren();
  fields.hidden = !r;
  if (r) {
    const pct = (n: number) => (n * 100).toFixed(1) + '%';
    const p = r.purines_umol_g0;
    show('Snf1 / TORC1 / PKA', [r.snf1, r.torc1, r.pka].map(pct).join(' / '));
    show(
      'Pma1 / V-ATPase signals',
      [r.pma1_signal, r.v_atpase_assembly_signal].map(pct).join(' / '),
    );
    show(
      'Ribosomes · occupied / free',
      Math.round(r.ribosomes_occupied) + ' / ' + Math.round(r.ribosomes_free),
    );
    show('Motors · busy / free', Math.round(r.motors_busy) + ' / ' + Math.round(r.motors_free));
    show(
      'Matrix pH / proton motive force',
      r.matrix_ph.toFixed(3) + ' / ' + r.proton_motive_mv.toFixed(1) + ' mV',
    );
    show(
      'O₂ reduced / NADH oxidized',
      r.oxygen_reduced_umol_g0.toFixed(2) + ' / ' + r.nadh_oxidized_umol_g0.toFixed(2),
    );
    show('Adenylates / IMP', p.adenylates.toFixed(4) + ' / ' + p.imp.toFixed(4));
    show('Inosine / hypoxanthine', p.inosine.toFixed(4) + ' / ' + p.hypoxanthine.toFixed(4));
    slices('Glucose', r.fields.glucose_umol_g0);
    slices('Oxygen', r.fields.oxygen_umol_g0);
  }
  show('Mitochondrial potential', c.membrane_mv.toFixed(1) + ' mV');
  show('Cytosol / vacuole pH', s.cytosolic_ph.toFixed(3) + ' / ' + s.vacuolar_ph.toFixed(3));
  show('ATP spent · Pma1 / V-ATPase', w.pma1.toFixed(2) + ' / ' + w.v_atpase.toFixed(2));
  show('ATP spent · motors / translation', w.motor.toFixed(4) + ' / ' + w.translation.toFixed(2));
  show(
    'Fused cargo / damaged protein',
    s.fused_umol_c_g0.toFixed(2) + ' / ' + s.receiver_umol_c_g0.damaged_protein.toFixed(2) + ' C',
  );
  show('Turgor / dry mass', s.turgor_mpa.toFixed(3) + ' MPa / ' + s.dry_mass_pg.toFixed(3) + ' pg');
  show('Cell / bud volume', s.volume_fl.toFixed(2) + ' / ' + s.bud_fl.toFixed(2) + ' fL');
  show('Genome replicated', (100 * s.replication_fraction).toFixed(2) + '%');
  const gates = s.checkpoints;
  const pending = [
    !gates.replication_complete && 'replication',
    !gates.sufficient_incorporation && 'biomass',
    !gates.bud_expanded && 'bud volume',
    !gates.membrane_supplied && 'membrane',
    !gates.energy_available && 'MgATP or pH',
  ].filter(Boolean);
  document.querySelector('#cell-gates')!.textContent = pending.length
    ? 'Waiting for ' + pending.join(', ') + '.'
    : 'All five division checkpoints passed.';
  plot(study);
}

chart.onclick = (event) => {
  if (!active) return;
  const width = Math.max(240, chart.clientWidth);
  const requested =
    ((event.clientX - chart.getBoundingClientRect().left - 30) / (width - 56)) * END;
  const distance = (index: number) =>
    Math.abs(active!.samples[index]!.chemistry_per_initial_g.seconds - requested);
  const closest = active.samples.reduce(
    (best, _, index) => (distance(index) < distance(best) ? index : best),
    0,
  );
  time.valueAsNumber = closest;
  inspect(active);
};
new ResizeObserver(() => {
  if (active) plot(active);
}).observe(chart);
time.oninput = () => {
  if (active) inspect(active);
};
model.onchange = arm.onchange = () => {
  active = undefined;
  status.textContent = '';
  result.hidden = save.hidden = true;
  save.onclick = null;
};
run.onclick = () => {
  const request = cellRequest.parse({
    v: 1,
    revision: REVISION,
    sequence: ++sequence,
    experiment: arm.value,
    model: model.value,
  });
  const worker = simulationWorker('cell.worker.js');
  run.disabled = model.disabled = arm.disabled = true;
  result.hidden = save.hidden = true;
  active = undefined;
  status.textContent = 'Solving coupled reactions…';
  const finish = (message: string) => {
    worker.terminate();
    status.textContent = message;
    run.disabled = model.disabled = arm.disabled = false;
  };
  worker.onmessage = ({ data }: MessageEvent<unknown>) => {
    const parsed = cellResponse.safeParse(data);
    if (
      !parsed.success ||
      parsed.data.sequence !== sequence ||
      parsed.data.model !== request.model ||
      parsed.data.experiment !== request.experiment
    )
      return finish('Invalid response from the cell worker.');
    const answer = parsed.data;
    if (answer.kind === 'failure') return finish(answer.code + ' · ' + answer.detail);
    try {
      const { parsed: study, report } = decodeCell(answer.json);
      if (study.experiment !== request.experiment) return finish('Mismatched cell experiment.');
      const batch = answer.population;
      const regulated = request.model === 'regulated';
      if (regulated !== !!batch || regulated !== (study.schema === 'vita.regulated.v1'))
        return finish('Mismatched cell model.');
      if (Boolean(answer.lineage) !== (regulated && request.experiment === 'control'))
        return finish('Unexpected steady-feed projection.');
      if (
        batch &&
        (Boolean(answer.recovery) !== (batch.backend === 'cpu') ||
          (batch.backend === 'webgpu') !== (answer.software !== undefined))
      )
        return finish('Incomplete population diagnostics.');
      showLineage(answer.lineage);
      population.hidden = !batch;
      if (batch) {
        const backend =
          batch.backend === 'cpu'
            ? 'CPU fallback'
            : (answer.software ? 'WebGPU · software' : 'WebGPU') +
              ' · max scaled error ' +
              batch.max_scaled_difference.toExponential(1);
        population.textContent =
          'Separate population trial at 80 s · ' +
          batch.cells +
          ' cells × ' +
          batch.steps +
          ' ms · ' +
          backend +
          '. Glucose after the trial spans ' +
          batch.glucose_umol_g0_range.map((n) => n.toPrecision(4)).join(' – ') +
          ' µmol/g₀. ' +
          (answer.recovery?.detail ?? '');
      }
      const rows = study.samples;
      const end = rows[rows.length - 1]!.chemistry_per_initial_g.seconds;
      time.value = time.max = String(rows.length - 1);
      const { division_observed, first_nonnegative_matrix_mv_s, atp_mae_umol_g } = study.outcome;
      finish(division_observed ? 'Separated at ' + end + ' s' : 'No separation by ' + end + ' s');
      document.querySelector<HTMLElement>('#cell-legend')!.hidden =
        study.experiment !== 'interruption';
      document.querySelector('#cell-note')!.textContent = [
        regulated
          ? 'Slices show z = 0, 1, 2 from left to right. Darker means more per voxel on a separate scale for each species and time. Counts are mean occupancies. Purine and respiratory amounts use µmol/g initial dry mass.'
          : '',
        'Glucose pools and cumulative ATP transfers use µmol/g initial dry mass. Mitochondrial exchange redistributes ATP within the cell. Cargo and damaged protein use µmol carbon/g initial dry mass.',
        atp_mae_umol_g === null
          ? ''
          : 'Mean absolute ATP error over matched post-baseline samples is ' +
            atp_mae_umol_g.toFixed(3) +
            ' µmol/g.',
        first_nonnegative_matrix_mv_s === null
          ? ''
          : 'Matrix potential reaches zero or above at ' +
            first_nonnegative_matrix_mv_s +
            ' s. Interpret this trajectory with caution.',
      ].join(' ');
      save.onclick = () => {
        const json = batch
          ? JSON.stringify({
              ...report,
              lineage: answer.lineage,
              population: batch,
              software: answer.software,
              recovery: answer.recovery,
            })
          : answer.json;
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download =
          'cell-odyssey-cell-' + (regulated ? 'regulated-' : '') + request.experiment + '.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      result.hidden = save.hidden = false;
      active = study;
      inspect(study);
    } catch (cause) {
      finish('Invalid cell report · ' + String(cause).slice(0, 512));
    }
  };
  worker.onerror = (event) => finish(event.message || 'Cell worker failed.');
  worker.onmessageerror = () => finish('Could not read the cell report.');
  worker.postMessage(request);
};

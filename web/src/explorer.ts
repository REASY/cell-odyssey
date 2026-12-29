import {
  experiment as condition,
  type Condition,
  type SceneCycle,
  type SceneFrame,
} from './cell-protocol';
import { explorerMode, openingScene, remember } from './navigation';
import { Timeline, readLink, sceneLink } from './scene';
import { cellMotion, chemistry, growthAt, growthMotion } from './space/cell-motion';
import { CyclePlayback } from './space/cycle-motion';
import { CellTour } from './space/tour';
import {
  get,
  button,
  input,
  select,
  dialog,
  fixed,
  metric,
  pressed,
  toggle,
  drawer,
  enableControls,
  viewport,
} from './space/viewport';
import { z } from 'zod';
import { atlas, icon } from './space/catalog';
import { Activity } from './space/reactions';
import { Traffic } from './space/traffic';
import { type Motion } from './space/anatomy';
import { Growth, Metabolism, type Environment, type MetaboliteSample } from './space/sources';
import { END, diagnostic } from './protocol';

const modeSchema = z.enum(['cell', 'metabolism', 'cycle']);
type Mode = z.infer<typeof modeSchema>;
const arms = z.enum(['interruption', 'control']);
const media = z.enum(['rich', 'limited', 'starved', 'oxidative']);
const speed = z.coerce.number().min(0.1).max(60);
const intTime = z.coerce.number().int().min(0).max(END);
const percent = (v: number) => Math.round(v * 100) + '%';
const choices = {
  cell: [
    ['interruption', 'Feed interruption'],
    ['control', 'Steady feed'],
    ['starvation', 'Starvation'],
    ['refeed', 'Refeeding'],
  ],
  metabolism: [
    ['interruption', 'Feed interruption'],
    ['control', 'Steady feed'],
  ],
  cycle: [
    ['rich', 'Rich medium'],
    ['limited', 'Limited feed'],
    ['starved', 'Starvation'],
    ['oxidative', 'Oxidative stress'],
  ],
};
const rates = {
  cell: [0.5, 1, 5, 10, 30, 60],
  metabolism: [0.5, 1, 5, 10, 30, 60],
  cycle: [0.5, 1, 2, 5, 10, 30],
};
let mode: Mode = 'cell';
let timeline: Timeline | undefined;
let cycle: SceneCycle | undefined;
const link = readLink();
const toCinema = sceneLink(document.querySelector<HTMLAnchorElement>('a.cinema')!, 'cinema');
const layers = z.enum(['anatomy', 'glucose', 'oxygen']);
let layer: z.infer<typeof layers> = 'anatomy';
function horizon() {
  return cycle?.growth.length ?? timeline?.end ?? END;
}
function available() {
  return cycle?.growth.length ?? timeline?.last ?? -1;
}

let arm: 'control' | 'interruption' = 'interruption';
let environment: Environment = 'rich';
let time = 0,
  flow = 0,
  rate = 1;
let playing = false,
  ready = false,
  version = 0;
let lastCycleFrame = 0;
let growth: CyclePlayback | undefined;
let traffic = new Traffic();
let dirty = true;
let seekRequest: number | undefined;
let lastStats = '';
const activity = new Activity(() => {
  dirty = true;
});
const stage = viewport({
  refresh: () => {
    dirty = true;
  },
  pause: () => play(false),
  onInspect: () => activity.display(false),
  onEscape: () => {
    if (!tour) return false;
    endTour();
    return true;
  },
  filename: 'cell-odyssey-cell.png',
});
const { view, hidden, settings, renders } = stage;
const loading = get('loading');
function setReady(value: boolean) {
  ready = value;
  enableControls(value);
}
let latestFailure = '';
function fail(cause: unknown) {
  const f = diagnostic(cause, 'SimulationError');
  endTour();
  setReady(false);
  latestFailure = f.code + ' · ' + f.detail;
  get('error').textContent = latestFailure;
  get('error').hidden = false;
  loading.hidden = true;
  play(false);
}
let modelError: Error | undefined;
let experiment: Metabolism;
function startReference() {
  modelError = undefined;
  experiment = new Metabolism(
    () => {
      if (mode !== 'metabolism') return;
      if (experiment.last === 0) dirty = true;
      if (seekRequest !== undefined && experiment.last >= seekRequest) {
        const requested = seekRequest;
        seekRequest = undefined;
        seek(requested);
      }
    },
    (error) => {
      modelError = error;
      if (mode === 'metabolism') fail(error);
    },
  );
}

function armSample() {
  return experiment.sample(Math.floor(time), arm);
}
function terminal() {
  if (mode === 'cell') return time >= horizon();
  return mode === 'cycle'
    ? (growth?.finished ?? false)
    : mode === 'metabolism'
      ? time >= END
      : false;
}
function play(running: boolean) {
  if (running && !playing && mode === 'cycle') lastCycleFrame = performance.now();
  playing = running;
  button('play').innerHTML = icon(running ? 'pause' : 'play');
  button('play').setAttribute('aria-label', running ? 'Pause' : terminal() ? 'Replay' : 'Play');
  button('play').title = button('play').getAttribute('aria-label')!;
}
function enterInterior() {
  if (pressed('sem')) button('sem').click();
}
let tour: CellTour | undefined;
function endTour() {
  if (!tour) return;
  tour = undefined;
  settings();
  document.body.classList.remove('touring');
  button('tour').setAttribute('aria-pressed', 'false');
  button('tour').title = 'Take a guided camera tour';
  get('shot').hidden = true;
}
toggle('tour', (enabled) => {
  if (!enabled) {
    endTour();
    return;
  }
  enterInterior();
  if (pressed('stain')) button('stain').click();
  if (pressed('spin')) button('spin').click();
  activity.display(false);
  // A fully opaque or clipped wall can obscure the entire route. Leave
  // the panel values intact and reinstate them at the end of the shot.
  view.section(false, 0);
  view.opacity(0.38);
  tour = new CellTour(hidden);
  document.body.classList.add('touring');
  button('tour').title = 'Stop camera tour';
  get('cell').focus({ preventScroll: true });
});
for (const type of ['pointerdown', 'wheel', 'keydown']) {
  get('cell').addEventListener(
    type,
    (event) => {
      if (event instanceof KeyboardEvent && !/^(Arrow.*|Home|[+=-])$/.test(event.key)) return;
      if (tour) endTour();
    },
    { capture: true },
  );
}
toggle('stain', (enabled) => {
  if (enabled) enterInterior();
  view.stain(enabled);
});
toggle('sem', (enabled) => {
  if (enabled) {
    if (pressed('stain')) button('stain').click();
    activity.display(false);
  }
  get('surface-caption').hidden = !enabled;
  get('inspect-hint').textContent = enabled ? 'Double-click to zoom' : 'Select to inspect';
  get('settings').hidden = enabled || (!pressed('slice') && !pressed('opacity'));
  view.sem(enabled);
});
// Inspecting organelles or changing a layer brings back the interior.
for (const id of ['labels', 'opacity', 'slice', 'structures', 'show-all', 'activity', 'focus']) {
  get(id).addEventListener('click', enterInterior, { capture: true });
}
function explain() {
  play(false);
  get('diagnostics').textContent = JSON.stringify(
    {
      rendering: view.backend,
      renderFallback: view.reason || undefined,
      mode,
      ...(mode === 'cell'
        ? sceneDetails()
        : mode === 'cycle'
          ? growth?.state
          : { hypothesis: 'r1-f1-lower-v1', arm, ...armSample() }),
      lastFailure: latestFailure || undefined,
    },
    null,
    2,
  );
  dialog.showModal();
}
button('about').onclick = explain;
button('evidence').onclick = explain;

function metabolismStats(m: MetaboliteSample) {
  const { chosen } = stage;
  const unit = ' µmol/g';
  let stats = metric('ATP', fixed(m.atp, 3) + unit, '#5de5c7');
  if (chosen === 'mitochondria')
    stats +=
      metric('Membrane Δψ', fixed(m.membrane_mv!, 1) + ' mV', '#ff9961') +
      metric('Cell NADH', fixed(m.nadh_umol_g, 3) + unit);
  else if (chosen === 'vesicles' || chosen === 'actin' || chosen === 'golgi') {
    const t = traffic.snapshot();
    stats +=
      metric('Cargo speed', fixed(t.speed) + ' µm/s') + metric('Delivered', String(t.delivered));
  } else
    stats +=
      metric('Bath glucose', fixed(m.glucose_umol_l, 1) + ' µM') +
      metric('Glucose uptake', fixed(m.glucose_uptake_umol_g_s, 3) + ' µmol/(g·s)');
  return stats;
}

function sceneDetails() {
  if (!timeline || timeline.last < 0) return;
  if (cycle)
    return {
      model: 'Growth projection',
      birth: cycle.birth,
      point: growthAt(cycle, time),
      division_s: cycle.division_s,
      mother: cycle.mother,
      daughter: cycle.daughter,
    };
  const cursor = timeline.at(time);
  const { frame: f } = cursor;
  const m = cellMotion(cursor, layer, undefined);
  return {
    model: 'Regulated cell',
    arm: timeline.arm,
    seconds: f.state.chemistry_per_initial_g.seconds,
    state: f.state,
    packets: f.packets,
    separated: f.separated,
    finished: f.finished,
    rates_umol_g0_s: Object.fromEntries(cursor.reactions.map((r) => [r.id, r.rate])),
    display: {
      layer,
      budRadius: m.budRadius,
      occupancy: m.biology!.occupancy,
      cargo: m.traffic.vesicles.map((v) => ({ id: v.id, phase: v.phase, position: v.position })),
      lanes: m.traffic.cables.length,
    },
  };
}
function cellStats(f: SceneFrame) {
  const { chosen } = stage;
  const s = f.state,
    r = s.regulation,
    work = s.work_atp_umol_g0;
  const unit = ' µmol/g₀';
  let stats = metric('ATP', fixed(s.atp_umol_per_current_g, 3) + ' µmol/g', '#5de5c7');
  switch (chosen) {
    case 'mitochondria':
      stats +=
        metric('Membrane Δψ', fixed(s.chemistry_per_initial_g.membrane_mv, 1) + ' mV') +
        metric('Matrix pH', fixed(r.matrix_ph)) +
        metric('Cell NADH', fixed(s.chemistry_per_initial_g.nadh_umol_g, 3) + unit);
      break;
    case 'actin':
    case 'golgi':
    case 'vesicles':
      stats +=
        metric('Busy motors', fixed(r.motors_busy, 0) + ' / 512') +
        metric('In transit', fixed(f.packets.transit_end - f.packets.docked_end, 1) + ' packets') +
        metric('Fused', fixed(f.packets.fused, 1) + ' packets');
      break;
    case 'ribosomes':
    case 'er':
      stats +=
        metric('Occupied', percent(r.ribosomes_occupied / 200000)) +
        metric('Translation ATP', fixed(work.translation, 1) + unit) +
        metric('Damaged protein', fixed(s.receiver_umol_c_g0.damaged_protein) + ' µmol C/g₀');
      break;
    case 'nucleus':
    case 'bud':
      stats +=
        metric('DNA copied', percent(s.replication_fraction)) +
        metric('Bud volume', fixed(s.bud_fl) + ' fL') +
        metric('Checkpoints', Object.values(s.checkpoints).filter(Boolean).length + ' / 5');
      break;
    case 'vacuole':
    case 'envelope':
      stats +=
        metric('Cytosolic pH', fixed(s.cytosolic_ph)) +
        metric('Vacuole pH', fixed(s.vacuolar_ph)) +
        metric(
          chosen === 'vacuole' ? 'V-ATPase ATP' : 'Pma1 ATP',
          fixed(chosen === 'vacuole' ? work.v_atpase : work.pma1) + unit,
        );
      break;
    default:
      stats +=
        metric('Snf1', percent(r.snf1)) +
        metric('TORC1', percent(r.torc1)) +
        metric('PKA', percent(r.pka));
  }
  return stats;
}
function cellEvent(arm: Condition, f: SceneFrame) {
  const s = f.state,
    t = s.chemistry_per_initial_g.seconds;
  if (f.separated) return 'Separated · 5/5 checks';
  if (f.finished) return 'No division · ' + percent(s.replication_fraction) + ' DNA';
  const label =
    arm === 'control'
      ? 'Steady feed'
      : arm === 'starvation'
        ? 'Starvation'
        : t >= 120
          ? 'Feed resumed'
          : arm === 'refeed'
            ? 'Scarcity'
            : 'Feed off';
  return label + ' · ' + percent(s.replication_fraction) + ' DNA';
}
function updateInfo() {
  let stats = '',
    clock = '',
    end = '',
    event = '',
    progress = 0;
  if (mode === 'cell' && timeline) {
    const summary = get('cell-state');
    summary.hidden = false;
    const limit = horizon();
    const seconds = Math.floor(time);
    const cursor = cycle ? undefined : timeline.at(time);
    if (cycle) {
      const p = growthAt(cycle, time);
      summary.textContent =
        'Cell ' +
        cycle.birth.id +
        ' · ' +
        (terminal() ? 'Divided' : 'DNA ' + percent(p.replication_fraction));
      stats =
        metric('Lineage time', p.seconds / 60 + ' min') +
        metric('Carbon', fixed(p.carbon_fmol, 1) + ' fmol') +
        metric('Bud carbon', fixed(p.bud_carbon_fmol, 1) + ' fmol') +
        metric('Work', fixed(p.construction_atp_fmol, 1) + ' fmol ATP');
      event = terminal()
        ? 'Divided → ' + cycle.mother + ' + ' + cycle.daughter
        : p.seconds < cycle.start_s
          ? 'Growth'
          : 'DNA ' + percent(p.replication_fraction);
      toCinema('control', timeline.end);
    } else if (cursor) {
      const f = cursor.frame;
      const status = f.separated
        ? 'Separated'
        : f.finished
          ? 'No division'
          : 'Adaptation ' + percent(f.state.adaptation);
      const detail =
        'Charge ' + fixed(f.state.chemistry_per_initial_g.energy_charge) + ' · ' + status;
      if (summary.textContent !== detail) summary.textContent = detail;
      stats = cellStats(f);
      event = cellEvent(timeline.arm, f);
      activity.update(cursor.reactions);
      toCinema(timeline.arm, seconds);
      const values = chemistry(cursor, layer);
      get('field-range').hidden = !values;
      if (values) {
        get('field-range').classList.toggle('oxygen', layer === 'oxygen');
        get('field-range').textContent =
          Math.min(...values).toPrecision(3) +
          ' – ' +
          Math.max(...values).toPrecision(3) +
          ' µmol/g₀ per site';
      }
    }
    const unit = cycle ? ' min' : ' s';
    clock = seconds + unit;
    end = limit + unit;
    if (seekRequest !== undefined) event = 'Calculating ' + seekRequest + unit + '…';
    input('seek').max = String(limit);
    input('seek').value = String(seekRequest ?? seconds);
    input('seek').style.setProperty('--pc', percent((seekRequest ?? seconds) / limit));
  } else if (mode === 'metabolism') {
    const m = armSample();
    if (!m) return;
    stats = metabolismStats(m);
    activity.update(experiment.reactions(m.seconds, arm));
    clock = m.seconds + ' s';
    end = END + ' s';
    event =
      arm === 'control'
        ? 'Steady feed'
        : m.seconds >= 120
          ? 'Feed resumed'
          : 'Feed off · resumes at 120 s';
    if (seekRequest !== undefined) event = 'Calculating ' + seekRequest + ' s…';
    input('seek').value = String(seekRequest ?? m.seconds);
    input('seek').style.setProperty('--pc', percent((seekRequest ?? time) / END));
  } else if (mode === 'cycle' && growth) {
    const life = growth.state;
    stats =
      metric('Bud growth', percent(life.progress), '#59e7c3') +
      metric('Reserve', percent(life.reserve)) +
      metric('Adaptation', percent(life.adaptation)) +
      metric('Damage', percent(life.damage), '#ff8a74');
    clock = life.minutes + ' min';
    end = percent(life.progress);
    event = life.phase[0]!.toUpperCase() + life.phase.slice(1);
    progress = growth.progress;
  }
  (get('progress') as HTMLProgressElement).value = progress;
  get('now').textContent = clock;
  get('event').textContent = event;
  get('end').textContent = end;
  if (stats !== lastStats) {
    get('metrics').innerHTML = stats;
    lastStats = stats;
  }
  button('next').disabled = !ready || terminal() || seekRequest !== undefined;
  if (terminal() && (playing || button('play').getAttribute('aria-label') !== 'Replay'))
    play(false);
  if (!terminal() && button('play').getAttribute('aria-label') === 'Replay') play(false);
}

function motion(): Motion {
  if (mode === 'cell' && timeline)
    return cycle
      ? growthMotion(cycle, time)
      : cellMotion(timeline.at(time), layer, activity.highlighted);
  if (mode === 'cycle' && growth) return growth.motion();
  const m = mode === 'metabolism' ? armSample() : undefined;
  const reactions = m ? experiment.reactions(m.seconds, arm) : [];
  const flux = (id: string) => reactions.find((r) => r.id === id)?.rate ?? 0;
  return {
    damage: 0,
    nucleus: 0,
    budRadius: 0.31,
    separation: 0,
    voltage: m ? Math.max(0, -m.membrane_mv! / 150) : 0,
    uptake: m?.glucose_uptake_umol_g_s ?? 0,
    flow,
    traffic: traffic.snapshot(),
    pyruvate: flux('T01'),
    atp: flux('W06'),
    highlight: activity.highlighted,
  };
}

// Rebuild the illustration from accepted samples on seek. Integrate the
// held energy-charge signal over every crossed interval even on slow frames.
function seek(target: number) {
  const limit = Math.min(target, experiment.last);
  if (limit < 0) return;
  if (limit < time) {
    time = 0;
    flow = 0;
    traffic = new Traffic();
  }
  while (time < limit) {
    const current = armSample()!;
    const next = Math.min(limit, current.seconds + 1);
    const dt = next - time;
    flow += current.energy_charge * dt;
    traffic.advance(dt, current.energy_charge, 0.31, 0);
    time = next;
  }
  dirty = true;
}
function reset() {
  seekRequest = undefined;
  time = 0;
  flow = 0;
  traffic = new Traffic();
  if (mode === 'cycle') growth?.reset();
  dirty = true;
  play(false);
}
function advance(delta: number, single = false) {
  if (!ready || terminal() || seekRequest !== undefined) return;
  if (mode === 'cell') {
    const target = single ? Math.floor(time) + 1 : time + delta;
    if (single && target > available()) seekRequest = target;
    time = Math.min(available(), target);
    dirty = true;
  } else if (mode === 'metabolism') {
    seek(single ? Math.floor(time) + 1 : time + delta);
  } else if (mode === 'cycle' && growth) {
    growth.advance(delta, environment, single);
    dirty = true;
  }
}

function configureCycle() {
  const projected = !!cycle;
  get('chemistry').hidden = projected;
  get('field-range').hidden = true;
  get('activity').hidden = projected;
  get('evidence').querySelector('span')!.textContent = projected
    ? 'Growth projection · minutes'
    : 'Regulated · unvalidated';
  document.querySelector<HTMLAnchorElement>('a.cinema')!.title = projected
    ? 'Cinema · return to founder separation'
    : 'Molecular cinema';
  select('speed').replaceChildren(
    ...rates.cell.map((v) => new Option(v + (projected ? ' min/s' : '×'), String(v))),
  );
  rate = projected ? 10 : 1;
  select('speed').value = String(rate);
  activity.display(false);
  reset();
}
select('lineage').onchange = () => {
  const id = z.coerce.number().int().min(0).max(7).parse(select('lineage').value);
  cycle = timeline?.cycles?.[id - 1];
  configureCycle();
  if (!cycle && timeline) time = timeline.end;
};
select('chemistry').onchange = () => {
  layer = layers.parse(select('chemistry').value);
  enterInterior();
  dirty = true;
};
function stream(arm: Condition, generation: number, switching: boolean, initial?: number) {
  time = 0;
  seekRequest = initial;
  select('scenario').value = arm;
  select('lineage').replaceChildren(new Option('Founder · detailed model', '0'));
  select('lineage').hidden = true;
  timeline = new Timeline(
    arm,
    () => {
      if (generation !== version || !timeline) return;
      if (!ready) {
        if (!switching) view.home();
        setReady(true);
        play(initial === undefined && !matchMedia('(prefers-reduced-motion: reduce)').matches);
        dirty = true;
      }
      if (timeline.finished) {
        if (timeline.cycles) {
          for (const c of timeline.cycles)
            select('lineage').add(
              new Option(
                'Cell ' +
                  c.birth.id +
                  ' · ' +
                  (c.birth.id === 1
                    ? 'founder daughter'
                    : (c.birth.id % 2 === 0 ? 'mother' : 'daughter') +
                      ' from ' +
                      Math.floor(c.birth.id / 2)),
                String(c.birth.id),
              ),
            );
          select('lineage').hidden = false;
        }
        dirty = true;
      }
      if (seekRequest !== undefined && (timeline.finished || timeline.last >= seekRequest)) {
        time = Math.min(seekRequest, timeline.last);
        seekRequest = undefined;
        dirty = true;
      }
    },
    (cause) => {
      if (generation === version) fail(cause);
    },
  );
}
async function activate(next: Mode, arm: Condition = 'interruption', initial?: number) {
  const generation = ++version;
  try {
    await loadMode(next, generation, arm, initial);
  } catch (cause) {
    if (generation === version) fail(cause);
  }
}
async function loadMode(next: Mode, generation: number, condition: Condition, initial?: number) {
  const switching = mode === 'cell' && next === 'cell' && !!timeline;
  if (mode === 'metabolism') experiment?.dispose();
  timeline?.dispose();
  timeline = undefined;
  cycle = undefined;
  toCinema();
  document.querySelector<HTMLAnchorElement>('a.cinema')!.title = 'Molecular cinema';
  get('cell-options').hidden = next !== 'cell';
  get('cell-state').hidden = true;
  get('chemistry').hidden = false;
  get('field-range').hidden = true;
  get('rate-unit').textContent = next === 'cell' ? 'µmol/(g₀·s)' : 'µmol/(g·s)';
  const scrub = next === 'cell' || next === 'metabolism';
  input('seek').max = String(END);
  mode = next;
  remember(next);
  setReady(false);
  seekRequest = undefined;
  play(false);
  get('error').hidden = true;
  openingScene(mode);
  select('scenario').replaceChildren(...choices[mode].map(([v, label]) => new Option(label, v)));
  select('speed').replaceChildren(...rates[mode].map((v) => new Option(v + '×', String(v))));
  rate = mode === 'cycle' ? 2 : 1;
  select('speed').value = String(rate);
  arm = 'interruption';
  environment = 'rich';
  input('seek').hidden = !scrub;
  get('progress').hidden = scrub;
  get('progress').setAttribute('aria-label', 'Bud growth');
  get('clock').classList.toggle('cycle', mode === 'cycle');
  activity.display(false);
  get('activity').hidden = !scrub;
  endTour();
  get('tour').hidden = !scrub;
  get('evidence').querySelector('span')!.textContent =
    mode === 'cell'
      ? 'Regulated · unvalidated'
      : mode === 'cycle'
        ? 'Illustrative growth model'
        : 'Metabolism · Unvalidated model';
  if (!switching) {
    hidden.clear();
    drawer(false);
  }
  stage.select(switching ? stage.chosen : mode === 'cycle' ? 'bud' : 'mitochondria');
  if (mode === 'cell') return stream(condition, generation, switching, initial);
  if (mode === 'cycle') {
    if (!growth) {
      const g = await Growth.create();
      if (generation !== version) {
        g.dispose();
        return;
      }
      growth = new CyclePlayback(g);
    }
  } else {
    startReference();
    while (experiment.last < 0) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      if (generation !== version) return;
      if (modelError) throw modelError;
    }
  }
  if (mode === 'metabolism' && modelError) throw modelError;
  reset();
  view.home();
  setReady(true);
  play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
}
button('restart').onclick = reset;
button('play').onclick = () => {
  if (terminal()) reset();
  play(!playing);
};
button('next').onclick = () => {
  play(false);
  advance(0, true);
};
input('seek').oninput = () => {
  play(false);
  if (mode === 'cell') {
    const target = z.coerce.number().int().min(0).max(horizon()).parse(input('seek').value);
    seekRequest = target > available() ? target : undefined;
    if (seekRequest === undefined) time = target;
    dirty = true;
    return;
  }
  const requested = intTime.parse(input('seek').value);
  seekRequest = requested > experiment.last ? requested : undefined;
  if (seekRequest === undefined) seek(requested);
  dirty = true;
};
select('speed').onchange = () => {
  rate = speed.parse(select('speed').value);
};
select('scenario').onchange = () => {
  const v = select('scenario').value;
  if (mode === 'cell') void activate('cell', condition.parse(v), 0);
  else if (mode === 'metabolism') {
    arm = arms.parse(v);
    reset();
  } else environment = media.parse(v);
};
function start() {
  let last = performance.now();
  const frame = (now: number) => {
    if (!view.budget.due(now)) {
      requestAnimationFrame(frame);
      return;
    }
    const dt = Math.max(0, Math.min(0.26, (now - last) / 1000));
    last = now;
    try {
      if (!ready || renders.busy) {
        lastCycleFrame = now;
        requestAnimationFrame(frame);
        return;
      }
      if (playing && mode === 'cycle') {
        // A slow draw can take longer than the camera's easing limit.
        // Catch up at most one second of playback per presented frame.
        // advance() still visits every minute and stops at the first terminal state.
        const elapsed = Math.max(0, now - lastCycleFrame);
        lastCycleFrame += elapsed;
        advance(Math.min(1, elapsed / 1000) * rate);
      } else if (playing) advance(dt * rate);
      if (dirty) updateInfo();
      const pose = tour?.advance(dt, innerWidth / innerHeight);
      if (tour && !pose) {
        endTour();
        view.home();
      }
      if (pose) {
        const name = pose.from.part ? atlas[pose.from.part][0] : 'Budding yeast';
        const title = get('shot');
        if (title.textContent !== name) title.textContent = name;
        title.hidden = !pose.resting;
      }
      const presented = stage.present(now, dt, dirty ? motion() : undefined, pose);
      if (presented && !loading.hidden) loading.hidden = true;
      dirty = false;
    } catch (e) {
      fail(e);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
async function init() {
  setReady(false);
  await view.init();
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    button.onclick = () => {
      void activate(modeSchema.parse(button.dataset.mode)).catch(fail);
    };
  }
  await activate(explorerMode(), link?.arm, link?.t);
  start();
}
void init().catch(fail);

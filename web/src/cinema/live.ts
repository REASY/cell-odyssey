import { experiment } from '../cell-protocol';
import { Timeline, readLink, sceneLink } from '../scene';
import { END } from '../protocol';

// Display scales per illustrative loop. ATP and carbon use initial dry mass.
// Replication is a fraction of one genome.
const perCycle = {
  transport: 0.1,
  synthesis: 500,
  translation: 150,
  replication: 0.04,
  pump: 38,
  proteasome: 10,
  fusion: 25,
};
export type Chapter = keyof typeof perCycle;
export const filmMsPerSecond = 40;
export const illustrationMs = 12000;
export function liveMotion(invalidate: (time?: number) => void) {
  const select = document.querySelector<HTMLSelectElement>('#motion-model')!;
  const display = document.querySelector<HTMLElement>('#motion-value')!;
  const caption = document.querySelector<HTMLElement>('#motion-mode')!;
  const back = Array.from(document.querySelectorAll<HTMLAnchorElement>('.back'), (a) =>
    sceneLink(a, 'explorer'),
  );
  const link = readLink();
  let timeline: Timeline | undefined;
  let error = false;
  let target: number | undefined;
  function duration() {
    return select.value ? (timeline?.end ?? END) * filmMsPerSecond : illustrationMs;
  }
  function available() {
    return select.value ? Math.max(0, timeline?.last ?? 0) * filmMsPerSecond : illustrationMs;
  }
  function seek(ms: number) {
    const desired = Math.min(duration(), ms);
    target = desired > available() ? desired : undefined;
    if (target !== undefined)
      display.textContent = 'Solving to ' + (desired / filmMsPerSecond).toFixed(1) + ' s…';
    return target === undefined ? desired : undefined;
  }
  function start(requested: number) {
    timeline?.dispose();
    timeline = undefined;
    error = false;
    target = undefined;
    display.textContent = '';
    display.title = '';
    caption.textContent = select.value ? 'Model-driven motion' : 'Illustrative animation';
    invalidate(0);
    if (!select.value) {
      back.forEach((update) => update());
      return;
    }
    const arm = experiment.parse(select.value);
    back.forEach((update) => update(arm, requested));
    display.textContent = 'Solving…';
    const fail = (cause: unknown) => {
      error = true;
      target = undefined;
      display.title = String(cause);
      display.textContent = 'Simulation stopped · ' + String(cause);
      invalidate();
    };
    try {
      timeline = new Timeline(
        arm,
        () => {
          if (!timeline) return;
          if (target !== undefined) invalidate(seek(target));
          else if (timeline.last === 0 || timeline.finished) invalidate();
        },
        fail,
      );
      seek(requested * filmMsPerSecond);
    } catch (cause) {
      fail(cause);
    }
  }
  select.onchange = () => start(0);
  function init() {
    select.value =
      location.hash.split('?')[0] === '#illustration' ? '' : (link?.arm ?? 'interruption');
    start(link?.t ?? 0);
  }
  function pose(chapter: Chapter, ms: number) {
    if (!select.value) return { phase: ms / illustrationMs, activity: 1 };
    if (!timeline || timeline.last < 0) return { phase: 0, activity: 0 };
    const t = Math.min(timeline.last, ms / filmMsPerSecond);
    const { frame, blend } = timeline.at(t);
    const s = frame.state;
    const r = s.regulation;
    let activity = 1;
    let label: string;
    let extent: number;
    let quantity = 'Cumulative ATP';
    let units = 'µmol/g₀';
    switch (chapter) {
      case 'synthesis': {
        extent = blend((f) => f.state.synthase_atp_umol_g0);
        const voltage = s.chemistry_per_initial_g.membrane_mv;
        activity = Math.max(0, Math.min(1, -voltage / 150));
        label = 'Δψ ' + voltage.toFixed(1) + ' mV';
        break;
      }
      case 'transport':
        extent = blend((f) => f.state.work_atp_umol_g0.motor);
        activity = r.motors_busy / 512;
        label = Math.round(r.motors_busy) + ' / 512 motors busy';
        break;
      case 'translation':
        extent = blend((f) => f.state.work_atp_umol_g0.translation);
        activity = r.ribosomes_occupied / 200000;
        label = Math.round(100 * activity) + '% ribosomes occupied';
        break;
      case 'pump':
        extent = blend((f) => f.state.work_atp_umol_g0.pma1);
        activity = r.pma1_signal;
        label = 'Cytosolic pH ' + s.cytosolic_ph.toFixed(2);
        break;
      case 'replication':
        extent = blend((f) => f.state.replication_fraction);
        quantity = 'DNA copied';
        units = 'genome';
        activity = s.checkpoints.replication_complete ? 0 : 1;
        label = s.checkpoints.replication_complete
          ? 'DNA complete'
          : 'DNA copied ' + (Math.floor(1000 * s.replication_fraction) / 10).toFixed(1) + '%';
        break;
      case 'proteasome':
        extent = blend((f) => f.state.turnover_umol_c_g0);
        quantity = 'Bulk protein turnover';
        units = 'µmol C/g₀';
        label = 'Turnover ' + s.turnover_umol_c_g0.toFixed(2) + ' ' + units;
        break;
      case 'fusion':
        extent = blend((f) => f.state.fused_umol_c_g0);
        quantity = 'Fused cargo';
        units = 'µmol C/g₀';
        label = 'Fused ' + s.fused_umol_c_g0.toFixed(2) + ' ' + units;
        break;
    }
    if (!error && target === undefined) {
      if (caption.textContent !== label) caption.textContent = label;
      const text =
        t.toFixed(1) + ' s · ATP ' + frame.state.atp_umol_per_current_g.toFixed(2) + ' µmol/g';
      if (display.textContent !== text) display.textContent = text;
      display.title = `${quantity} · ${extent.toPrecision(5)} ${units} · one cycle per ${perCycle[chapter]} ${units}`;
      back.forEach((update) => update(timeline!.arm, t));
    }
    const turns = extent / perCycle[chapter];
    return { phase: turns - Math.floor(turns), activity };
  }
  return {
    init,
    pose,
    seek,
    duration,
    handedOff: !!link,
    live: () => !!select.value,
    advance(ms: number, delta: number) {
      if (!select.value) return (ms + delta) % illustrationMs;
      if (target !== undefined || error) return ms;
      return Math.min(ms + delta, available());
    },
    stopped: (ms: number) => error || !!(timeline?.finished && ms >= duration()),
  };
}

import type { SceneCycle } from '../cell-protocol';
import type { Cursor } from '../scene';
import type { Motion } from './anatomy';
import { motherAxes } from './geometry';
import { packetTraffic } from './traffic';

const founderInitialReplication = 0.84;

export type Layer = 'anatomy' | 'glucose' | 'oxygen';
export function chemistry({ frame }: Cursor, layer: Layer) {
  if (layer === 'anatomy') return;
  return frame.state.regulation.fields[layer === 'oxygen' ? 'oxygen_umol_g0' : 'glucose_umol_g0'];
}

// The meshes use a normalized mother. Express both its scale bar and the
// spherical bud in the same length unit, with 1 fL equal to 1 µm³.
function dimensions(volume: number, bud: number) {
  const template = ((4 * Math.PI) / 3) * motherAxes[0] * motherAxes[1] * motherAxes[2];
  const micronsPerUnit = Math.cbrt((volume - bud) / template);
  return {
    micronsPerUnit,
    budRadius: Math.cbrt((3 * bud) / (4 * Math.PI)) / micronsPerUnit / motherAxes[1],
  };
}
export function cellMotion(cursor: Cursor, layer: Layer, highlight: Motion['highlight']): Motion {
  const { frame, blend, reactions } = cursor;
  const s = frame.state;
  // Drive both nuclei from the same fractional pose, including on a seek.
  const replication = blend((f) => f.state.replication_fraction);
  const flux = (id: string) => reactions.find((r) => r.id === id)!.rate;
  const { budRadius, micronsPerUnit } = dimensions(s.volume_fl, s.bud_fl);
  const selected = highlight ? reactions.findIndex((r) => r.id === highlight.reaction.id) : -1;
  const packets = {
    packed: blend((f) => f.packets.packed),
    transit_end: blend((f) => f.packets.transit_end),
    docked_end: blend((f) => f.packets.docked_end),
    fused: blend((f) => f.packets.fused),
  };
  return {
    budRadius,
    interpolatedBudRadius: blend(
      ({ state }) => dimensions(state.volume_fl, state.bud_fl).budRadius,
    ),
    micronsPerUnit,
    separation: Number(frame.separated),
    turnover: selected >= 0 ? blend((f) => f.turnover_umol_g0[selected]!) : undefined,
    nucleus: Math.max(
      0,
      (replication - founderInitialReplication) / (1 - founderInitialReplication),
    ),
    damage: Math.min(1, s.receiver_umol_c_g0.damaged_protein / 40),
    voltage: Math.max(0, -s.chemistry_per_initial_g.membrane_mv / 150),
    uptake: flux('G00'),
    pyruvate: flux('T01'),
    atp: flux('W06'),
    flow: blend((f) => f.state.work_atp_umol_g0.total_d03) / 2.2,
    traffic: packetTraffic(
      packets,
      blend((f) => f.state.recycled_umol_c_g0),
      budRadius,
      frame.separated,
    ),
    highlight,
    biology: {
      occupancy: s.regulation.ribosomes_occupied / 200000,
      translation: blend((f) => f.state.work_atp_umol_g0.translation),
      pump: blend((f) => f.state.work_atp_umol_g0.pma1),
      vacuole: blend((f) => f.state.work_atp_umol_g0.v_atpase),
      glucose: blend((f) => f.state.regulation.glucose_uptake_umol_g0),
      atp: blend((f) => f.state.exchanged_atp_umol_g0),
      pyruvate: blend((f) => f.pyruvate_import_umol_g0),
      oxygen: blend((f) => f.state.regulation.oxygen_reduced_umol_g0),
      respiration: flux('W04'),
      field: chemistry(cursor, layer),
      layer,
    },
  };
}

export function growthAt(cycle: SceneCycle, minute: number) {
  return (
    cycle.growth[Math.floor(minute) - 1] ?? {
      seconds: cycle.birth.seconds,
      carbon_fmol: cycle.birth.body.carbon_fmol,
      bud_carbon_fmol: 0,
      replication_fraction: 0,
      construction_atp_fmol: 0,
    }
  );
}
export function growthMotion(cycle: SceneCycle, minute: number): Motion {
  const s = growthAt(cycle, minute);
  const whole = Math.floor(minute);
  const next = cycle.growth[whole] ?? s;
  const fraction = minute - whole;
  const blend = (a: number, b: number) => a + fraction * (b - a);
  const separated = s.seconds === cycle.division_s;
  // Constant density. The view is normalized to the mother's equatorial radius.
  const flPerFmol = cycle.bud_volume_fl / cycle.growth.at(-1)!.bud_carbon_fmol;
  const size = (p: typeof s) =>
    dimensions(p.carbon_fmol * flPerFmol, p.bud_carbon_fmol * flPerFmol);
  const current = size(s);
  return {
    ...current,
    interpolatedBudRadius: blend(current.budRadius, size(next).budRadius),
    separation: Number(separated),
    nucleus: blend(s.replication_fraction, next.replication_fraction),
    damage: 0,
    voltage: 0,
    uptake: 0,
    pyruvate: 0,
    atp: 0,
    flow: 0,
    projection: true,
    traffic: { cables: [], vesicles: [], patches: [], speed: 0, delivered: 0, connected: false },
  };
}

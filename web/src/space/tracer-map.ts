import type { FieldSnapshot } from './field';

// Sample locations in µm match the inlet and two clusters in field.rs.
// Labels follow the nearest sample in the actual solver geometry.
const targets = {
  inlet: [-2.32, 0, 0.85],
  near: [-1.53, -0.57, 0.86],
  far: [0.58, 0.91, 0.81],
  distal: [2.16, 0, 0],
} as const;
export type Probe = keyof typeof targets;

export function tracerMap(grid: FieldSnapshot) {
  const { positions, sites, inlet } = grid;
  const indices = { inlet: 0, near: 0, far: 0, distal: 0 };
  const members = { inlet: [] as number[], near: [] as number[], far: [] as number[] };
  for (let i = 0; i < sites.length; i++) {
    if (inlet[i]) members.inlet.push(i);
    // The two disjoint clusters lie on opposite sides of x = -0.5 µm.
    if (sites[i]) members[positions[3 * i]! < -0.5 ? 'near' : 'far'].push(i);
  }
  for (const name of Object.keys(targets) as Probe[]) {
    const [x, y, z] = targets[name];
    let closest = Infinity;
    const candidates = name === 'distal' ? sites.keys() : members[name];
    for (const i of candidates) {
      const distance =
        (positions[3 * i]! - x) ** 2 +
        (positions[3 * i + 1]! - y) ** 2 +
        (positions[3 * i + 2]! - z) ** 2;
      if (distance < closest) {
        closest = distance;
        indices[name] = i;
      }
    }
    if (!Number.isFinite(closest)) throw new Error('Missing tracer landmark ' + name);
  }
  const capacity = (name: 'near' | 'far') => members[name].reduce((sum, i) => sum + sites[i]!, 0);
  const total = { near: capacity('near'), far: capacity('far') };
  return {
    indices,
    occupancy(s: FieldSnapshot, name: 'near' | 'far') {
      return members[name].reduce((sum, i) => sum + s.bound[i]!, 0) / total[name];
    },
    // Sign of substrate exchange for the displayed gradient. Net entry in
    // the inspector is cumulative and also includes product leaving the cell.
    exchange(s: FieldSnapshot) {
      if (!s.controls.transport) return 'closed';
      const bath = s.controls.pulse ? s.bath.high : s.bath.low;
      let gradient = 0;
      for (const i of members.inlet) gradient += inlet[i]! * (bath - s.substrate[i]!);
      return gradient > 0 ? 'in' : gradient < 0 ? 'out' : 'balanced';
    },
  };
}

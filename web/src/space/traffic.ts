// M16 — deterministic kinematic projection of an accepted cell state. See docs/traffic.md.
// All coordinates and radii are in µm, all elapsed intervals in simulated seconds.
import { budDirection, budFrame } from './geometry';
export type Point = readonly [x: number, y: number, z: number];
export interface Vesicle {
  readonly id: number;
  readonly cable: number;
  readonly position: Point;
  /** Cable attachment point. Omit the motor marker during cortical tethering. */
  readonly motor: Point;
  readonly radius: number;
  readonly phase: 'moving' | 'docked' | 'stalled' | 'golgi';
}
export interface CorticalPatch {
  readonly id: number;
  readonly position: Point;
  readonly radius: number;
  readonly intensity: number;
}
export interface TrafficSnapshot {
  readonly cables: readonly (readonly Point[])[];
  readonly vesicles: readonly Vesicle[];
  readonly patches: readonly CorticalPatch[];
  readonly delivered: number;
  /** Mean running speed across cable lengths, excluding dwell, in µm/s. */
  readonly speed: number;
  readonly connected: boolean;
}

type Input = 'deltaSeconds' | 'drive' | 'budRadius' | 'separation' | 'effectiveSeconds';
export class TrafficInputError extends RangeError {
  readonly code = 'InvalidTrafficInput';
  readonly field: Input;
  readonly value: number;

  constructor(field: Input, value: number, min: number, max: number) {
    super(`${field} must be finite and within [${min}, ${max}], received ${value}`);
    this.name = 'TrafficInputError';
    this.field = field;
    this.value = value;
  }
}
function checked(field: Input, value: number, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new TrafficInputError(field, value, min, max);
  }
  return value;
}

const TRANSIT = 3;
const CYCLE = TRANSIT + 5;
const CARGO_RADIUS = 0.045;
const MOTOR_OFFSET = 0.065;
const SEGMENTS = 24;
const [X, Y] = budDirection;

function point(x: number, y: number, z: number): Point {
  return Object.freeze([x, y, z] as const);
}
// Right-handed orthonormal basis around the mother-to-bud axis.
function axial(along: number, across: number, z: number): Point {
  return point(along * X - across * Y, along * Y + across * X, z);
}
function cubic(a: Point, b: Point, c: Point, d: Point, t: number): Point {
  const u = 1 - t;
  const evalAt = (i: 0 | 1 | 2) =>
    u ** 3 * a[i] + 3 * u * t * (u * b[i] + t * c[i]) + t ** 3 * d[i];
  return point(evalAt(0), evalAt(1), evalAt(2));
}

interface Cable {
  readonly points: readonly Point[];
  readonly distance: readonly number[];
  readonly length: number;
}
function cable(lane: -1 | 0 | 1, radius: number, center: number): Cable {
  // Two cubic arcs meet in the mother/bud overlap with matching axial tangents.
  // The first bows around the organelles. The second fans out to the bud cortex.
  const start = point(0.65 - 0.1 * lane, 0.92 + 0.15 * lane, lane === 0 ? 0.93 : 0.68);
  const bow = axial(1.46, 0.54 + 0.36 * lane, lane === 0 ? 1.04 : 0.63);
  const neck = (along: number) => axial(along, lane * 0.14, lane === 0 ? 0.09 : 0);
  const join = neck(2.36);
  const approach = neck(2.08);
  const exit = neck(2.64);
  const fan = axial(
    center + 0.19 * radius,
    lane * 0.38 * radius,
    (lane === 0 ? 0.74 : 0.42) * radius,
  );
  const across = 0.53 * lane;
  const depth = lane === 0 ? 0.62 : 0.27;
  const along = Math.sqrt(1 - across ** 2 - depth ** 2);
  const reach = radius - CARGO_RADIUS - 0.01;
  const end = axial(center + reach * along, reach * across, reach * depth - MOTOR_OFFSET);

  const points: Point[] = [];
  const distance: number[] = [];
  let length = 0;
  for (let i = 0; i <= SEGMENTS * 2; i++) {
    const p =
      i <= SEGMENTS
        ? cubic(start, bow, approach, join, i / SEGMENTS)
        : cubic(join, exit, fan, end, (i - SEGMENTS) / SEGMENTS);
    const q = points.at(-1);
    if (q) length += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    points.push(p);
    distance.push(length);
  }
  return { points: Object.freeze(points), distance, length };
}

// Invert cumulative chord length. Moving uniformly in the Bézier parameter would
// create artificial speed changes near the neck and the docking sites.
function alongCable(track: Cable, fraction: number): Point {
  const target = fraction * track.length;
  let hi = 1;
  while (track.distance[hi]! < target) hi++;
  const lo = hi - 1;
  const t = (target - track.distance[lo]!) / (track.distance[hi]! - track.distance[lo]!);
  const a = track.points[lo]!;
  const b = track.points[hi]!;
  return point(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2]));
}

function smooth(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}
function patch(id: number, work: number, radius: number, center: number): CorticalPatch {
  // Bud-local endocytic sites assemble, move inward, then disassemble. They
  // never hitch a ride from the Golgi on the outbound secretory tracks.
  const phase = (work / 16 + id / 12) % 1;
  const intensity = smooth(phase / 0.3) * smooth((1 - phase) / 0.3);
  const depth = radius - 0.09 - 0.18 * smooth((phase - 0.55) / 0.34);
  // Two rings flank the cable fan. Keep the central carrier channel open
  // even at the minimum bud radius and maximum inward displacement.
  const theta = (Math.floor(id / 2) * Math.PI) / 3;
  const pole = id % 2 === 0 ? -0.25 : 0.83;
  const rim = depth * Math.sqrt(1 - pole * pole);
  return Object.freeze({
    id,
    intensity,
    radius: 0.085 * Math.sqrt(intensity),
    position: axial(center + pole * depth, rim * Math.cos(theta), rim * Math.sin(theta)),
  });
}

function routes(radius: number, center: number) {
  return [cable(-1, radius, center), cable(0, radius, center), cable(1, radius, center)];
}

export class Traffic {
  #tracks: Cable[] = [];
  #radius = 0;
  #work = 0;
  #residual = 0;
  #connected = true;
  #frame: TrafficSnapshot;

  constructor(budRadius = 0.31, separation = 0) {
    this.#frame = this.advance(0, 1, budRadius, separation);
  }

  snapshot(): TrafficSnapshot {
    return this.#frame;
  }

  /** Integrate only the interval supplied by the host. Separation acts at its
   * left boundary and permanently retires this mother-to-bud route. */
  advance(
    deltaSeconds: number,
    drive: number,
    budRadius: number,
    separation: number,
  ): TrafficSnapshot {
    checked('deltaSeconds', deltaSeconds, 0, Number.MAX_SAFE_INTEGER);
    checked('drive', drive, 0, 1);
    checked('separation', separation, 0, 1);
    const { radius, center } = budFrame(checked('budRadius', budRadius, 0.3, 0.81), separation);
    const connected = this.#connected && separation === 0;
    const increment = connected ? deltaSeconds * drive : 0;
    if (increment > 0) {
      // Compensate fractional-step accumulation near delivery boundaries.
      const add = increment - this.#residual;
      const work = checked('effectiveSeconds', this.#work + add, 0, Number.MAX_SAFE_INTEGER / 8);
      this.#residual = work - this.#work - add;
      this.#work = work;
    }
    if (!connected) this.#tracks = [];
    else if (radius !== this.#radius) {
      this.#tracks = routes(radius, center);
    }
    this.#connected = connected;
    this.#radius = radius;

    this.#frame = this.#project(this.#tracks, this.#work, drive, radius, center, connected);
    return this.#frame;
  }

  /** Slow representative markers for the minute-scale view. The delivery
   * counter and the route history belong to the accepted clock. */
  illustrate(work: number, drive: number, budRadius: number, separation: number): TrafficSnapshot {
    checked('effectiveSeconds', work, 0, Number.MAX_SAFE_INTEGER / 8);
    checked('drive', drive, 0, 1);
    checked('separation', separation, 0, 1);
    const { radius, center } = budFrame(checked('budRadius', budRadius, 0.3, 0.81), separation);
    const connected = this.#connected && separation === 0;
    const tracks = connected ? routes(radius, center) : [];
    const display = this.#project(tracks, work, drive, radius, center, connected);
    return { ...display, delivered: this.#frame.delivered };
  }

  #project(
    tracks: Cable[],
    work: number,
    drive: number,
    radius: number,
    center: number,
    connected: boolean,
  ): TrafficSnapshot {
    // Count completed tethers, even when a large host interval skips cycles.
    // Replacements have fresh IDs. Removing the route never counts as delivery.
    let delivered = 0;
    let speed = 0;
    const vesicles: Vesicle[] = [];
    for (let index = 0; index < 3; index++) {
      const active = work + (index * CYCLE) / 3;
      const completed = Math.floor(active / CYCLE);
      delivered += completed;
      const track = tracks[index];
      if (!track) continue;
      const age = active - completed * CYCLE;
      const docked = age >= TRANSIT;
      const motor = alongCable(track, docked ? 1 : age / TRANSIT);
      speed += (track.length * drive) / (3 * TRANSIT);
      vesicles.push(
        Object.freeze({
          id: completed * 3 + index,
          cable: index,
          position: point(motor[0], motor[1], motor[2] + MOTOR_OFFSET),
          motor,
          radius: CARGO_RADIUS,
          phase: docked ? 'docked' : drive > 0 ? 'moving' : 'stalled',
        }),
      );
    }
    return Object.freeze({
      connected,
      delivered,
      speed,
      cables: Object.freeze(tracks.map((track) => track.points)),
      vesicles: Object.freeze(vesicles),
      patches: Object.freeze(Array.from({ length: 12 }, (_, i) => patch(i, work, radius, center))),
    });
  }
}

// Every twelfth packet midpoint is a glyph. Its stable FIFO ID places it
// between two cumulative boundaries regardless of seek or playback speed.
export const cargoCapacity = 48;
export function packetTraffic(
  bounds: import('../cell-protocol').SceneFrame['packets'],
  recycled: number,
  budRadius: number,
  separated: boolean,
): TrafficSnapshot {
  const { fused, docked_end: docked, transit_end: transit, packed } = bounds;
  const { radius, center } = budFrame(budRadius, 0);
  const tracks = separated ? [] : routes(radius, center);
  const vesicles: Vesicle[] = [];
  const step = 12;
  for (
    let id = Math.ceil((fused - 0.5) / step) * step;
    !separated && id + 0.5 < packed && vesicles.length < cargoCapacity;
    id += step
  ) {
    const key = id / step;
    const lane = key % 3;
    const phase = id + 0.5 >= transit ? 'golgi' : id + 0.5 >= docked ? 'moving' : 'docked';
    const angle = key * 2.4;
    let motor: Point;
    if (phase === 'golgi') {
      motor = point(
        0.68 + 0.27 * Math.cos(angle),
        0.86 + 0.24 * Math.sin(angle),
        0.78 + 0.16 * Math.sin(key * 0.81),
      );
    } else if (phase === 'docked') {
      const edge = radius - 0.085;
      motor = axial(
        center + edge * 0.8,
        edge * 0.6 * Math.sin(angle),
        edge * 0.6 * Math.cos(angle) - MOTOR_OFFSET,
      );
    } else {
      motor = alongCable(tracks[lane]!, (transit - id - 0.5) / (transit - docked));
    }
    vesicles.push({
      id,
      phase,
      motor,
      cable: lane,
      radius: CARGO_RADIUS,
      position: point(motor[0], motor[1], motor[2] + MOTOR_OFFSET),
    });
  }
  return {
    cables: tracks.map((t) => t.points),
    vesicles,
    connected: !separated,
    delivered: Math.floor(fused),
    speed: 0,
    patches:
      separated || !recycled
        ? []
        : Array.from({ length: 12 }, (_, i) => patch(i, recycled * 32, radius, center)),
  };
}

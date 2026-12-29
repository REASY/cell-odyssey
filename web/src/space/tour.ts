import type { Part } from './catalog';

// The camera runs in display seconds independently of the experiment clock.
// Ranges are eye-to-target distances in µm at landscape aspect ratio. Each
// dwell is a small orbit, with log-distance dollies between structures.
type Shot = {
  part?: Part;
  range: number;
  seconds: number;
  yaw: number;
  pitch: number;
  sweep: number;
};
const shots: readonly Shot[] = [
  { range: 9.9, seconds: 2.6, yaw: -0.13, pitch: -0.14, sweep: 0.32 },
  { part: 'mitochondria', range: 1.86, seconds: 3.8, yaw: -0.12, pitch: -0.06, sweep: -0.32 },
  { part: 'nucleus', range: 3.46, seconds: 3.5, yaw: -0.09, pitch: -0.07, sweep: 0.48 },
  { part: 'lipids', range: 2.07, seconds: 2.4, yaw: -0.12, pitch: -0.16, sweep: -0.27 },
  { part: 'vacuole', range: 3.58, seconds: 2.7, yaw: 0.06, pitch: -0.07, sweep: 0.34 },
  { part: 'golgi', range: 2.46, seconds: 2.7, yaw: -0.035, pitch: -0.135, sweep: 0.26 },
  { part: 'bud', range: 3.84, seconds: 2.7, yaw: -0.14, pitch: 0.01, sweep: -0.41 },
  { range: 9.9, seconds: 2.3, yaw: -0.23, pitch: -0.15, sweep: 0.25 },
];
const travel = 1.72;
function pose(shot: Shot, phase: number, aspect: number) {
  const arc = (phase - 0.5) * shot.sweep;
  return {
    part: shot.part,
    yaw: shot.yaw + arc,
    pitch: shot.pitch + arc * 0.31,
    range: shot.range * Math.max(1, (shot.part ? 1.03 : 1.32) / aspect),
  };
}
export type TourFrame = {
  from: ReturnType<typeof pose>;
  to: ReturnType<typeof pose>;
  blend: number;
  resting: boolean;
};

export class CellTour {
  private readonly route: readonly Shot[];
  private time = 0;

  constructor(hidden: ReadonlySet<Part>) {
    this.route = shots.filter(({ part }) => !part || !hidden.has(part));
  }

  advance(dt: number, aspect: number): TourFrame | undefined {
    this.time += dt;
    let t = this.time;
    for (const [index, shot] of this.route.entries()) {
      const next = this.route[index + 1];
      if (t < shot.seconds) {
        const phase = 0.5 - Math.cos((Math.PI * t) / shot.seconds) / 2;
        const frame = pose(shot, phase, aspect);
        return { from: frame, to: frame, blend: 0, resting: true };
      }
      t -= shot.seconds;
      if (!next) break;
      if (t < travel) {
        const f = t / travel;
        return {
          resting: false,
          from: pose(shot, 1, aspect),
          to: pose(next, 0, aspect),
          blend: f * f * f * (10 + f * (6 * f - 15)),
        };
      }
      t -= travel;
    }
    return undefined;
  }
}

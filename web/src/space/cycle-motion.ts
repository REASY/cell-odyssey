import type { Motion } from './anatomy';
import type { Environment, Growth, LifeState } from './sources';
import { Traffic } from './traffic';

function pose(state: LifeState, flow: number, markerTime = flow) {
  return {
    progress: state.progress,
    budRadius: state.bud_radius,
    nucleus: state.nucleus,
    separation: state.separation,
    damage: state.damage,
    voltage: state.energy,
    flow,
    markerTime,
  };
}
type Pose = ReturnType<typeof pose>;
type Segment = { start: number; from: Pose; to: Pose; environment: Environment };

function interpolate({ start, from, to }: Segment, fraction: number): Pose {
  // Keep moving through minute boundaries. Easing each segment to rest
  // would add a visible pulse even during steady growth.
  const t = (fraction - start) / (1 - start);
  const blend = (key: keyof Pose) => from[key] + (to[key] - from[key]) * t;
  return {
    progress: blend('progress'),
    budRadius: blend('budRadius'),
    nucleus: blend('nucleus'),
    separation: blend('separation'),
    damage: blend('damage'),
    voltage: blend('voltage'),
    flow: blend('flow'),
    markerTime: blend('markerTime'),
  };
}

/** M17 commits whole minutes. Only the view sees the interval between them. */
export class CyclePlayback {
  #traffic = new Traffic();
  #fraction = 0;
  #pose: Pose;
  #segment?: Segment;

  constructor(private readonly growth: Growth) {
    this.#pose = pose(growth.sample(), 0);
  }

  get state() {
    return this.growth.sample();
  }

  get finished() {
    const { phase } = this.state;
    return phase === 'dead' || phase === 'divided';
  }

  reset(): LifeState {
    this.growth.reset();
    this.#traffic = new Traffic();
    this.#fraction = 0;
    this.#segment = undefined;
    const state = this.growth.sample();
    this.#pose = pose(state, 0);
    return state;
  }

  #endpoint(state: LifeState): Pose {
    // One energy-weighted second of motion per minute. After a medium
    // change, only the remaining fraction runs at the new speed.
    const flow =
      this.#segment?.environment === state.environment
        ? this.#segment.to.flow
        : this.#pose.flow + (1 - this.#fraction) * state.energy;
    return pose(state, flow, state.separation > 0 ? this.#pose.markerTime : flow);
  }

  advance(minutes: number, environment: Environment, single = false): LifeState {
    let remaining = single ? 1 : this.#fraction + minutes;
    while (remaining >= 1 && !this.finished) {
      const state = this.growth.advance(environment);
      this.#traffic.advance(60, state.energy, state.bud_radius, state.separation);
      this.#pose = this.#endpoint(state);
      this.#segment = undefined;
      this.#fraction = 0;
      remaining -= 1;
    }
    if (this.finished || remaining === this.#fraction) return this.state;

    // A medium change replaces the target, starting from the visible
    // pose. Pausing or changing speed never invalidates the preview.
    if (this.#segment?.environment !== environment) {
      this.#segment = {
        environment,
        start: this.#fraction,
        from: this.#pose,
        to: this.#endpoint(this.growth.preview(environment)),
      };
    }
    this.#fraction = remaining;
    this.#pose = interpolate(this.#segment, remaining);
    return this.state;
  }

  get progress() {
    return this.#pose.progress;
  }

  motion(): Motion {
    const { markerTime, progress: _, ...p } = this.#pose;
    return {
      ...p,
      traffic: this.#traffic.illustrate(markerTime, p.voltage, p.budRadius, p.separation),
      uptake: 0,
      pyruvate: 0,
      atp: 0,
    };
  }
}

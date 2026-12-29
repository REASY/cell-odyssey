import { z } from 'zod';
import {
  cellRequest,
  experiment,
  sceneResponse,
  type SceneFrame,
  type Condition,
} from './cell-protocol';
import { END, REVISION } from './protocol';
import { simulationWorker } from './runtime';
import type { Reaction } from './space/sources';
import type { DisplayManifest } from './space/projection';

const locationSchema = z.object({ arm: experiment, t: z.coerce.number().int().min(0).max(END) });
export function readLink() {
  const link = locationSchema.safeParse(
    Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] ?? '')),
  );
  return link.success ? link.data : undefined;
}
export function sceneLink(anchor: HTMLAnchorElement, page: 'explorer' | 'cinema') {
  const original = anchor.getAttribute('href')!;
  const base = original.split('#')[0];
  return (arm?: Condition, t = 0) => {
    const href = arm ? base + '#' + page + '?arm=' + arm + '&t=' + Math.floor(t) : original;
    if (anchor.getAttribute('href') !== href) anchor.setAttribute('href', href);
  };
}
let sequence = 0;
// A cursor never extrapolates. Readouts and discrete events use the last
// whole second. Only positions and visual phases blend across accepted steps.
function cursor(
  frame: SceneFrame,
  next: SceneFrame,
  fraction: number,
  reactions: readonly Reaction[],
) {
  return {
    frame,
    blend(read: (s: SceneFrame) => number) {
      const start = read(frame);
      return start + fraction * (read(next) - start);
    },
    reactions,
  };
}
export type Cursor = ReturnType<typeof cursor>;

class SceneStreamError extends Error {
  constructor(arm: Condition, sequence: number, last: number, detail: string, cause?: unknown) {
    super(
      'Scene request ' +
        sequence +
        ' · ' +
        arm +
        ' · last accepted ' +
        (last < 0 ? 'none' : last + ' s') +
        ' · ' +
        detail,
      { cause },
    );
    this.name = 'SceneStreamError';
  }
}

export class Timeline {
  private readonly frames: SceneFrame[] = [];
  private readonly worker = simulationWorker('cell.worker.js');
  private closed = false;
  private manifest: DisplayManifest = [];
  private current: { second: number; reactions: readonly Reaction[] } | undefined;
  constructor(
    readonly arm: Condition,
    update: () => void,
    failure: (error: Error) => void,
  ) {
    const request = cellRequest.parse({
      v: 1,
      revision: REVISION,
      sequence: ++sequence,
      model: 'scene',
      experiment: arm,
    });
    const fail = (detail: string, cause?: unknown) => {
      if (this.closed) return;
      this.dispose();
      failure(new SceneStreamError(arm, request.sequence, this.last, detail, cause));
    };
    this.worker.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (this.closed) return;
      const parsed = sceneResponse.safeParse(data);
      if (!parsed.success)
        return fail('Invalid scene response · ' + parsed.error.message, parsed.error);
      const batch = parsed.data;
      if (batch.sequence !== request.sequence || batch.experiment !== arm)
        return fail('Wrong scene identity');
      if (batch.kind === 'failure') return fail(batch.code + ' · ' + batch.detail, batch);
      if (batch.offset !== this.frames.length || Boolean(batch.manifest) !== (batch.offset === 0))
        return fail('Discontinuous scene stream');
      const manifest = batch.manifest ?? this.manifest;
      if (
        batch.manifest &&
        (manifest.length !== 61 ||
          !['G00', 'T01', 'W04', 'W05', 'W06'].every((id) => manifest.some((r) => r.id === id)))
      )
        return fail('Missing scene reaction');
      let previous = this.frames.at(-1);
      for (const [i, f] of batch.frames.entries()) {
        const t = batch.offset + i;
        if (
          previous?.finished ||
          t !== f.state.chemistry_per_initial_g.seconds ||
          f.rates_umol_g0_s.length !== manifest.length ||
          f.turnover_umol_g0.length !== manifest.length ||
          Boolean(f.lineage) !== (arm === 'control' && f.separated) ||
          (f.lineage && f.lineage.founder_separation_s !== t) ||
          (previous &&
            (['packed', 'transit_end', 'docked_end', 'fused'] as const).some(
              (key) => f.packets[key] + 1e-7 < previous!.packets[key],
            ))
        )
          return fail('Inconsistent scene frame at ' + t + ' s');
        previous = f;
      }
      this.manifest = manifest;
      this.frames.push(...batch.frames);
      if (this.finished) this.dispose();
      update();
    };
    this.worker.onerror = (e) => fail(e.message || 'Scene worker failed', e.error);
    this.worker.onmessageerror = () => fail('Unreadable scene message');
    this.worker.postMessage(request);
  }
  get last() {
    return this.frames.length - 1;
  }
  get finished() {
    return this.frames.at(-1)?.finished === true;
  }
  get end() {
    return this.finished ? this.last : END;
  }
  get cycles() {
    return this.frames.at(-1)?.lineage?.cycles;
  }
  at(time: number) {
    const i = Math.floor(time);
    const f = this.frames[i];
    if (!f || time > this.last) throw new RangeError('Scene time unavailable · ' + time + ' s');
    if (this.current?.second !== i) {
      this.current = {
        second: i,
        reactions: this.manifest.map((row, j) => ({ ...row, rate: f.rates_umol_g0_s[j]! })),
      };
    }
    return cursor(f, this.frames[i + 1] ?? f, time - i, this.current.reactions);
  }
  dispose() {
    this.closed = true;
    this.worker.terminate();
  }
}

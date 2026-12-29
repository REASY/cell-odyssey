import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { CyclePlayback } from '../src/space/cycle-motion.ts';
import { Growth } from '../src/space/sources.ts';
import { Traffic } from '../src/space/traffic.ts';

let growth;
test.beforeEach(async () => {
  // Exercise the same Wasm boundary as the standalone HTML.
  globalThis.VITA_WASM = readFileSync(
    new URL('../public/pkg/vita_wasm_bg.wasm', import.meta.url),
    'base64',
  );
  try {
    growth = await Growth.create();
  } finally {
    delete globalThis.VITA_WASM;
  }
});
test.afterEach(() => growth?.dispose());

test('M17 interpolates every frame while only whole minutes change the ledger', () => {
  const view = new CyclePlayback(growth);
  for (const [minute, key] of [
    [0, 'budRadius'],
    [51, 'nucleus'],
    [67, 'separation'],
  ]) {
    view.reset();
    const before = view.advance(minute, 'rich');
    const first = view.motion();
    const next = growth.preview('rich');
    const end = key === 'budRadius' ? next.bud_radius : next[key];
    expect(end).toBeGreaterThan(first[key]);
    for (let k = 1; k < 128; k++) {
      expect(view.advance(1 / 128, 'rich')).toBe(before);
      const shown = view.motion();
      expect(shown[key]).toBeCloseTo(first[key] + (k * (end - first[key])) / 128, 12);
      expect(shown.traffic.delivered).toBe(first.traffic.delivered);
    }
    expect(view.advance(1 / 128, 'rich')).toEqual(next);
    expect(view.motion()[key]).toBe(end);
  }
});

test('M17 changing medium retargets from the paused pose and Step lands on the new sample', () => {
  const view = new CyclePlayback(growth);
  const initial = growth.sample();
  const start = view.motion();
  view.advance(0.5, 'rich');
  const held = view.motion();
  expect(view.advance(0, 'starved')).toBe(initial);
  expect(view.motion()).toEqual(held);
  const next = growth.preview('starved');
  expect(view.advance(0.25, 'starved')).toBe(initial);
  expect(view.motion().budRadius).toBeCloseTo((held.budRadius + next.bud_radius) / 2, 12);
  expect(view.motion().flow).toBeGreaterThanOrEqual(held.flow);
  expect(view.advance(0, 'starved', true)).toEqual(next);
  expect(view.motion().budRadius).toBe(next.bud_radius);
  expect(view.reset()).toEqual(initial);
  expect(view.motion()).toEqual(start);
});

test('M17 long frames account for every minute and clamp the final pose at division or death', () => {
  const view = new CyclePlayback(growth);
  for (const [medium, count, phase] of [
    ['rich', 74, 'divided'],
    ['starved', 35, 'dead'],
  ]) {
    view.reset();
    const traffic = new Traffic();
    for (let i = 1; i <= count; i++) {
      const state = view.advance(1, medium);
      traffic.advance(60, state.energy, state.bud_radius, state.separation);
    }
    const last = view.motion();
    expect(last.traffic.delivered).toBe(traffic.snapshot().delivered);
    view.reset();
    view.advance(count - 0.25, medium);
    expect(growth.sample().minutes).toBe(count - 1);
    const end = view.advance(30, medium);
    expect(end).toMatchObject({ minutes: count, phase, mass_error: 0 });
    expect(view.advance(5, 'limited')).toBe(end);
    expect(view.motion()).toEqual(last);
  }
});

test('M17 markers follow the moving cortex and keep their phase after separation', () => {
  const view = new CyclePlayback(growth);
  view.advance(65, 'rich');
  const initial = view.motion().traffic;
  expect(initial.connected).toBe(true);
  view.advance(0.5, 'rich');
  const moving = view.motion().traffic;
  expect(moving.connected).toBe(false);
  expect(moving.cables).toHaveLength(0);
  expect(moving.vesicles).toHaveLength(0);
  view.advance(9, 'rich');
  const end = view.motion().traffic;
  for (const frame of [moving, end]) {
    expect(frame.delivered).toBe(initial.delivered);
    expect(frame.patches.map((p) => p.intensity)).toEqual(initial.patches.map((p) => p.intensity));
    expect(frame.patches[0].position).not.toEqual(initial.patches[0].position);
  }
});

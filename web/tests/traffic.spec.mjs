import assert from 'node:assert/strict';
import { test } from '@playwright/test';
import { Traffic, TrafficInputError, packetTraffic } from '../src/space/traffic.ts';

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function bud(factor, separation = 0) {
  const radius = factor * 2.28;
  const scale =
    (2.42 + 0.75 * radius + separation * (0.25 * radius + 0.35)) / Math.hypot(0.86, 0.51);
  return { center: [0.86 * scale, 0.51 * scale, 0], radius };
}
function inside([x, y, z], size, { center, radius }) {
  // A ball with this much radial slack also fits on the shortest semiaxis.
  const slack = (1 - Math.hypot(x / 2.55, y / 2.28, z / 2.22)) * 2.22;
  assert.ok(slack >= size || distance([x, y, z], center) <= radius - size);
  assert.ok(distance([x, y, z], [-0.73, 0.42, 0.18]) > 0.79 + size);
  assert.ok(distance([x, y, z], [0.87, -0.56, 0.04]) > 0.78 + size);
}

test('M16 routes cross the neck inside the cell, clear organelles and end at the bud cortex', () => {
  for (const factor of [0.3, 0.31, 0.4, 0.52, 0.7, 0.8, 0.81]) {
    const geometry = bud(factor);
    const traffic = new Traffic(factor);
    const { cables } = traffic.snapshot();
    assert.equal(cables.length, 3);
    for (const path of cables) {
      assert.equal(path.length, 49);
      assert.ok(distance(path[0], [0.65, 0.92, 0.77]) < 0.22);
      for (let i = 1; i < path.length; i++) {
        for (let k = 0; k <= 8; k++) {
          const p = path[i - 1].map((v, j) => v + ((path[i][j] - v) * k) / 8);
          inside(p, 0.01, geometry);
          inside([p[0], p[1], p[2] + 0.065], 0.045, geometry);
        }
      }
    }
    // An entire patch period covers two deliveries on each route.
    for (let step = 0; step < 128; step++) {
      const frame = traffic.advance(0.125, 1, factor, 0);
      assert.equal(frame.vesicles.length, 3);
      assert.equal(frame.patches.length, 12);
      for (const vesicle of frame.vesicles) {
        const { position, motor, radius, cable, phase } = vesicle;
        inside(position, radius, geometry);
        assert.ok(Math.abs(distance(position, motor) - 0.065) < 1e-12);
        const path = cables[cable];
        assert.ok(
          path
            .slice(1)
            .some(
              (p, i) =>
                distance(path[i], motor) + distance(motor, p) - distance(path[i], p) < 1e-10,
            ),
        );
        if (phase === 'docked') {
          assert.ok(
            Math.abs(distance(position, geometry.center) + radius + 0.01 - geometry.radius) < 1e-12,
          );
        }
      }
      for (const patch of frame.patches) {
        assert.ok(patch.intensity >= 0 && patch.intensity <= 1);
        inside(patch.position, patch.radius, geometry);
        for (const vesicle of frame.vesicles) {
          assert.ok(distance(patch.position, vesicle.position) > patch.radius + vesicle.radius);
        }
      }
    }
  }
});

test('M16 motor walks by arc length, tethers before delivery and recycles only the site', () => {
  const traffic = new Traffic();
  const initial = traffic.snapshot();
  const path = initial.cables[0];
  const length = path.slice(1).reduce((sum, p, i) => sum + distance(path[i], p), 0);
  let moving = initial.vesicles[0];
  assert.equal(moving.phase, 'moving');
  for (let i = 1; i <= 24; i++) {
    const next = traffic.advance(0.125, 1, 0.31, 0).vesicles[0];
    const step = distance(moving.position, next.position);
    assert.ok(step <= length / 24 + 1e-12 && step >= (0.97 * length) / 24);
    assert.equal(next.id, moving.id);
    moving = next;
  }
  assert.equal(moving.phase, 'docked');
  const tethered = traffic.advance(4.875, 1, 0.31, 0);
  assert.deepEqual(tethered.vesicles[0], moving);
  assert.equal(tethered.delivered, 2);
  const next = traffic.advance(0.125, 1, 0.31, 0);
  assert.equal(next.delivered, 3);
  assert.notEqual(next.vesicles[0].id, moving.id);
  assert.deepEqual(next.vesicles[0].position, initial.vesicles[0].position);
  assert.deepEqual(initial.vesicles[0].motor, path[0]);
  assert.throws(() => {
    path[0][0] = 999;
  }, TypeError);
});

test('M16 depends on accepted time and drive, including large steps and exact pause', () => {
  const traffic = new Traffic(0.6);
  const fast = traffic.advance(1.5, 1, 0.6, 0);
  assert.deepEqual(traffic.advance(0, 1, 0.6, 0), fast);
  const slow = new Traffic(0.6).advance(6, 0.25, 0.6, 0);
  assert.deepEqual(slow.vesicles, fast.vesicles);
  assert.deepEqual(slow.patches, fast.patches);
  assert.equal(slow.speed, fast.speed / 4);
  const stalled = traffic.advance(100, 0, 0.6, 0);
  assert.equal(stalled.speed, 0);
  assert.equal(stalled.vesicles[0].phase, 'stalled');
  assert.deepEqual(stalled.vesicles[0].position, fast.vesicles[0].position);
  assert.deepEqual(stalled.patches, fast.patches);
  assert.deepEqual(traffic.advance(100, 0, 0.6, 0), stalled);
  const resumed = traffic.advance(6.5, 1, 0.6, 0);
  assert.deepEqual(resumed, new Traffic(0.6).advance(8, 1, 0.6, 0));
  const many = new Traffic(0.6);
  for (let i = 0; i < 80; i++) many.advance(0.1, 1, 0.6, 0);
  assert.deepEqual(many.snapshot(), resumed);
  assert.equal(traffic.advance(8000, 1, 0.6, 0).delivered, 3003);
});

test('M16 growth reprojects tethered cargo and division cuts tracks without false deliveries', () => {
  const traffic = new Traffic();
  const small = traffic.advance(3, 1, 0.31, 0);
  const grown = traffic.advance(0, 1, 0.8, 0);
  assert.equal(grown.vesicles[0].id, small.vesicles[0].id);
  assert.equal(grown.vesicles[0].phase, 'docked');
  assert.notDeepEqual(grown.vesicles[0].position, small.vesicles[0].position);
  const split = traffic.advance(200, 1, 0.8, 0.01);
  assert.equal(split.delivered, grown.delivered);
  assert.equal(split.connected, false);
  assert.equal(split.speed, 0);
  assert.deepEqual(split.cables, []);
  assert.deepEqual(split.vesicles, []);
  const moved = traffic.advance(100, 1, 0.8, 1);
  for (const patch of moved.patches) {
    inside(patch.position, patch.radius, bud(0.8, 1));
    assert.equal(patch.intensity, split.patches[patch.id].intensity);
  }
  assert.equal(traffic.advance(1, 1, 0.8, 0).connected, false);
});

test('M16 cortical patches assemble, move into the bud and disappear independently of cargo', () => {
  const factor = 0.5;
  const traffic = new Traffic(factor);
  const { center } = bud(factor);
  const initial = traffic.snapshot().patches[0];
  const assembled = traffic.advance(8, 1, factor, 0).patches[0];
  const inward = traffic.advance(6.5, 1, factor, 0).patches[0];
  const reset = traffic.advance(1.5, 1, factor, 0).patches[0];
  assert.equal(initial.intensity, 0);
  assert.equal(assembled.intensity, 1);
  assert.ok(inward.intensity < assembled.intensity && inward.intensity > 0);
  const shift = distance(assembled.position, center) - distance(inward.position, center);
  assert.ok(Math.abs(shift - 0.18) < 1e-12);
  assert.deepEqual(reset, initial);
  assert.equal(traffic.snapshot().delivered, 6);
});

test('M16 reports invalid inputs before modifying geometry, resource progress or counters', () => {
  const traffic = new Traffic();
  const initial = traffic.snapshot();
  for (const [field, args] of [
    ['drive', [1, NaN, 0.4, 1]],
    ['drive', [1, 1.001, 0.4, 1]],
    ['deltaSeconds', [-1, 1, 0.4, 1]],
    ['deltaSeconds', [Infinity, 1, 0.4, 1]],
    ['separation', [1, 1, 0.4, -1]],
    ['budRadius', [1, 1, 0.1, 1]],
    ['effectiveSeconds', [Number.MAX_SAFE_INTEGER, 1, 0.4, 0]],
  ]) {
    assert.throws(
      () => traffic.advance(...args),
      (e) =>
        e instanceof TrafficInputError && e.code === 'InvalidTrafficInput' && e.field === field,
    );
    assert.equal(traffic.snapshot(), initial);
  }
  assert.deepEqual(traffic.advance(1, 1, 0.31, 0), new Traffic().advance(1, 1, 0.31, 0));
});

test('live cargo uses persistent packet IDs, fractional boundaries and stops at separation', () => {
  const inventory = { fused: 0.6, docked_end: 13, transit_end: 37, packed: 62 };
  const at = (p) => packetTraffic(p, 1.5, 0.76, false);
  const snapshot = at(inventory);
  assert.deepEqual(
    snapshot.vesicles.map((v) => [v.id, v.phase]),
    [
      [12, 'docked'],
      [24, 'moving'],
      [36, 'moving'],
      [48, 'golgi'],
      [60, 'golgi'],
    ],
  );
  for (const v of snapshot.vesicles) inside(v.position, v.radius, bud(0.76));
  const advanced = at({ ...inventory, fused: 12.6, docked_end: 25, transit_end: 49 });
  assert.equal(advanced.delivered, 12);
  assert.equal(advanced.vesicles[0].id, 24);
  assert.equal(advanced.vesicles[0].phase, 'docked');
  assert.ok(distance(advanced.vesicles[1].position, snapshot.vesicles[2].position) > 0.2);
  assert.deepEqual(at(inventory), snapshot);
  const separated = packetTraffic(inventory, 1.5, 0.76, true);
  assert.equal(separated.connected, false);
  assert.equal(separated.cables.length + separated.vesicles.length + separated.patches.length, 0);
  assert.equal(separated.delivered, 0);
});

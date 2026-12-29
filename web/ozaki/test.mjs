import assert from 'node:assert/strict';
import test from 'node:test';
import { layout } from './device.mjs';
import { maxK, primes } from './kernels.mjs';
import { exact, fixtures } from './oracle.mjs';

test('four-lane layout pads all three edges, bounds the inner dimension and computes buffer sizes', () => {
  const { dims, groups, sizes } = layout(33, 35, 37);
  assert.deepEqual([...dims], [33, 35, 37, 64, 64, 16, 128, 2048]);
  assert.deepEqual(groups[2], [2, 2, 16]);
  assert.equal(sizes.out, 33 * 37 * 8);
  assert.equal(sizes.dots, 64 * 64 * 4 * 16);
  for (const shape of [
    [0, 1, 1],
    [1, 1.5, 1],
    [1, 1, 2049],
    [1, 16385, 1],
    [1, NaN, 1],
  ])
    assert.throws(() => layout(...shape), /InvalidShape/);
  assert.equal(layout(1024, 1024, 1024).sizes.packed, 32 * 1024 * 1024);
});

test('largest dot and reconstruction intermediates fit their declared integer ranges', () => {
  const P = primes.reduce((a, p) => a * BigInt(p), 1n);
  const maxDot = BigInt(maxK) * ((1n << 53n) - 1n) ** 2n;
  assert.ok(maxDot * 8n < P);
  assert.ok(primes.length / 65536 + 0.125 < 0.5);
  for (const p of primes) {
    assert.ok(p <= 255);
    for (const q of primes) if (q !== p) assert.notEqual(p % q, 0);
    const m = BigInt(p);
    assert.ok(Array.from({ length: p }, (_, i) => BigInt(i)).some((i) => (i * (P / m)) % m === 1n));
    assert.ok(maxK * (p >> 1) ** 2 < 2 ** 31);
    assert.ok(65535 + (65535 + 2 ** 21 - 1) * (p - 1) < 2 ** 32);
  }
  assert.ok((primes.length * 250 + primes.length) * 65535 + 65535 < 2 ** 31);
});

test('independent exact arithmetic separates ties, cancellation and input quantization', () => {
  const table = new Map(
    fixtures().map(({ id, shape, ab }) => [id, (truncate) => exact(...ab, shape, 0, truncate)]),
  );
  assert.equal(table.get('cancellation')(false), 2 ** -60);
  assert.equal(table.get('cancellation')(true), 0);
  assert.equal(table.get('halfway even')(false), 2);
  assert.equal(table.get('halfway odd')(false), 2 + 2 ** -50);
  assert.equal(table.get('round into exponent')(false), 2);
  assert.equal(table.get('tiny negative residual')(false), -(2 ** -104));
  assert.equal(table.get('smallest residual')(false), 2 ** -1004);
  assert.equal(table.get('largest exponent')(false), 2 ** 901);
  const x = Float64Array.of(2 ** 450, 2 ** -450);
  assert.equal(exact(x, x, [1, 2, 1], 0, false), 2 ** 900);
});

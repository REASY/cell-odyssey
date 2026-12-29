// Independent dyadic oracle. Round in BigInt before rescaling, so even a
// product spanning hundreds of exponents cannot overflow the conversion.
const scratch = new Float64Array(1);
const word = new BigUint64Array(scratch.buffer);
function decompose(x) {
  if (x === 0) return [0n, 0];
  scratch[0] = Math.abs(x);
  const e = Number(word[0] >> 52n) - 1075;
  const significand = (1n << 52n) | (word[0] & ((1n << 52n) - 1n));
  return [x < 0 ? -significand : significand, e];
}
function integers(values, truncate) {
  const terms = Array.from(values, decompose);
  let scale = truncate ? -Infinity : Infinity;
  for (const [s, e] of terms) if (s) scale = truncate ? Math.max(e, scale) : Math.min(e, scale);
  if (!Number.isFinite(scale)) scale = 0;
  return [
    terms.map(([s, e]) => (s < 0n ? -1n : 1n) * ((s < 0n ? -s : s) << BigInt(e - scale))),
    scale,
  ];
}
export function exact(a, b, [, k, n], index, truncate) {
  const row = Math.floor(index / n) * k;
  const [l, ea] = integers(a.subarray(row, row + k), truncate);
  const [r, eb] = integers(
    Array.from({ length: k }, (_, p) => b[p * n + (index % n)]),
    truncate,
  );
  let total = 0n;
  for (let i = 0; i < k; i++) total += l[i] * r[i];
  if (total === 0n) return 0;
  const sign = total < 0n ? -1 : 1;
  const magnitude = total < 0n ? -total : total;
  const shift = BigInt(Math.max(magnitude.toString(2).length - 53, 0));
  let top = magnitude >> shift;
  const twiceRemainder = (magnitude - (top << shift)) * 2n;
  const unit = 1n << shift;
  if (twiceRemainder > unit || (twiceRemainder === unit && top % 2n === 1n)) top++;
  return sign * Number(top) * 2 ** (ea + eb + Number(shift));
}

export function inputs([m, k, n], kind, seed = 0x2312abcd) {
  function next() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed >>> 0;
  }
  function value() {
    // All 52 fraction bits populated. The same-binade case is lossless.
    const sign = next() & 1 ? 1 : -1;
    const fraction = (next() * 2 ** 20 + (next() >>> 12)) * 2 ** -52;
    const exponent = kind === 'spread' ? (next() % 81) - 40 : 0;
    return sign * (1 + fraction) * 2 ** exponent;
  }
  return [Float64Array.from({ length: m * k }, value), Float64Array.from({ length: k * n }, value)];
}

export function fixtures() {
  const one = (id, left, right = left.map(() => 1)) => ({
    id,
    shape: [1, left.length, 1],
    ab: [Float64Array.from(left), Float64Array.from(right)],
  });
  const wide = [7, 65, 11],
    tail = [33, 35, 37],
    longer = [4, 1025, 5];
  return [
    one('signed zero', [0, -0]),
    one('negative', [-1, -1]),
    one('exact zero', [1, -1]),
    one('halfway even', [1, 1 + 2 ** -52]),
    one('halfway odd', [1 + 2 ** -52, 1 + 2 ** -51]),
    one('round into exponent', [1 + 2 ** -52], [2 - 2 ** -51]),
    one('discarded low bit', [1 + 2 ** -52, 2]),
    one('zero operand', [2 ** 450, -(2 ** 450)], [0, 0]),
    one('all zeros', [0, 0], [0, 0]),
    one(
      'smallest residual',
      [2 ** -450 * (1 + 2 ** -52), -(2 ** -450)],
      [2 ** -450 * (1 + 2 ** -52), 2 ** -450 * (1 + 2 ** -51)],
    ),
    one('largest exponent', [2 ** 450, 2 ** 450], [2 ** 450, 2 ** 450]),
    one('cancellation', [1, 2 ** -60, -1]),
    one('tiny negative residual', [-1 - 2 ** -52, 1], [1 + 2 ** -52, 1 + 2 ** -51]),
    one('extreme exponents', [2 ** 450, -(2 ** -450)], [2 ** -450, 2 ** 450]),
    one('maximum K', Array(16384).fill(2 - 2 ** -52), Array(16384).fill(-(2 - 2 ** -52))),
    { id: 'odd tiles', shape: tail, ab: inputs(tail, 'exact') },
    { id: 'long dot', shape: longer, ab: inputs(longer, 'exact') },
    { id: 'exponent spread', shape: wide, ab: inputs(wide, 'spread') },
  ];
}

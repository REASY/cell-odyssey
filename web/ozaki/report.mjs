// Regenerate the committed figure and an offline interactive results table.
// Verify the published measurements before presenting any speedup.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const root = new URL('../../', import.meta.url);
const docs = new URL('docs/ozaki/', root);
const files = [
  'nvidia',
  'amd',
  'nvidia-render',
  'amd-render',
  'nvidia-reverse',
  'amd-reverse',
  'nvidia-large',
  'amd-large',
  'nvidia-confirm',
  'amd-confirm',
];
const reports = {};
let pairs = 0;
for (const name of files) {
  const data = JSON.parse(await readFile(new URL('data/' + name + '.json', docs), 'utf8'));
  reports[name] = data;
  assert.equal(data.variants[0].kernel, 'packed');
  const extra = name.split('-')[1];
  const expected = extra === 'large' ? 9 : extra === 'confirm' ? 7 : extra ? 4 : 16;
  assert.equal(data.variants[0].measurements.length, expected);
  assert.equal(data.variants[1].measurements.length, extra ? 0 : 16);
  assert.equal(data.sourceSha256, reports.nvidia.sourceSha256);
  assert.equal(data.vendor, name.split('-')[0]);
  assert.ok(data.packed && data.variants.length === 2);
  for (const variant of data.variants) {
    assert.deepEqual(variant.validation, reports.nvidia.variants[0].validation);
    for (const { rows, summary } of variant.measurements) {
      assert.equal(rows.length, 30);
      pairs += rows.length;
      const sorted = (fn) => rows.map(fn).sort((a, b) => a - b);
      const median = (fn) => {
        const a = sorted(fn);
        return (a[14] + a[15]) / 2;
      };
      const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' vs ' + b);
      close(
        summary.cpu,
        median((r) => r[0]),
      );
      close(
        summary.gpu,
        median((r) => r[1]),
      );
      close(summary.p95cpu, sorted((r) => r[0])[28]);
      close(summary.p95gpu, sorted((r) => r[1])[28]);
      close(
        summary.speed,
        median((r) => r[0] / r[1]),
      );
    }
  }
}
console.log('Verified ' + pairs + ' paired measurements');
function crossover(data) {
  const first = data.variants[0].measurements.find(
    ({ shape, summary }) =>
      shape.every((n) => n === shape[0]) &&
      summary.speed >= 1.25 &&
      summary.p95gpu <= summary.p95cpu,
  );
  return first?.shape[0] ?? 'none';
}
const x = (n) => 74 + (n - 128) * 0.79;
const y = (v) => 362 - 62 * v;
const figure = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 958 446" role="img" aria-labelledby="title desc">',
  '<title id="title">Packed WebGPU relative to one Rust/Wasm SIMD thread</title>',
  `<desc id="desc">Square matrices on Chrome with no concurrent rendering. The first tested sizes passing both the speed and p95 latency requirements were ${crossover(reports.nvidia)} on NVIDIA and ${crossover(reports.amd)} on AMD.</desc>`,
  '<rect width="958" height="446" fill="#101c29" rx="14"/>',
  '<g fill="#e9f4fa" font-family="system-ui,sans-serif" font-size="15">',
  '<text x="30" y="38" font-size="22" font-weight="650">When does the GPU pull ahead?</text>',
  '<text x="30" y="65" fill="#b9cdda">Median paired speedup over Rust/Wasm SIMD · 30 pairs per size · includes upload and readback</text>',
];
for (const t of [0, 1, 2, 3, 4]) {
  figure.push(
    `<path d="M74 ${y(t)}H902" stroke="${t === 1 ? '#a6b3c2' : '#304051'}"/><text x="54" y="${y(t) + 5}" text-anchor="end">${t}×</text>`,
  );
}
figure.push(
  `<path d="M74 ${y(1.25)}H902" stroke="#b9cdda" stroke-dasharray="4 6"/><text x="902" y="${y(1.25) - 7}" text-anchor="end" fill="#c6d4e3">1.25× target</text>`,
);
for (const n of [128, 256, 320, 384, 448, 512, 640, 768, 1024]) {
  figure.push(`<text x="${x(n)}" y="387" text-anchor="middle">${n}</text>`);
}
for (const [key, label, color] of [
  ['nvidia', 'RTX 4090', '#55e3c5'],
  ['amd', 'AMD iGPU', '#ffba74'],
]) {
  const points = reports[key].variants[0].measurements.filter((m) =>
    m.shape.every((n) => n === m.shape[0]),
  );
  const coords = points.map((r) => [x(r.shape[0]), y(r.summary.speed).toFixed(1)]);
  figure.push(
    `<polyline fill="none" stroke="${color}" stroke-width="3" points="${coords.join(' ')}"/>`,
  );
  for (const [a, b] of coords)
    figure.push(
      `<circle cx="${a}" cy="${b}" r="4.5" stroke="#101c29" stroke-width="1.5" fill="${color}"/>`,
    );
  figure.push(
    `<text x="798" y="${Number(coords.at(-1)[1]) + 5}" font-weight="600" fill="${color}">${label} · ${points.at(-1).summary.speed.toFixed(2)}×</text>`,
  );
}
figure.push(
  '<text x="430" y="424" fill="#b9cdda" text-anchor="middle">Square matrix order N</text></g></svg>',
);
const svg = figure.join('\n') + '\n';
await writeFile(new URL('crossover.svg', docs), svg);
const template = await readFile(new URL('./report.html', import.meta.url), 'utf8');
await mkdir(new URL('target/', root), { recursive: true });
await writeFile(
  new URL('target/ozaki.html', root),
  template
    .replace('<!--figure-->', () => svg)
    .replace('/*records*/{}', () => JSON.stringify(reports).replaceAll('<', '\\u003c')),
);

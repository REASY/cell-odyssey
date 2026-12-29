// Draw the two comparisons from accepted reports, without resampling assays.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const directory = process.argv[2] ?? '.';
const read = async (file) => JSON.parse(await readFile(join(directory, file), 'utf8'));
const study = await read('regulation.json');
const run = await read('interruption.json');
assert.equal(study.schema, 'vita.regulation.v1');
assert.equal(run.schema, 'vita.regulated.v1');
assert.equal(run.experiment, 'interruption');
assert.deepEqual(run.regulation, study.demand.at(-1).interruption.plan);
assert.equal(run.revision, study.revision);

const rows = run.samples.filter((s) => s.chemistry_per_initial_g.seconds <= 250);
const x = (t) => 54 + 1.65 * t;
const y = (a) => 290 - 20 * a;
const point = (s) =>
  x(s.chemistry_per_initial_g.seconds) + ',' + y(s.atp_umol_per_current_g).toFixed(2);
const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="350" viewBox="0 0 960 350" role="img" aria-labelledby="title desc">
<title id="title">ATP response to interrupted glucose supply</title>
<desc id="desc">The simulation misses the measured ATP drop. Increasing demand also increases supply, especially when pumps stay active.</desc>
<rect width="960" height="350" fill="#f5f9f8" rx="14"/>
<g fill="#153142" font-family="Arial, sans-serif" font-size="14">
<g font-weight="bold" font-size="19">
<text x="26" y="34">ATP after glucose interruption</text>
<text x="512" y="34">Extra ATP turnover through 80 seconds</text>
</g>
<text x="26" y="60">µmol/g dry mass</text>
<text x="512" y="60">Mean change in µmol/g initial dry mass</text>
<path d="M490 20V328" stroke="#d3dedf"/>
<path d="M${x(120)} 90V290" stroke="#bc6836" stroke-dasharray="4 4"/>
<text x="${x(120) + 6}" y="282" fill="#904519">Feed resumes</text>`,
];
for (let a = 0; a <= 10; a += 2) {
  svg.push(`<path d="M54 ${y(a)}H467" stroke="#d3dedf"/>
<text x="42" y="${y(a) + 5}" text-anchor="end">${a}</text>`);
}
for (let t = 0; t <= 250; t += 50)
  svg.push(`<text x="${x(t)}" y="316" text-anchor="middle">${t} s</text>`);
svg.push(`<polyline stroke="#05766b" fill="none" stroke-width="3" points="${rows.map(point).join(' ')}"/>
<text x="355" y="116" fill="#00645b">Regulated</text>
<text x="115" y="254" fill="#6348b9">R1 means</text>`);
for (const row of rows) {
  if (row.observed_atp_umol_g === null) continue;
  svg.push(
    `<circle cx="${x(row.chemistry_per_initial_g.seconds)}" cy="${y(row.observed_atp_umol_g).toFixed(2)}" r="4.2" fill="#7654c4"/>`,
  );
}
for (const [i, name] of ['Pumps', 'Translation', 'Secretion'].entries()) {
  const effect = study.mean_effects[i];
  const row = 90 + 65 * i;
  svg.push(`<text x="512" y="${row + 23}">${name}</text>`);
  const amounts = [effect.high_minus_low_d03_umol_g0, effect.high_minus_low_supply_umol_g0];
  for (const [j, value] of amounts.entries()) {
    assert.ok(value > 0 && value < 4.6);
    const width = value * 64;
    svg.push(`<rect x="605" y="${row + 20 * j}" width="${width.toFixed(2)}" height="14" fill="${j ? '#05766b' : '#bc6836'}" rx="3"/>
<text x="${(612 + width).toFixed(2)}" y="${row + 12 + 20 * j}">${value.toFixed(2)}</text>`);
  }
}
svg.push(`<rect x="605" y="303" width="14" height="14" rx="2" fill="#bc6836"/>
<text x="626" y="315">Hydrolysis</text>
<rect x="750" y="303" width="14" height="14" rx="2" fill="#05766b"/>
<text x="771" y="315">Supply</text>
</g></svg>\n`);
await writeFile(new URL('../docs/regulated-atp.svg', import.meta.url), svg.join('\n'));

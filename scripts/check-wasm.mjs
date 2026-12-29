// Compare the native executable with the actual generated browser binding in Node.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import init, { Simulation, SceneStream, LiveCell, RegulatedStudy, audit, synthetic_check } from '../web/public/pkg/vita_wasm.js';

const base = new URL('../', import.meta.url);
const cli = fileURLToPath(new URL(
  process.platform === 'win32' ? 'target/release/vita-cli.exe' : 'target/release/vita-cli', base));
const native = (...args) => JSON.parse(execFileSync(cli, args, { encoding: 'utf8' }));
await init({module_or_path: await readFile(new URL('web/public/pkg/vita_wasm_bg.wasm', base))});

const expected = native('audit');
const actual = JSON.parse(audit());
assert.equal(actual.model_revision, expected.model_revision);
assert.equal(actual.matrix_sha256, expected.matrix_sha256);
assert.equal(actual.observations_sha256, expected.observations_sha256);
assert.deepEqual(actual.matrix, expected.matrix);
const solver = JSON.parse(synthetic_check()).solver;
assert.equal(solver.passed, true);
assert.equal(solver.event_time_s, native('verify').event_time_s);

const failsWith = code => err => typeof err === 'string' && JSON.parse(err).code === code;
assert.throws(() => new Simulation('unknown', 'control'), failsWith('InvalidStage'));
assert.throws(() => Simulation.restore('{}'), failsWith('InvalidCheckpoint'));

for (const stage of ['m1','m2','m3','m5','m6','m7','m8','m9']) {
  for (const scenario of ['control','interruption']) {
    const values = native('run', stage, scenario);
    const run = new Simulation(stage, scenario);
    let worst = 0;
    try {
      assert.equal(JSON.parse(run.identity()).hypothesis, values.hypothesis);
      assert.equal(values.samples.length, 541);
      for (const [second, expected] of values.samples.entries()) {
        const received = JSON.parse(second ? run.advance() : run.sample());
        assert.deepEqual(Object.keys(received), Object.keys(expected));
        for (const [key, value] of Object.entries(expected)) {
          if (typeof value !== 'number' || key === 'seconds') {
            assert.equal(received[key], value);
          } else {
            const error = Math.abs(received[key] - value);
            assert.ok(Number.isFinite(received[key]) && error <= 1e-6 * Math.max(1, Math.abs(value)),
              JSON.stringify({stage,scenario,second,key,value,actual:received[key]}));
            worst = Math.max(worst, error);
          }
        }
        if (second === 119) {
          const restored = Simulation.restore(run.checkpoint());
          try {
            assert.equal(restored.sample(), run.sample());
            assert.equal(JSON.parse(restored.advance()).restart, scenario === 'interruption');
          } finally { restored.free(); }
        }
      }
      assert.throws(() => run.advance(), failsWith('Complete'));
      console.log(stage, scenario, '541 matched samples, maximum absolute difference', worst);
    } finally { run.free(); }
  }
}

// Compare the actual cinema stream to both full reports, including at the
// feed transition. Check both rejected readback and subsequent CPU recovery.
for (const arm of ['control', 'interruption', 'starvation', 'refeed']) {
  const expected = native('regulated', arm);
  const study = new RegulatedStudy(arm);
  const live = new LiveCell(arm);
  const scene = new SceneStream(arm);
  const close = (value, reference) =>
    assert.ok(Number.isFinite(value) && Math.abs(value - reference) <= 1e-6 * Math.max(1, Math.abs(reference)),
      JSON.stringify({ arm, value, reference }));
  try {
    const full = JSON.parse(study.report());
    assert.equal(full.schema, 'vita.regulated.v1');
    assert.equal(full.samples.length, expected.samples.length);
    const frames = new Map();
    for (const [i, frame] of full.samples.entries()) {
      const other = expected.samples[i];
      const seconds = frame.chemistry_per_initial_g.seconds;
      assert.equal(seconds, other.chemistry_per_initial_g.seconds);
      close(frame.atp_umol_per_current_g, other.atp_umol_per_current_g);
      for (const key of ['glucose_umol_g0', 'oxygen_umol_g0']) {
        const voxels = frame.regulation.fields[key];
        assert.equal(voxels.length, 27);
        voxels.forEach((value, j) => close(value, other.regulation.fields[key][j]));
      }
      frames.set(seconds, frame);
    }
    for (let t = 0; t <= 300; t++) {
      const pose = JSON.parse(t ? live.advance() : live.sample());
      assert.equal(pose.seconds, t);
      const row = frames.get(t);
      if (!row) continue;
      assert.equal(pose.atp_umol_g, row.atp_umol_per_current_g);
      assert.equal(pose.synthase_atp, row.synthase_atp_umol_g0);
      assert.equal(pose.motor_atp, row.work_atp_umol_g0.motor);
      assert.equal(pose.translation_atp, row.work_atp_umol_g0.translation);
    }
    const manifest = JSON.parse(scene.manifest());
    assert.equal(manifest.length, 61);
    let lastFrame;
    const end = full.samples.at(-1).chemistry_per_initial_g.seconds;
    for (let t = 0; t <= end; t++) {
      const f = JSON.parse(scene.next_frame());
      assert.equal(f.state.chemistry_per_initial_g.seconds, t);
      assert.equal(f.rates_umol_g0_s.length, manifest.length);
      assert.ok(f.rates_umol_g0_s.every(Number.isFinite));
      assert.equal(f.turnover_umol_g0.length, manifest.length);
      assert.ok(f.turnover_umol_g0.every((v,i) => Number.isFinite(v) && v >= (lastFrame?.turnover_umol_g0[i] ?? 0) - 1e-7));
      assert.equal(f.finished, t === end);
      assert.equal(f.separated, f.finished && full.outcome.division_observed);
      assert.equal(!!f.lineage, f.separated && arm === 'control');
      for (const key of ['packed', 'transit_end', 'docked_end', 'fused']) {
        assert.ok(f.packets[key] >= (lastFrame?.packets[key] ?? 0) - 1e-7);
      }
      close(2*(f.packets.transit_end-f.packets.docked_end), f.state.regulation.motors_busy);
      if (frames.has(t)) {
        const reference = frames.get(t);
        assert.deepEqual(f.state, { ...reference, observed_atp_umol_g: null });
      }
      lastFrame = f;
    }
    assert.throws(() => scene.next_frame(), failsWith('Complete'));
    const last = live.sample();
    assert.throws(() => live.advance(), failsWith('Complete'));
    assert.equal(live.sample(), last);
    assert.throws(() => study.accept(new Float32Array(1)), failsWith('PopulationLayout'));
    assert.throws(() => study.accept(study.initial()), failsWith('PopulationTrial'));
    assert.equal(JSON.parse(study.reference()).backend, 'cpu');
    if (arm === 'control') {
      const tree = JSON.parse(study.lineage());
      const detailed = lastFrame.lineage;
      for (const cycle of detailed.cycles) {
        assert.equal(cycle.growth.at(-1).seconds, cycle.division_s);
        assert.equal(cycle.growth.at(-1).carbon_fmol, cycle.predivision.carbon_fmol);
        assert.equal(cycle.growth.at(-1).construction_atp_fmol, cycle.construction_atp_fmol);
        delete cycle.growth;
      }
      assert.deepEqual(detailed, tree);
      assert.equal(tree.cycles.length, 7);
      assert.equal(tree.final_generation.length, 8);
      assert.ok(Math.abs(tree.carbon_residual_fmol) < 1e-8);
    } else assert.throws(() => study.lineage(), failsWith('Protocol'));
    console.log(arm, 'matched regulated trajectory, voxel fields and full scene through',end,'s');
  } finally {
    scene.free();
    live.free();
    study.free();
  }
}

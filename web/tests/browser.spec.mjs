import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { pairFor, response } from '../src/protocol.ts';

async function plottedPixels(page) {
  // Inspect the composited image. Mapping the GPU canvas after presentation can
  // read a new, empty swap-chain texture even when the frame was displayed.
  const png = await page.locator('#gpu').screenshot();
  return page.evaluate(async (bytes) => {
    const image = await createImageBitmap(
      new Blob([Uint8Array.from(bytes)], { type: 'image/png' }),
    );
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    image.close();
    const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let measured = 0,
      simulated = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]];
      if (r > 160 && g < 130 && b < 75) measured++;
      if (r < 40 && g > 85 && g < 150 && b > 60 && b < 135) simulated++;
    }
    return { measured, simulated };
  }, Array.from(png));
}

async function ready(page) {
  if (process.env.WEBGPU) await page.waitForTimeout(1700);
  await page.goto('/lab.html');
  await expect(page.locator('#status')).toHaveText('Ready');
  await expect(page.locator('#verification')).toContainText('passed');
  await expect(page.locator('#failure')).toBeHidden();
}

async function report(page) {
  const download = page.waitForEvent('download');
  await page.locator('#export').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^cell-odyssey-m\d+-\d+s\.json$/);
  return JSON.parse(await readFile(await file.path(), 'utf8'));
}

test('an earlier checkpoint remains readable until a new save takes priority', async ({ page }) => {
  await ready(page);
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('1');
  const previous = await checkpoints(page).save();
  await page.evaluate((record) => {
    localStorage.removeItem('innercosmos.r1.paired.v1');
    localStorage.setItem('vitaold.r1.paired.v1', JSON.stringify(record));
    localStorage.setItem('other.r1.paired.v1', 'unrelated');
  }, previous);
  await page.reload();
  await page.locator('#restore').click();
  await expect(page.locator('#time')).toHaveText('1');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('2');
  await checkpoints(page).save();
  await page.reload();
  await page.locator('#restore').click();
  await expect(page.locator('#time')).toHaveText('2');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('vitaold.r1.paired.v1'))),
  ).toEqual(previous);
});

test('lab FPS counts chart redraws and returns to zero between updates', async ({ page }) => {
  await ready(page);
  const fps = page.locator('#fps');
  await expect(page.locator('#backend')).toHaveText(/CPU · (SVG|WebGPU)/);
  await expect(fps).toHaveText(/^[1-9]\d* FPS$/);
  await expect(fps).toHaveText('0 FPS');
  await page.locator('#step').click();
  await expect(fps).toHaveText('1 FPS');
  await expect(fps).toHaveText('0 FPS');
  await expect(page.locator('#time')).toHaveText('1');
});

test('real Wasm, controls, checkpoints and full uninterrupted scientific stream', async ({
  page,
}) => {
  const uncaught = [];
  page.on('pageerror', (e) => uncaught.push(e.message));
  await ready(page);
  await expect(page.locator('#backend')).toHaveText(/CPU · (SVG|WebGPU)/);
  if (process.env.WEBGPU) await expect(page.locator('#gpu')).toBeVisible();
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('1');
  await page.locator('#save').click();
  await expect(page.locator('#message')).toContainText('saved');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('2');
  const reference = await report(page);
  expect(reference.records.map((r) => r.control.seconds)).toEqual([0, 1, 2]);
  expect(reference.observations).toHaveLength(19);
  expect(reference.observations[0].atp).toBeCloseTo(8.233, 8);
  await page.reload();
  await expect(page.locator('#status')).toHaveText('Ready');
  await page.locator('#restore').click();
  await expect(page.locator('#time')).toHaveText('1');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('2');
  expect((await report(page)).records).toEqual(reference.records.slice(1));
  await page.locator('#reset').click();
  await expect(page.locator('#time')).toHaveText('0');
  await page.locator('#run').click();
  await expect(page.locator('#time')).not.toHaveText('0');
  await page.locator('#run').click();
  await expect(page.locator('#status')).toHaveText('Paused');
  const paused = await page.locator('#time').textContent();
  await page.waitForTimeout(180);
  await expect(page.locator('#time')).toHaveText(paused);
  await page.locator('#speed').selectOption('180');
  await page.locator('#run').click();
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 30_000 });
  await expect(page.locator('#run')).toHaveText('Done');
  if (process.env.WEBGPU) {
    await expect(page.locator('#backend')).toHaveText('CPU · WebGPU');
    const pixels = await plottedPixels(page);
    expect(pixels.measured).toBeGreaterThan(100);
    expect(pixels.simulated).toBeGreaterThan(100);
  }
  const finished = await report(page);
  expect(finished.records.slice(0, 3)).toEqual(reference.records);
  expect(finished.records.map((r) => r.interruption.seconds)).toEqual(
    Array.from({ length: 541 }, (_, i) => i),
  );
  expect(
    finished.records.filter((r) => r.interruption.restart).map((r) => r.control.seconds),
  ).toEqual([120]);
  expect(finished.records.every((r) => !r.control.restart)).toBe(true);
  expect(uncaught).toEqual([]);
});

test('without GPU, switch stages and reject a corrupt checkpoint without losing the run', async ({
  page,
}) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await ready(page);
  await expect(page.locator('#backend')).toHaveText('CPU · SVG');
  await expect(page.locator('#traces circle')).toHaveCount(39);
  await page.locator('#stage').selectOption('m1');
  await expect(page.locator('#potential')).toHaveText('Unavailable');
  await page.locator('#stage').selectOption('m2');
  await expect(page.locator('#potential')).toContainText('mV');
  await page.getByRole('button', { name: /Energy charge/ }).click();
  await expect(page.locator('#units')).toHaveText('dimensionless');
  await page.locator('#save').click();
  await expect(page.locator('#message')).toContainText('saved');
  await page.evaluate(() => {
    const key = 'innercosmos.r1.paired.v1';
    const data = JSON.parse(localStorage.getItem(key));
    data.control = data.interruption;
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('1');
  await page.locator('#restore').click();
  await expect(page.locator('#failure')).toContainText('InvalidCheckpoint');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('2');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

function checkpoints(page) {
  const key = 'innercosmos.r1.paired.v1';
  const save = async () => {
    await page.locator('#save').click();
    await expect(page.locator('#message')).toContainText('saved');
    return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
  };
  const restore = async (data) => {
    await page.evaluate(
      ([key, data]) => localStorage.setItem(key, JSON.stringify(data)),
      [key, data],
    );
    await page.locator('#restore').click();
  };
  return { save, restore };
}

test('carbon and illustrative hypotheses retain distinct exports and paired checkpoints', async ({
  page,
}) => {
  const { save, restore } = checkpoints(page);
  await ready(page);
  await expect(page.locator('#stage')).toHaveValue('m3');
  const legacy = await save();
  expect(legacy).not.toHaveProperty('hypothesis');
  const original = await report(page);
  expect(original.hypothesis).toBe('r1-f1-illustrative-v1');
  expect(original.evidence).toBe('Uncalibrated, fixed dry mass');

  await page.locator('#stage').selectOption('m5');
  await expect(page.locator('#evidence')).toHaveText('Retrospective · Unvalidated');
  await expect(page.locator('#constraints')).toBeVisible();
  const carbon = await save();
  expect(carbon.hypothesis).toBe('r1-f1-carbon-v1');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('1');
  const revised = await report(page);
  expect(revised.stage).toBe('m5');
  expect(revised.hypothesis).toBe(carbon.hypothesis);
  expect(revised.evidence).toContain('Post-baseline ATP held out');
  await restore(carbon);
  await expect(page.locator('#time')).toHaveText('0');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('1');
  expect((await report(page)).records).toEqual(revised.records);

  let time = 1;
  for (const bad of [
    { ...carbon, hypothesis: original.hypothesis },
    { ...carbon, control: legacy.control },
    { ...legacy, interruption: carbon.interruption },
  ]) {
    await restore(bad);
    await expect(page.locator('#failure')).toContainText('InvalidCheckpoint');
    await expect(page.locator('#stage')).toHaveValue('m5');
    await page.locator('#step').click();
    await expect(page.locator('#time')).toHaveText(String(++time));
    await expect(page.locator('#failure')).toBeHidden();
  }
  await restore(legacy);
  await expect(page.locator('#stage')).toHaveValue('m3');
  await expect(page.locator('#constraints')).toBeHidden();
  expect((await report(page)).records).toEqual(original.records);
});

function stepReply(result) {
  return {
    v: 1,
    run: result.run,
    generation: result.generation,
    sequence: 1,
    op: 'step',
    kind: 'result',
    status: 'paused',
    stage: result.stage,
    hypothesis: result.hypothesis,
    records: [result.records[1]],
  };
}

test('M6 turnover diagnostics survive paired continuation', async ({ page }) => {
  const { save, restore } = checkpoints(page);
  await ready(page);
  await expect(page.locator('#turnover')).toBeHidden();
  await page.locator('#stage').selectOption('m5');
  await expect(page.locator('#constraints')).toBeVisible();
  const carbon = await save();
  const earlier = await report(page);
  expect(earlier.units).not.toHaveProperty('rna_adenylate_umol_g');
  expect(earlier.records[0].control).not.toHaveProperty('purine_balance_error_umol_g');
  await page.locator('#stage').selectOption('m6');
  await expect(page.locator('#turnover-note')).toContainText('No ATP fit');
  await expect(page.locator('#evidence')).toHaveText('Retrospective · Unvalidated');
  await expect(page.locator('#constraints')).toBeHidden();
  await expect(page.locator('#turnover')).toBeVisible();
  const turnover = await save();
  expect(turnover.hypothesis).toBe('r1-f1-turnover-v1');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('1');
  const result = await report(page);
  expect(result.stage).toBe('m6');
  expect(result.hypothesis).toBe(turnover.hypothesis);
  expect(result.evidence).toContain('No ATP fit');
  expect(result.units.rna_adenylate_umol_g).toBe('µmol/gDMB');
  expect(result.units.purine_balance_error_umol_g).toBe('µmol/gDMB');
  for (const row of result.records) {
    for (const arm of [row.interruption, row.control]) {
      expect(arm.rna_adenylate_umol_g).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(arm.purine_balance_error_umol_g)).toBe(true);
    }
  }
  const row = result.records[1];
  await expect(page.locator('#rna')).toHaveText(row.interruption.rna_adenylate_umol_g.toFixed(3));
  await expect(page.locator('#purine-error')).toHaveText(
    row.interruption.purine_balance_error_umol_g.toExponential(2),
  );

  // Exercise both sides of the worker boundary with the real Wasm sample layout.
  const reply = stepReply(result);
  expect(response.safeParse(reply).success).toBe(true);
  expect(
    response.safeParse({ ...reply, stage: 'm5', hypothesis: earlier.hypothesis }).success,
  ).toBe(false);
  expect(response.safeParse({ ...reply, records: earlier.records }).success).toBe(false);
  expect(pairFor('m5').safeParse(row).success).toBe(false);
  for (const [override, valid] of [
    [{ rna_adenylate_umol_g: -1 }, false],
    [{ purine_balance_error_umol_g: undefined }, false],
    [{ purine_balance_error_umol_g: Infinity }, false],
    [{ purine_balance_error_umol_g: -1e-12 }, true],
  ]) {
    const changed = { ...row, control: { ...row.control, ...override } };
    expect(pairFor('m6').safeParse(changed).success).toBe(valid);
    expect(response.safeParse({ ...reply, records: [changed] }).success).toBe(valid);
  }
  await restore({ ...turnover, control: carbon.control });
  await expect(page.locator('#failure')).toContainText('InvalidCheckpoint');
  await expect(page.locator('#time')).toHaveText('1');
  await restore(turnover);
  await expect(page.locator('#time')).toHaveText('0');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('1');
  expect((await report(page)).records).toEqual(result.records);
  await restore(carbon);
  await expect(page.locator('#stage')).toHaveValue('m5');
  await expect(page.locator('#turnover')).toBeHidden();
  await expect(page.locator('#turnover-note')).toBeHidden();
});

test('M7 adds signed ATP supply and two amounts to M6 without changing the traces', async ({
  page,
}) => {
  const { save, restore } = checkpoints(page);
  await ready(page);
  await page.locator('#stage').selectOption('m6');
  await expect(page.locator('#turnover')).toBeVisible();
  await expect(page.locator('#supply')).toBeHidden();
  const turnover = await save();
  const previous = await report(page);
  expect(previous.units).not.toHaveProperty('net_atp_supply_umol_g_s');
  await page.locator('#stage').selectOption('m7');
  await expect(page.locator('#supply-note')).toContainText('No ATP or redox fit');
  await expect(page.locator('#evidence')).toHaveText('Retrospective · Unvalidated');
  await expect(page.locator('#turnover-note')).toBeHidden();
  await expect(page.locator('#turnover')).toBeVisible();
  await expect(page.locator('#supply')).toBeVisible();
  const supply = await save();
  expect(supply.hypothesis).toBe('r1-f1-supply-v1');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('1');
  const result = await report(page);
  expect(result.stage).toBe('m7');
  expect(result.hypothesis).toBe(supply.hypothesis);
  expect(result.evidence).toContain('No ATP or redox fit');
  expect(result.units).toEqual({
    ...previous.units,
    net_atp_supply_umol_g_s: 'µmol/(gDMB s)',
    cytosolic_pi_umol_g: 'µmol/gDMB',
    nadh_umol_g: 'µmol/gDMB',
  });
  const row = result.records[1];
  const s = row.interruption;
  await expect(page.locator('#atp-rate')).toHaveText(s.net_atp_supply_umol_g_s.toFixed(4));
  await expect(page.locator('#pi')).toHaveText(s.cytosolic_pi_umol_g.toFixed(3));
  await expect(page.locator('#nadh')).toHaveText(s.nadh_umol_g.toFixed(3));
  await expect(page.locator('#rna')).toHaveText(s.rna_adenylate_umol_g.toFixed(3));
  await expect(page.locator('#channels button')).toHaveCount(5);
  for (const button of await page.locator('#channels button').all()) {
    await button.click();
    await expect(page.locator('#metric')).toHaveText(await button.locator('span').innerText());
  }
  const reply = stepReply(result);
  expect(response.safeParse(reply).success).toBe(true);
  expect(
    response.safeParse({ ...reply, stage: 'm6', hypothesis: turnover.hypothesis }).success,
  ).toBe(false);
  expect(response.safeParse({ ...reply, records: previous.records }).success).toBe(false);
  expect(pairFor('m6').safeParse(row).success).toBe(false);
  for (const [override, valid] of [
    [{ net_atp_supply_umol_g_s: -0.25 }, true],
    [{ net_atp_supply_umol_g_s: Infinity }, false],
    [{ net_atp_supply_umol_g_s: undefined }, false],
    [{ cytosolic_pi_umol_g: -1 }, false],
    [{ nadh_umol_g: -1 }, false],
    [{ rna_adenylate_umol_g: undefined }, false],
  ]) {
    const changed = { ...row, control: { ...row.control, ...override } };
    expect(pairFor('m7').safeParse(changed).success).toBe(valid);
    expect(response.safeParse({ ...reply, records: [changed] }).success).toBe(valid);
  }
  await restore({ ...supply, interruption: turnover.interruption });
  await expect(page.locator('#failure')).toContainText('InvalidCheckpoint');
  await expect(page.locator('#time')).toHaveText('1');
  await restore(supply);
  await expect(page.locator('#time')).toHaveText('0');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('1');
  expect((await report(page)).records).toEqual(result.records);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator('#speed').selectOption('180');
  await page.locator('#run').click();
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 30_000 });
  const full = await report(page);
  expect(full.records).toHaveLength(541);
  const last = full.records.at(-1).interruption;
  expect(last.net_atp_supply_umol_g_s).toBeLessThan(0);
  expect(last.nadh_umol_g).toBeGreaterThan(0);
  await expect(page.locator('#nadh')).toHaveText(last.nadh_umol_g.toExponential(2));
  await restore(turnover);
  await expect(page.locator('#stage')).toHaveValue('m6');
  await expect(page.locator('#supply')).toBeHidden();
  await expect(page.locator('#supply-note')).toBeHidden();
});

async function checkPairedTable(page, sample, count) {
  await expect(page.locator('#onset-time')).toHaveText(String(sample.interruption.seconds));
  const rows = page.locator('#onset [data-field]');
  await expect(rows).toHaveCount(count);
  for (const row of await rows.all()) {
    const field = await row.getAttribute('data-field');
    const cells = await row.locator('td').allTextContents();
    for (const [i, arm] of ['interruption', 'control'].entries()) {
      const value = sample[arm][field];
      const fixed = value.toFixed(field.endsWith('_g_s') ? 4 : 3);
      expect(cells[i]).toBe(value !== 0 && Number(fixed) === 0 ? value.toExponential(2) : fixed);
    }
  }
}

test('M8 stops on a paired sample at 10 s and keeps it available through 540 s', async ({
  page,
}) => {
  const { save, restore } = checkpoints(page);
  await ready(page);
  await expect(page.locator('#onset')).toBeHidden();
  await page.locator('#stage').selectOption('m7');
  await expect(page.locator('#supply')).toBeVisible();
  const supply = await save();
  const earlier = await report(page);
  await page.locator('#stage').selectOption('m8');
  await expect(page.locator('#onset-note')).toContainText('No ATP or redox fit');
  await expect(page.locator('#evidence')).toHaveText('Retrospective · Unvalidated');
  await expect(page.locator('#supply')).toBeHidden();
  await expect(page.locator('#turnover')).toBeVisible();
  const onset = await save();
  expect(onset.hypothesis).toBe('r1-f1-onset-v1');
  await page.locator('#speed').selectOption('1');
  await page.locator('#to-ten').click();
  await expect(page.locator('#time')).toHaveText('10');
  await expect(page.locator('#status')).toHaveText('Paused');
  await expect(page.locator('#run')).toHaveText('Resume');
  const result = await report(page);
  expect(result.stage).toBe('m8');
  expect(result.hypothesis).toBe(onset.hypothesis);
  expect(result.evidence).toContain('based on M6');
  expect(result.evidence).toContain('No ATP or redox fit');
  expect(result.units).toEqual({
    ...earlier.units,
    glucose_uptake_umol_g_s: 'µmol/(gDMB s)',
    g6p_umol_g: 'µmol/gDMB',
    fbp_umol_g: 'µmol/gDMB',
    pyruvate_umol_g: 'µmol/gDMB',
  });
  expect(result.records.map((r) => r.control.seconds)).toEqual(
    Array.from({ length: 11 }, (_, i) => i),
  );
  const checkTen = async () => {
    await expect(page.locator('#onset-time')).toHaveText('10');
    await expect(page.locator('#onset-context')).toContainText('121.3 µmol/L');
    await expect(page.locator('#onset-context')).toContainText('6.727 µmol/g (A, C)');
    await checkPairedTable(page, result.records[10], 8);
  };
  await checkTen();
  const reply = stepReply(result);
  expect(response.safeParse(reply).success).toBe(true);
  expect(response.safeParse({ ...reply, stage: 'm7', hypothesis: supply.hypothesis }).success).toBe(
    false,
  );
  expect(response.safeParse({ ...reply, records: earlier.records }).success).toBe(false);
  expect(pairFor('m7').safeParse(reply.records[0]).success).toBe(false);
  for (const [override, valid] of [
    [{ glucose_uptake_umol_g_s: -0.25 }, true],
    [{ glucose_uptake_umol_g_s: Infinity }, false],
    [{ glucose_uptake_umol_g_s: undefined }, false],
    [{ g6p_umol_g: -1 }, false],
    [{ fbp_umol_g: -1 }, false],
    [{ pyruvate_umol_g: -1 }, false],
    [{ cytosolic_pi_umol_g: undefined }, false],
    [{ unknown_field: 1 }, false],
  ]) {
    const row = reply.records[0];
    const changed = { ...row, control: { ...row.control, ...override } };
    expect(pairFor('m8').safeParse(changed).success).toBe(valid);
    expect(response.safeParse({ ...reply, records: [changed] }).success).toBe(valid);
  }
  await restore({ ...onset, control: supply.control });
  await expect(page.locator('#failure')).toContainText('InvalidCheckpoint');
  await expect(page.locator('#time')).toHaveText('10');
  await restore(onset);
  await expect(page.locator('#time')).toHaveText('0');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#speed').selectOption('180');
  await page.locator('#step').click();
  await expect(page.locator('#time')).toHaveText('1');
  await expect(page.locator('#onset-context')).toContainText('No ATP assay');
  await page.locator('#to-ten').click();
  await expect(page.locator('#time')).toHaveText('10');
  await checkTen();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator('#run').click();
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 30_000 });
  await expect(page.locator('#onset-time')).toHaveText('540');
  await page.locator('#review-ten').click();
  await checkTen();
  await expect(page.locator('#time')).toHaveText('540');
  const full = await report(page);
  expect(full.records).toHaveLength(541);
  expect(full.records.slice(0, 11)).toEqual(result.records);
  await page.locator('#review-ten').click();
  await expect(page.locator('#onset-time')).toHaveText('540');
  const completed = await save();
  await restore(completed);
  await expect(page.locator('#count')).toHaveText('1 paired sample');
  await expect(page.locator('#review-ten')).toBeHidden();
  await restore(supply);
  await expect(page.locator('#stage')).toHaveValue('m7');
  await expect(page.locator('#onset')).toBeHidden();
});

test('M9 compares lower glycolysis rates at the same second in both arms', async ({ page }) => {
  const { save, restore } = checkpoints(page);
  await ready(page);
  await page.locator('#stage').selectOption('m8');
  await expect(page.locator('#onset-note')).toBeVisible();
  await expect(page.locator('#paired-views')).toBeHidden();
  const onset = await save();
  const earlier = await report(page);
  await page.locator('#stage').selectOption('m9');
  await expect(page.locator('#lower-note')).toContainText('No ATP or redox fit');
  await expect(page.locator('#lower-note')).toContainText('misses the early PEP decline');
  await expect(page.locator('#evidence')).toHaveText('Retrospective · Unvalidated');
  await expect(page.locator('#onset-note')).toBeHidden();
  await expect(page.locator('#lower-view')).toHaveAttribute('aria-pressed', 'true');
  const lower = await save();
  expect(lower.hypothesis).toBe('r1-f1-lower-v1');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#speed').selectOption('180');
  await page.locator('#to-ten').click();
  await expect(page.locator('#time')).toHaveText('10');
  await expect(page.locator('#status')).toHaveText('Paused');
  const result = await report(page);
  expect(result.stage).toBe('m9');
  expect(result.hypothesis).toBe(lower.hypothesis);
  expect(result.evidence).toContain('based on M8');
  expect(result.evidence).toContain('No ATP or redox fit');
  const rates = [
    'pgk_umol_g_s',
    'pyk_umol_g_s',
    'pyruvate_consumption_umol_g_s',
    'nadh_production_umol_g_s',
    'nadh_oxidation_umol_g_s',
  ];
  expect(result.units).toEqual({
    ...earlier.units,
    pg_umol_g: 'µmol/gDMB',
    pep_umol_g: 'µmol/gDMB',
    ...Object.fromEntries(rates.map((field) => [field, 'µmol/(gDMB s)'])),
  });
  expect(
    await page
      .locator('#onset [data-field]')
      .evaluateAll((rows) => rows.map((r) => r.dataset.field)),
  ).toEqual(['pg_umol_g', 'pep_umol_g', 'pyruvate_umol_g', 'nadh_umol_g', ...rates]);
  await checkPairedTable(page, result.records[10], 9);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const reply = stepReply(result);
  expect(response.safeParse(reply).success).toBe(true);
  expect(response.safeParse({ ...reply, stage: 'm8', hypothesis: onset.hypothesis }).success).toBe(
    false,
  );
  expect(response.safeParse({ ...reply, records: earlier.records }).success).toBe(false);
  expect(pairFor('m8').safeParse(reply.records[0]).success).toBe(false);
  for (const field of ['pg_umol_g', 'pep_umol_g', ...rates]) {
    for (const value of [-0.25, Infinity, undefined]) {
      const valid = value === -0.25 && rates.includes(field);
      const row = reply.records[0];
      const changed = { ...row, control: { ...row.control, [field]: value } };
      expect(pairFor('m9').safeParse(changed).success).toBe(valid);
      expect(response.safeParse({ ...reply, records: [changed] }).success).toBe(valid);
    }
  }
  await restore({ ...lower, interruption: onset.interruption });
  await expect(page.locator('#failure')).toContainText('InvalidCheckpoint');
  await expect(page.locator('#time')).toHaveText('10');
  await restore(lower);
  await expect(page.locator('#time')).toHaveText('0');
  await page.locator('#run').click();
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 30_000 });
  await page.locator('#review-ten').click();
  await checkPairedTable(page, result.records[10], 9);
  await page.locator('#onset-view').click();
  await checkPairedTable(page, result.records[10], 8);
  await page.locator('#lower-view').click();
  await checkPairedTable(page, result.records[10], 9);
  await expect(page.locator('#time')).toHaveText('540');
  const full = await report(page);
  expect(full.records).toHaveLength(541);
  expect(full.records.slice(0, 11)).toEqual(result.records);
  await page.locator('#review-ten').click();
  await checkPairedTable(page, full.records[540], 9);
  await restore(onset);
  await expect(page.locator('#stage')).toHaveValue('m8');
  await expect(page.locator('#paired-views')).toBeHidden();
  await checkPairedTable(page, earlier.records[0], 8);
});

test('Wasm initialization failure is visible and leaves scientific controls disabled', async ({
  page,
  context,
}) => {
  // Corrupt both the offline cache fill and the simulation worker's direct fetch.
  await context.route('**/*.wasm', (route) =>
    route.fulfill({ status: 200, contentType: 'application/wasm', body: 'bad' }),
  );
  await page.goto('/lab.html');
  await expect(page.locator('#failure')).toContainText('WasmInitializationFailed');
  await expect(page.locator('#run')).toBeDisabled();
  await expect(page.locator('#export')).toBeDisabled();
});

test('malformed and stale commands are rejected and held display slots do not block science', async ({
  page,
}) => {
  await ready(page);
  const results = await page.evaluate(async () => {
    const worker = new Worker('./worker.js', { type: 'module' });
    let frames = 0;
    const run = crypto.randomUUID();
    const send = (sequence, op, generation, ack, extra = {}) =>
      new Promise((resolve) => {
        worker.onmessage = ({ data }) => {
          if (data.op === 'display') frames++;
          else resolve(data);
        };
        worker.postMessage({ v: 1, run, generation, sequence, ack, op, ...extra });
      });
    const bad = await send(1, 'load', 0, null, { stage: 'm4' });
    const load = await send(1, 'load', 0, null, { stage: 'm3' });
    const stale = await send(2, 'step', 0, 0);
    for (let i = 0; i < 8; i++) await send(i + 2, 'step', 1, i);
    const cancel = await send(10, 'cancel', 1, 8);
    worker.terminate();
    return [bad.code, load.status, stale.code, frames, cancel.status];
  });
  expect(results).toEqual(['InvalidCommand', 'ready', 'StaleRunHandle', 3, 'cancelled']);
});

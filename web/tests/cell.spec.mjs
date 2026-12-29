import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

test('inspect a paired time point and download the accepted cell report', async ({ page }) => {
  await page.goto('/lab.html');
  await page.locator('#cell-run').click();
  await expect(page.locator('#cell-status')).toContainText('Separated at', { timeout: 20000 });
  await page.locator('#cell-time').fill('12');
  await expect(page.locator('#cell-second')).toHaveText('120 s');
  await expect(page.locator('#cell-values')).toContainText('No assay');
  await page.locator('#cell-time').fill('8');
  await expect(page.locator('#cell-values')).toContainText('3.194');
  const file = page.waitForEvent('download');
  await page.locator('#cell-export').click();
  const download = await file;
  expect(download.suggestedFilename()).toMatch(/^cell-odyssey-cell-.*\.json$/);
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(report.schema).toBe('vita.cell.v1');
  expect(report.outcome.atp_assay_pairs).toBeGreaterThan(10);
  expect(report.division.mother.genomes).toBe(1);
  expect(report.division.daughter.genomes).toBe(1);
  expect(report.samples.at(-1).work_atp_umol_g0.total_d03).toBeCloseTo(
    report.terminal_chemistry.net_extents_umol_g.D03,
    7,
  );
  await page.locator('#cell-arm').selectOption('starvation');
  await expect(page.locator('#cell-result')).toBeHidden();
  await expect(page.locator('#cell-export')).toBeHidden();
  await page.locator('#cell-run').click();
  await expect(page.locator('#cell-status')).toContainText('No separation by 540 s', {
    timeout: 20000,
  });
  await expect(page.locator('#cell-note')).toContainText('Matrix potential');
  await expect(page.locator('#cell-legend')).toBeHidden();
  await page.setViewportSize({ width: 360, height: 740 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(360);
});

test('standalone cell study runs offline', async ({ page }) => {
  await page.goto(pathToFileURL(resolve('dist/cell-odyssey-lab.html')).href);
  await page.locator('#cell-arm').selectOption('refeed');
  await page.locator('#cell-run').click();
  await expect(page.locator('#cell-status')).toContainText('Separated at', { timeout: 20000 });
  await expect(page.locator('#cell-values')).toContainText('100.00%');
});

test('regulated spatial chemistry retains its CPU reference offline', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto(pathToFileURL(resolve('dist/cell-odyssey-lab.html')).href);
  // Exercise device unavailability deterministically, even with a hardware GPU.
  await page.evaluate(() => {
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) =>
      create(
        blob.type === 'text/javascript'
          ? new Blob(['Object.defineProperty(navigator,"gpu",{value:undefined});\n', blob], {
              type: blob.type,
            })
          : blob,
      );
  });
  await page.locator('#cell-model').selectOption('regulated');
  await page.locator('#cell-run').click();
  await expect(page.locator('#cell-status')).toContainText('Separated at', { timeout: 60000 });
  await expect(page.locator('#cell-fields .slice span')).toHaveCount(54);
  await expect(page.locator('#cell-population')).toContainText('CPU fallback');
  await page.locator('#cell-time').fill('16');
  await expect(page.locator('#cell-second')).toHaveText('80 s');
  await expect(page.locator('#cell-values')).toContainText('8.756');
  await expect(page.locator('#cell-values')).toContainText('3.194');
  await page.setViewportSize({ width: 360, height: 740 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(360);
  await page.locator('#cell-model').selectOption('reference');
  await expect(page.locator('#cell-result')).toBeHidden();
});

test('population exports verified fields and diagnoses unavailable devices', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/lab.html');
  await page.locator('#cell-model').selectOption('regulated');
  await page.locator('#cell-arm').selectOption('control');
  await page.locator('#cell-run').click();
  await expect(page.locator('#cell-status')).toContainText('Separated at', { timeout: 60000 });
  const pending = page.waitForEvent('download');
  await page.locator('#cell-export').click();
  const data = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
  expect(data.schema).toBe('vita.regulated.v1');
  expect(data.population.cells).toBe(1024);
  expect(data.lineage.cycles).toHaveLength(7);
  await page.locator('#cell-lineage summary').click();
  await expect(page.locator('#cell-lineage tbody tr')).toHaveCount(7);
  await expect(page.locator('#lineage-result')).toContainText('8 descendants');
  if (process.env.WEBGPU) expect(data.population.backend).toBe('webgpu');
  if (data.population.backend === 'webgpu')
    expect(data.population.max_scaled_difference).toBeLessThan(0.00008);
  else expect(data.recovery.detail).toMatch(/WebGPU|adapter/i);
  expect(data.terminal_cargo.length).toBeGreaterThan(0);
});

test.describe('Untrusted GPU readback', () => {
  test.use({ serviceWorkers: 'block' });
  test('a corrupt WebGPU voxel discards the entire batch and preserves the CPU report', async ({
    page,
  }) => {
    test.skip(!process.env.WEBGPU, 'Requires a WebGPU compute adapter.');
    await page.waitForTimeout(1900);
    await page.context().route('**/cell.worker.js', async (route) => {
      const response = await route.fetch();
      const body =
        `
      const mapped = GPUBuffer.prototype.getMappedRange;
      GPUBuffer.prototype.getMappedRange = function(...args) {
        const result = mapped.apply(this, args);
        new Float32Array(result)[0] = NaN;
        return result;
      };
    ` + (await response.text());
      await route.fulfill({ response, body });
    });
    await page.goto('/lab.html');
    await page.locator('#cell-model').selectOption('regulated');
    await page.locator('#cell-run').click();
    await expect(page.locator('#cell-population')).toContainText('PopulationTrial', {
      timeout: 30000,
    });
    const pending = page.waitForEvent('download');
    await page.locator('#cell-export').click();
    const report = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
    expect(report.population.backend).toBe('cpu');
    expect(report.population.max_scaled_difference).toBe(0);
    expect(report.recovery.code).toBe('PopulationTrial');
    expect(JSON.parse(report.recovery.detail)).toMatchObject({ cell: 0, voxel: 0, lane: 0 });
    expect(report.samples[16].atp_umol_per_current_g).toBeCloseTo(8.75637, 4);
  });
});

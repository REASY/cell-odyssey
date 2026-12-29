import { expect, test } from '@playwright/test';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

test.use({ offline: true, viewport: { width: 1180, height: 720 }, reducedMotion: 'reduce' });

async function cellReady(page) {
  await expect(page.locator('#cell')).toBeVisible({ timeout: 18_000 });
  await expect(page.locator('#loading')).toBeHidden({ timeout: 18_000 });
  const error = page.locator('#error');
  if (!process.env.WEBGPU && (await error.isVisible())) {
    // The chart study also works in headless browsers without a renderer.
    const unsupported = await page.evaluate(async () => {
      if (document.createElement('canvas').getContext('webgl2')) return false;
      return !(await navigator.gpu?.requestAdapter());
    });
    if (unsupported && /WebGL|WebGPU|render.*unavailable/i.test(await error.textContent())) {
      return false;
    }
  }
  await expect(error).toBeHidden();
  await expect(page.locator('#engine')).toHaveText(
    process.env.WEBGPU ? 'WebGPU' : /^(WebGPU|WebGL 2)$/,
    { timeout: 18_000 },
  );
  await expect(page.locator('#play')).toBeEnabled();
  return true;
}

async function checkScene(page) {
  // Inspect the composited center. A WebGPU canvas readback may see a new,
  // empty swapchain texture after presenting the frame.
  const { x, y, width, height } = await page.locator('#cell').boundingBox();
  const png = await page.screenshot({
    clip: { x: x + width * 0.3, y: y + height * 0.24, width: width * 0.4, height: height * 0.52 },
  });
  const colors = await page.evaluate(async (bytes) => {
    const image = await createImageBitmap(
      new Blob([Uint8Array.from(bytes)], { type: 'image/png' }),
    );
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.drawImage(image, 0, 0, 128, 128);
    image.close();
    const rgba = ctx.getImageData(0, 0, 128, 128).data;
    let warm = 0,
      blue = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      const r = rgba[i],
        g = rgba[i + 1],
        b = rgba[i + 2];
      if (r > 110 && r > g + 20 && r > b + 20) warm++;
      if (b > 105 && b > r + 25) blue++;
    }
    return { warm, blue };
  }, Array.from(png));
  expect(colors.warm).toBeGreaterThan(25);
  expect(colors.blue).toBeGreaterThan(100);
}

async function exerciseCell(page) {
  await expect(page.locator('#metrics')).toContainText('ATP');
  const ruler = page.locator('#scale b');
  const width = await ruler.getAttribute('style');
  await page.locator('#plus').click();
  await expect.poll(() => ruler.getAttribute('style')).not.toBe(width);
  await checkScene(page);

  // A seek waits for the requested regulated sample even on a slow worker.
  await page.locator('#seek').press('ArrowRight');
  await expect(page.locator('#now')).toHaveText('1 s', { timeout: 10_000 });
  await page.locator('[data-mode=cycle]').click();
  await expect(page.locator('#now')).toHaveText('0 min', { timeout: 10000 });
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('1 min');
  await expect(page.locator('#error')).toBeHidden();
}

async function isolated(page, name, run) {
  test.setTimeout(75_000);
  const folder = await mkdtemp(join(tmpdir(), 'cell-odyssey offline '));
  const file = join(folder, 'renamed offline copy.html');
  const url = pathToFileURL(file).href;
  const external = new Set();
  // Offline mode blocks HTTP. Also catch attempts to open sibling files.
  page.context().on('request', (request) => {
    const resource = request.url().split('#')[0];
    if (/^(file|https?):/.test(resource) && resource !== url) external.add(resource);
  });
  try {
    await copyFile(new URL('../dist/' + name, import.meta.url), file);
    if (process.env.WEBGPU) await page.waitForTimeout(1700); // Cold headless Vulkan discovery.
    await page.goto(url);
    await run(url);
    expect([...external]).toEqual([]);
    expect((await page.pageErrors()).map((e) => e.message)).toEqual([]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

test('portable menu works before the stills, renderer and simulator arrive', async ({ page }) => {
  const html = await readFile(new URL('../dist/cell-odyssey.html', import.meta.url), 'utf8');
  const end = html.indexOf('</script>');
  expect(end).toBeGreaterThan(0);
  const prefix = html.slice(0, end + '</script>'.length);
  expect(prefix).not.toContain('data:image/webp');
  expect(prefix).not.toContain('VITA_WASM');
  await page.setContent(prefix);
  await expect(page.locator('[data-scene=cell]')).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-scene=metabolism]')).toHaveAttribute('aria-current', 'true');
  expect(page.workers()).toHaveLength(0);
  expect(await page.pageErrors()).toEqual([]);
});

test('offline main HTML runs four scenes without the chart lab or tracer worker', async ({
  page,
}) => {
  const html = await readFile(new URL('../dist/cell-odyssey.html', import.meta.url), 'utf8');
  expect(
    /id="view-(lab|diffusion)"|Research Lab|tracer-guide|field[.]worker[.]js|"worker.js":/.test(
      html,
    ),
  ).toBe(false);
  await isolated(page, 'cell-odyssey.html', async (url) => {
    await expect(page.locator('nav [data-scene]')).toHaveCount(4);
    await expect(page.locator('#still')).toHaveJSProperty('complete', true);
    await page.locator('nav [data-scene=cell]').click();
    const rendering = await cellReady(page);
    if (!rendering) return;
    await exerciseCell(page);
    await page.locator('[data-mode=metabolism]').click();
    await expect(page.locator('#metrics')).toContainText('ATP', { timeout: 15000 });
    await page.locator('[data-mode=cell]').click();
    await expect(page.locator('#cell-state')).toBeVisible({ timeout: 15000 });
    await page.getByRole('link', { name: 'Molecular cinema' }).click();
    await expect(page).toHaveURL(url + '#cinema?arm=interruption&t=0');
    await expect(page.locator('#film')).toBeVisible();
    await expect(page.locator('#motion-value')).toContainText('0.0 s · ATP', { timeout: 18000 });
    await expect(page.locator('#save')).toBeEnabled({ timeout: 18000 });
    await page.locator('[data-scene=synthesis]').click();
    await expect(page.locator('h1')).toHaveText('ATP synthesis');
    await page.goto(url + '#illustration?scene=replication');
    await expect(page.locator('#loading')).toBeHidden({ timeout: 18000 });
    await expect(page.locator('h1')).toHaveText('DNA unwinding');
    await expect(page.locator('#motion-model')).toHaveValue('');
    await page.locator('#backbone').click();
    await expect(page.locator('#backbone')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#error')).toBeHidden();
  });
});

test('portable Cinema can load all seven chapters after the preview data split', async ({
  page,
}) => {
  test.setTimeout(90000);
  await isolated(page, 'cell-odyssey.html', async (url) => {
    await page.goto(url + '#illustration?scene=synthesis');
    await expect(page.locator('#film')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#loading')).toBeHidden({ timeout: 20000 });
    if (!process.env.WEBGPU && (await page.locator('#error').isVisible())) {
      const unavailable = await page.evaluate(
        async () =>
          !document.createElement('canvas').getContext('webgl2') &&
          !(await navigator.gpu?.requestAdapter()),
      );
      test.skip(unavailable, 'No graphics API');
    }
    await expect(page.locator('#error')).toBeHidden();
    const chapters = page.locator('#chapters [data-scene]');
    await expect(chapters).toHaveCount(7);
    for (const chapter of await chapters.all()) {
      await chapter.click();
      await expect(chapter).toHaveAttribute('aria-pressed', 'true');
      await page.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
      });
      await expect(page.locator('#error')).toBeHidden();
    }
  });
});

test('offline lab HTML can export, restore and run diffusion without the main file', async ({
  page,
}) => {
  const html = await readFile(new URL('../dist/cell-odyssey-lab.html', import.meta.url), 'utf8');
  expect(/id="view-(home|explorer|cinema)"|metabolism[.]worker[.]js/.test(html)).toBe(false);
  await isolated(page, 'cell-odyssey-lab.html', async (url) => {
    await expect(page.locator('#status')).toHaveText('Ready', { timeout: 15_000 });
    await expect(page.locator('#verification')).toContainText('passed');
    await page.locator('#step').click();
    await expect(page.locator('#time')).toHaveText('1');
    const download = page.waitForEvent('download');
    await page.locator('#export').click();
    const report = JSON.parse(await readFile(await (await download).path(), 'utf8'));
    expect(report.records.map((r) => [r.control.seconds, r.interruption.seconds])).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(report.observations[0].atp).toBeCloseTo(8.233, 8);
    await page.locator('#save').click();
    await expect(page.locator('#message')).toContainText('saved');
    await page.reload();
    await expect(page.locator('#status')).toHaveText('Ready');
    await expect(page.locator('#time')).toHaveText('0');
    await page.locator('#restore').click();
    await expect(page.locator('#time')).toHaveText('1');
    await expect(page.locator('#failure')).toBeHidden();

    await page.locator('.lab-nav a').click();
    await expect(page).toHaveURL(url + '#diffusion');
    const rendering = await cellReady(page);
    if (rendering) {
      await expect(page.locator('#now')).toHaveText('0.00 s');
      if (process.env.WEBGPU) await expect(page.locator('#end')).toHaveText('WebGPU');
      await page.locator('#next').click();
      await expect(page.locator('#now')).toHaveText('0.01 s');
      await expect(page.locator('#tracer-guide')).toBeVisible();
    }
    await page.locator('.lab-nav a').click();
    await expect(page).toHaveURL(url + '#lab');
    await expect(page.locator('#status')).toHaveText('Ready', { timeout: 15000 });
    await page.locator('#restore').click();
    await expect(page.locator('#time')).toHaveText('1');
  });
});

test('offline About & Science shares the Cinema still and opens the illustrated rotor', async ({
  page,
}) => {
  await isolated(page, 'cell-odyssey.html', async (url) => {
    await page.locator('.science').click();
    await expect(page).toHaveURL(url + '#about');
    await expect(page.getByRole('heading', { name: 'About & Science' })).toBeVisible();
    await page.locator('#rotor').evaluate((img) => img.decode());
    expect(page.workers()).toHaveLength(0);
    await page.getByRole('link', { name: 'Watch ATP synthase' }).click();
    await expect(page).toHaveURL(url + '#illustration?scene=synthesis');
    await expect(page.locator('#film')).toBeVisible();
    await expect(page.locator('h1')).toHaveText('ATP synthesis');
    await page.locator('a.brand').click();
    await expect(page.locator('nav [data-scene=cinema]')).toHaveAttribute('aria-current', 'true');
  });
});

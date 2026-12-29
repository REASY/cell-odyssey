import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1180, height: 720 }, reducedMotion: 'reduce' });

async function openCell(page, path = '/#metabolism') {
  if (process.env.WEBGPU) await page.waitForTimeout(1700); // Cold headless Vulkan discovery.
  await page.goto(path);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 18_000 });
  if (!process.env.WEBGPU && (await page.locator('#error').isVisible())) {
    // Some headless builds lack both rendering APIs. Never skip a shader,
    // Wasm or runtime failure on a browser with a usable rendering context.
    const unsupported = await page.evaluate(async () => {
      if (document.createElement('canvas').getContext('webgl2')) return false;
      return !(await navigator.gpu?.requestAdapter());
    });
    const message = await page.locator('#error').textContent();
    test.skip(unsupported && /WebGL|WebGPU|render.*unavailable/i.test(message), message);
  }
  await expect(page.locator('#error')).toBeHidden();
  await expect(page.locator('#engine')).toHaveText(
    process.env.WEBGPU ? 'WebGPU' : /^(WebGPU|WebGL 2)$/,
  );
  await expect(page.locator('#play')).toBeEnabled();
  await expect(page.locator('#metrics')).toContainText(
    path.endsWith('#diffusion') ? 'Free tracer' : 'ATP',
  );
}

test.afterEach(async ({ page }, info) => {
  if (info.status !== 'passed') return;
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([]);
  await expect(page.locator('#error')).toBeHidden();
});

async function diagnostics(page) {
  await page.locator('#about').click();
  await expect(page.locator('#about-models')).toBeVisible();
  const values = JSON.parse(await page.locator('#diagnostics').textContent());
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  expect(values.lastFailure).toBeUndefined();
  return values;
}

async function seek(page, time, unit = 's') {
  // Wait for the requested sample even while the worker is filling the archive.
  await page.locator('#seek').evaluate((slider, t) => {
    slider.value = String(t);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }, time);
  await expect(page.locator('#now')).toHaveText(time + ' ' + unit, { timeout: 10_000 });
}

test('Metabolism pauses, steps past feed restart and replays traffic on backward seek', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openCell(page, '/#m9');
  await expect(page.getByRole('button', { name: 'Metabolism', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('#evidence')).toContainText('Metabolism');
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Pause');
  await page.locator('#play').click();
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play');
  await page.locator('[data-structure="vesicles"] .pick').click();
  await expect(page.locator('#chosen')).toHaveText('Vesicles');
  await seek(page, 119);
  await expect(page.locator('#event')).toContainText('Feed off');
  const first = await page.locator('#metrics b').allTextContents();
  expect(Number(first.at(-1))).toBeGreaterThan(0);
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('120 s');
  await expect(page.locator('#event')).toHaveText('Feed resumed');
  const restart = await diagnostics(page);
  expect(restart).toMatchObject({
    mode: 'metabolism',
    hypothesis: 'r1-f1-lower-v1',
    arm: 'interruption',
    seconds: 120,
    restart: true,
  });
  await seek(page, 10);
  await seek(page, 119);
  await expect(page.locator('#metrics b')).toHaveText(first);
  await page.locator('#scenario').selectOption('control');
  await expect(page.locator('#now')).toHaveText('0 s');
  await expect(page.locator('#event')).toHaveText('Steady feed');
  await seek(page, 120);
  expect(await diagnostics(page)).toMatchObject({ arm: 'control', seconds: 120, restart: false });
});

test('M13 lists the 61 compiled reactions and follows signed G00 at the inspected second', async ({
  page,
}) => {
  await openCell(page);
  await page.locator('#activity').click();
  const entries = page.locator('#rates [data-reaction]');
  const search = page.locator('#search');
  await expect(page.locator('#result-count')).toHaveText('61 of 61');
  await expect(entries).toHaveCount(61);
  const ids = await entries.evaluateAll((rows) => rows.map((row) => row.dataset.reaction));
  expect(new Set(ids).size).toBe(61);
  const flow = page.locator('#leaders [data-flow]');
  await expect(flow).toHaveAttribute('data-flow', 'W05');
  await expect(flow.locator('[data-side="consumed"] text')).toHaveText([
    '3 ADP.m',
    '10 H.c',
    '3 Pi.m',
  ]);
  await expect(flow.locator('[data-side="produced"] text')).toHaveText([
    '3 ATP.m',
    '7 H.m',
    '3 W.m',
  ]);
  await search.fill('N07');
  await page.locator('[data-reaction="N07"]').click();
  await expect(flow).toHaveAttribute('data-flow', 'N07');
  await expect(flow.locator('[data-particle]')).toHaveCount(0);
  await expect(page.locator('#direction')).toHaveText('At stall');
  await search.fill('ADP.c');
  await page.locator('[data-reaction="R01"]').click();
  await expect(page.locator('#direction')).toHaveText('Reverse');
  await expect(page.locator('#net')).toHaveText(/^-/);
  await expect(flow.locator('[data-side="consumed"] text')).toHaveText(['AMP.c', 'ATP.c']);
  await expect(flow.locator('[data-side="produced"] text')).toHaveText(['2 ADP.c']);
  await search.fill('  hXt  ');
  await expect(page.locator('#result-count')).toHaveText('1 of 61');
  const g00 = page.locator('[data-reaction="G00"]');
  await g00.click();
  await expect(g00).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#r-info')).toContainText('G00');
  await expect(page.locator('#equation')).toHaveText(/Glc\.e.*Glc\.c/);
  await expect(page.locator('#r-rate')).toContainText('µmol/(g·s)');
  await expect(flow.locator('[data-side="consumed"] text')).toHaveText(['Glc.e']);
  await expect(flow.locator('[data-side="produced"] text')).toHaveText(['Glc.c']);
  const particle = flow.locator('[data-particle]').first();
  const atStart = await particle.getAttribute('cx');
  for (const second of [0, 10]) {
    if (second) await seek(page, second);
    const sample = await diagnostics(page);
    expect(sample.seconds).toBe(second);
    const rate = sample.glucose_uptake_umol_g_s;
    expect(rate).toBeGreaterThan(0);
    await expect(page.locator('#net')).toHaveText('+' + rate.toFixed(5));
    await expect(page.locator('#direction')).toHaveText('Forward');
  }
  await expect(particle).not.toHaveAttribute('cx', atStart);
  await search.fill('no such reaction');
  await expect(page.locator('#result-count')).toHaveText('0 of 61');
  await search.clear();
  await expect(page.locator('#result-count')).toHaveText('61 of 61');
  await page.locator('#back').click();
  await expect(page.locator('#reaction-panel')).toBeHidden();
  await expect(flow).toHaveCount(0);
  await expect(page.locator('#now')).toHaveText('10 s');
});

async function visibleScene(page) {
  // Inspect the presented scene, excluding the HTML controls and labels.
  // A fresh swapchain texture read directly from a canvas can be blank.
  const { x, y, width, height } = await page.locator('#cell').boundingBox();
  const png = await page.screenshot({
    clip: {
      x: x + width * 0.3,
      y: y + height * 0.24,
      width: width * 0.4,
      height: height * 0.52,
    },
  });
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
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let blue = 0,
      warm = 0,
      violet = 0,
      green = 0,
      gray = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2];
      if (g > 112 && g > r + 20 && g > b + 20) green++;
      if (b > 105 && b > r + 25) blue++;
      // Both stains have a strong red component. Separate orange from violet by blue.
      if (r > 110 && r > g + 20 && r > b + 20) warm++;
      if (b > 145 && b > g + 30 && r > g + 20) violet++;
      if (r > 65 && Math.max(r, g, b) - Math.min(r, g, b) < 5) gray++;
    }
    return { blue, warm, violet, green, gray };
  }, Array.from(png));
}

test('whole-cell protein layers follow their parent visibility and restore on replay', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Compare the composited canvas on both Chromium backends.');
  await openCell(page);
  await page.locator('#labels').click();
  const whole = await visibleScene(page);
  expect(whole.violet).toBeGreaterThan(500);
  // Hiding the envelope of the nucleus must also remove its pore complexes,
  // chromatin, and the warm pulses travelling through the pores.
  const eye = page.locator('[data-structure=nucleus] .eye');
  await eye.click();
  await expect.poll(async () => (await visibleScene(page)).violet).toBeLessThan(whole.violet * 0.6);
  await eye.click();
  await expect
    .poll(async () => (await visibleScene(page)).violet)
    .toBeGreaterThan(whole.violet * 0.95);
  await seek(page, 7);
  await seek(page, 0);
  await expect
    .poll(async () => {
      const restored = await visibleScene(page);
      return Math.abs(restored.violet - whole.violet) / whole.violet;
    })
    .toBeLessThan(0.02);
  await expect(page.locator('#now')).toHaveText('0 s');
});

test('rendered scene responds to pointer orbit, zoom, clipping and opacity', async ({
  page,
  browserName,
}) => {
  await openCell(page);
  const tags = page.locator('#tags button:visible');
  await expect(tags.first()).toBeVisible();
  const leaders = page.locator('#leaders');
  const original = await leaders.innerHTML();
  const box = await page.locator('#cell').boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 78, y + 24, { steps: 3 });
  await page.mouse.up();
  await expect.poll(() => leaders.innerHTML()).not.toBe(original);
  const ruler = page.locator('#scale b');
  const width = await ruler.getAttribute('style');
  await page.locator('#plus').click();
  await expect.poll(() => ruler.getAttribute('style')).not.toBe(width);
  await page.locator('#cell').press('Home');
  await expect.poll(() => ruler.getAttribute('style')).toBe(width);
  await page.locator('#labels').click();
  await expect(tags).toHaveCount(0);
  await expect(page.locator('#leaders circle')).toHaveCount(0);
  if (browserName === 'chromium') {
    const pixels = await visibleScene(page);
    expect(pixels.blue).toBeGreaterThan(1000);
    expect(pixels.warm).toBeGreaterThan(100);
  }
  await page.locator('#labels').click();
  await expect(tags.first()).toBeVisible();
  await page.locator('#slice').click();
  await page.locator('#depth').press('Home');
  await expect(page.locator('#depth')).toHaveValue('-2.1');
  await expect(tags).toHaveCount(0);
  await page.locator('#opacity').click();
  await page.locator('#alpha').press('End');
  await expect(page.locator('#alpha')).toHaveValue('100');
  await page.locator('#slice').click();
  await expect(tags.first()).toBeVisible();
  await expect(page.locator('#cutRow')).toBeHidden();
  await expect(page.locator('#alpha')).toBeVisible();
  await page.locator('#opacity').click();
  await expect(page.locator('#settings')).toBeHidden();
  await expect(page.locator('#now')).toHaveText('0 s');
});

test('structure changes at fixed resolution without changing cell state', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Compare the presented canvas on both Chromium backends.');
  await openCell(page);
  await page.locator('#quality').click();
  await page.locator('#limit-resolution').check();
  const still = await page.locator('#still-size').textContent();
  const frame = async (preset) => {
    await page.locator('[data-quality=' + preset + ']').click();
    await expect(page.locator('#still-size')).toHaveText(still);
    await page.keyboard.press('Escape');
    await expect
      .poll(() =>
        page
          .locator('#cell')
          .evaluate((c) => c.width === c.clientWidth && c.height === c.clientHeight),
      )
      .toBe(true);
    const stats = await visibleScene(page);
    await page.locator('#quality').click();
    return stats;
  };
  const eco = await frame('eco');
  const high = await frame('high');
  const ultra = await frame('ultra');
  expect(eco).not.toEqual(high);
  expect(ultra).not.toEqual(high);
  expect(await frame('eco')).toEqual(eco);
  expect(await frame('ultra')).toEqual(ultra);
  await expect(page.locator('#now')).toHaveText('0 s');
  await page.keyboard.press('Escape');
  await page.locator('#sem').click();
  await page.locator('#quality').click();
  await expect(page.locator('#detail-description')).toContainText('SEM');
  await page.setViewportSize({ width: 520, height: 320 });
  await expect(page.locator('#quality-panel')).toBeInViewport({ ratio: 1 });
  await page.locator('#limit-resolution').uncheck();
  await expect(page.locator('#limit-resolution')).not.toBeChecked();
});

test('quality changes and a tiled PNG preserve the live camera and paused frame', async ({
  page,
  browserName,
}) => {
  test.skip(!process.env.WEBGPU || browserName !== 'chromium', 'Opt-in Chrome WebGPU check');
  await page.setViewportSize({ width: 1440, height: 900 });
  await openCell(page);
  await page.locator('#expand').click();
  await page.locator('#quality').click();
  const canvas = page.locator('#cell');
  const size = () => canvas.evaluate((el) => [el.width, el.height]);
  await expect(page.locator('#live-size')).toHaveText('1944 × 1215');
  await page.locator('[data-quality=eco]').click();
  await expect.poll(size).toEqual([1440, 900]);
  await page.locator('[data-quality=ultra]').click();
  await expect.poll(size).toEqual([3240, 2025]);
  await expect(page.locator('#still-size')).toHaveText('7680 × 4800');
  const initial = await visibleScene(page);
  const download = page.waitForEvent('download');
  await page.locator('#save-cell').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('cell-odyssey-cell.png');
  const path = await file.path();
  const image = await readFile(path);
  expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([7680, 4800]);
  // Decode the actual file. A cached postprocessing pass can repeat tile
  // zero throughout the image while still producing a correctly sized, nonempty PNG.
  await page.route('**/capture.png', (route) => route.fulfill({ path, contentType: 'image/png' }));
  const means = await page.evaluate(async () => {
    const img = await createImageBitmap(await (await fetch('/capture.png')).blob());
    const thumb = document.createElement('canvas');
    thumb.width = 300;
    thumb.height = 200;
    const ctx = thumb.getContext('2d');
    ctx.drawImage(img, 0, 0, 300, 200);
    img.close();
    return Array.from({ length: 6 }, (_, i) => {
      const pixels = ctx.getImageData((i % 3) * 100, Math.floor(i / 3) * 100, 100, 100).data;
      let sum = 0;
      for (let k = 0; k < pixels.length; k += 4) sum += pixels[k] + pixels[k + 1] + pixels[k + 2];
      return sum / 30000;
    });
  });
  expect(Math.min(...means)).toBeGreaterThan(10);
  expect(means[1]).toBeGreaterThan(means[0] + 20);
  expect(means[4]).toBeGreaterThan(means[5] + 20);
  await expect.poll(size).toEqual([3240, 2025]);
  await expect.poll(() => visibleScene(page)).toEqual(initial);

  await page.locator('#save-cell').click();
  await page.locator('#cancel-export').click();
  await expect(page.locator('#exporting')).toBeHidden();
  await expect(page.locator('#capture-error')).toBeHidden();
  await expect.poll(() => visibleScene(page)).toEqual(initial);

  // Interrupt the first copy after the camera has moved to a sub-frustum.
  await page.evaluate(() => {
    const copy = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas.width === 7680) {
        CanvasRenderingContext2D.prototype.drawImage = copy;
        throw new Error('Copy interrupted');
      }
      return copy.apply(this, args);
    };
  });
  await page.locator('#save-cell').click();
  await expect(page.locator('#capture-error')).toContainText('Copy interrupted');
  await expect.poll(size).toEqual([3240, 2025]);
  await expect.poll(() => visibleScene(page)).toEqual(initial);
  await page.keyboard.press('Escape');
  await expect(page.locator('#quality-panel')).toBeHidden();
  await expect(page.locator('#expand')).toHaveAttribute('aria-pressed', 'true');
});

test('WebGPU scene resizes, orbits and survives display device loss on the same M9 run', async ({
  page,
  browserName,
}) => {
  test.skip(!process.env.WEBGPU || browserName !== 'chromium', 'Opt-in Chrome WebGPU check');
  await page.addInitScript(() => {
    // This hook lives only in the page. Workers own their own devices.
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...args) {
      const device = await request.apply(this, args);
      GPUAdapter.prototype.requestDevice = request;
      window.destroyDisplayDevice = async () => {
        device.destroy();
        await device.lost;
      };
      return device;
    };
  });
  await openCell(page);
  await page.locator('#labels').click();
  const cell = page.locator('#cell');
  const checkScene = async () => {
    await expect
      .poll(async () => {
        const { blue, warm } = await visibleScene(page);
        return blue > 150 && warm > 8;
      })
      .toBe(true);
  };
  for (const [width, height] of [
    [390, 844],
    [1180, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        cell.evaluate(
          (el) =>
            el.width === Math.floor(el.clientWidth * 1.35) &&
            el.height === Math.floor(el.clientHeight * 1.35),
        ),
      )
      .toBe(true);
    await checkScene();
  }
  const original = await visibleScene(page);
  await cell.press('ArrowLeft');
  await expect.poll(() => visibleScene(page)).not.toEqual(original);
  await checkScene();
  await seek(page, 119);
  const before = await diagnostics(page);
  expect(before.rendering).toBe('WebGPU');
  await page.evaluate(() => window.destroyDisplayDevice());
  await expect(page.locator('#engine')).toHaveText('WebGL 2', { timeout: 10_000 });
  await checkScene();
  expect(await diagnostics(page)).toMatchObject({
    rendering: 'WebGL 2',
    mode: 'metabolism',
    arm: 'interruption',
    seconds: 119,
    atp: before.atp,
  });
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('120 s');
  await expect(page.locator('#event')).toHaveText('Feed resumed');
  await page.locator('#play').click();
  await expect(page.locator('#now')).not.toHaveText('120 s');
  await page.locator('#play').click();
});

test('reduced motion starts paused, structure visibility, inspection and the mobile drawer', async ({
  page,
}) => {
  await openCell(page);
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play');
  const nucleus = page.locator('[data-part="nucleus"]');
  await nucleus.click();
  await expect(page.locator('#chosen')).toHaveText('Nucleus');
  const row = page.locator('[data-structure="nucleus"]');
  await expect(row).toHaveAttribute('aria-current', 'true');
  await row.locator('.eye').click();
  await expect(nucleus).toBeHidden();
  await expect(row.locator('.eye')).toHaveAttribute('aria-label', 'Show Nucleus');
  await page.locator('#show-all').click();
  await expect(nucleus).toBeVisible();
  await page.locator('#expand').click();
  await expect(page.locator('aside')).toBeHidden();
  await expect(page.locator('#controls')).toBeHidden();
  await expect(page.locator('#tags button:visible')).toHaveCount(0);
  await expect(page.locator('#cell')).toHaveCSS('height', '720px');
  await expect(page.locator('#fps')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('aside')).toBeVisible();
  await expect(page.locator('#controls')).toBeVisible();
  await expect(nucleus).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#fps')).toBeInViewport({ ratio: 1 });
  const drawer = page.locator('#drawer');
  await expect(page.locator('aside')).toBeHidden();
  await drawer.click();
  await expect(drawer).toHaveAttribute('aria-expanded', 'true');
  await page.locator('[data-structure="vacuole"] .pick').click();
  await expect(page.locator('#chosen')).toHaveText('Vacuole');
  await page.locator('#focus').click();
  await expect(drawer).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('aside')).toBeHidden();
  await page.locator('#home').click();
  await expect(page.locator('#now')).toHaveText('0 s');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('1 s');
});

test('FPS follows camera motion while the simulation stays paused', async ({ page }) => {
  await openCell(page);
  const fps = page.locator('#fps');
  // A single zoom stops immediately. Auto-rotation coasts for many draws
  // after it is disabled, especially on software WebGL.
  await expect(fps).toHaveText('0 FPS');
  await page.locator('#plus').click();
  await expect(fps).toHaveText(/^[1-9]\d* FPS$/);
  await expect(fps).toHaveText('0 FPS');
  await expect(page.locator('#now')).toHaveText('0 s');
});

test('fluorescence follows the selected structure without advancing the model', async ({
  page,
  browserName,
}) => {
  await openCell(page);
  const stain = page.locator('#stain');
  await stain.click();
  await expect(stain).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#labels').click();
  if (browserName === 'chromium')
    await expect
      .poll(async () => {
        const { warm, violet } = await visibleScene(page);
        return warm > 1000 && warm > 2 * violet;
      })
      .toBe(true);
  await page.locator('[data-structure=nucleus] .pick').click();
  await expect(page.locator('#chosen')).toHaveText('Nucleus');
  if (browserName === 'chromium')
    await expect
      .poll(async () => {
        const { warm, violet } = await visibleScene(page);
        return violet > 1000 && violet > 2 * warm;
      })
      .toBe(true);
  await expect(page.locator('#now')).toHaveText('0 s');
  await page.locator('[data-mode=cycle]').click();
  await expect(stain).toBeVisible();
  await page.locator('[data-mode=metabolism]').click();
  await expect(stain).toBeVisible();
  await stain.click();
  await expect(stain).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#play')).toBeEnabled();
});

test('cell cycle has independent minute steps, environment changes and reset', async ({ page }) => {
  await openCell(page);
  await page.locator('[data-mode="cycle"]').click();
  await expect(page.locator('#now')).toHaveText('0 min');
  await expect(page.locator('#seek')).toBeHidden();
  await expect(page.locator('#chosen')).toHaveText('Bud');
  const initial = await diagnostics(page);
  expect(initial).toMatchObject({ mode: 'cycle', minutes: 0, mass_error: 0 });
  await page.locator('#scenario').selectOption('starved');
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('1 min');
  const starved = await diagnostics(page);
  expect(starved).toMatchObject({ environment: 'starved', imported_mass: 0, mass_error: 0 });
  expect(starved.reserve).toBeLessThan(initial.reserve);
  await page.locator('#scenario').selectOption('rich');
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('2 min');
  const recovered = await diagnostics(page);
  expect(recovered.imported_mass).toBeGreaterThan(0);
  expect(recovered.progress).toBeGreaterThan(starved.progress);
  await page.locator('#restart').click();
  await expect(page.locator('#now')).toHaveText('0 min');
  expect(await diagnostics(page)).toMatchObject({
    reserve: initial.reserve,
    progress: 0,
    imported_mass: 0,
  });
  await page.locator('[data-mode="metabolism"]').click();
  await expect(page.locator('#now')).toHaveText('0 s');
  await expect(page.locator('#seek')).toBeVisible();
});

test('Cell cycle moves the nucleus and bud between minutes and holds the paused pose', async ({
  page,
}) => {
  await openCell(page);
  await page.locator('[data-mode="cycle"]').click();
  await expect(page.locator('#now')).toHaveText('0 min');
  await page.locator('#speed').selectOption('0.5');
  await page.evaluate(() => {
    for (let i = 0; i < 51; i++) document.getElementById('next').click();
  });
  await expect(page.locator('#now')).toHaveText('51 min');
  const { before, moving, paused } = await page.evaluate(async () => {
    const x = (part) =>
      Number(document.querySelector(`#leaders [data-anchor="${part}"]`).getAttribute('cx'));
    const pose = () => ({
      bud: x('bud'),
      nucleus: x('nucleus'),
      progress: document.getElementById('progress').value,
      clock: document.getElementById('now').textContent,
    });
    const play = document.getElementById('play');
    const before = pose();
    play.click();
    for (let i = 0; i < 20 && before.progress === pose().progress; i++)
      await new Promise(requestAnimationFrame);
    play.click();
    const moving = pose();
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    return { before, moving, paused: pose() };
  });
  expect(moving.clock).toBe('51 min');
  expect(moving.progress).toBeGreaterThan(before.progress);
  expect(moving.nucleus).not.toBe(before.nucleus);
  expect(moving.bud).not.toBe(before.bud);
  expect(paused).toEqual(moving);
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('52 min');
  expect((await diagnostics(page)).progress).toBeGreaterThan(paused.progress);
});

test('M17 stops at division in rich medium and death under starvation at 30×', async ({ page }) => {
  await openCell(page);
  await page.locator('[data-mode="cycle"]').click();
  await expect(page.locator('#now')).toHaveText('0 min');
  for (const [environment, minutes, phase] of [
    ['rich', 74, 'divided'],
    ['starved', 35, 'dead'],
  ]) {
    await page.locator('#scenario').selectOption(environment);
    await page.locator('#speed').selectOption('30');
    await page.locator('#play').click();
    await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Replay', {
      timeout: 14_000,
    });
    await expect(page.locator('#next')).toBeDisabled();
    await expect(page.locator('#now')).toHaveText(minutes + ' min');
    await expect(page.locator('#event')).toHaveText(phase === 'divided' ? 'Divided' : 'Dead');
    const last = await diagnostics(page);
    expect(last).toMatchObject({ environment, minutes, phase, mass_error: 0 });
    if (phase === 'divided') expect(last).toMatchObject({ progress: 1, separation: 1 });
    else expect(last).toMatchObject({ reserve: 0, damage: 1 });
    await page.locator('#restart').click();
    await expect(page.locator('#now')).toHaveText('0 min');
    await expect(page.locator('#next')).toBeEnabled();
  }
});

test('diffusion applies transport and processing switches to accepted tracer steps', async ({
  page,
}) => {
  await openCell(page, '/lab.html#diffusion');
  await expect(
    page.locator(
      '#tour, #lenses, #surface-caption, [data-mode], [data-structure=lipids], [data-structure=peroxisomes]',
    ),
  ).toHaveCount(0);
  await expect(page.locator('#now')).toHaveText('0.00 s', { timeout: 10_000 });
  await expect(page.locator('#structures .item:visible')).toHaveCount(3);
  const channel = page.locator('#channel');
  const probe = page.locator('#probe');
  const local = page.locator('#probe-values b');
  await expect(channel).toHaveValue('mixed');
  await expect(probe).toHaveValue('inlet');
  await expect(local).toHaveCount(3);
  const inlet = await local.allTextContents();
  const product = page.locator('[data-tracer="product"]');
  const exchange = page.locator('#leaders [data-exchange]');
  const siteA = page.locator('[data-probe="near"]');
  await expect(page.locator('#tracer-guide')).toBeVisible();
  await expect(siteA).toContainText('0% full');
  await expect(exchange).toHaveAttribute('data-exchange', 'in');
  await siteA.click();
  await expect(probe).toHaveValue('near');
  await page.locator('[data-probe="inlet"]').click();
  await expect(probe).toHaveValue('inlet');
  await product.click();
  await expect(product).toHaveAttribute('aria-pressed', 'true');
  await expect(channel).toHaveValue('product');
  await product.click();
  await expect(channel).toHaveValue('mixed');
  await channel.selectOption('substrate');
  await probe.selectOption('far');
  await expect(local.first()).not.toHaveText(inlet[0]);
  const far = await local.allTextContents();
  expect(parseFloat(far[0])).toBeLessThan(parseFloat(inlet[0]));
  await channel.selectOption('product');
  await expect(channel).toHaveValue('product');
  await expect(local).toHaveText(far);
  await probe.selectOption('inlet');
  await expect(local).toHaveText(inlet);
  await expect(page.locator('#now')).toHaveText('0.00 s');
  await page.locator('#scenario').selectOption('low');
  await expect(exchange).toHaveAttribute('data-exchange', 'out');
  await page.locator('#transport').uncheck();
  await expect(exchange).toHaveCount(0);
  await page.locator('#processing').uncheck();
  await expect(page.locator('#conversion')).toHaveText('×');
  await expect(page.locator('#tracer-story')).toContainText('Turn on Processing');
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('0.01 s');
  await channel.selectOption('bound');
  await probe.selectOption('far');
  await expect.poll(async () => parseFloat(await local.nth(1).textContent())).toBeGreaterThan(0);
  const closed = await diagnostics(page);
  expect(closed).toMatchObject({ mode: 'diffusion', netIn: 0, product: 0 });
  expect(closed.bound).toBeGreaterThan(0);
  if (process.env.WEBGPU) expect(closed.compute).toBe('webgpu');
  await page.locator('#transport').check();
  await page.locator('#processing').check();
  await page.locator('#scenario').selectOption('high');
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('0.02 s');
  const open = await diagnostics(page);
  expect(open.netIn).toBeGreaterThan(0);
  expect(open.product).toBeGreaterThan(0);
  expect(Math.abs(open.residual)).toBeLessThan(0.001);
  await expect(siteA).toHaveText(/Site A · [1-9]\d*% full/);
  await page.locator('#labels').click();
  await expect(page.locator('#tracer-sites')).toBeHidden();
  await page.locator('#labels').click();
  await page.locator('#restart').click();
  await expect(page.locator('#now')).toHaveText('0.00 s');
  expect(await diagnostics(page)).toMatchObject({ netIn: 0, product: 0, bound: 0 });
  await expect(siteA).toContainText('0% full');
  await page.locator('.lab-nav a').click();
  await expect(page.locator('#status')).toHaveText('Ready', { timeout: 15000 });
  await expect(page.locator('#tracer-guide')).toHaveCount(0);
});

test('M13 rejects a malformed rate vector before publishing either arm', async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      constructor(url, opts) {
        super(url, opts);
        if (String(url).endsWith('/metabolism.worker.js')) {
          this.addEventListener('message', (e) => {
            if (e.data.reply?.sequence === 2) e.data.rates[0].control[0] = NaN;
          });
        }
      }
    };
  });
  if (process.env.WEBGPU) await page.waitForTimeout(1700);
  await page.goto('/#m9');
  const error = page.locator('#error');
  await expect(error).toBeVisible({ timeout: 18000 });
  if (
    !process.env.WEBGPU &&
    (await page.evaluate(
      async () =>
        !document.createElement('canvas').getContext('webgl2') &&
        !(await navigator.gpu?.requestAdapter()),
    ))
  )
    test.skip(true, 'No graphics context');
  await expect(error).toContainText('M9ProjectionFailure');
  await expect(error).toContainText('M9 request 2 · last accepted second 0');
  await expect(error).toContainText('Invalid signed reaction rates');
  for (const id of ['play', 'next', 'seek']) await expect(page.locator('#' + id)).toBeDisabled();
  await page.locator('#about').click();
  const detail = JSON.parse(await page.locator('#diagnostics').textContent());
  expect(detail).toMatchObject({ mode: 'metabolism', seconds: 0, arm: 'interruption' });
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('[data-mode="cycle"]').click();
  await expect(page.locator('#now')).toHaveText('0 min');
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('1 min');
});

test('SEM hides internal labels, keeps M9 stepping and excludes fluorescence', async ({
  page,
  browserName,
}) => {
  await openCell(page);
  const sem = page.locator('#sem');
  const stain = page.locator('#stain');
  const caption = page.locator('#surface-caption');
  const tags = page.locator('#tags button:visible');
  await expect(tags.first()).toBeVisible();
  await expect(caption).toBeHidden();
  await sem.click();
  await expect(sem).toHaveAttribute('aria-pressed', 'true');
  await expect(caption).toBeVisible();
  await expect(tags).toHaveCount(0);
  await page.locator('#expand').click();
  await expect(sem).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#expand')).toHaveAttribute('aria-pressed', 'false');
  await expect(sem).toHaveAttribute('aria-pressed', 'true');
  await expect(caption).toBeVisible();
  if (browserName === 'chromium') {
    await expect
      .poll(async () => {
        const { gray, warm, blue } = await visibleScene(page);
        return gray > 12000 && warm < 100 && blue < 100;
      })
      .toBe(true);
  }
  await page.locator('#next').click();
  await expect(page.locator('#now')).toHaveText('1 s');
  await expect(caption).toBeVisible();
  await expect(tags).toHaveCount(0);
  await sem.click();
  await expect(sem).toHaveAttribute('aria-pressed', 'false');
  await expect(caption).toBeHidden();
  await expect(tags.first()).toBeVisible();
  await stain.click();
  await expect(stain).toHaveAttribute('aria-pressed', 'true');
  await sem.click();
  await expect(stain).toHaveAttribute('aria-pressed', 'false');
  await expect(sem).toHaveAttribute('aria-pressed', 'true');
  await stain.click();
  await expect(sem).toHaveAttribute('aria-pressed', 'false');
  await expect(stain).toHaveAttribute('aria-pressed', 'true');
  await expect(caption).toBeHidden();
  await expect(page.locator('#now')).toHaveText('1 s');
  await page.locator('[data-mode="cycle"]').click();
  await expect(page.locator('#lenses')).toBeVisible();
  await expect(caption).toBeHidden();
});

test('camera tour leaves the paused experiment, selection and section settings intact', async ({
  page,
}) => {
  await openCell(page);
  const row = page.locator('[data-structure=lipids]');
  const tour = page.getByRole('button', { name: 'Cell tour', exact: true });
  await row.locator('.pick').click();
  await expect(page.locator('#chosen')).toHaveText('Lipid droplets');
  await page.locator('#slice').click();
  await page.locator('#depth').press('Home');
  await page.locator('#expand').click();
  await tour.click();
  await expect(tour).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#fps')).toBeVisible();
  await expect(page.locator('#quality')).toBeHidden();
  await expect(page.locator('#shot')).toHaveText('Budding yeast');
  await expect(page.locator('#shot')).toHaveText('Mitochondria', { timeout: 18000 });
  await page.keyboard.press('Escape');
  await expect(tour).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#expand')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#depth')).toHaveValue('-2.1');
  await expect(page.locator('#slice')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#chosen')).toHaveText('Lipid droplets');
  await page.locator('#slice').click();
  await tour.click();
  await page.locator('#cell').press('ArrowRight');
  await expect(tour).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#now')).toHaveText('0 s');
  await row.locator('.eye').click();
  await expect(row.locator('.eye')).toHaveAttribute('aria-label', 'Show Lipid droplets');
  await page.locator('[data-mode=cycle]').click();
  await expect(row).toBeVisible();
  await expect(tour).toBeHidden();
});

test('peroxisomes can be focused, stained and hidden independently of vesicles', async ({
  page,
}) => {
  await openCell(page);
  const row = page.locator('[data-structure=peroxisomes]');
  const vesicles = page.locator('[data-structure=vesicles] .eye');
  await row.locator('.pick').click();
  await expect(page.locator('#chosen')).toHaveText('Peroxisomes');
  await page.locator('#focus').click();
  await page.locator('#stain').click();
  await expect(page.locator('#stain')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#labels').click();
  const green = async () => (await visibleScene(page)).green;
  await expect.poll(green).toBeGreaterThan(1000);
  const filled = await green();
  await row.locator('.eye').click();
  await expect.poll(green).toBeLessThan(filled * 0.25);
  await expect(vesicles).toHaveAttribute('aria-label', 'Hide Vesicles');
  await row.locator('.pick').click();
  await expect.poll(green).toBeGreaterThan(filled * 0.9);
  await expect(page.locator('#now')).toHaveText('0 s');
  await page.locator('[data-mode=cycle]').click();
  await expect(row).toBeVisible();
});

test('Live cell moves the nucleus between accepted seconds and lineage minutes', async ({
  page,
}) => {
  test.setTimeout(100_000);
  await openCell(page, '/#explorer?arm=control&t=0');
  await seek(page, 351);
  const nucleus = page.locator('#leaders [data-anchor=nucleus]');
  async function checkMotion(time, unit, direction = 1) {
    await seek(page, time, unit);
    await page.locator('#speed').selectOption('0.5');
    const start = Number(await nucleus.getAttribute('cx'));
    // Each draw advances at most 0.26 wall seconds. Six half-speed frames
    // fit inside one sample interval even on software rendering backends.
    const xs = await page.evaluate(async () => {
      const play = document.querySelector('#play');
      const positions = [];
      play.click();
      for (let i = 0; i < 6; i++) {
        await new Promise(requestAnimationFrame);
        const anchor = document.querySelector('#leaders [data-anchor=nucleus]');
        positions.push(Number(anchor.getAttribute('cx')));
      }
      play.click();
      return positions;
    });
    await expect(page.locator('#now')).toHaveText(time + ' ' + unit);
    expect(new Set(xs.map((x) => x.toFixed(5))).size).toBeGreaterThanOrEqual(5);
    expect(xs).toEqual([...xs].sort((a, b) => direction * (a - b)));
    await expect(nucleus).toHaveAttribute('cx', String(xs.at(-1)));
    await seek(page, time + 1, unit);
    expect(direction * (Number(await nucleus.getAttribute('cx')) - xs.at(-1))).toBeGreaterThan(0);
    await seek(page, time, unit);
    expect(Number(await nucleus.getAttribute('cx'))).toBeCloseTo(start, 8);
  }
  await checkMotion(0, 's');
  await page.locator('#lineage').selectOption('1');
  await checkMotion(201, 'min');
  // Once replication is complete only the growing bud moves the camera.
  await checkMotion(250, 'min', -1);
});

test('regulated cell connects the inspector, voxel layers and cinema across a seek', async ({
  page,
}) => {
  test.setTimeout(100_000);
  await openCell(page, '/#explorer');
  await expect(page.locator('[data-mode="cell"]')).toHaveAttribute('aria-pressed', 'true');
  await seek(page, 80);
  const first = await diagnostics(page);
  expect(first.mode).toBe('cell');
  expect(first.arm).toBe('interruption');
  expect(first.state.atp_umol_per_current_g).toBeCloseTo(8.756, 3);
  expect(first.display.occupancy).toBe(first.state.regulation.ribosomes_occupied / 200000);
  expect(first.display.cargo.length).toBeGreaterThan(0);
  expect(Object.keys(first.rates_umol_g0_s)).toHaveLength(61);
  await page.locator('#chemistry').selectOption('glucose');
  await expect(page.locator('#field-range')).toContainText('µmol/g₀ per site');
  await page.locator('#chemistry').selectOption('oxygen');
  await expect(page.locator('#field-range')).toHaveClass('oxygen');
  await page.locator('#activity').click();
  await expect(page.locator('[data-reaction]')).toHaveCount(61);
  await expect(page.locator('#r-rate')).toContainText('µmol/(g₀·s)');
  await seek(page, 120);
  await seek(page, 80);
  expect((await diagnostics(page)).display.cargo).toEqual(first.display.cargo);
  await page.locator('.cinema').click();
  await expect(page.locator('#motion-value')).toContainText('80.0 s · ATP 8.76', {
    timeout: 25000,
  });
  await page.locator('[data-scene=synthesis]').click();
  await expect(page.locator('#motion-value')).toContainText('80.0 s · ATP 8.76');
  await page.locator('.back').click();
  await expect(page.locator('#now')).toHaveText('80 s', { timeout: 25000 });
  expect((await diagnostics(page)).display.cargo).toEqual(first.display.cargo);
  await seek(page, 434);
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Replay');
  const last = await diagnostics(page);
  expect(last.separated).toBe(true);
  expect(last.display.lanes).toBe(0);
});

test('scarcity halts division, refeeding recovers and only steady feed unlocks descendants', async ({
  page,
}) => {
  test.setTimeout(130_000);
  await openCell(page, '/#explorer');
  const scenario = page.locator('#scenario');
  await scenario.selectOption('starvation');
  await seek(page, 540);
  const scarce = await diagnostics(page);
  expect(scarce.finished).toBe(true);
  expect(scarce.separated).toBe(false);
  expect(scarce.display.lanes).toBe(3);
  await expect(page.locator('#lineage')).toBeHidden();
  await scenario.selectOption('refeed');
  await seek(page, 455);
  const recovered = await diagnostics(page);
  expect(recovered.separated).toBe(true);
  await expect(page.locator('#lineage')).toBeHidden();
  await scenario.selectOption('control');
  await seek(page, 351);
  await expect(page.locator('#lineage option')).toHaveCount(8);
  await page.locator('#lineage').selectOption('1');
  await expect(page.locator('#now')).toHaveText('0 min');
  await expect(page.locator('#chemistry')).toBeHidden();
  await expect(page.locator('#activity')).toBeHidden();
  const birth = await diagnostics(page);
  expect(birth.point.bud_carbon_fmol).toBe(0);
  await page.locator('#seek').press('End');
  await expect(page.locator('#event')).toHaveText('Divided → 2 + 3');
  const parent = await diagnostics(page);
  expect(parent.point.seconds).toBe(parent.division_s);
  const carbon = [];
  for (const id of ['2', '3']) {
    await page.locator('#lineage').selectOption(id);
    await expect(page.locator('#now')).toHaveText('0 min');
    const child = await diagnostics(page);
    expect(child.point.seconds).toBe(parent.division_s);
    carbon.push(child.point.carbon_fmol);
  }
  expect(carbon[0] + carbon[1]).toBeCloseTo(parent.point.carbon_fmol, 8);
  await page.locator('#lineage').selectOption('0');
  await expect(page.locator('#now')).toHaveText('351 s');
  await expect(page.locator('#chemistry')).toBeVisible();
  await expect(page.locator('#activity')).toBeVisible();
});

test('a corrupt regulated batch preserves the last accepted second and a reference remains usable', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        if (String(url).endsWith('/cell.worker.js'))
          this.addEventListener('message', (e) => {
            if (e.data.offset === 1) e.data.frames[6].packets.packed = -1;
          });
      }
    };
  });
  if (process.env.WEBGPU) await page.waitForTimeout(1700);
  await page.goto('/#explorer');
  const error = page.locator('#error');
  await expect(error).toBeVisible({ timeout: 18_000 });
  if (!process.env.WEBGPU && /WebGL|WebGPU|render.*unavailable/i.test(await error.textContent()))
    test.skip(true, 'No graphics context');
  await expect(error).toContainText('interruption · last accepted 0 s');
  await expect(error).toContainText('packets');
  await expect(page.locator('#play')).toBeDisabled();
  await page.locator('#about').click();
  const current = JSON.parse(await page.locator('#diagnostics').textContent());
  expect(current.seconds).toBe(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('[data-mode=cycle]').click();
  await expect(page.locator('#now')).toHaveText('0 min');
});

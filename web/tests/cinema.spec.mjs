import { expect, test } from '@playwright/test';
import { thermalPath } from '../src/cinema/thermal.ts';
import { renderSize } from '../src/space/resolution.ts';
import { readFile } from 'node:fs/promises';

test.use({ viewport: { width: 1024, height: 720 }, reducedMotion: 'reduce' });

async function open(page) {
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));
  if (process.env.WEBGPU) await page.waitForTimeout(1700);
  await page.goto('/cinema.html#illustration');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 18000 });
  if (!process.env.WEBGPU && (await page.locator('#error').isVisible())) {
    const unsupported = await page.evaluate(
      async () =>
        !document.createElement('canvas').getContext('webgl2') &&
        !(await navigator.gpu?.requestAdapter()),
    );
    test.skip(unsupported, 'No graphics API');
  }
  await expect(page.locator('#error')).toBeHidden();
  await expect(page.locator('#engine')).toHaveText(
    process.env.WEBGPU ? 'WebGPU' : /^(WebGL 2|WebGPU)$/,
  );
  expect(page.workers()).toHaveLength(0);
  expect(requests.filter((url) => /\.wasm|worker\.js/.test(url))).toEqual([]);
}

async function scrub(page, ms) {
  await page.locator('#seek').evaluate((el, value) => {
    el.value = String(value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, ms);
  await expect(page.locator('#time')).toHaveText(
    '0:' + String(Math.floor(ms / 1000)).padStart(2, '0'),
  );
}

// Use the actual exported pixels so a blank WebGL drawing buffer or a failed
// transfer from the WebGPU surface can't pass on the HTML overlay alone.
async function capture(page) {
  const live = await page.locator('#film').evaluate((el) => [el.width, el.height]);
  const time = await page.locator('#seek').inputValue();
  const scene = await page.locator('#chapters [aria-pressed=true]').getAttribute('data-scene');
  const pending = page.waitForEvent('download');
  await page.locator('#save').click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe(`cell-odyssey-${scene}-${time}ms.png`);
  const path = await download.path();
  const png = await readFile(path);
  expect(png.toString('ascii', 1, 4)).toBe('PNG');
  const gpu = (await page.locator('#engine').innerText()) === 'WebGPU';
  const { width, height } = renderSize(page.viewportSize(), 1, 'png', gpu, 8192);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
  await expect(page.locator('#seek')).toHaveValue(time);
  expect(await page.locator('#film').evaluate((el) => [el.width, el.height])).toEqual(live);
  // Decode the downloaded bytes directly. In WebKit a service-worker
  // controlled page can bypass the route for a synthetic PNG URL.
  const upload = await page.evaluateHandle(() => {
    const input = document.createElement('input');
    input.type = 'file';
    return input;
  });
  await upload.setInputFiles(path);
  return upload.evaluate(async (input) => {
    const image = await createImageBitmap(input.files[0]);
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 90;
    const ctx = c.getContext('2d');
    ctx.drawImage(image, 0, 0, 128, 90);
    image.close();
    const pixels = ctx.getImageData(0, 0, 128, 90).data;
    let warm = 0,
      mint = 0,
      violet = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2];
      if (r > 140 && r > b + 65) warm++;
      if (g > 120 && g > r + 40) mint++;
      if (b > 115 && b > g + 26 && r > g + 10) violet++;
    }
    return { warm, mint, violet };
  });
}

test('scenes render distinct frames without a simulator and export from the requested time', async ({
  page,
}) => {
  test.setTimeout(150_000); // Five full-resolution readbacks on software WebGL.
  await open(page);
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play');
  const cargo = await capture(page);
  expect(cargo.warm).toBeGreaterThan(400);
  expect(cargo.mint).toBeGreaterThan(50);
  await scrub(page, 3100);
  expect(await capture(page)).not.toEqual(cargo);
  await page.locator('[data-scene=synthesis]').click();
  await expect(page.locator('#seek')).toHaveValue('0');
  const motor = await capture(page);
  expect(motor.warm).toBeGreaterThan(150);
  expect(motor.violet).toBeGreaterThan(15);
  await page.locator('[data-scene=translation]').click();
  const protein = await capture(page);
  expect(protein.violet).toBeGreaterThan(100);
  expect(protein.warm).toBeGreaterThan(30);
  await scrub(page, 12000);
  const end = await capture(page);
  for (const key of Object.keys(protein)) {
    // Allow for rounding at the edge of a moving molecule.
    expect(Math.abs(protein[key] - end[key])).toBeLessThan(5);
  }
  await page.locator('#restart').click();
  await expect(page.locator('#time')).toHaveText('0:00');
  expect(await page.pageErrors()).toEqual([]);
});

test('independent camera, loop, labels and compact controls', async ({ page }) => {
  await open(page);
  await page.locator('#labels').click();
  const anchor = page.getByText('Secretory vesicle', { exact: true });
  await expect(anchor).toBeVisible();
  await expect(anchor).toHaveAttribute('style', /left:/);
  const original = await anchor.getAttribute('style');
  await page.locator('#film').press('ArrowLeft');
  await expect(anchor).not.toHaveAttribute('style', original);
  await page.locator('#home').click();
  await expect(anchor).toHaveAttribute('style', original);
  await scrub(page, 11999);
  await page.locator('#speed').selectOption('0.5');
  await page.locator('#play').click();
  await expect(page.locator('#time')).toHaveText('0:00');
  await page.locator('#film').press('Space');
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play');
  const fps = page.locator('#fps');
  await expect(fps).toHaveText('0 FPS');
  await page.locator('#play').click();
  await expect(fps).toHaveText(/^[1-9]\d* FPS$/);
  await page.locator('#play').click();
  await expect(fps).toHaveText('0 FPS');
  await page.setViewportSize({ width: 390, height: 844 });
  const gpu = (await page.locator('#engine').textContent()) === 'WebGPU';
  await expect.poll(() => page.locator('#film').evaluate((c) => c.width)).toBe(gpu ? 526 : 448);
  await page.locator('#quality').click();
  await expect(page.locator('#quality-panel')).toBeInViewport({ ratio: 1 });
  await page.locator('[data-quality=eco]').click();
  await expect.poll(() => page.locator('#film').evaluate((c) => c.width)).toBe(390);
  await page.keyboard.press('Escape');
  await expect(page.locator('#quality-panel')).toBeHidden();
  await expect(fps).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator('#clean').click();
  await expect(fps).toBeHidden();
  await expect(page.locator('main')).toBeHidden();
  await expect(page.locator('#scene-labels')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(fps).toBeVisible();
  await expect(page.locator('main')).toBeVisible();
  await expect(page.locator('#scene-labels')).toBeVisible();
  await expect(page.locator('#error')).toBeHidden();
  expect(await page.pageErrors()).toEqual([]);
});

// Compare linear-light screen luminance on exactly the same crop. A
// successful draw can still lose much of the molecular detail in shadows.
async function luminance(page, png) {
  return page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const pixels = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(pixels, 0, 0);
    pixels.close();
    const rgb = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const linear = Array.from({ length: 256 }, (_, i) =>
      i < 11 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
    );
    let y = 0;
    for (let i = 0; i < rgb.length; i += 4)
      y += 0.2126 * linear[rgb[i]] + 0.7152 * linear[rgb[i + 1]] + 0.0722 * linear[rgb[i + 2]];
    return (4 * y) / rgb.length;
  }, png.toString('base64'));
}

test('thermal motion is bounded, size-dependent, periodic and seekable', () => {
  function path(radius) {
    let seed = 123456;
    return thermalPath(
      () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
      radius,
      5,
      0.5,
    );
  }
  const small = path(1),
    large = path(4);
  const a = {},
    b = {};
  for (const t of [0.23, 0.95, 0.725, 0.011]) {
    small(t, a);
    large(t, b);
    const norm = (p) => Math.hypot(p.x, p.y, p.z);
    expect(norm(a)).toBeGreaterThan(norm(b));
    expect(norm(a)).toBeLessThanOrEqual(0.500001);
  }
  small(0.5, a);
  small(1, b);
  expect(b).toEqual({ x: 0, y: 0, z: 0 });
  small(-0.5, b);
  expect(a).toEqual(b);
  for (const radius of [-1, 0, NaN, Infinity]) expect(() => path(radius)).toThrow(RangeError);
});

test('all seven scenes add geometry at fixed resolution and preserve the pose', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Compare the presented canvas on both Chromium backends.');
  test.setTimeout(210_000);
  await open(page);
  await page.locator('#quality').click();
  await page.locator('#limit-resolution').check();
  await page.keyboard.press('Escape');
  const frame = async (preset) => {
    await page.locator('#quality').click();
    await page.locator('[data-quality=' + preset + ']').click();
    await expect(page.locator('#live-size')).toHaveText('1024 × 720');
    await page.keyboard.press('Escape');
    await expect(page.locator('#seek')).toHaveValue('2500');
    // Crop to the central subject, clear of the changing preset label and FPS.
    return page.screenshot({ clip: { x: 360, y: 155, width: 400, height: 330 } });
  };
  for (const name of [
    'transport',
    'synthesis',
    'translation',
    'replication',
    'pump',
    'proteasome',
    'fusion',
  ]) {
    await page.locator('[data-scene=' + name + ']').click();
    await scrub(page, 2500);
    const eco = await frame('eco');
    const high = await frame('high');
    const ultra = await frame('ultra');
    expect(eco.equals(high)).toBe(false);
    expect(ultra.equals(high)).toBe(false);
    const ratio = (await luminance(page, ultra)) / (await luminance(page, high));
    expect(Math.abs(1 - ratio), name + ' exposure changed').toBeLessThan(0.14);
    expect((await frame('eco')).equals(eco)).toBe(true);
    // The shadow light, drifting clusters and indirect illumination must
    // reproduce the same pose after leaving and re-entering Ultra.
    expect((await frame('ultra')).equals(ultra)).toBe(true);
  }
  expect(await page.pageErrors()).toEqual([]);
});

test('missing graphics APIs leave a visible error and a way back to the cell', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined });
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === 'webgl2') return null;
      return context.call(this, type, ...args);
    };
  });
  await page.goto('/cinema.html#illustration');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.getByRole('alert')).toContainText('Molecular renderer unavailable');
  await expect(page.locator('#save')).toBeDisabled();
  await page.keyboard.press('h');
  await expect(page.getByRole('link', { name: 'Cell explorer' })).toBeVisible();
  expect(await page.pageErrors()).toEqual([]);
});

test('device loss returns a paused cinema frame on WebGL 2', async ({ page, browserName }) => {
  test.skip(!process.env.WEBGPU || browserName !== 'chromium', 'Opt-in WebGPU check');
  await page.addInitScript(() => {
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...args) {
      const device = await request.apply(this, args);
      window.loseDevice = () => device.destroy();
      return device;
    };
  });
  await open(page);
  await page.locator('[data-scene=translation]').click();
  await scrub(page, 3620);
  await page.evaluate(() => window.loseDevice());
  await expect(page.locator('#engine')).toHaveText('WebGL 2', { timeout: 12000 });
  await expect(page.locator('#seek')).toHaveValue('3620');
  expect((await capture(page)).violet).toBeGreaterThan(100);
  await expect(page.locator('#error')).toBeHidden();
  expect(await page.pageErrors()).toEqual([]);
});

test('Ultra capture holds the orbit, scene and time through cancellation, failure and replay', async ({
  page,
  browserName,
}) => {
  test.skip(!process.env.WEBGPU || browserName !== 'chromium', 'Opt-in WebGPU check');
  await page.setViewportSize({ width: 1152, height: 720 });
  await open(page);
  await page.locator('#quality').click();
  await page.locator('[data-quality=ultra]').click();
  await expect(page.locator('#live-size')).toHaveText('2592 × 1620');
  await expect(page.locator('#still-size')).toHaveText('7680 × 4800');
  await page.locator('[data-scene=synthesis]').click();
  await scrub(page, 3750);
  await page.locator('#labels').click();
  await page.locator('#film').press('ArrowLeft');
  const anchor = page.getByText('Catalytic head', { exact: true });
  await expect(anchor).toBeVisible();
  const pose = await anchor.getAttribute('style');
  await page.locator('#quality').click();
  await page.locator('#save-cell').click();
  await expect
    .poll(() => page.locator('#export-progress').evaluate((el) => el.value))
    .toBeGreaterThan(0);
  await page.locator('#cancel-export').click();
  await expect(page.locator('#exporting')).toBeHidden();
  await expect(page.locator('#capture-error')).toBeHidden();
  await expect(page.locator('#seek')).toHaveValue('3750');
  await expect(anchor).toHaveAttribute('style', pose);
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
  await page.keyboard.press('Escape');
  const still = await capture(page);
  expect(still.warm).toBeGreaterThan(150);
  expect(still.violet).toBeGreaterThan(15);
  await expect(anchor).toHaveAttribute('style', pose);
  await page.locator('#play').click();
  await page.locator('#save').click();
  await expect(page.locator('#exporting')).toBeVisible();
  const held = await page.locator('#seek').inputValue();
  await page.waitForTimeout(300);
  await expect(page.locator('#seek')).toHaveValue(held);
  await page.keyboard.press('Escape');
  await expect(page.locator('#exporting')).toBeHidden();
  await expect(page.locator('#seek')).not.toHaveValue(held);
  expect(await page.pageErrors()).toEqual([]);
});

test('accepted cell stream drives all chapters and can return to illustration', async ({
  page,
}) => {
  test.setTimeout(90000);
  await open(page);
  await page.locator('#motion-model').selectOption('control');
  await page.locator('#motion-model').selectOption('interruption');
  const value = page.locator('#motion-value');
  await expect(value).toContainText('0.0 s · ATP', { timeout: 25000 });
  await expect.poll(() => page.workers().length, { timeout: 40000 }).toBe(0);
  const indicators = {
    transport: ['Cumulative ATP', 'motors busy'],
    synthesis: ['Cumulative ATP', 'mV'],
    translation: ['Cumulative ATP', 'ribosomes occupied'],
    replication: ['DNA copied', 'DNA copied'],
    pump: ['Cumulative ATP', 'Cytosolic pH'],
    proteasome: ['Bulk protein turnover', 'Turnover 4.79'],
    fusion: ['Fused cargo', 'Fused 20.16'],
  };
  for (const [id, [quantity, indicator]] of Object.entries(indicators)) {
    await page.locator('[data-scene="' + id + '"]').click();
    await scrub(page, 3200);
    await expect(value).toContainText('80.0 s · ATP 8.76');
    await expect(value).toHaveAttribute('title', new RegExp(quantity));
    await expect(page.locator('#motion-mode')).toContainText(indicator);
    await expect(page.locator('#seek')).toHaveAttribute('max', String(434 * 40));
  }
  await page.locator('[data-scene=replication]').click();
  await scrub(page, 15500);
  await expect(page.locator('#motion-mode')).toHaveText('DNA complete');
  await page.locator('#motion-model').selectOption('');
  await expect(value).toHaveText('');
  await expect(page.locator('#motion-mode')).toHaveText('Illustrative animation');
});

test('structural scenes expose sources, backbone traces and a releasing pore', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await expect(page.locator('#number')).toHaveText('01 / 07');
  for (const [id, ids] of Object.entries({
    transport: ['9GO5', '1N2D', '2F6H', '7PLV', '7PM9'],
    synthesis: ['7TK6', '7TK2'],
    translation: ['8YLR', '8YLD'],
    replication: ['8KG6'],
    pump: ['7VH6'],
    proteasome: ['6J2C'],
    fusion: ['3B5N'],
  })) {
    await page.locator('[data-scene=' + id + ']').click();
    await scrub(page, 5100);
    await page.locator('#notes').click();
    const notes = page.locator('#scene-notes');
    await expect(notes).toBeVisible();
    await expect(notes.locator('h2')).toHaveText(await page.locator('h1').textContent());
    for (const pdb of ids)
      await expect(
        notes.locator('a[href="https://www.rcsb.org/structure/' + pdb + '"]'),
      ).toHaveCount(1);
    if (id === 'transport') await expect(notes).toContainText('stand-in');
    await page.keyboard.press('Escape');
    await expect(notes).toBeHidden();
    const backbone = page.locator('#backbone');
    {
      const pixels = () => page.screenshot({ clip: { x: 410, y: 180, width: 330, height: 280 } });
      const skin = await pixels();
      await backbone.click();
      await expect(backbone).toHaveAttribute('aria-pressed', 'true');
      expect((await pixels()).equals(skin)).toBe(false);
      await backbone.click();
      expect((await pixels()).equals(skin)).toBe(true);
      await expect(page.locator('#seek')).toHaveValue('5100');
    }
    if (id === 'fusion') {
      const pore = await capture(page);
      expect(pore.warm).toBeGreaterThan(20);
      await scrub(page, 8100);
      expect((await capture(page)).warm).toBeLessThan(pore.warm);
    }
  }
  await expect(page.locator('#error')).toBeHidden();
  expect(await page.pageErrors()).toEqual([]);
});

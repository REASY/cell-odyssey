import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { RenderBudget, renderSize } from '../src/space/resolution.ts';

const portrait = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };

test('Auto responds to sustained load, ignores pauses and respects manual overrides', () => {
  const budget = new RenderBudget(true);
  const live = () => budget.size(portrait, true, 8192, 3);
  const initial = live();
  let now = 0;
  function frames(count, duration) {
    for (let i = 0; i < count; i++) budget.presented((now += duration));
  }
  frames(100, 500);
  expect(live()).toEqual(initial);
  frames(30, 40);
  expect(budget.constrained).toBe(true);
  expect(live().width).toBeLessThan(initial.width);
  frames(100, 16);
  expect(live().width).toBeLessThan(initial.width);
  frames(620, 16);
  expect(live().width).toBeGreaterThan(initial.width);
  expect(budget.quality).toBe('high');
  expect(budget.constrained).toBe(false);
  budget.select('ultra', true);
  frames(100, 50);
  expect(budget.quality).toBe('ultra');
  expect(live()).toEqual(portrait);
  budget.select('ultra', false);
  expect(live().width * live().height).toBeLessThanOrEqual(2_000_000);
  expect(budget.size(landscape, false, 1024, 4, true).width).toBe(1024);
  expect(budget.size(portrait, true, 8192, 4, true).height).toBe(2048);
  expect(() => budget.size({ width: 0, height: 1 }, true, 8192, 3)).toThrow('EmptyCellViewport');
  const desktop = new RenderBudget(false);
  expect(desktop.size(portrait, true, 8192, 3)).toEqual(
    renderSize(portrait, 3, 'high', true, 8192),
  );
  const refresh = Array.from({ length: 120 }, (_, i) => (i * 1000) / 120);
  expect(refresh.filter((t) => budget.due(t))).toHaveLength(60);
  expect(refresh.filter((t) => desktop.due(t))).toHaveLength(120);
});

test.describe('touchscreen', () => {
  test.use({
    isMobile: true,
    viewport: portrait,
    deviceScaleFactor: 3,
    hasTouch: true,
    reducedMotion: 'reduce',
  });

  async function open(page, url = '/#explorer') {
    if (process.env.WEBGPU) await page.waitForTimeout(1700);
    await page.goto(url);
    await expect(page.locator('#loading')).toBeHidden({ timeout: 20_000 });
    if (!process.env.WEBGPU && (await page.locator('#error').isVisible())) {
      const unsupported = await page.evaluate(
        async () =>
          !document.createElement('canvas').getContext('webgl2') &&
          !(await navigator.gpu?.requestAdapter()),
      );
      test.skip(unsupported, 'No 3D graphics context');
    }
    await expect(page.locator('#error')).toBeHidden();
    if (process.env.WEBGPU) await expect(page.locator('#engine')).toHaveText('WebGPU');
    await expect(page.locator('#quality-name')).toHaveText('Auto');
  }

  test('Diffusion keeps tracer filters and site readings accessible after rotation', async ({
    page,
  }) => {
    await open(page, '/lab.html#diffusion');
    const product = page.locator('[data-tracer="product"]');
    const site = page.locator('[data-probe="near"]');
    for (const viewport of [portrait, { width: 320, height: 568 }, landscape]) {
      await page.setViewportSize(viewport);
      await expect(product).toBeInViewport({ ratio: 1 });
      await product.tap();
      await expect(page.locator('#channel')).toHaveValue('product');
      await product.tap();
      await expect(page.locator('#channel')).toHaveValue('mixed');
      await site.tap();
      await expect(page.locator('#probe')).toHaveValue('near');
      await expect(site).toHaveCSS('color', 'rgb(255, 190, 82)');
      await expect(page.locator('#probe-values')).toBeInViewport({ ratio: 1 });
      await page.locator('#drawer').tap();
      await expect(page.locator('#drawer')).toHaveAttribute('aria-expanded', 'false');
    }
  });

  test('swiping previews a scene and tapping opens it in either orientation', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Touch injection uses Chromium DevTools');
    if (process.env.WEBGPU) await page.waitForTimeout(1700);
    await page.goto('/');
    await expect(page.locator('nav [data-scene=cell]')).toHaveAttribute('aria-current', 'true');
    const touch = await page.context().newCDPSession(page);
    for (const [type, x] of [
      ['touchStart', 296],
      ['touchMove', 180],
      ['touchMove', 108],
      ['touchEnd', 0],
    ]) {
      await touch.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: 184 }] : [] });
    }
    const selected = page.locator('nav [data-scene=metabolism]');
    await expect(selected).toHaveAttribute('aria-current', 'true');
    for (const viewport of [portrait, { width: 320, height: 568 }, landscape]) {
      await page.setViewportSize(viewport);
      await expect(selected).toHaveAttribute('aria-current', 'true');
      for (const control of ['.brand', 'h1', 'nav', 'label', '.science'])
        await expect(page.locator(control)).toBeInViewport({ ratio: 1 });
    }
    await selected.tap();
    await expect(page.locator('[data-mode=metabolism]')).toHaveAttribute('aria-pressed', 'true', {
      timeout: 20000,
    });
    await page.locator('a.brand').tap();
    await expect(selected).toHaveAttribute('aria-current', 'true');
    expect(await page.pageErrors()).toEqual([]);
  });

  test('pinch and pan never select, double tap focuses, sheet resizes and dismisses', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Multi-touch injection uses Chromium DevTools');
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const a = { x: 225, y: 409, id: 1 };
    // The mother's framing now follows the accepted bud volume. Touch the
    // projected nucleus instead of a pixel from the M9 reference geometry.
    const nucleus = await page.locator('#leaders [data-anchor=nucleus]').boundingBox();
    const b = { x: nucleus.x + nucleus.width / 2, y: nucleus.y + nucleus.height / 2, id: 2 };
    const sheet = page.locator('#inspector');
    const scale = () => page.locator('#scale b').getAttribute('style');
    const before = await scale();
    await touch('touchStart', a);
    await touch('touchStart', a, b);
    for (let i = 1; i <= 5; i++) await touch('touchMove', { ...a, x: a.x + 12 * i }, b);
    await touch('touchEnd', b);
    await touch('touchEnd');
    await page.waitForTimeout(360);
    await expect(sheet).toBeHidden();
    await expect(page.locator('#chosen')).toHaveText('Mitochondria');
    await expect.poll(scale).not.toEqual(before);
    await page.locator('#home').tap();
    await expect.poll(scale).toEqual(before);
    await page.touchscreen.tap(b.x, b.y);
    await page.touchscreen.tap(b.x, b.y);
    await expect.poll(scale).not.toEqual(before);
    await expect(page.locator('#chosen')).toHaveText('Nucleus');
    await expect(sheet).toBeHidden();
    await page.locator('#home').tap();
    await page.touchscreen.tap(b.x, b.y);
    await expect(sheet).toBeVisible();
    async function drag(delta) {
      const { x, y } = await page.locator('#sheet-handle').boundingBox();
      await touch('touchStart', { x: x + 100, y: y + 12, id: 1 });
      for (let i = 1; i <= 6; i++) {
        await touch('touchMove', { x: x + 100, y: y + 12 + (delta * i) / 6, id: 1 });
      }
      await touch('touchEnd');
    }
    const height = (await sheet.boundingBox()).height;
    await drag(-80);
    expect((await sheet.boundingBox()).height).toBeGreaterThan(height + 50);
    await drag(420);
    await expect(sheet).toBeHidden();
    await page.locator('#expand').tap();
    await expect(page.locator('header')).toBeHidden();
    // A fullscreen Chromium window cannot be resized by the desktop
    // window manager. Rotate the emulated screen independently.
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      ...landscape,
      deviceScaleFactor: 3,
      mobile: true,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(landscape.width);
    await expect(page.locator('#expand')).toBeInViewport({ ratio: 1 });
    await page.locator('#expand').tap();
    await expect(page.locator('#controls')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#now')).toHaveText('0 s');
    expect(await page.pageErrors()).toEqual([]);
  });

  test('phone presets and PNG exports preserve the live size and paused frame', async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Desktop Firefox does not emulate a coarse primary pointer',
    );
    await open(page);
    const canvas = page.locator('#cell');
    const size = () => canvas.evaluate((c) => [c.width, c.height]);
    const initial = await size();
    expect(initial[0]).toBeLessThan(portrait.width * 2);
    await page.locator('#quality').tap();
    await page.locator('[data-quality=high]').tap();
    await expect.poll(() => canvas.evaluate((c) => c.width / c.clientWidth)).toBe(2);
    await page.locator('[data-quality=auto]').tap();
    await expect.poll(size).toEqual(initial);
    const download = page.waitForEvent('download');
    await page.locator('#save-cell').tap();
    const bytes = await readFile(await (await download).path());
    expect(bytes.readUInt32BE(20)).toBe(2048);
    expect(bytes.length).toBeGreaterThan(100_000);
    await expect.poll(size).toEqual(initial);
    await expect(page.locator('#now')).toHaveText('0 s');
    await expect(page.locator('#error')).toBeHidden();
  });

  test('Cinema keeps the quality menu and transport accessible after rotation', async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Desktop Firefox does not emulate a coarse primary pointer',
    );
    await open(page, '/cinema.html');
    for (const viewport of [portrait, landscape, { width: 320, height: 568 }]) {
      await page.setViewportSize(viewport);
      await page.locator('#quality').tap();
      await expect(page.locator('#quality-panel')).toBeInViewport({ ratio: 1 });
      await page.locator('#quality').tap();
      for (const id of ['play', 'seek', 'clean', 'save', 'speed'])
        await expect(page.locator('#' + id)).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    }
    for (const id of ['synthesis', 'translation']) {
      await page.locator('[data-scene=' + id + ']').tap();
      await expect(page.locator('#seek')).toHaveValue('0');
      await expect(page.locator('#error')).toBeHidden();
    }
    for (const id of ['replication', 'pump', 'proteasome', 'fusion', 'transport']) {
      await page.locator('#next-scene').tap();
      const tab = page.locator('[data-scene=' + id + ']');
      await expect(tab).toHaveAttribute('aria-pressed', 'true');
      await expect(tab).toBeInViewport({ ratio: 1 });
      if (id === 'replication') {
        await page.locator('#backbone').tap();
        await page.locator('#notes').tap();
        await expect(page.locator('#scene-notes')).toBeInViewport({ ratio: 1 });
        await page.getByRole('button', { name: 'Close notes' }).tap();
      }
    }
    await page.locator('#clean').tap();
    await page.locator('#show').tap();
    await expect(page.locator('#play')).toBeVisible();
    expect(await page.pageErrors()).toEqual([]);
  });

  test('hosted install serves all pages, worker modules and Wasm offline', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Service worker network emulation uses Chromium');
    await page.goto('/lab.html');
    await expect(page.locator('#status')).toHaveText('Ready');
    await expect(page.locator('.lab-nav a[href="#diffusion"]')).toBeInViewport();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    const resources = await page.evaluate(async () =>
      (await (await caches.open((await caches.keys())[0])).keys()).map(
        (request) => new URL(request.url).pathname,
      ),
    );
    expect(resources).toContain('/pkg/vita_wasm_bg.wasm');
    expect(resources).toContain('/cell-odyssey.svg');
    expect(resources).not.toContain('/cell-odyssey.html');
    expect(resources).not.toContain('/cell-odyssey-lab.html');
    expect(resources).toContain('/field.worker.js');
    expect(resources).not.toContain('/previews/diffusion.webp');
    expect(resources).toContain('/previews/cell.webp');
    expect(resources).toContain('/about.css');
    expect(resources).not.toContain('/cell-odyssey.jpg');
    await context.setOffline(true);
    for (const path of ['/cinema.html', '/', '/lab.html']) {
      const response = await page.goto(path);
      expect(response.fromServiceWorker()).toBe(true);
      if (path === '/') {
        await page.getByRole('link', { name: 'About & Science' }).tap();
        await expect(page.locator('#rotor')).toBeVisible();
        await page.locator('#rotor').evaluate((image) => image.decode());
        await page.locator('.back').tap();
        await expect(page.locator('nav a[data-scene]')).toHaveCount(4);
        await page.locator('nav [data-scene=cell]').tap();
        await expect(page.locator('#play')).toBeEnabled({ timeout: 20_000 });
      } else if (path === '/lab.html') {
        await expect(page.locator('#status')).toHaveText('Ready');
        await page.locator('#step').tap();
        await expect(page.locator('#time')).toHaveText('1');
        await page.locator('.lab-nav a').tap();
        await expect(page.locator('#play')).toBeEnabled({ timeout: 20_000 });
        await page.locator('#next').tap();
        await expect(page.locator('#now')).toHaveText('0.01 s');
      } else {
        await expect(page.locator('#loading')).toBeHidden({ timeout: 20_000 });
        await expect(page.locator('#error')).toBeHidden();
        await expect(page.locator('#quality')).toBeEnabled();
      }
    }
  });
});

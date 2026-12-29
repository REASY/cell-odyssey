import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

test.use({ reducedMotion: 'reduce', viewport: { width: 1180, height: 720 } });

const scenes = ['cell', 'metabolism', 'cycle', 'cinema'];
async function open(page, url = '/') {
  if (process.env.WEBGPU) await page.waitForTimeout(1700);
  await page.goto(url);
  await expect(page).toHaveTitle('A Cell Odyssey');
  await expect(page.getByRole('link', { name: 'About & Science' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'A Cell Odyssey' })).toBeVisible();
  await expect(page.locator('nav').getByRole('link')).toHaveCount(scenes.length);
  await page.locator('.brand img').evaluate((logo) => logo.decode());
  await expect(page.locator('nav [data-scene]')).toHaveCount(scenes.length);
  await expect(page.locator('#steps button')).toHaveCount(scenes.length);
}

test('startup explains a saved Cell cycle selection before scripts and the first 3D frame', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('innercosmos.scene', 'cycle'));
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await page.route('**/launch.js', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  try {
    await expect(page.locator('#startup')).toBeVisible();
    await expect(page.locator('#startup')).toContainText('Loading A Cell Odyssey');
  } finally {
    release();
  }
  const selected = page.locator('nav [data-scene="cycle"]');
  await expect(selected).toHaveAttribute('aria-current', 'true');
  await expect(selected).toHaveAttribute('href', './#cycle');
  await expect(page.locator('#startup')).toHaveCount(0);
  await expect(page.locator('#preview-status')).toHaveText('Loading 3D preview…');
  await expect(page.locator('#preview-status')).toBeVisible();
  await expect(page.locator('#preview')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#fps')).toBeHidden();
  await page.locator('#still').evaluate((img) => img.decode());
  await page.clock.resume();
  await expect(page.locator('#preview-status')).toBeHidden({ timeout: 25000 });
  await expect(page.locator('#preview')).toHaveAttribute('aria-busy', 'false');
  if (await page.locator('#motion').isVisible()) {
    await expect(page.locator('#specimen')).toHaveAttribute('data-scene', 'cycle');
    await expect(page.locator('#fps')).toBeVisible();
  }
  expect(await page.pageErrors()).toEqual([]);
});

test('a failed stylesheet offers a retry that preserves the selected scene', async ({ page }) => {
  await page.route('**/explorer.css', (route) => route.abort(), { times: 1 });
  await page.goto('/#cycle');
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await expect(page.locator('#startup .waiting')).toBeHidden();
  await retry.click();
  await expect(page.locator('[data-mode=cycle]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#loading')).toHaveText('Opening Cell cycle…');
  await expect(page.locator('#startup')).toHaveCount(0);
  expect(await page.pageErrors()).toEqual([]);
});

test('blocked preview worker falls back to the same controls and a fresh canvas', async ({
  page,
}) => {
  test.skip(!process.env.WEBGPU, 'Requires a WebGPU worker');
  await page.route('**/preview.worker.js', (route) => route.abort());
  await open(page);
  await expect(page.locator('#specimen')).toHaveAttribute('data-scene', 'cell', { timeout: 20000 });
  await page.locator('[data-scene=cycle]').focus();
  await expect(page.locator('#specimen')).toHaveAttribute('data-scene', 'cycle');
  await expect(page.locator('canvas')).toHaveCount(1);
  await expect(page.locator('#preview-status')).toBeHidden();
  expect(await page.pageErrors()).toEqual([]);
});

test('four home scenes share one canvas and never launch a simulation worker', async ({ page }) => {
  test.setTimeout(100_000);
  const workers = [];
  page.on('worker', (worker) => workers.push(worker.url()));
  await open(page);
  const canvas = page.locator('#specimen');
  await expect(page.locator('#motion')).toHaveAccessibleName('Play preview');
  const frames = new Set();
  for (const id of scenes) {
    const link = page.locator('nav [data-scene=' + id + ']');
    await link.hover();
    await expect(link).toHaveAttribute('aria-current', 'true');
    await page.waitForFunction(
      (id) =>
        document.querySelector('#specimen').dataset.scene === id ||
        document.querySelector('#motion').hidden,
      id,
      { timeout: 25000 },
    );
    if (!process.env.WEBGPU && (await page.locator('#motion').isHidden())) {
      const unavailable = await page.evaluate(
        async () =>
          !document.createElement('canvas').getContext('webgl2') &&
          !(await navigator.gpu?.requestAdapter()),
      );
      test.skip(unavailable, 'No graphics API');
    }
    await expect(canvas).toHaveAttribute('data-scene', id);
    await expect(page.locator('#preview-status')).toBeHidden();
    await expect(canvas).toHaveAttribute(
      'data-engine',
      process.env.WEBGPU ? 'WebGPU' : /WebGPU|WebGL 2/,
    );
    await expect(page.locator('canvas')).toHaveCount(1);
    const pixels = await canvas.screenshot();
    frames.add(pixels.toString('base64'));
  }
  expect(frames.size).toBe(scenes.length);
  expect(workers.length).toBeLessThanOrEqual(1);
  for (const url of workers) expect(new URL(url).pathname).toBe('/preview.worker.js');
  if (process.env.WEBGPU) {
    expect(page.workers()).toHaveLength(1);
    expect(await page.workers()[0].evaluate(() => self.name)).toBe('preview');
  }
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('nav [data-scene=cell]')).toBeFocused();
  await expect(canvas).toHaveAttribute('data-scene', 'cell');
  const initial = await canvas.screenshot();
  await page.locator('#motion').click();
  await expect(page.locator('#motion')).toHaveAccessibleName('Pause preview');
  // Compare two paused frames. A screenshot during continuous software
  // WebGL draws can stall the compositor for several seconds.
  await page.evaluate(async () => {
    for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
    document.querySelector('#motion').click();
  });
  await expect(page.locator('#motion')).toHaveAccessibleName('Play preview');
  await expect(page.locator('#fps')).toHaveText('0 FPS', { timeout: 10000 });
  expect((await canvas.screenshot()).equals(initial)).toBe(false);
  expect(await page.pageErrors()).toEqual([]);
});

for (const portable of [false, true]) {
  test(
    (portable ? 'single HTML' : 'hosted') +
      ' opens all four destinations and honours startup preferences and deep links',
    async ({ page, context }) => {
      test.setTimeout(170_000);
      if (portable) await context.setOffline(true);
      const root = portable ? pathToFileURL(resolve('dist/cell-odyssey.html')).href : '/';
      await open(page, root);
      await expect(page.locator('#skip')).not.toBeChecked();
      if (!process.env.WEBGPU) {
        const unsupported = await page.evaluate(
          async () =>
            !document.createElement('canvas').getContext('webgl2') &&
            !(await navigator.gpu?.requestAdapter()),
        );
        test.skip(unsupported, 'Scene navigation requires a graphics API');
      }
      for (const id of scenes) {
        const link = page.locator('nav [data-scene=' + id + ']');
        await link.click();
        if (id === 'cinema') {
          await expect(page.locator('#film')).toBeVisible({ timeout: 15000 });
          await expect(page.locator('h1')).toHaveText('ATP synthesis', { timeout: 20000 });
        } else {
          await expect(page.locator('[data-mode=' + id + ']')).toHaveAttribute(
            'aria-pressed',
            'true',
            { timeout: 15000 },
          );
          await expect(page.locator('#play')).toBeEnabled({ timeout: 25000 });
        }
        await expect(page.locator('#error')).toBeHidden();
        await page.getByRole('link', { name: 'A Cell Odyssey home' }).click();
        await expect(link).toHaveAttribute('aria-current', 'true', { timeout: 15000 });
      }
      await page.locator('#skip').check();
      await page.goto(root);
      await expect(page.locator('#film')).toBeVisible({ timeout: 20000 });
      await page.goto(root + '#metabolism');
      await expect(page.locator('[data-mode=metabolism]')).toHaveAttribute('aria-pressed', 'true', {
        timeout: 18000,
      });
      await expect(page.locator('[data-mode]')).toHaveCount(3);
      await expect(
        page.locator('[data-mode=diffusion], #tracer-guide, a[href*="lab"]'),
      ).toHaveCount(0);
      await page.getByRole('link', { name: 'A Cell Odyssey home' }).click();
      await expect(page.locator('#skip')).toBeChecked();
      await page.locator('#skip').uncheck();
      await expect(page.locator('nav [data-scene=metabolism]')).toHaveAttribute(
        'aria-current',
        'true',
      );
      expect(await page.pageErrors()).toEqual([]);
    },
  );
}

test('stills and navigation remain usable without GPU or local storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
    Object.defineProperty(navigator, 'gpu', { value: undefined });
    const open = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : open.call(this, type, ...args);
    };
  });
  await open(page);
  await expect(page.locator('#motion')).toBeHidden({ timeout: 10000 });
  await expect(page.locator('#preview-status')).toBeHidden();
  await expect(page.locator('#preview')).toHaveAttribute('aria-busy', 'false');
  for (const id of scenes) {
    await page.locator('nav [data-scene=' + id + ']').focus();
    await page.locator('#still').evaluate((img) => img.decode());
    await expect(page.locator('#still')).toHaveAttribute('src', './previews/' + id + '.webp');
  }
  await page.locator('#skip').click();
  await expect(page.locator('#skip')).toBeDisabled();
  await page.goto('/#lab');
  await expect(page).toHaveTitle('A Cell Odyssey · Research Lab');
  await expect(page.locator('#status')).toHaveText('Ready', { timeout: 15000 });
  expect(await page.pageErrors()).toEqual([]);
});

test('a saved diffusion scene falls back to Live cell and lab visits preserve the startup choice', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    localStorage.setItem('innercosmos.scene', 'diffusion');
    localStorage.setItem('innercosmos.skip-intro', 'true');
  });
  await page.reload();
  await expect(page).toHaveURL(/#explorer$/);
  await expect(page.locator('#cell')).toBeVisible();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 20000 });
  await page.evaluate(() => localStorage.setItem('innercosmos.scene', 'cycle'));
  await page.goto('/#diffusion');
  await expect(page).toHaveURL(/lab\.html#diffusion$/);
  await expect(page.locator('.lab-nav [aria-current]')).toHaveText('Diffusion');
  await page.locator('.lab-nav a').click();
  await expect(page.locator('#status')).toHaveText('Ready', { timeout: 15000 });
  expect(await page.evaluate(() => localStorage.getItem('innercosmos.scene'))).toBe('cycle');
  await page.goto('/#home');
  await expect(page.locator('nav [data-scene=cycle]')).toHaveAttribute('aria-current', 'true');
});

test('About & Science works without the renderer and returns to the selected scene', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('innercosmos.skip-intro', 'true');
    localStorage.setItem('innercosmos.scene', 'cycle');
    Object.defineProperty(navigator, 'gpu', { value: undefined });
  });
  const workers = [];
  page.on('worker', (worker) => workers.push(worker.url()));
  await page.goto('/#about');
  await expect(page).toHaveTitle('About & Science · A Cell Odyssey');
  await expect(page.locator('main')).toContainText('cannot predict');
  await expect(page.locator('main')).toContainText('InnerCosmos');
  await expect(page.locator('a[href="https://www.rcsb.org/structure/7TK6"]')).toBeVisible();
  await expect(page.locator('a[href="https://doi.org/10.34894/LOOQ71"]')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Watch ATP synthase' })).toHaveAttribute(
    'href',
    './cinema.html#illustration?scene=synthesis',
  );
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.locator('#rotor').evaluate((img) => img.decode());
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.back')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  expect(workers).toEqual([]);
  await page.locator('.back').click();
  await expect(page.locator('nav [data-scene=cycle]')).toHaveAttribute('aria-current', 'true');
  expect(await page.pageErrors()).toEqual([]);
});

test('link previews have static metadata and a full-size social image', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    const url = 'https://cellodyssey.com/';
    const image = url + 'cell-odyssey.jpg';
    for (const address of ['/', pathToFileURL(resolve('dist/cell-odyssey.html')).href]) {
      await page.goto(address);
      await expect(page).toHaveTitle('A Cell Odyssey');
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', url);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', image);
      await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', image);
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
        'content',
        'summary_large_image',
      );
      await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /yeast cell/);
    }
    const response = await page.goto(new URL(image).pathname);
    expect(response.headers()['content-type']).toBe('image/jpeg');
    const size = await page.locator('img').evaluate((img) => [img.naturalWidth, img.naturalHeight]);
    expect(size).toEqual([1200, 630]);
  } finally {
    await page.close();
  }
});

// Refresh the lightweight stills from actual, paused WebGPU frames of the
// standalone build. Only maintainers updating the intro artwork need Chrome.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--use-angle=vulkan',
    '--enable-features=Vulkan',
    '--disable-vulkan-surface',
    '--enable-gpu',
  ],
});
try {
  const page = await browser.newPage({
    offline: true,
    reducedMotion: 'reduce',
    viewport: { width: 1140, height: 724 },
  });
  // Keep WebGPU on the capture page. A worker can report the new scene
  // before the main canvas receives its pixels, exporting the previous still.
  await page.addInitScript(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'transferControlToOffscreen', {
      value: undefined,
    });
  });
  await page.waitForTimeout(1700);
  await page.goto(new URL('./dist/cell-odyssey.html#home', import.meta.url).href);
  const names = await page
    .locator('nav [data-scene]')
    .evaluateAll((links) => links.map((a) => a.dataset.scene));
  if (names.length !== 4) throw new Error('Expected four introductory scenes');
  const directory = new URL('./public/previews/', import.meta.url);
  await mkdir(directory, { recursive: true });
  const frames = new Map();
  for (const [index, id] of names.entries()) {
    await page.locator('#steps button').nth(index).click();
    const frame = page.locator('canvas[data-engine="WebGPU"][data-scene="' + id + '"]');
    const data = await frame.evaluate((canvas) => canvas.toDataURL('image/webp', 0.82));
    const bytes = Buffer.from(data.split(',')[1], 'base64');
    if (!data.startsWith('data:image/webp;') || bytes.length < 5000)
      throw new Error('Missing WebGPU frame for ' + id);
    for (const [other, image] of frames) {
      if (image.equals(bytes)) throw new Error('Duplicate frame for ' + id + ' and ' + other);
    }
    frames.set(id, bytes);
  }
  for (const [id, bytes] of frames) {
    await writeFile(new URL(id + '.webp', directory), bytes);
    console.log(id, bytes.length);
  }
} finally {
  await browser.close();
}

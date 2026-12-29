// Optional release artwork. Use the actual viewer, its guided camera and
// the independent Cinema clock so slow GPU frames don't skip animation.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const local = (name) => new URL(name, import.meta.url);
const movie = process.argv.includes('--trailer');
const fps = 30;
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--use-angle=vulkan',
    '--enable-features=Vulkan',
    '--disable-vulkan-surface',
    '--enable-gpu',
  ],
});

// Runs in the capture browser only. Advance the viewer one frame per sample.
function captureClock(fps) {
  const request = window.requestAnimationFrame.bind(window);
  const queue = [];
  let frozen = false;
  window.requestAnimationFrame = (fn) => (frozen ? queue.push(fn) : request(fn));
  window.captureStart = async () => {
    frozen = true;
    const start = await new Promise(request);
    const cell = document.querySelector('#cell');
    const source = cell ?? document.querySelector('#film');
    const seek = document.querySelector('#seek');
    if (cell) {
      document.querySelector('#tour').click();
      // Live cell advances at 1× from the frame clock. Its slider seeks in
      // whole seconds and dispatching an input event also pauses playback.
      document.querySelector('#play').click();
    }
    const output = document.createElement('canvas');
    const ctx = output.getContext('2d', { alpha: false });
    function type(label, x, y, font, color, tracking) {
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.letterSpacing = tracking + 'px';
      ctx.fillText(label, x, y);
    }
    const mint = '#77ffdc';
    const white = '#f4fbff';
    function title(x, y, size) {
      type('A Cell', x, y, 'bold ' + size + 'px Arial', white, -size * 0.055);
      type(
        'Odyssey',
        x - 1,
        y + size * 0.95,
        'italic ' + size * 1.12 + 'px Georgia, serif',
        mint,
        -size * 0.052,
      );
    }
    function paint(w, h, x) {
      if (output.width !== w || output.height !== h) {
        output.width = w;
        output.height = h;
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#030b17';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(source, x, 0, (h * source.width) / source.height, h);
    }
    window.poster = () => {
      paint(1200, 630, 242);
      const shade = ctx.createLinearGradient(236, 0, 560, 0);
      shade.addColorStop(0, '#030b17');
      shade.addColorStop(1, '#030b1700');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 1200, 630);
      type('INTERACTIVE  3D', 65, 162, 'bold 18px Arial', mint, 4);
      title(60, 274, 96);
      type('Inside a budding yeast cell', 65, 456, '28px Arial', '#d8e5f6', -0.6);
      return output.toDataURL('image/jpeg', 0.94);
    };
    const ease = (t) => Math.sin((Math.max(0, Math.min(1, t)) * Math.PI) / 2) ** 2;
    window.take = ({ index, count, offsetMs, label, final }) => {
      const sec = index / fps;
      if (!cell) {
        // Only Molecular Cinema has a millisecond timeline.
        seek.value = Math.round(offsetMs + sec * 1000);
        seek.dispatchEvent(new Event('input'));
      }
      const elapsed = (index + 1) / fps;
      for (const fn of queue.splice(0)) fn(start + elapsed * 1000);
      // Allow for the slider rounding down to the last accepted second.
      if (cell && Math.abs(seek.valueAsNumber - elapsed) > 1 + 1 / fps) {
        throw new Error(`Cell time ${seek.value}s out of sync at frame ${index} (${elapsed}s)`);
      }
      const error = document.querySelector('#error');
      if (
        !error.hidden ||
        document.querySelector('#engine').textContent !== 'WebGPU' ||
        source.width < 1920
      )
        throw new Error(error.textContent || 'Expected full resolution WebGPU frames');
      paint(1920, 1080, 0);
      const left = (count - 1 - index) / fps;
      const end = final ? ease((2.5 - left) * 1.6) : 0;
      const mitochondria = cell && sec >= 3.4;
      const fadeIn = cell && !mitochondria ? 1 : ease((sec - (mitochondria ? 3.95 : 0)) * 2.5);
      const fadeOut = ease(((cell && !mitochondria ? 2.85 - sec : left) - (final ? 2.25 : 0)) * 2);
      ctx.save();
      ctx.globalAlpha = fadeIn * fadeOut;
      const shade = ctx.createRadialGradient(125, 1065, 20, 125, 1065, 850);
      shade.addColorStop(0, '#030919f2');
      shade.addColorStop(1, '#03091900');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 1920, 1080);
      type('A CELL ODYSSEY', 86, 900, 'bold 23px Arial', mint, 5);
      type(mitochondria ? 'Mitochondrion' : label, 82, 988, 'bold 76px Arial', white, -3);
      ctx.restore();
      if (end) {
        ctx.globalAlpha = end;
        const curtain = ctx.createLinearGradient(0, 0, 1500, 0);
        curtain.addColorStop(0, '#030919f5');
        curtain.addColorStop(1, '#03091930');
        ctx.fillStyle = curtain;
        ctx.fillRect(0, 0, 1920, 1080);
        title(100, 455, 145);
        type('cellodyssey.com', 108, 728, '44px Arial', white, -1);
        ctx.globalAlpha = 1;
      }
      return output.toDataURL('image/jpeg', 0.98);
    };
  };
}

const bytes = (url) => Buffer.from(url.split(',')[1], 'base64');
let encoder;
try {
  if (movie) {
    const video = ['-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
    encoder = spawn(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-c:v',
        'mjpeg',
        '-i',
        'pipe:0',
        ...video,
        '-preset',
        'medium',
        '-crf',
        '16',
        fileURLToPath(local('dist/cell-odyssey.mp4')),
        ...video,
        '-preset',
        'slow',
        '-crf',
        '21',
        '-maxrate',
        '10M',
        '-bufsize',
        '18M',
        fileURLToPath(local('dist/cell-odyssey-social.mp4')),
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    );
    await once(encoder, 'spawn');
  }
  for (const [id, count, offsetMs, label] of [
    ['explorer', 222, 0, 'Budding yeast'],
    ['synthesis', 123, 950, 'ATP synthase'],
    ['transport', 105, 2500, 'Cargo transport'],
    ['translation', 150, 2800, 'Protein synthesis'],
  ]) {
    const page = await browser.newPage({
      viewport: { width: 1152, height: 648 },
      offline: true,
      reducedMotion: 'reduce',
    });
    await page.addInitScript(captureClock, fps);
    const cell = id === 'explorer';
    if (cell) await page.waitForTimeout(1700);
    await page.goto(
      local('dist/cell-odyssey.html#' + (cell ? id : 'illustration?scene=' + id)).href,
    );
    await page.waitForSelector('#quality:enabled');
    if (cell) {
      await page.waitForSelector('#play:enabled');
      await page.locator('#expand').click();
    }
    await page.locator('[data-quality=ultra]').evaluate((b) => b.click());
    await page.waitForTimeout(1100);
    await page.evaluate(() => window.captureStart());
    for (let index = 0; index < count; index++) {
      const data = await page.evaluate((args) => window.take(args), {
        index,
        count,
        offsetMs,
        label,
        final: id === 'translation',
      });
      if (!movie && cell && index === 32) {
        await writeFile(
          local('public/cell-odyssey.jpg'),
          bytes(await page.evaluate(() => window.poster())),
        );
        break;
      }
      if (encoder && !encoder.stdin.write(bytes(data))) await once(encoder.stdin, 'drain');
      if (index % 60 === 0 || index === count - 1)
        console.log(id, index, await page.locator('#seek').inputValue(), cell ? 's' : 'ms');
    }
    await page.close();
    if (!movie) break;
  }
  if (encoder) {
    encoder.stdin.end();
    const [code] = await once(encoder, 'close');
    if (code !== 0) throw new Error('Trailer encoding failed');
  }
} finally {
  encoder?.kill();
  await browser.close();
}

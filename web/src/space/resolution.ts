// Limit both attachment area and the long edge. HDR colour, multisample
// depth, bloom and contact shadows all have to fit on the same device.
export type Quality = 'eco' | 'high' | 'ultra';
export type Extent = Readonly<{ width: number; height: number }>;

export function renderSize(
  viewport: Extent,
  density: number,
  mode: Quality | 'png',
  webGPU: boolean,
  textureLimit: number,
): Extent {
  const { width, height } = viewport;
  const long = Math.max(width, height);
  const scale = {
    eco: 1,
    high: Math.max(density, webGPU ? 1.35 : 1.15),
    ultra: Math.max(2.25, density * 1.5),
    png: (webGPU ? 7680 : 5120) / long,
  }[mode];
  // The stitched canvas is a CPU-side RGBA image. Each HDR tile is smaller
  // than the live budget. WebGL captures one frame on the existing canvas.
  const limit = webGPU ? (mode === 'png' ? 40_000_000 : 4096 ** 2) : 3072 ** 2;
  const ratio = Math.min(scale, textureLimit / long, Math.sqrt(limit / (width * height)));
  return scaled(viewport, ratio);
}

function scaled({ width, height }: Extent, ratio: number) {
  if (!width || !height) throw new RangeError('EmptyCellViewport');
  const pixels = (n: number) => Math.max(1, Math.floor(n * ratio + 1e-7));
  return { width: pixels(width), height: pixels(height) };
}

export function dimensions(size: Extent) {
  return size.width + ' × ' + size.height;
}

// Choose the geometry budget once. Rotating a phone, docking a keyboard or
// resizing a desktop window must not rebuild the specimen.
export let handheld =
  typeof matchMedia !== 'undefined' &&
  matchMedia('(pointer: coarse)').matches &&
  Math.min(screen.width, screen.height, innerWidth, innerHeight) <= 640;

// The menu lives in its own document. Its renderer can run in a worker
// without matchMedia or screen, so take the fixed geometry budget from the host.
export let previewOnly = false;
export function configurePreview(mobile: boolean) {
  handheld = mobile;
  previewOnly = true;
}

export type Preset = Quality | 'auto';
export const initialPreset: Preset = handheld ? 'auto' : 'high';

// Short windows let us shed load quickly. Recovery needs several seconds
// of headroom, so occasional long frames cannot make the image oscillate.
export class RenderBudget {
  private level = 1;
  private last = 0;
  private elapsed = 0;
  private frames = 0;
  private next = 0;
  private preset: Preset;
  private limited = false;

  constructor(private readonly mobile = handheld) {
    this.preset = mobile ? 'auto' : 'high';
  }

  select(preset: Preset, limited: boolean) {
    this.preset = preset;
    this.limited = limited;
    this.last = this.elapsed = this.frames = 0;
  }

  get quality(): Quality {
    if (this.preset !== 'auto') return this.preset;
    return this.level < (this.mobile ? 3 : 1) ? 'eco' : 'high';
  }

  get constrained() {
    return this.mobile && this.preset === 'auto' && this.level === 0;
  }

  // Rate-limit presentation on high-refresh phones. Hosts integrate the
  // elapsed time between accepted frames, independent of this deadline.
  due(now: number) {
    if (!this.mobile) return true;
    if (now + 0.5 < this.next) return false;
    const period = 1000 / 60;
    this.next = (now - this.next < period ? this.next : now) + period;
    return true;
  }

  // Sample presented frames only. Reset the window across pauses, exports,
  // background tabs and long pipeline compilation stalls.
  presented(now: number) {
    if (this.preset !== 'auto') return false;
    const dt = now - this.last;
    const continuous = this.last > 0 && dt > 0 && dt < 250;
    this.last = now;
    if (!continuous) {
      this.elapsed = this.frames = 0;
      return false;
    }
    this.elapsed += dt;
    this.frames++;
    const average = this.elapsed / this.frames;
    const slow = average > (this.mobile ? 31 : 20);
    if (this.elapsed < (slow ? 750 : 3500) || this.frames < 8) return false;
    this.elapsed = this.frames = 0;
    const previous = this.level;
    if (slow) this.level = Math.max(0, previous - 1);
    else if (average < (this.mobile ? 19 : 17.5)) this.level = Math.min(3, previous + 1);
    return this.level !== previous;
  }

  size(viewport: Extent, gpu: boolean, textureLimit: number, density: number, still = false) {
    if (!this.mobile && (still || this.preset !== 'auto' || this.limited)) {
      const mode = still ? 'png' : this.limited ? 'eco' : this.quality;
      return renderSize(viewport, density, mode, gpu, textureLimit);
    }
    const { width, height } = viewport;
    const long = Math.max(width, height);
    if (still) {
      // A single phone exposure avoids both the full 8K canvas and tile guards.
      return scaled(
        viewport,
        Math.min(Math.min(2048, textureLimit) / long, Math.sqrt(3_000_000 / (width * height))),
      );
    }
    const mobileScale = { eco: 1, high: 2, ultra: 2.75 };
    const ladder = this.mobile
      ? [0.85, 1.45, 1.85, 2.15]
      : [0.85, 1.35, Math.max(1.65, density), Math.max(2, density * 1.25)];
    const requested = this.preset === 'auto' ? ladder[this.level]! : mobileScale[this.preset];
    const pixels = this.mobile
      ? this.quality === 'ultra'
        ? 2_000_000
        : 1_300_000
      : (gpu ? 4096 : 3072) ** 2;
    return scaled(
      viewport,
      Math.min(
        this.limited ? Math.min(1, requested) : requested,
        textureLimit / long,
        Math.sqrt(pixels / (width * height)),
      ),
    );
  }
}

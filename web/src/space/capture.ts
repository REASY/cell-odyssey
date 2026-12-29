import type * as T from 'three/webgpu';
import type { Extent } from './resolution';

export function encodeFrame(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('CellPNGEncodingFailed'));
    }, 'image/png'),
  );
}

// Preserve just the overlapping strip before writing the next tile or row.
// Fade it back over the new pixels to soften wide, low-frequency bloom.
// Compositing rows after columns also handles the four-way intersections.
function feather(ctx: CanvasRenderingContext2D, width: number, height: number, vertical: boolean) {
  const strip = document.createElement('canvas');
  strip.width = width;
  strip.height = height;
  const src = strip.getContext('2d', { willReadFrequently: true });
  if (!src) throw new Error('CellCaptureCanvasUnavailable');
  const ramp = src.createLinearGradient(0, 0, vertical ? 0 : width, vertical ? height : 0);
  ramp.addColorStop(0, '#000');
  ramp.addColorStop(1, '#0000');
  src.fillStyle = ramp;
  return (x: number, y: number) => {
    src.globalCompositeOperation = 'copy';
    src.drawImage(ctx.canvas, -x, -y);
    src.globalCompositeOperation = 'destination-in';
    src.fillRect(0, 0, width, height);
    return () => ctx.drawImage(strip, x, y);
  };
}

// Aligned tiles keep the bloom pyramid in phase. The guard band also
// supplies depth samples to bokeh and contact shading outside each tile.
export async function mosaic(
  { width, height }: Extent,
  sampling: 1 | 2,
  camera: T.PerspectiveCamera,
  background: T.Texture,
  region: T.Vector4,
  draw: (w: number, h: number) => ImageBitmap,
  progress: (fraction: number) => void,
  signal: AbortSignal,
) {
  const result = document.createElement('canvas');
  result.width = width;
  result.height = height;
  const ctx = result.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) throw new Error('CellCaptureCanvasUnavailable');
  // Keep the same render targets across tiles, including the ragged edges.
  const stride = (length: number) =>
    160 * Math.ceil(length / Math.ceil((length * sampling) / 2560) / 160);
  const dx = stride(width),
    dy = stride(height);
  const pad = 320 / sampling;
  const w = dx + 2 * pad,
    h = dy + 2 * pad;
  const blend = pad / 2;
  const rowEdge = feather(ctx, width, 2 * blend, true);
  const tileEdge = feather(ctx, 2 * blend, dy + 2 * blend, false);
  const aspect = camera.aspect;
  try {
    const total = Math.ceil(width / dx) * Math.ceil(height / dy);
    let completed = 0;
    for (let y = 0; y < height; y += dy) {
      const finishRow = y > 0 ? rowEdge(0, y - blend) : undefined;
      for (let x = 0; x < width; x += dx) {
        // Leave the live framebuffer intact and allow cancellation between tiles.
        await new Promise(requestAnimationFrame);
        signal.throwIfAborted();
        const sx = x - pad,
          sy = y - pad;
        camera.setViewOffset(width, height, sx, sy, w, h);
        region.set(sx / width, sy / height, w / width, h / height);
        background.repeat.set(w / width, h / height);
        background.offset.set(sx / width, 1 - (sy + h) / height);
        background.updateMatrix();
        const tile = draw(w * sampling, h * sampling);
        try {
          const finishTile = x > 0 ? tileEdge(x - blend, y - blend) : undefined;
          // The canvas clips the final row and column to the requested size.
          ctx.drawImage(
            tile,
            blend * sampling,
            blend * sampling,
            (dx + 2 * blend) * sampling,
            (dy + 2 * blend) * sampling,
            x - blend,
            y - blend,
            dx + 2 * blend,
            dy + 2 * blend,
          );
          finishTile?.();
        } finally {
          tile.close();
        }
        progress(++completed / total);
      }
      finishRow?.();
    }
    return result;
  } finally {
    camera.aspect = aspect;
    camera.clearViewOffset();
    region.set(0, 0, 1, 1);
    background.repeat.set(1, 1);
    background.offset.set(0, 0);
    background.updateMatrix();
  }
}

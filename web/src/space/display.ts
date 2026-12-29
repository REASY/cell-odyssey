import * as T from 'three/webgpu';
import { encodeFrame, mosaic } from './capture';
import { RenderBudget, handheld, type Quality, type Extent } from './resolution';

interface Pipeline<Frame extends unknown[]> {
  render(...frame: Frame): void;
  dispose(): void;
}

interface Snapshot<Frame extends unknown[]> {
  target: Extent;
  quality: Quality;
  camera: T.PerspectiveCamera;
  background: T.Texture;
  region: T.Vector4;
  frame: (height: number) => Readonly<Frame>;
}

// Both viewers present on the visible canvas, including headless Vulkan where
// direct presentation can be blank. Only the graphics resources are replaced
// after a device loss. The caller keeps its camera, clock and scene.
export class Display<Frame extends unknown[]> {
  private readonly bitmap: ImageBitmapRenderingContext | null;
  private renderer?: T.WebGPURenderer;
  private pipeline?: Pipeline<Frame>;
  private surface?: OffscreenCanvas;
  private extent?: Extent;
  private fallback = '';
  private textureLimit = 8192;
  readonly budget = new RenderBudget();

  size(viewport: Extent, still = false, density = devicePixelRatio) {
    return this.budget.size(viewport, this.backend === 'WebGPU', this.textureLimit, density, still);
  }

  constructor(
    private readonly canvas: HTMLCanvasElement | OffscreenCanvas,
    private readonly prepare: (renderer: T.WebGPURenderer, gpu: boolean) => Pipeline<Frame>,
    private readonly refresh: () => void,
    private readonly failure: (cause: unknown) => void,
    private readonly antialias = false,
  ) {
    this.bitmap =
      typeof OffscreenCanvas !== 'undefined' && navigator.gpu
        ? canvas.getContext('bitmaprenderer')
        : null;
  }

  get backend() {
    return this.renderer ? ('isWebGPUBackend' in this.renderer.backend ? 'WebGPU' : 'WebGL 2') : '';
  }

  get reason() {
    return this.fallback;
  }

  async init() {
    try {
      await this.connect(!this.bitmap);
    } catch (e) {
      if (!this.bitmap) throw e;
      this.fallback = String(e);
      await this.connect(true);
    }
  }

  private async connect(forceWebGL: boolean) {
    const surface = this.bitmap ? new OffscreenCanvas(1, 1) : undefined;
    // Direct WebGL only redraws on change when paused. Preserve the last
    // frame for WebKit compositing and capture between those draws.
    const context = surface
      ? undefined
      : this.canvas.getContext('webgl2', {
          antialias: this.antialias,
          preserveDrawingBuffer: true,
        });
    if (context === null) throw new Error('WebGL 2 context unavailable');
    const renderer = new T.WebGPURenderer({
      canvas: surface ?? this.canvas,
      context,
      // The WebGPU cell pipeline supersamples the entire image, including
      // transparent details and lens effects. WebGL uses hardware MSAA.
      antialias: forceWebGL && this.antialias,
      forceWebGL,
    });
    await renderer.init();
    const gpu = 'isWebGPUBackend' in renderer.backend;
    const backend = renderer.backend;
    if (gpu && 'device' in backend && backend.device instanceof GPUDevice) {
      this.textureLimit = backend.device.limits.maxTextureDimension2D;
    } else if (!gpu) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      this.textureLimit = Math.min(
        gl.getParameter(gl.MAX_TEXTURE_SIZE),
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
      );
    }
    const pipeline = this.prepare(renderer, gpu);
    renderer.onDeviceLost = (info) => this.lost(renderer, 'RenderDeviceLost · ' + info.message);
    if (gpu && 'device' in renderer.backend && renderer.backend.device instanceof GPUDevice) {
      void renderer.backend.device.lost.then((info) => {
        if (info.reason === 'destroyed') this.lost(renderer, 'RenderDeviceLost · device destroyed');
      });
    }
    renderer.onError = (error: unknown) =>
      this.lost(
        renderer,
        typeof error === 'object' && error && 'message' in error ? error.message : error,
      );
    this.renderer = renderer;
    this.surface = surface;
    this.pipeline = pipeline;
    if (this.extent) this.resize(this.extent);
    this.refresh();
  }

  private lost(renderer: T.WebGPURenderer, cause: unknown) {
    // The error callback, lost promise and draw may report the same loss.
    if (this.renderer !== renderer) return;
    const gpu = this.backend === 'WebGPU';
    this.fallback = String(cause);
    const retired = this.pipeline;
    this.renderer = undefined;
    this.pipeline = undefined;
    if (!gpu) {
      this.failure(cause);
      return;
    }
    void this.connect(true)
      .then(() => {
        retired?.dispose();
        renderer.dispose();
      })
      .catch(this.failure);
  }

  // Extents are physical pixels. Both hosts account for DPR before sizing.
  resize(extent: Extent) {
    this.extent = extent;
    this.renderer?.setSize(extent.width, extent.height, false);
    if (this.surface) {
      this.canvas.width = this.surface.width;
      this.canvas.height = this.surface.height;
    }
  }

  // The host holds the same scene and camera pose throughout the capture.
  // Derive detail from the tile projection, then restore live detail on
  // every exit path, including cancellation, copy failure and device loss.
  async capture(
    snapshot: Snapshot<Frame>,
    progress: (fraction: number) => void,
    signal: AbortSignal,
  ) {
    const live = this.extent;
    if (!live) throw new Error('CellCaptureUnavailable');
    const { target, quality, camera, background, region, frame } = snapshot;
    try {
      if (!handheld && this.backend === 'WebGPU') {
        const image = await mosaic(
          target,
          quality === 'ultra' ? 2 : 1,
          camera,
          background,
          region,
          (w, h) => this.subframe(w, h, ...frame(h)),
          progress,
          signal,
        );
        return encodeFrame(image);
      }
      this.resize(target);
      if (!this.draw(...frame(target.height))) throw new Error('CellCaptureUnavailable');
      progress(1);
      if (!('toBlob' in this.canvas)) throw new Error('CellCaptureUnavailable');
      return encodeFrame(this.canvas);
    } finally {
      this.resize(live);
      this.draw(...frame(this.canvas.height));
    }
  }

  // Render a sub-frustum without presenting it or changing the live size.
  // The caller copies its pixels before the end of the current task.
  private subframe(width: number, height: number, ...frame: Frame) {
    const surface = this.surface;
    const renderer = this.renderer;
    if (!surface || !renderer || this.backend !== 'WebGPU')
      throw new Error('CellCaptureUnavailable');
    if (surface.width !== width || surface.height !== height)
      renderer.setSize(width, height, false);
    if (!this.render(frame, false)) throw new Error('CellCaptureUnavailable');
    return surface.transferToImageBitmap();
  }

  draw(...frame: Frame) {
    return this.render(frame, true);
  }

  private render(frame: Frame, present: boolean) {
    const renderer = this.renderer;
    if (!renderer || !this.pipeline) return false;
    try {
      this.pipeline.render(...frame);
      if (this.renderer !== renderer) return false;
      if (present && this.surface && this.bitmap)
        this.bitmap.transferFromImageBitmap(this.surface.transferToImageBitmap());
      return true;
    } catch (error) {
      this.lost(renderer, error);
      return false;
    }
  }
}

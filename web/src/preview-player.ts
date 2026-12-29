import type { Destination } from './navigation';
import { configurePreview } from './space/resolution';

export type PreviewState = {
  scene: Destination;
  playing: boolean;
  visible: boolean;
  width: number;
  height: number;
  density: number;
};
export type PreviewStart = { canvas: OffscreenCanvas; mobile: boolean };
export type PreviewFrame = { scene: Destination; backend: string; opacity: number };
export type PreviewReply = PreviewFrame | { error: string };

// One clock for the worker and the main-thread fallback. Keep only the latest
// selection and size while the renderer is loading or building another scene.
export function createPlayer(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  mobile: boolean,
  present: (frame: PreviewFrame) => void,
  fail: (error: unknown) => void,
) {
  configurePreview(mobile);
  let started = false;
  let renderer: Awaited<ReturnType<typeof import('./preview').preview>> | undefined;
  let state: PreviewState | undefined;
  let active: Destination | undefined;
  let pending: Destination | undefined;
  let last = 0,
    elapsed = 0,
    frame = 0;

  function refresh() {
    if (!frame && state?.visible && active === state.scene) frame = requestAnimationFrame(render);
  }
  function render(now: number) {
    frame = 0;
    if (!renderer || !state?.visible || active !== state.scene) return;
    if (state.playing && now - last < 1000 / 60 - 0.5) return refresh();
    const dt = state.playing && last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    elapsed += dt;
    try {
      const opacity = renderer.draw(
        active,
        elapsed,
        dt,
        now,
        state.width,
        state.height,
        state.density,
      );
      if (opacity !== false) present({ scene: active, backend: renderer.backend(), opacity });
      if (state.playing) refresh();
    } catch (error) {
      fail(error);
    }
  }
  async function prepare() {
    if (!renderer || !state?.visible) return;
    const id = state.scene;
    if (active === id) return refresh();
    if (pending === id) return;
    pending = id;
    try {
      await renderer.prepare(id);
      if (state.scene !== id) return;
      active = id;
      elapsed = last = 0;
      refresh();
    } catch (error) {
      if (state.scene === id) fail(error);
    } finally {
      if (pending === id) pending = undefined;
    }
  }
  async function start() {
    const { preview } = await import('./preview');
    renderer = await preview(canvas, state!.scene, refresh, fail);
    await prepare();
  }
  return (next: PreviewState) => {
    if (state?.visible !== next.visible || state.playing !== next.playing) last = 0;
    state = next;
    if (!started && next.visible) {
      started = true;
      void start().catch(fail);
    } else void prepare();
  };
}

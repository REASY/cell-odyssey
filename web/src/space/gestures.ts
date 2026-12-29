// OrbitControls owns camera motion. Observe the same stream without
// stealing capture. Once a second finger joins, neither release is a tap.
export function canvasTaps(
  canvas: HTMLCanvasElement,
  tap: (event: PointerEvent, focus: boolean) => void,
) {
  const active = new Set<number>();
  let start: PointerEvent | undefined;
  let previous: PointerEvent | undefined;
  let timer: number | undefined;
  const distance = (a: PointerEvent, b: PointerEvent) =>
    Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  function cancel() {
    start = previous = undefined;
    clearTimeout(timer);
  }
  canvas.addEventListener('pointerdown', (event) => {
    active.add(event.pointerId);
    if (active.size !== 1 || !event.isPrimary || event.button !== 0) cancel();
    else start = event;
  });
  const moved = (event: PointerEvent) =>
    start && distance(event, start) >= (event.pointerType === 'touch' ? 9 : 5);
  canvas.addEventListener('pointermove', (event) => {
    if (moved(event)) cancel();
  });
  canvas.addEventListener('pointercancel', (event) => {
    active.delete(event.pointerId);
    cancel();
  });
  canvas.addEventListener('lostpointercapture', (event) => {
    if (active.delete(event.pointerId)) cancel();
  });
  canvas.addEventListener('pointerup', (event) => {
    active.delete(event.pointerId);
    if (start?.pointerId !== event.pointerId || moved(event)) return;
    start = undefined;
    if (event.pointerType !== 'touch') {
      tap(event, false);
      return;
    }
    // Wait briefly before opening a sheet that might cover the second tap.
    clearTimeout(timer);
    if (previous && distance(event, previous) <= 30) {
      previous = undefined;
      tap(event, true);
    } else {
      previous = event;
      timer = window.setTimeout(() => {
        previous = undefined;
        tap(event, false);
      }, 280);
    }
  });
  window.addEventListener('blur', () => {
    active.clear();
    cancel();
  });
}

// Some mobile browsers support fullscreen only for video. The same in-page
// layout remains usable when the platform declines a fullscreen request.
export function fullscreenControls(restore: () => void) {
  const root = document.documentElement;
  let active = false;
  let requested = false;
  document.addEventListener('fullscreenchange', () => {
    const previous = active;
    active = document.fullscreenElement === root;
    if (previous && !active && requested) {
      requested = false;
      restore();
    }
  });
  return (expanded: boolean) => {
    if (!document.fullscreenEnabled) return;
    requested = expanded;
    if (expanded && !document.fullscreenElement) void root.requestFullscreen().catch(() => {});
    else if (!expanded && active) void document.exitFullscreen().catch(() => {});
  };
}

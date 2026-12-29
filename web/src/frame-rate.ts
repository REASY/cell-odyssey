// Count live draws over the last second. The lab and paused viewers render
// on demand, so stop sampling once the last frame ages out.
export function frameRate(readout: HTMLElement) {
  let frames: number[] = [];
  let timer: number | undefined;

  function update() {
    const cutoff = performance.now() - 1000;
    frames = frames.filter((time) => time > cutoff);
    const text = frames.length + ' FPS';
    if (readout.textContent !== text) readout.textContent = text;
    timer = frames.length ? window.setTimeout(update, 250) : undefined;
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    clearTimeout(timer);
    frames.length = 0;
    update();
  });

  return () => {
    if (document.hidden) return;
    frames.push(performance.now());
    timer ??= window.setTimeout(update, 250);
  };
}

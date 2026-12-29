// Only the grab handle intercepts a vertical drag. The inspector contents
// retain native scrolling, including the layer and reaction lists.
export function resizeInspector(panel: HTMLElement, handle: HTMLButtonElement, close: () => void) {
  let drag: { y: number; height: number; id: number } | undefined;
  const setHeight = (height: number) =>
    panel.style.setProperty('--sheet-height', Math.max(70, height) + 'px');

  // Avoid a synthetic fling swallowing the next tap after a fast dismissal.
  handle.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
  handle.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    drag = { y: event.clientY, height: panel.offsetHeight, id: event.pointerId };
  };
  handle.onpointermove = (event) => {
    if (drag?.id === event.pointerId) setHeight(drag.height + drag.y - event.clientY);
  };
  handle.onpointerup = (event) => {
    if (drag?.id !== event.pointerId) return;
    const delta = event.clientY - drag.y;
    if (Math.abs(delta) <= 5 || panel.offsetHeight < 165 || delta > drag.height * 0.48) close();
    else setHeight(Math.max(265, panel.offsetHeight));
    drag = undefined;
  };
  handle.onpointercancel = () => {
    panel.style.removeProperty('--sheet-height');
    drag = undefined;
  };
  handle.onclick = (event) => {
    if (event.detail === 0) close();
  };
}

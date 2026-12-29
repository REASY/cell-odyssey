import { createPlayer } from './preview-player';

declare const VITA_MENU: typeof import('./portable-menu');

// The same classic script runs in the page and in its preview worker.
// The worker has no need for the simulator payload or the other scenes.
if (typeof document === 'undefined') void import('./preview.worker');
else if (VITA_MENU.ready) {
  const script = document.currentScript!;
  void VITA_MENU.ready.then(({ startPreview }) => startPreview(createPlayer, script.textContent!));
} else if (!VITA_MENU.about) {
  document.addEventListener('DOMContentLoaded', () => void import('./launch'), { once: true });
}

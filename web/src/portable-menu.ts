import { mount } from './mount';
import { resumeScene } from './navigation';

// Run as soon as the templates arrive. The controls work
// independently of the renderer, which attaches to this promise later.
function menu() {
  if (location.hash && location.hash !== '#home') return;
  const home = document.querySelector<HTMLTemplateElement>('#view-home')!;
  if (resumeScene(home)) return;
  mount(home);
  return import('./intro');
}

// The science page can be read before the 3D bundle arrives, even offline.
export const about = location.hash === '#about';
if (about) mount(document.querySelector<HTMLTemplateElement>('#view-about')!);
export const ready = menu();

export function still(scene: string, src: string) {
  if (about && scene === 'cinema') document.querySelector<HTMLImageElement>('#rotor')!.src = src;
  if (!ready) return;
  const card = document.querySelector<HTMLAnchorElement>(`nav [data-scene="${scene}"]`)!;
  card.dataset.still = src;
  if (card.hasAttribute('aria-current'))
    document.querySelector<HTMLImageElement>('#still')!.src = src;
}

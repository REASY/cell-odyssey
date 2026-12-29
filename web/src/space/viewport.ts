import { z } from 'zod';
import { frameRate } from '../frame-rate';
import { atlas, icon, parts, type Part } from './catalog';
import { fullscreenControls } from './gestures';
import { renderControls } from './render-controls';
import { handheld } from './resolution';
import { resizeInspector } from './sheet';
import type { TracerGuide } from './tracer-guide';
import type { Motion } from './anatomy';
import type { TourFrame } from './tour';
import { View } from './view';

export const get = (id: string) => document.getElementById(id)!;
export const button = (id: string) => get(id) as HTMLButtonElement;
export const input = (id: string) => get(id) as HTMLInputElement;
export const select = (id: string) => get(id) as HTMLSelectElement;
export const dialog = document.querySelector<HTMLDialogElement>('#about-models')!;
export const phone = matchMedia('(max-width:960px),(max-height:590px)');
const depth = z.coerce.number().min(-2.1).max(2.3);
const opacity = z.coerce.number().min(0).max(100);
export const fixed = (n: number, d = 2) => n.toFixed(d);
export const metric = (label: string, value: string, tint?: string) =>
  '<div class="metric"><span>' +
  (tint ? '<i style="background:' + tint + '"></i>' : '') +
  label +
  '</span><b>' +
  value +
  '</b></div>';

export function enableControls(value: boolean) {
  for (const el of document.querySelectorAll<
    HTMLInputElement | HTMLButtonElement | HTMLSelectElement
  >(
    '#controls button, #controls input, #controls select, #info input, #info select, #probe-panel select, #activity, #tour, #quality',
  ))
    el.disabled = !value;
}
export function drawer(open: boolean) {
  if (open && !document.body.classList.contains('open')) {
    get('inspector').scrollTop = 0;
    get('inspector').style.removeProperty('--sheet-height');
  }
  document.body.classList.toggle('open', open);
  button('drawer').setAttribute('aria-expanded', String(open));
  button('drawer').innerHTML = icon(open ? 'close' : 'layers');
}
export function toggle(id: string, apply: (active: boolean) => void) {
  const el = button(id);
  el.onclick = () => {
    const enabled = el.getAttribute('aria-pressed') !== 'true';
    el.setAttribute('aria-pressed', String(enabled));
    apply(enabled);
  };
}
export const pressed = (id: string) => button(id).getAttribute('aria-pressed') === 'true';

// The two documents own separate experiments. Camera controls, inspection
// and rendering support the same mouse, keyboard and touch interactions.
export function viewport(options: {
  refresh: () => void;
  pause: () => void;
  onInspect?: () => void;
  onEscape?: () => boolean;
  guide?: TracerGuide;
  structures?: readonly Part[];
  describe?: (id: Part) => string;
  filename: string;
}) {
  const view = new View(inspect, options.guide);
  const recordFrame = frameRate(get('fps'));
  const hidden = new Set<Part>();
  const rows = new Map<Part, HTMLDivElement>();
  let chosen: Part = 'mitochondria';
  function refreshLayers() {
    for (const [part, row] of rows) {
      row.setAttribute('aria-current', String(part === chosen));
      row.classList.toggle('off', hidden.has(part));
      const eye = row.querySelector('.eye')!;
      eye.innerHTML = icon(hidden.has(part) ? 'hidden' : 'eye');
      eye.setAttribute('aria-label', (hidden.has(part) ? 'Show ' : 'Hide ') + atlas[part][0]);
    }
    view.selection(chosen, hidden);
    get('chosen').innerHTML = icon(chosen) + atlas[chosen][0];
    get('purpose').textContent = options.describe?.(chosen) ?? atlas[chosen][2];
    options.refresh();
  }
  function inspect(part: Part, focus = false) {
    options.onInspect?.();
    chosen = part;
    hidden.delete(part);
    refreshLayers();
    if (phone.matches) {
      drawer(!focus && !pressed('expand'));
      get('inspector').scrollTop = 0;
    }
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-icon]'))
    el.innerHTML = icon(el.dataset.icon!);
  for (const part of options.structures ?? parts) {
    const row = document.createElement('div');
    row.className = 'item';
    row.dataset.structure = part;
    row.style.setProperty('--tint', atlas[part][1]);
    row.innerHTML =
      '<button class="pick">' +
      icon(part) +
      atlas[part][0] +
      '</button><button class="eye"></button>';
    row.querySelector<HTMLButtonElement>('.pick')!.onclick = () => inspect(part);
    row.querySelector<HTMLButtonElement>('.eye')!.onclick = () => {
      if (hidden.has(part)) hidden.delete(part);
      else hidden.add(part);
      refreshLayers();
    };
    rows.set(part, row);
    get('structures').append(row);
  }
  toggle('labels', (enabled) => view.labels(enabled));
  toggle('spin', (enabled) => view.spin(enabled));
  const renders = renderControls(view, () => options.filename);

  const fullscreen = fullscreenControls(() => {
    if (pressed('expand')) button('expand').click();
  });
  let originalLabels = true;
  toggle('expand', (enabled) => {
    document.body.classList.toggle('expanded', enabled);
    if (handheld) fullscreen(enabled);
    if (enabled) originalLabels = pressed('labels');
    const labels = enabled ? false : originalLabels;
    // Changing the frame must preserve the current lens. A label click opens the interior.
    button('labels').setAttribute('aria-pressed', String(labels));
    view.labels(labels);
    button('expand').title = enabled ? 'Exit expanded view (Esc)' : 'Expand scene';
    button('expand').setAttribute('aria-label', button('expand').title);
    if (enabled) get('cell').focus({ preventScroll: true });
  });
  function placeExpand() {
    const parent = document.querySelector(phone.matches ? '.toolset' : '#stage')!;
    parent.append(button('expand'));
    drawer(false);
  }
  phone.addEventListener('change', placeExpand);
  placeExpand();
  function settings() {
    get('settings').hidden = !pressed('opacity') && !pressed('slice');
    get('cutRow').hidden = !pressed('slice');
    get('opacityRow').hidden = !pressed('opacity');
    view.section(pressed('slice'), depth.parse(input('depth').value));
    view.opacity(opacity.parse(input('alpha').value) / 100);
  }
  toggle('opacity', settings);
  toggle('slice', settings);
  input('depth').oninput = settings;
  input('alpha').oninput = settings;
  button('plus').onclick = () => view.zoom(1);
  button('minus').onclick = () => view.zoom(-1);
  button('home').onclick = () => view.home();
  button('focus').onclick = () => {
    hidden.delete(chosen);
    refreshLayers();
    drawer(false);
    view.focus();
  };
  resizeInspector(get('inspector'), button('sheet-handle'), () => drawer(false));
  button('dismiss-sheet').onclick = () => drawer(false);
  button('drawer').onclick = () => drawer(!document.body.classList.contains('open'));
  button('show-all').onclick = () => {
    hidden.clear();
    refreshLayers();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) options.pause();
  });
  document.addEventListener('keydown', (e) => {
    if (renders.busy) return;
    if (e.key === 'Escape') {
      if (renders.dismiss()) return;
      if (options.onEscape?.()) return;
      drawer(false);
      if (pressed('expand')) button('expand').click();
    }
    if (
      e.code === 'Space' &&
      !dialog.open &&
      (e.target === document.body || e.target === get('cell'))
    ) {
      e.preventDefault();
      button('play').click();
    }
  });

  function present(now: number, dt: number, motion?: Motion, pose?: TourFrame) {
    const drawn = view.draw(dt, motion, pose);
    if (drawn) {
      recordFrame();
      if (view.budget.presented(now)) view.refreshQuality();
    }
    if (get('engine').textContent !== view.backend) get('engine').textContent = view.backend;
    return drawn;
  }
  return {
    view,
    hidden,
    settings,
    renders,
    present,
    get chosen() {
      return chosen;
    },
    select(part: Part = chosen) {
      chosen = part;
      refreshLayers();
    },
  };
}

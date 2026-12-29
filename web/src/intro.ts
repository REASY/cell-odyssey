import type {
  createPlayer,
  PreviewFrame,
  PreviewReply,
  PreviewStart,
  PreviewState,
} from './preview-player';
import { handheld } from './space/resolution';
import { frameRate } from './frame-rate';
import { destinations, lastScene, skipIntro, type Destination } from './navigation';

const labels: Record<Destination, string> = {
  cell: 'Saccharomyces cerevisiae',
  metabolism: 'Mitochondrial network',
  cycle: 'Budding yeast',
  cinema: 'ATP synthase',
};
const cards = destinations.map((id) =>
  document.querySelector<HTMLAnchorElement>('nav [data-scene="' + id + '"]')!,
);
const stage = document.querySelector<HTMLElement>('#preview')!;
const status = document.getElementById('preview-status')!;
let canvas = document.querySelector<HTMLCanvasElement>('#specimen')!;
const caption = document.getElementById('subject')!;
const still = document.querySelector<HTMLImageElement>('#still')!;
const motion = document.querySelector<HTMLButtonElement>('#motion')!;
const skip = document.querySelector<HTMLInputElement>('#skip')!;
const fps = document.getElementById('fps')!;
const record = frameRate(fps);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let selected = lastScene();
let playing = !reduce.matches;
let update: ((state: PreviewState) => void) | undefined;
let timer: number | undefined;
let opening = false;

function previewStatus(message?: string) {
  if (opening) return;
  if (message) status.textContent = message;
  status.hidden = !message;
  stage.setAttribute('aria-busy', String(!!message));
  fps.hidden = !!message || motion.hidden;
}

function fail(error: unknown) {
  console.warn('A Cell Odyssey preview unavailable', error);
  update = undefined;
  motion.hidden = true;
  previewStatus();
  canvas.classList.remove('ready');
}
function refresh() {
  update?.({
    scene: selected,
    playing,
    visible: !document.hidden,
    width: canvas.clientWidth,
    height: canvas.clientHeight,
    density: devicePixelRatio,
  });
}
function present({ scene, backend, opacity }: PreviewFrame) {
  if (scene !== selected) return;
  if (!canvas.classList.contains('ready')) {
    performance.mark('innercosmos-preview-ready');
    canvas.classList.add('ready');
  }
  if (canvas.dataset.scene !== scene) {
    canvas.dataset.scene = scene;
    canvas.classList.remove('changing');
    canvas.style.removeProperty('--cycle');
  }
  if (canvas.dataset.engine !== backend) canvas.dataset.engine = backend;
  if (scene === 'cycle') canvas.style.setProperty('--cycle', String(opacity));
  if (!status.hidden) previewStatus();
  record();
}

const dots = destinations.map((id, i) => {
  const a = cards[i]!;
  const title = a.querySelector('strong')!.textContent!;
  const dot = document.createElement('button');
  dot.title = title;
  dot.setAttribute('aria-label', 'Preview ' + title);
  dot.onclick = () => select(id);
  document.getElementById('steps')!.append(dot);
  a.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && id !== selected) select(id);
  });
  a.onfocus = () => select(id);
  a.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    previewStatus('Opening ' + title + '…');
    opening = true;
  });
  return dot;
});

function select(id: Destination) {
  selected = id;
  destinations.forEach((name, i) => {
    if (id === name) cards[i]!.setAttribute('aria-current', 'true');
    else cards[i]!.removeAttribute('aria-current');
    dots[i]!.setAttribute('aria-pressed', String(id === name));
  });
  const src = cards[destinations.indexOf(id)]!.dataset.still;
  if (src) still.src = src;
  else still.removeAttribute('src');
  caption.textContent = labels[id];
  caption.classList.toggle('species', id === 'cell');
  clearTimeout(timer);
  const current = canvas.dataset.scene;
  canvas.classList.toggle('changing', !!current && current !== id);
  if (current === id) {
    previewStatus();
    refresh();
  } else timer = window.setTimeout(refresh, reduce.matches ? 0 : 145);
}
function step(delta: number) {
  const i = (destinations.indexOf(selected) + delta + destinations.length) % destinations.length;
  select(destinations[i]!);
  return i;
}
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft'].includes(e.key)) {
    e.preventDefault();
    const i = step(e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1);
    cards[i]!.focus({ preventScroll: true });
  } else if (e.key === 'Enter' && e.target === document.body) {
    cards[destinations.indexOf(selected)]!.click();
  }
});

let start: PointerEvent | undefined;
stage.onpointerdown = (e) => {
  if (!e.isPrimary) return;
  start = e;
  stage.setPointerCapture(e.pointerId);
};
stage.onpointercancel = () => {
  start = undefined;
};
// Consume a horizontal swipe here so the browser doesn't treat the next
// tap on a scene link as a request to stop inertial scrolling.
stage.addEventListener(
  'touchmove',
  (e) => {
    if (!start || !e.cancelable || e.touches.length !== 1) return;
    const touch = e.touches[0]!;
    if (Math.abs(touch.clientX - start.clientX) > Math.abs(touch.clientY - start.clientY))
      e.preventDefault();
  },
  { passive: false },
);
stage.onpointerup = (e) => {
  if (!start || start.pointerId !== e.pointerId) return;
  const dx = e.clientX - start.clientX,
    dy = e.clientY - start.clientY;
  start = undefined;
  if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
};

function play(run: boolean) {
  playing = run;
  const action = playing ? 'Pause preview' : 'Play preview';
  motion.title = action;
  motion.setAttribute('aria-label', action);
  motion.classList.toggle('paused', !playing);
  refresh();
}
motion.onclick = () => play(!playing);
reduce.onchange = () => play(!reduce.matches);
skip.checked = skipIntro();
skip.onchange = () => {
  if (skipIntro(skip.checked) !== skip.checked) {
    skip.checked = false;
    skip.labels![0]!.querySelector('span')!.textContent = 'Startup preference unavailable';
    skip.disabled = true;
  }
};
document.addEventListener('visibilitychange', refresh);
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  opening = false;
  previewStatus(
    !motion.hidden && canvas.dataset.scene !== selected ? 'Loading 3D preview…' : undefined,
  );
  refresh();
});
new ResizeObserver(refresh).observe(stage);
play(playing);
select(selected);
performance.mark('innercosmos-menu-ready');

export function startPreview(player: typeof createPlayer, inlineSource?: string) {
  // Paint the still before beginning any main-thread fallback.
  requestAnimationFrame(() => window.setTimeout(start, 0));
  let worker: Worker | undefined;
  function fallback(error?: unknown) {
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
    if (error) console.warn('Preview worker unavailable, using local rendering', error);
    // A canvas cannot be reclaimed after transferring control to a worker.
    if (worker) {
      const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
      canvas.replaceWith(replacement);
      canvas = replacement;
    }
    update = player(canvas, handheld, present, fail);
    refresh();
  }
  function start() {
    if (!navigator.gpu || !canvas.transferControlToOffscreen || typeof Worker === 'undefined')
      return fallback();
    try {
      if (!inlineSource) {
        worker = new Worker(new URL('./preview.worker.js', import.meta.url), {
          type: 'module',
          name: 'preview',
        });
      } else {
        const url = URL.createObjectURL(new Blob([inlineSource], { type: 'text/javascript' }));
        try {
          worker = new Worker(url, { name: 'preview' });
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      const thread = worker;
      thread.onmessageerror = () => fallback('Unreadable preview frame');
      thread.onerror = (event) => {
        event.preventDefault();
        fallback(event.message);
      };
      thread.onmessage = ({ data }: MessageEvent<PreviewReply>) => {
        if ('error' in data) fallback(data.error);
        else present(data);
      };
      const surface = canvas.transferControlToOffscreen();
      thread.postMessage({ canvas: surface, mobile: handheld } satisfies PreviewStart, [surface]);
      update = (state) => thread.postMessage(state);
      refresh();
    } catch (error) {
      fallback(error);
    }
  }
}

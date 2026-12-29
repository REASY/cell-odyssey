import { remember } from './navigation';
import { END } from './protocol';
import { type Chapter, liveMotion, illustrationMs, filmMsPerSecond } from './cinema/live';
import { fullscreenControls } from './space/gestures';
import * as T from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { z } from 'zod';
import { frameRate } from './frame-rate';
import { renderControls } from './space/render-controls';
import { dimensions, handheld } from './space/resolution';
import { showStructure } from './space/structure';
import { Display } from './space/display';
import { icon } from './space/catalog';
import { microscopyEnvironment } from './space/optics';
import { backdrop, suspension } from './cinema/immersion';
import { lens } from './cinema/lens';
import { type Sequence, molecularDetail, turn, V } from './cinema/molecules';
import { transport } from './cinema/transport';
import { synthesis } from './cinema/synthesis';
import { translation } from './cinema/translation';
import { replication } from './cinema/replication';
import { pump } from './cinema/pump';
import { proteasome } from './cinema/proteasome';
import { fusion } from './cinema/fusion';
import { sceneNotes } from './cinema/notes';

const chapters = {
  transport: {
    title: 'Cargo transport',
    location: 'Cytoplasm',
    build: transport,
    caption:
      'A Myo2 motor steps along an actin cable, carrying a secretory vesicle toward the growing bud.',
  },
  synthesis: {
    title: 'ATP synthesis',
    location: 'Mitochondrion',
    build: synthesis,
    caption:
      'Protons flow through ATP synthase. The turning shaft drives changes in the head that form and release ATP.',
  },
  translation: {
    title: 'Protein synthesis',
    location: 'Ribosome',
    build: translation,
    caption:
      'The ribosome reads messenger RNA three bases at a time. Transfer RNAs deliver amino acids for the growing protein.',
  },
  replication: {
    title: 'DNA unwinding',
    location: 'Replication fork',
    build: replication,
    caption:
      'The CMG helicase separates parental DNA. One template threads the motor while its partner passes outside.',
  },
  pump: {
    title: 'Proton pumping',
    location: 'Plasma membrane',
    build: pump,
    caption:
      'Six Pma1 pumps share a ring. Each uses ATP to move protons out of the yeast cell through its own transport path.',
  },
  proteasome: {
    title: 'Protein recycling',
    location: '26S proteasome',
    build: proteasome,
    caption:
      'Six ATPases pull an unfolded protein into the 20S core, where enzymes cut the chain into peptides.',
  },
  fusion: {
    title: 'Vesicle fusion',
    location: 'Bud cortex',
    build: fusion,
    caption:
      'SNARE proteins draw two membranes together. A pore opens and cargo flows into the space beneath the cell wall.',
  },
};
const sceneId = z.enum(Object.keys(chapters) as Chapter[]);
const get = (id: string) => document.getElementById(id)!;
const button = (id: string) => get(id) as HTMLButtonElement;
const canvas = get('film') as HTMLCanvasElement;
const seek = get('seek') as HTMLInputElement;
const speed = get('speed') as HTMLSelectElement;
const trackTime = z.coerce
  .number()
  .min(0)
  .max(END * filmMsPerSecond);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(32, 1, 0.04, 96);
const controls = new OrbitControls(camera, canvas);
const dust = suspension();
const sequences = new Map<Chapter, Sequence>();
let chapter: Sequence;
let resolveDetail: ReturnType<typeof molecularDetail>;
let time = 0;
let playing = false;
let rate = 1;
let guided = true;
let changed = true;
let width = 0;
let height = 0;

scene.environment = microscopyEnvironment();
scene.environmentIntensity = 0.38;
const background = backdrop();
scene.background = background;
const region = new T.Vector4(0, 0, 1, 1);
const water = new T.Fog(0x0b3348, 20, 34);
scene.fog = water;
const key = new T.DirectionalLight(0xffebcf, 2.95);
key.position.set(-5, 6, 2);
// Keep the two light setups stable so a preset switch reuses compiled materials.
const shadowKey = key.clone();
shadowKey.visible = false;
shadowKey.position.multiplyScalar(2);
shadowKey.castShadow = true;
shadowKey.shadow.mapSize.setScalar(handheld ? 1024 : 4096);
Object.assign(shadowKey.shadow.camera, {
  left: -9,
  right: 9,
  top: 9,
  bottom: -9,
  near: 1,
  far: 32,
});
shadowKey.shadow.camera.updateProjectionMatrix();
shadowKey.shadow.bias = -0.00015;
shadowKey.shadow.normalBias = 0.007;
shadowKey.shadow.radius = 6;
// The grazing light should reveal surface detail without blacking out
// the back of each cleft. Contact shading is already applied by the lens.
shadowKey.shadow.intensity = 0.21;
scene.add(shadowKey);
const rim = new T.DirectionalLight(0x86fff6, 3.8);
rim.position.set(3, 4, -6);
const bounce = new T.DirectionalLight(0xff7145, 0.69);
bounce.position.set(1, -4, 1);
scene.add(key, rim, bounce, new T.HemisphereLight(0xb8edff, 0x544594, 0.44), dust.mesh, dust.crowd);
controls.zoomToCursor = true;
controls.maxTargetRadius = 7;
controls.minDistance = 1.4;
controls.maxDistance = 42;
controls.addEventListener('start', () => {
  guided = false;
});
controls.addEventListener('change', () => {
  changed = true;
});

const notes = sceneNotes();
const strip = get('chapters');
function centerSelection() {
  const active = strip.querySelector<HTMLElement>('[aria-pressed=true]')!;
  strip.scrollLeft = active.offsetLeft + (active.offsetWidth - strip.clientWidth) / 2;
}
new ResizeObserver(centerSelection).observe(strip);
let selected: Chapter = 'transport';
const motion = liveMotion((target) => {
  if (target !== undefined) time = target;
  changed = true;
});
function enableShadows() {
  chapter.root.traverse((mesh) => {
    if (mesh instanceof T.Mesh && !mesh.material.transparent)
      mesh.castShadow = mesh.receiveShadow = true;
  });
}
function choose(id: Chapter) {
  const spec = chapters[id];
  const previous = sequences.get(id);
  const sequence = previous ?? spec.build();
  if (chapter) scene.remove(chapter.root);
  selected = id;
  chapter = sequence;
  if (!previous) {
    enableShadows();
    sequences.set(id, chapter);
  }
  scene.add(chapter.root);
  resolveDetail = molecularDetail(chapter.root);
  const index = sceneId.options.indexOf(id);
  const ordinal = (n: number) => String(n).padStart(2, '0');
  get('number').textContent = ordinal(index + 1) + ' / ' + ordinal(sceneId.options.length);
  notes.show(id, spec.title);
  button('backbone').hidden = !chapter.backbone;
  button('backbone').setAttribute('aria-pressed', 'false');
  chapter.backbone?.(false);
  get('location').textContent = spec.location;
  document.querySelector('h1')!.textContent = spec.title;
  get('caption').textContent = spec.caption;
  get('scene-labels').replaceChildren(
    ...chapter.labels.map(({ name, side }) => {
      const label = document.createElement('span');
      label.hidden = true;
      label.textContent = name;
      label.className = side === -1 ? 'left' : 'right';
      return label;
    }),
  );
  for (const el of document.querySelectorAll<HTMLElement>('[data-scene]'))
    el.setAttribute('aria-pressed', String(el.dataset.scene === id));
  centerSelection();
  if (!motion.live()) time = 0;
  guided = true;
  changed = true;
}

function play(active: boolean) {
  if (active && motion.stopped(time)) time = motion.seek(0) ?? 0;
  playing = active;
  button('play').innerHTML = icon(playing ? 'pause' : 'play');
  button('play').title = playing ? 'Pause' : 'Play';
  button('play').setAttribute('aria-label', button('play').title);
}

function zoom(direction: number) {
  guided = false;
  if (direction > 0) controls.dollyIn(0.8);
  else controls.dollyOut(0.8);
  controls.update();
}

const fullscreen = fullscreenControls(() => hideControls(false));
function hideControls(hide: boolean) {
  if (handheld) fullscreen(hide);
  if (hide) renders.dismiss();
  document.body.classList.toggle('clean', hide);
  canvas.focus({ preventScroll: true });
}

for (const el of document.querySelectorAll<HTMLElement>('[data-icon]'))
  el.innerHTML = icon(el.dataset.icon!);
for (const el of document.querySelectorAll<HTMLButtonElement>('[data-scene]'))
  el.onclick = () => choose(sceneId.parse(el.dataset.scene));
function stepScene(offset: number) {
  const ids = sceneId.options;
  choose(ids[(ids.indexOf(selected) + offset + ids.length) % ids.length]!);
}
button('previous-scene').onclick = () => stepScene(-1);
button('next-scene').onclick = () => stepScene(1);
button('backbone').onclick = () => {
  const show = button('backbone').getAttribute('aria-pressed') !== 'true';
  chapter.backbone?.(show);
  if (show) enableShadows();
  button('backbone').setAttribute('aria-pressed', String(show));
  resolveDetail = molecularDetail(chapter.root);
  changed = true;
};
notes.open.onclick = () => {
  play(false);
  notes.dialog.showModal();
};
button('play').onclick = () => play(!playing);
button('restart').onclick = () => {
  time = motion.seek(0) ?? 0;
  changed = true;
};
seek.oninput = () => {
  play(false);
  time = motion.seek(trackTime.parse(seek.value)) ?? time;
  changed = true;
};
speed.onchange = () => {
  rate = z.coerce.number().min(0.25).max(2).parse(speed.value);
};
button('plus').onclick = () => zoom(1);
button('minus').onclick = () => zoom(-1);
button('home').onclick = () => {
  guided = true;
  changed = true;
};
button('labels').onclick = () => {
  const labels = get('scene-labels');
  labels.hidden = !labels.hidden;
  button('labels').setAttribute('aria-pressed', String(!labels.hidden));
  changed = true;
};
button('clean').onclick = () => hideControls(true);
button('show').onclick = () => hideControls(false);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) play(false);
});
document.addEventListener('keydown', (e) => {
  if (renders.busy || notes.dialog.open) return;
  if (e.key === 'Escape' && renders.dismiss()) return;
  if (e.ctrlKey || e.metaKey || e.altKey || button('play').disabled) return;
  if (e.key === 'Escape') hideControls(false);
  if (e.key === 'h') hideControls(!document.body.classList.contains('clean'));
  if (e.target !== canvas && e.target !== document.body) return;
  if (e.code === 'Space') {
    e.preventDefault();
    play(!playing);
  }
  if (e.key === 'Home') button('home').click();
  if (e.key === '+' || e.key === '=') zoom(1);
  if (e.key === '-') zoom(-1);
  if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    guided = false;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      controls.rotateUp(e.key === 'ArrowUp' ? 0.12 : -0.12);
    else controls.rotateLeft(e.key === 'ArrowLeft' ? 0.12 : -0.12);
    controls.update();
  }
});

function annotate() {
  const durationMs = motion.duration();
  if (seek.max !== String(durationMs)) {
    seek.max = String(durationMs);
    document.querySelector('.duration')!.textContent =
      '0:' + String(Math.floor(durationMs / 1000)).padStart(2, '0');
  }
  seek.value = String(Math.round(time));
  seek.style.setProperty('--progress', (time / durationMs) * 100 + '%');
  const clock = '0:' + String(Math.floor(time / 1000)).padStart(2, '0');
  if (get('time').textContent !== clock) get('time').textContent = clock;
  const labels = get('scene-labels');
  if (labels.hidden) return;
  const occupied: number[] = [];
  for (const [i, { anchor, side }] of chapter.labels.entries()) {
    const point = anchor.getWorldPosition(new V()).project(camera);
    const label = labels.children[i] as HTMLElement;
    const x = ((point.x + 1) * width) / 2;
    const y = ((1 - point.y) * height) / 2;
    const reserved = Math.abs(y - height / 2) < 112 ? 56 + Math.max(14, width * 0.04) : 0;
    const space = side < 0 ? x : width - x - reserved;
    label.hidden =
      point.z > 1 ||
      point.z < -1 ||
      x < 0 ||
      x > width ||
      y < 100 ||
      y > height - 115 ||
      (side < 0 && y > height - 315) ||
      space < 138 ||
      occupied.some((n) => Math.abs(n - y) < 34);
    if (!label.hidden) {
      occupied.push(y);
      label.style.left = x + 'px';
      label.style.top = y + 'px';
      label.style.setProperty('--line', Math.min(0.17 * width, space - 132) + 'px');
    }
  }
}

function pose() {
  const phase = time / illustrationMs;
  const signal = motion.pose(selected, time);
  chapter.pose(signal.phase, signal.activity);
  if (guided) {
    const theta = phase * turn;
    // Leave room between the two-row header and caption on phones.
    const compact = width <= 800 && height > 540;
    const fit = compact ? Math.max(1, 0.62 / camera.aspect, (0.82 * height) / (height - 330)) : 1;
    const portrait = compact && camera.aspect < 0.82 ? chapter.framing : undefined;
    // Keep the front transport site of a deep assembly in the focal plane.
    const depth = chapter.framing?.focusZ ?? 0;
    const range = (16.7 + 0.54 * Math.cos(theta)) * fit * (portrait ? 1.16 : 1);
    const y = compact ? 0.24 - (45 * camera.getViewSize(range, new T.Vector2()).y) / height : 0.18;
    controls.target.set(
      portrait?.portraitX ?? -Math.min(1.58, Math.max(0, camera.aspect - 0.78) * 1.8),
      y,
      depth,
    );
    camera.position
      .setFromSphericalCoords(
        range - depth,
        Math.PI / 2 - 0.055 - 0.105 * Math.sin(theta),
        0.22 * Math.sin(theta),
      )
      .add(controls.target);
    controls.update();
  }
  const distance = controls.getDistance();
  water.near = distance + 1.8;
  water.far = distance + 14.8;
  dust.advance(phase, camera);
  dust.focus.value = distance;
  return distance;
}

function failure(cause: unknown) {
  document.body.classList.remove('clean');
  play(false);
  get('loading').hidden = true;
  get('error').hidden = false;
  get('error').textContent = 'Molecular renderer unavailable · ' + String(cause);
  for (const control of document.querySelectorAll<
    HTMLInputElement | HTMLButtonElement | HTMLSelectElement
  >('button,select,input'))
    control.disabled = true;
}

const display = new Display<[range: number]>(
  canvas,
  (renderer, gpu) => {
    renderer.shadowMap.enabled = gpu;
    shadowKey.intensity = key.intensity * (gpu ? 1.105 : 1);
    renderer.shadowMap.type = T.PCFShadowMap;
    return lens(renderer, scene, camera, region);
  },
  () => {
    changed = true;
  },
  failure,
);
const recordFrame = frameRate(get('fps'));
const budget = display.budget;
showStructure(camera, budget.quality);
let density = 0;
let backend = '';
const size = (still = false) => display.size({ width, height }, still);
const renders = renderControls(
  {
    setQuality(next, limit) {
      budget.select(next, limit);
      showStructure(camera, budget.quality);
      shadowKey.visible = budget.quality === 'ultra';
      key.visible = !shadowKey.visible;
      density = 0;
      changed = true;
    },
    capture(progress, signal) {
      // Bind the complete pose once, including any scrub or orbit since the
      // last draw. Each subframe then sees exactly the same loop phase.
      const range = pose();
      return display.capture(
        {
          target: size(true),
          quality: budget.quality,
          camera,
          background,
          region,
          frame: (h) => {
            resolveDetail(camera, h);
            return [range];
          },
        },
        progress,
        signal,
      );
    },
  },
  () => `cell-odyssey-${selected}-${Math.round(time)}ms.png`,
);

async function start() {
  remember('cinema');
  await display.init();
  button('save').onclick = renders.save;
  motion.init();
  const sceneName = new URLSearchParams(location.hash.split('?')[1]).get('scene');
  choose(sceneId.safeParse(sceneName).data ?? 'transport');
  play(!reduced.matches && !motion.handedOff);
  let last = performance.now();
  const frame = (now: number) => {
    if (!budget.due(now)) {
      requestAnimationFrame(frame);
      return;
    }
    const dt = Math.min(150, Math.max(0, now - last));
    last = now;
    if (renders.busy || !canvas.clientWidth || !canvas.clientHeight) {
      requestAnimationFrame(frame);
      return;
    }
    if (
      width !== canvas.clientWidth ||
      height !== canvas.clientHeight ||
      density !== devicePixelRatio ||
      backend !== display.backend
    ) {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      density = devicePixelRatio;
      backend = display.backend;
      const live = size();
      const still = dimensions(size(true));
      display.resize(live);
      get('live-size').textContent = dimensions(live);
      get('still-size').textContent = still;
      button('save').title = 'Save frame as PNG · ' + still;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      changed = true;
    }
    if (playing) {
      time = motion.advance(time, dt * rate);
      if (motion.stopped(time)) {
        changed = true;
        play(false);
      }
    }
    if (display.backend && (changed || playing)) {
      try {
        const range = pose();
        resolveDetail(camera, canvas.height);
        if (display.draw(range)) {
          recordFrame();
          annotate();
          if (get('engine').textContent !== display.backend) {
            button('save').disabled = false;
            button('quality').disabled = false;
            get('loading').hidden = true;
            get('engine').textContent = display.backend;
            get('engine').title = display.reason;
          }
          changed = false;
          if (budget.presented(now)) {
            showStructure(camera, budget.quality);
            density = 0;
          }
        }
      } catch (e) {
        failure(e);
        return;
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
void start().catch(failure);

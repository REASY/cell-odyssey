import * as T from 'three/webgpu';
import type { Destination } from './navigation';
import { Anatomy } from './space/anatomy';
import { assemblyDetail } from './space/assemblies';
import { Display } from './space/display';
import { Exterior } from './space/exterior';
import { microscopy } from './space/lighting';
import { Medium } from './space/medium';
import { microscopyEnvironment } from './space/optics';
import { handheld } from './space/resolution';
import { showStructure } from './space/structure';
import { Traffic } from './space/traffic';
import type { Part } from './space/catalog';

// The launcher has its own illustration clock. A single scene, camera and
// presentation pipeline serve all four views, independent of experiment time.
async function rotor() {
  const [{ synthesis }, { molecularDetail }, { suspension, backdrop }] = await Promise.all([
    import('./cinema/synthesis'),
    import('./cinema/molecules'),
    import('./cinema/immersion'),
  ]);
  const enzyme = synthesis();
  const dust = suspension();
  enzyme.root.add(dust.mesh, dust.crowd);
  return { ...enzyme, dust, background: backdrop(), resolve: molecularDetail(enzyme.root) };
}

function specimen() {
  const cell = new Anatomy();
  const wall = new Exterior();
  const detail = assemblyDetail(cell.root);
  const traffic = new Traffic();
  const absent = new Traffic(0.31, 1).snapshot();
  const hidden = new Set<Part>();
  const root = new T.Group();
  root.add(cell.root, wall.root);
  cell.visibility(hidden, false);
  wall.display('open');
  cell.continuousWall(true);

  function animate(id: Destination, t: number, dt: number, phase: number) {
    const budding = id === 'cycle';
    const fraction = T.MathUtils.smoothstep(phase, 0.06, 0.82);
    const separation = budding ? T.MathUtils.smoothstep(phase, 0.82, 0.97) : 0;
    const budRadius = budding ? 0.48 + 0.26 * fraction : 0.31;
    cell.update({
      budRadius,
      separation,
      nucleus: budding ? T.MathUtils.smoothstep(phase, 0.28, 0.78) : 0,
      damage: 0,
      voltage: 0.95,
      uptake: 0.34,
      flow: t,
      pyruvate: 0.24,
      atp: 1.84,
      traffic: budding ? absent : traffic.advance(dt, 0.8, budRadius, 0),
    });
    wall.update(budRadius, separation);
  }
  function resolve(camera: T.PerspectiveCamera, height: number) {
    cell.resolveDetail(camera, height);
    detail(camera, height);
  }
  return { root, animate, resolve, focus: cell.anchor('mitochondria') };
}

export async function preview(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  initial: Destination,
  refresh: () => void,
  fail: (e: unknown) => void,
) {
  const camera = new T.PerspectiveCamera(31, 1, 0.035, 140);
  const scene = new T.Scene();
  const medium = new Medium();
  const fog = new T.Fog(0x050d1e, 10, 14);
  const key = new T.DirectionalLight(0xffe4ca, 2.55);
  key.position.set(-4.2, 5.7, 3.5);
  const rim = new T.DirectionalLight(0x72ddff, 2.14);
  rim.position.set(2.1, -0.9, -3.1);
  const glow = new T.PointLight(0xff9c51, 0.52, 2.5, 1.17);
  glow.position.set(-1.45, -0.95, 1.46);
  scene.add(medium.motes, key, rim, glow, new T.HemisphereLight(0x8cd6ff, 0x3b1d5a, 0.35));
  scene.fog = fog;
  scene.environment = microscopyEnvironment();
  scene.environmentIntensity = 0.4;
  const display = new Display<[number, boolean, boolean]>(
    canvas,
    (renderer, gpu) => {
      if (gpu) return microscopy(renderer, scene, camera, new T.Vector4(0, 0, 1, 1));
      renderer.toneMapping = T.NeutralToneMapping;
      return { render: () => renderer.render(scene, camera), dispose() {} };
    },
    refresh,
    fail,
    !handheld,
  );
  display.budget.select('auto', false);

  let cell: ReturnType<typeof specimen> | undefined;
  let enzyme: Awaited<ReturnType<typeof rotor>> | undefined;
  let pendingRotor: ReturnType<typeof rotor> | undefined;
  async function prepare(id: Destination) {
    if (id === 'cinema') {
      if (!enzyme) {
        const model = await (pendingRotor ??= rotor());
        if (!enzyme) scene.add(model.root);
        enzyme = model;
      }
    } else {
      if (!cell) {
        cell = specimen();
        scene.add(cell.root);
      }
    }
  }

  // Request the graphics adapter before CPU geometry generation. It can
  // initialize in the browser GPU process while the worker builds its meshes.
  await Promise.all([display.init(), prepare(initial)]);

  let w = 0,
    h = 0;
  let water: T.Texture;
  const target = new T.Vector3();
  function draw(
    id: Destination,
    t: number,
    dt: number,
    now: number,
    width: number,
    height: number,
    density: number,
  ) {
    if (!width || !height) return false;
    if (width !== w || height !== h) {
      w = width;
      h = height;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      display.resize(display.size({ width, height }, false, density));
      water = medium.resize(w, h);
    }
    let opacity = 1;
    const film = id === 'cinema';
    medium.motes.visible = !film;
    scene.background = film ? enzyme!.background : water;
    if (cell) cell.root.visible = !film;
    if (enzyme) enzyme.root.visible = film;
    showStructure(camera, display.budget.quality);
    const drift = Math.sin(t * 0.23);
    let yaw = 0.26 * drift - 0.06;
    let pitch = -0.06 + 0.1 * Math.sin(t * 0.32);
    let range = Math.max(12.2, 13.2 / camera.aspect);
    target.set(0.21, 0.01, 0);
    if (film) {
      range = Math.max(19, 16.4 / camera.aspect);
      target.set(0.16, 0.32, 0);
      pitch = 0.09 + 0.08 * drift;
      enzyme!.pose((t / 12 + 0.17) % 1);
    } else {
      const phase = (t / 16 + 0.53) % 1;
      cell!.animate(id, t, dt, phase);
      if (id === 'metabolism') {
        target.copy(cell!.focus);
        range = Math.max(3.55, 4.65 / camera.aspect);
        pitch = 0.04;
        yaw = 0.18 * drift;
      } else if (id === 'cycle') {
        // Fade across the return from separated cells to the next small bud.
        opacity = T.MathUtils.smoothstep(Math.min(phase, 1 - phase), 0, 0.03);
        const departure = T.MathUtils.smoothstep(phase, 0.78, 0.97);
        target.set(1.03 + 0.25 * departure, 0.72, 0);
        range = Math.max(14.8, 17.5 / camera.aspect) * (1 + 0.1 * departure);
      }
    }
    range *= 1 + 0.012 * Math.sin(t * 0.47);
    camera.position.setFromSphericalCoords(range, Math.PI / 2 - pitch, yaw).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    fog.near = range + (film ? 1.8 : -0.96);
    fog.far = range + (film ? 14.8 : 2.48);
    fog.color.setHex(film ? 0x0b3348 : 0x050d1e);
    if (film) {
      enzyme!.dust.advance(t / 12, camera);
      enzyme!.dust.focus.value = range;
      enzyme!.resolve(camera, canvas.height);
    } else {
      medium.update(range, true, t);
      cell!.resolve(camera, canvas.height);
    }
    const rendered = display.draw(range, true, false);
    if (rendered && display.budget.presented(now)) w = 0;
    return rendered ? opacity : false;
  }
  return { prepare, draw, backend: () => display.backend };
}

import * as T from 'three/webgpu';
import {
  attribute,
  cameraViewMatrix,
  color,
  float,
  mix,
  positionLocal,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { random, spiral, turn, V } from './molecules';
import { thermalPath } from './thermal';
import { handheld } from '../space/resolution';
import { detailAt } from '../space/structure';

// Integrate a fan of soft shafts into a low-frequency background once. The
// scattering particles below are in world space and move with perspective.
export function backdrop() {
  const canvas =
    typeof document === 'undefined'
      ? new OffscreenCanvas(1536, 1024)
      : document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(canvas.width, canvas.height);
  ctx.fillStyle = '#020711';
  ctx.fillRect(0, 0, 1, 1);
  ctx.globalCompositeOperation = 'lighter';
  function pool(x: number, y: number, radius: number, rgb: string) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, rgb);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1, 1);
  }
  pool(0.36, -0.05, 1, '#0a727e');
  pool(0.29, -0.04, 0.43, '#39898d');
  pool(0.71, 0.51, 0.56, '#06375c');
  pool(0.94, 0.96, 0.58, '#280d3e');
  pool(0.03, 0.38, 0.5, '#052036');
  const rnd = random(9731);
  for (let i = 0; i < 74; i++) {
    ctx.save();
    ctx.translate(rnd() * 0.82 - 0.05, -0.1);
    ctx.transform(1, 0, 0.29 + rnd() * 0.42, 1, 0, 0);
    const w = 0.005 + rnd() ** 2 * 0.14;
    const line = ctx.createLinearGradient(-w, 0, w, 0);
    line.addColorStop(0, 'transparent');
    line.addColorStop(0.5, '#69e1ff');
    line.addColorStop(1, 'transparent');
    ctx.fillStyle = line;
    ctx.globalAlpha = 0.017 * rnd();
    ctx.fillRect(-w, 0, 2 * w, 1.2);
    ctx.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function haloMap() {
  const c =
    typeof document === 'undefined'
      ? new OffscreenCanvas(128, 128)
      : document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  [1, 0.63, 0.34, 0.19, 0.11, 0.055, 0.023, 0.008, 0].forEach((a, i) =>
    g.addColorStop(i / 8, 'rgba(255,255,255,' + a + ')'),
  );
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(c);
}
const flare = haloMap();

export function halo(parent: T.Object3D, tint: string, extent: number, intensity: number) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: flare,
      color: tint,
      opacity: intensity,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  sprite.scale.setScalar(extent);
  sprite.renderOrder = 5;
  parent.add(sprite);
  return sprite;
}

// Soluble proteins behind the illustrated mechanism. Each cluster of
// lobes drifts as one body. Fade its extent near the focal slab to keep
// both sides of the machine accessible when orbiting or zooming through it.
function crowding(focus: T.Node<'float'>, dense: boolean) {
  const rng = random(dense ? 18645 : 6672);
  const count = (dense ? 1850 : 880) / (handheld ? 2 : 1);
  const lobes = dense ? 13 : 9;
  const geometry = new T.IcosahedronGeometry(1, 0);
  geometry.setAttribute('normal', geometry.getAttribute('position'));
  const material = new T.MeshStandardNodeMaterial({
    roughness: 0.61,
    emissive: 0x093345,
    emissiveIntensity: 0.7,
  });
  const mesh = new T.InstancedMesh(geometry, material, count * lobes);
  const centers = new Float32Array(count * lobes * 4);
  const pose = new T.Matrix4();
  const pigment = new T.Color();
  const palette = ['#22738b', '#5f668e', '#97614c', '#28766e', '#345785'];
  const walk = random(dense ? 69186 : 80123);
  const paths: Array<{ center: T.Vector3; sample: ReturnType<typeof thermalPath> }> = [];
  for (let i = 0; i < count; i++) {
    const center = spiral(i, count).multiplyScalar(5.4 + 8.6 * rng());
    const size = 0.1 + 0.32 * rng() ** 2;
    paths.push({ center, sample: thermalPath(walk, 5 * size, 5, 0.42) });
    const axis = new V(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();
    const base = palette[Math.floor(rng() * palette.length)]!;
    for (let j = 0; j < lobes; j++) {
      const index = i * lobes + j;
      const offset = spiral(j, lobes).multiplyScalar(size * (0.42 + 0.29 * rng()));
      offset.addScaledVector(axis, offset.dot(axis) * 0.63);
      const r = size * (0.39 + 0.34 * rng());
      mesh.setMatrixAt(index, pose.makeScale(r, r * 0.88, r).setPosition(offset));
      mesh.setColorAt(index, pigment.set(base).multiplyScalar(0.54 + 0.55 * rng()));
      centers.set([center.x, center.y, center.z, 1 + (i % 3)], 4 * index);
    }
  }
  const coords = new T.InstancedBufferAttribute(centers, 4);
  coords.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('cluster', coords);
  const center = attribute('cluster', 'vec4').xyz;
  const behind = cameraViewMatrix.mul(vec4(center, 1)).z.negate().sub(focus);
  material.positionNode = center.add(positionLocal.mul(behind.smoothstep(2.9, 5.2)));
  mesh.frustumCulled = false;
  detailAt(mesh, dense ? 'ultra' : 'high');
  const offset = new V();
  let previous = NaN;
  function advance(phase: number) {
    if (previous === phase) return;
    previous = phase;
    for (let i = 0; i < paths.length; i++) {
      const { center, sample } = paths[i]!;
      sample(phase, offset);
      offset.add(center);
      for (let j = 0; j < lobes; j++) offset.toArray(centers, 4 * (i * lobes + j));
    }
    coords.needsUpdate = true;
  }
  return { mesh, advance };
}

export function suspension() {
  const count = 3350;
  const data = new Float32Array(count * 4);
  const rnd = random(824118);
  for (let i = 0; i < count; i++) {
    const p = new V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
    p.setLength(2.9 + rnd() * 19);
    data.set([p.x, p.y, p.z, rnd()], i * 4);
  }
  const g = new T.PlaneGeometry();
  g.setAttribute('site', new T.InstancedBufferAttribute(data, 4));
  const material = new T.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: T.AdditiveBlending,
  });
  const phase = uniform(0);
  const focus = uniform(16);
  const site = attribute('site', 'vec4');
  const cycle = phase.mul(turn).mul(site.w.mul(3).floor().add(1));
  const p = site.xyz.add(
    site.zxy
      .mul(9)
      .add(vec3(cycle, cycle.negate(), cycle.mul(2)))
      .sin()
      .mul(0.43),
  );
  const z = cameraViewMatrix.mul(vec4(p, 1)).z.negate();
  const blur = z.sub(focus).abs().div(z.max(1)).min(1.3);
  const mass = site.w.pow(4);
  material.positionNode = p;
  material.scaleNode = vec2(blur.mul(0.33).add(0.065).add(mass.mul(0.13)));
  const r = uv().sub(0.5).length().mul(2);
  const disc = r.smoothstep(0.35, 1).oneMinus();
  const rim = r.sub(0.7).abs().smoothstep(0, 0.23).oneMinus();
  const core = r.mul(r).mul(-14).exp();
  const kernel = mix(core, disc.mul(rim.mul(0.42).add(0.38)), blur.smoothstep(0.05, 0.44));
  const cool = mix(color('#23aaca'), color('#82fff0'), p.y.smoothstep(-5, 4));
  material.colorNode = mix(cool, color('#ffbb5e'), site.x.mul(17).sin().smoothstep(0.62, 0.84));
  material.opacityNode = kernel
    .mul(mass.mul(1.1).add(0.18))
    .mul(float(1).div(blur.mul(17).add(1)))
    .mul(z.smoothstep(2, 6));
  const mesh = new T.InstancedMesh(g, material, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  const near = crowding(focus, false),
    dense = crowding(focus, true);
  const crowd = new T.Group();
  crowd.add(near.mesh, dense.mesh);
  return {
    mesh,
    crowd,
    focus,
    advance(t: number, camera: T.Camera) {
      phase.value = t;
      for (const layer of [near, dense])
        if (camera.layers.test(layer.mesh.layers)) layer.advance(t);
    },
  };
}

// Fine structure uses the parent organelle's local coordinates in µm.
// Each layer owns its draws, so clipping, visibility and growth stay in sync.
import * as T from 'three/webgpu';
import {
  attribute,
  cameraFar,
  cameraNear,
  color,
  float,
  modelScale,
  modelViewMatrix,
  normalView,
  positionLocal,
  positionView,
  positionViewDirection,
  uv,
  vec2,
  vec3,
  vec4,
  viewZToPerspectiveDepth,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cutPlaneState } from './optics';
import { previewOnly } from './resolution';
import { detailAt, type DetailLevel } from './structure';

// These small visual details stay out of ray picks and the tracer field.
export const detailLayer = 1;
const V = T.Vector3;
const { cos, sin } = Math;
const time = cutPlaneState.livingTime;

export function sequence(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export function direction(i: number, count: number) {
  const y = 1 - (2 * i + 1) / count;
  const r = Math.sqrt(1 - y * y);
  return new V(r * cos(2.39996323 * i), y, r * sin(2.39996323 * i));
}

// Batches use attributes directly, without a 4x4 transform for every
// particle. Only the parent surfaces participate in object picking.
function sprites(group: T.Group, quad: T.PlaneGeometry, m: T.SpriteNodeMaterial, count: number) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.attributes = quad.attributes;
  geometry.instanceCount = count;
  const mesh = new T.Mesh(geometry, m);
  mesh.layers.set(detailLayer);
  mesh.frustumCulled = false;
  if (m.transparent) mesh.renderOrder = 5;
  group.add(mesh);
}

// Sample the sphere analytically on a camera-facing quad. Even at a few
// pixels across, each protein retains a diffuse lobe, a glint and a rim.
// Positions, sizes and optical properties are uploaded just once.
class Samples {
  private readonly sites: number[] = [];
  private readonly tints: number[] = [];
  private readonly tint = new T.Color();

  add(p: T.Vector3, radius: number, hex: string, value: number) {
    this.sites.push(p.x, p.y, p.z, radius);
    this.tint.set(hex);
    this.tints.push(this.tint.r, this.tint.g, this.tint.b, value);
  }

  draw(group: T.Group, luminous: boolean, drift: number) {
    if (!this.sites.length) return;
    const quad = new T.PlaneGeometry();
    quad.setAttribute('siteSize', new T.InstancedBufferAttribute(new Float32Array(this.sites), 4));
    quad.setAttribute('siteColor', new T.InstancedBufferAttribute(new Float32Array(this.tints), 4));
    const site = attribute('siteSize', 'vec4');
    const pigment = attribute('siteColor', 'vec4');
    const m = new T.SpriteNodeMaterial({
      transparent: luminous,
      depthWrite: !luminous,
      blending: luminous ? T.AdditiveBlending : T.NormalBlending,
    });
    const phase = site.xyz.dot(vec3(8.1, -6.3, 9.8));
    const wave = time.mul(1.25).add(phase);
    m.positionNode = drift
      ? site.xyz.add(vec3(wave.sin(), wave.mul(0.75).cos(), wave.mul(0.88).sin()).mul(drift))
      : site.xyz;
    // A drifting point very close to the lens can otherwise grow to
    // cover a whole enzyme. Taper its projected size in the near field.
    const distance = modelViewMatrix.mul(vec4(site.xyz, 1)).z.negate();
    const radius = drift ? site.w.mul(distance.smoothstep(0.15, 0.96)) : site.w;
    m.scaleNode = vec2(radius.mul(2));
    const xy = uv().mul(2).sub(1);
    const radius2 = xy.dot(xy);
    if (luminous) {
      m.colorNode = pigment.rgb;
      m.opacityNode = radius2.mul(-5.7).exp().mul(pigment.w).mul(wave.sin().mul(0.13).add(0.87));
    } else {
      const n = vec3(xy, float(1).sub(radius2).max(0).sqrt());
      // Write the visible hemisphere into the depth buffer. A flat quad
      // otherwise cuts neighbouring lobes in half and gives reconstructed
      // normals, contact shading and the lens the wrong surface.
      const viewRadius = radius.mul(modelScale.x);
      const front = positionView.z.add(n.z.mul(viewRadius)).min(cameraNear.negate());
      m.depthNode = viewZToPerspectiveDepth(front, cameraNear, cameraFar);
      const key = n.dot(vec3(-0.53, 0.68, 0.52)).max(0);
      const glint = n
        .dot(vec3(-0.32, 0.38, 0.87))
        .max(0)
        .pow(32);
      const rim = n
        .dot(vec3(0.54, -0.83, 0.12))
        .max(0)
        .pow(5);
      const lit = key.mul(0.79).add(0.09).add(rim.mul(0.57));
      m.colorNode = pigment.rgb
        .mul(lit.add(pigment.w))
        .add(vec3(0.87, 0.97, 1).mul(glint.mul(0.46).add(rim.mul(0.12))));
      m.opacityNode = radius2.smoothstep(0.84, 1).oneMinus();
      m.alphaTest = 0.4;
    }
    sprites(group, quad, m, this.sites.length / 4);
  }
}

// Pulses are illustrative, with fixed local endpoints on each mesh. Use
// the accepted flow clock for phase so that pause and replay are exact.
class Transfers {
  private readonly starts: number[] = [];
  private readonly ends: number[] = [];
  private readonly colors: number[] = [];
  add(from: T.Vector3, to: T.Vector3, r: number, hex: string) {
    const phase = this.starts.length * 0.154508497;
    this.starts.push(from.x, from.y, from.z, phase % 1);
    this.ends.push(to.x, to.y, to.z, r);
    const c = new T.Color(hex);
    this.colors.push(c.r, c.g, c.b);
  }
  draw(group: T.Group) {
    if (!this.starts.length) return;
    const quad = new T.PlaneGeometry();
    quad.setAttribute(
      'transferStart',
      new T.InstancedBufferAttribute(new Float32Array(this.starts), 4),
    );
    quad.setAttribute(
      'transferEnd',
      new T.InstancedBufferAttribute(new Float32Array(this.ends), 4),
    );
    quad.setAttribute(
      'transferTint',
      new T.InstancedBufferAttribute(new Float32Array(this.colors), 3),
    );
    const start = attribute('transferStart', 'vec4');
    const end = attribute('transferEnd', 'vec4');
    const hue = attribute('transferTint', 'vec3');
    const phase = start.w.add(time.mul(start.w.mul(0.42).add(0.31))).fract();
    const envelope = phase.smoothstep(0, 0.18).mul(phase.smoothstep(0.74, 1).oneMinus());
    const m = new T.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    m.positionNode = start.xyz.add(end.xyz.sub(start.xyz).mul(phase));
    m.scaleNode = vec2(end.w.mul(10));
    const d = uv().sub(0.5).length().pow(2);
    const core = d.mul(-126).exp();
    m.colorNode = hue.add(core.mul(0.28));
    m.opacityNode = core.mul(1.85).add(d.mul(-21).exp().mul(0.36)).mul(envelope);
    sprites(group, quad, m, this.starts.length / 4);
  }
}

export class Detail {
  private readonly transfers = new Transfers();

  transfer(from: T.Vector3, to: T.Vector3, r: number, hex: string) {
    this.transfers.add(from, to, r, hex);
  }

  private readonly grains = new Samples();
  private readonly lights = new Samples();
  private readonly tubes: Array<T.BufferGeometry | (() => T.BufferGeometry)> = [];

  bead(p: T.Vector3, r: number, hex: string, emission = 0.08) {
    this.grains.add(p, r, hex, emission);
  }

  glow(p: T.Vector3, r: number, hex: string, intensity: number) {
    this.lights.add(p, r, hex, intensity);
  }

  // A folded complex with smaller lobes and exposed binding sites.
  complex(p: T.Vector3, r: number, base: string, tip: string, seed: number) {
    this.bead(p, r * 0.83, base);
    for (let j = 0; j < 7; j++) {
      const dir = direction(j, 7);
      const a = seed * 3.23;
      const x = dir.x;
      dir.x = x * cos(a) - dir.z * sin(a);
      dir.z = x * sin(a) + dir.z * cos(a);
      const q = dir.multiplyScalar(r * 0.72).add(p);
      this.bead(q, r * (0.45 + 0.092 * sin(j * 2 + seed)), j % 3 ? base : tip, 0.09);
    }
  }

  strand(path: T.Vector3[], r: number, hex: string, segments = path.length * 2, closed = false) {
    // Wait for drawAt to tell us whether this batch can ever be seen.
    // Callers may reuse their control points before the group is complete.
    const points = previewOnly ? path.map((point) => point.clone()) : path;
    const build = () => {
      const curve =
        points.length === 2
          ? new T.LineCurve3(points[0]!, points[1]!)
          : new T.CatmullRomCurve3(points, closed);
      // Short protein links do not need a 200-entry arc length table.
      if (previewOnly) curve.arcLengthDivisions = Math.min(200, Math.max(24, segments * 3));
      const geo = new T.TubeGeometry(curve, segments, r, 6, closed);
      const tint = new T.Color(hex);
      const count = geo.getAttribute('position').count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) tint.toArray(colors, 3 * i);
      geo.setAttribute('color', new T.BufferAttribute(colors, 3));
      return geo;
    };
    this.tubes.push(previewOnly ? build : build());
  }

  drawAt(group: T.Group, level: DetailLevel, drift = 0) {
    // The menu's auto budget only switches between Eco and High.
    if (previewOnly && level === 'ultra') return;
    const cluster = new T.Group();
    this.draw(cluster, drift);
    detailAt(cluster, level);
    group.add(cluster);
  }

  draw(group: T.Group, drift = 0) {
    this.transfers.draw(group);
    this.grains.draw(group, false, drift);
    this.lights.draw(group, true, drift);
    if (!this.tubes.length) return;
    const geo = mergeGeometries(
      this.tubes.map((tube) => (typeof tube === 'function' ? tube() : tube)),
    );
    const m = new T.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.33 });
    const rim = float(1).sub(normalView.dot(positionViewDirection).abs().saturate()).pow(2.75);
    const shift = positionLocal
      .dot(vec3(-3, 5.2, -1.6))
      .add(time.mul(1.8))
      .sin()
      .mul(0.06);
    m.emissiveNode = attribute('color', 'vec3')
      .mul(shift.add(0.22))
      .add(color('#64ffeb').mul(rim.mul(0.11)));
    group.add(new T.Mesh(geo, m));
  }
}

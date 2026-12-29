// The cinema uses local illustration coordinates. No spatial or temporal scale
// is shared with the solver. Pose follows phase and model activity.
import { handheld } from '../space/resolution';
import * as T from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceRelief } from '../space/relief';
import { surfaceNoise } from '../space/optics';
import { detailAt, type DetailLevel } from '../space/structure';
import {
  color,
  float,
  normalView,
  positionViewDirection,
  positionGeometry,
  fwidth,
  materialColor,
} from 'three/tsl';

export const V = T.Vector3;
export const turn = 2 * Math.PI;
export const wrap = (phase: number) => phase - Math.floor(phase);
export const ease = (t: number) => T.MathUtils.smootherstep(t, 0, 1);
export type Point = readonly [number, number, number];

export interface Sequence {
  root: T.Group;
  labels: readonly { name: string; anchor: T.Object3D; side: -1 | 1 }[];
  /** Frame the action above a phone caption and choose the depth of the orbit centre. */
  framing?: { portraitX: number; focusZ?: number };
  backbone?(on: boolean): void;
  /** Each scene maps a different cumulative quantity to loop phase. */
  pose(phase: number, activity?: number): void;
}

export function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// Deform a closed unit sphere in object space. Vary both pigment and relief
// with the same ridges so the creases stay dark as the protein turns.
function folded(detail: number) {
  // Weld before displacement for smooth normals at every seam and pole.
  const g = beadGeometry(detail);
  const p = g.getAttribute('position');
  const pigment = new Float32Array(p.count * 3);
  const { sin, cos } = Math;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const lobe = sin(4 * x + 2 * y) * cos(4 * y - 3 * z) + 0.52 * cos(7 * z - x + y);
    const fold = sin(9 * x + 5 * z + lobe) * sin(10 * y - 7 * z) * cos(8 * z - 3 * x);
    const fine = sin(18 * x - 2 * y) * cos(18 * z + 6 * y) * cos(21 * y - z);
    const ridges = sin(34 * x + 4 * fold) * cos(29 * y + 3 * lobe) * sin(27 * z + y);
    const r = 1 + 0.157 * lobe + 0.106 * fold + 0.042 * fine + (detail >= 14 ? 0.017 * ridges : 0);
    p.setXYZ(i, x * r, y * r, z * r);
    const v = 0.83 + 0.29 * lobe + 0.31 * fold + 0.15 * fine + 0.12 * ridges;
    pigment.set([v, v, v], 3 * i);
  }
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  g.setAttribute('color', new T.BufferAttribute(pigment, 3));
  return g;
}

export function proteinMaterial(vertexColors: boolean, relief = false) {
  const m = new T.MeshStandardNodeMaterial({ vertexColors, roughness: 0.41 });
  if (relief) {
    // Object coordinates precede the instance transform, so surface relief
    // stays fixed to rotating lobes. Fade it before the grain falls below a pixel.
    const p = positionGeometry;
    const strength = fwidth(p).length().smoothstep(0.013, 0.084).oneMinus();
    const low = surfaceNoise(p.mul(0.57));
    const fine = surfaceNoise(p.mul(1.69).add(low.rgb.mul(0.065)));
    const domains = surfaceRelief(p.mul(1.24).add(low.rgb.mul(0.058)));
    const ridge = low.r.mul(0.65).add(fine.b.mul(0.35)).sub(0.5).mul(strength);
    m.colorNode = materialColor.rgb.mul(ridge.mul(0.48).add(0.97).add(domains.height.mul(0.52)));
    m.roughnessNode = ridge.mul(-0.21).add(0.34).sub(domains.height.mul(0.15));
    m.normalNode = normalView
      .add(domains.slope.mul(1.06))
      .add(low.rgb.sub(0.5).mul(strength.mul(0.28)))
      .add(fine.rgb.sub(0.5).mul(strength.mul(0.13)))
      .normalize();
  }
  const edge = float(1).sub(normalView.dot(positionViewDirection).abs().saturate()).pow(3.5);
  m.emissiveNode = color('#64d9ff').mul(edge.mul(0.068));
  return m;
}

function beadGeometry(detail: number) {
  const g = new T.IcosahedronGeometry(1, detail);
  // All lipid heads and beads share the indexed unit mesh. Three's
  // default icosahedron repeats vertices at every triangle.
  g.deleteAttribute('uv');
  g.setAttribute('normal', g.getAttribute('position'));
  return mergeVertices(g);
}

// One draw per batch. The same geometry and optical properties are shared
// across sequences. Matrices and instance colours stay inside this module.
const shapes = {
  protein: {
    base: folded(handheld ? 6 : 9),
    fine: folded(handheld ? 15 : 23),
    threshold: 62,
    macro: folded(handheld ? 26 : 49),
    macroPixels: 232,
  },
  lobe: {
    base: folded(handheld ? 2 : 3),
    fine: folded(handheld ? 6 : 10),
    threshold: 26,
    macro: folded(handheld ? 12 : 16),
    macroPixels: 184,
  },
  bead: {
    base: beadGeometry(handheld ? 0 : 1),
    fine: beadGeometry(handheld ? 2 : 3),
    threshold: 20,
    macro: beadGeometry(6),
    macroPixels: 92,
  },
  speck: {
    base: beadGeometry(0),
    fine: beadGeometry(1),
    threshold: 11,
    macro: beadGeometry(2),
    macroPixels: 48,
  },
};
type Shape = keyof typeof shapes;
const levels = new WeakMap<T.InstancedMesh, { shape: Shape; diameter: number }>();

// Only resolve this scene's batches. A tile has a narrower field of view,
// so focal length in pixels also represents the full still's resolution.
export function molecularDetail(root: T.Object3D) {
  const batches: T.InstancedMesh[] = [];
  root.traverse((mesh) => {
    if (mesh instanceof T.InstancedMesh && levels.has(mesh)) batches.push(mesh);
  });
  const center = new V();
  return (camera: T.PerspectiveCamera, height: number) => {
    const focal = (height * camera.projectionMatrix.elements[5]!) / 2;
    camera.updateMatrixWorld();
    root.updateMatrixWorld();
    for (const mesh of batches) {
      if (!camera.layers.test(mesh.layers)) continue;
      const { shape, diameter } = levels.get(mesh)!;
      const { base, fine, threshold, macro, macroPixels } = shapes[shape];
      const sphere = mesh.boundingSphere!;
      const scale = mesh.matrixWorld.getMaxScaleOnAxis();
      center
        .copy(sphere.center)
        .applyMatrix4(mesh.matrixWorld)
        .applyMatrix4(camera.matrixWorldInverse);
      const distance = Math.max(camera.near, -center.z - Math.min(1.5, sphere.radius * scale));
      const pixels = (diameter * scale * focal) / distance;
      // One long lipid tail can promote a whole membrane. Bound the cost
      // of refinement per batch while keeping individual proteins smooth.
      const fits = (geometry: T.BufferGeometry) =>
        !handheld || mesh.count * geometry.index!.count <= 3 * 160_000;
      mesh.geometry =
        pixels >= macroPixels && fits(macro)
          ? macro
          : pixels >= threshold && fits(fine)
            ? fine
            : base;
    }
  };
}

const foldedMaterial = proteinMaterial(true, true);
const matte = proteinMaterial(true);
const satin = proteinMaterial(false);
const scaleVector = new V();
const matrix = new T.Matrix4();
const orientation = new T.Quaternion();
const tint = new T.Color();
const direction = new V(0, 1, 0);

export class Batch {
  private readonly mesh: T.InstancedMesh;
  private used = 0;
  private maxRadius = 0;

  constructor(
    parent: T.Object3D,
    capacity: number,
    shape: Shape | T.BufferGeometry,
    minimum?: DetailLevel,
  ) {
    const geometry = typeof shape === 'string' ? shapes[shape].base : shape;
    this.mesh = new T.InstancedMesh(
      geometry,
      shape === 'lobe' || shape === 'protein'
        ? foldedMaterial
        : geometry.hasAttribute('color')
          ? matte
          : satin,
      capacity,
    );
    this.mesh.count = 0;
    if (minimum) detailAt(this.mesh, minimum);
    if (typeof shape === 'string') levels.set(this.mesh, { shape, diameter: 0 });
    parent.add(this.mesh);
  }

  add(
    p: T.Vector3,
    size: number | Point,
    pigment: T.ColorRepresentation,
    angle = 0,
    axis?: T.Vector3,
  ) {
    if (this.used >= this.mesh.instanceMatrix.count) throw new RangeError('Molecule batch is full');
    if (typeof size === 'number') scaleVector.setScalar(size);
    else scaleVector.set(...size);
    this.maxRadius = Math.max(this.maxRadius, scaleVector.x, scaleVector.y, scaleVector.z);
    if (axis) orientation.setFromUnitVectors(direction, axis);
    else orientation.setFromEuler(new T.Euler(angle * 1.7, angle, angle * 0.73));
    this.mesh.setMatrixAt(this.used, matrix.compose(p, orientation, scaleVector));
    this.mesh.setColorAt(this.used++, tint.set(pigment));
  }

  commit() {
    this.mesh.count = this.used;
    const level = levels.get(this.mesh);
    if (level) level.diameter = 2 * this.maxRadius;
    this.mesh.computeBoundingSphere();
    // Include the silhouette of the alternate tessellation in tile culling.
    this.mesh.boundingSphere!.radius += 0.15 * this.maxRadius;
    this.maxRadius = 0;
    this.used = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export function strand(parent: T.Group, path: T.Vector3[], radius: number, pigment: string) {
  const curve = new T.CatmullRomCurve3(path);
  const mesh = new T.Mesh(
    new T.TubeGeometry(curve, path.length * 3, radius, 14),
    new T.MeshStandardMaterial({ color: pigment, roughness: 0.32 }),
  );
  parent.add(mesh);
  return mesh;
}

export function spiral(i: number, count: number) {
  const y = 1 - (2 * i + 1) / count;
  const r = Math.sqrt(1 - y * y);
  const angle = i * 2.39996323;
  return new V(r * Math.cos(angle), y, r * Math.sin(angle));
}

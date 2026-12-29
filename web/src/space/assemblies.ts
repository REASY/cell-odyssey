// Repeated molecular machines. The low and high meshes share exactly the
// same local coordinate frame and instance transforms, including in a bud.
import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { normalView, positionLocal, float } from 'three/tsl';
import { surfaceRelief } from './relief';
import { microSurface } from './optics';
import { detailLayer } from './detail';
import { detailAt } from './structure';

const V = T.Vector3;
const { cos, sin, PI } = Math;
type XYZ = [number, number, number];

export class Parts {
  private readonly pieces: T.BufferGeometry[] = [];
  add(geo: T.BufferGeometry, hex: string) {
    const n = geo.getAttribute('position').count;
    const colors = new Float32Array(3 * n);
    const tint = new T.Color(hex);
    for (let i = 0; i < n; i++) tint.toArray(colors, 3 * i);
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    this.pieces.push(geo);
  }
  lobe(p: XYZ, r: XYZ, hex: string, angle = 0) {
    const g = new T.SphereGeometry(1, 9, 6);
    g.scale(...r)
      .rotateY(-angle)
      .translate(...p);
    this.add(g, hex);
  }
  cable(path: XYZ[], r: number, tint: string, segments = 14) {
    const spline = new T.CatmullRomCurve3(path.map((p) => new V(...p)));
    this.add(new T.TubeGeometry(spline, segments, r, 5), tint);
  }
  ring(r: number, tube: number, y: number, tint: string) {
    this.add(new T.TorusGeometry(r, tube, 6, 20).rotateX(PI / 2).translate(0, y, 0), tint);
  }
  finish(scale = 1) {
    const mesh = mergeGeometries(this.pieces);
    return mesh.scale(scale, scale, scale);
  }
}

// One cortical actin patch in units of its displayed radius. +Y turns
// toward the bud interior. Each branch starts on its own parent filament.
export function actinPatch() {
  const g = new Parts();
  g.lobe([0, -0.18, 0], [0.49, 0.49, 0.49], '#0a7e85');
  for (let i = 0; i < 19; i++) {
    const a = i * 2.39996323;
    const offset = (r: number, h: number, b: number): XYZ => [r * cos(a + b), h, r * sin(a + b)];
    const start = offset(0.31, -0.46, 0);
    const fork = offset(0.55, -0.035, 0.16);
    const tip = offset(0.41 + 0.18 * cos(i * 5), 0.46 + 0.28 * sin(2 * a), 0.49);
    const branch = offset(0.85 + 0.11 * sin(a * 4), 0.19 + 0.23 * cos(i), -0.35);
    g.cable([start, fork, tip], 0.048, i % 2 ? '#16a296' : '#5bd3a5', 7);
    g.cable([fork, branch], 0.047, '#2ddac0', 4);
    g.lobe(fork, [0.083, 0.091, 0.074], '#f6b360', a);
    g.lobe(tip, [0.062, 0.092, 0.062], '#8ef5d7', a);
    g.lobe(branch, [0.069, 0.054, 0.06], '#67e2b1', a);
  }
  return g.finish();
}

// Repeated membrane complexes. The local Y axis follows the actual
// membrane normal, so the turrets remain seated on a curved surface.
export class SurfaceChannels {
  private readonly sites: T.Matrix4[] = [];
  private readonly up = new V(0, 1, 0);

  add(position: T.Vector3, normal: T.Vector3, radius: number) {
    const q = new T.Quaternion().setFromUnitVectors(this.up, normal);
    this.sites.push(new T.Matrix4().compose(position, q, new V().setScalar(radius)));
  }

  draw(group: T.Group, base: string, edge: string, crest: string) {
    if (!this.sites.length) return;
    const shape = new Parts();
    shape.ring(0.78, 0.22, 0.12, base);
    for (let i = 0; i < 6; i++) {
      const a = (i * PI) / 3;
      const at = (r: number, h: number, twist: number): XYZ => [
        r * cos(a + twist),
        h,
        r * sin(a + twist),
      ];
      shape.lobe(at(0.66, 0.32, 0.16), [0.31, 0.57, 0.32], i % 2 ? base : edge, a);
      shape.cable(
        [at(0.83, 0.5, 0), at(0.72, 0.92, 0.13), at(0.52, 0.98, 0.47), at(0.58, 0.56, 0.82)],
        0.097,
        crest,
        7,
      );
    }
    const mat = microSurface('#ffffff', 0.18, { roughness: 0.31, rimTint: crest });
    mat.vertexColors = true;
    const mesh = new T.InstancedMesh(shape.finish(), mat, this.sites.length);
    this.sites.forEach((pose, i) => mesh.setMatrixAt(i, pose));
    detailAt(mesh, 'ultra');
    group.add(mesh);
  }
}

// Y follows the local membrane normal. Work in nm, then return µm.
// Separate alternating lobes leave a central cleft around the shaft.
export function synthase(vacuolar = false) {
  const g = new Parts();
  const scale = vacuolar ? 2.12 : 1;
  const dark = vacuolar ? '#095379' : '#a7391b';
  const rim = vacuolar ? '#60e7e0' : '#ffbc55';
  const bright = vacuolar ? '#bbfaff' : '#fff0ad';
  const flank = vacuolar ? '#219cbf' : '#e57c26';
  g.add(new T.CylinderGeometry(4.6, 5.8, 5.5, 12).translate(0, 1, 0), dark);
  g.ring(4.65, 1.15, 3.5, rim);
  g.add(new T.CylinderGeometry(1.75, 2.45, 21, 9).translate(0, 13.6, 0), bright);
  for (let k = 0; k < 6; k++) {
    const a = (k * PI) / 3;
    const h = k % 2 ? 19.7 : 18.7;
    g.lobe([5.55 * cos(a), h, 5.55 * sin(a)], [3.9, 7.7, 3.36], k % 2 ? bright : rim, a);
    g.lobe(
      [4.44 * cos(a + 0.22), h + 5.8, 4.44 * sin(a + 0.22)],
      [2.5, 2.9, 2.4],
      k % 2 ? rim : flank,
      a,
    );
  }
  g.lobe([0, 26.2, 0], [2.35, 2.6, 2.35], bright);
  // The off-axis stator bridges the basal ring and the head.
  for (let j = 0; j < (vacuolar ? 3 : 1); j++) {
    const a = (2 * PI * j) / 3;
    const arm = (r: number, y: number, b: number): XYZ => [r * cos(a + b), y, r * sin(a + b)];
    g.cable(
      [arm(4, 1, 0), arm(8, 6, 0), arm(10, 14, 0.14), arm(9, 23, 0.41), arm(5, 26, 0.47)],
      1.14,
      flank,
    );
  }
  return g.finish(scale * 0.001);
}

// Illustrative yeast III₂IV₂ footprint in nm. The paired central lobes
// and flanking subunits span the membrane. +Y points into the matrix.
export function respiratoryPair(close: boolean) {
  const g = new Parts();
  for (const s of [-1, 1]) {
    g.lobe([s * 3.6, 1.8, 0], [4.2, 7.4, 5.9], '#922237');
    g.lobe([s * 10.4, 0, s * 1.4], [4.4, 5.1, 4.6], '#ea6c42');
    if (!close) continue;
    g.lobe([s * 4, 7.2, s * 1.8], [3.3, 3.4, 3.8], '#f49157');
    g.lobe([s * 2.8, 6.4, -s * 3.7], [2.8, 3.2, 2.6], '#ffba61');
    for (let j = 0; j < 5; j++) {
      const x = 1.6 + 2.51 * j;
      const z = 5.4 + 0.9 * sin(2 * j);
      g.cable(
        [
          [s * x, -4, s * z],
          [s * (x + 1), 1, s * (z + 0.8)],
          [s * (x - 0.4), 4.6, s * (z - 0.6)],
          [s * (x + 1), 5.7, s * (z - 3)],
        ],
        0.83,
        j % 2 ? '#f5a145' : '#c55a49',
        8,
      );
    }
  }
  return g.finish(0.001);
}

// A split ribosome with a curved large subunit, small-subunit head and
// shoulder, an exposed cleft, and folded surface loops.
export function ribosome() {
  const g = new Parts();
  g.lobe([-0.08, -0.16, 0], [0.98, 0.71, 0.86], '#be6a37');
  g.lobe([-0.52, 0.08, -0.37], [0.49, 0.55, 0.53], '#eb9543');
  g.lobe([0.32, 0.03, -0.48], [0.68, 0.46, 0.49], '#d87c3d');
  g.lobe([0.59, -0.12, 0.28], [0.52, 0.5, 0.62], '#f5ad51', 0.56);
  g.lobe([-0.32, -0.12, 0.56], [0.53, 0.44, 0.46], '#e38b32');
  g.lobe([0.24, 0.74, 0.06], [0.69, 0.46, 0.52], '#ffda99');
  g.lobe([-0.41, 0.8, 0.12], [0.46, 0.47, 0.51], '#ffc673');
  g.lobe([0.48, 0.53, 0.38], [0.41, 0.32, 0.31], '#efa858');
  g.cable(
    [
      [-0.71, 0.3, 0.11],
      [-0.41, 0.42, 0.4],
      [0.19, 0.37, 0.51],
      [0.74, 0.33, 0.24],
      [0.96, 0.18, 0.22],
    ],
    0.078,
    '#fec488',
  );
  g.cable(
    [
      [-0.54, -0.53, 0.41],
      [-0.79, -0.12, 0.71],
      [-0.5, 0.16, 0.88],
      [-0.12, 0.04, 0.99],
      [0.44, 0.22, 0.8],
    ],
    0.066,
    '#ffcf77',
  );
  g.cable(
    [
      [0.05, 1.08, -0.2],
      [0.64, 1.01, -0.09],
      [0.78, 0.82, 0.22],
      [0.57, 0.65, 0.64],
      [0.21, 0.74, 0.59],
    ],
    0.062,
    '#fff2bb',
  );
  return g.finish();
}

interface Levels {
  overview: T.BufferGeometry;
  close: T.BufferGeometry;
  diameter: number;
  pickable?: boolean;
}
const levels = new WeakMap<T.BufferGeometry, Levels>();

// Bin instances spatially. Zooming in on one crista shouldn't tessellate
// every ATP synthase in the opposite half of the cell.
export function assemble(group: T.Group, poses: T.Matrix4[], shape: Levels) {
  levels.set(shape.overview, shape);
  const bins = new Map<string, T.Matrix4[]>();
  const p = new V();
  for (const pose of poses) {
    p.setFromMatrixPosition(pose).multiplyScalar(0.82).round();
    const id = p.x + ',' + p.y + ',' + p.z;
    if (!bins.has(id)) bins.set(id, []);
    bins.get(id)!.push(pose);
  }
  const mat = microSurface('#fff4de', 0.046, { roughness: 0.36, rimTint: '#fff2ac' });
  mat.vertexColors = true;
  // Resolve small domains on molecular lobes only when their footprint
  // is large enough. The same derivative filter handles overview and PNG.
  const skin = surfaceRelief(positionLocal.mul(16));
  mat.normalNode = normalView.add(skin.slope.mul(0.81)).normalize();
  mat.roughnessNode = float(0.36).sub(skin.height.mul(0.18));
  for (const bin of bins.values()) {
    const mesh = new T.InstancedMesh(shape.overview, mat, bin.length);
    bin.forEach((pose, i) => mesh.setMatrixAt(i, pose));
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += shape.diameter;
    if (!shape.pickable) mesh.layers.set(detailLayer);
    group.add(mesh);
  }
}

// Resolve after cloning inherited organelles. Each clone has its own
// projection but shares the two immutable meshes with the mother.
export function assemblyDetail(root: T.Object3D) {
  const batches: { mesh: T.InstancedMesh; shape: Levels }[] = [];
  root.traverse((mesh) => {
    if (!(mesh instanceof T.InstancedMesh)) return;
    const shape = levels.get(mesh.geometry);
    if (shape) batches.push({ mesh, shape });
  });
  const center = new V();
  return (camera: T.PerspectiveCamera, height: number) => {
    const focal = (height * camera.projectionMatrix.elements[5]!) / 2;
    for (const { mesh, shape } of batches) {
      mesh.updateWorldMatrix(true, false);
      const sphere = mesh.boundingSphere!;
      const scale = mesh.matrixWorld.getMaxScaleOnAxis();
      center
        .copy(sphere.center)
        .applyMatrix4(mesh.matrixWorld)
        .applyMatrix4(camera.matrixWorldInverse);
      const distance = Math.max(camera.near, -center.z - sphere.radius * scale);
      const pixels = (shape.diameter * scale * focal) / distance;
      mesh.geometry = pixels >= 10 ? shape.close : shape.overview;
    }
  };
}

// A chromatin spool with two fine strands winding around a lobed core.
// Shared by every site along the thick fibres in the carved nucleus.
export function spool(close: boolean) {
  const g = new Parts();
  g.add(new T.CylinderGeometry(0.015, 0.015, 0.019, 10), '#964dd0');
  if (close) {
    for (let j = 0; j < 8; j++) {
      const a = (j * PI) / 4;
      g.lobe(
        [0.011 * cos(a), j % 2 ? 0.006 : -0.006, 0.011 * sin(a)],
        [0.008, 0.009, 0.007],
        j % 2 ? '#cf89df' : '#ee91d4',
        a,
      );
    }
    for (const side of [-1, 1]) {
      const path: XYZ[] = [];
      for (let k = 0; k <= 52; k++) {
        const t = k / 52,
          a = t * PI * 3.3;
        const r = 0.021 + side * 0.0018 * cos(33 * t);
        path.push([r * cos(a), 0.032 * (t - 0.5) + side * 0.0018 * sin(33 * t), r * sin(a)]);
      }
      g.cable(path, 0.0016, side > 0 ? '#ffe4cf' : '#a494ff', 62);
    }
  } else {
    for (const y of [-0.007, 0.007])
      g.add(
        new T.TorusGeometry(0.019, 0.0025, 4, 12).rotateX(PI / 2).translate(0, y, 0),
        '#e0b4ff',
      );
  }
  return g.finish();
}

// Two bilayers along +Y with an open intermembrane space. Each pair
// shares its tangent frame with the edge of the mitochondrial window.
export function membranePair(close: boolean) {
  const g = new Parts();
  for (const side of [0, 1]) {
    const sign = side ? -1 : 1;
    const hex = side ? '#fe8862' : '#ffca5d';
    if (!close) {
      g.lobe([0, side + sign * 0.06, 0], [0.18, 0.15, 0.19], hex);
      continue;
    }
    for (const leaflet of [0, 1]) {
      const base = side + sign * 0.34 * leaflet;
      const d = leaflet ? -sign : sign;
      g.lobe([0, base, 0], [0.146, 0.084, 0.15], leaflet ? '#ff9f63' : hex);
      for (const k of [-1, 1]) {
        g.cable(
          [
            [0, base, 0],
            [k * 0.069, base + d * 0.067, 0],
            [k * 0.052, base + d * 0.12, 0.034],
            [k * 0.088, base + d * 0.169, 0.013],
          ],
          0.026,
          side ? '#dd5723' : '#ff923f',
          5,
        );
      }
    }
  }
  return g.finish();
}

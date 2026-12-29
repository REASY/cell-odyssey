// Living biomolecular machinery of the yeast cytosol in µm: sculpted 26S
// proteasomes, CCT/TRiC chaperonin barrels, transmembrane HXT hexose
// transporter pores embedded in the left plasma membrane, and cortical F-actin.
import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { motherAxes, nucleusSphere, vacuoleSphere } from './geometry';
import { droplets } from './storage';
import { microSurface, surface } from './optics';

const V = T.Vector3;
const { sin, cos, PI } = Math;
const TAU = 2 * PI;
const mother = new V(...motherAxes);
const nuclear = new V(...nucleusSphere.center);
const vacuolar = new V(...vacuoleSphere.center);

function rng(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

function paint(raw: T.BufferGeometry, hex: string) {
  const geo = raw.index ? raw.toNonIndexed() : raw;
  if (geo !== raw) raw.dispose();
  geo.deleteAttribute('uv');
  const c = new T.Color(hex);
  const count = geo.getAttribute('position').count;
  const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new T.BufferAttribute(col, 3));
  return geo;
}

// Sculpted 26S Proteasome: stacked 20S core barrel (alpha-beta-beta-alpha rings)
// flanked by two 19S regulatory particle caps.
function proteasomeGeometry() {
  const parts: T.BufferGeometry[] = [];
  const rings = [
    [-0.45, 0.34, '#3896a8'],
    [-0.15, 0.38, '#58c4c0'],
    [0.15, 0.38, '#58c4c0'],
    [0.45, 0.34, '#3896a8'],
  ] as const;
  for (const [y, r, hex] of rings) {
    const t = new T.TorusGeometry(r, 0.14, 6, 10);
    t.rotateX(PI / 2);
    t.translate(0, y, 0);
    parts.push(paint(t, hex));
  }
  for (const sign of [-1, 1]) {
    const cap = new T.IcosahedronGeometry(0.42, 1);
    cap.scale(1.12, 0.72, 0.92);
    cap.translate(0.06 * sign, sign * 0.88, 0);
    parts.push(paint(cap, '#e8a85c'));
  }
  const geo = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  geo.computeVertexNormals();
  return geo;
}

// Sculpted CCT / TRiC Chaperonin: twin 8-fold folding chambers back-to-back.
function chaperoninGeometry() {
  const parts: T.BufferGeometry[] = [];
  for (const [y, hex] of [
    [-0.28, '#5a94d8'],
    [0.28, '#8ad8e8'],
  ] as const) {
    const ring = new T.TorusGeometry(0.44, 0.2, 6, 10);
    ring.rotateX(PI / 2);
    ring.translate(0, y, 0);
    parts.push(paint(ring, hex));
  }
  const waist = new T.CylinderGeometry(0.5, 0.5, 0.16, 10, 1, true);
  parts.push(paint(waist, '#f2d088'));
  const geo = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  geo.computeVertexNormals();
  return geo;
}

// Transmembrane HXT hexose transporter barrel complex (6-lobe transmembrane bundle
// framing a central hydrophilic glucose channel).
function hxtTransporterGeometry() {
  const parts: T.BufferGeometry[] = [];
  for (let k = 0; k < 6; k++) {
    const a = (k * TAU) / 6;
    const helix = new T.CylinderGeometry(0.01, 0.011, 0.072, 6, 1);
    helix.rotateZ(PI / 2);
    helix.translate(0, 0.018 * cos(a), 0.018 * sin(a));
    parts.push(paint(helix, k % 2 ? '#3ac8b8' : '#1b7e90'));
  }
  const collar = new T.TorusGeometry(0.023, 0.007, 6, 14);
  collar.rotateY(PI / 2);
  collar.translate(0.026, 0, 0);
  parts.push(paint(collar, '#88f2e4'));
  const geo = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  geo.computeVertexNormals();
  return geo;
}

// Populate the cytosol with sculpted macromolecular complexes (26S proteasomes
// and CCT chaperonins) respecting organelle and droplet clearance.
export function populateCytosolMachinery(group: T.Group) {
  const rand = rng(99173);
  const dropClear = droplets.map(([x, y, z, r]) => ({ p: new V(x, y, z), clear: r + 0.38 }));

  const sampleSite = () => {
    const p = new V();
    for (let tries = 0; tries < 60; tries++) {
      p.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
      if (p.lengthSq() > 0.78 || p.lengthSq() < 0.05) continue;
      p.multiply(mother);
      if (p.distanceTo(nuclear) < 1.02 || p.distanceTo(vacuolar) < 0.98) continue;
      if (dropClear.some((d) => p.distanceTo(d.p) < d.clear)) continue;
      return p;
    }
    return new V(0.2, 0.2, -0.8);
  };

  const pose = new T.Matrix4();
  const q = new T.Quaternion();
  const s = new V();

  const protCount = 48;
  const protMat = microSurface('#a6d4d6', 0.06, { roughness: 0.3, rimTint: '#72dcd4' });
  protMat.vertexColors = true;
  const proteasomes = new T.InstancedMesh(proteasomeGeometry(), protMat, protCount);
  for (let i = 0; i < protCount; i++) {
    const p = sampleSite();
    q.setFromEuler(new T.Euler(rand() * TAU, rand() * TAU, rand() * TAU));
    const scale = 0.018 + 0.007 * rand();
    proteasomes.setMatrixAt(i, pose.compose(p, q, s.setScalar(scale)));
  }
  group.add(proteasomes);

  const chapCount = 58;
  const chapMat = microSurface('#b0c8e8', 0.06, { roughness: 0.28, rimTint: '#8ac8f2' });
  chapMat.vertexColors = true;
  const chaperonins = new T.InstancedMesh(chaperoninGeometry(), chapMat, chapCount);
  for (let i = 0; i < chapCount; i++) {
    const p = sampleSite();
    q.setFromEuler(new T.Euler(rand() * TAU, rand() * TAU, rand() * TAU));
    const scale = 0.017 + 0.0065 * rand();
    chaperonins.setMatrixAt(i, pose.compose(p, q, s.setScalar(scale)));
  }
  group.add(chaperonins);
}

// Embed sculpted transmembrane HXT glucose transporter channel pores flush in
// the left cell cortex where G00 glucose uptake enters the cytosol.
export function embedGlucoseTransporters(group: T.Group) {
  const count = 14;
  const mat = microSurface('#52ccb8', 0.14, { roughness: 0.28, rimTint: '#8cf2e4' });
  mat.vertexColors = true;
  const batch = new T.InstancedMesh(hxtTransporterGeometry(), mat, count);
  const pose = new T.Matrix4();
  const q = new T.Quaternion();
  const xAxis = new V(1, 0, 0);
  const normal = new V();
  const pos = new V();
  const sc = new V();
  const [mx, my, mz] = motherAxes;

  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const y = 0.56 * sin(a);
    const z = 0.69 + 0.34 * cos(a);
    const rem = Math.max(0.05, 1 - (y / my) ** 2 - (z / mz) ** 2);
    const x = -mx * Math.sqrt(rem) * 0.945;
    pos.set(x, y, z);
    normal.set(x / (mx * mx), y / (my * my), z / (mz * mz)).normalize().negate();
    q.setFromUnitVectors(xAxis, normal);
    sc.setScalar(0.88 + 0.24 * (0.5 + 0.5 * sin(i * 1.9)));
    batch.setMatrixAt(i, pose.compose(pos, q, sc));
  }
  group.add(batch);
}

// Polarized cortical F-actin cables sweeping along the inner mother plasma
// membrane toward the bud neck, grounding the cytoskeleton across the whole cell.
export function addCorticalActin(group: T.Group) {
  const paths: [number, number, number][][] = [
    [
      [-1.72, 1.32, -0.45],
      [-0.78, 1.88, -0.22],
      [0.36, 1.92, 0.14],
      [1.38, 1.56, 0.22],
      [2.02, 1.24, 0.08],
    ],
    [
      [-1.42, -1.65, -0.48],
      [-0.36, -1.98, -0.25],
      [0.86, -1.78, 0.04],
      [1.76, -0.96, 0.26],
      [2.16, 0.18, 0.14],
      [2.08, 1.12, 0.04],
    ],
    [
      [-1.92, -0.24, -0.92],
      [-0.96, 0.88, -1.52],
      [0.42, 1.36, -1.24],
      [1.54, 1.22, -0.58],
      [2.05, 1.18, -0.04],
    ],
  ];
  const mat = surface('#2bb898', 0.18, 0.7, {
    roughness: 0.24,
    clearcoat: 0.9,
    sssTint: '#52e8cc',
    sssStrength: 0.72,
    iridescence: 0.22,
    relief: 0.06,
  });
  const geos = paths.map((pts) => {
    const curve = new T.CatmullRomCurve3(pts.map((p) => new V(...p)));
    return new T.TubeGeometry(curve, 36, 0.0105, 6, false);
  });
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  group.add(new T.Mesh(merged, mat));
}

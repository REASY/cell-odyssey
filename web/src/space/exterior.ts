// Illustrative SEM relief in µm, independent of the tracer mesh and cell clock.
// The domed plug, annular depression and raised chitinous rim follow the
// unstressed AFM profile in https://pmc.ncbi.nlm.nih.gov/articles/PMC3925996/ Fig 2.
// Locations, count, wrinkling and relief amplitudes are visual choices.
import { handheld } from './resolution';
import * as T from 'three/webgpu';
import { budDirection, budFrame, motherAxes } from './geometry';
import { brush } from './brush';
import { eisosomes } from './eisosomes';
import { electronSurface, sectionedWall, interiorWall } from './optics';

const { cos, sin, PI, exp, sqrt } = Math;
const [ax, ay] = budDirection;
const [mx, my, mz] = motherAxes;
const around = handheld ? 112 : 304;
const motherRows = handheld ? 72 : 188,
  throatRows = handheld ? 8 : 18,
  shoulderRows = handheld ? 14 : 36,
  budRows = handheld ? 30 : 68;
const lastMother = motherRows + throatRows - 1;
const firstBud = lastMother + 1;
const rows = firstBud + shoulderRows + budRows;
const ring = (row: number) => 1 + row * around;
const tip = ring(rows);

// Use the preimage of the bud axis on a unit sphere. Its orthogonal equator
// acquires both width and a small shear when scaled to the mother ellipsoid.
const length = 1 / Math.hypot(ax / mx, ay / my);
const width = (mx * my) / length;
const shear = ax * ay * length * (my / mx - mx / my);
const transverse = (width + mz) * 0.5;
const cut = 0.333,
  shoulder = 1.472;
const baseU = length * cos(cut),
  baseR = transverse * sin(cut);
const blend = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
function ramp(a: number, b: number, x: number) {
  return ease(Math.min(1, Math.max(0, (x - a) / (b - a))));
}
function bell(x: number, center: number, spread: number) {
  const d = (x - center) / spread;
  return exp(-d * d);
}

// Continuous object-space relief. Multi-scale organic yeast wall topography
// stays fixed under orbit, with fine micro-wrinkling and shallow pits.
const lattice = new Float32Array(32 ** 3);
let seed = 41893;
for (let i = 0; i < lattice.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  lattice[i] = seed / 2147483648 - 1;
}
function noise(x: number, y: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  const u = ease(x - i),
    v = ease(y - j),
    w = ease(z - k);
  const a = i & 31,
    b = (i + 1) & 31;
  const c = (j & 31) << 5,
    d = ((j + 1) & 31) << 5;
  const e = (k & 31) << 10,
    f = ((k + 1) & 31) << 10;
  return blend(
    blend(
      blend(lattice[e + c + a]!, lattice[e + c + b]!, u),
      blend(lattice[e + d + a]!, lattice[e + d + b]!, u),
      v,
    ),
    blend(
      blend(lattice[f + c + a]!, lattice[f + c + b]!, u),
      blend(lattice[f + d + a]!, lattice[f + d + b]!, u),
      v,
    ),
    w,
  );
}
function relief(x: number, y: number, z: number) {
  const folds = noise(x * 1.32, y * 1.32, z * 1.32);
  const mid = noise(x * 3.35, y * 3.35, z * 3.35);
  const pits = noise(x * 7.1, y * 7.1, z * 7.1);
  return (
    0.052 * folds +
    0.017 * mid +
    0.0085 * pits -
    0.016 * ramp(0.28, 0.86, -pits) +
    0.0052 * noise(x * 14.5, y * 14.5, z * 14.5)
  );
}

function scar(x: number, y: number, z: number, radius: number, phase: number) {
  const center = new T.Vector3(x, y, z).normalize().multiply(new T.Vector3(...motherAxes));
  const normal = new T.Vector3(
    center.x / mx ** 2,
    center.y / my ** 2,
    center.z / mz ** 2,
  ).normalize();
  const tangent = new T.Vector3(normal.z, 0, -normal.x).normalize();
  return { center, tangent, up: normal.cross(tangent), radius, phase };
}
const scars = [
  scar(-0.44, 0.06, 0.9, 0.479, 1.2),
  scar(-0.12, 0.415, 0.91, 0.433, 3.8),
  scar(0.32, 0.335, 0.89, 0.465, 5.6),
  scar(-0.4, -0.39, 0.88, 0.402, 2.7),
  scar(-0.64, -0.51, -0.57, 0.489, 0.5),
  scar(-0.27, -0.35, -0.91, 0.425, 4.9),
  scar(0.19, -0.51, -0.84, 0.466, 2.3),
];

// Bud scar heightfield with central septum plug, concentric chitin lamellae
// and scalloped radial wall folds matching FE-SEM/AFM profiles.
function scarHeight(r: number, theta: number, phase: number) {
  const a = theta + phase;
  const distortion = 0.025 * sin(3 * a) + 0.015 * cos(7 * a + phase) + 0.011 * sin(13 * a + phase);
  const d = r * (1 + distortion);
  const crease = sin(24 * a + 1.9 * sin(7 * a) + 0.65 * cos(3 * a));
  const microFold = sin(42 * a + 2.4 * cos(5 * a + phase));
  const folds =
    0.84 + 0.13 * crease + 0.045 * microFold + 0.08 * sin(11 * a + phase) + 0.08 * sin(5 * a);
  const wear = 1 - 0.38 * ramp(0.982, 1, cos(a - 0.8));
  // Subtle concentric chitin rings inside the plug and inner collar wall.
  const concentric = 0.008 * sin(d * 24 + 0.7 * crease) * bell(d, 0.56, 0.34);
  const plug = 0.032 * bell(d, 0, 0.36) - 0.038 * (1 - ramp(0.38, 0.78, d));
  const groove = -0.052 * bell(d, 0.65, 0.145);
  const lip =
    0.132 * bell(d, 0.96 + 0.011 * crease, 0.112) +
    0.046 * bell(d, 0.822, 0.085) +
    0.026 * bell(d, 1.15, 0.102);
  return (plug + groove + concentric + lip * folds * wear) * (1 - ramp(1.24, 1.4, r));
}

const offset = new T.Vector3();
function imprint(x: number, y: number, z: number) {
  let height = 0;
  for (const mark of scars) {
    offset.set(x, y, z).sub(mark.center);
    if (offset.lengthSq() > 2.2 * mark.radius ** 2) continue;
    const u = offset.dot(mark.tangent) * 0.97,
      v = offset.dot(mark.up) * 1.03;
    const r = sqrt(u * u + v * v) / mark.radius;
    height += scarHeight(r, Math.atan2(v, u), mark.phase);
  }
  return height;
}

// Compress the azimuthal spacing slightly on the visible face. Each ring
// wraps by index, so no duplicated vertices or hard normal seams occur.
const directions = Array.from({ length: around }, (_, i) => {
  const a = (i * 2 * PI) / around;
  const angle = a + 0.14 * cos(a);
  return {
    angle,
    c: cos(angle),
    s: sin(angle),
    folds: 0.012 * sin(8 * angle) + 0.008 * cos(17 * angle) + 0.004 * sin(29 * angle),
  };
});

function vertex(values: Float32Array, id: number, u: number, v: number, w: number) {
  values[3 * id] = ax * u - ay * v;
  values[3 * id + 1] = ay * u + ax * v;
  values[3 * id + 2] = w;
}

function mother(values: Float32Array) {
  vertex(values, 0, -length, 0, 0);
  for (let row = 0; row < motherRows; row++) {
    const phi = ((PI - cut) * (row + 1)) / motherRows;
    const round = ramp(cut, 0.78, PI - phi);
    const fade = ramp(0, 0.06, phi) * ramp(cut, 0.55, PI - phi);
    const u = -length * cos(phi),
      radius = sin(phi);
    for (let i = 0; i < around; i++) {
      const { c, s } = directions[i]!;
      const along = u + shear * radius * c * round;
      const v = blend(transverse, width, round) * radius * c;
      const z = blend(transverse, mz, round) * radius * s;
      const x = ax * along - ay * v,
        y = ay * along + ax * v;
      const h = fade * relief(x, y, z) + imprint(x, y, z);
      const nx = x / (mx * mx),
        ny = y / (my * my),
        nz = z / (mz * mz);
      const scale = h / sqrt(nx * nx + ny * ny + nz * nz);
      const k = 3 * (ring(row) + i);
      values[k] = x + scale * nx;
      values[k + 1] = y + scale * ny;
      values[k + 2] = z + scale * nz;
    }
  }
}

function daughter() {
  const values = new Float32Array(3 * around * budRows);
  for (let row = 0; row < budRows; row++) {
    const phi = shoulder + ((PI - shoulder) * row) / budRows;
    const fade = ramp(0, 0.1, PI - phi);
    const u = -cos(phi),
      radius = 0.94 * sin(phi);
    for (let i = 0; i < around; i++) {
      const { c, s } = directions[i]!;
      const v = radius * c,
        w = radius * s;
      const scale = 1 + fade * 0.34 * relief(4.1 + u * 1.6, v * 1.6, w * 1.6);
      vertex(values, row * around + i, u * scale, v * scale, w * scale);
    }
  }
  return values;
}

// At a fixed angular address the scar and bud undulations stay attached
// to the tissue. Cache these relief samples across cell-cycle updates.
function capDetails() {
  return Array.from({ length: throatRows + shoulderRows }, (_, j) => {
    const row = motherRows + j;
    const left = row < firstBud;
    const t = left
      ? (lastMother - row + 1) / (throatRows + 1)
      : (row - firstBud + 1) / (shoulderRows + 1);
    const a = cos(shoulder * t),
      b = 0.94 * sin(shoulder * t);
    const details = Float32Array.from(directions, ({ angle, c, s }) =>
      left
        ? scarHeight((transverse * sin(cut * t)) / 0.442, angle, 2.42)
        : 0.34 * ramp(0.15, 0.54, t) * relief(4.1 - a * 1.6, b * c * 1.6, b * s * 1.6),
    );
    return { row, left, t, a, b, details };
  });
}

function collar(
  values: Float32Array,
  radius: number,
  center: number,
  apart: boolean,
  caps: ReturnType<typeof capDetails>,
) {
  const gap = center - radius - length;
  const closing = ramp(-0.1, 0.096, gap);
  const joint = length + 0.048;
  const waist = 0.4 + 0.054 * radius;
  const endR = 0.94 * radius * sin(shoulder),
    endU = center - radius * cos(shoulder);
  const startSlope = (-transverse / length / Math.tan(cut)) * (joint - baseU);
  const endSlope = (0.94 / Math.tan(shoulder)) * (endU - joint);
  for (const { row, left, t, a, b, details } of caps) {
    const u = blend(joint, left ? baseU : endU, left ? t : t * (0.29 + 0.71 * t));
    const radial =
      blend(waist, left ? baseR : endR, ease(t)) +
      (left ? startSlope : -endSlope * 1.71) * t * t * (1 - t);
    const capU = left ? length * cos(cut * t) : center - radius * a;
    const capR = left ? transverse * sin(cut * t) : radius * b;
    const tether = apart ? 0 : closing * (1 - t) ** 6;
    const neckU = blend(u, capU, closing) + tether * (joint - (left ? length : center - radius));
    const neckR = blend(radial, capR, closing) + tether * 0.052;
    const band = left
      ? 0.04 * bell(t, 0.28, 0.125) + 0.011 * bell(t, 0.58, 0.078)
      : 0.027 * bell(t, 0.22, 0.115);
    const birthScar = -0.015 * bell(capR, 0.395, 0.095);
    const press = closing * ramp(0, 0.1, t) * (1 - ramp(0.78, 1, t));
    for (let i = 0; i < around; i++) {
      const { c, s, folds } = directions[i]!;
      const lip = left ? details[i]! : birthScar;
      const bump = left ? 0 : radius * details[i]!;
      const ridge = band * (1 + folds * 12) * (1 - closing);
      const r = neckR * (1 + folds * (1 - t) ** 3) + ridge + bump * b;
      vertex(values, ring(row) + i, neckU - bump * a + lip * press, r * c, r * s);
    }
  }
}

function topology(apart: boolean) {
  const geometry = new T.BufferGeometry();
  const vertices = new Float32Array(3 * (tip + (apart ? 3 : 1)));
  const indices = new Uint32Array(6 * around * rows);
  let cursor = 0;
  const triangle = (a: number, b: number, c: number) => {
    indices[cursor++] = a;
    indices[cursor++] = b;
    indices[cursor++] = c;
  };
  for (let i = 0; i < around; i++) {
    const j = (i + 1) % around;
    triangle(0, ring(0) + j, ring(0) + i);
    triangle(tip, ring(rows - 1) + i, ring(rows - 1) + j);
    if (apart) {
      triangle(tip + 1, ring(lastMother) + i, ring(lastMother) + j);
      triangle(tip + 2, ring(firstBud) + j, ring(firstBud) + i);
    }
  }
  for (let row = 0; row < rows - 1; row++) {
    if (apart && row === lastMother) continue;
    const a = ring(row),
      b = ring(row + 1);
    for (let i = 0; i < around; i++) {
      const j = (i + 1) % around;
      if ((row + i) % 2) {
        triangle(a + i, a + j, b + i);
        triangle(a + j, b + j, b + i);
      } else {
        triangle(a + i, a + j, b + j);
        triangle(a + i, b + j, b + i);
      }
    }
  }
  geometry.setAttribute('position', new T.BufferAttribute(vertices, 3));
  geometry.setIndex(new T.BufferAttribute(indices, 1));
  return geometry;
}

// Translation and uniform growth preserve normals on the bud. Only the
// collar changes shape, including the two rings where it meets each body.
function refreshNormals(geometry: T.BufferGeometry, apart: boolean) {
  if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const along = new T.Vector3(),
    across = new T.Vector3(),
    temp = new T.Vector3();
  for (let row = motherRows - 1; row <= firstBud + shoulderRows; row++) {
    const start = ring(row);
    for (let i = 0; i < around; i++) {
      const prev = apart && row === firstBud ? tip + 2 : start - around + i;
      const next = apart && row === lastMother ? tip + 1 : start + around + i;
      along.fromBufferAttribute(positions, next).sub(temp.fromBufferAttribute(positions, prev));
      across
        .fromBufferAttribute(positions, start + ((i + 1) % around))
        .sub(temp.fromBufferAttribute(positions, start + ((i + around - 1) % around)));
      across.cross(along).normalize();
      normals.setXYZ(start + i, across.x, across.y, across.z);
    }
  }
  normals.needsUpdate = true;
}

export class Exterior {
  readonly root = new T.Group();
  private readonly sem = electronSurface();
  private readonly section = sectionedWall();
  private readonly shell: T.Mesh<T.BufferGeometry, T.MeshBasicNodeMaterial>;
  private readonly back: T.Mesh<T.BufferGeometry, T.MeshBasicNodeMaterial>;
  private readonly daughter = daughter();
  private readonly coat: ReturnType<typeof brush>;
  private readonly budCoat = brush(this.daughter, 0, this.daughter.length / 3, true);
  private readonly furrows = eisosomes();
  private readonly caps = capDetails();
  private factor = -1;
  private distance = -1;
  private apart = false;

  constructor() {
    this.shell = new T.Mesh(topology(false), this.section.material);
    this.shell.renderOrder = 10;
    this.back = new T.Mesh(this.shell.geometry, interiorWall());
    this.back.renderOrder = 1;
    this.root.add(this.shell, this.back);
    const xyz = this.shell.geometry.getAttribute('position').array as Float32Array;
    mother(xyz);
    this.coat = brush(xyz, 0, ring(motherRows), false);
    this.root.add(this.coat.mesh, this.budCoat.mesh, this.furrows);
    this.update(0.31, 0);
  }

  display(mode: 'sem' | 'open' | 'hidden') {
    this.root.visible = mode !== 'hidden';
    this.coat.mesh.visible =
      this.budCoat.mesh.visible =
      this.back.visible =
      this.furrows.visible =
        mode === 'open';
    this.shell.material = mode === 'sem' ? this.sem : this.section.material;
  }

  opacity(alpha: number) {
    this.section.material.opacity = alpha;
    const strength = Math.min(1, alpha / 0.38);
    this.coat.opacity(strength);
    this.budCoat.opacity(strength);
    this.furrows.material.opacity = this.back.material.opacity = strength;
  }

  update(budRadius: number, separation: number) {
    if (this.factor === budRadius && this.distance === separation) return;
    const { radius, center } = budFrame(budRadius, separation);
    const apart = budRadius === 0 || center - radius - length >= 0.096;
    this.section.update(center, apart);
    this.budCoat.mesh.scale.setScalar(radius);
    this.budCoat.mesh.position.set(ax * center, ay * center, 0);
    if (apart !== this.apart) {
      const old = this.shell.geometry;
      const fresh = topology(apart);
      fresh
        .getAttribute('position')
        .array.set(old.getAttribute('position').array.subarray(0, 3 * ring(motherRows)));
      this.shell.geometry = this.back.geometry = fresh;
      old.dispose();
      this.apart = apart;
    }
    this.factor = budRadius;
    this.distance = separation;
    const geometry = this.shell.geometry;
    const position = geometry.getAttribute('position');
    const xyz = position.array as Float32Array;
    collar(xyz, radius, center, apart, this.caps);
    const start = 3 * ring(firstBud + shoulderRows);
    for (let j = 0; j < this.daughter.length; j += 3) {
      xyz[start + j] = center * ax + radius * this.daughter[j]!;
      xyz[start + j + 1] = center * ay + radius * this.daughter[j + 1]!;
      xyz[start + j + 2] = radius * this.daughter[j + 2]!;
    }
    vertex(xyz, tip, center + radius, 0, 0);
    if (apart) {
      vertex(xyz, tip + 1, length, 0, 0);
      vertex(xyz, tip + 2, center - radius, 0, 0);
    }
    position.needsUpdate = true;
    refreshNormals(geometry, apart);
    geometry.computeBoundingSphere();
  }
}

// Branching yeast mitochondrial reticulum in µm with smooth SDF-fused branch
// junctions, beveled double-membrane cutaway windows, lamellar cristae,
// 86° F1F0 ATP synthase V-dimer rows, respiratory supercomplex clusters, and
// mtDNA nucleoids nestled in the mitochondrial matrix.
import { handheld } from './resolution';
import { assemble, synthase, membranePair, respiratoryPair, SurfaceChannels } from './assemblies';
import { detailAt } from './structure';
import { Detail, sequence } from './detail';
import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { microSurface, type SurfaceOptions } from './optics';

const { sin, cos, PI, sqrt } = Math;
const { smoothstep, lerp } = T.MathUtils;
type Surface = (
  hex: string,
  glow?: number,
  scale?: number,
  opts?: SurfaceOptions,
) => T.MeshSSSNodeMaterial;
type Point = [number, number, number];
type Window = [start: number, end: number, face: 1 | -1];

const trunks: { path: Point[]; width: number; windows: Window[]; flareStart?: boolean }[] = [
  {
    path: [
      [-2.07, 0.74, 0.37],
      [-2.05, 0.19, 0.62],
      [-1.87, -0.44, 0.77],
      [-1.59, -0.77, 0.88],
      [-1.09, -0.91, 0.94],
      [-0.8, -1.19, 0.85],
      [-0.63, -1.59, 0.61],
      [-0.34, -1.85, 0.34],
      [0.16, -1.86, 0.21],
      [0.65, -1.8, 0.25],
    ],
    width: 0.184,
    windows: [
      [0.045, 0.485, 1],
      [0.615, 0.945, 1],
    ],
  },
  {
    path: [
      [1.26, -1.51, 0.42],
      [1.76, -1.19, 0.44],
      [1.96, -0.72, 0.65],
      [1.91, -0.25, 0.68],
      [1.7, 0.07, 0.74],
      [1.56, 0.37, 0.74],
      [1.77, 0.66, 0.24],
      [1.76, 0.76, -0.51],
      [1.33, 0.98, -1.12],
      [1.27, 0.55, -1.47],
      [0.96, 0.26, -1.71],
    ],
    width: 0.182,
    windows: [
      [0.035, 0.405, 1],
      [0.697, 0.96, -1],
    ],
  },
  {
    path: [
      [0.67, 1.39, 0.85],
      [0.31, 1.49, 0.76],
      [0.04, 1.74, 0.51],
      [-0.49, 1.82, 0.38],
      [-0.98, 1.67, 0.47],
      [-1.09, 1.52, -0.45],
      [-1.5, 1.13, -0.68],
      [-1.63, 0.66, -0.93],
      [-1.95, 0.2, -0.73],
    ],
    width: 0.155,
    windows: [
      [0.046, 0.38, 1],
      [0.633, 0.957, -1],
    ],
  },
  {
    path: [
      [-0.84, -1.16, 0.86],
      [-0.62, -0.82, 1.22],
      [-0.35, -0.66, 1.43],
      [0.08, -0.62, 1.51],
      [0.39, -0.31, 1.53],
    ],
    width: 0.122,
    windows: [[0.22, 0.91, 1]],
    flareStart: true,
  },
  {
    path: [
      [-0.2, -1.87, 0.106],
      [-0.31, -1.84, -0.58],
      [-0.04, -1.4, -1.23],
      [0.48, -1.24, -1.34],
      [1.07, -1, -1.26],
      [1.58, -0.78, -0.97],
      [1.9, -0.87, 0.11],
      [1.92, -0.86, 0.46],
    ],
    width: 0.124,
    windows: [[0.24, 0.72, -1]],
  },
  // Cortical anastomosing bridge linking upper-left and upper-rear tubules into a unified reticulum.
  {
    path: [
      [-2.04, 0.65, 0.36],
      [-1.98, 1.05, 0.08],
      [-1.72, 1.38, -0.26],
      [-1.36, 1.52, -0.42],
    ],
    width: 0.108,
    windows: [],
    flareStart: true,
  },
  // Lower cortical anastomosing bridge linking trunk 0 and trunk 1 beneath the vacuole.
  {
    path: [
      [0.48, -1.82, 0.25],
      [0.82, -1.78, 0.34],
      [1.08, -1.66, 0.4],
      [1.34, -1.46, 0.42],
    ],
    width: 0.112,
    windows: [],
    flareStart: true,
  },
];

class Sheets {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly uv: number[] = [];
  private readonly indices: number[] = [];
  private readonly seams: [number, number][] = [];

  vertex(p: T.Vector3, shade: number, u: number, v: number) {
    this.positions.push(p.x, p.y, p.z);
    this.colors.push(shade, shade ** 1.24, shade ** 1.42);
    this.uv.push(u, v);
  }

  closeRing(columns: number) {
    const last = this.positions.length / 3 - 1;
    this.seams.push([last - columns, last]);
  }

  grid(rows: number, columns: number, add: (i: number, j: number) => void) {
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= columns; j++) {
        add(i, j);
        if (i && j) {
          const d = this.positions.length / 3 - 1;
          const a = d - columns - 2;
          this.indices.push(a, a + 1, d - 1, a + 1, d, d - 1);
        }
      }
    }
  }

  draw(group: T.Group, material: T.MeshSSSNodeMaterial) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    const normals = geo.getAttribute('normal');
    const n = new T.Vector3(),
      other = new T.Vector3();
    for (const [a, b] of this.seams) {
      n.fromBufferAttribute(normals, a).add(other.fromBufferAttribute(normals, b)).normalize();
      normals.setXYZ(a, n.x, n.y, n.z);
      normals.setXYZ(b, n.x, n.y, n.z);
    }
    material.vertexColors = true;
    material.side = T.DoubleSide;
    group.add(new T.Mesh(geo, material));
    return material;
  }
}

type Frame = {
  center: T.Vector3;
  tangent: T.Vector3;
  face: T.Vector3;
  side: T.Vector3;
  width: number;
  depth: number;
  opening: number;
  distance: number;
};

function section(f: Frame, a: number, radial: number) {
  const s = f.distance;
  const r =
    radial *
    (1 +
      0.04 * sin(3 * a + s * 6) +
      0.02 * cos(5 * a - s * 14) +
      0.01 * sin(8 * a + s * 29) * cos(4 * a - s * 17));
  return f.center
    .clone()
    .addScaledVector(f.side, sin(a) * f.width * r)
    .addScaledVector(f.face, cos(a) * f.depth * r);
}

// Unified sculpted F1F0 ATP synthase monomer (F0 foot + central stalk +
// 6-lobed catalytic F1 crown) vertex-colored for one single instanced draw call.
function f1f0MonomerGeometry() {
  const crown = new T.SphereGeometry(1, 8, 5);
  const cp = crown.getAttribute('position');
  const cc = new Float32Array(cp.count * 3);
  const v = new T.Vector3();
  const cCrownLo = new T.Color('#df9e42');
  const cCrownHi = new T.Color('#ffecb4');
  const tmp = new T.Color();
  for (let i = 0; i < cp.count; i++) {
    v.fromBufferAttribute(cp, i);
    const rXZ = Math.hypot(v.x, v.z);
    const angle = Math.atan2(v.z, v.x);
    const belly = 0.78 + 0.34 * smoothstep(v.y, -0.95, 0.32) - 0.14 * smoothstep(v.y, 0.35, 1.0);
    const hexLobe = 1 + (0.15 * cos(6 * angle) + 0.06 * cos(3 * angle)) * (rXZ * rXZ);
    const topDimple = v.y > 0.72 ? 1 - 0.18 * (1 - rXZ) : 1;
    cp.setXYZ(
      i,
      v.x * belly * hexLobe * 0.0078,
      v.y * 1.12 * topDimple * 0.0088 + 0.0195,
      v.z * belly * hexLobe * 0.0078,
    );
    tmp.copy(cCrownLo).lerp(cCrownHi, T.MathUtils.clamp((v.y + 0.85) * 0.58, 0, 1));
    cc[i * 3] = tmp.r;
    cc[i * 3 + 1] = tmp.g;
    cc[i * 3 + 2] = tmp.b;
  }
  crown.setAttribute('color', new T.BufferAttribute(cc, 3));

  const stalk = new T.CylinderGeometry(0.0022, 0.0044, 0.019, 5, 1);
  stalk.translate(0, 0.0085, 0);
  const sp = stalk.getAttribute('position');
  const sc = new Float32Array(sp.count * 3);
  const cBase = new T.Color('#9c421b');
  const cMid = new T.Color('#cc6e34');
  for (let i = 0; i < sp.count; i++) {
    const t = T.MathUtils.clamp(sp.getY(i) / 0.018, 0, 1);
    tmp.copy(cBase).lerp(cMid, t);
    sc[i * 3] = tmp.r;
    sc[i * 3 + 1] = tmp.g;
    sc[i * 3 + 2] = tmp.b;
  }
  stalk.setAttribute('color', new T.BufferAttribute(sc, 3));

  const merged = mergeGeometries([crown, stalk], false);
  crown.dispose();
  stalk.dispose();
  merged.computeVertexNormals();
  return merged;
}

class DimerRows {
  private readonly monomers: T.Matrix4[] = [];

  add(p: T.Vector3, along: T.Vector3, outward: T.Vector3, size: number) {
    const across = new T.Vector3().crossVectors(along, outward).normalize();
    const rise = new T.Vector3().crossVectors(across, along);
    const angle = (43 * PI) / 180;
    for (const side of [-1, 1]) {
      const axis = rise
        .clone()
        .multiplyScalar(cos(angle))
        .addScaledVector(across, side * sin(angle));
      const z = new T.Vector3().crossVectors(along, axis);
      const frame = new T.Matrix4().makeBasis(along, axis, z);
      const foot = p
        .clone()
        .addScaledVector(across, side * 0.0024)
        .addScaledVector(rise, -0.0018);
      this.monomers.push(frame.scale(new T.Vector3(size, size, size)).setPosition(foot));
    }
  }

  draw(group: T.Group) {
    assemble(group, this.monomers, {
      overview: f1f0MonomerGeometry(),
      close: synthase(),
      diameter: 0.019,
      pickable: true,
    });
  }
}

// Leave a pocket between adjacent cristae. A folded DNA segment winds
// around the protein-rich core in the local frame of the tubule. The two
// ends turn back into the core, leaving the molecule's topology unspecified.
function nucleoid(f: Frame, phase: number, core: Detail, dna: Detail) {
  const scale = f.width / 0.18;
  const site = (x: number, y: number, z: number) =>
    f.center
      .clone()
      .addScaledVector(f.tangent, x * f.width)
      .addScaledVector(f.side, y * f.width)
      .addScaledVector(f.face, z * f.depth);
  const center = site(0, 0, 0.08);
  core.complex(center, 0.032 * scale, '#ce4a20', '#ffcb5a', phase);
  for (let j = 0; j < 62; j++) {
    const a = j * 2.39996,
      r = 0.46 + 0.17 * sin(phase + 27 * j);
    const p = site(r * cos(a) * 0.79, r * sin(a), -0.16 + 0.27 * sin(j * 4));
    dna.bead(p, (0.0029 + 0.002 * cos(a)) * scale, j % 4 ? '#ea8456' : '#ffa744', 0.18);
  }
  core.glow(center, 0.171 * scale, '#ff8630', 0.39);
  const nodes = Array.from({ length: 113 }, (_, i) => {
    const t = i / 112,
      a = 7 * PI * t + phase,
      b = a * 2.16 + 0.72 * sin(4 * a);
    const amp = 0.73 + 0.24 * cos(b + 1.43) + 0.14 * sin(3 * a + t * 6);
    const w = Math.min(1, 12 * t, 12 * (1 - t));
    return site(w * 0.36 * amp * sin(a), w * 0.47 * amp * cos(a), 0.08 + w * 0.28 * sin(b));
  });
  const curve = new T.CatmullRomCurve3(nodes);
  const steps = 260;
  const frame = curve.computeFrenetFrames(steps, false);
  const strands: [T.Vector3[], T.Vector3[]] = [[], []];
  for (let i = 0; i <= steps; i++) {
    const p = curve.getPointAt(i / steps);
    const a = 0.65 * i + phase;
    const offset = frame.normals[i]!.clone()
      .multiplyScalar(cos(a))
      .addScaledVector(frame.binormals[i]!, sin(a))
      .multiplyScalar(0.0052 * scale);
    const left = p.clone().add(offset),
      right = p.clone().sub(offset);
    strands[0].push(left);
    strands[1].push(right);
    if (i % 3 === 0) dna.strand([left, right], 0.0013 * scale, '#ffb86f', 1);
    if (i % 21 === 7) core.complex(p, 0.009 * scale, '#ff8634', '#ffe5aa', a);
  }
  core.strand(strands[0], 0.0034 * scale, '#ffe19a', steps);
  dna.strand(strands[1], 0.003 * scale, '#91efde', steps);
}

// Living matrix elements: luminous mtDNA nucleoid condensates, 74S mitoribosomes
// and respiratory supercomplex (Complex III/IV) clusters along crista side walls.
class MatrixLife {
  private readonly nucleoids: T.Matrix4[] = [];
  private readonly mitoribosomes: T.Matrix4[] = [];

  seed(f: Frame, phase: number) {
    if (sin(phase * 1.9 + f.distance * 7.3) > 0.52) {
      const offset = f.center
        .clone()
        .addScaledVector(f.side, f.width * 0.24 * sin(phase * 2.7))
        .addScaledVector(f.face, -f.depth * (0.34 + 0.16 * cos(phase * 1.4)));
      const q = new T.Quaternion().setFromEuler(new T.Euler(phase, phase * 1.7, phase * 0.6));
      const baseScale = f.width * (0.1 + 0.032 * sin(phase * 3.1));
      for (let k = 0; k < 3; k++) {
        const a = phase + k * 2.094;
        const p = offset
          .clone()
          .addScaledVector(f.tangent, baseScale * 0.65 * cos(a))
          .addScaledVector(f.side, baseScale * 0.55 * sin(a));
        const r = baseScale * (0.72 + 0.22 * cos(a * 2));
        this.nucleoids.push(new T.Matrix4().compose(p, q, new T.Vector3(r * 1.15, r * 0.88, r)));
      }
    }
    for (let j = 0; j < 4; j++) {
      const a = phase * 3.1 + j * 1.57;
      const p = f.center
        .clone()
        .addScaledVector(f.side, f.width * 0.44 * sin(a))
        .addScaledVector(f.face, -f.depth * (0.44 + 0.18 * cos(a * 1.3)))
        .addScaledVector(f.tangent, f.width * 0.25 * cos(a * 2.1));
      const r = 0.0072 + 0.0032 * (0.5 + 0.5 * sin(a * 4.3));
      this.mitoribosomes.push(new T.Matrix4().makeScale(r, r * 0.85, r).setPosition(p));
    }
  }

  draw(group: T.Group) {
    if (this.nucleoids.length) {
      const geo = new T.IcosahedronGeometry(1, 1);
      const mat = microSurface('#f0923e', 0.34, { roughness: 0.26, rimTint: '#ffd264' });
      const batch = new T.InstancedMesh(geo, mat, this.nucleoids.length);
      this.nucleoids.forEach((m, i) => batch.setMatrixAt(i, m));
      group.add(batch);
    }
    if (this.mitoribosomes.length) {
      const geo = new T.IcosahedronGeometry(1, 0);
      geo.setAttribute('normal', geo.getAttribute('position').clone());
      const mat = microSurface('#d6714c', 0.08, { roughness: 0.36 });
      const batch = new T.InstancedMesh(geo, mat, this.mitoribosomes.length);
      this.mitoribosomes.forEach((m, i) => batch.setMatrixAt(i, m));
      group.add(batch);
    }
  }
}

function crista(
  walls: Sheets,
  crests: Sheets,
  dimers: DimerRows,
  respiratory: Detail,
  complexes: T.Matrix4[],
  f: Frame,
  sign: number,
  phase: number,
  reach: number,
  lean: number,
) {
  const twist = 0.16 * sin(phase * 1.37);
  const bend = 0.15 * cos(phase * 2.63);
  // Open out from a short junction at the inner boundary membrane.
  // The free rim curls back around the distal end, leaving matrix on
  // both sides. Keep the base clear of the back wall of the tubule.
  const short = reach < 1;
  const segments = handheld ? (short ? 8 : 12) : short ? 30 : 44;
  const profile = (t: number) => {
    const flare = smoothstep(t, 0, 0.24);
    const roll = smoothstep(t, 0.72, 1);
    const x = sign * (0.78 - reach * t);
    const ceiling = sqrt(Math.max(0.028, 0.55 - x * x));
    const shoulder = 0.063 * sin(8 * t + phase) + 0.02 * sin(t * 16 + phase);
    const top = Math.min(ceiling, (short ? 0.46 : 0.56) + 0.075 * cos(phase) + shoulder);
    const base = -ceiling * (0.76 + 0.12 * sin(phase + 3 * t));
    const middle = lerp(base, top, 0.48 + 0.07 * sin(phase));
    const open = (0.5 + 0.5 * flare) * sqrt(1 - roll * roll);
    const slope = lean + 0.12 * sin(t * 5 + phase);
    const curve =
      (twist * t + bend * sin(PI * t)) * (short ? 0.52 : 1) + 0.029 * sin(t * 10 + phase);
    const thickness = (0.069 + 0.025 * flare + 0.009 * cos(phase + t * 8)) * open;
    const point = (level: number, edge: number) => {
      const z = lerp(middle, lerp(base, top, level), open);
      const y =
        curve +
        slope * z +
        0.09 * z * z * sin(phase + t * 7) +
        edge * thickness * (1 + 0.12 * sin(10 * z + phase + 9 * t));
      const p = f.center
        .clone()
        .addScaledVector(f.side, f.width * x)
        .addScaledVector(f.face, f.depth * z);
      if (t < 0.16) {
        const root = section(f, sign * (PI / 2 - 0.12 * (level - 0.5)), 0.8);
        p.lerp(root, 1 - smoothstep(t, 0, 0.16));
      }
      return p.addScaledVector(f.tangent, f.width * y);
    };
    return { point, slope, roll };
  };
  const ribs = Array.from({ length: segments + 1 }, (_, i) => profile(i / segments));
  // Both faces meet the rounded lip at the same sampled positions.
  const shape = [
    [0, 0],
    [0.015, -0.57],
    [0.048, -0.91],
    [0.1, -1],
    [0.26, -0.97],
    [0.42, -1.06],
    [0.58, -1.04],
    [0.73, -0.95],
    [0.85, -1],
    [0.91, -1],
    [0.949, -0.94],
    [0.978, -0.76],
    [0.995, -0.4],
    [1, 0],
  ] as const;
  const last = 2 * (shape.length - 1);
  const band = (sheet: Sheets, first: number, end: number) => {
    sheet.grid(segments, end - first, (i, j) => {
      const k = first + j;
      const [level, edge] = shape[Math.min(k, last - k)]!;
      const t = i / segments;
      const { point, roll } = ribs[i]!;
      const light =
        0.26 +
        0.82 * level ** 1.25 * (1 - 0.42 * roll) * (0.86 + 0.14 * sin(t * 9 + phase + 2 * level));
      sheet.vertex(
        point(level, k < shape.length ? edge : -edge),
        light,
        t * f.width * reach,
        k * 0.01,
      );
    });
  };
  band(walls, 0, 10);
  band(crests, 10, last - 10);
  band(walls, last - 10, last);

  // Place respiratory particles on the two faces of the actual folded
  // sheet. Keep the paired synthase rows on the narrow crest unobstructed.
  for (let i = 5; i < segments - 5; i += 4) {
    for (const side of [-1, 1]) {
      const a = phase * 2 + side * 1.7 + 3.75 * i;
      const rib = ribs[i]!;
      const h = 0.51 + 0.23 * sin(a);
      const pos = rib.point(h, side);
      const along = ribs[i + 1]!.point(h, side)
        .sub(ribs[i - 1]!.point(h, side))
        .normalize();
      const up = rib.point(h + 0.05, side).sub(rib.point(h - 0.05, side));
      const normal = along.clone().cross(up).normalize();
      if (normal.dot(f.tangent) * side < 0) normal.negate();
      const pose = new T.Matrix4().makeBasis(along, normal, along.clone().cross(normal));
      pose.multiply(new T.Matrix4().makeRotationY(0.75 * sin(a)));
      complexes.push(pose.setPosition(pos));
      respiratory.bead(rib.point(0.33, side * 1.18), 0.0036, '#ffb656', 0.14);
    }
  }
  for (let i = 6; i < segments - 4; i += 13) {
    const rib = ribs[i]!;
    const side = i % 2 ? -1 : 1;
    respiratory.transfer(
      rib.point(0.44, side * 1.6),
      rib.point(1.11, side * 1.6),
      0.005,
      '#ffbe3c',
    );
  }

  const spacing = 0.024 + 0.006 * (1 - smoothstep(f.width, 0.105, 0.17));
  let gap = spacing + 0.006 * cos(phase);
  for (let i = 1; i < segments; i++) {
    const a = ribs[i - 1]!,
      b = ribs[i]!;
    const start = a.point(1, 0),
      end = b.point(1, 0);
    const length = start.distanceTo(end);
    const along = end.clone().sub(start).normalize();
    while (gap < length) {
      const t = gap / length;
      const slope = lerp(a.slope, b.slope, t);
      const up = f.face.clone().addScaledVector(f.tangent, (slope * f.width) / f.depth);
      if (i > 3 && b.roll < 0.76) {
        dimers.add(start.clone().lerp(end, t), along, up, 0.665 + 0.05 * sin(i + phase));
      }
      gap += spacing + 0.004 * cos(i * 1.3 + phase);
    }
    gap -= length;
  }
}

export function mitochondria(group: T.Group, surface: Surface) {
  const outer = new Sheets(),
    lining = new Sheets(),
    edges = new Sheets();
  const walls = new Sheets(),
    crests = new Sheets();
  const dimers = new DimerRows();
  const matrix = new MatrixLife();
  const cores = new Detail(),
    strands = new Detail();
  const focus = new T.Vector3();
  const respiratory = new Detail();
  const complexes: T.Matrix4[] = [];
  const channels = new SurfaceChannels();
  const lipids: T.Matrix4[] = [];
  const rnd = sequence(8137);

  trunks.forEach(({ path, width, windows, flareStart }, index) => {
    const curve = new T.CatmullRomCurve3(path.map((xyz) => new T.Vector3(...xyz)));
    const length = curve.getLength();
    const rows = Math.ceil(length * (handheld ? 19 : 65));
    const frames = curve.computeFrenetFrames(rows, false);
    let previous = 0;
    const cuts = windows.map(([start, end, facing]) => {
      const i = Math.round(((start + end) / 2) * rows);
      const angle = Math.atan2(facing * frames.binormals[i]!.z, facing * frames.normals[i]!.z);
      const delta = angle - previous;
      previous += Math.atan2(sin(delta), cos(delta));
      return { start, end, roll: previous };
    });
    const ring: Frame[] = [];
    for (let i = 0; i <= rows; i++) {
      const u = i / rows;
      const distance = u * length;
      const phase = distance * 6 + index * 3.7;
      let roll = cuts[0]?.roll ?? 0,
        opening = 0;
      cuts.forEach(({ start, end, roll: angle }, k) => {
        if (k) roll = lerp(roll, angle, smoothstep(u, cuts[k - 1]!.end, start));
        const margin = Math.min(u - start, end - u) * length;
        if (margin > 0) {
          const span = sqrt(1 - Math.max(0, 1 - margin / (1.45 * width)) ** 2);
          opening = span * (1.1 + 0.12 * sin(phase) + 0.045 * sin(phase * 3.31));
        }
      });
      roll += 0.18 * sin(phase * 0.82) + 0.05 * cos(phase * 2.23);
      const normal = frames.normals[i]!,
        binormal = frames.binormals[i]!;
      const face = normal.clone().multiplyScalar(cos(roll)).addScaledVector(binormal, sin(roll));
      const tangent = frames.tangents[i]!;
      const capDist = flareStart ? (index >= 5 ? 1 : 1 - u) : Math.min(u, 1 - u);
      const cap = Math.max(0, 1 - (capDist * length) / (width * 1.39));
      const branchFlare = flareStart
        ? 1 + 0.34 * Math.exp(-u * 14) + (index >= 5 ? 0.34 * Math.exp(-(1 - u) * 14) : 0)
        : 1;
      const taper = index < 3 ? 1 - 0.22 * smoothstep(u, 0.39, 0.81) : 1;
      const neck = Math.max(0, cos(phase * 1.14 + 0.64 * sin(phase * 0.51))) ** 6;
      const r =
        width *
        taper *
        branchFlare *
        sqrt(1 - cap * cap) *
        (1.04 -
          0.13 * neck +
          0.12 * sin(phase * 0.77) +
          0.055 * sin(phase * 1.71) +
          0.02 * cos(phase * 4.3));
      ring.push({
        center: curve.getPointAt(u),
        tangent,
        face,
        side: new T.Vector3().crossVectors(tangent, face),
        width: r,
        depth: r * (0.91 + 0.085 * sin(phase + 0.6)),
        opening,
        distance,
      });
    }

    const sweep = (sheet: Sheets, steps: number, radius: number, from: number, to: number) => {
      sheet.grid(to - from, steps, (i, j) => {
        const f = ring[from + i]!;
        const v = j / steps;
        const a = lerp(f.opening, 2 * PI - f.opening, v);
        const shade =
          radius === 1
            ? 0.82 + 0.11 * sin(a * 3 + f.distance * 8) + 0.07 * cos(f.distance * 32 + a)
            : 0.54 + 0.32 * cos(a) + 0.08 * sin(f.distance * 41 + a * 2);
        sheet.vertex(section(f, a, radius), shade, f.distance, v);
        if (j === steps && !f.opening) sheet.closeRing(steps);
      });
    };
    sweep(outer, handheld ? 18 : 58, 1, 0, rows);

    // Trace the flanks of every window, including the changing aperture
    // as a tubule bends away. Both lipids and complexes follow this frame.
    for (const [i, f] of ring.entries()) {
      if (f.width < 0.05) continue;
      if (i % 5 === 1) {
        const angle =
          f.opening + 0.38 + (2 * PI - 2 * f.opening - 0.76) * (0.5 + 0.5 * sin(i * 0.72 + index));
        const site = section(f, angle, 1);
        channels.add(site, site.clone().sub(f.center).normalize(), 0.025 + 0.008 * cos(i));
      }
      if (f.opening > 0) {
        for (const side of [-1, 1]) {
          const at = side * f.opening;
          const inner = section(f, at - side * 0.023, 0.81);
          const radial = section(f, at - side * 0.023, 0.99).sub(inner);
          const width = radial.length();
          radial.normalize();
          const lip = new T.Vector3().crossVectors(f.tangent, radial).normalize();
          const forward = new T.Vector3().crossVectors(radial, lip);
          const pose = new T.Matrix4().makeBasis(forward, radial, lip);
          lipids.push(pose.scale(new T.Vector3(0.036, width, 0.036)).setPosition(inner));
          if (i % 15 === 0) respiratory.glow(inner, 0.089, '#ff6416', 0.28);
        }
      }
      for (let k = 0; k < (handheld ? 6 : 13); k++) {
        const a = f.opening + (2 * PI - 2 * f.opening) * rnd();
        const p = section(f, a, 1.012);
        const r = 0.003 + 0.007 * rnd() ** 2;
        if (rnd() < 0.064) {
          const q = section(f, a, 1.05);
          respiratory.complex(q, 0.012, '#ac3422', '#ffa356', i);
        } else respiratory.bead(p, r, rnd() < 0.14 ? '#ffae54' : '#c7391c', 0.07);
      }
    }

    const lip = [
      [1, 0, 0.72],
      [0.976, -0.036, 1.0],
      [0.935, -0.034, 0.78],
      [0.908, 0.018, 0.16],
      [0.867, 0.034, 0.08],
      [0.842, -0.01, 0.72],
      [0.8, -0.024, 0.96],
      [0.78, 0, 0.46],
    ] as const;
    let k = 0;
    for (const [cutIndex, cut] of cuts.entries()) {
      const start = Math.floor(rows * cut.start),
        end = Math.ceil(rows * cut.end);
      const before = cuts[cutIndex - 1],
        after = cuts[cutIndex + 1];
      const first = before ? Math.round((rows * (before.end + cut.start)) / 2) : 0;
      const last = after ? Math.round((rows * (after.start + cut.end)) / 2) : rows;
      const margin = Math.ceil((1.5 * width * rows) / length);
      sweep(
        lining,
        handheld ? 12 : 30,
        0.78,
        Math.max(first, start - margin),
        Math.min(last, end + margin),
      );
      for (const direction of [-1, 1]) {
        edges.grid(end - start, lip.length - 1, (i, j) => {
          const f = ring[start + i]!;
          const [r, offset, shade] = lip[j]!;
          const angle = direction * (f.opening + offset * Math.min(1, f.opening * 4));
          edges.vertex(section(f, angle, r), shade, f.distance, j * 0.008);
        });
      }
      // Keep one larger nucleoid in the broadest part of each long
      // window. Omit the opposing folds here to make room in the matrix.
      const middle =
        index === 0 && cutIndex === 0
          ? ring[Math.round((1.63 * rows) / length)]!
          : ring[Math.round((start + end) / 2)]!;
      const pocket = (cut.end - cut.start) * length > width * 6;
      if (pocket) {
        nucleoid(middle, index + cutIndex * 2.4, cores, strands);
        if (index === 0 && cutIndex === 0) focus.copy(middle.center);
      }
      let u = cut.start + (width * 0.66) / length;
      while (u < cut.end - (width * 0.5) / length) {
        const f = ring[Math.round(u * rows)]!;
        if (pocket && Math.abs(u * length - middle.distance) < middle.width * 0.68) {
          u = (middle.distance + middle.width * 0.75) / length;
          continue;
        }
        const phase = index * 2.15 + k * 2.392 + 0.53 * sin(1.77 * k);
        const sign = sin(phase * 0.65) < 0 ? -1 : 1;
        const short = cos(phase * 1.31 + 0.37 * sin(phase)) > 0.73;
        const lean = 0.32 + 0.17 * sin(k * 0.61 + index) + 0.08 * sin(phase * 0.63);
        const reach = short ? 0.75 + 0.2 * sin(phase) : 1.29 + 0.21 * cos(phase);
        crista(walls, crests, dimers, respiratory, complexes, f, sign, phase, reach, lean);
        if (short) {
          crista(
            walls,
            crests,
            dimers,
            respiratory,
            complexes,
            f,
            -sign,
            phase + 1.7,
            1.44 - reach,
            lean * 0.64,
          );
        }
        if (k % 2 === 0) {
          const gap = ring[Math.round((u + (0.27 * f.width) / length) * rows)]!;
          matrix.seed(gap, phase);
        }
        u += (f.width / length) * (0.563 + 0.126 * sin(phase * 0.8) + 0.062 * cos(phase * 1.2));
        k++;
      }
    }
  });

  const base = outer.draw(
    group,
    surface('#f84218', 0.09, 1.0, {
      roughness: 0.3,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      sssTint: '#f55422',
      sssStrength: 0.78,
      relief: 0.2,
      breathe: 0.004,
    }),
  );

  lining.draw(
    group,
    surface('#8c1722', 0.18, 1.1, {
      roughness: 0.48,
      clearcoat: 0.38,
      sssTint: '#851828',
      sssStrength: 0.45,
      relief: 0.16,
    }),
  );
  edges.draw(
    group,
    surface('#df6e36', 0.07, 1.0, {
      roughness: 0.28,
      clearcoat: 0.86,
      clearcoatRoughness: 0.15,
      sssTint: '#ff9642',
      sssStrength: 0.75,
      relief: 0.12,
    }),
  );
  walls.draw(
    group,
    surface('#fa602d', 0.12, 1.15, {
      roughness: 0.34,
      clearcoat: 0.56,
      clearcoatRoughness: 0.28,
      sssTint: '#ff9830',
      sssStrength: 1.08,
      relief: 0.16,
    }),
  );
  const bright = crests.draw(
    group,
    surface('#ffad42', 0.22, 0.85, {
      roughness: 0.25,
      clearcoat: 0.72,
      clearcoatRoughness: 0.2,
      sssTint: '#ffd860',
      sssStrength: 1.18,
      relief: 0.1,
    }),
  );
  const fine = new T.Group();
  assemble(fine, complexes, {
    overview: respiratoryPair(false),
    close: respiratoryPair(true),
    diameter: 0.028,
  });
  cores.draw(group);
  strands.drawAt(group, 'ultra');
  matrix.draw(fine);
  respiratory.draw(fine);
  assemble(fine, lipids, {
    overview: membranePair(false),
    close: membranePair(true),
    diameter: 0.04,
  });
  detailAt(fine, 'high');
  group.add(fine);
  channels.draw(group, '#af2623', '#ff812c', '#ffdf89');
  return { base, bright, focus, enzymes: (target: T.Group) => dimers.draw(target) };
}

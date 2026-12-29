// Cut surfaces for the small, nearly spherical compartments. Local +Z looks
// into the opening. All coordinates here are fractions of the outer radius.
import { handheld } from './resolution';
import * as T from 'three/webgpu';
import { Detail, direction, sequence } from './detail';
import { surface, oil } from './optics';

const V = T.Vector3;
const { cos, sin, PI } = Math;
const tau = 2 * PI;
type Kind = 'oil' | 'matrix';

function opening(a: number) {
  return 0.977 + 0.054 * sin(3 * a + 1) + 0.032 * cos(5 * a);
}

function polar(a: number, angle: number, r: number) {
  return new V(r * sin(angle) * cos(a), r * sin(angle) * sin(a), r * cos(angle));
}

// The oil core fills the opening almost to the monolayer. The peroxisome
// has a deeper cavity with a second leaflet facing the matrix.
function inside(kind: Kind, a: number, t: number) {
  const angle = opening(a);
  if (kind === 'matrix') return polar(a, angle + (PI - angle) * t, 0.928);
  const p = polar(a, angle, 0.947);
  p.x *= 1 - t;
  p.y *= 1 - t;
  p.z += (0.28 - p.z) * (2 * t - t * t) + 0.016 * sin(4 * a + t * 13) * sin(PI * t);
  return p;
}

// Join the skins through a rolled edge, with one vertex at each pole and
// shared vertices at the azimuthal seam. Colours are in linear light.
function section(kind: Kind) {
  const xyz: number[] = [],
    rgb: number[] = [],
    indices: number[] = [];
  const n = handheld ? 36 : 96;
  const vertex = (p: T.Vector3, shade: number) => {
    xyz.push(p.x, p.y, p.z);
    rgb.push(shade, shade, shade);
  };
  vertex(new V(0, 0, -1), 1);
  const ring = (sample: (a: number) => T.Vector3, shade: number) => {
    const start = xyz.length / 3;
    for (let i = 0; i < n; i++) {
      const a = start + i,
        b = start + ((i + 1) % n);
      vertex(sample((tau * i) / n), shade);
      if (start === 1) indices.push(0, b, a);
      else indices.push(a - n, b - n, b, a - n, b, a);
    }
  };
  for (let i = 1; i <= 44; i++) ring((a) => polar(a, PI + ((opening(a) - PI) * i) / 44, 1), 1);
  const width = kind === 'oil' ? 0.053 : 0.072;
  for (let i = 1; i < 6; i++) {
    const f = (PI * i) / 6;
    ring((a) => polar(a, opening(a) - 0.5 * width * sin(f), 1 - 0.5 * width * (1 - cos(f))), 1.48);
  }
  for (let i = 0; i < 36; i++) ring((a) => inside(kind, a, i / 36), 0.52 + 0.24 * cos(i / 4));
  const end = xyz.length / 3;
  vertex(inside(kind, 0, 1), 0.54);
  for (let i = 0; i < n; i++) indices.push(end - n + i, end - n + ((i + 1) % n), end);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function edge(kind: Kind, group: T.Group) {
  const lipid = kind === 'oil';
  const heads = new Detail(),
    tails = new Detail();
  for (let i = 0; i < 140; i++) {
    const a = (tau * i) / 140;
    const angle = opening(a);
    const at = (r: number, turn = 0) => polar(a + turn, angle - 0.032, r);
    heads.bead(at(1), 0.019, lipid ? '#ffdc85' : '#92ffd4', 0.22);
    if (!lipid) heads.bead(at(0.928), 0.017, '#42e8c6', 0.16);
    for (const s of [-1, 1]) {
      tails.strand(
        [at(1), at(0.977, s * 0.012), at(0.959, s * 0.008), at(0.93, s * 0.015)],
        0.006,
        lipid ? '#ff9e38' : '#219c9c',
        4,
      );
    }
  }
  heads.drawAt(group, 'high');
  tails.drawAt(group, 'ultra');
}

export function oilSection(group: T.Group, center: T.Vector3, radius: number) {
  const drop = new T.Group();
  drop.position.copy(center);
  drop.scale.setScalar(radius);
  drop.rotation.set(0.2, -0.33, 0);
  drop.add(new T.Mesh(section('oil'), oil(true)));
  edge('oil', drop);
  const links = new Detail(),
    tails = new Detail();
  const rnd = sequence(6349);
  // Scattered three-tailed neutral lipids in the exposed oil. All three
  // branches start on the same short backbone and follow the curved face.
  for (let i = 0; i < 46; i++) {
    const a = 2.39996323 * i,
      t = 1 - Math.sqrt((i + 0.5) / 46) * 0.84;
    const p = inside('oil', a, t);
    const tangent = inside('oil', a, t - 0.01)
      .sub(p)
      .normalize();
    const across = inside('oil', a + 0.01, t)
      .sub(p)
      .normalize();
    const normal = tangent.clone().cross(across).normalize();
    p.addScaledVector(normal, 0.032);
    tangent.applyAxisAngle(normal, 0.82 + rnd() * 1.85);
    across.crossVectors(normal, tangent);
    for (let j = -1; j <= 1; j++) {
      const q = p.clone().addScaledVector(across, j * 0.036);
      links.bead(q, 0.022, j ? '#f78a27' : '#ffe36e', 0.23);
      const tail = [q];
      for (let k = 1; k <= 7; k++)
        tail.push(
          q
            .clone()
            .addScaledVector(tangent, k * 0.021)
            .addScaledVector(across, 0.009 * (k % 2) + j * 0.003 * k)
            .addScaledVector(normal, 0.012 * sin(k + a)),
        );
      if (j === 0) links.strand(tail, 0.008, '#e5882c', 7);
      else tails.strand(tail, 0.009, j > 0 ? '#e57424' : '#ffd067', 9);
    }
  }
  links.drawAt(drop, 'high');
  tails.drawAt(drop, 'ultra');
  group.add(drop);
  const inverse = drop.quaternion.clone().invert();
  return (n: T.Vector3) => {
    const local = n.clone().applyQuaternion(inverse);
    return local.z > cos(opening(Math.atan2(local.y, local.x)) + 0.045);
  };
}

const sites = [
  [0.18, -1.075, 1.08, 0.166],
  [1.39, 0.21, 0.75, 0.125],
  [-1.56, -1.22, 0.86, 0.108],
  [0.12, 1.49, -0.79, 0.096],
] as const;

export function peroxisomes(group: T.Group) {
  const geometry = section('matrix');
  const membrane = surface('#0ab390', 0.11, 0.22, {
    roughness: 0.26,
    sssTint: '#4be49e',
    clearcoat: 0.9,
    relief: 0.14,
  });
  membrane.vertexColors = true;
  const rnd = sequence(1941);
  for (const [index, [x, y, z, r]] of sites.entries()) {
    const body = new T.Group();
    body.position.set(x, y, z);
    body.scale.setScalar(r);
    body.rotation.set(-0.19 + 0.19 * index, 0.45 * cos(index * 2), index);
    body.add(new T.Mesh(geometry, membrane));
    edge('matrix', body);
    const enzymes = new Detail(),
      folds = new Detail();
    // Clusters of tetramers at different depths keep the lumen legible.
    for (let i = 0; i < 45; i++) {
      const p = direction(i, 45).multiplyScalar(i % 4 ? 0.71 : rnd() * 0.48);
      if (p.z > 0.21) continue;
      const up = direction((i * 13) % 45, 45);
      const u = up
        .clone()
        .cross(new V(0, 0, 1))
        .normalize();
      const v = up.clone().cross(u);
      const size = 0.065 + rnd() * 0.036;
      for (let j = 0; j < 4; j++) {
        const a = (j * PI) / 2;
        const q = p
          .clone()
          .addScaledVector(u, 1.04 * size * cos(a))
          .addScaledVector(v, 1.04 * size * sin(a))
          .addScaledVector(up, j % 2 ? size * 0.3 : -size * 0.3);
        enzymes.bead(q, size, j % 2 ? '#30be91' : '#b7d868');
        const turn = Array.from({ length: 14 }, (_, k) =>
          q
            .clone()
            .addScaledVector(u, size * 0.9 * sin(k * 0.7 + a))
            .addScaledVector(v, size * 0.9 * cos(k * 0.7 + a))
            .addScaledVector(up, size * (0.45 * sin(k * 1.52 + i) + (k - 6.5) / 10)),
        );
        folds.strand(turn, 0.015, j % 2 ? '#99f8ac' : '#ffdc82', 16);
        folds.bead(turn[0]!, 0.027, '#fa8c49', 0.25);
      }
    }
    for (let i = 0; i < 98; i++) {
      const n = direction(i, 98);
      if (n.z > 0.44) continue;
      enzymes.complex(n, 0.036 + rnd() * 0.033, '#198580', '#80eec0', i);
      if (i % 9 === 0) {
        folds.complex(n.clone().multiplyScalar(1.09), 0.058, '#43b4a4', '#ffe990', i);
        folds.transfer(
          n.clone().multiplyScalar(1.45),
          n.clone().multiplyScalar(0.82),
          0.027,
          '#afffbc',
        );
      }
    }
    enzymes.glow(new V(0, 0, 0.15), 1.31, '#52fbbc', 0.24);
    enzymes.draw(body);
    folds.drawAt(body, 'ultra');
    group.add(body);
  }
  const [x, y, z] = sites[0];
  return new V(x, y, z);
}

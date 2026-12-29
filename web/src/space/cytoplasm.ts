import { Polysomes } from './polysomes';
import * as T from 'three/webgpu';
import { droplets } from './storage';
import { Detail, direction, sequence } from './detail';
import { motherAxes, nucleusSphere, vacuoleSphere } from './geometry';

const V = T.Vector3;
const { sin, cos } = Math;
const tau = Math.PI * 2;
type Point = [number, number, number];

// Art-directed cortical bundles. The three routes from Traffic that carry
// cargo through the neck are separate and follow the actual bud position.
const paths: Point[][] = [
  [
    [-2.12, -0.15, 0.28],
    [-1.82, -0.99, 0.45],
    [-1.12, -1.29, 1.17],
    [-0.48, -1.52, 1.12],
    [0.02, -1.48, 1.1],
    [0.55, -1.35, 1.12],
    [1.16, -1.15, 0.95],
    [1.78, -0.71, 0.8],
    [2.02, 0.04, 0.58],
    [1.91, 0.71, 0.56],
    [1.97, 1.11, 0.22],
  ],
  [
    [-1.43, -1.51, -0.35],
    [-0.94, -1.7, 0.32],
    [-0.2, -1.79, 0.66],
    [0.45, -1.65, 0.76],
    [1.17, -1.35, 0.72],
    [1.73, -0.98, 0.49],
    [2.08, -0.45, 0.15],
    [2.21, 0.35, 0.12],
    [2.06, 1.04, 0.05],
  ],
  [
    [-1.85, 0.33, 0.98],
    [-1.63, 0.86, 1.14],
    [-1.25, 1.31, 1.02],
    [-0.78, 1.61, 0.95],
    [-0.16, 1.74, 0.85],
    [0.46, 1.6, 0.84],
    [1.11, 1.39, 0.79],
    [1.52, 1.26, 0.73],
    [2.04, 1.14, 0.18],
  ],
  [
    [-0.82, -1.61, -0.32],
    [-0.35, -1.11, -0.04],
    [0.12, -0.53, 0.66],
    [0.27, -0.02, 1.15],
    [0.57, 0.24, 1.28],
    [1.08, 0.35, 1.31],
    [1.47, 0.58, 1.17],
    [1.72, 0.91, 0.8],
    [2.08, 1.08, 0.07],
  ],
  [
    [-2.05, -0.47, -0.16],
    [-1.69, -0.91, -0.57],
    [-0.94, -1.34, -0.98],
    [0.03, -1.24, -1.47],
    [1.02, -0.61, -1.43],
    [1.53, 0.18, -1.17],
    [1.82, 0.91, -0.59],
    [2.04, 1.19, -0.23],
  ],
];

export function cortex(group: T.Group) {
  const d = new Detail();
  const rnd = sequence(7240);
  for (const [k, anchors] of paths.entries()) {
    const curve = new T.CatmullRomCurve3(anchors.map((p) => new V(...p)));
    const count = Math.ceil(curve.getLength() / 0.023);
    const frame = curve.computeFrenetFrames(count, false);
    for (let track = 0; track < (k % 2 ? 2 : 3); track++) {
      const filament: T.Vector3[] = [];
      const hue = ['#19cdac', '#61f1ce', '#118d9d'][track]!;
      for (let i = 0; i <= count; i++) {
        const u = i / count;
        const a = (track * tau) / 3 + u * 7.3 + 0.8 * sin(9 * u + k);
        const r = 0.013 + 0.04 * sin(12 * u + track * 0.3 + k) ** 2;
        const p = curve
          .getPointAt(u)
          .addScaledVector(frame.normals[i]!, r * cos(a))
          .addScaledVector(frame.binormals[i]!, r * sin(a));
        filament.push(p);
        const q = p
          .clone()
          .addScaledVector(frame.normals[i]!, 0.006 * cos(i * 1.43))
          .addScaledVector(frame.binormals[i]!, 0.006 * sin(i * 1.43));
        d.bead(q, 0.012, hue, 0.22);
        if (i % 31 === track * 4) {
          d.complex(p, 0.019 + rnd() * 0.007, '#1aa8a5', '#8effdb', i * 0.57);
          d.glow(p, 0.14, '#16f4ca', 0.18);
        }
      }
      d.strand(filament, 0.0085, hue, count);
    }
  }
  d.drawAt(group, 'high');
}

export function cytosol(group: T.Group) {
  const chains = new Polysomes();
  const sites: Point[] = [
    [-1.16, -1.42, 0.43],
    [0.86, -1.5, 0.42],
    [1.7, 0.36, 0.82],
    [-0.12, 1.22, 1.23],
    [-1.72, 0.16, 0.83],
    [0.07, -0.6, 1.25],
    [-0.21, -1.3, -0.94],
    [0.94, 0.35, -1.24],
    [-1.42, 0.94, -0.56],
  ];
  for (const [i, p] of sites.entries())
    chains.coil(new V(...p), direction(i, sites.length), 0.84 + 0.17 * sin(i * 3.7), i * 2.94);
  chains.draw(group, 'high');
  // Compact groups in the open cytosol, away from the nuclear and
  // vacuolar windows. Keep the large central compartments readable.
  const clusters = new Polysomes();
  const knots: Point[] = [
    [-1.74, -0.12, 0.93],
    [-0.76, -1.37, 0.92],
    [-0.11, -0.43, 1.61],
    [0.19, 0.83, 1.5],
    [1.35, 0.47, 1.03],
    [1.87, -0.38, 0.81],
    [0.55, -1.48, 0.87],
    [-1.43, 1.03, 0.93],
    [-0.56, 1.39, 0.92],
    [-1.68, -0.91, -0.44],
    [0.24, 1.3, -0.81],
    [1.28, 0.14, -1.27],
  ];
  for (const [i, p] of knots.entries()) {
    const center = new V(...p);
    const axis = direction(i, knots.length);
    clusters.coil(center, axis, 0.8 + 0.12 * sin(i), i * 3.1);
    clusters.coil(center.clone().addScaledVector(axis, 0.14), axis, 0.6, i * 3.1 + 1.2);
  }
  clusters.draw(group, 'ultra');
  const cloud = new Detail();
  const rnd = sequence(72818);
  const nuclear = new V(...nucleusSphere.center),
    vacuole = new V(...vacuoleSphere.center);
  const axes = new V(...motherAxes);
  const base = ['#36a5ad', '#788cbb', '#33c3ac', '#c48458', '#79a7ca'];
  const tip = ['#84f1d6', '#9aabfd', '#aae7cb', '#ffc377', '#89dbe9'];
  const oil = droplets.map(([x, y, z, r]) => ({ center: new V(x, y, z), radius: r + 0.09 }));
  for (let i = 0; i < 10600; i++) {
    const p = direction(i, 10600)
      .multiplyScalar(0.9 * rnd() ** 0.34)
      .multiply(axes);
    if (p.distanceTo(nuclear) < 0.87 || p.distanceTo(vacuole) < 0.83) continue;
    if (oil.some((d) => p.distanceTo(d.center) < d.radius)) continue;
    // Leave a clear window over the two large compartments on either side.
    const open =
      Math.hypot(p.x + 0.73, p.y - 0.42) < 0.74 || Math.hypot(p.x - 0.87, p.y + 0.56) < 0.71;
    if (Math.abs(p.z) > 0.74 && (open || (p.z > 0 && rnd() < 0.4))) continue;
    const j = Math.floor(base.length * rnd());
    const scale = 0.003 + 0.007 * rnd() ** 2;
    if (rnd() < 0.115) {
      cloud.complex(p, scale * 2.3, base[j]!, tip[j]!, i);
    } else {
      cloud.bead(p, scale, tip[j]!, 0.16);
      if (rnd() < 0.05) cloud.glow(p, 0.084, tip[j]!, 0.18);
    }
  }
  cloud.drawAt(group, 'high', 0.021);
}

// Coordinates relative to the growing bud. Keep the middle clear so a
// tracked carrier and the shape inherited during division remain visible.
export function budCortex(bud: T.Group) {
  const d = new Detail();
  const rnd = sequence(9473);
  for (let i = 0; i < 1080; i++) {
    const p = direction(i, 1080).multiplyScalar(0.78 + 0.12 * rnd());
    if (p.z > 0.46 || p.x * 0.86 + p.y * 0.51 < -0.5) continue;
    d.bead(p, 0.009 + 0.017 * rnd() ** 2, i % 5 ? '#35c0bb' : '#ffcd82', 0.41);
    if (i % 36 === 0) {
      d.complex(p, 0.053, '#198995', '#62ffdf', i);
      d.glow(p, 0.26, '#2ae9cb', 0.29);
    }
  }
  for (let i = 0; i < 6; i++) {
    const path: T.Vector3[] = [];
    for (let j = 0; j <= 42; j++) {
      const t = j / 42;
      const a = 0.42 + i * 0.95 + 0.84 * t;
      const phi = 2.13 - t * 1.91;
      const p = new V(
        0.82 * sin(phi) * cos(a),
        0.82 * cos(phi),
        0.82 * sin(phi) * sin(a),
      ).applyAxisAngle(new V(0, 0, 1), -1.04);
      path.push(p);
      d.bead(p, 0.017, '#76ffe7', 0.2);
    }
    d.strand(path, 0.012, '#01b49c');
  }
  const chains = new Polysomes();
  chains.coil(new V(-0.16, 0.44, 0.29), new V(0.41, 0.28, 0.86).normalize(), 0.74, 3.6);
  chains.coil(new V(0.29, -0.32, 0.29), new V(0.13, 0.74, 0.67).normalize(), 0.71, 1.4);
  // Fine protein clusters around the ends of the secretory cables.
  for (let i = 0; i < 46; i++) {
    const n = direction(i, 46);
    if (n.x < 0 || n.y < -0.44) continue;
    const p = n.multiplyScalar(0.71);
    const size = 0.026 + 0.021 * rnd();
    d.complex(p, size, '#3ea784', '#b6fff0', i);
    d.glow(p, 0.19, '#50ffbc', 0.44);
  }
  d.draw(bud);
  chains.draw(bud);
}

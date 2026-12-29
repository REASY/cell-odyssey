// A single orientable shell. Each pore replaces a patch in both membranes.
// Its tunnel reuses the entire boundary of each patch, including at the
// azimuth seam. Spokes, transport and the nuclear basket share the same sites.
import * as T from 'three/webgpu';
const { PI, sin, cos, acos } = Math;
const tau = 2 * PI;
const V = T.Vector3;
const axis = new V(0.32, -0.24, 0.916).normalize();
const horizontal = new V().crossVectors(new V(0, 1, 0), axis).normalize();
const vertical = new V().crossVectors(axis, horizontal);
export const spindleDirection = new V(0.72, 0.44, 0.536).normalize();

function direction(phi: number, theta: number) {
  return axis
    .clone()
    .multiplyScalar(cos(theta))
    .addScaledVector(horizontal, sin(theta) * cos(phi))
    .addScaledVector(vertical, sin(theta) * sin(phi));
}

function opening(p: T.Vector3) {
  const a = Math.atan2(p.y, p.x);
  return 0.56 + 0.042 * sin(3 * a + 0.8) + 0.024 * cos(5 * a - 1.1);
}

function edge(phi: number) {
  return acos(opening(direction(phi, 1)));
}

export function relief(p: T.Vector3) {
  return 1 + 0.008 * sin(6 * p.x + 5 * p.y) * cos(7 * p.z);
}

interface Pore {
  center: T.Vector3;
  normal: T.Vector3;
  size: number;
}

export function nuclearShell(radius: number) {
  const longitude = 216,
    latitude = 96;
  const gap = 0.046;
  const xyz: number[] = [],
    rgb: number[] = [],
    tri: number[] = [];
  const pores: Pore[] = [];
  const outer = new T.Color('#6134bc'),
    crest = new T.Color('#bf8bff');
  const inner = new T.Color('#2d1164'),
    base = new T.Color('#e6c2ff');
  const dark = new T.Color('#190637');
  const surface = (n: T.Vector3, depth: number) =>
    n.clone().multiplyScalar((radius - depth) * relief(n));
  const vertex = (p: T.Vector3, col: T.Color) => {
    xyz.push(p.x, p.y, p.z);
    rgb.push(col.r, col.g, col.b);
    return xyz.length / 3 - 1;
  };
  const bridge = (start: number[], end: number[]) => {
    for (let k = 0; k < start.length; k++) {
      const next = (k + 1) % start.length;
      tri.push(start[k]!, start[next]!, end[next]!, start[k]!, end[next]!, end[k]!);
    }
  };

  const theta0 = acos(0.56);
  const meridian = (i: number, j: number) => {
    const phi = (tau * i) / longitude;
    const t = j / latitude;
    const theta =
      PI + (theta0 - PI) * t + T.MathUtils.smoothstep(t, 0.82, 1) * (edge(phi) - theta0);
    return direction(phi, theta);
  };
  const wrap = (i: number) => (i + longitude) % longitude;
  const index = (i: number, j: number) => j * longitude + wrap(i);

  // Reserve disjoint patches, widening their longitude spans near the pole.
  const holes = new Set<number>();
  const rims: number[][] = [];
  for (const j of [12, 25, 38, 51, 64, 77, 90]) {
    const ring = sin(((PI - theta0) * j) / latitude);
    const sockets = Math.round(20 * ring);
    const dx = Math.ceil((0.05 * longitude) / (tau * radius * ring));
    for (let k = 0; k < sockets; k++) {
      const x = Math.round(
        ((k + 0.45 * sin(j * 1.1) + 0.15 * sin(k * 6.72 + j)) * longitude) / sockets,
      );
      const y = j + Math.round(sin(k * 7.4 + j));
      const normal = meridian(x, y);
      if (normal.dot(spindleDirection) > 0.96) continue;
      const size = 1.16 + 0.12 * sin(pores.length * 2.31);
      pores.push({ center: surface(normal, 0), normal, size });
      for (let u = x - dx; u < x + dx; u++) {
        for (let v = y - 3; v < y + 3; v++) holes.add(index(u, v));
      }
      const rim: number[] = [];
      for (let u = x - dx; u < x + dx; u++) rim.push(index(u, y - 3));
      for (let v = y - 3; v < y + 3; v++) rim.push(index(x + dx, v));
      for (let u = x + dx; u > x - dx; u--) rim.push(index(u, y + 3));
      for (let v = y + 3; v > y - 3; v--) rim.push(index(x - dx, v));
      rims.push(rim);
    }
  }

  const outside: number[] = [],
    inside: number[] = [],
    normals: T.Vector3[] = [];
  const pole = meridian(0, 0);
  const top = vertex(surface(pole, 0), outer),
    bottom = vertex(surface(pole, gap), inner);
  for (let j = 0; j <= latitude; j++) {
    const tint = T.MathUtils.smoothstep(j / latitude, 0.65, 1);
    const a = outer.clone().lerp(crest, tint * 0.65);
    const b = inner.clone().lerp(base, tint * 0.45);
    for (let i = 0; i < longitude; i++) {
      if (j === 0) {
        outside.push(top);
        inside.push(bottom);
        normals.push(pole);
        continue;
      }
      const n = meridian(i, j);
      normals.push(n);
      const unused =
        holes.has(index(i, j)) &&
        holes.has(index(i - 1, j)) &&
        holes.has(index(i, j - 1)) &&
        holes.has(index(i - 1, j - 1));
      outside.push(unused ? -1 : vertex(surface(n, 0), a));
      inside.push(unused ? -1 : vertex(surface(n, gap), b));
    }
  }
  for (let j = 0; j < latitude; j++) {
    for (let i = 0; i < longitude; i++) {
      const a = index(i, j),
        b = index(i + 1, j),
        c = index(i + 1, j + 1),
        d = index(i, j + 1);
      if (holes.has(a)) continue;
      if (j > 0)
        tri.push(outside[a]!, outside[b]!, outside[c]!, inside[a]!, inside[c]!, inside[b]!);
      tri.push(outside[a]!, outside[c]!, outside[d]!, inside[a]!, inside[d]!, inside[c]!);
    }
  }

  for (const [id, rim] of rims.entries()) {
    const { normal, center, size } = pores[id]!;
    const radial = rim.map((index) => normals[index]!.clone().projectOnPlane(normal).normalize());
    let previous = rim.map((i) => outside[i]!);
    for (const [depth, r, tint] of [
      [0, 0.035, crest],
      [0.008, 0.026, outer],
      [0.022, 0.024, dark],
      [0.04, 0.026, inner],
      [gap, 0.035, base],
    ] as const) {
      const loop = radial.map((t) =>
        vertex(
          center
            .clone()
            .addScaledVector(normal, -depth)
            .addScaledVector(t, r * size),
          tint,
        ),
      );
      bridge(previous, loop);
      previous = loop;
    }
    bridge(
      previous,
      rim.map((i) => inside[i]!),
    );
  }

  // Rolled outer and inner edges with a recessed groove between them.
  let previous = outside.slice(-longitude);
  for (const [depth, delta, col] of [
    [0.14, -0.014, crest],
    [0.32, -0.008, dark],
    [0.5, 0.012, dark],
    [0.68, -0.006, dark],
    [0.86, -0.015, base],
  ] as const) {
    const loop = previous.map((_, i) => {
      const phi = (i * tau) / longitude;
      return vertex(surface(direction(phi, edge(phi) + delta), gap * depth), col);
    });
    bridge(previous, loop);
    previous = loop;
  }
  bridge(previous, inside.slice(-longitude));

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  geometry.setIndex(tri);
  geometry.computeVertexNormals();

  return {
    geometry,
    pores,
    lip: (phi: number) => direction(phi, edge(phi) - 0.018),
    innerRadius: radius - gap,
    available: (p: T.Vector3) =>
      p.dot(axis) < opening(p) - 0.015 && !pores.some((site) => site.normal.dot(p) > 0.996),
  };
}

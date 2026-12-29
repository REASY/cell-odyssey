import * as T from 'three/webgpu';
import { Detail } from './detail';
import { vacuoleSphere } from './geometry';

const radius = vacuoleSphere.radius;
const thickness = 0.022; // µm, exaggerated to resolve both leaflets in section

// A specimen-space window through the front of the tonoplast. Its long
// axis follows the two lobes. Leave the far wall intact as the lumen floor.
function windowDistance(p: T.Vector3) {
  const x = 0.894 * p.x + 0.448 * p.y;
  const y = 0.894 * p.y - 0.448 * p.x;
  const a = Math.atan2(y, x);
  const edge = 1 + 0.066 * Math.cos(3 * a - 0.9) + 0.053 * Math.sin(5 * a + 0.2);
  return Math.max(-p.z, Math.hypot(x / 0.724, y / 0.463) - edge);
}

// Clip the Surface Nets triangles once. Neighbours reuse the very same
// edge intersection, so both skins and the exposed section meet exactly.
export function tonoplastSection(source: T.BufferGeometry) {
  const positions = source.getAttribute('position');
  const normals = source.getAttribute('normal');
  const index = source.getIndex()!;
  const point = (i: number) => new T.Vector3().fromBufferAttribute(positions, i);
  const normal = (i: number) => new T.Vector3().fromBufferAttribute(normals, i);
  const distance = Array.from({ length: positions.count }, (_, i) => windowDistance(point(i)));
  const cache = new Map<number, number>();
  const outside: number[] = [],
    inside: number[] = [],
    gradients: number[] = [],
    triangles: number[] = [];
  const path = new Map<number, number>();
  function vertex(a: number, b: number) {
    const key = Math.min(a, b) * positions.count + Math.max(a, b);
    const existing = cache.get(key);
    if (existing !== undefined) return existing;
    const id = outside.length / 3;
    const p = point(a),
      n = normal(a);
    if (a !== b) {
      const t = distance[a]! / (distance[a]! - distance[b]!);
      p.lerp(point(b), t);
      n.lerp(normal(b), t).normalize();
    }
    outside.push(p.x, p.y, p.z);
    p.addScaledVector(n, -thickness / radius);
    inside.push(p.x, p.y, p.z);
    gradients.push(n.x, n.y, n.z);
    cache.set(key, id);
    return id;
  }

  const face: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    face.length = 0;
    let enter = -1,
      leave = -1;
    for (let j = 0; j < 3; j++) {
      const a = index.getX(i + j),
        b = index.getX(i + ((j + 1) % 3));
      const keep = distance[a]! >= 0;
      if (keep) face.push(vertex(a, a));
      const keepNext = distance[b]! >= 0;
      if (keep === keepNext) continue;
      const v = vertex(a, b);
      face.push(v);
      if (keep) leave = v;
      else enter = v;
    }
    for (let j = 2; j < face.length; j++) triangles.push(face[0]!, face[j - 1]!, face[j]!);
    if (enter >= 0) path.set(enter, leave);
  }
  const skin = (vertices: number[]) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(gradients, 3));
    g.setIndex(triangles);
    return g;
  };

  const edges: number[] = [],
    sides: number[] = [];
  const heads = new Detail();
  const tails = new Detail();
  const outer = (i: number) => new T.Vector3().fromArray(outside, 3 * i).multiplyScalar(radius);
  const inner = (i: number) => new T.Vector3().fromArray(inside, 3 * i).multiplyScalar(radius);
  // Traverse the cut in arc length. A triangle almost tangent to the
  // opening must not produce a dense clump of extra lipid heads.
  const count = path.size;
  let offset = 0;
  const start = path.keys().next().value;
  if (start === undefined) throw new Error('MissingTonoplastRim');
  let a = start;
  for (let i = 0; i < count; i++) {
    const b = path.get(a);
    if (b === undefined) throw new Error('OpenTonoplastRim');
    path.delete(a);
    const p = outer(a),
      q = inner(a),
      r = outer(b),
      s = inner(b);
    const base = i * 2,
      next = (base + 2) % (count * 2);
    edges.push(...p.toArray(), ...q.toArray());
    sides.push(base, next, base + 1, base + 1, next, next + 1);
    const length = p.distanceTo(r);
    const tangent = r.clone().sub(p).normalize();
    for (; offset < length; offset += 0.011) {
      const left = p.clone().lerp(r, offset / length);
      const right = q
        .clone()
        .lerp(s, offset / length)
        .addScaledVector(tangent, 0.0025);
      heads.bead(left, 0.0056, '#8ef7ff', 0.22);
      heads.bead(right, 0.0052, '#b5c0ff', 0.18);
      const mid = left.clone().lerp(right, 0.5);
      for (const sign of [-1, 1]) {
        const kink = mid.clone().addScaledVector(tangent, sign * 0.0029);
        tails.strand([left, kink, right], 0.0014, '#278da8', 4);
      }
    }
    offset -= length;
    a = b;
  }
  if (a !== start) throw new Error('OpenTonoplastRim');
  const section = new T.BufferGeometry();
  section.setAttribute('position', new T.Float32BufferAttribute(edges, 3));
  section.setIndex(sides);
  section.computeVertexNormals();
  return { outer: skin(outside), inner: skin(inside), section, heads, tails };
}

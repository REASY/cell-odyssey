// A compact Cα trace and side-chain centroids from a single deposited state.
// Neither these smoothed skins nor articulated poses are electron density.
import * as T from 'three/webgpu';
import { handheld } from '../space/resolution';
import { Batch, group, proteinMaterial, V } from './molecules';
import { structures, transforms } from './structures';

interface Residue {
  chain: string;
  number: number;
  ca: T.Vector3;
  side: T.Vector3;
  shade: number;
  rna: boolean;
  exterior: DataView;
}
type Pigment = (residue: Residue) => string;
type Select = (residue: Residue) => boolean;

function load(id: keyof typeof structures) {
  const data = atob(structures[id]);
  const bytes = Uint8Array.from(data, (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const points: Residue[] = [];
  for (let i = 0; i < bytes.length; i += 14 + view.getUint8(i + 13) * 4) {
    const ca = new V(
      view.getInt16(i + 3, true),
      view.getInt16(i + 5, true),
      view.getInt16(i + 7, true),
    ).multiplyScalar(0.1);
    const side = new V(view.getInt8(i + 9), view.getInt8(i + 10), view.getInt8(i + 11))
      .multiplyScalar(0.1)
      .add(ca);
    const chain = data[i]!;
    points.push({
      rna: id === '8YLR' && 'ABC2tu'.includes(chain),
      exterior: new DataView(bytes.buffer, i + 14, 4 * view.getUint8(i + 13)),
      chain,
      number: view.getUint16(i + 1, true),
      ca,
      side,
      shade: T.MathUtils.clamp(1.32 - 0.021 * view.getUint8(i + 12), 0.24, 1.1),
    });
  }
  return points;
}

// Surface nets. One vertex per cell straddling the isovalue, shared by
// every quad around a crossing edge. Work only in a chain's local bounds.
const material = proteinMaterial(true, true);
const edges = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
] as const;
function skin(samples: Residue[], pigment: Pigment, scale: number, pitch = handheld ? 2.65 : 1.85) {
  const bounds = new T.Box3();
  for (const r of samples) {
    bounds.expandByPoint(r.ca);
    bounds.expandByPoint(r.side);
  }
  bounds.expandByScalar(9);
  const size = bounds.getSize(new V()).divideScalar(pitch).ceil();
  const nx = size.x,
    ny = size.y,
    nz = size.z,
    plane = nx * ny;
  const strides = [1, nx, plane];
  const count = plane * nz;
  const density = new Float32Array(count),
    rgb = new Float32Array(count * 3);
  const tint = new T.Color(),
    p = new V();
  // Compact, smoothly vanishing radial basis functions. Points are in Å.
  function deposit(pos: T.Vector3, radius: number, gain: number) {
    p.subVectors(pos, bounds.min).divideScalar(pitch);
    const range = radius / pitch;
    for (let z = Math.ceil(p.z - range); z <= p.z + range; z++)
      for (let y = Math.ceil(p.y - range); y <= p.y + range; y++) {
        const yz = (z - p.z) ** 2 + (y - p.y) ** 2;
        for (let x = Math.ceil(p.x - range); x <= p.x + range; x++) {
          const f = 1 - (yz + (x - p.x) ** 2) / (range * range);
          if (f <= 0) continue;
          const k = x + y * nx + z * plane,
            w = gain * f * f * f;
          density[k]! += w;
          rgb[k * 3]! += tint.r * w;
          rgb[k * 3 + 1]! += tint.g * w;
          rgb[k * 3 + 2]! += tint.b * w;
        }
      }
  }
  for (const r of samples) {
    tint.set(pigment(r)).multiplyScalar(r.shade);
    deposit(r.ca, r.rna ? 6.4 : 5.4, 1);
    deposit(r.side, r.rna ? 5.6 : 4.5, 0.85);
  }
  const indices = new Int32Array(count);
  const offsets = [0, 1, nx, nx + 1, plane, plane + 1, plane + nx, plane + nx + 1];
  const positions: number[] = [],
    colors: number[] = [],
    triangles: number[] = [];
  const iso = 0.55;
  const corners = new Float32Array(8);
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const k = x + nx * y + plane * z;
        let mask = 0;
        for (let j = 0; j < 8; j++) {
          const w = density[k + offsets[j]!]! - iso;
          corners[j] = w;
          if (w >= 0) mask |= 1 << j;
        }
        if (mask === 0 || mask === 255) continue;
        let dx = 0,
          dy = 0,
          dz = 0,
          n = 0;
        for (const [a, b] of edges) {
          const f = corners[a]!,
            g = corners[b]!;
          if (f < 0 === g < 0) continue;
          const t = f / (f - g);
          dx += (a & 1) + (b - a === 1 ? t : 0);
          dy += ((a >> 1) & 1) + (b - a === 2 ? t : 0);
          dz += (a >> 2) + (b - a === 4 ? t : 0);
          n++;
        }
        const id = positions.length / 3;
        indices[k] = id;
        positions.push(
          (bounds.min.x + (x + dx / n) * pitch) * scale,
          (bounds.min.y + (y + dy / n) * pitch) * scale,
          (bounds.min.z + (z + dz / n) * pitch) * scale,
        );
        let red = 0,
          green = 0,
          blue = 0,
          total = 0;
        for (const j of offsets) {
          const q = k + j;
          total += density[q]!;
          red += rgb[q * 3]!;
          green += rgb[q * 3 + 1]!;
          blue += rgb[q * 3 + 2]!;
        }
        colors.push(red / total, green / total, blue / total);
        for (let a = 0; a < 3; a++) {
          if (corners[0]! < 0 === corners[1 << a]! < 0) continue;
          const u = strides[(a + 1) % 3]!,
            v = strides[(a + 2) % 3]!;
          const b = indices[k - u]!,
            c = indices[k - u - v]!,
            d = indices[k - v]!;
          if (mask & 1) triangles.push(id, b, c, id, c, d);
          else triangles.push(id, d, c, id, c, b);
        }
      }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return new T.Mesh(geometry, material);
}

// Side-chain centroids appear with their connecting stems at High.
const cylinder = new T.CylinderGeometry(1, 1, 2, 7, 1, true);
function trace(parent: T.Group, points: Residue[], pigment: Pigment, scale: number) {
  const links = new Batch(parent, points.length, cylinder);
  const joints = new Batch(parent, points.length, 'speck');
  const side = new Batch(parent, points.length, 'speck', 'high');
  const stubs = new Batch(parent, points.length, cylinder, 'high');
  const a = new V(),
    b = new V(),
    d = new V(),
    mid = new V();
  for (const [i, r] of points.entries()) {
    const prev = points[i - 1];
    const shade = pigment(r);
    a.copy(r.ca).multiplyScalar(scale);
    b.copy(r.side).multiplyScalar(scale);
    joints.add(a, 1.02 * scale, shade);
    if (
      prev &&
      prev.chain === r.chain &&
      prev.number + 1 === r.number &&
      prev.ca.distanceTo(r.ca) < (r.rna ? 7.5 : 4.6)
    ) {
      d.subVectors(r.ca, prev.ca).multiplyScalar(scale);
      links.add(
        mid.copy(a).addScaledVector(d, -0.5),
        [0.89 * scale, d.length() / 2, 0.89 * scale],
        shade,
        0,
        d.normalize(),
      );
    }
    if (a.distanceTo(b) > 1.2 * scale) {
      side.add(b, 0.79 * scale, shade);
      d.subVectors(b, a);
      stubs.add(
        mid.lerpVectors(a, b, 0.5),
        [0.35 * scale, d.length() / 2, 0.35 * scale],
        shade,
        0,
        d.normalize(),
      );
    }
  }
  for (const batch of [joints, links, stubs, side]) batch.commit();
}

// Sparse atom centres protruding from the smoothed molecular envelope.
// The palette preserves subunit identification while differentiating elements.
const accents = ['#fff2d9', '#649aff', '#ff7d71', '#ffe071', '#ffa540'].map(
  (hex) => new T.Color(hex),
);
const radius = [1.7, 1.55, 1.52, 1.8, 1.8];
function exterior(parent: T.Group, samples: Residue[], pigment: Pigment, scale: number) {
  const step = handheld ? 8 : 4;
  const count = samples.reduce((n, r) => n + Math.ceil(r.exterior.byteLength / step), 0);
  if (!count) return;
  const atoms = new Batch(parent, count, 'speck', 'ultra');
  const pt = new V(),
    tint = new T.Color();
  for (const r of samples) {
    const v = r.exterior;
    for (let i = 0; i < v.byteLength; i += step) {
      const el = v.getUint8(i + 3);
      pt.set(v.getInt8(i), v.getInt8(i + 1), v.getInt8(i + 2))
        .multiplyScalar(0.1)
        .add(r.ca)
        .multiplyScalar(scale);
      tint
        .set(pigment(r))
        .lerp(accents[el]!, el === 0 ? 0.055 : 0.28)
        .multiplyScalar(r.shade);
      atoms.add(pt, scale * radius[el]!, tint);
    }
  }
  atoms.commit();
}

export class Assembly {
  private readonly points: Residue[];
  private readonly parts: Array<(on: boolean) => void> = [];
  constructor(
    readonly pdb: keyof typeof structures,
    readonly scale: number,
  ) {
    this.points = load(pdb);
  }
  // The same transform drives surface and skeleton, including hinge poses.
  part(parent: T.Group, select: Select, pigment: Pigment, pivot = new V()) {
    const samples = this.points.filter(select);
    if (!samples.length) throw new Error('Empty structure selection for ' + this.pdb);
    const joint = group(parent, ...pivot.toArray());
    const local = group(joint, ...pivot.clone().negate().toArray());
    const shell = skin(samples, pigment, this.scale);
    const skeleton = group(local);
    local.add(shell);
    exterior(local, samples, pigment, this.scale);
    let built = false;
    this.parts.push((on) => {
      if (on && !built) {
        trace(skeleton, samples, pigment, this.scale);
        built = true;
      }
      for (const mesh of local.children) mesh.visible = !on;
      skeleton.visible = on;
    });
    return joint;
  }
  // Rigid least-squares fits between matched sites in two deposited states.
  // The interpolant is a visual transition, not a measured kinetic pathway.
  motion(part: T.Group, name: keyof typeof transforms) {
    const [x, y, z, w, dx, dy, dz] = transforms[name];
    const target = new T.Quaternion(x, y, z, w).normalize();
    const offset = new V(dx, dy, dz).multiplyScalar(this.scale);
    return (weight: number) => {
      part.quaternion.identity().slerp(target, weight);
      part.position.copy(offset).multiplyScalar(weight);
    };
  }

  // Distances are measured in the local membrane plane, before assembly
  // placement. Include side chains in the footprint and leave cavities open.
  membraneGap(halfDepth: number) {
    const positions = this.points
      .flatMap((r) => [r.ca, r.side])
      .filter((v) => Math.abs(v.y * this.scale) < halfDepth)
      .map((v) => v.clone().multiplyScalar(this.scale));
    const maxRadius = Math.max(...positions.map((v) => Math.hypot(v.x, v.z))) + 1;
    return (x: number, z: number) => {
      if (x * x + z * z > maxRadius * maxRadius) return Infinity;
      let nearest = Infinity;
      for (const v of positions) nearest = Math.min(nearest, (v.x - x) ** 2 + (v.z - z) ** 2);
      return Math.sqrt(nearest) - this.scale * 2.25;
    };
  }
  context(pigment: Pigment) {
    return skin(this.points, pigment, this.scale, 3.8);
  }
  // Generate a single monomer for a long actin cable. Its surface and
  // backbone repeat with the same helical screw transform.
  filament(parent: T.Group, poses: T.Matrix4[]) {
    const source = skin(this.points, () => '#55ddcd', this.scale, handheld ? 3.8 : 3.05);
    const rail = new T.InstancedMesh(source.geometry, source.material, poses.length);
    poses.forEach((matrix, i) => rail.setMatrixAt(i, matrix));
    parent.add(rail);
    const frame = group(parent);
    let built = false;
    this.parts.push((on) => {
      if (on && !built) {
        const monomer = group(frame);
        trace(monomer, this.points, () => '#44d5c9', this.scale);
        for (const mesh of monomer.children) {
          if (!(mesh instanceof T.InstancedMesh)) continue;
          const segments = new T.InstancedMesh(
            mesh.geometry,
            mesh.material,
            mesh.count * poses.length,
          );
          segments.layers.mask = mesh.layers.mask;
          const matrix = new T.Matrix4(),
            color = new T.Color();
          poses.forEach((pose, i) => {
            for (let j = 0; j < mesh.count; j++) {
              mesh.getMatrixAt(j, matrix);
              mesh.getColorAt(j, color);
              segments.setMatrixAt(i * mesh.count + j, matrix.premultiply(pose));
              segments.setColorAt(i * mesh.count + j, color);
            }
          });
          frame.add(segments);
        }
        frame.remove(monomer);
        built = true;
      }
      rail.visible = !on;
      frame.visible = on;
    });
  }
  at(chain: string, number: number) {
    const residue = this.points.find((r) => r.chain === chain && r.number === number);
    if (!residue) throw new Error('Missing landmark ' + this.pdb + ' ' + chain + number);
    return residue.ca.clone().multiplyScalar(this.scale);
  }
  backbone = (on: boolean) => {
    for (const show of this.parts) show(on);
  };
}

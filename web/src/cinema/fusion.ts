import * as T from 'three/webgpu';
import { Batch, ease, group, random, type Sequence, turn, V } from './molecules';
import { lipidClass } from './bilayer';
import { thermalPath } from './thermal';
import { Assembly } from './structure';
import { halo } from './immersion';
import { handheld } from '../space/resolution';

// Revolve a meridian around the pore axis, removing a frontal wedge.
// A point on the meridian carries two opposing heads and inward tails.
type Meridian = { r: number; y: number; nr: number; ny: number };
const plane = -1.27,
  radius = 2.05;
const step = handheld ? 0.224 : 0.17;
const arc = turn - 1.87;
function membrane(parent: T.Group, capacity: number) {
  const heads = new Batch(parent, 2 * capacity, 'bead');
  const tails = new Batch(parent, 2 * capacity, 'speck');
  const necks = new Batch(parent, 2 * capacity, 'speck', 'high');
  const tips = new Batch(parent, 4 * capacity, 'speck', 'ultra');
  const p = new V(),
    d = new V(),
    q = new V();
  function band({ r, y, nr, ny }: Meridian, row: number) {
    const n = Math.max(3, Math.round((r * arc) / step));
    for (let i = 0; i < n; i++) {
      const angle = 0.935 + (arc * (i + 0.28 + 0.44 * (row % 2))) / n;
      const x = Math.sin(angle),
        z = Math.cos(angle);
      p.set(r * x, y, r * z);
      d.set(nr * x, ny, nr * z);
      // The lumenal leaflet becomes continuous with the extracellular one.
      const variation = Math.cos(i * 71 + row * 2.47);
      for (const side of [-1, 1]) {
        // The inward vesicle surface becomes the exoplasmic surface.
        // Keep the same asymmetric lipid classes on each side of the pore.
        const lipid = lipidClass(
          'plasma',
          -side,
          0,
          Math.abs(Math.sin((i + 1) * 12.7 + row * 36.1 + side) * 173.2) % 1,
        );
        q.copy(p).addScaledVector(d, (0.155 + 0.012 * variation) * side);
        if (lipid === 'sterol') {
          heads.add(q, 0.042, '#ffda8e');
          tails.add(q.addScaledVector(d, -side * 0.08), [0.036, 0.078, 0.036], '#b78158', 0, d);
          tips.add(q, 0.045, '#ffd68e');
          continue;
        }
        if (lipid === 'sphingo') {
          tips.add(q.addScaledVector(d, 0.075 * side), step * 0.28, '#bdffed');
          q.addScaledVector(d, -0.075 * side);
        }
        const hue =
          lipid === 'ps'
            ? '#bb8fee'
            : side > 0
              ? variation > 0
                ? '#56dad0'
                : '#259fbd'
              : variation > 0.37
                ? '#b085eb'
                : '#7867bf';
        heads.add(q, step * (0.503 + variation * 0.035), hue);
        necks.add(
          q.addScaledVector(d, -side * 0.065),
          step * 0.289,
          side > 0 ? '#b1f3ee' : '#e1b5f5',
        );
        tails.add(
          q.addScaledVector(d, -side * 0.031),
          [step * 0.34, 0.089, step * 0.32],
          side > 0 ? '#266997' : '#5a468c',
          0,
          d,
        );
        q.x += 0.028 * z;
        tips.add(q.addScaledVector(d, -side * 0.036), step * 0.16, '#f7cf91');
      }
    }
  }
  return {
    band,
    commit() {
      for (const b of [heads, tails, necks, tips]) b.commit();
    },
  };
}

function bundle(root: T.Group, sign: number, model: Assembly) {
  const joint = group(root);
  const bundle = group(joint);
  // Rotate rather than mirror the other copy so both keep their handedness.
  bundle.rotation.y = sign < 0 ? Math.PI : 0;
  const anchors = new Batch(bundle, 40, 'bead');
  const colors = ['#ff566d', '#ffb233', '#82e6c8', '#4ee9d7'];
  const pivot = new V(1.56, 0, 0);
  const parts = Array.from('ABCD', (chain, i) =>
    model.part(
      bundle,
      (r) => r.chain === chain,
      () => colors[i]!,
      pivot,
    ),
  );
  const ends = [model.at('A', 86), model.at('B', 257)];
  const p = new V();
  return {
    anchor: bundle,
    zip(gap: number, closure: number, rim: number, birth: number, collapse: number) {
      const merge = ease((rim - 0.42) / 0.95);
      const x = sign * (0.72 + rim * 0.77);
      const z = 0.39 + rim * 0.29;
      const dock = gap * (1 - merge);
      const height = plane + dock * 0.52 + 0.39 * merge;
      joint.position.set(sign * (collapse + 1 - birth) * 9, 0, 0);
      joint.visible = birth > 0.01 && collapse < 0.99;
      bundle.position.set(x, height, z);
      // Open at the membrane-facing ends. The closed state retains the
      // four resolved yeast helices, while zippering is schematic.
      for (const [i, part] of parts.entries()) {
        const open = 1 - closure;
        part.rotation.z = 0.21 + open * [-0.51, 0.46, 0.1, -0.15][i]!;
        part.rotation.y = open * [0.05, -0.08, 0.27, -0.3][i]!;
        if (i > 1) continue;
        const start = ends[i]!.clone().sub(pivot).applyQuaternion(part.quaternion).add(pivot);
        const dx = i === 0 ? -0.09 : 0.115;
        const h = radius - Math.sqrt(Math.max(0, radius ** 2 - (Math.abs(x) + dx) ** 2 - z ** 2));
        const snc = i === 0 ? 1 - merge : 0;
        const end = new V(dx, plane - height + snc * (gap + h) + (0.37 * snc - 0.185), 0);
        for (let j = 1; j <= 18; j++) {
          p.lerpVectors(start, end, j / 18);
          p.x += 0.026 * Math.sin(j * 1.74);
          p.z += 0.026 * Math.cos(j * 1.74);
          anchors.add(p, 0.048, colors[i]!);
        }
      }
      anchors.commit();
    },
  };
}

export function fusion(): Sequence {
  const root = new T.Group();
  const bud = group(root, 0.64, 0.1);
  bud.rotation.set(0.085, 0.08, -0.15);
  const cortex = membrane(bud, 11600);
  for (let i = 0; i < Math.ceil((9 - 2) / step); i++) {
    const r = 2.08 + i * step;
    cortex.band({ r, y: plane + 0.17 * Math.sin(Math.max(0, r - 2) * 1.4), nr: 0, ny: -1 }, i);
  }
  cortex.commit();
  const neck = membrane(bud, 5000);
  const carrier = group(bud);
  const vesicle = membrane(carrier, 3200);
  const cap = Math.PI - 1;
  const rows = Math.ceil((radius * cap) / step);
  function sphere(theta: number, cy: number): Meridian {
    return {
      r: radius * Math.sin(theta),
      y: cy + radius * Math.cos(theta),
      nr: -Math.sin(theta),
      ny: -Math.cos(theta),
    };
  }
  for (let j = 0; j < rows; j++) vesicle.band(sphere(((j + 0.5) * cap) / rows, 0), j);
  vesicle.commit();
  // Prebuild a closed second vesicle to let successive events overlap
  // during the loop. Match the seam and row offsets of the moving neck.
  const incoming = group(bud);
  const nextMembrane = membrane(incoming, 3200);
  for (let j = 0; j < rows; j++) nextMembrane.band(sphere(((j + 0.5) * cap) / rows, 0), j);
  const lower = Math.ceil(((Math.PI - cap) * radius) / step);
  for (let j = 0; j < lower; j++)
    nextMembrane.band(sphere(cap + ((j + 0.5) * (Math.PI - cap)) / lower, 0), j);
  nextMembrane.commit();
  const arrival = (time: number) => 7.5 * (1 - ease((time + 0.2) / 0.24));
  const lumen = group(bud);
  const snare = new Assembly('3B5N', 0.02);
  const bundles = [bundle(bud, -1, snare), bundle(bud, 1, snare)];
  const rng = random(449),
    walk = random(39485);
  const parcels = new Batch(bud, 130, 'lobe');
  const domains = new Batch(bud, 780, 'bead', 'high');
  const granules = Array.from({ length: 65 }, (_, i) => {
    const spin = i * 2.4;
    const y = 1 - (2 * (i + 0.5)) / 65,
      r = Math.sqrt(1 - y * y);
    const p = new V(Math.cos(spin) * r, y, Math.sin(spin) * r).multiplyScalar(
      1.55 * Math.cbrt(0.08 + 0.92 * rng()),
    );
    const size = 0.108 + 0.103 * rng();
    return {
      p,
      spin,
      size,
      jitter: thermalPath(walk, size * 10, 10, 0.1),
      release: 0.45 + 0.21 * rng() + 0.034 * p.y,
    };
  });
  const pore = group(bud, 0, plane + 0.2, 0.1);
  const flash = halo(pore, '#ff9036', 3.2, 1.2);
  const lamp = new T.PointLight(0xff8a27, 2.5, 4.6);
  lamp.position.z = 0.72;
  pore.add(lamp);
  const pos = new V(),
    side = new V();
  function cargo(spin: number, d: number, rotation = 0) {
    if (d < 0.002) return;
    parcels.add(pos, d, Math.cos(spin) > 0.35 ? '#ffb62c' : '#ff7736', spin + rotation);
    for (let i = 0; i < 6; i++) {
      const a = spin + (i * turn) / 6 + rotation;
      side
        .set(Math.cos(a), Math.sin(a), 0.52 * Math.cos(i * 4))
        .multiplyScalar(d * 0.86)
        .add(pos);
      domains.add(side, 0.4 * d, '#ffd275');
    }
  }
  return {
    root,
    backbone: snare.backbone,
    framing: { portraitX: 0.91 },
    labels: [
      { name: 'Vesicle lumen', anchor: lumen, side: -1 },
      { name: 'SNARE bundle', anchor: bundles[1]!.anchor, side: 1 },
      { name: 'Fusion site', anchor: pore, side: -1 },
      { name: 'Cell exterior', anchor: group(bud, 0.5, -2.42, 0.3), side: 1 },
    ],
    pose(phase, activity = 1) {
      phase = (phase + 0.18) % 1;
      const closure = ease(phase / 0.37);
      const opened = phase >= 0.37;
      const aperture = ease((phase - 0.37) / 0.37);
      const gap = 0.42 + 1.16 * (1 - closure);
      const cy = plane + gap + radius;
      const rim = opened ? 0.38 + 1.12 * aperture : 0;
      // Compress the connected dome into the membrane after discharge.
      // The next vesicle arrives from above the frame.
      const transition = ease((phase - 0.865) / 0.135);
      incoming.visible = phase > 0.8;
      incoming.position.y = plane + 1.58 + radius + arrival(phase - 1);
      const size = Math.max(0.001, 1 - transition);
      carrier.position.y = plane + (cy - plane) * size + arrival(phase);
      lumen.position.set(0, (transition > 0.5 ? incoming : carrier).position.y + 0.85, 0.1);
      carrier.scale.setScalar(size);
      carrier.visible = size > 0.01;
      let index = 0;
      const limit = Math.PI - Math.asin(rim / radius);
      const n = Math.ceil(((limit - cap) * radius) / step);
      if (size > 0.01)
        for (let k = 0; k < n; k++) {
          const v = sphere(cap + ((k + 0.5) * (limit - cap)) / n, 0);
          neck.band({ ...v, r: v.r * size, y: carrier.position.y + size * v.y }, index++);
        }
      if (opened && size > 0.01) {
        const edge = sphere(limit, 0);
        const b = 0.21 + 0.21 * aperture;
        const path = new T.CubicBezierCurve(
          new T.Vector2(rim, edge.y),
          new T.Vector2(rim - b, edge.y - b * Math.tan(Math.PI - limit)),
          new T.Vector2(rim - b, plane - cy),
          new T.Vector2(rim, plane - cy),
        );
        const steps = Math.ceil(path.getLength() / step);
        for (let i = 0; i < steps; i++) {
          const u = (i + 0.5) / steps;
          const p = path.getPointAt(u),
            d = path.getTangentAt(u);
          neck.band(
            { r: p.x * size, y: carrier.position.y + p.y * size, nr: d.y, ny: -d.x },
            index++,
          );
        }
      }
      const start = rim * (1 - transition);
      const count = Math.ceil((2.08 - start) / step);
      for (let k = 0; k < count; k++)
        neck.band(
          { r: start + ((2.08 - start) * (k + 0.5)) / count, y: plane, nr: 0, ny: -1 },
          index++,
        );
      neck.commit();
      for (const bundle of bundles) bundle.zip(gap, closure, rim, ease(phase / 0.12), transition);
      const pulse = Math.sin(Math.PI * ease((phase - 0.32) / 0.55));
      flash.material.opacity = pulse * activity;
      lamp.intensity = (0.71 + 3.5 * pulse) * activity;
      for (const { p, spin, size: r, release, jitter } of granules) {
        const f = ease((phase - release) / 0.23);
        const align = ease((phase - release + 0.09) / 0.18);
        jitter(phase, pos);
        pos.add(p).multiplyScalar(size);
        pos.y += carrier.position.y;
        pos.x *= 1 - 0.87 * align;
        pos.z *= 1 - 0.87 * align;
        pos.y += (plane - 3.52 - pos.y) * f;
        if (pos.y < plane - 0.42) {
          const spread = (plane - 0.42 - pos.y) * 0.55;
          pos.x += spread * Math.cos(spin);
          pos.z += spread * Math.sin(spin);
        }
        cargo(spin, r * size * (1 - ease((f - 0.86) / 0.14)), f * 4);
        if (incoming.visible) {
          pos.copy(p).add(incoming.position);
          cargo(spin, r);
        }
      }
      parcels.commit();
      domains.commit();
    },
  };
}

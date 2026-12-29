import * as T from 'three/webgpu';
import { Batch, ease, group, type Sequence, strand, turn, V, wrap } from './molecules';
import { Filaments } from './filaments';
import { Assembly } from './structure';

const { cos, sin } = Math;

function messenger(x: number) {
  const across = Math.max(0, Math.abs(x) - 1.8);
  return new V(
    x,
    -1.42 + 0.08 * x + 0.45 * sin(across * 1.17),
    1.31 + 0.55 * sin(across * 0.7) + 0.027 * x * x,
  );
}

function transcript(parent: T.Group) {
  const bases = new Batch(parent, 135 * 2, 'bead');
  // A flattened base with a ring, an edge group and a bond to the ribose.
  const base = new Filaments();
  const ring = Array.from({ length: 6 }, (_, i) => {
    const a = (i * turn) / 6;
    return new V(0.075 * cos(a), 0.223 + 0.092 * sin(a), 0);
  });
  for (const [i, p] of ring.entries()) {
    base.joint(p, 0.037, i % 2 ? '#fff' : '#ffecdb');
    base.bond(p, ring[(i + 1) % 6]!, 0.028, '#fff');
  }
  base.bond(new V(0, 0.06, 0), new V(0, 0.16, 0), 0.041, '#f6dbb5');
  base.bond(new V(0.036, 0.295, 0), new V(0.06, 0.358, 0), 0.024, '#fff');
  base.joint(new V(0.06, 0.358, 0), 0.034, '#fff');
  const rings = new Batch(parent, 135, base.geometry());
  const colors = ['#ff7445', '#ffe667', '#32dbd0', '#f35289'];
  const path = Array.from({ length: 180 }, (_, i) => messenger((i - 90) * 0.18));
  strand(parent, path, 0.073, '#ff9722');
  return (codons: number) => {
    const offset = codons * 3;
    for (let j = -67; j <= 67; j++) {
      const x = (j - wrap(offset)) * 0.24;
      const p = messenger(x);
      const r = 1 - ease((Math.abs(x) - 15.2) / 0.88);
      const angle = sin(x * 1.9) * 0.89;
      const axis = new V(-0.12, cos(angle), sin(angle)).normalize();
      bases.add(p, 0.128 * r, '#ffa225');
      rings.add(p, r, colors[(j + 68 + Math.floor(offset)) % 4]!, 0, axis);
      bases.add(p.clone().addScaledVector(axis, -0.077), 0.073 * r, '#fff3b5');
    }
    rings.commit();
    bases.commit();
  };
}

function peptide(parent: T.Group) {
  const path = new T.CatmullRomCurve3([
    new V(0.57, 0.8, 0.36),
    new V(0.07, 1.76, 0.33),
    new V(-1.7, 2.32, 1.18),
    new V(-2.83, 1.74, 1.79),
    new V(-3.8, 2.39, 0.95),
    new V(-3.65, 3.24, 0.68),
    new V(-4.74, 3.66, 0.17),
    new V(-5.03, 2.65, -0.46),
    new V(-6.9, 2.58, -1.28),
    new V(-9.8, 3.52, -4.36),
    new V(-16, 2, -8.4),
  ]);
  const chain = new Batch(parent, 128, 'lobe');
  const residues = new Batch(parent, 256, 'bead', 'high');
  const branches = new Batch(
    parent,
    128,
    new T.CylinderGeometry(0.032, 0.04, 0.206, 9, 1, true),
    'high',
  );
  strand(parent, path.getSpacedPoints(98), 0.058, '#fa8137');
  const colors = ['#ff8238', '#ffba26', '#ff6727', '#ffcd4c'];
  const frames = path.computeFrenetFrames(96, false);
  const length = path.getLength();
  return (codons: number) => {
    // Keep adding residues at the entrance. Preserve each displaced
    // residue's colour and orientation as it travels down the curve.
    for (let i = 0; i < 128; i++) {
      const position = i + wrap(codons);
      const u = (position * 0.202) / length;
      if (u >= 1) break;
      const a = position * 1.73;
      const p = path.getPointAt(u);
      const frame = Math.floor(u * 96);
      const basis = (vectors: T.Vector3[]) =>
        vectors[frame]!.clone().lerp(vectors[frame + 1]!, u * 96 - frame);
      const side = basis(frames.normals)
        .multiplyScalar(cos(a))
        .addScaledVector(basis(frames.binormals), sin(a))
        .normalize();
      const index = (i + 8 - Math.floor(codons)) % 4;
      const hue = colors[index]!;
      const r = ease(position) * (1 - ease((u - 0.95) / 0.05));
      chain.add(p, 0.15 * r, hue, index);
      branches.add(p.clone().addScaledVector(side, 0.133), r, '#ffb44e', 0, side);
      residues.add(p.clone().addScaledVector(side, 0.148), 0.086 * r, '#ffe990');
      residues.add(p.clone().addScaledVector(side, 0.22), 0.061 * r, hue);
    }
    chain.commit();
    branches.commit();
    residues.commit();
  };
}

export function translation(): Sequence {
  const root = new T.Group();
  root.position.x = 0.38;
  root.scale.setScalar(0.89);
  // 8YLR. The cut runs through both subunits around the tRNAs.
  // RNA uses C4′ and base centroids instead of protein Cα landmarks.
  const ribosome = new Assembly('8YLR', 0.0305);
  const large = group(root),
    small = group(root);
  const turnSmall = ribosome.motion(small, 'small');
  for (const isSmall of [false, true]) {
    for (const rna of [true, false]) {
      ribosome.part(
        isSmall ? small : large,
        (r) => {
          const minor = r.chain === '2' || r.chain.charCodeAt(0) >= 128;
          if (minor !== isSmall || 'tu'.includes(r.chain) || r.rna !== rna) return false;
          const { x, y, z } = r.ca;
          return z < 15 || Math.abs(y + 20) > 19 + z * 0.34 || Math.abs(x) > 32 + z * 0.25;
        },
        (r) =>
          rna
            ? isSmall
              ? '#438bd5'
              : '#945bce'
            : (isSmall ? ['#32bcbd', '#5c8cee'] : ['#c287db', '#8057ca'])[
                r.chain.charCodeAt(0) % 2
              ]!,
      );
    }
  }
  const p = ribosome.part(
    root,
    (r) => r.chain === 't',
    () => '#48efb7',
  );
  const e = ribosome.part(
    root,
    (r) => r.chain === 'u',
    () => '#0bc4a2',
  );
  const shiftP = ribosome.motion(p, 'pSite'),
    shiftE = ribosome.motion(e, 'eSite');
  const slide = transcript(root);
  const extend = peptide(root);
  const light = new T.PointLight(0xff9933, 1.4, 2.84);
  light.position.set(-0.42, 0.46, 0.84);
  root.add(light);
  return {
    root,
    framing: { portraitX: 0.83, focusZ: 1.15 },
    backbone: ribosome.backbone,
    labels: [
      { name: '60S subunit', anchor: group(large, 1.3, 1.8), side: 1 },
      { name: 'Messenger RNA', anchor: group(root, ...messenger(2.58).toArray()), side: 1 },
      { name: 'Growing protein', anchor: group(root, -2.78, 1.72, 1.79), side: -1 },
      { name: 'Transfer RNA', anchor: group(p, 0.15, 0.02, 1), side: -1 },
    ],
    pose(phase, activity = 1) {
      const steps = 8 * phase;
      const f = wrap(steps);
      const step = Math.floor(steps) + ease((f - 0.25) / 0.6);
      slide(step);
      extend(step);
      // Follow S4a to S6. The short return represents a new codon cycle.
      const weight = ease(f / 0.22) * (1 - ease((f - 0.25) / 0.6));
      turnSmall(weight);
      shiftP(weight);
      shiftE(weight);
      light.intensity = activity * (1.16 + 1.1 * sin(turn * f) ** 4);
    },
  };
}

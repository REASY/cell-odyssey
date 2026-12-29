import * as T from 'three/webgpu';
import { Assembly } from './structure';
import { Batch, group, type Sequence, turn, V, wrap } from './molecules';
import { halo } from './immersion';

// Fork-centred frame. The duplex arrives at the N-tier. Only the leading
// template threads the C-tier. The two template curves are explanatory.
export function replication(): Sequence {
  const root = new T.Group();
  const motor = group(root, 0.55, 0.38);
  motor.rotation.z = 1.14;
  const cmg = new Assembly('8KG6', 0.044);
  const colors: Record<string, string> = {
    '2': '#445cd3',
    '3': '#37a5cc',
    '4': '#9962d3',
    '5': '#5164ad',
    '6': '#6260bd',
    '7': '#e56087',
    A: '#e47144',
    B: '#ffc569',
    C: '#ff9263',
    D: '#cc4651',
    E: '#35ab94',
  };
  const hinge: T.Group[] = [];
  for (const c of '234567ABCDE') {
    const chain = (r: { chain: string }) => r.chain === c;
    if ('234567'.includes(c)) {
      cmg.part(
        motor,
        (r) => chain(r) && r.ca.y >= 2,
        () => colors[c]!,
      );
      hinge.push(
        cmg.part(
          motor,
          (r) => chain(r) && r.ca.y < 2,
          () => colors[c]!,
        ),
      );
    } else cmg.part(motor, chain, () => colors[c]!);
  }
  const fork = new V(-0.1, 1.57, 0.48);
  const tangent = new V(0.22, 1, 0.38).normalize();
  const across = new V().crossVectors(tangent, new V(0, 0, 1)).normalize();
  const normal = new V().crossVectors(tangent, across);
  const radius = 0.46;
  function duplex(length: number, side: number) {
    const a = (length * turn) / (0.15 * 10.5) + (side ? 3.54 : 0.3);
    return fork
      .clone()
      .addScaledVector(tangent, length)
      .addScaledVector(across, radius * Math.cos(a))
      .addScaledVector(normal, radius * Math.sin(a));
  }
  const arms = [
    new T.CatmullRomCurve3([
      duplex(0, 0),
      new V(0.075, 1.13, 0.2),
      new V(-0.16, 0.25, 0.18),
      new V(-0.04, -0.94, 0.13),
      new V(0.15, -2, 0.5),
      new V(-0.44, -3.35, 1.04),
      new V(-0.24, -5.22, 1.18),
      new V(-1.8, -10, 1.3),
    ]),
    new T.CatmullRomCurve3([
      duplex(0, 1),
      new V(-0.92, 1.91, 0.72),
      new V(-0.9, 2.37, 1.87),
      new V(0.76, 2.71, 2.95),
      new V(2.88, 1.72, 3.28),
      new V(4, 0.18, 2.51),
      new V(5.83, -1.25, 1.52),
      new V(8.1, -3.4, 1.95),
    ]),
  ];
  const sugar = new Batch(motor, 310, 'bead');
  const backbone = new Batch(motor, 320, 'bead');
  const bases = new Batch(motor, 300, 'bead');
  const ions = new Batch(motor, 660, 'speck', 'high');
  const rings = new Batch(motor, 2100, 'speck', 'ultra');
  const pigments = ['#ffd262', '#45efcb'];
  const pairs = ['#ff8879', '#e2b3ff', '#ffd152', '#5bc4ff'];
  const spot = group(motor, ...fork.toArray());
  const light = new T.PointLight(0x63ecff, 1.7, 3.8);
  spot.add(light);
  halo(spot, '#72fbff', 1.25, 1);
  const baseIndex = [0, 1, 3, 1, 2, 3, 0, 0, 1, 2, 3, 2, 1, 3, 1, 0, 2, 1, 2, 3, 1];
  const direction = new V(),
    mid = new V();
  return {
    root,
    framing: { portraitX: 0.48 },
    backbone: cmg.backbone,
    labels: [
      { name: 'Parental DNA', anchor: group(motor, ...duplex(2.2, 0).toArray()), side: -1 },
      { name: 'Mcm2–7 motor', anchor: group(motor, 1, 0.4, 1), side: -1 },
      { name: 'Lagging template', anchor: group(motor, 3.7, 0.7, 2.72), side: 1 },
      { name: 'Leading template', anchor: group(motor, -0.23, -3, 0.84), side: 1 },
    ],
    pose(phase, activity = 1) {
      const advance = phase * 21;
      const beat = turn * phase * 3;
      light.intensity = activity * (1.45 + 0.36 * Math.cos(beat));
      for (const [i, joint] of hinge.entries()) {
        joint.position.y = 0.042 * Math.cos(beat - (i * turn) / 6);
        joint.rotation.y = 0.033 * Math.sin(beat - (i * turn) / 6);
      }
      for (const [lane, arm] of arms.entries()) {
        const tint = pigments[lane]!;
        let last: T.Vector3 | undefined;
        for (let j = -66; j <= 60; j++) {
          const k = j + wrap(advance);
          const serial = (((j - Math.floor(advance)) % 21) + 21) % 21;
          const pos =
            k <= 0
              ? duplex(-k * 0.15, lane)
              : arm.getPointAt(Math.min(1, (k * 0.212) / arm.getLength()));
          if (k > 0 && k * 0.212 > arm.getLength()) break;
          sugar.add(pos, 0.088, tint);
          if (last) {
            direction.subVectors(pos, last);
            backbone.add(
              mid.lerpVectors(pos, last, 0.5),
              [0.062, direction.length() * 0.65, 0.062],
              tint,
              0,
              direction.normalize(),
            );
            ions.add(mid, 0.076, '#fff0bc');
          }
          last = pos;
          const opposite =
            k <= 0
              ? duplex(-k * 0.15, 1 - lane)
              : pos.clone().add(new V(0.64 * Math.cos(k * 0.55), 0.54 * Math.sin(k * 0.55), -0.48));
          direction.subVectors(opposite, pos).normalize();
          const shade = pairs[baseIndex[serial]! ^ lane]!;
          mid.copy(pos).addScaledVector(direction, 0.24);
          bases.add(mid, [0.066, 0.215, 0.077], shade, 0, direction);
          const cross = new V().crossVectors(direction, tangent).normalize();
          for (let r = 0; r < 6; r++) {
            const a = (r * turn) / 6;
            rings.add(
              mid
                .clone()
                .addScaledVector(direction, 0.123 * Math.cos(a))
                .addScaledVector(cross, 0.074 * Math.sin(a)),
              0.034,
              shade,
            );
          }
          if (lane === 0 && k <= 0) ions.add(pos.clone().lerp(opposite, 0.5), 0.043, '#fff7da');
        }
      }
      for (const batch of [sugar, backbone, bases, ions, rings]) batch.commit();
    },
  };
}

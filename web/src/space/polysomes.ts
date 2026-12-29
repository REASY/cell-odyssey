import * as T from 'three/webgpu';
import { Detail } from './detail';
import { assemble, ribosome } from './assemblies';
import { ribosome80SGeometry } from './cisternae';
import { detailAt, type DetailLevel } from './structure';

const V = T.Vector3;
const { sin, cos } = Math;

// One frame at each translation site. The message passes along X in the
// inter-subunit cleft. The peptide exits on the large subunit's -Y side.
export class Polysomes {
  private readonly message = new Detail();
  private readonly fine = new Detail();
  private readonly poses: T.Matrix4[] = [];

  sites() {
    return this.poses.map((pose) => new V(0, -1, 0).applyMatrix4(pose));
  }
  coil(origin: T.Vector3, axis: T.Vector3, size: number, seed: number) {
    const rotation = new T.Quaternion().setFromUnitVectors(new V(0, 0, 1), axis);
    const path = Array.from({ length: 49 }, (_, i) => {
      const t = i / 48,
        a = seed + 9.6 * t,
        r = 0.14 + 0.063 * cos(3 * a + seed);
      return new V((t - 0.5) * 0.74 + r * cos(a), r * sin(a), 0.12 * sin(a * 1.45))
        .multiplyScalar(size)
        .applyQuaternion(rotation)
        .add(origin);
    });
    this.thread(path, size, seed);
  }

  thread(path: T.Vector3[], size: number, seed: number) {
    const curve = new T.CatmullRomCurve3(path);
    const steps = 120;
    const frame = curve.computeFrenetFrames(steps, false);
    const sites = curve.getSpacedPoints(steps);
    this.message.strand(sites, size * 0.0055, '#ffad55', steps);
    const occupied: T.Vector3[] = [];
    for (const [i, p] of sites.entries()) {
      if (i % 2 === 0)
        this.fine.bead(p, 0.0074 * size, ['#ffd590', '#ff8163', '#efa838'][i % 3]!, 0.18);
      if (i % 15 !== 8 || occupied.some((q) => q.distanceTo(p) < 0.082 * size)) continue;
      occupied.push(p);
      const x = frame.tangents[i]!;
      const y = frame.normals[i]!.clone().applyAxisAngle(x, seed + i * 0.073);
      const z = x.clone().cross(y);
      const unit = size * 0.038;
      const pose = new T.Matrix4()
        .makeBasis(x, y, z)
        .scale(new V().setScalar(unit))
        .setPosition(
          p
            .clone()
            .addScaledVector(y, -0.35 * unit)
            .addScaledVector(z, -0.24 * unit),
        );
      this.poses.push(pose);
      const at = (u: number, v: number, w: number) => new V(u, v, w).applyMatrix4(pose);
      // Folded arms beside the message. Offset them along the local
      // tangent so both remain seated even when the strand turns.
      for (const side of [-1, 1]) {
        const tip = at(0.27 * side, 0.26, 1.1);
        this.fine.strand(
          [
            at(0.15 * side, 0.35, 0.25),
            at(0.36 * side, 0.22, 0.76),
            tip,
            at(0.18 * side, -0.22, 0.91),
            at(0.14 * side, -0.32, 0.5),
          ],
          unit * 0.071,
          side === 1 ? '#8be2cc' : '#ff8187',
          10,
        );
        this.fine.bead(tip, unit * 0.12, '#ffe99f');
      }
      const tail = [at(0, -0.52, 0.05)];
      // Longer nascent chains toward the downstream end of the same RNA.
      for (let j = 0; j <= 5 + i / 6; j++) {
        const a = j * 1.46 + i;
        const q = at(
          0.24 * cos(a) + 0.37 * sin(a * 0.22),
          -0.81 - j * 0.13,
          0.24 * sin(a) + 0.28 * cos(a * 0.34),
        );
        tail.push(q);
        this.fine.bead(q, unit * 0.15, j % 3 ? '#ff9160' : '#fff0ac');
      }
      this.message.strand(tail, unit * 0.095, '#ff9063', tail.length * 2);
    }
  }

  draw(group: T.Group, minimum?: DetailLevel) {
    const chains = new T.Group();
    this.message.draw(chains);
    assemble(chains, this.poses, {
      overview: ribosome80SGeometry(),
      close: ribosome(),
      diameter: 0.069,
      pickable: !minimum,
    });
    if (minimum) detailAt(chains, minimum);
    group.add(chains);
    this.fine.drawAt(group, 'ultra');
  }
}

// A foreground strand above the lower mitochondrial branch.
export function translationSite(group: T.Group) {
  const chains = new Polysomes();
  const path = [
    new V(-1.36, -0.87, 1.09),
    new V(-1.26, -0.74, 1.18),
    new V(-1.12, -0.76, 1.23),
    new V(-1.03, -0.91, 1.24),
    new V(-0.91, -0.97, 1.26),
    new V(-0.78, -0.9, 1.3),
    new V(-0.75, -0.78, 1.32),
    new V(-0.85, -0.68, 1.37),
    new V(-0.81, -0.57, 1.32),
    new V(-0.65, -0.6, 1.25),
    new V(-0.57, -0.72, 1.29),
  ];
  chains.thread(path, 1.15, 1.7);
  chains.draw(group);
  return { anchor: path[3]!.clone().lerp(path[7]!, 0.5), sites: chains.sites() };
}

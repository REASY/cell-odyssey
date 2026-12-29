import * as T from 'three/webgpu';
import { Detail } from './detail';

const V = T.Vector3;
const { sin, cos } = Math;
const tau = Math.PI * 2;

// Work in the pole's frame so the layered scaffold, microtubule collars
// and chromatin attachments travel together through nuclear division.
export class Spindle {
  private readonly architecture = new Detail();
  private readonly units = new Detail();
  private readonly targets: T.Vector3[];

  constructor(
    private readonly pole: T.Group,
    chromatin: T.Vector3[],
  ) {
    pole.updateMatrix();
    const inverse = pole.matrix.clone().invert();
    this.targets = chromatin.map((p) => p.clone().applyMatrix4(inverse));
    const at = (a: number, r: number, z: number) => new V(cos(a) * r, sin(a) * r, z);
    for (const s of [-1, 1]) {
      const rim = [];
      for (let i = 0; i < 28; i++) {
        const a = (tau * i) / 28;
        const start = at(a, 0.074, 0);
        const tip = at(a + 0.11 * s, 0.055, 0.036 * s);
        rim.push(tip);
        this.architecture.strand(
          [start, at(a, 0.07, 0.022 * s), tip],
          0.0036,
          i % 2 ? '#aa8bfc' : '#44ddd7',
          5,
        );
        this.architecture.bead(tip, 0.0071, s > 0 ? '#92ffdf' : '#f6b0ff', 0.3);
        this.units.complex(start, 0.0083, '#a578eb', '#ffb672', i);
      }
      this.architecture.strand(rim, 0.004, '#ffd390', 56, true);
    }
  }

  // Follow each microtubule's final tangent, right up to a selected
  // nucleosome. Only intranuclear fibres terminate in a kinetochore.
  attach(curve: T.CatmullRomCurve3) {
    const end = curve.getPoint(1),
      axis = curve.getTangent(1);
    const x = axis
      .clone()
      .cross(new V(0, 1, 0))
      .normalize();
    const y = axis.clone().cross(x);
    let nearest = 0,
      score = Infinity;
    for (const [i, p] of this.targets.entries()) {
      const delta = p.clone().sub(end);
      const cost = delta.length() + Math.max(0, -delta.dot(axis)) * 1.5;
      if (cost < score) {
        score = cost;
        nearest = i;
      }
    }
    const [target] = this.targets.splice(nearest, 1);
    if (!target) return;
    const ring = [];
    for (let i = 0; i < 16; i++) {
      const a = (tau * i) / 16;
      const side = x.clone().multiplyScalar(cos(a)).addScaledVector(y, sin(a));
      const p = end.clone().addScaledVector(side, 0.022).addScaledVector(axis, -0.024);
      ring.push(p);
      this.units.bead(p, 0.0057, i % 2 ? '#ffc766' : '#f97858', 0.26);
      if (i % 4) continue;
      const knob = end.clone().addScaledVector(side, 0.018);
      this.architecture.strand(
        [p, knob, end.clone().lerp(target, 0.52).addScaledVector(side, 0.012), target],
        0.0031,
        '#ffb360',
        12,
      );
      this.units.bead(knob, 0.006, '#ffe8a5', 0.2);
    }
    this.architecture.strand(ring, 0.0042, '#e38040', 28, true);
    this.architecture.complex(target, 0.017, '#ff966b', '#fff2af', nearest);
    this.architecture.glow(target, 0.125, '#ff9569', 0.27);
  }

  draw() {
    this.architecture.drawAt(this.pole, 'high');
    this.units.drawAt(this.pole, 'ultra');
  }
}

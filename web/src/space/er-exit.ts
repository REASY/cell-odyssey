// An illustrative COPII coat growing over a carrier at an ER exit site.
// Project the edges of a cuboctahedron onto the bud. Each vertex joins
// four curved rods. Omit the rear cap where the neck joins the sheet.
import * as T from 'three/webgpu';
import { Detail } from './detail';

const V = T.Vector3;

function corners() {
  const points: T.Vector3[] = [];
  for (const a of [-1, 1])
    for (const b of [-1, 1]) points.push(new V(0, a, b), new V(a, 0, b), new V(a, b, 0));
  return points.map((p) => p.normalize().applyAxisAngle(new V(1, 0, 0), 0.37));
}

const nodes = corners();

export class ExitSites {
  private readonly buds = new Detail();
  private readonly coat = new Detail();

  add(foot: T.Vector3, normal: T.Vector3, radius: number) {
    const q = new T.Quaternion().setFromUnitVectors(new V(0, 0, 1), normal);
    const center = foot.clone().addScaledVector(normal, radius * 0.95);
    this.buds.bead(foot.clone().lerp(center, 0.36), radius * 0.69, '#3976df');
    this.buds.bead(center, radius, '#4469c7', 0.18);
    const site = (n: T.Vector3, r: number) =>
      n
        .clone()
        .setLength(radius * r)
        .applyQuaternion(q)
        .add(center);
    for (const [i, a] of nodes.entries()) {
      if (a.z < -0.76) continue;
      const hub = site(a, 1.16);
      this.buds.complex(hub, 0.145 * radius, '#66d4eb', '#fff3ad', i);
      this.coat.strand([site(a, 0.96), hub], 0.074 * radius, '#bbe7f9', 2);
      for (const b of nodes.slice(i + 1)) {
        if (b.z < -0.76 || a.dot(b) < 0.49) continue;
        const mid = a.clone().lerp(b, 0.5);
        const bend = a.clone().cross(b);
        for (const s of [-1, 1]) {
          const arch = site(mid.clone().addScaledVector(bend, 0.043 * s), 1.23);
          this.buds.strand(
            [hub, arch, site(b, 1.16)],
            0.043 * radius,
            s === 1 ? '#bbf1fe' : '#659eed',
            8,
          );
          this.coat.bead(arch, radius * 0.063, '#ffe698');
        }
        this.coat.complex(site(mid, 1.012), radius * 0.133, '#768dfa', '#a692f6', i);
      }
    }
  }

  draw(group: T.Group) {
    this.buds.drawAt(group, 'high');
    this.coat.drawAt(group, 'ultra');
  }
}

// Local coordinates follow the owning protein. Each bundle shares a draw and
// transform, so hinges, rotating subunits and RNA move with their attachments.
import { handheld } from '../space/resolution';
import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { turn, V } from './molecules';
import { detailAt, type DetailLevel } from '../space/structure';

export class Filaments {
  private readonly pieces: T.BufferGeometry[] = [];
  private add(geometry: T.BufferGeometry, hex: string) {
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    const c = new T.Color(hex);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    this.pieces.push(geometry);
  }

  tube(points: T.Vector3[], radius: number, hex: string, sides = 12) {
    const curve = new T.CatmullRomCurve3(points);
    this.add(
      new T.TubeGeometry(
        curve,
        points.length * (handheld ? 1 : sides >= 8 && points.length < 14 ? 6 : 2),
        radius,
        handheld ? Math.min(6, sides) : sides,
      ),
      hex,
    );
  }

  bond(a: T.Vector3, b: T.Vector3, r: number, hex: string) {
    const d = b.clone().sub(a);
    const center = a.clone().lerp(b, 0.5);
    const q = new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.clone().normalize());
    this.add(
      new T.CylinderGeometry(r, r, d.length(), 8, 1, true)
        .applyQuaternion(q)
        .translate(...center.toArray()),
      hex,
    );
  }

  joint(p: T.Vector3, r: number, hex: string) {
    this.add(
      new T.SphereGeometry(r, handheld ? 6 : 12, handheld ? 4 : 8).translate(...p.toArray()),
      hex,
    );
  }

  // Parallel transport around a curved axis keeps the two backbones
  // registered through bends. The links connect the same pair of samples.
  helix(
    axis: T.Vector3[],
    turns: number,
    r: number,
    thickness: number,
    colors: readonly [string, string],
    link?: string,
  ) {
    const curve = new T.CatmullRomCurve3(axis);
    const steps = Math.ceil(Math.abs(turns) * 16);
    const frames = curve.computeFrenetFrames(steps, false);
    const a: T.Vector3[] = [],
      b: T.Vector3[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = curve.getPointAt(t);
      const angle = t * turn * turns;
      const side = frames.normals[i]!.clone()
        .multiplyScalar(Math.cos(angle) * r)
        .addScaledVector(frames.binormals[i]!, Math.sin(angle) * r);
      const first = p.clone().add(side),
        second = p.clone().sub(side);
      a.push(first);
      b.push(second);
      if (link && i % 2 === 0) {
        this.bond(first, second, thickness * 0.47, link);
        this.joint(first, thickness * 1.22, colors[0]);
        this.joint(second, thickness * 1.22, colors[1]);
      }
    }
    this.tube(a, thickness, colors[0]);
    this.tube(b, thickness, colors[1]);
  }
  // Sweep an oval section with a gradual twist. The edge remains visible
  // when the broad face turns away from the camera.
  ribbon(path: T.Vector3[], width: number, twist: number, hex: string) {
    const curve = new T.CatmullRomCurve3(path);
    const steps = path.length * 6;
    const strip = new T.TubeGeometry(curve, steps, 1, 8);
    const position = strip.getAttribute('position');
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const taper = 0.28 + 0.72 * Math.sin(Math.PI * t) ** 0.45;
      const center = curve.getPointAt(t);
      const across = strip.normals[i]!.clone().applyAxisAngle(strip.tangents[i]!, twist * t);
      const up = new V().crossVectors(strip.tangents[i]!, across);
      for (let k = 0; k <= 8; k++) {
        const a = (k * turn) / 8;
        const p = center
          .clone()
          .addScaledVector(across, -Math.cos(a) * width * taper)
          .addScaledVector(up, Math.sin(a) * width * 0.26 * taper);
        position.setXYZ(i * 9 + k, p.x, p.y, p.z);
      }
    }
    strip.computeVertexNormals();
    this.add(strip, hex);
  }

  geometry() {
    return mergeGeometries(this.pieces);
  }
  draw(parent: T.Group, minimum?: DetailLevel) {
    const mesh = new T.Mesh(
      this.geometry(),
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }),
    );
    if (minimum) detailAt(mesh, minimum);
    parent.add(mesh);
    return mesh;
  }
}

// +Y points out of the leaflet. Both hydrocarbon tails leave the polar
// head and bend separately toward the midplane. The length is one unit.
export function lipidTails() {
  const g = new Filaments();
  for (const sign of [-1, 1]) {
    const path = Array.from({ length: 8 }, (_, i) => {
      const t = i / 7;
      return new V(
        sign * (0.045 + 0.054 * Math.min(1, t * 5) + 0.016 * (i % 2)),
        -t,
        0.043 * Math.sin(t * 4 + sign) + Math.max(0, t - 0.59) * sign * 0.23,
      );
    });
    g.tube(path, 0.049, sign < 0 ? '#ffdcac' : '#fff6f1', 6);
    if (!handheld) g.joint(path[7]!, 0.055, '#fff0ce');
  }
  return g.geometry();
}

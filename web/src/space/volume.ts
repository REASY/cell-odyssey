import {
  gridPitch as pitch,
  gridWidth,
  motherAxes,
  nucleusSphere,
  vacuoleSphere,
} from './geometry';
import * as T from 'three/webgpu';
import { positionWorld, texture3D } from 'three/tsl';
import type { FieldSnapshot } from './field';

// A one-texel empty border ensures that screen-facing slices never stretch
// the membrane into the bath. The display mapping is never read by a solver.
const side = gridWidth + 2;

export type Channel = 'mixed' | 'substrate' | 'bound' | 'product';
export class Volume {
  private readonly bytes = new Uint8Array(4 * side ** 3);
  private readonly map = new T.Data3DTexture(this.bytes, side, side, side);
  readonly mesh: T.Mesh;
  private previous: FieldSnapshot | undefined;
  private biochemical: readonly number[] | undefined;
  private readonly samples: { offset: number; indices: number[]; weights: number[] }[] = [];
  private channel: Channel = 'mixed';
  private indices: Uint32Array | undefined;

  constructor() {
    this.map.minFilter = this.map.magFilter = T.LinearFilter;
    this.map.needsUpdate = true;
    const mat = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const texel = texture3D(this.map, positionWorld.div(pitch * side).add(0.5));
    mat.colorNode = texel.rgb;
    mat.opacityNode = texel.a;
    // One draw, with back-to-front fragment compositing in view space.
    const positions = [];
    for (let i = 1; i < side - 1; i++) {
      const z = (i + 0.5 - side / 2) * pitch;
      const r = (pitch * side) / 2;
      positions.push(-r, -r, z, r, -r, z, r, r, z, -r, -r, z, r, r, z, -r, r, z);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    this.mesh = new T.Mesh(g, mat);
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  // The model has 27 equal-volume sites, x fastest. The 32³ texture is
  // trilinear display interpolation masked to the illustrated cytosol.
  private prepare() {
    const axis = (i: number, r: number) => ((i + 0.5 - side / 2) * pitch) / r;
    const mix = (v: number) => Math.max(0, Math.min(2, 1 + 1.5 * v));
    for (let k = 1; k < side - 1; k++)
      for (let j = 1; j < side - 1; j++)
        for (let i = 1; i < side - 1; i++) {
          const x = axis(i, motherAxes[0]),
            y = axis(j, motherAxes[1]),
            z = axis(k, motherAxes[2]);
          if (
            x * x + y * y + z * z > 0.94 ||
            [nucleusSphere, vacuoleSphere].some(
              ({ center: c, radius: r }) =>
                (x * motherAxes[0] - c[0]) ** 2 +
                  (y * motherAxes[1] - c[1]) ** 2 +
                  (z * motherAxes[2] - c[2]) ** 2 <
                r * r,
            )
          )
            continue;
          const indices: number[] = [],
            weights: number[] = [];
          const a = mix(x),
            b = mix(y),
            c = mix(z);
          for (let iz = Math.floor(c); iz <= Math.ceil(c); iz++)
            for (let iy = Math.floor(b); iy <= Math.ceil(b); iy++)
              for (let ix = Math.floor(a); ix <= Math.ceil(a); ix++) {
                indices.push(ix + 3 * iy + 9 * iz);
                weights.push(
                  (1 - Math.abs(ix - a)) * (1 - Math.abs(iy - b)) * (1 - Math.abs(iz - c)),
                );
              }
          this.samples.push({ offset: 4 * (i + side * (j + side * k)), indices, weights });
        }
  }
  paintChemistry(field: readonly number[] | undefined, oxygen: boolean) {
    this.mesh.visible = !!field;
    if (!field || field === this.biochemical) return;
    this.biochemical = field;
    this.previous = undefined;
    if (!this.samples.length) this.prepare();
    this.bytes.fill(0);
    const lo = Math.min(...field),
      span = Math.max(...field) - lo;
    for (const { offset, indices, weights } of this.samples) {
      let local = 0;
      for (let i = 0; i < indices.length; i++) local += field[indices[i]!]! * weights[i]!;
      const v = span < 1e-10 ? 0.5 : Math.min(1, Math.max(0, (local - lo) / span));
      this.bytes[offset] = oxygen ? 92 + 163 * v : 10 + 186 * v * v;
      this.bytes[offset + 1] = oxygen ? 52 + 145 * v : 110 + 145 * v;
      this.bytes[offset + 2] = oxygen ? 255 : 195 - 125 * v;
      this.bytes[offset + 3] = Math.round(
        (5 + 26 * v) * Math.min(1, local / (oxygen ? 0.014 : 0.001)),
      );
    }
    this.map.needsUpdate = true;
  }
  paint(s: FieldSnapshot, channel: Channel) {
    this.mesh.visible = true;
    if (this.previous === s && channel === this.channel) return;
    if (this.biochemical) this.bytes.fill(0);
    this.biochemical = undefined;
    this.previous = s;
    this.channel = channel;
    if (!this.indices) {
      const at = (i: number) => Math.round(s.positions[i]! / pitch + (side - 1) / 2);
      this.indices = Uint32Array.from(
        s.sites,
        (_, i) => 4 * (at(i * 3) + side * at(i * 3 + 1) + side * side * at(i * 3 + 2)),
      );
    }
    for (let i = 0; i < s.sites.length; i++) {
      const a = channel === 'mixed' || channel === 'substrate' ? s.substrate[i]! / 8 : 0;
      const b = channel === 'mixed' || channel === 'bound' ? s.bound[i]! / 4 : 0;
      const c = channel === 'mixed' || channel === 'product' ? s.product[i]! / 3 : 0;
      const signal = a + 2.5 * b + 2 * c;
      const f = 255 / Math.max(0.04, signal);
      const j = this.indices[i]!;
      this.bytes[j] = f * (0.03 * a + 2.5 * b + 0.91 * c);
      this.bytes[j + 1] = f * (0.95 * a + 1.02 * b + 0.23 * c);
      this.bytes[j + 2] = f * (0.82 * a + 0.06 * b + 2 * c);
      // Keep overlapping clouds translucent so their individual marks and
      // the organelle boundaries remain legible in the combined view.
      const opacity = channel === 'mixed' ? 0.058 : 0.17;
      this.bytes[j + 3] = Math.round(255 * Math.min(0.33, opacity * signal));
    }
    this.map.needsUpdate = true;
  }
}

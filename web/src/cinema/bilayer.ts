import * as T from 'three/webgpu';
import { Batch, random, turn, V } from './molecules';
import { handheld } from '../space/resolution';
import type { Assembly } from './structure';
import { thermalPath } from './thermal';

// A patch has a curved middle surface with paired leaflets. +normal faces
// the cytoplasm (Pma1) or the matrix (ATP synthase). Layout and abundances
// are illustrative. Both sides share the same long-wavelength displacement.
type Patch = 'plasma' | 'crista';
type Lipid = 'sterol' | 'cardiolipin' | 'ps' | 'sphingo' | 'neutral';
interface Site {
  center: T.Vector3;
  normal: T.Vector3;
  lipid: [Lipid, Lipid];
  edge: number;
  roll: number;
  jitter?: ReturnType<typeof thermalPath>;
}

export function lipidClass(patch: Patch, face: number, edge: number, q: number): Lipid {
  if (patch === 'crista') return q < 0.09 + edge * 0.2 ? 'cardiolipin' : 'neutral';
  if (q < 0.17) return 'sterol';
  if (face > 0 && q < 0.38) return 'ps';
  if (face < 0 && q < 0.5) return 'sphingo';
  return 'neutral';
}

function leaflet(parent: T.Group, sites: Site[], depth: number, pitch: number) {
  const n = 2 * sites.length;
  const heads = new Batch(parent, n * 2, 'speck');
  const shafts = new Batch(parent, n * 4, 'speck');
  const kinks = new Batch(parent, n * 4, 'speck', 'high');
  const bonds = new Batch(parent, n * 2, 'speck', 'high');
  const rings = new Batch(parent, n * 4, 'speck', 'ultra');
  const beads = new Batch(parent, n * 4, 'speck', 'ultra');
  const normal = new V(),
    along = new V(),
    center = new V(),
    point = new V(),
    v = new V(),
    offset = new V();
  const marker = (batch: Batch, a: number, b: number, h: number, w: number, c: string) => {
    point
      .copy(center)
      .addScaledVector(along, a * pitch)
      .addScaledVector(normal, b * depth);
    batch.add(point, [pitch * w, depth * h, pitch * w], c, 0, normal);
  };
  return (phase: number) => {
    const t = phase * turn;
    for (const site of sites) {
      const { x, z } = site.center;
      const wave = Math.sin(t + x * 1.63 + z * 0.7) + 0.48 * Math.sin(t * 2 + z * 1.48 - x);
      const mobility = 1 - 0.78 * site.edge;
      center.copy(site.center);
      if (site.jitter) {
        site.jitter(phase, offset);
        center.add(offset).addScaledVector(site.normal, depth * 0.065 * wave * mobility);
      }
      for (let side = 0; side < 2; side++) {
        const lipid = site.lipid[side]!;
        const inner = side === 0;
        normal.copy(site.normal).multiplyScalar(inner ? 1 : -1);
        // Long waves tilt the two leaflets together. Lipids in contact
        // with the protein are confined and more ordered.
        v.set(1, 0, 0);
        along.crossVectors(normal, v).normalize().applyAxisAngle(normal, site.roll);
        const tilt = site.jitter ? 0.081 * wave * mobility : 0;
        normal.addScaledVector(along, tilt).normalize();
        along.addScaledVector(normal, -along.dot(normal)).normalize();
        if (lipid === 'sterol') {
          marker(heads, 0, 0.92, 0.13, 0.27, '#ffd68a');
          marker(shafts, 0, 0.48, 0.43, 0.245, '#b68356');
          for (let i = 0; i < 4; i++)
            marker(rings, ((i % 2) - 0.5) * 0.25, 0.8 - 0.142 * i, 0.1, 0.23, '#ffb25e');
          continue;
        }
        const card = lipid === 'cardiolipin';
        const base = card
          ? '#7bb9ff'
          : lipid === 'sphingo'
            ? '#bb85d7'
            : lipid === 'ps'
              ? '#52e2ba'
              : inner
                ? '#279bb2'
                : '#615bb4';
        const highlight = card ? '#98eaff' : inner ? '#a6f2f7' : '#d7aff9';
        for (const a of card ? [-0.226, 0.226] : [0]) {
          marker(heads, a, 1, card ? 0.145 : 0.18, card ? 0.33 : 0.458, base);
          marker(bonds, a, 0.818, 0.119, 0.23, highlight);
          if (site.jitter) marker(beads, a + 0.065, 1.137, 0.078, 0.163, highlight);
        }
        if (lipid === 'sphingo') marker(bonds, 0, 1.19, 0.125, 0.22, '#dfbef8');
        const count = card ? 4 : 2;
        for (let j = 0; j < count; j++) {
          const lateral = ((j + 0.5) / count - 0.5) * 0.88;
          const kink = j % 2 === 1 && lipid !== 'sphingo' ? 0.115 * mobility : 0;
          const w = card ? 0.113 : 0.167;
          marker(shafts, lateral, 0.57, 0.32, w, inner ? '#176687' : '#504a95');
          marker(kinks, lateral + kink, 0.17, 0.185, w * 0.87, inner ? '#308da3' : '#7261a9');
          if (site.jitter) marker(rings, lateral + kink, 0.3, 0.09, w, highlight);
        }
      }
    }
    for (const batch of [heads, shafts, kinks, bonds, beads, rings]) batch.commit();
  };
}

export function bilayer(parent: T.Group, assembly: Assembly, patch: Patch, plane: number) {
  const plasma = patch === 'plasma';
  const pitch = plasma ? (handheld ? 0.319 : 0.267) : handheld ? 0.243 : 0.186;
  const depth = plasma ? 0.755 : 0.56;
  const rng = random(7634),
    walk = random(9021);
  const gap = assembly.membraneGap(depth);
  const fixed: Site[] = [],
    moving: Site[] = [];
  const surface = (x: number, z: number) =>
    plasma
      ? 0.09 * Math.sin(x + z) + 0.25 * Math.cos(z * 0.83) - 0.14
      : plane + 0.34 * Math.sin(0.62 * x) + 0.09 * Math.sin(x + z) - 0.075 * z * z;
  const columns = Math.ceil(12.4 / pitch);
  for (let row = 0; row < (plasma ? 46 : 38); row++)
    for (let col = -columns; col <= columns; col++) {
      const x = (col + 0.5 * (row % 2) + 0.15 * rng()) * pitch;
      const z = (plasma ? 3.42 : 0.95) - row * pitch * 0.866 + 0.14 * Math.sin(x) + 0.033 * rng();
      if (
        plasma
          ? z > 1.18 + 0.26 * Math.sin(2 * x) && Math.abs(x) < 3.95
          : z > 0 && Math.abs(x) < 0.91
      )
        continue;
      const clearance = gap(x, z);
      if (clearance < 0.47 * pitch) continue;
      const edge = 1 - T.MathUtils.smoothstep(clearance, 0.48 * pitch, 2.8 * pitch);
      const y = surface(x, z);
      const center = new V(x, T.MathUtils.lerp(y, plane, 0.76 * edge), z);
      const normal = new V(y - surface(x + 0.04, z), 0.04, y - surface(x, z + 0.04)).normalize();
      normal.lerp(new V(0, 1, 0), 0.8 * edge).normalize();
      const site: Site = {
        center,
        normal,
        edge,
        roll: rng() * turn,
        lipid: [lipidClass(patch, 1, edge, rng()), lipidClass(patch, -1, edge, rng())],
      };
      if ((edge > 0 || row < 6) && Math.abs(x) < 7.7) {
        site.jitter = thermalPath(
          walk,
          0.5,
          1 / (assembly.scale * 10),
          pitch * (0.078 - 0.053 * edge),
        );
        moving.push(site);
      } else fixed.push(site);
    }
  leaflet(parent, fixed, depth, pitch)(0);
  return { surface, pose: leaflet(parent, moving, depth, pitch) };
}

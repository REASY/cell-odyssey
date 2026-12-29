// Cortical endoplasmic reticulum in local bud radii. The network grows
// with the daughter without being resampled as the clock advances.
import * as T from 'three/webgpu';
import { buildSdfMesh, smax } from './sdf-mesh';
import { Detail, direction, sequence } from './detail';
import { budDirection } from './geometry';
import { surface } from './optics';
import { detailAt } from './structure';
import type { RibosomeDock } from './cisternae';

const { sin, cos, sqrt } = Math;
const [ax, ay] = budDirection;

export function budER(docks: RibosomeDock) {
  const group = new T.Group();
  const seeds = Array.from({ length: 48 }, (_, i) => direction(i, 48));
  const network = buildSdfMesh({
    bounds: [-0.954, -0.954, -0.954, 0.954, 0.954, 0.954],
    pitch: 0.022,
    sdf(x, y, z) {
      const r = Math.hypot(x, y, z);
      const radial = r - 0.804 - 0.034 * sin(6 * x + 3 * y) * cos(7 * y - 4 * z);
      if (Math.abs(radial) > 0.128) return Math.abs(radial) - 0.062;
      // Warp the nearest-site boundaries over the cortex. A round tube
      // follows each edge, merging into patches of sheet at junctions.
      const u = x / r + 0.07 * sin(6 * y - 2.3 * z) * cos(4 * x);
      const v = y / r + 0.081 * cos(4 * x + 3 * z) * sin(5 * z + 3 * y);
      const w = z / r + 0.058 * cos(5 * y - 3 * x);
      let first = Infinity,
        second = Infinity;
      for (const seed of seeds) {
        const a = u - seed.x,
          b = v - seed.y,
          c = w - seed.z;
        const d = a * a + b * b + c * c;
        if (d < first) {
          second = first;
          first = d;
        } else if (d < second) second = d;
      }
      const patch = 0.5 + 0.5 * sin(4 * x + 5 * y + z) * cos(5 * z - 3 * y);
      const edge = 0.4 * (sqrt(second) - sqrt(first));
      const tube = Math.hypot(radial, Math.max(0, edge - 0.127 * patch ** 3)) - 0.032;
      // Keep the jaw of the neck and the forward cargo routes free.
      const opening = Math.max(z - 0.358 + 0.152 * sin(6 * y + 3 * x), -ax * x - ay * y - 0.603);
      return smax(tube, opening, 0.047);
    },
    color(x, y, z, nx, ny, nz) {
      const face = Math.abs(x * nx + y * ny + z * nz);
      const edge = 1 - Math.min(1, face / 0.81);
      return [0.36 + 0.45 * edge, 0.52 + 0.4 * edge, 0.83 + 0.17 * cos(12 * y + 4 * x)];
    },
  });
  const film = surface('#83a2ff', 0.33, 0.73, {
    clearcoat: 0.78,
    roughness: 0.31,
    relief: 0.1,
    sssTint: '#637cff',
  });
  film.vertexColors = true;
  const mesh = new T.Mesh(network, film);
  mesh.castShadow = mesh.receiveShadow = true;
  detailAt(mesh, 'high');
  group.add(mesh);

  // Exclude the thin gap between cortical ER and the plasma membrane.
  // Attach the large ribosomal subunit to the cytosolic face of the mesh.
  const pos = network.getAttribute('position'),
    normals = network.getAttribute('normal');
  const rnd = sequence(18403);
  const proteins = new Detail();
  const occupied: T.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(pos, i);
    const n = new T.Vector3().fromBufferAttribute(normals, i);
    if (p.dot(n) > -0.27) continue;
    if (rnd() < 0.11) proteins.bead(p, 0.007 + rnd() * 0.006, rnd() > 0.4 ? '#939ff5' : '#87d7e9');
    if (rnd() > 0.029 || occupied.some((c) => c.distanceToSquared(p) < 0.091 ** 2)) continue;
    const size = 0.019 + 0.008 * rnd();
    docks.setOriented(
      occupied.length,
      p.clone().addScaledVector(n, 0.76 * size),
      n,
      i * 1.96,
      size,
    );
    occupied.push(p);
  }
  docks.update(occupied.length);
  proteins.drawAt(group, 'ultra');
  return group;
}

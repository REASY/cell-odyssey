// Fast block-culled 3D Surface Nets mesher for smooth organic SDF membranes
// (fused branching mitochondria, multi-lobed vacuole). Normals come directly
// from the central-difference SDF gradient so junctions stay glass-smooth.
import * as T from 'three/webgpu';

export interface SdfMeshOptions {
  bounds: readonly [
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
  ];
  pitch: number;
  sdf: (x: number, y: number, z: number) => number;
  color?: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number, number];
}

// Smooth polynomial minimum (Inigo Quilez) for seamless organic membrane fusion.
export function smin(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

// Smooth polynomial maximum for organic beveled subtractive cutaway openings.
export function smax(a: number, b: number, k: number) {
  return -smin(-a, -b, k);
}

// Distance to a 3D tapered capsule segment from A to B with radii rA..rB.
export function sdCapsule(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  rA: number,
  rB: number,
) {
  const bax = bx - ax,
    bay = by - ay,
    baz = bz - az;
  const pax = px - ax,
    pay = py - ay,
    paz = pz - az;
  const lenSq = bax * bax + bay * bay + baz * baz;
  const t = lenSq > 1e-9 ? Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / lenSq)) : 0;
  const dx = pax - bax * t,
    dy = pay - bay * t,
    dz = paz - baz * t;
  return Math.hypot(dx, dy, dz) - (rA + (rB - rA) * t);
}

const edges = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
] as const;

const cornerOffsets = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
] as const;

export function buildSdfMesh({ bounds, pitch, sdf, color }: SdfMeshOptions): T.BufferGeometry {
  const [minX, minY, minZ, maxX, maxY, maxZ] = bounds;
  const nx = Math.ceil((maxX - minX) / pitch) + 2;
  const ny = Math.ceil((maxY - minY) / pitch) + 2;
  const nz = Math.ceil((maxZ - minZ) / pitch) + 2;
  const ox = minX - pitch;
  const oy = minY - pitch;
  const oz = minZ - pitch;

  const strideY = nx;
  const strideZ = nx * ny;
  const values = new Float32Array(nx * ny * nz);
  values.fill(1e6);

  // Coarse 4×4×4 block culling skips empty space (>85% of voxels).
  const B = 4;
  const halfDiag = pitch * B * 0.8660254 + pitch * 1.6;
  const activeBlocks: [number, number, number][] = [];
  for (let bz = 0; bz < nz; bz += B) {
    for (let by = 0; by < ny; by += B) {
      for (let bx = 0; bx < nx; bx += B) {
        const cx = ox + (bx + B * 0.5) * pitch;
        const cy = oy + (by + B * 0.5) * pitch;
        const cz = oz + (bz + B * 0.5) * pitch;
        if (Math.abs(sdf(cx, cy, cz)) <= halfDiag) {
          activeBlocks.push([bx, by, bz]);
        }
      }
    }
  }

  for (const [bx, by, bz] of activeBlocks) {
    const zEnd = Math.min(nz, bz + B + 1);
    const yEnd = Math.min(ny, by + B + 1);
    const xEnd = Math.min(nx, bx + B + 1);
    for (let z = bz; z < zEnd; z++) {
      const wz = oz + z * pitch;
      const zOff = z * strideZ;
      for (let y = by; y < yEnd; y++) {
        const wy = oy + y * pitch;
        const yOff = zOff + y * strideY;
        for (let x = bx; x < xEnd; x++) {
          const idx = yOff + x;
          if (values[idx]! < 1e5) continue;
          values[idx] = sdf(ox + x * pitch, wy, wz);
        }
      }
    }
  }

  const cellToVert = new Int32Array(nx * ny * nz);
  cellToVert.fill(-1);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const cVal = new Float32Array(8);
  const eps = pitch * 0.35;

  for (const [bx, by, bz] of activeBlocks) {
    const zEnd = Math.min(nz - 1, bz + B);
    const yEnd = Math.min(ny - 1, by + B);
    const xEnd = Math.min(nx - 1, bx + B);
    for (let z = bz; z < zEnd; z++) {
      const zOff = z * strideZ;
      for (let y = by; y < yEnd; y++) {
        const yOff = zOff + y * strideY;
        for (let x = bx; x < xEnd; x++) {
          const idx = yOff + x;
          if (cellToVert[idx]! >= 0) continue;
          let mask = 0;
          for (let c = 0; c < 8; c++) {
            const [dx, dy, dz] = cornerOffsets[c]!;
            const v = values[idx + dx + dy * strideY + dz * strideZ]!;
            cVal[c] = v;
            if (v < 0) mask |= 1 << c;
          }
          if (mask === 0 || mask === 255) continue;

          // Surface Nets dual vertex = mean of all zero-crossing edge points in the cell.
          let sx = 0,
            sy = 0,
            sz = 0,
            hits = 0;
          for (const [a, b] of edges) {
            const va = cVal[a]!,
              vb = cVal[b]!;
            if ((va < 0) === (vb < 0)) continue;
            const t = va / (va - vb);
            const [ax, ay, az] = cornerOffsets[a]!;
            const [bx2, by2, bz2] = cornerOffsets[b]!;
            sx += ax + (bx2 - ax) * t;
            sy += ay + (by2 - ay) * t;
            sz += az + (bz2 - az) * t;
            hits++;
          }
          if (!hits) continue;
          const px = ox + (x + sx / hits) * pitch;
          const py = oy + (y + sy / hits) * pitch;
          const pz = oz + (z + sz / hits) * pitch;

          // Smooth analytical central-difference SDF gradient normal.
          const gx = sdf(px + eps, py, pz) - sdf(px - eps, py, pz);
          const gy = sdf(px, py + eps, pz) - sdf(px, py - eps, pz);
          const gz = sdf(px, py, pz + eps) - sdf(px, py, pz - eps);
          const gl = Math.hypot(gx, gy, gz) || 1;
          const nxx = gx / gl,
            nyy = gy / gl,
            nzz = gz / gl;

          cellToVert[idx] = positions.length / 3;
          positions.push(px, py, pz);
          normals.push(nxx, nyy, nzz);
          if (color) {
            const [r, g, b] = color(px, py, pz, nxx, nyy, nzz);
            colors.push(r, g, b);
          }
        }
      }
    }
  }

  // Emit outward-facing quads across every sign-changing grid edge.
  const indices: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) indices.push(a, d, c, a, c, b);
    else indices.push(a, b, c, a, c, d);
  };

  for (const [bx, by, bz] of activeBlocks) {
    const zEnd = Math.min(nz - 1, bz + B);
    const yEnd = Math.min(ny - 1, by + B);
    const xEnd = Math.min(nx - 1, bx + B);
    for (let z = Math.max(1, bz); z < zEnd; z++) {
      const zOff = z * strideZ;
      for (let y = Math.max(1, by); y < yEnd; y++) {
        const yOff = zOff + y * strideY;
        for (let x = Math.max(1, bx); x < xEnd; x++) {
          const idx = yOff + x;
          const v0 = values[idx]!;
          if (v0 > 1e5) continue;
          const inside0 = v0 < 0;

          // Edge along +X -> quad in YZ plane; outward +X when inside0 is true.
          const vx = values[idx + 1]!;
          if (vx < 1e5 && inside0 !== (vx < 0)) {
            quad(
              cellToVert[idx - strideY - strideZ]!,
              cellToVert[idx - strideZ]!,
              cellToVert[idx]!,
              cellToVert[idx - strideY]!,
              !inside0,
            );
          }
          // Edge along +Y -> quad in ZX plane; outward +Y when inside0 is true.
          const vy = values[idx + strideY]!;
          if (vy < 1e5 && inside0 !== (vy < 0)) {
            quad(
              cellToVert[idx - 1 - strideZ]!,
              cellToVert[idx - 1]!,
              cellToVert[idx]!,
              cellToVert[idx - strideZ]!,
              !inside0,
            );
          }
          // Edge along +Z -> quad in XY plane; outward +Z when inside0 is true.
          const vz = values[idx + strideZ]!;
          if (vz < 1e5 && inside0 !== (vz < 0)) {
            quad(
              cellToVert[idx - 1 - strideY]!,
              cellToVert[idx - strideY]!,
              cellToVert[idx]!,
              cellToVert[idx - 1]!,
              !inside0,
            );
          }
        }
      }
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  if (color) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

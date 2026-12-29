import type { Tracer } from '../../public/pkg/vita_wasm.js';

export const FIELD_DT_S = 0.01;
export const STRIDE = 9; // six neighbours, inlet faces, all outer faces, site capacity
export type FieldControls = Readonly<{ transport: boolean; pulse: boolean; processing: boolean }>;
export type Grid = ReturnType<typeof cytosol>;

/** Rust owns the geometry. These copies can only feed the shader or the display. */
export function cytosol(tracer: Tracer) {
  const positions = tracer.positions(),
    mesh = tracer.mesh();
  const count = positions.length / 3;
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > 32 ** 3 ||
    mesh.length !== STRIDE * count
  ) {
    throw new Error('Invalid tracer mesh dimensions');
  }
  const sites = Float32Array.from({ length: count }, (_, i) => mesh[STRIDE * i + 8]!);
  const inlet = Uint8Array.from({ length: count }, (_, i) => mesh[STRIDE * i + 6]!);
  return { count, positions, mesh, sites, inlet };
}

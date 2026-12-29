// Scene coordinates in µm. The Rust field independently owns the physical
// domain. The mask regression test checks every voxel against this projection.
export const motherAxes = [2.55, 2.28, 2.22] as const;
export const nucleusSphere = { center: [-0.73, 0.42, 0.18], radius: 0.79 } as const;
export const vacuoleSphere = { center: [0.87, -0.56, 0.04], radius: 0.78 } as const;
export const gridPitch = 0.16;
export const gridWidth = 32;

const axisLength = Math.hypot(0.86, 0.51);
export const budDirection = [0.86 / axisLength, 0.51 / axisLength, 0] as const;

export function budFrame(radiusFactor: number, separation: number) {
  const radius = motherAxes[1] * radiusFactor;
  const center = 2.42 + 0.75 * radius + separation * (0.25 * radius + 0.35);
  return { radius, center };
}

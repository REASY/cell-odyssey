// Solvent micro-motion has its own illustrative timescale. A seeded Brownian
// bridge closes exactly at the loop seam and can be sampled out of order.
const samples = 96;
const temperatureK = 303;
const viscosityPaS = 0.006;
const spanSeconds = 40e-9;
const boltzmann = 1.380649e-23;
interface Point {
  x: number;
  y: number;
  z: number;
}

export function thermalPath(
  random: () => number,
  radiusNm: number,
  nmPerUnit: number,
  confinement: number,
) {
  if (
    !(radiusNm > 0 && nmPerUnit > 0 && confinement > 0) ||
    !Number.isFinite(radiusNm + nmPerUnit + confinement)
  )
    throw new RangeError('Invalid thermal motion scale');
  const diffusion = (boltzmann * temperatureK) / (6 * Math.PI * viscosityPaS * radiusNm * 1e-9);
  const sigma = (Math.sqrt((2 * diffusion * spanSeconds) / samples) * 1e9) / nmPerUnit;
  const path = new Float32Array(3 * (samples + 1));
  for (let i = 3; i < path.length; i++) {
    const g = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    path[i] = path[i - 3]! + sigma * g;
  }
  for (let i = 1; i <= samples; i++) {
    const j = 3 * i;
    for (let d = 0; d < 3; d++) path[j + d]! -= (path[3 * samples + d]! * i) / samples;
    // Smooth radial confinement keeps each trajectory inside its free
    // volume. The result is a caged visualization, not free diffusion.
    const length = Math.hypot(path[j]!, path[j + 1]!, path[j + 2]!);
    const weight = length === 0 ? 1 : (confinement * Math.tanh(length / confinement)) / length;
    for (let d = 0; d < 3; d++) path[j + d]! *= weight;
  }
  return (phase: number, out: Point) => {
    const f = (phase - Math.floor(phase)) * samples;
    const i = Math.floor(f),
      w = f - i;
    out.x = path[3 * i]! * (1 - w) + path[3 * i + 3]! * w;
    out.y = path[3 * i + 1]! * (1 - w) + path[3 * i + 4]! * w;
    out.z = path[3 * i + 2]! * (1 - w) + path[3 * i + 5]! * w;
  };
}

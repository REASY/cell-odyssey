import * as T from 'three/webgpu';
import { attribute, color, float, mix, uv, vec2, vec3 } from 'three/tsl';
import { sequence } from './detail';
import { gridPitch } from './geometry';
import type { FieldSnapshot } from './field';
import type { Channel } from './volume';

type Species = Exclude<Channel, 'mixed'>;

// A mark samples a voxel, not a molecule. Stable thresholds let the cloud
// fill and thin smoothly as the solver changes the local concentration.
function cloud(count: number, species: Species, tint: string) {
  const points = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  points.setUsage(T.DynamicDrawUsage);
  const plane = new T.PlaneGeometry();
  plane.setAttribute('samplePoint', points);
  const point = attribute('samplePoint', 'vec4');
  const material = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  material.positionNode = point.xyz;
  material.scaleNode = vec2(point.w);
  const p = uv().sub(0.5).mul(2);
  const r = species === 'product' ? p.x.abs().add(p.y.abs()) : p.length();
  const halo = float(1).sub(r.smoothstep(0.27, 1)).pow(2);
  const rim = float(1).sub(r.smoothstep(0.38, 0.52));
  const shine = float(1).sub(r.smoothstep(0.05, 0.33));
  const centre = species === 'bound' ? r.smoothstep(0.13, 0.25) : float(1);
  material.colorNode = mix(color(tint).mul(1.45), vec3(1.65), shine.mul(0.54)).mul(centre);
  material.opacityNode = rim.mul(0.86).add(halo.mul(0.35)).min(1);
  const mesh = new T.InstancedMesh(plane, material, count);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.renderOrder = species === 'bound' ? 9 : species === 'product' ? 8 : 7;
  return { mesh, points };
}

export function tracerMarks(initial: FieldSnapshot) {
  const root = new T.Group();
  const n = initial.sites.length;
  const random = sequence(491);
  const layers = [
    { species: 'substrate', tint: '#00edce', gain: 0.09, size: 0.087 },
    { species: 'bound', tint: '#ff9609', gain: 0.2, size: 0.128 },
    { species: 'product', tint: '#903aff', gain: 0.58, size: 0.138 },
  ] as const;
  const draw = layers.map(({ species, tint, gain, size }) => {
    const fixed = species === 'bound';
    const indices = Uint32Array.from({ length: n }, (_, i) => i).filter(
      (i) => !fixed || initial.sites[i]! > 0,
    );
    const { mesh, points } = cloud(indices.length, species, tint);
    root.add(mesh);
    const offsets = Float32Array.from({ length: indices.length * 4 }, random);
    return (state: FieldSnapshot, channel: Channel) => {
      mesh.visible = channel === 'mixed' || channel === species;
      if (!mesh.visible) return;
      const values = state[species];
      const xyz = state.positions;
      const phase = state.timeS * (species === 'product' ? 5 : 7);
      const offset = (i: number, k: number, axis: number) => {
        const seed = offsets[k + axis + 1]!;
        // The entire displacement stays within the sampled voxel. Pausing,
        // filtering and replaying a frame leave these positions unchanged.
        const drift = fixed ? 0 : 0.16 * Math.sin(phase * (0.8 + seed) + seed * 40);
        return xyz[3 * i + axis]! + gridPitch * ((seed - 0.5) * 0.64 + drift);
      };
      let count = 0;
      for (let j = 0; j < indices.length; j++) {
        const i = indices[j]!;
        const k = 4 * j;
        const weight = (gain * values[i]! - offsets[k]!) * 9;
        if (weight <= 0) continue;
        points.setXYZW(
          count++,
          offset(i, k, 0),
          offset(i, k, 1),
          offset(i, k, 2),
          size * Math.min(1, weight),
        );
      }
      mesh.count = count;
      points.clearUpdateRanges();
      if (count) {
        points.addUpdateRange(0, count * 4);
        points.needsUpdate = true;
      }
    };
  });
  return {
    root,
    paint(state: FieldSnapshot, channel: Channel) {
      for (const update of draw) update(state, channel);
    },
  };
}

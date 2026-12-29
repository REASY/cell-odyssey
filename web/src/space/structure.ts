import type { Camera, Object3D } from 'three/webgpu';
import type { Quality } from './resolution';

// Layer 0 holds the interactive scene. Layer 1 holds other non-pickable
// details. These additional layers survive cloning into the growing bud.
const layers = { high: 2, ultra: 3 };
export type DetailLevel = keyof typeof layers;

// Assign only completed artwork. Keep the owning organelle, its animation
// and the user's visibility settings independent of the selected preset.
export function detailAt(root: Object3D, minimum: DetailLevel) {
  root.traverse((node) => node.layers.set(layers[minimum]));
}

export function showStructure(camera: Camera, quality: Quality) {
  camera.layers.disable(layers.high);
  camera.layers.disable(layers.ultra);
  if (quality !== 'eco') camera.layers.enable(layers.high);
  if (quality === 'ultra') camera.layers.enable(layers.ultra);
}

// Shading and optional geometry use the same mask for live and tiled frames.
export function showsDetail(camera: Camera, level: DetailLevel) {
  return camera.layers.isEnabled(layers[level]);
}

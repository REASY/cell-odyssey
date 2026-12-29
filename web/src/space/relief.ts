import * as T from 'three/webgpu';
import { fwidth, normalView, positionView, texture3D } from 'three/tsl';

// A periodic volume of overlapping, rounded domains. Store the surface
// gradient alongside the height so a curved membrane needs just one lookup
// and no UV seams. Distances here are texels, independent of scene units.
function packedDomains() {
  const size = 64;
  const data = new Uint8Array(size ** 3 * 4);
  let seed = 73891;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const wrap = (i: number) => (i + size) % size;
  for (let i = 0; i < 850; i++) {
    const x = random() * size,
      y = random() * size,
      z = random() * size;
    const r = 3.2 + 2.6 * random();
    for (let k = Math.ceil(z - r); k <= z + r; k++) {
      for (let j = Math.ceil(y - r); j <= y + r; j++) {
        for (let l = Math.ceil(x - r); l <= x + r; l++) {
          const a = (l - x) / r,
            b = (j - y) / r,
            c = (k - z) / r;
          const h = 1 - a * a - b * b - c * c;
          if (h <= 0) continue;
          const offset = 4 * (wrap(l) + size * (wrap(j) + size * wrap(k)));
          const height = Math.round(255 * h);
          if (height <= data[offset + 3]!) continue;
          data[offset] = 128 + 127 * a;
          data[offset + 1] = 128 + 127 * b;
          data[offset + 2] = 128 + 127 * c;
          data[offset + 3] = height;
        }
      }
    }
  }
  const texture = new T.Data3DTexture(data, size, size, size);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = T.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}
const domains = packedDomains();

export function surfaceRelief(point: T.Node<'vec3'>) {
  const packed = texture3D(domains, point);
  // Fade at grazing angles and before a domain shrinks below two pixels.
  const resolved = fwidth(point).length().smoothstep(0.018, 0.066).oneMinus();
  const gradient = packed.rgb.sub(0.5).mul(packed.a.smoothstep(0, 0.25)).mul(resolved);
  // Transport the local gradient to the screen tangent frame. The same
  // relief turns with each instance, including rotating protein subunits.
  const dx = positionView.dFdx().normalize();
  const dy = positionView.dFdy().normalize();
  const tilt = dx
    .mul(gradient.dot(point.dFdx().normalize()))
    .add(dy.mul(gradient.dot(point.dFdy().normalize())));
  const slope = tilt.sub(normalView.mul(tilt.dot(normalView)));
  return { slope, height: packed.a.sub(0.42).mul(resolved) };
}

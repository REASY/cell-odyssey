import type * as T from 'three/webgpu';
import { float, perspectiveDepthToViewZ, screenSize, textureSize, uv, vec2, vec4 } from 'three/tsl';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';

// One bounce in linear light. Only Ultra binds this pass. The packed colour
// attachment is optional on WebGPU, so retain GTAO on devices without it.
export function indirectLight(
  renderer: T.WebGPURenderer,
  capture: T.PassNode,
  camera: T.PerspectiveCamera,
  radius: number,
) {
  if (!('isWebGPUBackend' in renderer.backend) || !renderer.hasFeature('rg11b10ufloat-renderable'))
    return undefined;
  const depth = capture.getTextureNode('depth');
  // @ts-expect-error Three reconstructs normals from depth when passed null.
  const light = ssgi(capture.getTextureNode('output'), depth, null, camera);
  light.useTemporalFiltering = false;
  light.useScreenSpaceSampling.value = false;
  light.sliceCount.value = 3;
  light.stepCount.value = 8;
  light.thickness.value = radius * 0.22;
  light.giIntensity.value = 1.65;
  light.backfaceLighting.value = 0.18;
  const ao = light.getAONode();
  const bounce = light.getGINode();

  return {
    ao,
    update(focus: number) {
      // Trace indirect light on a coarser grid for playback, but use
      // a ray set for every pixel of the off-axis PNG tiles.
      light.resolutionScale = camera.view?.enabled ? 1 : 0.5;
      // SSGI uses the nominal vertical FOV and half the focal length.
      // A tile narrows the frustum without changing camera.fov.
      const focal = (renderer.domElement.height * camera.projectionMatrix.elements[5]!) / 2;
      const span = camera.view?.enabled ? camera.view.height / camera.view.fullHeight : 1;
      light.radius.value = (2 * Math.min(radius, (156 * focus) / focal)) / span;
    },
    shade(direct: T.Node<'vec3'>, visibility?: T.Node<'float'>) {
      const z = capture.getViewZNode().toVar();
      const size = vec2(textureSize(ao, 0)).toVar();
      const position = uv().mul(size).toVar();
      const center = position.floor().add(0.5).toVar();
      const sum = vec4(0).toVar();
      const weight = float(0).toVar();
      // A spatial filter keeps scrubbing, paused renders and still tiles
      // independent of history. Do not blur shadows across a depth step.
      for (let y = -1; y <= 1; y++) {
        for (let x = -1; x <= 1; x++) {
          const tap = center.add(vec2(x, y));
          const point = tap.div(size);
          // Match SSGINode's nearest-depth choice in each 2×2 block.
          // Interpolating before this test leaks sky colour across edges.
          const g = depth.gather().sample(point).toVar();
          const nearest = g.x.min(g.y).min(g.z.min(g.w));
          const d = size.x.lessThan(screenSize.x).select(nearest, depth.sample(point).r);
          const range = perspectiveDepthToViewZ(d, camera.near, camera.far);
          const kernel = tap.sub(position).abs().negate().add(2);
          const w = range
            .sub(z)
            .abs()
            .smoothstep(radius * 0.006, radius * 0.09)
            .oneMinus()
            .mul(kernel.x.mul(kernel.y));
          sum.addAssign(vec4(bounce.sample(point).rgb, ao.sample(point).r).mul(w));
          weight.addAssign(w);
        }
      }
      const filtered = weight
        .greaterThan(0)
        .select(sum.div(weight.max(1e-5)), vec4(0, 0, 0, 1))
        .toVar();
      const contact = filtered.a.clamp(0, 1).pow(2.15).mul(0.84).add(0.16);
      const reflected = filtered.rgb.min(1.4).mul(direct.clamp(0, 1).sqrt().add(0.12));
      // Cinema already has high-resolution contact visibility. Reuse it and
      // add restrained bounce instead of attenuating the same crevices twice.
      const shaded = visibility
        ? direct.mul(visibility).add(reflected.mul(0.3))
        : direct.mul(contact).add(reflected);
      return z.greaterThan(0.5 - camera.far).select(shaded, direct);
    },
    dispose: () => light.dispose(),
  };
}

import { handheld } from '../space/resolution';
import * as T from 'three/webgpu';
import { indirectLight } from '../space/indirect';
import { showsDetail } from '../space/structure';
import {
  Fn,
  If,
  float,
  mix,
  pass,
  perspectiveDepthToViewZ,
  screenSize,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  screenCoordinate,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';

// A depth-weighted aperture keeps the far side of the membrane from bleeding
// across the focused rim. Use a smaller kernel on the fallback renderer.
export function lens(
  renderer: T.WebGPURenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  region: T.Vector4,
) {
  const tile = uniform(region);
  renderer.frameAutoUpdate = false;
  const gpu = 'isWebGPUBackend' in renderer.backend;
  const capture = pass(scene, camera, {
    type:
      gpu || renderer.hasFeature('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    samples: 0,
  });
  const rgb = capture.getTextureNode('output');
  const depth = capture.getTextureNode('depth');
  const focus = uniform(16);
  // @ts-expect-error Three supports reconstructing the normals from depth.
  const contact = gpu ? ao(depth, null, camera) : undefined;
  if (contact) {
    contact.resolutionScale = handheld ? 0.5 : 1;
    contact.radius.value = 0.38;
    contact.thickness.value = 0.58;
    contact.samples.value = handheld ? 6 : 16;
  }
  const glow = gpu ? bloom(rgb, 0.25, 0.5, 0.73) : undefined;
  const indirect = handheld ? undefined : indirectLight(renderer, capture, camera, 0.78);
  const film = (illumination?: typeof indirect) =>
    new T.RenderPipeline(
      renderer,
      Fn(() => {
        const taps = handheld ? 5 : illumination ? 36 : gpu ? 18 : 9;
        const z = capture.getViewZNode().negate().toVar();
        const diff = z.sub(focus).toVar();
        const coc = z
          .lessThan(camera.far - 0.5)
          .select(diff.abs().sub(1.4).max(0).div(z.max(1)).smoothstep(0, 0.36), 0.64);
        const radius = coc.mul(screenSize.y.mul(gpu ? 0.012 : 0.008).min(18)).add(0.52);
        const step = vec2(radius).div(screenSize).toVar();
        const sum = vec4(rgb.rgb, 1).toVar();
        // Skip the aperture gather on the in-focus subject. Explicit LOD
        // keeps texture reads valid in non-uniform fragment control flow.
        If(coc.greaterThan(0.035), () => {
          for (let i = 0; i < taps; i++) {
            const angle = i * 2.39996323;
            const r = Math.sqrt((i + 0.5) / taps);
            const offset = uv().add(step.mul(vec2(Math.cos(angle) * r, Math.sin(angle) * r)));
            const sampleZ = perspectiveDepthToViewZ(
              depth.sample(offset).level(float(0)).r,
              camera.near,
              camera.far,
            ).negate();
            const weight = diff
              .greaterThan(0)
              .select(sampleZ.sub(focus).smoothstep(-0.5, 2.25), float(1));
            sum.addAssign(vec4(rgb.sample(offset).level(float(0)).rgb, 1).mul(weight));
          }
        });
        const occlusion = contact ? contact.getTextureNode().r.clamp(0, 1) : float(1);
        const visibility = occlusion.pow(1.22).mul(0.68).add(0.32);
        const image = mix(rgb.rgb, sum.rgb.div(sum.a), coc.mul(0.85).add(0.13)).max(0).toVar();
        const focused = illumination
          ? illumination.shade(image, visibility)
          : image.mul(visibility);
        const shaded = mix(focused, image, coc);
        const light = shaded
          .add(glow?.rgb ?? vec3(0))
          .max(0)
          .toVar();
        const center = uv().mul(tile.zw).add(tile.xy).sub(0.5);
        const vignette = float(1).sub(center.dot(center).mul(1.28)).max(0.44);
        const y = light.dot(vec3(0.2126, 0.7152, 0.0722));
        const exposed = mix(vec3(y), light, 1.08)
          .max(0)
          .mul(vignette)
          .mul(y.div(y.add(0.095)).mul(0.92).add(0.39));
        const peak = exposed.r.max(exposed.g).max(exposed.b).max(0.0001);
        const shoulder = peak.sub(0.65).max(0);
        const compressed = peak.min(0.65).add(shoulder.mul(0.35).div(shoulder.add(0.35)));
        const mapped = mix(
          exposed.mul(compressed.div(peak)),
          vec3(compressed),
          shoulder.div(shoulder.add(6)).mul(0.64),
        );
        const grain = screenCoordinate.xy
          .add(tile.xy.mul(screenSize).div(tile.zw))
          .dot(vec2(0.06711056, 0.00583715))
          .fract()
          .mul(52.982)
          .fract()
          .sub(0.5);
        return vec4(mapped.add(grain.mul(0.0017)).max(0), 1);
      })(),
    );
  const pipeline = film();
  const ultra = indirect && film(indirect);
  return {
    render(range: number) {
      renderer.updateFrame(0);
      if (contact) {
        const focalPixels = (renderer.domElement.height * camera.projectionMatrix.elements[5]!) / 2;
        contact.radius.value = camera.view?.enabled
          ? Math.min(0.38, (200 * range) / focalPixels)
          : 0.38;
      }
      focus.value = range;
      if (ultra && showsDetail(camera, 'ultra')) {
        indirect?.update(range);
        ultra.render();
      } else pipeline.render();
    },
    dispose() {
      pipeline.dispose();
      ultra?.dispose();
      indirect?.dispose();
      contact?.dispose();
      glow?.dispose();
      capture.dispose();
    },
  };
}

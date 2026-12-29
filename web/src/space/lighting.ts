import { handheld } from './resolution';
import * as T from 'three/webgpu';
import { indirectLight } from './indirect';
import { showsDetail } from './structure';
import {
  Fn,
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
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';

const luminance = vec3(0.2126, 0.7152, 0.0722);

// Neutral biological filmic response inspired by Khronos PBR Neutral & AgX:
// deep velvety abyssal blacks, jewel-tone saturation and smooth specular roll-off.
function printResponse(light: T.Node<'vec3'>, coordinate: T.Node<'vec2'>) {
  const y = light.dot(luminance);
  const toe = float(0.135).add(y.mul(0.865).div(y.add(0.072)));
  const color = mix(vec3(y), light, 1.12).max(0);
  const exposed = color.mul(toe).mul(1.46).toVar();
  const peak = exposed.r.max(exposed.g).max(exposed.b).max(1e-6).toVar();
  const knee = float(0.68);
  const excess = peak.sub(knee).max(0);
  const target = peak
    .min(knee)
    .add(excess.mul(0.32).div(excess.add(0.32)))
    .toVar();
  const lost = peak.sub(target).max(0);
  const neutral = lost.mul(0.46).div(lost.add(2.45));
  const mapped = mix(exposed.mul(target.div(peak)), vec3(target), neutral);

  // Subtle darkfield optical lens vignette frames the glowing specimen.
  const centered = coordinate.sub(0.5).mul(vec2(1.04, 1.0));
  const vig = float(1.0).sub(centered.dot(centered).mul(0.64)).clamp(0.68, 1.0);
  return mapped.mul(vig);
}

// Keep the same optical radius on a smaller Vogel disc sample set.
const taps = handheld ? 5 : 16;
const bokehTaps = Array.from({ length: taps }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / taps);
  const theta = i * 2.399963229728653;
  return [r * Math.cos(theta), r * Math.sin(theta), r < 0.62 ? 1.0 : 0.72] as const;
});

function specimenPass(
  capture: T.PassNode,
  camera: T.PerspectiveCamera,
  focus: T.Node<'float'>,
  fieldHeight: T.Node<'float'>,
  occlusion?: T.TextureNode,
) {
  const rgb = capture.getTextureNode('output');
  const depth = capture.getTextureNode('depth');
  const z = capture.getViewZNode().negate().toVar();
  const foreground = z.lessThan(camera.far - 0.5);
  const delta = foreground.select(z.sub(focus), 0).toVar();

  // Keep the full depth of a small organelle in the sharp region. Scale
  // the circle of confusion against the complete frame, including tiles.
  const relative = delta.div(z.max(1.64));
  const blur = relative
    .smoothstep(0.054, 0.195)
    .add(relative.negate().smoothstep(0.078, 0.23).mul(0.84))
    .toVar();
  const sharpRadius = fieldHeight.mul(0.0013).clamp(1.2, 3.2);
  const radius = mix(sharpRadius, fieldHeight.mul(0.0062).clamp(3.8, 11.5), blur);
  const step = vec2(radius).div(screenSize).toVar();
  const thickness = blur.mul(0.18).add(0.072);

  const visibility = (aoVal: T.Node<'float'>) =>
    mix(float(0.105), float(1), aoVal.clamp(0, 1).pow(2.3));
  const core = (occlusion ? rgb.rgb.mul(visibility(occlusion.r)) : rgb.rgb).toVar();
  const sum = vec4(core, 1).toVar();
  for (const [x, y, ringWeight] of bokehTaps) {
    const point = uv().add(step.mul(vec2(x, y)));
    const range = perspectiveDepthToViewZ(depth.sample(point).r, camera.near, camera.far).negate();
    const reject = range.sub(z).abs().div(thickness).smoothstep(0.32, 1.65);
    const distant = range.sub(focus).smoothstep(0.06, 0.42);
    const fill = delta.greaterThan(0).select(distant, range.greaterThan(z).select(0.84, 0.22));
    const weight = mix(reject.oneMinus(), float(1), fill.mul(blur)).mul(ringWeight);
    const sample = rgb.sample(point).rgb;
    const lit = occlusion ? sample.mul(visibility(occlusion.sample(point).r)) : sample;
    sum.addAssign(vec4(lit, 1).mul(weight));
  }
  // Recover relief from the same depth-rejected samples used by the
  // lens. Bound local contrast in the shadows and preserve hue at glints.
  const mean = sum.rgb.div(sum.a).toVar();
  const y = core.dot(luminance);
  const local = y.sub(mean.dot(luminance)).div(y.add(0.08)).clamp(-0.4, 0.52);
  const etched = core.mul(local.mul(0.48).add(1));
  const softened = mix(etched, mean, blur.mul(0.94));

  // Subtle Beer-Lambert aqueous optical absorption in the deepest cell cavity.
  const path = delta.sub(0.075).clamp(0, 3);
  const transmission = vec3(-0.82, -0.54, -0.31).mul(path).exp();
  return mix(vec3(0.002, 0.01, 0.026), softened, transmission);
}

export function microscopy(
  renderer: T.WebGPURenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  region: T.Vector4,
) {
  // Vignetting and lateral dispersion belong to the full optical field.
  const window = uniform(region);
  const coordinate = uv().mul(window.zw).add(window.xy);
  // Each tile needs fresh pass, AO and bloom targets in the same browser frame.
  renderer.frameAutoUpdate = false;
  const capture = pass(scene, camera, { type: T.HalfFloatType });
  const rgb = capture.getTextureNode('output');
  const depth = capture.getTextureNode('depth');
  // @ts-expect-error @types/three 0.188 omits the documented null normal input.
  const contact = ao(depth, null, camera);
  contact.resolutionScale = handheld ? 0.5 : 1;
  contact.radius.value = 0.22;
  contact.thickness.value = 0.38;
  contact.samples.value = handheld ? 6 : 16;
  const ambient = contact.getTextureNode().r.clamp(0, 1);
  const haze = bloom(rgb, 0.28, 0.42, 0.68);
  const focus = uniform(10);
  const fieldHeight = uniform(1);

  // Full-color darkfield/immersion specimen pipeline with subtle peripheral
  // microscope-objective chromatic dispersion (zero blur at center).
  const indirect = handheld ? undefined : indirectLight(renderer, capture, camera, 0.31);
  const film = (illumination?: typeof indirect) =>
    new T.RenderPipeline(
      renderer,
      Fn(() => {
        const image = specimenPass(
          capture,
          camera,
          focus,
          fieldHeight,
          illumination ? undefined : contact.getTextureNode(),
        )
          .max(0)
          .toVar();
        const specimen = illumination ? illumination.shade(image).toVar() : image;
        const visibility = illumination ? illumination.ao.r : ambient;
        const radial = coordinate.sub(0.5);
        const distSq = radial.dot(radial);
        const shift = radial.mul(distSq.mul(0.0018)).div(window.zw);
        const caR = rgb
          .sample(uv().add(shift))
          .r.mul(mix(float(0.15), float(1), visibility.pow(1.65)));
        const caB = rgb
          .sample(uv().sub(shift))
          .b.mul(mix(float(0.15), float(1), visibility.pow(1.65)));
        const dispBlend = distSq.smoothstep(0.06, 0.34).mul(0.32);
        const dispersed = vec3(
          mix(specimen.r, caR, dispBlend),
          specimen.g,
          mix(specimen.b, caB, dispBlend),
        );
        const bright = dispersed.dot(luminance).smoothstep(0.54, 0.78);
        const direct = dispersed.mul(bright.mul(-0.08).add(1));
        const light = direct.add(haze.rgb.max(0));
        return vec4(printResponse(light, coordinate), 1);
      })(),
    );
  const illustration = film();
  const ultra = indirect && film(indirect);

  // Confocal / lattice light-sheet fluorescence pipeline.
  const spectral = new T.RenderPipeline(renderer);
  const signal = rgb.rgb
    .mul(mix(float(0.14), float(1), ambient.pow(1.6)))
    .add(haze.rgb.max(0).pow(1.16));
  spectral.outputNode = vec4(signal.mul(1.38).div(signal.mul(0.56).add(1)).max(0).pow(1.18), 1);

  // Pure monochrome Field-Emission SEM pipeline.
  const electron = new T.RenderPipeline(renderer);
  electron.outputNode = Fn(() => {
    const raw = rgb.rgb.dot(luminance).mul(mix(float(0.14), float(1.0), ambient.pow(1.85)));
    const mapped = raw.pow(1.12).mul(1.26).div(raw.mul(0.34).add(1.0)).clamp(0, 1);
    const centered = coordinate.sub(0.5);
    const vig = float(1.0).sub(centered.dot(centered).mul(0.24)).clamp(0.86, 1.0);
    return vec4(vec3(mapped.mul(vig)), 1);
  })();

  return {
    render(distance: number, anatomy: boolean, sem: boolean, stained = false) {
      renderer.updateFrame(0);
      const color = anatomy && !stained;
      fieldHeight.value = renderer.domElement.height / region.w;
      focus.value = distance - T.MathUtils.smoothstep(distance, 2.1, 6.9) * 0.68;
      // Keep contact shadows within the guard band at the focal plane.
      // Occluders outside the rendered tile cannot contribute to GTAO.
      const focalPixels = (renderer.domElement.height * camera.projectionMatrix.elements[5]!) / 2;
      contact.radius.value = camera.view?.enabled
        ? Math.min(0.22, (200 * focus.value) / focalPixels)
        : 0.22;
      haze.strength.value = color ? 0.14 + 0.14 * T.MathUtils.smoothstep(distance, 1, 4) : 0.5;
      haze.radius.value = color ? 0.66 : 0.56;
      haze.threshold.value = color ? 0.5 : 0.42;
      haze.smoothWidth.value = color ? 0.26 : 0.04;
      if (sem) electron.render();
      else if (!color) spectral.render();
      else if (ultra && showsDetail(camera, 'ultra')) {
        indirect?.update(focus.value);
        ultra.render();
      } else illustration.render();
    },
    dispose() {
      capture.dispose();
      contact.dispose();
      haze.dispose();
      illustration.dispose();
      ultra?.dispose();
      indirect?.dispose();
      spectral.dispose();
      electron.dispose();
    },
  };
}

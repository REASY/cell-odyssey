// Physically-based biomolecular optics in µm: darkfield HDR studio IBL,
// raymarched solid 3D thick cell-wall cutaway, subtle thermal membrane breathing,
// subsurface translucency, refractive liquid-glass membranes, FE-SEM & confocal stains.
import { previewOnly } from './resolution';
import { surfaceRelief } from './relief';
import { budDirection, motherAxes } from './geometry';
import { parts, type Part } from './catalog';
import * as T from 'three/webgpu';
import {
  Fn,
  atan,
  If,
  output,
  vec4,
  uv,
  uniform,
  color,
  float,
  materialColor,
  materialEmissive,
  materialOpacity,
  mix,
  normalView,
  normalLocal,
  positionLocal,
  positionViewDirection,
  screenCoordinate,
  cameraViewMatrix,
  attribute,
  vec2,
  positionWorld,
  cameraPosition,
  texture3D,
  vec3,
  frontFacing,
} from 'three/tsl';

// Shared optical state updated once per frame by View.draw().
export const cutPlaneState = {
  active: uniform(0),
  plane: uniform(new T.Vector4(0, 0, 1, 0)),
  livingTime: uniform(0),
};

function makeGrain() {
  const size = 32;
  const data = new Uint8Array(4 * size ** 3);
  let seed = 7911;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const t = new T.Data3DTexture(data, size, size, size);
  t.minFilter = t.magFilter = T.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
const grain = makeGrain();

export function surfaceNoise(point: T.Node<'vec3'>) {
  return texture3D(grain, point);
}

// Procedural HDR darkfield studio-microscopy IBL dome cached automatically by
// Three.js per renderer (identical wet clearcoat reflections on WebGPU & WebGL 2).
export function microscopyEnvironment() {
  const width = 256;
  const height = 128;
  const data = new Uint16Array(width * height * 4);
  const toHalf = T.DataUtils.toHalfFloat;

  const keyDir = new T.Vector3(-0.58, 0.72, 0.38).normalize();
  const rimDir = new T.Vector3(0.7, -0.25, -0.66).normalize();
  const fillDir = new T.Vector3(0.42, 0.56, 0.71).normalize();
  const underDir = new T.Vector3(-0.18, -0.84, 0.51).normalize();
  const dir = new T.Vector3();

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = u * Math.PI * 2;
      dir.set(-Math.cos(theta) * sinPhi, cosPhi, Math.sin(theta) * sinPhi);

      // Deep darkfield optical abyss base.
      const horizon = Math.exp(-Math.pow((dir.y - 0.1) * 3.0, 2));
      let r = 0.012 + 0.02 * horizon;
      let g = 0.024 + 0.048 * horizon;
      let b = 0.048 + 0.088 * horizon;

      // Overhead darkfield ring condenser for crisp wet-membrane specular arcs.
      const ringDist = Math.abs(dir.y - 0.84);
      const condenser =
        Math.exp(-(ringDist * ringDist) / 0.0038) * (0.62 + 0.38 * Math.max(0, dir.z));
      r += 1.25 * condenser;
      g += 1.72 * condenser;
      b += 1.95 * condenser;

      // Upper-left warm key softbox.
      const dKey = Math.max(0, dir.dot(keyDir));
      const keyCore = Math.pow(dKey, 20) * 3.8 + Math.pow(dKey, 4.5) * 0.46;
      r += 1.0 * keyCore;
      g += 0.89 * keyCore;
      b += 0.76 * keyCore;

      // Crisp aqua-sapphire rear rim strip.
      const dRim = Math.max(0, dir.dot(rimDir));
      const rimStrip = Math.pow(dRim, 16) * 2.4 + Math.pow(dRim, 4) * 0.32;
      r += 0.18 * rimStrip;
      g += 0.92 * rimStrip;
      b += 1.08 * rimStrip;

      // Front-right studio glass highlight strip.
      const dFill = Math.max(0, dir.dot(fillDir));
      const fillCard = Math.pow(dFill, 30) * 1.55 + Math.pow(dFill, 5) * 0.16;
      r += 0.68 * fillCard;
      g += 0.92 * fillCard;
      b += 1.02 * fillCard;

      // Subtle warm-amber lower reflection bounce.
      const dUnder = Math.max(0, dir.dot(underDir));
      const underBounce = Math.pow(dUnder, 6) * 0.3;
      r += 0.58 * underBounce;
      g += 0.28 * underBounce;
      b += 0.36 * underBounce;

      const idx = (y * width + x) * 4;
      data[idx] = toHalf(r);
      data[idx + 1] = toHalf(g);
      data[idx + 2] = toHalf(b);
      data[idx + 3] = toHalf(1);
    }
  }

  const tex = new T.DataTexture(data, width, height, T.RGBAFormat, T.HalfFloatType);
  tex.mapping = T.EquirectangularReflectionMapping;
  tex.colorSpace = T.LinearSRGBColorSpace;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const key = vec3(-0.56, 0.72, 0.41).normalize();
const under = vec3(0.75, -0.65, 0.2).normalize();
const facing = (normal: T.Node<'vec3'>) => normal.dot(positionViewDirection).abs().clamp(0, 1);

// Authentic Field-Emission SEM (Everhart-Thornley secondary electron detector).
// Strictly monochrome vec3(value) for crisp zero-chroma electron imaging.
export function electronSurface() {
  const mat = new T.MeshBasicNodeMaterial({ fog: false });
  const p = positionLocal;
  const warp = texture3D(grain, p.mul(0.24));
  const broad = texture3D(grain, p.mul(0.145).add(warp.rgb.mul(0.05)));
  const mid = texture3D(grain, p.mul(0.62).add(broad.rgb.mul(0.095)));
  const fine = texture3D(grain, p.mul(1.95).add(mid.rgb.mul(0.072)));
  const fibrils = texture3D(grain, p.mul(5.8).add(fine.rgb.mul(0.085)));
  const micro = texture3D(grain, p.mul(13.5).add(fibrils.rgb.mul(0.03)));

  const n = normalView
    .add(mid.rgb.sub(0.5).mul(0.12))
    .add(fine.rgb.sub(0.5).mul(0.25))
    .add(fibrils.rgb.sub(0.5).mul(0.32))
    .add(micro.rgb.sub(0.5).mul(0.16))
    .normalize();

  const collector = n.dot(vec3(-0.78, 0.66, 0.28).normalize());
  const direct = collector.mul(0.5).add(0.5).clamp(0, 1).pow(2.05);
  const graze = n
    .dot(vec3(0.68, -0.52, 0.48).normalize())
    .max(0)
    .pow(3.2)
    .mul(0.12);
  const nv = facing(n);
  const seEdge = nv.oneMinus().pow(2.45);
  const rimHalo = facing(normalView).oneMinus().pow(3.8);

  const strand = fibrils.r
    .mul(6.8)
    .add(fine.g.mul(4.1))
    .add(mid.b.mul(4.8))
    .sin()
    .abs()
    .oneMinus()
    .pow(2.8);
  const pores = fine.r.smoothstep(0.6, 0.92).mul(mid.a).mul(0.36);
  const asperities = fibrils.g.smoothstep(0.7, 0.93).mul(micro.a).mul(0.64);

  const topo = broad.g
    .mul(0.15)
    .add(mid.r.mul(0.2))
    .add(fine.b.mul(0.28))
    .add(fibrils.r.mul(0.34))
    .add(micro.a.mul(0.28))
    .add(strand.mul(0.18))
    .add(0.16)
    .sub(pores)
    .max(0.04);

  const shot = screenCoordinate.xy.dot(vec2(0.06711056, 0.00583715)).fract().mul(52.982).fract();
  const baseSignal = direct
    .mul(0.36)
    .add(graze)
    .add(0.022)
    .mul(topo.add(asperities.mul(0.85)))
    .mul(seEdge.mul(1.42).add(1))
    .add(rimHalo.mul(0.14).mul(topo));

  const value = baseSignal.mul(shot.mul(0.18).add(0.91)).clamp(0, 1.35);
  mat.colorNode = vec3(value);
  return mat;
}

// Refractive molten-honey neutral-lipid droplet with deep cognac core,
// crisp Snell internal caustic crescent and glossy monolayer clearcoat.
export function oil(sectioned = false) {
  const mat = new T.MeshSSSNodeMaterial({
    color: '#b8540b',
    roughness: 0.13,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    ior: 1.48,
    iridescence: 0.16,
    iridescenceIOR: 1.44,
    side: T.DoubleSide,
  });

  const p = positionWorld;
  const swirl = texture3D(grain, p.mul(0.64));
  const detail = texture3D(grain, p.mul(5.2).add(swirl.rgb.mul(0.08)));
  const n = normalView
    .add(swirl.rgb.sub(0.5).mul(0.05))
    .add(detail.rgb.sub(0.5).mul(0.04))
    .normalize();

  const face = facing(n);
  const edge = face.oneMinus();
  const reflected = n.dot(key).max(0);
  const caustic = n.dot(under).max(0).pow(3.8).mul(edge.mul(3.4).add(0.28));
  const coreDepth = face.pow(1.25);
  const monolayerDomain = detail.b.mul(swirl.r).smoothstep(0.42, 0.82);

  const albedo = mix(color('#db7214'), color('#610904'), coreDepth.mul(0.79)).mul(
    swirl.g.mul(0.58).add(0.64),
  );
  mat.colorNode = sectioned ? albedo.mul(attribute('color', 'vec3')) : albedo;
  mat.normalNode = n;
  mat.roughnessNode = float(0.09).add(monolayerDomain.mul(0.16));

  mat.thicknessColorNode = color('#d9680c');
  mat.thicknessDistortionNode = float(0.42);
  mat.thicknessAmbientNode = float(0.025);
  mat.thicknessPowerNode = float(3.4);
  mat.thicknessScaleNode = float(0.5);
  mat.thicknessAttenuationNode = float(0.22);

  const cutDist = positionWorld.dot(cutPlaneState.plane.xyz).add(cutPlaneState.plane.w).abs();
  const cutEdge = cutPlaneState.active.mul(cutDist.smoothstep(0.04, 0.0));

  mat.emissiveNode = color('#ff971a')
    .mul(caustic.mul(1.85).add(edge.pow(2.5).mul(0.47)).add(swirl.b.mul(0.13)))
    .add(
      color('#ffefae').mul(
        n
          .dot(vec3(-0.4, 0.52, 0.75))
          .max(0)
          .pow(68)
          .mul(1.5),
      ),
    )
    .add(color('#ffd87a').mul(edge.pow(4.6).mul(0.46)))
    .add(color('#ffab38').mul(monolayerDomain.mul(0.14).mul(reflected.add(0.15))))
    .add(color('#ffbe4d').mul(cutEdge.mul(0.62)));
  return mat;
}

// Bioluminescent metabolic flux droplet with crisp luminous Fresnel core.
export function marker(tint = '#ffffff') {
  const mat = new T.MeshBasicNodeMaterial({ color: tint });
  const face = facing(normalView);
  const gloss = normalView.dot(key).max(0).pow(9);
  const core = face.pow(2.4);
  mat.colorNode = mix(materialColor.rgb.mul(0.78), vec3(1.0, 0.98, 0.94), core.pow(2.2).mul(0.68))
    .mul(core.mul(2.15).add(0.45))
    .add(materialColor.rgb.mul(gloss.mul(1.6)));
  return mat;
}

// Silky volumetric light-ribbon trail behind metabolic flux carriers.
export function streak(tint: string) {
  const mat = new T.MeshBasicNodeMaterial({
    color: tint,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const along = uv().y;
  mat.colorNode = mix(materialColor.rgb, vec3(1.0, 0.98, 0.95), along.pow(3).mul(0.38)).mul(1.42);
  mat.opacityNode = along.pow(2.0).mul(facing(normalView).pow(2.0)).mul(0.55);
  return mat;
}

// One soft halo per moving marker, with the same center, colour and lifetime.
// The sprite is depth-tested and clipped along with the marker.
export function markerHalo() {
  const m = new T.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const site = attribute('haloSite', 'vec4');
  const offset = uv().sub(0.5);
  const radius2 = offset.dot(offset);
  m.positionNode = site.xyz;
  m.scaleNode = vec2(site.w.mul(11.5));
  m.colorNode = attribute('haloColor', 'vec3');
  m.opacityNode = radius2.mul(-31).exp().mul(0.26).add(radius2.mul(-135).exp().mul(0.48));
  return m;
}

// Fast PBR material for sub-micron instanced molecular complexes (ribosomes,
// proteasomes, chaperonins, polyphosphate, TOM complexes, chromatin dust).
export function microSurface(
  hex: string,
  glow = 0.08,
  opts: { roughness?: number; metalness?: number; rimTint?: string } = {},
) {
  const baseColor = new T.Color(hex);
  const rimHex = opts.rimTint ?? '#' + baseColor.clone().offsetHSL(0.01, 0.1, 0.18).getHexString();
  const m = new T.MeshStandardNodeMaterial({
    color: hex,
    emissive: hex,
    emissiveIntensity: glow,
    roughness: opts.roughness ?? 0.3,
    metalness: opts.metalness ?? 0.0,
  });
  const rim = float(1).sub(facing(normalView)).pow(3.0);
  m.emissiveNode = materialEmissive.add(color(rimHex).mul(rim.mul(0.11)));
  return m;
}

export interface SurfaceOptions {
  sssTint?: string;
  sssStrength?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  roughness?: number;
  metalness?: number;
  sheen?: number;
  sheenTint?: string;
  iridescence?: number;
  relief?: number;
  cutTint?: string;
  breathe?: number;
}

// Physically-based wet biomembrane shader with directional subsurface scattering,
// phospholipid clearcoat (IOR ~1.46), organic 3D micro-relief, optional subtle
// thermal membrane breathing, and clean histological cutaway bevels.
export function surface(hex: string, glow = 0.12, scale = 1, opts: SurfaceOptions = {}) {
  const baseColor = new T.Color(hex);
  const defaultSss = baseColor.clone().offsetHSL(0.015, 0.14, 0.12);
  const sssHex = opts.sssTint ?? '#' + defaultSss.getHexString();
  const sheenHex =
    opts.sheenTint ?? '#' + baseColor.clone().lerp(new T.Color('#eefcff'), 0.42).getHexString();
  const cutHex =
    opts.cutTint ?? '#' + baseColor.clone().lerp(new T.Color('#fff1d6'), 0.52).getHexString();

  const m = new T.MeshSSSNodeMaterial({
    color: hex,
    emissive: hex,
    emissiveIntensity: glow,
    roughness: opts.roughness ?? 0.34,
    metalness: opts.metalness ?? 0.0,
    clearcoat: opts.clearcoat ?? 0.76,
    clearcoatRoughness: opts.clearcoatRoughness ?? 0.16,
    ior: 1.46,
    sheen: opts.sheen ?? 0.0,
    sheenRoughness: 0.48,
    sheenColor: new T.Color(sheenHex),
    iridescence: opts.iridescence ?? 0.0,
    iridescenceIOR: 1.38,
  });

  if (opts.breathe && opts.breathe > 0) {
    const t = cutPlaneState.livingTime;
    const wave = positionLocal
      .dot(vec3(3.1, 2.7, 3.6))
      .add(t.mul(1.35))
      .sin()
      .mul(
        positionLocal
          .dot(vec3(-2.3, 3.8, -1.9))
          .add(t.mul(0.95))
          .cos(),
      );
    m.positionNode = positionLocal.add(normalLocal.mul(wave.mul(opts.breathe)));
  }

  const p = positionLocal.mul(scale);
  const reliefAmp = opts.relief ?? 0.2;
  const low = texture3D(grain, p.mul(0.34));
  const fine = texture3D(grain, p.mul(2.25).add(low.rgb.mul(0.09)));

  const domains = surfaceRelief(p.mul(4.8).add(low.rgb.mul(0.061)));
  const perturbed = normalView
    .add(domains.slope.mul(4.2 * reliefAmp))
    .add(low.rgb.sub(0.5).mul(reliefAmp * 0.65))
    .add(fine.rgb.sub(0.5).mul(reliefAmp * 1.15))
    .normalize();

  const domain = low.r.mul(0.56).add(fine.b.mul(0.44));
  // Refracted bands of light sweep across the bent membrane. The
  // coordinates are in specimen space so orbiting never drags the bands.
  const ray = positionWorld.dot(vec3(3.5, 2.4, -0.8));
  const eddy = positionWorld.dot(vec3(-2.4, 3.7, 2.7)).add(cutPlaneState.livingTime.mul(0.42));
  const ripple = ray.add(eddy.sin().mul(0.68)).add(low.g.mul(0.44)).sin().abs();
  const caustic = ripple.pow(16).mul(perturbed.dot(key).max(0));
  const microAO = domain.smoothstep(0.12, 0.88).mul(0.52).add(0.49).add(caustic.mul(0.54));
  const faceShade = frontFacing.select(float(1.0), float(0.65));
  const baseRough = opts.roughness ?? 0.34;
  const roughVar = float(baseRough)
    .mul(float(1.24).sub(domain.mul(0.46)))
    .clamp(0.06, 0.95);

  const rim = float(1).sub(facing(perturbed)).pow(3.3);
  const cutDist = positionWorld.dot(cutPlaneState.plane.xyz).add(cutPlaneState.plane.w).abs();
  const cutBevel = cutPlaneState.active.mul(cutDist.smoothstep(0.042, 0.0));

  m.colorNode = materialColor.rgb.mul(microAO).mul(faceShade).mul(domains.height.mul(0.52).add(1));
  m.normalNode = perturbed;
  m.clearcoatNormalNode = normalView.add(domains.slope.mul(0.52)).normalize();
  m.roughnessNode = roughVar.sub(domains.height.mul(0.11)).max(0.12);

  const sssScale = (opts.sssStrength ?? 0.85) * 0.42;
  m.thicknessColorNode = color(sssHex).mul(domain.mul(0.32).add(0.72));
  m.thicknessDistortionNode = float(0.48);
  m.thicknessAmbientNode = float(0.022);
  m.thicknessPowerNode = float(3.4);
  m.thicknessScaleNode = float(sssScale);
  m.thicknessAttenuationNode = float(0.24);

  m.emissiveNode = materialEmissive
    .mul(microAO.mul(0.76))
    .add(color(sssHex).mul(rim.mul(0.08)))
    .add(color(cutHex).mul(cutBevel.mul(0.6)));

  return m;
}

type Layer = 'wall' | 'inner' | 'cytosol' | 'nucleus' | 'vacuole' | 'lumen';
export function film(kind: Layer, base: string, rim: string, opacity: number, body: number) {
  const back = kind === 'cytosol' || kind === 'lumen';
  const isCell = kind === 'wall' || kind === 'inner' || kind === 'cytosol';
  const mat = new T.MeshBasicNodeMaterial({
    transparent: true,
    opacity,
    depthWrite: false,
    side: back ? T.BackSide : T.FrontSide,
  });

  // Gentle fluid surface ripple on the liquid-crystal vacuole tonoplast.
  if (kind === 'vacuole') {
    const t = cutPlaneState.livingTime;
    const ripple = positionLocal
      .dot(vec3(4.2, 3.4, 3.8))
      .add(t.mul(1.2))
      .sin()
      .mul(
        positionLocal
          .dot(vec3(-2.9, 4.1, -3.2))
          .add(t.mul(0.85))
          .cos(),
      );
    mat.positionNode = positionLocal.add(normalLocal.mul(ripple.mul(0.0085)));
  }

  const p = positionLocal;
  const broad = texture3D(grain, p.mul(0.085));
  const cloudy = texture3D(grain, p.mul(0.25).add(broad.rgb.mul(0.11)));
  const strata = texture3D(grain, p.mul(isCell ? 0.78 : 0.56).add(cloudy.rgb.mul(0.075)));
  const fine = texture3D(grain, p.mul(isCell ? 3.85 : 1.75).add(strata.rgb.mul(0.045)));
  const dust = texture3D(grain, p.mul(isCell ? 8.1 : 3.9));
  const n = back ? normalView.negate() : normalView;
  const normal = n.add(strata.rgb.sub(0.5).mul(0.14)).add(fine.rgb.sub(0.5).mul(0.17)).normalize();
  const facingDot = facing(n);
  const edge = float(1).sub(facingDot);
  const left = normal.dot(key).max(0);
  const right = normal.dot(under).max(0);
  const keyLight = left.pow(1.9).mul(1.12).add(right.pow(2.8).mul(0.5)).add(0.36);
  const grainLight = fine.g.mul(0.84).add(dust.g.mul(0.55)).add(0.26);
  const cloudLight = cloudy.b.mul(0.82).add(strata.r.mul(0.72)).add(0.16);
  const granules = fine.b
    .smoothstep(0.68, 0.92)
    .mul(cloudy.g.add(0.35))
    .mul(0.36)
    .add(dust.b.smoothstep(0.66, 0.93).mul(0.26));
  const fresnel = edge
    .pow(2.4)
    .mul(0.84)
    .add(float(1).sub(facing(normal)).pow(4.2).mul(0.48));
  const glint = normal
    .dot(vec3(-0.46, 0.65, 0.6).normalize())
    .max(0)
    .pow(96)
    .mul(0.95)
    .add(
      normal
        .dot(vec3(0.68, -0.56, 0.48).normalize())
        .max(0)
        .pow(110)
        .mul(0.42),
    );
  const tint = color(rim);
  const pigment = color(base).mul(cloudLight).mul(keyLight);
  const fringe = tint.mul(keyLight).mul(grainLight);
  const flecks = tint.mul(granules).mul(keyLight);

  if (kind === 'vacuole') {
    // Liquid-crystal iridescent tonoplast: razor-crisp wet studio reflections,
    // animated subtle shimmer, cyan-to-sapphire grazing iridescence & clear center.
    const t = cutPlaneState.livingTime;
    const fluidWarp = texture3D(grain, p.mul(0.95).add(vec3(t.mul(0.03), t.mul(-0.02), 0)));
    const domains = surfaceRelief(p.mul(3.8).add(strata.rgb.mul(0.033)));
    const sheen = n
      .add(domains.slope.mul(0.22))
      .add(strata.rgb.sub(0.5).mul(0.07))
      .add(fluidWarp.rgb.sub(0.5).mul(0.05))
      .normalize();
    const specKey = sheen.dot(vec3(-0.42, 0.63, 0.65).normalize()).max(0);
    const specRim = sheen.dot(vec3(0.66, -0.45, 0.6).normalize()).max(0);
    const caustic = sheen.dot(under).max(0).pow(3.6).mul(edge.pow(0.95));

    const pinpoint = specKey.pow(380).mul(1.55).add(specKey.pow(80).mul(0.14));
    const secondary = specRim.pow(190).mul(0.55);
    const thinFilm = mix(color('#26f0e4'), color('#5b8cff'), edge.smoothstep(0.22, 0.88));

    mat.opacityNode = fresnel
      .mul(0.92)
      .add(body * 0.74)
      .add(pinpoint.mul(0.42))
      .add(secondary.mul(0.26))
      .add(caustic.mul(0.56))
      .add(granules.mul(0.1))
      .clamp(0, 0.92);

    const filmRipple = fluidWarp.g
      .mul(2.4)
      .add(strata.b.mul(4.2))
      .add(edge.mul(38))
      .sin()
      .mul(0.5)
      .add(0.5);
    const filament = strata.g
      .sub(0.52)
      .add(fluidWarp.b.sub(0.5).mul(0.22))
      .abs()
      .smoothstep(0.012, 0.075)
      .oneMinus()
      .mul(cloudy.g);
    mat.colorNode = pigment
      .mul(domains.height.mul(0.61).add(0.54))
      .add(thinFilm.mul(filament.mul(0.17).add(pinpoint.mul(0.4))))
      .add(color('#11a5ff').mul(filmRipple.mul(edge.pow(2.1)).mul(0.83)))
      .add(color('#e0ffff').mul(pinpoint))
      .add(color('#88f2ff').mul(secondary))
      .add(color('#22efe8').mul(caustic.mul(1.32)))
      .add(thinFilm.mul(fresnel.mul(1.24)).mul(left.mul(0.62).add(0.44)))
      .add(tint.mul(edge.pow(4.6).mul(0.76)))
      .add(flecks.mul(0.14));
  } else if (kind === 'lumen') {
    // Sample the interior from the back surface towards the eye. A short
    // chord at grazing angles keeps the cloud inside the tonoplast.
    const ray = cameraPosition.sub(positionWorld).normalize();
    const clock = cutPlaneState.livingTime;
    const flow = vec3(clock.mul(0.23).sin(), clock.mul(0.18).cos(), clock.mul(0.14).sin()).mul(
      0.07,
    );
    let density: T.Node<'float'> = float(0);
    for (let i = 0; i < 8; i++) {
      const q = p.add(ray.mul(facingDot.mul((i + 0.5) * 0.16)));
      const curl = texture3D(grain, q.mul(0.115).add(flow));
      const cloud = texture3D(grain, q.mul(0.23).add(curl.xyz.mul(0.14)));
      density = density.add(cloud.b.smoothstep(0.36, 0.86).mul(curl.g).mul(0.18));
    }
    const light = right.mul(0.85).add(left.mul(0.4)).add(0.48);
    // Broad refracted bands pick out the folds on the far wall. Warp
    // them in local space so camera motion only changes the specular edge.
    const bands = p
      .dot(vec3(5.6, -7.4, 3.5))
      .add(cloudy.r.mul(2.9))
      .add(broad.g.mul(3.2))
      .add(clock.mul(0.16).sin().mul(0.6));
    const arcs = bands.cos().mul(0.5).add(0.5).pow(9).mul(density.add(0.04));
    const water = mix(color('#020c35'), color('#0576ce'), density.mul(light).mul(2.65)).add(
      color('#05bfae').mul(arcs.mul(light).mul(0.98)),
    );
    mat.colorNode = water
      .add(fringe.mul(edge.pow(2.4).mul(0.42)))
      .add(flecks.mul(0.32))
      .add(color('#0ab5bc').mul(right.pow(3).mul(0.28)));
    mat.opacityNode = materialOpacity;
  } else if (back) {
    const haze = cloudy.g.mul(0.62).add(strata.b.mul(0.52)).add(fine.r.mul(0.82)).pow(2.2);
    mat.colorNode = pigment
      .mul(haze.add(0.32))
      .add(fringe.mul(edge.pow(3.2).mul(0.28)))
      .add(flecks.mul(0.34));
    mat.opacityNode = materialOpacity;
  } else if (kind === 'wall' || kind === 'inner') {
    const luster = kind === 'wall' ? 1.24 : 0.62;
    const flecked = edge.pow(1.72).mul(cloudLight).mul(0.26);
    const mesh = cloudy.g
      .mul(6.5)
      .add(strata.r.mul(4.2))
      .add(fine.r.mul(0.9))
      .sin()
      .abs()
      .oneMinus()
      .pow(2.2);
    const fibers = mesh.mul(edge.pow(1.7)).mul(0.55);
    const cutDist = positionWorld.dot(cutPlaneState.plane.xyz).add(cutPlaneState.plane.w).abs();
    const cutBand = cutPlaneState.active.mul(cutDist.smoothstep(0.06, 0.0));
    const coverage = fresnel
      .mul(0.84)
      .add(flecked)
      .add(body)
      .add(fibers.mul(0.48))
      .add(glint.mul(0.38))
      .add(granules.mul(0.1))
      .add(cutBand.mul(0.85))
      .min(1);
    const optical = materialOpacity.div(0.38);
    const transparentAlpha =
      kind === 'wall'
        ? mix(
            coverage.mul(optical.min(1)),
            float(1),
            materialOpacity.sub(0.38).div(0.62).clamp(0, 1),
          )
        : materialOpacity.mul(coverage);
    mat.opacityNode = transparentAlpha;
    mat.colorNode = pigment
      .add(fringe.mul(fresnel.mul(luster).add(fibers).add(0.03)))
      .add(flecks.mul(edge.add(0.14)))
      .add(color('#d4fbff').mul(glint.mul(1.15)))
      .add(color('#98fff0').mul(cutBand.mul(1.1)));
  } else {
    const relief = cloudLight.mul(0.46).add(grainLight.mul(0.44));
    const laminaA = strata.g.sub(0.5).abs().smoothstep(0.025, 0.16).oneMinus();
    const laminaMesh = laminaA.mul(cloudy.a).mul(0.12);
    const wetGlint = normal
      .dot(vec3(-0.44, 0.66, 0.61).normalize())
      .max(0)
      .pow(145)
      .mul(1.15);
    const irid = mix(color('#a974ff'), color('#67c5ff'), edge.smoothstep(0.35, 0.9));

    mat.opacityNode = materialOpacity.mul(
      fresnel
        .mul(0.92)
        .add(body * 0.68)
        .add(granules.mul(0.28))
        .add(wetGlint.mul(0.45))
        .add(laminaMesh)
        .min(0.95),
    );
    mat.colorNode = pigment
      .mul(relief)
      .add(irid.mul(fresnel.mul(1.24).add(laminaMesh)))
      .add(flecks.mul(0.26))
      .add(color('#efeaff').mul(wetGlint.add(glint.mul(0.45))));
  }
  return mat;
}

// Confocal / lattice light-sheet 3D fluorescence stain controller.
export class Stains {
  private readonly enabled = uniform(0);
  private readonly strengths = new Map(parts.map((id) => [id, uniform(0)]));
  private readonly registered = new WeakSet<T.Material>();

  attach(root: T.Object3D, id: Part) {
    const strength = this.strengths.get(id)!;
    const hue = color(
      {
        mitochondria: '#ff5218',
        nucleus: '#9e4eff',
        vacuole: '#0dc6ff',
        envelope: '#16ebd8',
        bud: '#1cf0b6',
        actin: '#0cff8e',
        er: '#4d6bff',
        golgi: '#ff2f84',
        vesicles: '#ffb830',
        lipids: '#ffdb3c',
        peroxisomes: '#6eff8a',
        ribosomes: '#ffb258',
      }[id],
    );
    root.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh)) return;
      const mat = mesh.material;
      if (!(mat instanceof T.NodeMaterial) || this.registered.has(mat)) return;
      this.registered.add(mat);
      const intensity = output.rgb.r.max(output.rgb.g).max(output.rgb.b);
      const opticalPath = float(1).sub(facing(normalView)).pow(1.85);
      const laserSignal = intensity.pow(1.18).mul(1.15).add(opticalPath.mul(0.88)).add(0.08);
      const stained = hue.mul(laserSignal).add(output.rgb.mul(0.14)).mul(strength);
      const lit =
        id === 'mitochondria' || id === 'golgi'
          ? output.rgb.add(hue.mul(intensity.mul(0.11).add(opticalPath.mul(0.05))))
          : output.rgb;
      // Preview scenes never switch to fluorescence.
      mat.outputNode = vec4(previewOnly ? lit : mix(lit, stained, this.enabled), output.a);
    });
  }

  show(selected: Part | undefined) {
    this.enabled.value = selected ? 1 : 0;
    for (const [id, strength] of this.strengths) {
      strength.value = selected === id ? 2.3 : id === 'envelope' || id === 'bud' ? 0.055 : 0.085;
    }
  }
}

// Deep cytoplasmic inner plasma-membrane dome backing the sculpted cell wall.
// Features cortical eisosome furrows, multi-layer optical depth parallax and
// subtle ambient darkening in the deepest rear cavity so foreground organelles pop.
export function interiorWall() {
  const mat = new T.MeshBasicNodeMaterial({
    side: T.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const p = positionLocal;
  const ray = cameraPosition.sub(positionWorld).normalize();
  const cloud = texture3D(grain, p.mul(0.078)).rgb;
  const mid = texture3D(grain, p.mul(0.24).add(cloud.mul(0.092)));
  const relief = texture3D(grain, p.mul(0.92).add(mid.rgb.mul(0.11)));
  const fine = texture3D(grain, p.mul(2.65).add(relief.rgb.mul(0.06)));

  const furrowNoise = texture3D(
    grain,
    vec3(p.x.mul(1.85), p.y.mul(0.75), p.z.mul(1.85)).add(mid.rgb.mul(0.16)),
  );
  const eisosomes = furrowNoise.r.sub(0.5).abs().smoothstep(0.016, 0.06).oneMinus().mul(0.28);

  const base = mix(color('#080c23'), color('#165067'), cloud.g.mul(mid.b).add(relief.r.mul(0.32)));
  let flecks: T.Node<'float'> = float(0);
  for (let j = 0; j < 5; j++) {
    const sample = texture3D(grain, p.add(ray.mul(0.064 * j)).mul(1.65));
    flecks = flecks.add(sample.r.smoothstep(0.67, 0.9).mul(sample.g));
  }
  const nv = facing(normalView);
  const cavityDepth = nv.pow(0.85).mul(0.58).add(0.42);
  const deep = base
    .mul(1.06)
    .mul(cavityDepth)
    .mul(fine.b.add(0.64))
    .mul(relief.g.add(0.66))
    .add(color('#2d869a').mul(eisosomes).mul(0.38))
    .add(color('#549ca8').mul(flecks.mul(0.17)));
  const edge = nv.oneMinus().pow(2.6);
  mat.colorNode = deep.add(color('#58e4d0').mul(edge.mul(0.42)).mul(fine.g.add(0.35)));
  return mat;
}

// TRUE 3D PARALLAX-RAYMARCHED SOLID THICK CELL WALL CUTAWAY!
// Instead of a paper-thin alpha cutout, rays entering the camera-facing cutaway
// window march inward across the physical 0.17 µm wall thickness in world space,
// intersecting the real sculpted vertical cross-section face with full 3D parallax
// perspective, directional bevel lighting, fibrous beta-1,3-glucan hydrogel strata,
// golden bud-neck chitin collar, periplasmic space & twin-leaflet plasma membrane.
export function sectionedWall() {
  const material = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    opacity: 0.38,
  });
  const center = uniform(3),
    separate = uniform(0);
  const axis = vec3(...budDirection);
  const invMotherSq = vec3(...motherAxes).pow(2);

  // Evaluate the smooth anatomical cutaway field at any 3D world/local point q.
  const evalAperture = (q: T.Node<'vec3'>) => {
    const uq = q.dot(axis);
    const mq = q.div(invMotherSq).normalize();
    const dq = q.sub(axis.mul(center)).normalize();
    const nq = q.sub(axis.mul(uq)).normalize();
    const joinedQ = mix(mix(mq, nq, uq.smoothstep(1.48, 2.35)), dq, uq.smoothstep(2.51, center));
    const apartQ = uq.lessThan(2.51).select(mq, dq);
    const smoothWorld = mix(joinedQ, apartQ, separate).normalize();
    const viewDir = cameraPosition.sub(q).normalize();
    const collarQ = uq
      .smoothstep(2.04, 2.34)
      .mul(uq.smoothstep(center.sub(0.14), center.add(0.06)).oneMinus());
    const inc = mix(
      smoothWorld.dot(viewDir).abs(),
      nq.dot(viewDir).abs(),
      collarQ.mul(separate.oneMinus()),
    );
    const sh = uq.smoothstep(1.45, 2.22).mul(uq.smoothstep(2.18, 2.36).oneMinus());
    const sv = cameraViewMatrix.mul(vec4(smoothWorld, 0)).xyz.normalize();
    const bN = texture3D(grain, q.mul(0.045));
    const cN = texture3D(grain, q.mul(0.13).add(bN.rgb.mul(0.1)));
    const sN = texture3D(grain, q.mul(0.42).add(cN.rgb.mul(0.07)));
    const splitVal = inc
      .sub(sh.mul(0.19))
      .add(sv.x.mul(0.045))
      .sub(sv.y.mul(0.035))
      .add(bN.g.sub(0.5).mul(0.12))
      .add(cN.b.sub(0.5).mul(0.11))
      .add(sN.g.sub(0.5).mul(0.036));
    return { splitVal, smoothWorld, collarQ };
  };

  const result = Fn(() => {
    const p = positionLocal;
    const { splitVal: split0, smoothWorld: nOuter, collarQ: collar } = evalAperture(p);
    const viewRay = p.sub(cameraPosition).normalize(); // inward from camera through wall
    const cosInc = nOuter.dot(viewRay.negate()).max(0.24);

    // Exterior sculpted mannoprotein + beta-1,6-glucan surface shading.
    const ps = p.mul(0.5);
    const broad = texture3D(grain, ps.mul(0.085));
    const cloudy = texture3D(grain, ps.mul(0.24).add(broad.rgb.mul(0.11)));
    const strata = texture3D(grain, ps.mul(0.76).add(cloudy.rgb.mul(0.08)));
    const fine = texture3D(grain, ps.mul(3.6).add(strata.rgb.mul(0.05)));
    const dust = texture3D(grain, ps.mul(8.4));
    const n = normalView;
    const normal = n.add(strata.rgb.sub(0.5).mul(0.15)).add(fine.rgb.sub(0.5).mul(0.2)).normalize();
    const left = normal.dot(key).max(0);
    const right = normal.dot(under).max(0);
    const keyLight = left.pow(1.85).mul(1.22).add(right.pow(2.8).mul(0.5)).add(0.32);
    const grainLight = fine.g.mul(0.82).add(dust.g.mul(0.52)).add(0.26);
    const cloudLight = cloudy.b.mul(0.8).add(strata.r.mul(0.72)).add(0.16);
    const weaveA = texture3D(grain, ps.mul(2.15).add(strata.rgb.mul(0.18)));
    const weaveB = texture3D(grain, ps.mul(5.4).add(weaveA.rgb.mul(0.12)));
    const fibrousMesh = weaveA.g.mul(5.2).add(weaveB.r.mul(3.4)).sin().abs().oneMinus().pow(2.4);
    const granules = fine.b
      .smoothstep(0.68, 0.92)
      .mul(cloudy.g.add(0.35))
      .mul(0.38)
      .add(dust.b.smoothstep(0.68, 0.93).mul(0.28));
    const edge = facing(n).oneMinus();
    const fleck = cloudLight.mul(0.52).add(grainLight.mul(0.48)).pow(1.9);
    const coat = surfaceRelief(p.mul(3.25).add(strata.rgb.mul(0.078)));
    const slope = normal
      .add(coat.slope.mul(1.15))
      .add(fine.rgb.sub(0.5).mul(0.24))
      .add(dust.rgb.sub(0.5).mul(0.34))
      .normalize();
    const diffuse = slope
      .dot(key)
      .max(0)
      .pow(1.65)
      .mul(1.12)
      .add(slope.dot(under).max(0).mul(0.46))
      .add(0.13);
    const sideLight = n
      .dot(vec3(-0.68, 0.71, -0.22).normalize())
      .max(0)
      .pow(2.8);
    const rake = slope
      .dot(vec3(0.84, -0.46, -0.26).normalize())
      .max(0)
      .pow(3.6);
    const wetGlint = slope
      .dot(vec3(-0.44, 0.66, 0.6).normalize())
      .max(0)
      .pow(96)
      .mul(1.05);
    const sparkle = fine.b.mul(fine.b).mul(0.42).add(0.86);

    // A granular protein coat. Sample the relief one lightward step away
    // to form pairs of highlights and tiny cast shadows anchored to the wall.
    const patch = p.mul(0.89).add(cloudy.rgb.mul(0.22));
    const lump = texture3D(grain, patch).b.smoothstep(0.44, 0.79);
    const lip = texture3D(grain, patch.add(vec3(-0.008, 0.012, 0.004))).b.smoothstep(0.44, 0.79);
    const relief = lump.sub(lip);
    // Coherent glucan bundles under the outer brush. Run two curved
    // families through a common object-space displacement, then light
    // opposite sides of each ridge. No projection seam at the poles.
    const warp = p.add(strata.rgb.mul(0.045)).add(cloudy.rgb.mul(0.083));
    const strand = (d: T.Node<'vec3'>, w: T.Node<'vec3'>) => {
      const carrier = warp.dot(d).add(warp.dot(w).sin().mul(1.2));
      const crest = carrier.cos().mul(0.5).add(0.5).pow(3.5);
      return crest.mul(carrier.sin().add(0.95));
    };
    const fibrils = strand(vec3(93, 71, -61), vec3(23, -21, 8)).add(
      strand(vec3(53, -87, 126), vec3(-11, 29, 16)).mul(0.6),
    );
    const rind = color('#10465d')
      .mul(diffuse)
      .mul(fleck.add(fibrousMesh.mul(0.52)))
      .add(color('#4ec6c8').mul(granules.mul(0.68)).mul(keyLight))
      .add(
        color('#7bfae8')
          .mul(sideLight.mul(0.49).add(rake.mul(0.34)))
          .mul(fleck),
      )
      .add(
        color('#9effee')
          .mul(edge.pow(5.2).mul(1.22).add(wetGlint.mul(0.6)))
          .mul(sparkle),
      )
      .mul(relief.mul(0.75).add(0.87))
      .mul(coat.height.mul(0.67).add(0.94))
      .add(color('#72eada').mul(relief.max(0).pow(1.4)).mul(diffuse.add(0.24)))
      .mul(fibrils.mul(0.39).add(0.73))
      .add(color('#61d8ca').mul(fibrils.mul(0.23)).mul(grainLight));

    // Cutaway threshold: split0 <= 0.415 is intact outer wall; split0 > 0.415
    // enters the open window where we raymarch the 0.175 µm thick 3D wall slab!
    const cutThresh = float(0.415);
    const wallThickness = float(0.175);
    const maxMarch = wallThickness.div(cosInc).min(0.46);

    // Track whether the inward ray intersects the sculpted vertical 3D cut wall.
    const hitFound = float(0).toVar();
    const hitWallW = float(0).toVar(); // 0 = outer mannoprotein, 1 = inner plasma membrane
    const hitPos = p.toVar();
    const prevField = split0.toVar();
    const prevFrac = float(0).toVar();

    // 8-step volumetric parallax march with secant linear refinement, guarded
    // by a dynamic branch so only fragments on the narrow cutaway rim march!
    If(split0.greaterThan(cutThresh).and(split0.lessThan(0.62)), () => {
      const steps = 8;
      const stepSize = 1 / steps;
      for (let i = 1; i <= steps; i++) {
        const frac = i * stepSize;
        const q = p.add(viewRay.mul(maxMarch.mul(frac)));
        const radialShift = float(frac)
          .mul(0.145)
          .mul(float(1.0).sub(cosInc.pow(2)));
        const qNoise = texture3D(grain, q.mul(1.85));
        const cutField = split0.sub(radialShift).add(qNoise.r.sub(0.5).mul(0.009));
        const isSolid = cutField.lessThanEqual(cutThresh);
        const firstHit = hitFound.lessThan(0.5).and(isSolid);
        const denom = prevField.sub(cutField).max(0.0005);
        const sub = prevField.sub(cutThresh).div(denom).clamp(0, 1);
        const refinedFrac = prevFrac.add(sub.mul(stepSize));
        const refinedPos = p.add(viewRay.mul(maxMarch.mul(refinedFrac)));
        hitFound.assign(firstHit.select(float(1), hitFound));
        hitWallW.assign(firstHit.select(refinedFrac, hitWallW));
        hitPos.assign(firstHit.select(refinedPos, hitPos));
        prevField.assign(cutField);
        prevFrac.assign(float(frac));
      }
    });

    // Also include a crisp smooth geometric outer chamfer right around cutThresh.
    const outerChamfer = split0.sub(cutThresh).abs().smoothstep(0.0, 0.014).oneMinus();
    const isOuterWall = split0.lessThanEqual(cutThresh);

    // Shade the true 3D cross-section cut wall face at hitPos / hitWallW!
    const cutTexA = texture3D(grain, hitPos.mul(2.4));
    const cutTexB = texture3D(grain, hitPos.mul(6.2).add(cutTexA.rgb.mul(0.14)));
    const fibers = cutTexA.g.mul(5.5).add(cutTexB.r.mul(3.8)).sin().abs().oneMinus().pow(2.1);
    const pores = cutTexB.b.smoothstep(0.62, 0.9).mul(cutTexA.a).mul(0.32);

    // True 3D cut-face lighting: the vertical cut face points roughly inward toward
    // the cell center (perpendicular to nOuter, facing the open window).
    const cutNormalView = n
      .mul(0.45)
      .add(vec3(0, 0, 0.85))
      .add(cutTexA.rgb.sub(0.5).mul(0.28))
      .add(cutTexB.rgb.sub(0.5).mul(0.22))
      .normalize();
    const cutKey = cutNormalView.dot(key).max(0).pow(1.4).mul(1.15).add(0.35);
    const cutSpec = cutNormalView
      .dot(vec3(-0.42, 0.65, 0.63).normalize())
      .max(0)
      .pow(42)
      .mul(0.58);

    // Section depth runs from the wall coat to the inner leaflet.
    // Chitin is concentrated in the neck until separation.
    const chitin = collar.mul(separate.oneMinus()).mul(0.62);
    // Parameterise the section by the angle around each lobe and depth
    // into the slab. Integer periods wrap around the cut without a seam.
    const radial = cameraViewMatrix.mul(vec4(nOuter, 0)).xy;
    const angle = atan(radial.y, radial.x).div(2 * Math.PI);
    const bud = p.dot(axis).smoothstep(2.32, 2.61);
    const wave = mix(angle.mul(486 * Math.PI).sin(), angle.mul(162 * Math.PI).sin(), bud);
    const layer = hitWallW.add(cutTexA.r.sub(0.5).mul(0.024)).add(wave.mul(0.012));
    // Two interwoven families of fibrils exposed in section. Sample
    // their waviness at the ray hit so it stays fixed while orbiting.
    const weave = layer.mul(46).add(cutTexA.g.mul(2.4)).add(cutTexB.r.mul(0.9));
    const cross = hitPos
      .dot(vec3(51, -72, 33))
      .add(layer.mul(17))
      .add(cutTexA.r.mul(4.2));
    const ridges = weave.sin().abs().oneMinus().pow(2.2);
    const struts = cross.sin().abs().oneMinus().pow(3.4);
    const outerGlucan = mix(color('#092035'), color('#63532d'), chitin);
    const innerGlucan = mix(color('#218992'), color('#ffc768'), chitin);
    const hydrogel = mix(outerGlucan, innerGlucan, layer.smoothstep(0.1, 0.66));
    const lamella = cutTexA.r.mul(0.64).add(fibers.mul(0.73)).add(0.24).sub(pores);
    const strands = ridges.mul(0.66).add(struts.mul(0.5)).mul(cutTexA.b.add(0.42));
    const gel = hydrogel
      .mul(lamella)
      .mul(cutKey)
      .mul(weave.cos().mul(0.18).add(0.88))
      .add(mix(color('#62dbcc'), color('#ffdc92'), chitin).mul(strands).mul(cutKey))
      .add(color('#a1fff2').mul(cutSpec));

    // Stagger the two polar rows, with paired hydrocarbon tails pointing
    // inward. The bilayer thickness is exaggerated for the overview.
    const lipid = (count: number) => {
      const cycle = angle.mul(count * 2 * Math.PI).add(cutTexA.b.mul(2.8));
      const row = (offset: number, sign: number) => {
        const h = layer.sub(offset).mul(sign);
        const phase = cycle.add(sign * 0.68).add(h.mul(5.4));
        const along = phase.cos().mul(0.5).add(0.5);
        const head = h.div(0.043).pow(2).add(along).smoothstep(0.16, 1).oneMinus();
        const tails = phase
          .mul(2)
          .cos()
          .mul(0.38)
          .add(0.62)
          .mul(h.smoothstep(0, 0.025))
          .mul(h.smoothstep(0.055, 0.092).oneMinus());
        return vec2(head, tails);
      };
      return row(0.797, 1).add(row(0.944, -1));
    };
    const pair = mix(lipid(812), lipid(246), bud);
    const heads = mix(pair.x, cutTexA.g, collar.mul(separate.oneMinus()));
    const membrane = color('#051d31')
      .rgb.add(color('#339390').mul(pair.y))
      .add(color('#66eddb').mul(heads.mul(1.36)))
      .add(color('#fff5ca').mul(heads.pow(4).mul(0.74)));
    const cutFaceCol = mix(gel, membrane, layer.smoothstep(0.625, 0.745));

    // Combine intact outer wall + crisp wet chamfer + 3D raymarched cut wall face.
    const wallCol = isOuterWall
      .select(rind, cutFaceCol)
      .add(color('#b4fff4').mul(outerChamfer.mul(0.38).mul(grainLight.mul(0.55).add(0.45))));

    // Smooth anti-aliased edge at the very inner plasma membrane exit.
    const openAlpha = isOuterWall
      .select(float(1.0), hitFound.mul(hitWallW.smoothstep(0.94, 1.0).oneMinus().mul(0.3).add(0.7)))
      .clamp(0, 1);

    const finalAlpha = mix(
      openAlpha.mul(materialOpacity.div(0.38).min(1)),
      float(1),
      materialOpacity.sub(0.38).div(0.62).clamp(0, 1),
    );
    const finalColor = mix(wallCol, rind, materialOpacity.sub(0.38).div(0.62).clamp(0, 1));
    return vec4(finalColor, finalAlpha);
  })();

  material.colorNode = result.rgb;
  material.opacityNode = result.a;
  return {
    material,
    update(budCenter: number, apart: boolean) {
      center.value = budCenter;
      separate.value = apart ? 1 : 0;
    },
  };
}

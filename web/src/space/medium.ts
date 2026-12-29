import * as T from 'three/webgpu';
import { attribute, cameraViewMatrix, color, mix, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';

// Out-of-focus darkfield immersion bokeh motes + subtle atmospheric scatter
// in the surrounding medium. Pure optical depth cues with parallax.
function scatter() {
  const count = 5200;
  const points = new Float32Array(4 * count);
  let seed = 5679;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const v = new T.Vector3();
  for (let i = 0; i < count; i++) {
    do {
      v.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
    } while (v.lengthSq() > 0.25 || v.lengthSq() < 0.001);
    v.setLength(2.85 + 5.2 * rnd());
    points.set([v.x, v.y, v.z, rnd()], i * 4);
  }
  const material = new T.SpriteNodeMaterial({
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const time = uniform(0);
  const focus = uniform(10);
  const point = attribute('scatterSite', 'vec4');
  const t = time.mul(point.w.mul(0.32).add(0.07));
  const drift = point.yzx
    .mul(11.5)
    .add(vec3(1.0, 1.45, 0.65).mul(t))
    .sin()
    .mul(0.09);
  const site = point.xyz.add(drift);
  const z = cameraViewMatrix.mul(vec4(site, 1)).z.negate();
  const depth = z.sub(focus).abs();
  const coc = depth.div(z.max(0.6)).clamp(0, 1.65);
  const size = point.w.pow(4);
  const disc = coc.mul(0.24).add(size.mul(0.068)).add(0.022);
  material.positionNode = site;
  material.scaleNode = vec2(disc);

  // Authentic darkfield circular objective aperture bokeh with soft Airy ring.
  const r = uv().sub(0.5).length().mul(2);
  const discMask = r.smoothstep(0.38, 1.0).oneMinus();
  const airyRing = r.sub(0.75).abs().smoothstep(0.0, 0.23).oneMinus().mul(0.38);
  const kernel = discMask.mul(r.pow(2).mul(0.68).add(0.42).add(airyRing));
  const sparkle = r.mul(r).mul(-16).exp().mul(depth.smoothstep(0.32, 1.85).oneMinus());

  const lit = site.dot(vec3(-0.62, 0.72, 0.1)).smoothstep(-1.9, 3.2);
  const cool = mix(color('#4674eb'), color('#58f0ff'), lit);
  const warmAccent = point.w.smoothstep(0.8, 0.99);
  const tint = mix(cool, color('#ffc470'), warmAccent.mul(0.82));
  const gain = lit.mul(0.72).add(0.28).mul(size.mul(0.75).add(0.25));
  material.colorNode = tint.mul(gain);
  material.opacityNode = kernel
    .add(sparkle.mul(1.25))
    .mul(coc.mul(20).add(1).reciprocal())
    .mul(z.smoothstep(2.0, 4.4))
    .mul(0.32);

  const g = new T.PlaneGeometry(1, 1);
  g.setAttribute('scatterSite', new T.InstancedBufferAttribute(points, 4));
  const mesh = new T.InstancedMesh(g, material, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return { mesh, time, focus };
}

// Out-of-focus silhouettes of neighboring cells in the immersion medium.
// Draw the soft optical background once per viewport, in texture space.
function culture(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
  r: number,
) {
  const body = (x: number, y: number, size: number, alpha: number, tint: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.58);
    ctx.scale(size, size * 0.91);
    ctx.globalAlpha = alpha;
    const mist = (x: number, y: number, r: number, stops: [number, string][]) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      for (const [f, col] of stops) g.addColorStop(f, col);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    const skin: [number, string][] = [
      [0, '#112b55'],
      [0.42, '#195776'],
      [0.68, '#103b60'],
      [0.8, tint],
      [0.94, '#112c4838'],
      [1, 'transparent'],
    ];
    mist(0, 0, 1.25, skin);
    mist(1.25, 0.14, 0.49, skin);
    mist(-0.23, 0, 0.55, [
      [0, '#4a4c99'],
      [0.68, '#53378455'],
      [1, 'transparent'],
    ]);
    mist(0.35, -0.19, 0.48, [
      [0, '#349baf'],
      [0.54, '#225479'],
      [1, 'transparent'],
    ]);
    mist(-0.54, -0.72, 0.54, [
      [0, '#51ccd9'],
      [1, 'transparent'],
    ]);
    for (let i = 0; i < 26; i++) {
      const a = 2.4 * i,
        rad = 0.34 + 0.5 * Math.sin(4.1 * i) ** 2;
      mist(Math.cos(a) * rad, Math.sin(a) * rad, 0.09 + 0.1 * Math.cos(i) ** 2, [
        [0, i % 4 ? tint : '#e69771'],
        [1, 'transparent'],
      ]);
    }
    ctx.restore();
  };
  body(-0.21 * r, 0.74 * h, 0.54 * r, 0.18, '#1a87aa');
  body(w + 0.04 * r, 0.56 * h, 0.46 * r, 0.15, '#1b669f');
  body(0.19 * w, -0.13 * r, 0.31 * r, 0.12, '#1bb6b1');
  body(0.85 * w, 1.06 * h, 0.27 * r, 0.09, '#2f94bc');
  // Broad transmitted light with narrower rays at the edge of the cone.
  ctx.save();
  ctx.translate(w * 0.17, -h * 0.78);
  for (let i = 0; i < 26; i++) {
    ctx.save();
    ctx.rotate(-0.16 - 0.51 * Math.sin(i * 4.4) ** 2);
    const spread = h * (0.042 + 0.15 * Math.sin(3.2 * i) ** 4);
    const beam = ctx.createLinearGradient(-spread, 0, spread, 0);
    beam.addColorStop(0, 'transparent');
    beam.addColorStop(0.5, '#4cbccc');
    beam.addColorStop(1, 'transparent');
    ctx.fillStyle = beam;
    ctx.globalAlpha = 0.008 + 0.018 * Math.cos(i * 18.71) ** 2;
    ctx.fillRect(-spread, 0, 2 * spread, h * 3);
    ctx.restore();
  }
  ctx.restore();
}

export class Medium {
  private texture?: T.CanvasTexture<HTMLCanvasElement | OffscreenCanvas>;
  private readonly dust = scatter();
  readonly motes = this.dust.mesh;
  update(focus: number, visible: boolean, time?: number) {
    this.motes.visible = visible;
    this.dust.focus.value = focus;
    if (time !== undefined) this.dust.time.value = time;
  }
  resize(w: number, h: number) {
    const canvas =
      typeof document === 'undefined'
        ? new OffscreenCanvas(w, h)
        : document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#01050e';
    context.fillRect(0, 0, w, h);
    const cx = 0.478 * w,
      cy = 0.492 * h,
      r = Math.min(w * 0.36, h * 0.46);
    const glow = (x: number, y: number, radius: number, tint: string) => {
      const g = context.createRadialGradient(x, y, 0, x, y, radius);
      g.addColorStop(0, tint);
      g.addColorStop(1, 'transparent');
      context.fillStyle = g;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    context.globalCompositeOperation = 'lighter';
    glow(cx, cy, 2.2 * r, '#0b1c36');
    glow(cx - 0.88 * r, cy - 0.9 * r, 1.65 * r, '#075364');
    glow(cx + 0.94 * r, cy + 0.38 * r, 1.65 * r, '#0c2f57');
    glow(cx - 0.88 * r, cy + 0.42 * r, 1.32 * r, '#2c1648');
    glow(cx + 0.14 * r, cy - 0.12 * r, 1.0 * r, '#052434');
    culture(context, w, h, r);
    this.texture?.dispose();
    this.texture = new T.CanvasTexture(canvas);
    this.texture.colorSpace = T.SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = T.LinearFilter;
    return this.texture;
  }
}

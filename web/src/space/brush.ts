// Organic outer mannoprotein fibrillar brush coat. Curved, softly feathered
// glycoprotein strands catch darkfield rim scatter without jagged polygonal tips.
// Reference: https://pmc.ncbi.nlm.nih.gov/articles/PMC7389267/
import { handheld } from './resolution';
import * as T from 'three/webgpu';
import {
  normalView,
  cameraViewMatrix,
  color,
  positionLocal,
  positionViewDirection,
  vec3,
  vec4,
  materialOpacity,
  mix,
  uv,
  float,
} from 'three/tsl';
import { detailAt } from './structure';
import { motherAxes } from './geometry';

const V = T.Vector3;

// Curved, tapered glycoprotein fibrils sampled on static
// regions of the mother and daughter walls. Single draw call per lobe.
export function brush(source: Float32Array, start: number, end: number, bud: boolean) {
  const count = handheld ? (bud ? 600 : 4800) : bud ? 3200 : 26000;
  const segments = handheld ? 3 : 5;
  const vertices = 2 * (segments + 1);
  const positions = new Float32Array(count * vertices * 3);
  const uvs = new Float32Array(count * vertices * 2);
  const shades = new Float32Array(count * vertices * 3);
  const indices = new Uint32Array(count * segments * 6);

  const sugar = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    vertexColors: true,
  });
  const branches = new T.InstancedMesh(branchedMannan(), sugar, Math.ceil(count / 8));
  const frame = new T.Matrix4(),
    scale = new V();
  const base = new V();
  const n = new V();
  const tan = new V();
  const perp = new V();
  const pos = new V();
  const shape = bud ? new V(1, 1, 1) : new V(...motherAxes);
  const inv = shape.clone().multiply(shape);
  const span = bud ? 0.083 : 0.062;

  let seed = 87761;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  for (let i = 0; i < count; i++) {
    const at = start + Math.floor(rnd() * (end - start));
    base.fromArray(source, at * 3);
    n.copy(base).divide(inv).normalize();
    tan
      .set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)
      .cross(n)
      .normalize();
    perp.crossVectors(n, tan);

    const width = span * (0.044 + rnd() * 0.078);
    const height = span * (0.32 + rnd() ** 1.8 * 0.72);
    const curl = (rnd() - 0.5) * height * 0.78;
    const sway = (rnd() - 0.5) * height * 0.42;
    const value = 0.24 + rnd() ** 1.8 * 1.45;

    base.addScaledVector(perp, (rnd() - 0.5) * 0.011);

    if (i % 8 === 0) {
      // Sample the same sculpted wall vertices as the ribbon brush.
      const size = height * 0.83 + span * 0.36;
      const pose = frame.makeBasis(perp, n, tan).scale(scale.setScalar(size));
      branches.setMatrixAt(i / 8, pose.setPosition(base));
    }
    const bend = (rnd() - 0.5) * height * 0.25;
    for (let j = 0; j <= segments; j++) {
      const t = j / segments;
      const v = i * vertices + 2 * j;
      const halfWidth = width * (1 - 0.84 * t * t);
      const light = value * (0.28 + 0.77 * t);
      pos
        .copy(base)
        .addScaledVector(n, height * t)
        .addScaledVector(perp, curl * t * t + bend * Math.sin(Math.PI * t))
        .addScaledVector(tan, sway * t * t + halfWidth)
        .toArray(positions, 3 * v);
      pos.addScaledVector(tan, -2 * halfWidth).toArray(positions, 3 * v + 3);
      uvs.set([0, t, 1, t], 2 * v);
      shades.fill(light, 3 * v, 3 * v + 6);
      if (j < segments) indices.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], 6 * (i * segments + j));
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new T.BufferAttribute(shades, 3));
  geo.setIndex(new T.BufferAttribute(indices, 1));

  const mat = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexColors: true,
  });
  mat.forceSinglePass = true;

  const normal = cameraViewMatrix.mul(vec4(positionLocal.div(vec3(inv)), 0)).xyz.normalize();
  const angle = normal.dot(positionViewDirection);
  const rimLight = normal
    .dot(vec3(-0.68, 0.72, 0.12))
    .abs()
    .pow(2.4);
  const backScatter = normal
    .dot(vec3(0.65, -0.45, -0.58))
    .max(0)
    .pow(2.2);

  // Smooth root-to-tip optical feathering eliminates hard triangle tips up close.
  const along = uv().y;
  const tipFeather = along.smoothstep(0.68, 1.0).oneMinus().mul(along.smoothstep(0.0, 0.12));
  const silhouetteWindow = angle
    .smoothstep(-0.18, 0.06)
    .mul(angle.smoothstep(0.23, 0.4).oneMinus());

  const crossSection = uv().x.sub(0.5).abs().smoothstep(0.08, 0.5).oneMinus();
  mat.opacityNode = materialOpacity.mul(silhouetteWindow).mul(tipFeather).mul(crossSection);
  mat.colorNode = mix(
    color('#1d7d96'),
    color('#a8fff4'),
    rimLight.mul(0.85).add(along.mul(0.32)).clamp(0, 1),
  )
    .add(color('#58e8ff').mul(backScatter.mul(0.45)))
    .mul(float(0.56).add(along.mul(0.75)))
    .mul(crossSection.mul(0.59).add(0.81))
    .add(color('#98ffe9').mul(along.sub(0.58).abs().smoothstep(0, 0.22).oneMinus().mul(0.52)));

  const mesh = new T.Mesh(geo, mat);
  mesh.renderOrder = 12;
  const diffuse = normalView.dot(vec3(-0.56, 0.71, 0.43)).max(0);
  const shiny = normalView
    .dot(vec3(-0.31, 0.43, 0.84))
    .max(0)
    .pow(14);
  sugar.colorNode = vec3(1, 1, 1).mul(diffuse.mul(0.72).add(0.14)).add(shiny.mul(0.6));
  sugar.opacityNode = materialOpacity.mul(silhouetteWindow);
  branches.renderOrder = 13;
  detailAt(branches, 'ultra');
  mesh.add(branches);
  return {
    mesh,
    opacity(value: number) {
      mat.opacity = sugar.opacity = value;
    },
  };
}

// A second scale of detail among the fine fibrils. Three short branches
// share their roots with a scalloped main chain. Sweep the links as one
// indexed surface per chain, so the cost stays low along the silhouette.
function branchedMannan() {
  const coords: number[] = [],
    faces: number[] = [],
    tint: number[] = [];
  function chain(point: (t: number) => T.Vector3, units: number, width: number) {
    const n = 3 * units;
    const sides = 5;
    const axis = point(1).sub(point(0)).normalize();
    const x = axis
      .clone()
      .cross(new V(0, 0, 1))
      .normalize();
    const z = x.clone().cross(axis);
    for (let j = 0; j <= n; j++) {
      const center = point(j / n);
      const r = width * (j === n ? 0.08 : j % 3 ? 1 : 0.54);
      const start = coords.length / 3;
      for (let k = 0; k < sides; k++) {
        const a = (2 * Math.PI * k) / sides;
        const p = center
          .clone()
          .addScaledVector(x, r * Math.cos(a))
          .addScaledVector(z, r * Math.sin(a));
        coords.push(p.x, p.y, p.z);
        const c = new T.Color(j >= n - 2 ? '#fff0b6' : j % 3 ? '#7df3d7' : '#187e93');
        tint.push(c.r, c.g, c.b);
        const u = start + k,
          v = start + ((k + 1) % sides);
        if (j) faces.push(u - sides, u, v, u - sides, v, v - sides);
      }
    }
  }
  const trunk = (t: number) => new V(0.075 * Math.sin(6 * t), t, 0.13 * t * t);
  chain(trunk, 6, 0.087);
  for (const [i, t] of [0.23, 0.5, 0.72].entries()) {
    const a = i * 2.39;
    chain(
      (f) => trunk(t).add(new V(0.29 * Math.cos(a) * f, 0.28 * f * f, 0.29 * Math.sin(a) * f)),
      3,
      0.067,
    );
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(tint, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

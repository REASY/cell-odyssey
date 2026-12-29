import * as T from 'three/webgpu';
import { cameraPosition, materialOpacity, positionWorld, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { direction, sequence } from './detail';
import { motherAxes, budDirection } from './geometry';
import { detailAt } from './structure';
import { microSurface } from './optics';

const V = T.Vector3;
const { sin, cos, PI } = Math;

// A half-pipe on the cytosolic side of the plasma membrane. Local +Y
// points out of the cell. The protein lattice follows the trough all
// the way to the two ends where it tapers into the membrane.
function furrow() {
  const pieces: T.BufferGeometry[] = [];
  function add(geo: T.BufferGeometry, hex: string) {
    const c = new T.Color(hex);
    const n = geo.getAttribute('position').count;
    const colors = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) c.toArray(colors, 3 * i);
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    pieces.push(geo);
  }
  const site = (t: number, a: number, offset = 0) => {
    const r = 0.031 * (1 - 0.88 * t ** 6) + offset;
    return new V(0.147 * t, -r * cos(a) - 0.006 * t * t, r * sin(a) + 0.017 * sin(2.8 * t));
  };
  const sheet = new T.PlaneGeometry(2, PI, 28, 14);
  const vertices = sheet.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const p = site(vertices.getX(i), vertices.getY(i));
    vertices.setXYZ(i, p.x, p.y, p.z);
  }
  sheet.computeVertexNormals();
  add(sheet, '#096584');
  for (const sign of [-1, 1]) {
    const margin = Array.from({ length: 19 }, (_, i) => site(i / 9 - 1, sign * 1.54));
    add(new T.TubeGeometry(new T.CatmullRomCurve3(margin), 22, 0.0037, 5), '#3ebfae');
    for (let i = 0; i < 12; i++) {
      const t = (i - 5.5) * 0.152;
      const points = Array.from({ length: 9 }, (_, j) => {
        const a = (j - 4) * 0.37;
        return site(t + sign * a * 0.071, a, 0.0026);
      });
      add(
        new T.TubeGeometry(new T.CatmullRomCurve3(points), 9, 5e-3, 5),
        sign > 0 ? '#56d8c5' : '#5084ad',
      );
    }
  }
  return mergeGeometries(pieces);
}

export function eisosomes() {
  const mat = microSurface('#ffffff', 0.12, { roughness: 0.42, rimTint: '#88ebba' });
  mat.vertexColors = true;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.side = T.DoubleSide;
  mat.forceSinglePass = true;
  const axes = new V(...motherAxes);
  const axis = new V(...budDirection);
  const sites = Array.from({ length: 146 }, (_, i) => direction(i, 146)).filter(
    (p) => p.dot(axis) < 0.88,
  );
  const mesh = new T.InstancedMesh(furrow(), mat, sites.length);
  const rnd = sequence(54801);
  for (const [i, dir] of sites.entries()) {
    const n = dir.clone().divide(axes).normalize();
    const x = new V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(n).normalize();
    const frame = new T.Matrix4().makeBasis(x, n, x.clone().cross(n));
    frame.scale(new V(0.67 + 0.69 * rnd(), 1, 1));
    mesh.setMatrixAt(i, frame.setPosition(dir.multiply(axes).multiplyScalar(0.919)));
  }
  // Fade the near-side furrows with the rotating viewing window.
  const normal = positionWorld.div(vec3(axes).pow(2)).normalize();
  const facing = normal.dot(cameraPosition.sub(positionWorld).normalize());
  mat.opacityNode = materialOpacity.mul(facing.smoothstep(-0.02, 0.26).oneMinus()).mul(0.75);
  mesh.renderOrder = 2;
  detailAt(mesh, 'ultra');
  return mesh;
}

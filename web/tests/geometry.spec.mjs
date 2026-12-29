import { peroxisomes, oilSection } from '../src/space/sections.ts';
import { carriers, CargoMotors } from '../src/space/carriers.ts';
import { sequence } from '../src/space/detail.ts';
import { translationSite } from '../src/space/polysomes.ts';
import { brush } from '../src/space/brush.ts';
import { budER } from '../src/space/bud-er.ts';
import { membranes } from '../src/space/cisternae.ts';
import { vacuolarMembrane } from '../src/space/storage.ts';
import { tonoplastSection } from '../src/space/tonoplast.ts';
import { Traffic } from '../src/space/traffic.ts';
import {
  assemble,
  assemblyDetail,
  membranePair,
  respiratoryPair,
} from '../src/space/assemblies.ts';
import { renderSize } from '../src/space/resolution.ts';
import { indirectLight } from '../src/space/indirect.ts';
import { detailAt, showStructure, showsDetail } from '../src/space/structure.ts';
import { nuclearShell } from '../src/space/envelope.ts';
import * as T from 'three/webgpu';
import { pass } from 'three/tsl';
import { CellTour } from '../src/space/tour.ts';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { initSync, Tracer } from '../public/pkg/vita_wasm.js';
import {
  motherAxes,
  nucleusSphere,
  vacuoleSphere,
  gridWidth,
  gridPitch,
} from '../src/space/geometry.ts';

test('every displayed tracer voxel agrees with the mother, nuclear and vacuolar surfaces', () => {
  initSync({ module: readFileSync(new URL('../public/pkg/vita_wasm_bg.wasm', import.meta.url)) });
  const field = new Tracer();
  const positions = field.positions();
  field.free();
  const coordinates = Array.from(
    { length: gridWidth },
    (_, i) => (i + 0.5 - gridWidth / 2) * gridPitch,
  );
  let offset = 0;
  for (const z of coordinates)
    for (const y of coordinates)
      for (const x of coordinates) {
        const xyz = [x, y, z];
        if (Math.hypot(...xyz.map((v, i) => v / motherAxes[i])) > 1) continue;
        if (
          [nucleusSphere, vacuoleSphere].some(
            ({ center, radius }) => Math.hypot(...xyz.map((v, i) => v - center[i])) <= radius,
          )
        )
          continue;
        for (const v of xyz) {
          if (positions[offset] !== Math.fround(v))
            throw new Error('Voxel mismatch at ' + xyz.join(', ') + ' component ' + offset);
          offset++;
        }
      }
  expect(offset).toBe(positions.length);
  expect(offset / 3).toBe(12199);
});

test('tour visits only visible targets and finishes at the same time across frame rates', () => {
  for (const aspect of [0.52, 1.76]) {
    for (const dt of [1 / 60, 0.23]) {
      const tour = new CellTour(new Set(['mitochondria', 'golgi']));
      const visited = new Set();
      let elapsed = 0;
      for (; elapsed < 40; elapsed += dt) {
        const sample = tour.advance(dt, aspect);
        if (!sample) break;
        expect(sample.blend >= 0 && sample.blend <= 1).toBeTruthy();
        for (const stop of [sample.from, sample.to]) {
          expect(stop.range >= 1.35 && stop.range <= 60).toBeTruthy();
          if (stop.part) visited.add(stop.part);
        }
      }
      expect([...visited]).toEqual(['nucleus', 'lipids', 'vacuole', 'bud']);
      expect(Math.abs(elapsed - 24.8)).toBeLessThanOrEqual(dt + 1e-8);
    }
  }
});

test('live and still dimensions respect pixel density, texture limits and attachment area', () => {
  const viewport = { width: 1440, height: 900 };
  expect(renderSize(viewport, 2, 'eco', true, 8192)).toEqual(viewport);
  expect(renderSize(viewport, 2, 'high', true, 8192)).toEqual({ width: 2880, height: 1800 });
  expect(renderSize(viewport, 2, 'ultra', true, 8192)).toEqual({ width: 4320, height: 2700 });
  expect(renderSize(viewport, 1, 'png', true, 8192)).toEqual({ width: 7680, height: 4800 });
  expect(renderSize({ width: 400, height: 1600 }, 3, 'ultra', true, 4096)).toEqual({
    width: 1024,
    height: 4096,
  });
  for (const gpu of [true, false]) {
    const edge = gpu ? 4096 : 3072;
    const square = { width: 3000, height: 3000 };
    expect(renderSize(square, 3, 'high', gpu, 8192)).toEqual({ width: edge, height: edge });
    const still = renderSize(square, 3, 'png', gpu, 8192);
    expect(still.width * still.height).toBeLessThanOrEqual(gpu ? 40_000_000 : edge * edge);
  }
  expect(() => renderSize({ width: 0, height: 1 }, 2, 'high', true, 8192)).toThrow(
    'EmptyCellViewport',
  );
});

test('structural layers survive inheritance and leave picking and visibility intact', () => {
  const root = new T.Group();
  const base = new T.Mesh(),
    fine = new T.Mesh(),
    extra = new T.Mesh();
  const group = new T.Group();
  group.add(fine);
  detailAt(group, 'high');
  detailAt(extra, 'ultra');
  root.add(base, group, extra);
  const daughter = root.clone();
  const camera = new T.PerspectiveCamera();
  const visible = (object, layers) => {
    const meshes = [];
    object.traverseVisible((node) => {
      if (node.isMesh && node.layers.test(layers)) meshes.push(node.geometry);
    });
    return meshes;
  };
  for (const [mode, count] of [
    ['eco', 1],
    ['high', 2],
    ['ultra', 3],
    ['eco', 1],
  ]) {
    showStructure(camera, mode);
    expect(showsDetail(camera, 'ultra')).toBe(mode === 'ultra');
    expect(visible(root, camera.layers)).toHaveLength(count);
    expect(visible(daughter, camera.layers)).toHaveLength(count);
    expect(visible(root, new T.Raycaster().layers)).toEqual([base.geometry]);
  }
  daughter.visible = false;
  showStructure(camera, 'ultra');
  expect(visible(daughter, camera.layers)).toEqual([]);
});

test('indirect light requires a renderable packed colour attachment', () => {
  // A device without packed HDR rendering must keep the cheaper pipeline.
  const camera = new T.PerspectiveCamera();
  const capture = {
    getTextureNode() {
      throw new Error('Unexpected pass allocation');
    },
  };
  expect(indirectLight({ backend: {} }, capture, camera, 0.31)).toBeUndefined();
  const gpu = { backend: { isWebGPUBackend: true }, hasFeature: () => false };
  expect(indirectLight(gpu, capture, camera, 0.31)).toBeUndefined();
});

test('indirect light preserves its footprint across a tile and restores live sampling', () => {
  const camera = new T.PerspectiveCamera(45, 1.6, 0.1, 100);
  const capture = pass(new T.Scene(), camera);
  const renderer = {
    backend: { isWebGPUBackend: true },
    domElement: { height: 1200 },
    hasFeature: (name) => name === 'rg11b10ufloat-renderable',
  };
  const light = indirectLight(renderer, capture, camera, 0.31);
  const trace = light.ao.passNode;
  // The projection used by SSGI is based on the target height and the
  // nominal FOV. Removing half the image must not shrink the search radius.
  const footprint = () => {
    light.update(6);
    return trace.radius.value * renderer.domElement.height;
  };
  const before = footprint();
  expect(trace.resolutionScale).toBe(0.5);
  expect(trace.useTemporalFiltering).toBe(false);
  camera.setViewOffset(1920, 1200, 960, 0, 960, 600);
  renderer.domElement.height = 600;
  expect(footprint()).toBeCloseTo(before);
  expect(trace.resolutionScale).toBe(1);
  camera.clearViewOffset();
  renderer.domElement.height = 1200;
  expect(footprint()).toBeCloseTo(before);
  expect(trace.resolutionScale).toBe(0.5);
  light.dispose();
  capture.dispose();
});

test('respiratory assemblies span the membrane in the same frame at both scales', () => {
  const simple = respiratoryPair(false);
  const detailed = respiratoryPair(true);
  expect(detailed.index.count).toBeGreaterThan(simple.index.count);
  for (const geometry of [simple, detailed]) {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    expect(min.y).toBeLessThan(-0.004);
    expect(max.y).toBeGreaterThan(0.008);
    expect(min.x).toBeCloseTo(-max.x, 3);
    expect(max.x - min.x).toBeCloseTo(0.029, 2);
    expect(geometry.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
    expect(geometry.getAttribute('color').count).toBe(geometry.getAttribute('position').count);
  }
});

// Oppositely wound neighbours cancel. The residual half-edges are
// precisely the places a cut membrane needs a joining wall.
function boundaryEdges(geometry) {
  const n = geometry.getAttribute('position').count;
  const ids = geometry.index.array;
  const remaining = new Set();
  for (let i = 0; i < ids.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = ids[i + j],
        b = ids[i + ((j + 1) % 3)];
      if (a === b || a >= n || b >= n) throw new Error('Invalid mesh edge');
      if (!remaining.delete(b * n + a)) remaining.add(a * n + b);
    }
  }
  return [...remaining].map((key) => [Math.floor(key / n), key % n]);
}

test('fenestrated cisternae stay closed and near the three cargo origins', () => {
  const er = new T.Group(),
    golgi = new T.Group();
  membranes(er, golgi, { setOriented() {}, update() {} }, () => new T.MeshBasicMaterial());
  for (const group of [er, golgi]) {
    const mesh = group.children[0];
    expect(boundaryEdges(mesh.geometry)).toHaveLength(0);
    expect(mesh.geometry.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
  }
  const pos = golgi.children[0].geometry.getAttribute('position');
  const vertex = new T.Vector3();
  for (const cable of new Traffic().snapshot().cables) {
    const origin = new T.Vector3(...cable[0]);
    let dist = Infinity;
    for (let i = 0; i < pos.count; i++)
      dist = Math.min(dist, vertex.fromBufferAttribute(pos, i).distanceTo(origin));
    expect(dist).toBeLessThan(0.1);
  }
});

test('the tonoplast lip joins both skins and Diffusion restores its spherical exclusion', () => {
  const group = new T.Group();
  const switchField = vacuolarMembrane(group);
  const [outer, inner, detail] = group.children;
  const skin = outer.geometry,
    lining = inner.geometry;
  const cut = detail.children.find(
    (mesh) => mesh.isMesh && !mesh.isInstancedMesh && mesh.layers.isEnabled(0),
  ).geometry;
  const edges = boundaryEdges(skin);
  expect(edges.length).toBeGreaterThan(0);
  expect(boundaryEdges(lining)).toEqual(edges);
  const rim = cut.getAttribute('position');
  expect(rim.count).toBe(2 * edges.length);
  const at = (attr, i) => new T.Vector3().fromBufferAttribute(attr, i);
  const vertices = new Set(edges.map(([a]) => a));
  for (const [leaflet, mesh] of [outer, inner].entries()) {
    const pos = mesh.geometry.getAttribute('position');
    for (let i = leaflet; i < rim.count; i += 2) {
      const p = at(rim, i);
      const match = [...vertices].find((j) => at(pos, j).multiply(mesh.scale).distanceTo(p) < 1e-6);
      if (match === undefined) throw new Error('Open membrane seam at vertex ' + i);
    }
  }
  switchField(true);
  expect(outer.geometry.type).toBe('SphereGeometry');
  expect(outer.scale.x).toBe(vacuoleSphere.radius);
  expect(detail.visible).toBe(false);
  switchField(false);
  expect(outer.geometry).toBe(skin);
  expect(inner.geometry).toBe(lining);
  expect(detail.visible).toBe(true);
  const uncut = new T.BoxGeometry(0.1, 0.1, 0.1).translate(0, 0, -0.6);
  expect(() => tonoplastSection(uncut)).toThrow('MissingTonoplastRim');
});

test('bud ER closes around its lumen and only docks ribosomes on the inward face', () => {
  const sites = [];
  const er = budER({
    setOriented(i, p, normal) {
      sites[i] = { p, normal };
    },
    update(n) {
      expect(n).toBe(sites.length);
    },
  });
  const mesh = er.children[0];
  expect(boundaryEdges(mesh.geometry)).toHaveLength(0);
  const positions = mesh.geometry.getAttribute('position');
  const radii = Array.from({ length: positions.count }, (_, i) =>
    new T.Vector3().fromBufferAttribute(positions, i).length(),
  );
  expect(Math.min(...radii)).toBeGreaterThan(0.7);
  expect(Math.max(...radii)).toBeLessThan(0.9);
  expect(sites.length).toBeGreaterThan(0);
  expect(sites.every(({ p, normal }) => p.dot(normal) < 0)).toBe(true);
  const camera = new T.PerspectiveCamera();
  showStructure(camera, 'eco');
  expect(camera.layers.test(mesh.layers)).toBe(false);
  showStructure(camera, 'high');
  expect(camera.layers.test(mesh.layers)).toBe(true);
});

test('the nuclear cutaway is watertight around each open pore', () => {
  const { geometry, pores } = nuclearShell(nucleusSphere.radius);
  const pos = geometry.getAttribute('position'),
    indices = geometry.index.array;
  const at = (i) => new T.Vector3().fromBufferAttribute(pos, i);
  const edges = new Set();
  for (let j = 0; j < indices.length; j += 3) {
    const tri = new T.Triangle(...[0, 1, 2].map((k) => at(indices[j + k])));
    if (!(tri.getArea() > 1e-10)) throw new Error('Collapsed triangle ' + j / 3);
    for (let k = 0; k < 3; k++) {
      const a = indices[j + k],
        b = indices[j + ((k + 1) % 3)];
      const key = a * pos.count + b;
      if (edges.has(key)) throw new Error('Duplicate directed edge ' + key);
      edges.add(key);
    }
  }
  for (const key of edges) {
    const a = Math.floor(key / pos.count),
      b = key - a * pos.count;
    if (!edges.has(b * pos.count + a)) throw new Error('Unmatched edge ' + key);
  }
  expect(pores.length).toBe(106);
  // Each tunnel adds one handle to the closed, orientable shell.
  expect(pos.count - edges.size / 2 + indices.length / 3).toBe(2 - 2 * pores.length);
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }));
  const hits = (center, normal) =>
    new T.Raycaster(
      center.clone().addScaledVector(normal, 0.1),
      normal.clone().negate(),
      0,
      0.22,
    ).intersectObject(mesh).length;
  expect(pores.filter(({ center, normal }) => hits(center, normal))).toHaveLength(0);
  const { center, normal } = pores[0];
  const flank = new T.Vector3(0, 1, 0).cross(normal).normalize();
  expect(hits(center.clone().addScaledVector(flank, 0.08), normal)).toBeGreaterThanOrEqual(2);
});

test('assembly detail follows projected size independently for an inherited copy', () => {
  const root = new T.Group();
  const mother = new T.Group();
  const overview = membranePair(false),
    close = membranePair(true);
  expect(close.index.count).toBeGreaterThan(overview.index.count);
  const pose = new T.Matrix4().makeScale(0.04, 0.04, 0.04);
  assemble(mother, [pose], { overview, close, diameter: 0.04 });
  const bud = mother.clone();
  bud.scale.setScalar(0.25);
  root.add(mother, bud);
  const resolve = assemblyDetail(root);
  const camera = new T.PerspectiveCamera(45, 1, 0.035, 140);
  camera.position.z = 5;
  camera.updateMatrixWorld();
  resolve(camera, 500);
  expect(mother.children[0].geometry).toBe(overview);
  resolve(camera, 1600);
  expect(mother.children[0].geometry).toBe(close);
  expect(bud.children[0].geometry).toBe(overview);
  // The projected size must stay consistent when the export lens is tiled.
  camera.setViewOffset(1600, 1600, 800, 800, 800, 800);
  resolve(camera, 800);
  expect(mother.children[0].geometry).toBe(close);
  camera.clearViewOffset();
  resolve(camera, 500);
  expect(mother.children[0].geometry).toBe(overview);
  expect([...mother.children[0].instanceMatrix.array]).toEqual(pose.elements.map(Math.fround));
});

test('cinema preserves molecule positions across zoom levels, exports and animation updates', async () => {
  const { Batch, molecularDetail } = await import('../src/cinema/molecules.ts');
  const root = new T.Group();
  const camera = new T.PerspectiveCamera(32, 1, 0.04, 96);
  camera.position.z = 16;
  const bodies = new Batch(root, 1, 'protein');
  bodies.add(new T.Vector3(), 0.5, '#ffa941');
  expect(() => bodies.add(new T.Vector3(), 1, '#ffffff')).toThrow(/batch is full/);
  bodies.commit();
  const mesh = root.children[0];
  const pose = mesh.instanceMatrix.array.slice();
  const resolve = molecularDetail(root);
  const triangles = (h) => {
    resolve(camera, h);
    return mesh.geometry.index.count / 3;
  };
  const base = triangles(300);
  const fine = triangles(1100);
  const macro = triangles(4800);
  expect(base).toBeLessThan(fine);
  expect(fine).toBeLessThan(macro);
  expect(mesh.instanceMatrix.array).toEqual(pose);
  camera.setViewOffset(7680, 4800, 1600, 1000, 1600, 1000);
  expect(triangles(1000)).toBe(macro);
  camera.clearViewOffset();
  expect(triangles(300)).toBe(base);
  bodies.add(new T.Vector3(2, 1, -2), 0.01, '#7fd9fa');
  bodies.commit();
  expect(triangles(4800)).toBe(base);
  expect(mesh.boundingSphere.containsPoint(new T.Vector3(2, 1, -2))).toBe(true);
});

test('oil and peroxisome windows have closed rims with different interior depths', () => {
  const oil = new T.Group(),
    matrix = new T.Group();
  const inWindow = oilSection(oil, new T.Vector3(), 0.148);
  const anchor = peroxisomes(matrix);
  expect(matrix.children).toHaveLength(4);
  expect(anchor.equals(matrix.children[0].position)).toBe(true);
  const droplet = oil.children[0];
  const front = new T.Vector3(0, 0, 1).applyQuaternion(droplet.quaternion);
  expect(inWindow(front)).toBe(true);
  expect(inWindow(front.negate())).toBe(false);
  for (const body of [droplet, ...matrix.children]) {
    const skin = body.children[0];
    expect(boundaryEdges(skin.geometry)).toHaveLength(0);
    expect(skin.geometry.attributes.normal.array.every(Number.isFinite)).toBe(true);
    // In the local frame, a ray into the aperture meets the exposed
    // core of the oil or the opposite wall of the peroxisome.
    const ray = new T.Raycaster(new T.Vector3(0.02, 0.01, 2), new T.Vector3(0, 0, -1));
    const hit = ray.intersectObject(skin, false)[0];
    if (body === droplet) expect(hit.point.z).toBeCloseTo(0.28, 1);
    else expect(hit.point.z).toBeLessThan(-0.9);
    const headRow = body.children[1].children[0].geometry;
    expect(headRow.instanceCount).toBe(body === droplet ? 140 : 280);
  }
});

test('carrier coats use the membrane transforms through drift, replay and separation', () => {
  const cargo = new T.InstancedMesh(new T.SphereGeometry(), new T.MeshBasicMaterial(), 3);
  const suspended = new T.Group();
  const layers = carriers(suspended, cargo, sequence(57));
  const camera = new T.PerspectiveCamera();
  const start = layers.anchor();
  expect(suspended.children).toHaveLength(2);
  for (const host of [...suspended.children, cargo]) {
    expect(host.children).toHaveLength(2);
    expect(host.children.every((m) => m.instanceMatrix === host.instanceMatrix)).toBe(true);
    for (const [mode, count] of [
      ['eco', 0],
      ['high', 1],
      ['ultra', 2],
    ]) {
      showStructure(camera, mode);
      expect(host.children.filter((m) => m.layers.test(camera.layers))).toHaveLength(count);
    }
  }
  cargo.count = 0;
  layers.update(1);
  expect(layers.anchor().distanceTo(start)).toBeGreaterThan(0.01);
  expect(cargo.children.map((m) => m.count)).toEqual([0, 0]);
  cargo.count = 3;
  layers.update(0);
  expect(layers.anchor().equals(start)).toBe(true);
  expect(cargo.children.map((m) => m.count)).toEqual([3, 3]);
});

test('each motor faces its own cargo and vanishes during tethering and separation', () => {
  const group = new T.Group(),
    traffic = new Traffic();
  const motors = new CargoMotors(group);
  const mesh = group.children[0],
    pose = new T.Matrix4();
  for (const [dt, drive, separation] of [
    [0, 0, 0],
    [0.5, 1, 0],
    [1.25, 1, 0],
    [3, 1, 0],
    [1, 1, 1],
  ]) {
    const frame = traffic.advance(dt, drive, 0.43, separation);
    motors.update(frame);
    const moving = frame.vesicles.filter((v) => v.phase !== 'docked');
    expect(mesh.count).toBe(moving.length);
    for (const [index, v] of moving.entries()) {
      mesh.getMatrixAt(index, pose);
      expect(pose.determinant()).toBeCloseTo(1);
      const start = new T.Vector3().setFromMatrixPosition(pose);
      expect(start.distanceTo(new T.Vector3(...v.motor))).toBeLessThan(1e-6);
      const end = new T.Vector3(0, 0.02, 0).applyMatrix4(pose);
      expect(end.distanceTo(new T.Vector3(...v.position))).toBeCloseTo(v.radius, 6);
    }
  }
  expect(mesh.count).toBe(0);
});

test('polysome subunits straddle their message at both mesh resolutions', () => {
  const root = new T.Group();
  translationSite(root);
  const strand = root.children[0].children.find((child) => !child.isInstancedMesh);
  const poses = root.children[0].children.filter((child) => child.isInstancedMesh);
  const camera = new T.PerspectiveCamera(31, 1, 0.03, 60);
  camera.position.set(0, 0, 6);
  camera.updateMatrixWorld();
  const update = assemblyDetail(root);
  const p = new T.Vector3(),
    pose = new T.Matrix4();
  const sizes = [];
  for (const height of [100, 3600]) {
    update(camera, height);
    sizes.push(poses[0].geometry.index.count);
    const pos = strand.geometry.attributes.position;
    for (const batch of poses) {
      for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, pose);
        const cleft = new T.Vector3(0, 0.35, 0.24).applyMatrix4(pose);
        let nearest = Infinity;
        for (let j = 0; j < pos.count; j++)
          nearest = Math.min(nearest, p.fromBufferAttribute(pos, j).distanceTo(cleft));
        expect(nearest).toBeLessThan(0.009);
      }
    }
  }
  expect(sizes[1]).toBeGreaterThan(sizes[0]);
});

test('the branched wall brush grows with the bud and follows wall opacity', () => {
  const source = new Float32Array([0, 1, 0, 0, -1, 0, 1, 0, 0]);
  const coat = brush(source, 0, 3, true);
  const branches = coat.mesh.children[0];
  const camera = new T.PerspectiveCamera();
  showStructure(camera, 'high');
  expect(branches.layers.test(camera.layers)).toBe(false);
  showStructure(camera, 'ultra');
  expect(branches.layers.test(camera.layers)).toBe(true);
  coat.mesh.scale.setScalar(0.7);
  coat.mesh.updateMatrixWorld();
  expect(branches.matrixWorld.getMaxScaleOnAxis()).toBeCloseTo(0.7);
  expect(branches.instanceMatrix.array.every(Number.isFinite)).toBe(true);
  coat.opacity(0);
  expect(branches.material.opacity).toBe(0);
  coat.opacity(0.6);
  expect(branches.material.opacity).toBe(0.6);
});

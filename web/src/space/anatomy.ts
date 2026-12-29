import { handheld } from './resolution';
import { translationSite } from './polysomes';
// Local coordinates in µm. Surface detail and marker counts are illustrative.
// Stable group identities keep visibility and selection out of the physical models.
import { budCortex, cortex, cytosol } from './cytoplasm';
import { budER } from './bud-er';
import { detailAt } from './structure';
import { actinPatch, assemble, assemblyDetail, ribosome } from './assemblies';
import { Detail, sequence } from './detail';
import { motherAxes, nucleusSphere, vacuoleSphere, budDirection, budFrame } from './geometry';
import { CargoMotors, carriers } from './carriers';
import { peroxisomes } from './sections';
import { droplets, lipidDroplets, vacuolarMembrane } from './storage';
import { buildNucleus } from './nucleus';
import { membranes, ribosome80SGeometry, type RibosomeDock } from './cisternae';
import { mitochondria } from './mitochondria';
import {
  addCorticalActin,
  embedGlucoseTransporters,
  populateCytosolMachinery,
} from './macromolecules';
import * as T from 'three/webgpu';
import {
  surface,
  microSurface,
  film,
  marker,
  markerHalo,
  streak,
  Stains,
  cutPlaneState,
} from './optics';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { parts, type Part } from './catalog';
import { cargoCapacity, Traffic, type TrafficSnapshot } from './traffic';
import type { Reaction } from './sources';
import type { Locus } from './reactions';
import { Volume } from './volume';

const V = T.Vector3;
const { sin, cos, PI } = Math;
const TAU = 2 * PI;
const mother = new V(...motherAxes);
const nuclear = new V(...nucleusSphere.center);
const vacuolar = new V(...vacuoleSphere.center);
const axis = new V(...budDirection);
const forward = new V(0, 0, 1);
const upAxis = new V(0, 1, 0);

function ball(group: T.Object3D, p: T.Vector3, r: number, material: T.Material, segments = 48) {
  const mesh = new T.Mesh(new T.SphereGeometry(1, segments, segments / 2), material);
  mesh.scale.setScalar(r);
  mesh.position.copy(p);
  group.add(mesh);
  return mesh;
}

// Helical filamentous F-actin bundles winding around the exact traffic centerline.
function cable(points: T.Vector3[], lane: number, rings: CableRing[]) {
  const path = new T.CatmullRomCurve3(points);
  const n = handheld ? 24 : 64;
  const frames = path.computeFrenetFrames(n, false);
  return Array.from({ length: 4 }, (_, j) => {
    const thread = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const theta = t * TAU * 7.2 + (j * TAU) / 4 + 0.28 * sin(t * 17 + j);
      const radius = 0.0095 + 0.0055 * sin(t * 14 + j) ** 2;
      return path
        .getPointAt(t)
        .addScaledVector(frames.normals[i]!, radius * cos(theta))
        .addScaledVector(frames.binormals[i]!, radius * sin(theta));
    });
    const strand = new T.CatmullRomCurve3(thread);
    const segments = n * 2;
    for (let i = 0; i <= segments; i++) {
      // Tube rings are evenly spaced by strand length. Trace that mapping
      // back through the helix to its position on the traffic polyline.
      const u = strand.getUtoTmapping(i / segments);
      const index = path.getUtoTmapping(u) * (points.length - 1);
      const a = Math.min(points.length - 2, Math.floor(index));
      rings.push({ lane, a, t: index - a });
    }
    return new T.TubeGeometry(strand, segments, j === 0 ? 0.0072 : 0.005, cableSides);
  });
}

const cableSides = 5;
type CableRing = { lane: number; a: number; t: number };

// The fan into the bud moves as it grows. Slide whole rings with the
// centerline so the helix, diameter and material survive every frame.
function actinCables(group: T.Group) {
  const reference = new Traffic(0.55).snapshot().cables;
  const rings: CableRing[] = [];
  const pieces = reference.flatMap((c, i) =>
    cable(
      c.map((p) => new V(...p)),
      i,
      rings,
    ),
  );
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  const position = geometry.getAttribute('position');
  const rest = position.array.slice();
  const material = surface('#2cc49c', 0.2, 0.7, {
    roughness: 0.24,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
    sssTint: '#52e8c8',
    sssStrength: 0.75,
    iridescence: 0.26,
    relief: 0.08,
  });
  group.add(new T.Mesh(geometry, material));
  return (tracks: TrafficSnapshot['cables']) => {
    for (let i = 0; i < rings.length; i++) {
      const { lane, a, t } = rings[i]!;
      const src = reference[lane]!,
        dst = tracks[lane]!;
      for (let k = 0; k < 3; k++) {
        const delta =
          (1 - t) * (dst[a]![k]! - src[a]![k]!) + t * (dst[a + 1]![k]! - src[a + 1]![k]!);
        const start = i * (cableSides + 1) * 3 + k;
        for (let j = start; j <= start + cableSides * 3; j += 3)
          position.array[j] = rest[j]! + delta;
      }
    }
    position.needsUpdate = true;
    geometry.computeBoundingSphere();
  };
}

class Beads {
  readonly mesh: T.InstancedMesh;
  private transform = new T.Matrix4();
  constructor(group: T.Object3D, size: number, mat: T.Material, detail = 0) {
    // A shared normal per vertex keeps the small instanced spheres smooth.
    // Removing the UV seams allows the GPU to reuse transformed vertices.
    const sphere = new T.IcosahedronGeometry(1, handheld ? Math.min(detail, 1) : detail);
    sphere.deleteAttribute('uv');
    sphere.setAttribute('normal', sphere.getAttribute('position'));
    this.mesh = new T.InstancedMesh(mergeVertices(sphere), mat, size);
    this.mesh.frustumCulled = false;
    group.add(this.mesh);
  }
  set(i: number, p: T.Vector3, r: number, tint?: T.Color) {
    this.mesh.setMatrixAt(i, this.transform.makeScale(r, r, r).setPosition(p));
    if (tint) this.mesh.setColorAt(i, tint);
  }
  update(n: number) {
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// Instanced asymmetric 80S ribosomes (60S + 40S subunits) oriented along ER normals.
class RibosomeBatch implements RibosomeDock {
  private readonly poses: T.Matrix4[] = [];
  private readonly q = new T.Quaternion();
  private readonly spinQ = new T.Quaternion();
  private readonly scale = new V();

  constructor(
    private readonly group: T.Group,
    private readonly batches: T.InstancedMesh[],
  ) {}

  setOriented(i: number, p: T.Vector3, normal: T.Vector3, spin: number, r: number) {
    this.q.setFromUnitVectors(upAxis, normal);
    this.spinQ.setFromAxisAngle(upAxis, spin);
    this.q.multiply(this.spinQ);
    this.scale.setScalar(r);
    this.poses[i] = new T.Matrix4().compose(p, this.q, this.scale);
  }

  update(n: number) {
    const first = this.group.children.length;
    assemble(this.group, this.poses.slice(0, n), {
      overview: ribosome80SGeometry(),
      close: ribosome(),
      diameter: 0.042,
      pickable: true,
    });
    for (const item of this.group.children.slice(first))
      if (item instanceof T.InstancedMesh) this.batches.push(item);
  }
}

class LitMarkers extends Beads {
  private readonly halos: T.InstancedMesh;
  private readonly sites: T.InstancedBufferAttribute;
  private readonly colors: T.InstancedBufferAttribute;
  private readonly color: T.Color;

  constructor(group: T.Group, count: number, tint = '#ffffff', detail = 2) {
    super(group, count, marker(tint), detail);
    this.color = new T.Color(tint);
    this.sites = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.colors = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const geometry = new T.PlaneGeometry();
    geometry.setAttribute('haloSite', this.sites);
    geometry.setAttribute('haloColor', this.colors);
    this.halos = new T.InstancedMesh(geometry, markerHalo(), count);
    this.halos.frustumCulled = false;
    this.halos.raycast = () => {};
    this.halos.renderOrder = 5;
    group.add(this.halos);
  }

  override set(i: number, p: T.Vector3, radius: number, tint?: T.Color) {
    super.set(i, p, radius, tint);
    this.sites.setXYZW(i, p.x, p.y, p.z, radius);
    const c = tint ?? this.color;
    this.colors.setXYZ(i, c.r, c.g, c.b);
  }

  override update(count: number) {
    super.update(count);
    this.halos.count = count;
    this.sites.needsUpdate = true;
    this.colors.needsUpdate = true;
  }
}

class FluxMarkers extends LitMarkers {
  private readonly tails: T.InstancedMesh;
  private readonly pose = new T.Matrix4();
  private readonly direction = new V();
  private readonly spin = new T.Quaternion();
  private readonly up = new V(0, 1, 0);
  private readonly size = new V();
  private readonly midpoint = new V();
  constructor(group: T.Group, count: number, tint = '#ffffff') {
    super(group, count, tint, 6);
    this.tails = new T.InstancedMesh(
      new T.CylinderGeometry(0.82, 0.06, 1, 12, 1, true),
      streak(tint),
      count,
    );
    this.tails.frustumCulled = false;
    this.tails.renderOrder = 5;
    this.tails.raycast = () => {};
    group.add(this.tails);
  }

  trace(
    index: number,
    p: T.Vector3,
    radius: number,
    tangent: T.Vector3,
    trailLen: number,
    tint?: T.Color,
  ) {
    super.set(index, p, radius, tint);
    this.direction.copy(tangent).normalize();
    this.spin.setFromUnitVectors(this.up, this.direction);
    this.midpoint.copy(p).addScaledVector(this.direction, -trailLen * 0.5);
    this.size.set(radius * 0.85, Math.max(1e-6, trailLen), radius * 0.85);
    this.tails.setMatrixAt(index, this.pose.compose(this.midpoint, this.spin, this.size));
    if (tint) this.tails.setColorAt(index, tint);
  }
  override update(count: number) {
    super.update(count);
    this.tails.count = count;
    this.tails.instanceMatrix.needsUpdate = true;
    if (this.tails.instanceColor) this.tails.instanceColor.needsUpdate = true;
  }
}

// Smaller bodies suspended in the lumen.
function lumen(group: T.Group, rnd: () => number) {
  group.position.copy(vacuolar);

  const autophagic = new Beads(
    group,
    46,
    surface('#127a8e', 0.06, 0.15, {
      roughness: 0.16,
      clearcoat: 0.96,
      clearcoatRoughness: 0.08,
      sssTint: '#2ae0dc',
      sssStrength: 0.72,
      iridescence: 0.24,
      relief: 0.1,
    }),
    2,
  );
  for (let i = 0; i < 46; i++) {
    const p = new V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)
      .normalize()
      .multiplyScalar(0.54 * rnd() ** 0.44);
    autophagic.set(i, p, i < 8 ? 0.032 + rnd() * 0.038 : 0.011 + rnd() * 0.019);
  }
  autophagic.update(46);
}

// Suspended on the inner face of the neck. Fine crossbars leave the
// cargo routes visible when the cutaway is open.
function buildSeptinCollar(septum: T.Group) {
  const d = new Detail();
  const at = (a: number, z: number) => {
    const radius = 0.326 + z * z * 2.6 + 0.008 * sin(8 * a + z * 12);
    return new V(radius * cos(a), radius * sin(a), z);
  };
  for (const offset of [-0.086, -0.03, 0.03, 0.086]) {
    const ring = [];
    for (let j = 0; j < 104; j++) {
      const a = (TAU * j) / 104;
      const p = at(a, offset + 0.009 * sin(5 * a));
      ring.push(p);
      d.bead(p, 0.011, j % 4 ? '#1acca9' : '#a6ffe2', 0.19);
    }
    d.strand(ring, 0.006, '#26968d', 104, true);
  }
  for (let k = 0; k < 26; k++) {
    const line = [];
    for (let j = 0; j <= 8; j++) {
      const p = at((k * TAU) / 26 + (j - 4) * 0.021, 0.021 * (j - 4));
      if (j === 0 || j === 8) d.complex(p, 0.015, '#e5a451', '#fff2b8', k + j);
      line.push(p);
    }
    d.strand(line, 0.0055, '#78f1ce');
  }
  d.draw(septum);
  // Resolve paired axial filaments along the neck with staggered
  // subunits. The inner face frames the three active cargo lanes.
  const pairs = new Detail();
  const rods = new Detail();
  for (let k = 0; k < 42; k++) {
    for (const side of [-1, 1]) {
      const strand = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24 - 0.5;
        const a = (k * TAU) / 42 + 0.023 * side + 0.07 * t + 0.014 * sin(k * 3.17 + 5 * t);
        const p = at(a, t * 0.246);
        strand.push(p);
        const unit = Math.abs((i % 8) - 3.5);
        const tint = unit < 1 ? '#ffca8a' : unit < 2 ? '#49b9e2' : unit < 3 ? '#00b3aa' : '#91ffe1';
        pairs.bead(p, 0.0069, tint, 0.19);
      }
      rods.strand(strand, 0.0046, '#39a5ad', 24);
    }
  }
  rods.drawAt(septum, 'high');
  pairs.drawAt(septum, 'ultra');
  septum.quaternion.setFromUnitVectors(forward, axis);
  septum.position.copy(axis).multiplyScalar(2.425);
}

export type Motion = {
  biology?: {
    occupancy: number;
    translation: number;
    pump: number;
    vacuole: number;
    glucose: number;
    pyruvate: number;
    atp: number;
    oxygen: number;
    respiration: number;
    field: number[] | undefined;
    layer: import('./cell-motion').Layer;
  };
  projection?: boolean;
  micronsPerUnit?: number;
  turnover?: number;
  budRadius: number;
  // In Live cell the camera and daughter nucleus follow growth between samples.
  interpolatedBudRadius?: number;
  separation: number;
  nucleus: number;
  damage: number;
  voltage: number;
  uptake: number;
  flow: number;
  traffic: TrafficSnapshot;
  atp: number;
  pyruvate: number;
  highlight?: { reaction: Reaction; locus: Locus };
};

function envelope(parent: T.Group, scale: T.Vector3) {
  const outer = ball(parent, new V(), 1, film('wall', '#12566e', '#83fcff', 0.38, 0.012), 96);
  outer.scale.copy(scale);
  outer.renderOrder = 10;
  const inner = ball(parent, new V(), 1, film('cytosol', '#0b1e30', '#247b92', 0.97, 1), 96);
  inner.scale.copy(scale).multiplyScalar(0.975);
  inner.renderOrder = 1;
  const layer = ball(parent, new V(), 1, film('inner', '#044456', '#4edcdc', 0.72, 0.006), 96);
  layer.scale.copy(scale).multiplyScalar(0.952);
  layer.renderOrder = 9;
  return [outer, inner, layer];
}
function layerGroups() {
  const groups = {} as Record<Part, T.Group>;
  for (const part of parts) {
    const group = new T.Group();
    group.name = part;
    groups[part] = group;
  }
  return groups;
}

export class Anatomy {
  private readonly vacuoleBoundary: (field: boolean) => void;
  private readonly peroxisomeAnchor: T.Vector3;
  private readonly batches: T.InstancedMesh[] = [];
  private readonly translating: T.Vector3[];
  private readonly translationAnchor: T.Vector3;
  private readonly lipidAnchor: T.Vector3;
  readonly stains = new Stains();
  readonly root = new T.ClippingGroup();
  readonly layers = layerGroups();
  readonly cut = new T.Plane();
  private readonly shells: ReturnType<typeof envelope>;
  private readonly light: ReturnType<typeof mitochondria>;
  private readonly daughter = new T.Group();
  private readonly inherited = new T.Group();
  private readonly corticalER: T.Group;
  private readonly budRibosomes = new T.Group();
  private readonly septum = new T.Group();
  private readonly speckles = new T.MeshBasicMaterial({
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
  });
  private inheritedGrowth = 0;
  private readonly cableGroup = new T.Group();
  private readonly active: LitMarkers;
  private readonly oxygen: LitMarkers;
  private readonly pump: LitMarkers;
  private readonly vacPump: LitMarkers;
  private cargoAnchor: T.Vector3 | undefined;
  private readonly cargo = new LitMarkers(this.layers.vesicles, cargoCapacity, '#ffe270', 4);
  private readonly motors = new CargoMotors(this.layers.vesicles);
  private readonly carriers: ReturnType<typeof carriers>;
  private readonly patches = new T.InstancedMesh(
    actinPatch(),
    microSurface('#ffffff', 0.117, { roughness: 0.35, rimTint: '#87f4cd' }),
    12,
  );
  private readonly patchRotation = new T.Quaternion();
  private readonly patchPose = new T.Matrix4();
  private readonly shuttles: FluxMarkers;
  private readonly glucose: FluxMarkers;
  private readonly importDir = new V(1, 0, 0);
  private readonly tangent = new V();
  private readonly wallDots: Beads;
  private readonly injury: Beads;
  private readonly waste: T.Vector3[] = [];
  readonly volume = new Volume();
  private readonly point = new V();
  private readonly nextPoint = new V();
  private readonly motorTo = new V();

  activeSite: { position: T.Vector3; activity?: { reaction: Reaction; flow: number } } | undefined;
  private readonly ATP = new T.Color('#ffe57f');
  private readonly pyr = new T.Color('#ff85bc');
  private trackSize = 0;
  private resizeCables?: ReturnType<typeof actinCables>;
  private connected = false;
  private budAxis = new V();
  private hidden = new Set<Part>();

  private readonly closeups: Array<(camera: T.PerspectiveCamera, height: number) => void> = [];

  // Defer dense repeated machinery until its features resolve. Each group
  // is built at most once and has its own projection-dependent batch LOD.
  private machinery(part: Part, feature: number, build: (group: T.Group) => void) {
    const parent = this.layers[part];
    if (!handheld) {
      build(parent);
      return;
    }
    const near = new T.Group();
    let resolve: ReturnType<typeof assemblyDetail> | undefined;
    this.closeups.push((camera, height) => {
      const center = this.anchor(part).applyMatrix4(camera.matrixWorldInverse);
      const focal = (height * camera.projectionMatrix.elements[5]!) / 2;
      const pixels = (feature * focal) / -center.z;
      near.visible = parent.visible && pixels >= 5.5;
      if (!near.visible) return;
      if (!resolve) {
        build(near);
        this.stains.attach(near, part);
        parent.add(near);
        resolve = assemblyDetail(near);
      }
      resolve(camera, height);
    });
  }

  resolveDetail(camera: T.PerspectiveCamera, height: number) {
    for (const resolve of this.closeups) resolve(camera, height);
  }

  constructor() {
    for (const layer of Object.values(this.layers)) this.root.add(layer);
    this.root.clippingPlanes = [this.cut];
    this.root.enabled = false;
    const {
      nucleus,
      vacuole,
      envelope: wall,
      bud,
      er,
      golgi,
      ribosomes,
      actin,
      vesicles,
    } = this.layers;
    this.patches.material.vertexColors = true;
    this.patches.frustumCulled = false;
    actin.add(this.patches);
    const rnd = sequence(8621);
    this.light = mitochondria(this.layers.mitochondria, surface);
    this.machinery('mitochondria', 0.019, this.light.enzymes);
    this.machinery('nucleus', 0.032, buildNucleus(nucleus, nucleusSphere.radius));
    nucleus.position.copy(nuclear);
    lumen(vacuole, rnd);
    this.vacuoleBoundary = vacuolarMembrane(vacuole);
    this.peroxisomeAnchor = peroxisomes(this.layers.peroxisomes);
    this.lipidAnchor = lipidDroplets(this.layers.lipids);

    // Sculpted asymmetric 80S ribosomes (60S + 40S) docked on rough ER.
    const erRibos = new RibosomeBatch(ribosomes, this.batches);
    membranes(er, golgi, erRibos, surface);

    // Dense living cytosolic macromolecular ecosystem: 26S proteasomes, CCT
    // chaperonins, free cytosolic ribosomes, and soft Brownian crowding haze.
    this.machinery('ribosomes', 0.026, populateCytosolMachinery);

    const cloud = new Detail();
    const dropClear = droplets.map(([x, y, z, r]) => ({ p: new V(x, y, z), clear: r + 0.22 }));
    for (let i = 0; i < 1400; i++) {
      const p = new V();
      let ok = false;
      while (!ok) {
        p.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
        if (p.lengthSq() > 0.88) continue;
        p.multiply(mother);
        if (p.distanceTo(nuclear) < 0.88 || p.distanceTo(vacuolar) < 0.88) continue;
        if (dropClear.some((d) => p.distanceTo(d.p) < d.clear)) continue;
        ok = true;
      }
      cloud.bead(p, 0.0044 + rnd() ** 3.8 * 0.0076, rnd() < 0.42 ? '#bea06c' : '#318d9e');
    }
    cloud.drawAt(ribosomes, 'high', 0.009);

    // Transmembrane HXT glucose transporter channels embedded in the left wall!
    embedGlucoseTransporters(wall);
    // Polarized cortical F-actin cables sweeping along the inner mother cortex!
    addCorticalActin(actin);
    this.machinery('actin', 0.024, cortex);
    cytosol(ribosomes);
    const strand = translationSite(ribosomes);
    this.translationAnchor = strand.anchor;
    this.translating = strand.sites;
    budCortex(bud);
    this.corticalER = budER(new RibosomeBatch(this.budRibosomes, this.batches));
    detailAt(this.budRibosomes, 'ultra');
    this.stains.attach(this.budRibosomes, 'ribosomes');
    this.stains.attach(this.corticalER, 'er');
    this.corticalER.add(this.budRibosomes);
    bud.add(this.corticalER);

    const specks = handheld ? 1100 : 6200;
    const wallDots = (this.wallDots = new Beads(wall, specks, this.speckles));
    wallDots.mesh.renderOrder = 11;
    for (let i = 0; i < specks; i++) {
      const p = new V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)
        .normalize()
        .multiply(mother)
        .multiplyScalar(0.943 + rnd() * 0.053);
      wallDots.set(i, p, rnd() * 0.01 + 0.0028, new T.Color(rnd() < 0.2 ? '#94ffec' : '#34bfd8'));
    }
    wallDots.update(specks);
    this.shells = envelope(wall, mother);
    this.shells.push(...envelope(bud, new V(1, 1, 1)));

    const kernels = new Beads(
      bud,
      260,
      microSurface('#52b4b8', 0.2, { roughness: 0.3, rimTint: '#80f5f0' }),
    );
    for (let i = 0; i < 260; i++)
      kernels.set(
        i,
        new V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)
          .normalize()
          .multiplyScalar(rnd() ** 0.38 * 0.9),
        0.0055 + 0.013 * rnd(),
      );
    kernels.update(260);

    for (const id of parts) this.stains.attach(this.layers[id], id);

    this.daughter.add(nucleus.clone());
    this.daughter.children[0]!.position.setScalar(0);
    this.daughter.name = 'nucleus';
    this.root.add(this.daughter);

    for (const id of ['vacuole', 'er', 'mitochondria', 'golgi'] as const) {
      const landmark = this.layers[id].clone();
      landmark.scale.set(0.354, 0.395, 0.395);
      landmark.name = id;
      landmark.position.multiply(landmark.scale);
      this.inherited.add(landmark);
    }
    bud.add(this.inherited);

    for (let i = 0; i < 180; i++)
      this.waste.push(
        new V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)
          .normalize()
          .multiply(mother)
          .multiplyScalar(0.89),
      );

    buildSeptinCollar(this.septum);
    wall.add(this.septum);
    this.stains.attach(this.septum, 'envelope');

    this.carriers = carriers(vesicles, this.cargo.mesh, rnd);
    this.stains.attach(vesicles, 'vesicles');

    this.active = new LitMarkers(this.layers.ribosomes, 16, '#fff4a4');
    this.oxygen = new LitMarkers(this.layers.mitochondria, 18, '#b0a2ff');
    this.pump = new LitMarkers(this.layers.envelope, 24, '#64cbff');
    this.vacPump = new LitMarkers(this.layers.vacuole, 16, '#80e6ff');
    this.shuttles = new FluxMarkers(this.layers.mitochondria, 24);
    this.glucose = new FluxMarkers(wall, 32, '#42f8c8');
    this.injury = new Beads(
      wall,
      180,
      microSurface('#ff5c4a', 0.52, { roughness: 0.34, rimTint: '#ff7d60' }),
      1,
    );
    actin.add(this.cableGroup);
    this.root.traverse((node) => {
      if (
        node instanceof T.Mesh &&
        !node.material.transparent &&
        node.layers.isEnabled(0) &&
        !(node instanceof T.InstancedMesh)
      ) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    this.root.add(this.volume.mesh);
  }

  visibility(hidden: Set<Part>, field: boolean) {
    this.hidden = hidden;
    for (const id of parts)
      this.layers[id].visible =
        !hidden.has(id) && (!field || ['envelope', 'nucleus', 'vacuole'].includes(id));
    for (const mesh of this.inherited.children)
      mesh.visible = this.layers[mesh.name as Part].visible;
    this.daughter.visible =
      this.layers.nucleus.visible && this.layers.bud.visible && this.daughter.scale.x > 0;
    this.corticalER.visible = this.layers.er.visible;
    this.budRibosomes.visible = this.layers.ribosomes.visible;
    this.vacuoleBoundary(field);
    this.volume.mesh.visible = field;
    this.glucose.mesh.visible = !field;
    this.injury.mesh.visible = !field;
  }

  continuousWall(enabled: boolean) {
    for (const shell of this.shells) shell.visible = !enabled;
    this.wallDots.mesh.visible = !enabled;
    this.septum.visible = this.layers.bud.visible && this.speckles.opacity > 0 && this.connected;
  }

  opacity(alpha: number) {
    this.shells.forEach((m, i) => {
      const base = [0.38, 0.97, 0.72][i % 3]!;
      (m.material as T.Material).opacity = i % 3 === 0 ? alpha : Math.min(1, alpha / 0.38) * base;
    });
    this.speckles.opacity = Math.min(1, alpha / 0.38) * 0.25;
  }

  private activity(b: Motion['biology']) {
    for (const mesh of this.batches)
      mesh.count = Math.round(mesh.instanceMatrix.count * (b?.occupancy ?? 1));
    const busy = b ? Math.round(this.translating.length * b.occupancy) : 0;
    const respiration = b ? Math.round(18 * Math.min(1, Math.abs(b.respiration) / 0.8)) : 0;
    if (b) {
      for (let i = 0; i < busy; i++)
        this.active.set(i, this.translating[i]!, 0.012 + 0.007 * sin(5 * b.translation + i * 2.4));
      for (let i = 0; i < respiration; i++) {
        const a = 2.4 * i,
          phase = b.oxygen + i * 0.618,
          f = phase - Math.floor(phase);
        this.point.set(-1.41 + 0.32 * cos(a), -0.78 + 0.26 * sin(a), 1.08 + 0.73 * (1 - f));
        this.oxygen.set(i, this.point, 0.018 * sin(PI * f));
      }
      for (let i = 0; i < 24; i++) {
        const a = i * 2.4,
          h = (2 * (i + 0.5)) / 24 - 1,
          r = Math.sqrt(1 - h * h),
          f = (b.pump * 2 + i * 0.618) % 1;
        this.point
          .set(r * cos(a), r * sin(a), h)
          .multiply(mother)
          .multiplyScalar(0.92 + 0.14 * f);
        this.pump.set(i, this.point, 0.021 * sin(PI * f));
      }
      for (let i = 0; i < 16; i++) {
        const a = i * 2.4,
          h = (2 * (i + 0.5)) / 16 - 1,
          r = Math.sqrt(1 - h * h),
          f = (b.vacuole * 4 + i * 0.618) % 1;
        this.point
          .set(r * cos(a), r * sin(a), h)
          .multiplyScalar(vacuoleSphere.radius + 0.14 - 0.28 * f);
        this.vacPump.set(i, this.point, 0.022 * sin(PI * f));
      }
    }
    this.active.update(busy);
    this.oxygen.update(respiration);
    this.pump.update(b ? 24 : 0);
    this.vacPump.update(b ? 16 : 0);
  }
  update(m: Motion) {
    this.activity(m.biology);
    if (m.biology || m.projection)
      this.volume.paintChemistry(m.biology?.field, m.biology?.layer === 'oxygen');
    cutPlaneState.livingTime.value = m.flow;
    const g = this.layers;
    const { radius: r, center } = budFrame(m.budRadius, m.separation);
    this.budAxis.copy(axis).multiplyScalar(center);
    if (m.projection || m.biology) g.bud.visible = r > 0 && !this.hidden.has('bud');
    g.bud.scale.setScalar(r);
    g.bud.position.copy(this.budAxis);
    g.nucleus.position.copy(nuclear).lerp(new V(0.54, 0.69, 0.3), sin(PI * m.nucleus));
    g.nucleus.scale.setScalar(1 - 0.12 * m.nucleus);
    const u = m.nucleus;
    const bud = budFrame(m.interpolatedBudRadius ?? m.budRadius, m.separation);
    const target = this.point
      .set(-0.26, 0.16, 0.09)
      .multiplyScalar(bud.radius)
      .addScaledVector(axis, bud.center);
    this.daughter.scale.setScalar(0.71 * Math.min(1, u * 2));
    this.daughter.position.lerpVectors(g.nucleus.position, target, u);
    this.inheritedGrowth = Math.min(1, Math.max(0, (m.budRadius - 0.35) / 0.38));
    this.inherited.visible = this.inheritedGrowth > 0;
    this.inherited.scale.setScalar(this.inheritedGrowth);

    this.daughter.visible = u > 0 && !this.hidden.has('nucleus') && !this.hidden.has('bud');
    this.light.base.emissiveIntensity = 0.04 + 0.145 * m.voltage;
    this.light.bright.emissiveIntensity = 0.11 + 0.68 * m.voltage;
    const t = m.traffic;
    this.connected = t.connected || !!(m.projection && r > 0 && !m.separation);
    this.cableGroup.visible = t.connected;
    if (t.connected && (!this.resizeCables || this.trackSize !== r)) {
      if (!this.resizeCables) {
        this.resizeCables = actinCables(this.cableGroup);
        this.stains.attach(this.cableGroup, 'actin');
      }
      this.resizeCables(t.cables);
      this.trackSize = r;
    }
    let count = 0;
    for (const v of t.vesicles) {
      this.motorTo.set(...v.position);
      this.cargo.set(count++, this.motorTo, v.radius);
    }
    this.cargo.update(count);
    // Live labels and camera focus follow a displayed packet. Before
    // dispatch and after separation, focus on the source region.
    const representative = t.vesicles.find((v) => v.phase === 'moving') ?? t.vesicles[0];
    this.cargoAnchor =
      m.biology || m.projection
        ? representative
          ? new V(...representative.position)
          : this.anchor('golgi')
        : undefined;
    this.carriers.update(m.flow, !!m.biology || !!m.projection);
    this.motors.update(t, !!m.biology);
    for (const p of t.patches) {
      // Map the spherical traffic coordinates onto the flattened bud cortex.
      const offset = new V(...p.position).sub(this.budAxis);
      const axial = offset.dot(axis);
      offset.multiplyScalar(0.92).addScaledVector(axis, 0.08 * axial);
      this.patchRotation.setFromUnitVectors(upAxis, this.point.copy(offset).negate().normalize());
      const scale = p.radius * p.intensity * 0.94;
      this.patchPose
        .makeRotationFromQuaternion(this.patchRotation)
        .scale(this.point.setScalar(scale));
      this.patches.setMatrixAt(p.id, this.patchPose.setPosition(offset.add(this.budAxis)));
    }
    this.patches.count = t.patches.length;
    this.patches.instanceMatrix.needsUpdate = true;

    // Glucose flux streams crossing right through the embedded HXT transporters!
    const n = Math.round(32 * Math.min(1, Math.abs(m.uptake) / 0.32));
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996;
      const progress = (m.biology?.glucose ?? m.flow * 0.45) + i * 0.413;
      const s = progress - Math.floor(progress);
      const xStart = -1.94 - 0.94 * (m.biology || m.uptake > 0 ? 1 - s : s);
      this.point.set(xStart, 0.56 * sin(a), 0.69 + 0.34 * cos(a));
      this.tangent.copy(this.importDir).multiplyScalar(m.uptake > 0 ? 1 : -1);
      this.glucose.trace(
        i,
        this.point,
        0.0085 + 0.0115 * sin(s * PI),
        this.tangent,
        Math.min(s, 0.16) * 0.94,
      );
    }
    this.glucose.update(n);

    // Gracefully curved 3D parabolic energy arcs for mitochondrial ATP export
    // and pyruvate import instead of flat straight trajectories.
    let particles = 0;
    for (const kind of ['pyruvate', 'atp'] as const) {
      const rate = m[kind];
      const num = Math.round(12 * Math.min(1, Math.abs(rate) / (kind === 'atp' ? 1.9 : 0.22)));
      const tint = kind === 'atp' ? this.ATP : this.pyr;
      const arcPos = (d: number, idx: number, out: T.Vector3) => {
        const bow = sin(d * PI);
        out.set(
          -1.38 + d * 0.52 + 0.09 * sin(idx * 2.1) + bow * (kind === 'atp' ? 0.14 : -0.11),
          -0.82 + d * 0.32 + 0.055 * cos(idx * 1.72) + bow * (kind === 'atp' ? 0.16 : -0.09),
          1.08 + d * 0.54 + (kind === 'atp' ? 0.13 : -0.13) + bow * 0.12,
        );
      };
      for (let i = 0; i < num; i++) {
        const extent = m.biology ? m.biology[kind] * (kind === 'atp' ? 0.3 : 2) : m.flow * 0.66;
        const phase = extent + i * 0.61803 - Math.floor(extent + i * 0.61803);
        const t = m.biology || rate > 0 ? phase : 1 - phase;
        const d = kind === 'atp' ? t : 1 - t;
        const dirSign = (kind === 'atp') === rate > 0 ? 1 : -1;
        arcPos(d, i, this.point);
        arcPos(Math.min(1, Math.max(0, d + 0.03 * dirSign)), i, this.nextPoint);
        this.tangent.subVectors(this.nextPoint, this.point);
        if (this.tangent.lengthSq() < 1e-8) this.tangent.set(0.5, 0.3, 0.6);
        this.shuttles.trace(
          particles++,
          this.point,
          0.01 + 0.006 * sin(phase * PI),
          this.tangent,
          Math.min(phase, 0.15) * 0.88,
          tint,
        );
      }
    }
    this.shuttles.update(particles);

    const selected = m.highlight;
    this.activeSite = selected
      ? {
          position:
            selected.locus === 'mitochondria'
              ? this.anchor('mitochondria')
              : selected.locus === 'surface'
                ? new V(-1.25, 1.62, 1.12)
                : new V(0.05, 0.16, 1.49),
          activity: { reaction: selected.reaction, flow: m.turnover ?? m.flow },
        }
      : undefined;

    const scars = Math.round(m.damage * this.waste.length);
    for (let i = 0; i < scars; i++) this.injury.set(i, this.waste[i]!, 0.037 + 0.046 * m.damage);
    this.injury.update(scars);
  }

  anchor(id: Part) {
    switch (id) {
      case 'nucleus':
        return this.layers.nucleus.position.clone();
      case 'bud':
        return this.budAxis.clone();
      case 'peroxisomes':
        return this.peroxisomeAnchor.clone();
      case 'lipids':
        return this.lipidAnchor.clone();
      case 'vacuole':
        return vacuolar.clone();
      case 'mitochondria':
        return this.light.focus.clone();
      case 'er':
        return new V(-0.866, 1.305, 1.041);
      case 'golgi':
        return new V(0.77, 0.92, 0.94);
      case 'vesicles':
        return this.cargoAnchor?.clone() ?? this.carriers.anchor();
      case 'actin':
        return new V(1.95, 1.16, 0.52);
      case 'ribosomes':
        return this.translationAnchor.clone();
      case 'envelope':
        return new V(0.01, -2.185, 0.38);
    }
  }
}

import * as T from 'three/webgpu';
import { Parts } from './assemblies';
import { cageEdges } from './cisternae';
import { direction } from './detail';
import { motherAxes } from './geometry';
import { microSurface, surface } from './optics';
import { detailAt } from './structure';
import { cargoCapacity, type TrafficSnapshot } from './traffic';

const V = T.Vector3;

// Bent, paired legs span the same pentagons and hexagons as the forming
// cages on Golgi buds. One raised three-way hub per vertex.
function clathrin() {
  const legs = new Parts(),
    knots = new Parts();
  const edges = cageEdges();
  for (const [a, b] of edges) {
    const side = a.clone().cross(b).normalize();
    const leg = (t: number, sign: number) =>
      a
        .clone()
        .lerp(b, t)
        .normalize()
        .multiplyScalar(1.11 + 0.027 * Math.sin(t * Math.PI))
        .addScaledVector(side, sign * 0.029 * Math.sin(t * Math.PI))
        .toArray();
    legs.cable([leg(0, 1), leg(0.4, 1), leg(0.78, 1), leg(1, 1)], 0.032, '#ffcb89', 5);
    knots.cable([leg(0, -1), leg(0.34, -1), leg(0.65, -1), leg(1, -1)], 0.024, '#ffeebc', 5);
  }
  // Each directed corner of the original icosahedron occurs once among
  // the sixty triangle-local edges.
  const hubs = new Set<string>();
  for (const [a] of edges) {
    const id = a.toArray().join(',');
    if (hubs.has(id)) continue;
    hubs.add(id);
    legs.lobe(a.clone().multiplyScalar(1.11).toArray(), [0.063, 0.064, 0.063], '#ffeda8');
    knots.lobe(a.clone().multiplyScalar(1.027).toArray(), [0.094, 0.084, 0.09], '#e77256');
  }
  return [legs.finish(), knots.finish()] as const;
}

// Membrane-anchored docking proteins. The helical arms protrude through
// the surface of the carrier, with no scaffold on secretory cargo.
function dockingProteins() {
  const bases = new Parts(),
    arms = new Parts();
  for (let i = 0; i < 42; i++) {
    const n = direction(i, 42);
    const p = n
      .clone()
      .cross(new V(0, 1, 0))
      .normalize();
    const q = n.clone().cross(p);
    bases.lobe(n.toArray(), [0.1, 0.078, 0.09], i % 3 ? '#e98737' : '#ffca64');
    if (i % 3 === 1) continue;
    for (const s of [-1, 1]) {
      const arm = Array.from({ length: 7 }, (_, j) =>
        n
          .clone()
          .multiplyScalar(1 + (0.037 + 0.009 * Math.cos(i)) * j)
          .addScaledVector(p, s * (0.035 + 0.0015 * j * j) * Math.sin(j * 0.89 + i))
          .addScaledVector(q, s * 0.052 * Math.cos(j * 0.89 + i))
          .toArray(),
      );
      arms.cable(arm, 0.022, s > 0 ? '#ffde8c' : '#fa9944', 8);
      arms.lobe(arm[6]!, [0.042, 0.034, 0.045], '#ffdb98');
    }
  }
  return [bases.finish(), arms.finish()] as const;
}

function painted(rimTint: string) {
  const mat = microSurface('#ffffff', 0.11, { roughness: 0.34, rimTint });
  mat.vertexColors = true;
  return mat;
}

// The two levels share the exact transform buffer of their host. Changes
// in carrier count during separation retire both layers in the same frame.
export function carriers(group: T.Group, cargo: T.InstancedMesh, rnd: () => number) {
  // Secretory vesicles and Golgi-derived carriers.
  const amberCarrier = surface('#c97022', 0.06, 2.3, {
    roughness: 0.2,
    clearcoat: 0.94,
    clearcoatRoughness: 0.09,
    sssTint: '#f09c38',
    sssStrength: 0.75,
    relief: 0.12,
  });
  const roseCarrier = surface('#c43b62', 0.08, 2.1, {
    roughness: 0.22,
    clearcoat: 0.92,
    clearcoatRoughness: 0.11,
    sssTint: '#f05e88',
    sssStrength: 0.8,
    relief: 0.12,
  });
  const membrane = new T.SphereGeometry(1, 40, 20);
  const rose = new T.InstancedMesh(membrane, roseCarrier, 8);
  const amber = new T.InstancedMesh(membrane, amberCarrier, 32);
  const bodies = [rose, amber];
  const mother = new V(...motherAxes);
  const { sin, cos } = Math;
  const poses: { baseZ: number; pose: T.Matrix4; host: T.InstancedMesh; index: number }[] = [];
  for (let i = 0; i < rose.count + amber.count; i++) {
    const angle = 2 * Math.PI * rnd();
    const p =
      i < 18
        ? new V(0.77 + 0.55 * cos(angle), 0.8 + 0.54 * sin(angle), 0.6 + rnd() * 0.6)
        : new V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)
            .normalize()
            .multiply(mother)
            .multiplyScalar(0.61 + rnd() * 0.25);
    let r = 0.023 + rnd() ** 2 * 0.052;
    // A small train leaving the pink cisternae toward the neck.
    if (i === 0) {
      p.set(0.69, 0.51, 1.34);
      r = 0.09;
    }
    if (i === 1) p.set(0.49, 0.44, 1.27);
    if (i === 9) {
      p.set(0.84, 0.38, 1.52);
      r = 0.071;
    }
    const pose = new T.Matrix4()
      .makeRotationY(i * 2.39)
      .scale(new V(r, r, r))
      .setPosition(p);
    poses.push({
      pose,
      baseZ: p.z,
      host: i < rose.count ? rose : amber,
      index: i < rose.count ? i : i - rose.count,
    });
  }
  const coated = clathrin(),
    bare = dockingProteins();
  const material = painted('#ffbc72');
  const following: T.InstancedMesh[] = [];
  for (const host of [rose, amber, cargo]) {
    for (const [j, level] of (['high', 'ultra'] as const).entries()) {
      const follower = new T.InstancedMesh(
        (host === rose ? coated : bare)[j]!,
        material,
        host.count,
      );
      follower.instanceMatrix = host.instanceMatrix;
      follower.frustumCulled = false;
      detailAt(follower, level);
      host.add(follower);
      if (host === cargo) following.push(follower);
    }
  }
  const drift = 0.025;
  function update(flow: number, modelled = false) {
    for (const host of bodies) host.visible = !modelled;
    if (!modelled) {
      for (const [i, { pose, host, index, baseZ }] of poses.entries()) {
        pose.elements[14] = baseZ + drift * sin(flow * 1.1 + i * 3.18);
        host.setMatrixAt(index, pose);
      }
      for (const host of bodies) host.instanceMatrix.needsUpdate = true;
    }
    for (const mesh of following) mesh.count = cargo.count;
  }
  update(0);
  for (const host of bodies) {
    host.castShadow = host.receiveShadow = true;
    host.computeBoundingSphere();
    host.boundingSphere!.radius += 2 * drift;
  }
  group.add(...bodies);
  return { update, anchor: () => new V().setFromMatrixPosition(poses[0]!.pose) };
}

// The motor lies in the short gap between the track and cargo surface.
// X runs along the track and +Y reaches the cargo. Local dimensions are µm.
function myosin() {
  const body = new Parts();
  for (const s of [-1, 1]) {
    body.lobe([s * 0.018, 0.004, 0], [0.012, 0.009, 0.009], '#46ccb9');
    body.lobe([s * 0.019, 0.008, 0.005], [0.007, 0.006, 0.008], '#ffc65e');
    body.cable(
      [
        [s * 0.018, 0.004, 0],
        [s * 0.012, 0.014, 0.003],
        [s * 0.003, 0.017, 0.003],
        [0, 0.023, 0],
      ],
      0.003,
      '#adffd8',
      9,
    );
    body.lobe([s * 0.004, 0.022, 0], [0.006, 0.006, 0.006], '#fe9949');
  }
  return body.finish();
}

export class CargoMotors {
  private readonly mesh = new T.InstancedMesh(myosin(), painted('#8effdc'), 2 * cargoCapacity);
  private readonly pose = new T.Matrix4();
  private readonly x = new V();
  private readonly y = new V();
  private readonly z = new V();
  private readonly point = new V();
  private readonly test = new V();

  constructor(group: T.Group) {
    this.mesh.frustumCulled = false;
    group.add(this.mesh);
  }

  update(traffic: TrafficSnapshot, pair = false) {
    let count = 0;
    for (const carrier of traffic.vesicles) {
      if (carrier.phase === 'docked' || carrier.phase === 'golgi') continue;
      this.point.fromArray(carrier.motor);
      const track = traffic.cables[carrier.cable]!;
      let best = Infinity,
        index = 0;
      for (const [i, p] of track.entries()) {
        const d = this.test.fromArray(p).distanceToSquared(this.point);
        if (d < best) {
          best = d;
          index = i;
        }
      }
      this.x
        .fromArray(track[Math.min(index + 1, track.length - 1)]!)
        .sub(this.test.fromArray(track[Math.max(0, index - 1)]!));
      this.y.fromArray(carrier.position).sub(this.point).normalize();
      this.z.crossVectors(this.x, this.y).normalize();
      this.x.crossVectors(this.y, this.z);
      this.pose.makeBasis(this.x, this.y, this.z);
      if (pair) {
        this.mesh.setMatrixAt(
          count++,
          this.pose.setPosition(this.point.addScaledVector(this.x, -0.012)),
        );
        this.point.addScaledVector(this.x, 0.024);
      }
      this.mesh.setMatrixAt(count++, this.pose.setPosition(this.point));
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

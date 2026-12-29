import { bilayer } from './bilayer';
import * as T from 'three/webgpu';
import { Batch, ease, group, type Sequence, turn, V, wrap } from './molecules';
import { Filaments } from './filaments';
import { Assembly } from './structure';
import { halo } from './immersion';

const { sin, cos } = Math;
const plane = -1.72;

// Peripheral protein clusters sit on the outer face of the curved crista.
// A shared mesh keeps the repeating coiled subunits in a single draw.
function membraneClusters(parent: T.Group, surface: (x: number, z: number) => number) {
  const cluster = new Filaments();
  for (let j = 0; j < 5; j++) {
    const point = (r: number, h: number, offset: number) => {
      const a = (j * turn) / 5 + offset;
      return new V(r * cos(a), h, r * sin(a));
    };
    const arc = [
      point(0.19, -0.14, 0),
      point(0.165, 0.11, 0.34),
      point(0.21, 0.3, 0.6),
      point(0.13, 0.44, 0.94),
      point(0.11, 0.24, 1.45),
    ];
    cluster.tube(arc, 0.079, j % 2 ? '#248698' : '#528bc4', 9);
    cluster.joint(arc[3]!, 0.104, '#64d7ca');
    cluster.helix(arc.slice(0, 3), 1.75, 0.091, 0.018, ['#73f5dc', '#9089ee']);
    cluster.joint(point(0.15, 0.49, 1.1), 0.054, '#ffb272');
  }
  const patches = new Batch(parent, 36, cluster.geometry(), 'ultra');
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 18; i++) {
      const x = sign * (1.95 + (i % 9) * 0.94 + 0.24 * sin(5 * i));
      const z = (i < 9 ? 0.15 : -1.79) + 0.54 * sin(i * 2.37 + sign);
      const y = surface(x, z);
      const axis = new V(y - surface(x + 0.04, z), 0.04, y - surface(x, z + 0.04)).normalize();
      const p = new V(x, y, z).addScaledVector(axis, 0.58);
      patches.add(p, 0.78 + 0.34 * cos(i * 1.94 + sign), '#ffffff', 0, axis);
    }
  }
  patches.commit();
}

// The fitted binding and catalytic states capture a partial stroke.
// A complete turn through all three sites is an animated continuation.
function synthase(parent: T.Group) {
  const body = group(parent, 0, plane);
  const enzyme = new Assembly('7TK6', 0.0308);
  const rotor = group(body);
  const ring = '0123456789';
  enzyme.part(
    rotor,
    (r) => ring.includes(r.chain),
    (r) => (Number(r.chain) % 2 ? '#228eac' : '#4bdac4'),
  );
  const shaft = enzyme.part(
    rotor,
    (r) => 'GHI'.includes(r.chain),
    (r) => (r.chain === 'G' ? '#4ce3cd' : '#3fafc0'),
  );
  const bend = enzyme.motion(shaft, 'shaft');
  enzyme.part(
    body,
    (r) => 'OTUVWXYZ'.includes(r.chain),
    (r) => (r.chain === 'T' ? '#8053cb' : '#ab75ea'),
  );
  const head = group(body, 0, 3.7);
  const outputs = Array.from('DEF', (chain, i) => {
    enzyme.part(
      body,
      (r) => r.chain === 'ABC'[i],
      () => '#ed7136',
    );
    enzyme.part(
      body,
      (r) => r.chain === chain && r.number < 350,
      () => '#ffc44e',
    );
    const gate = enzyme.part(
      body,
      (r) => r.chain === chain && r.number >= 350,
      () => '#ff9951',
    );
    const swing = enzyme.motion(gate, (['betaD', 'betaE', 'betaF'] as const)[i]!);
    const site = enzyme.at(chain, 350);
    site.setY(0).setLength(1.76).setY(1.66);
    return { site, swing };
  });
  return { head, rotor, outputs, bend, structure: enzyme };
}

// Stylized nucleotide with a fused base, a sugar and three phosphate
// groups. Bond endpoints and atoms share one local frame during release.
function nucleotide() {
  const model = new Filaments();
  const atom = '#ffb13b',
    link = '#ffeb81';
  const ring = (n: number, x: number, y: number, r: number, angle: number) => {
    const points = Array.from({ length: n }, (_, i) => {
      const a = angle + (i * turn) / n;
      return new V(x + r * cos(a), y + r * sin(a), 0.019 * sin(a * 2));
    });
    points.forEach((p, i) => {
      model.joint(p, 0.039, i % 2 ? atom : link);
      model.bond(p, points[(i + 1) % n]!, 0.018, link);
    });
    return points;
  };
  const base = ring(6, -0.37, 0.06, 0.105, Math.PI / 6);
  const bridge = new V(-0.181, 0.06, 0);
  for (const i of [0, 5]) {
    const end = new V(-0.195, i ? -0.005 : 0.125, 0.016);
    model.joint(end, 0.039, atom);
    model.bond(base[i]!, end, 0.017, link);
    model.bond(end, bridge, 0.018, link);
  }
  const sugar = ring(5, -0.046, 0, 0.093, Math.PI);
  model.bond(bridge, sugar[0]!, 0.019, link);
  let last = sugar[2]!;
  for (let i = 0; i < 3; i++) {
    const p = new V(0.157 + i * 0.154, i % 2 ? 0.07 : 0.006, 0.038 * sin(i));
    model.bond(last, p, 0.025, link);
    model.joint(p, 0.062, '#ffcf30');
    for (let j = 0; j < 2; j++) {
      const a = j * Math.PI + i * 1.17;
      const oxygen = p.clone().add(new V(0, 0.083 * cos(a), 0.083 * sin(a)));
      model.bond(p, oxygen, 0.02, link);
      model.joint(oxygen, 0.043, '#ff8c25');
    }
    last = p;
  }
  return new T.Mesh(
    model.geometry(),
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      emissive: '#ff9d0b',
      emissiveIntensity: 0.42,
    }),
  );
}

function products(parent: T.Group, sites: ReturnType<typeof synthase>['outputs']) {
  const atp = nucleotide();
  const product = sites.map(({ site, swing }, i) => {
    const packet = group(parent);
    packet.add(atp.clone());
    halo(packet, '#ffbc20', 1.52, 0.51);
    const flash = halo(parent, '#ffd22c', 2.9, 1);
    flash.position.copy(site).multiplyScalar(1.08);
    return (rotation: number) => {
      const t = wrap(rotation - i / 3);
      packet.scale.setScalar(ease(t * 12) * (1 - ease(t * 4 - 3)));
      packet.position.copy(site).multiplyScalar(1 + 3 * t);
      packet.position.y = site.y + t * 2.8 + sin(t * 8) * 0.32;
      packet.rotation.set(sin(t * 5) * 0.8, 0.4 * cos(t * 8), t * 7);
      const opening = (0.5 + 0.5 * cos(turn * t)) ** 7;
      swing(opening);
      flash.material.opacity = 1.22 * opening;
    };
  });
  return (rotation: number) => product.forEach((move) => move(rotation));
}

export function synthesis(): Sequence {
  const root = new T.Group();
  const ridge = group(root);
  ridge.rotation.z = 0.12;
  ridge.rotation.y = -0.18;
  const enzyme = synthase(ridge);
  const membrane = bilayer(ridge, enzyme.structure, 'crista', plane);
  membraneClusters(ridge, membrane.surface);
  const release = products(ridge, enzyme.outputs);
  // A second, receding crista supports the out-of-focus enzymes.
  const rear = group(root, 0, -0.85, -10);
  const surface = new T.PlaneGeometry(36, 7, 144, 12);
  surface.rotateX(-Math.PI / 2);
  const vertices = surface.getAttribute('position');
  const ripple = (x: number, z: number) => plane + 0.81 * cos(x * 0.58) - 0.07 * z * z;
  const specks = new Batch(rear, vertices.count, 'speck');
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    const z = vertices.getZ(i);
    const y = ripple(x, z);
    vertices.setY(i, y);
    specks.add(new V(x, y, z), 0.17, '#34859b');
  }
  specks.commit();
  surface.computeVertexNormals();
  rear.add(
    new T.Mesh(surface, new T.MeshStandardMaterial({ color: '#185275', side: T.DoubleSide })),
  );
  const farEnzyme = enzyme.structure.context((r) =>
    'ABCDEF'.includes(r.chain) ? '#ef9857' : '#9068bd',
  );
  for (const sign of [-1, 1]) {
    const next = farEnzyme.clone();
    next.position.set(sign * 7.6, ripple(7.6, 0), 0);
    next.rotation.z = sign * 0.4;
    rear.add(next);
  }
  const transfer = protons(ridge, enzyme.structure);
  const lamp = new T.PointLight(0xff7e19, 5.5, 5.8);
  lamp.position.set(0, 0.12, 0.27);
  ridge.add(lamp);
  return {
    root,
    framing: { portraitX: 0.6 },
    backbone: enzyme.structure.backbone,
    labels: [
      { name: 'Catalytic head', anchor: enzyme.head, side: 1 },
      { name: 'Rotating shaft', anchor: group(ridge, 0, -0.24, 0), side: -1 },
      { name: 'Inner membrane', anchor: group(ridge, 2.5, plane, 0.84), side: 1 },
    ],
    pose(phase, activity = 1) {
      membrane.pose(phase);
      const stroke = phase * 9;
      const rotation = (Math.floor(stroke) + ease(wrap(stroke) * 1.18)) / 3;
      enzyme.rotor.rotation.y = turn * rotation;
      enzyme.bend(Math.sin(Math.PI * wrap(stroke)) ** 2);
      release(rotation);
      lamp.intensity = activity * (1.88 + 0.88 * cos(rotation * turn * 3));
      transfer(rotation);
    },
  };
}

// Model the two half-channels on opposite sides of the a-subunit arginine.
// A marker follows the cGlu59 site around the long arc. The small dark
// interval between release and uptake breaks the path across the barrier.
function protons(parent: T.Group, structure: Assembly) {
  const entry = structure.at('T', 223);
  const exit = structure.at('T', 162);
  const angle = (p: T.Vector3) => Math.atan2(p.z, p.x);
  const bound = wrap((angle(entry) - angle(exit)) / turn);
  const gap = (1 - bound) / 2;
  const rotorAxis = new V(0, 1, 0);
  const geometry = new T.SphereGeometry(0.064, 18, 12);
  const material = new T.MeshBasicMaterial({ color: 0xafffff });
  const paths = Array.from('0123456789', (c) => {
    const marker = new T.Mesh(geometry, material);
    halo(marker, '#28eefe', 0.88, 1.25);
    parent.add(marker);
    const site = structure.at(c, 59);
    site.addScaledVector(site.clone().setY(0).normalize(), 0.12);
    const offset = (angle(entry) - angle(site)) / turn;
    const channel = (landmark: T.Vector3, dy: number) => {
      const start = site.clone().applyAxisAngle(rotorAxis, angle(site) - angle(landmark));
      return new T.CatmullRomCurve3([
        start,
        landmark,
        landmark.clone().add(new V(-0.14, dy * 0.67, 0.12)),
        landmark.clone().add(new V(-0.18, dy * 1.67, 0.64)),
      ]);
    };
    return { marker, site, offset, arrival: channel(entry, -1), release: channel(exit, 1) };
  });
  return (rotation: number) => {
    for (const { marker, site, offset, arrival, release } of paths) {
      const f = wrap(rotation + offset);
      if (f < bound) {
        marker.position.copy(site).applyAxisAngle(rotorAxis, rotation * turn);
        marker.scale.setScalar(1);
      } else {
        const outgoing = f < bound + gap;
        const u = (outgoing ? f - bound : 1 - f) / gap;
        (outgoing ? release : arrival).getPointAt(u, marker.position);
        marker.scale.setScalar(1 - ease((u - 0.62) / 0.36));
      }
      marker.position.y += plane;
    }
  };
}

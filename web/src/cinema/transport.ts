import * as T from 'three/webgpu';
import {
  color,
  float,
  mix,
  vec3,
  normalView,
  positionLocal,
  positionViewDirection,
} from 'three/tsl';
import { Batch, ease, group, random, type Sequence, spiral, turn, V, wrap } from './molecules';
import { Filaments, lipidTails } from './filaments';
import { lipidClass } from './bilayer';
import { Assembly } from './structure';
import { halo } from './immersion';

const { sin, cos } = Math;
const repeat = 4.16;
const trackY = -2.62;

// The forked proteins sit in small patches. Keep the cutaway clear and
// orient each stalk along its own surface normal as the vesicle rolls.
function surfaceProteins(cargo: T.Group, pole: T.Vector3, cap: number) {
  const fork = new Filaments();
  const stem = [new V(0, -0.06, 0), new V(0.021, 0.04, 0), new V(-0.01, 0.098, 0.022)];
  fork.tube(stem, 0.024, '#b63531', 8);
  fork.joint(stem[1]!, 0.033, '#ffbd46');
  for (const s of [-1, 1]) {
    const joint = new V(s * 0.041, 0.135, 0.032 * s);
    const end = new V(0.058 * s, 0.177, -0.016);
    fork.tube([stem[2]!, joint, end], 0.011, '#ffbb54', 7);
    fork.joint(joint, 0.021, '#f37756');
    fork.joint(end, 0.024, '#fff2b4');
  }
  const coat = new Batch(cargo, 132, fork.geometry(), 'ultra');
  for (let i = 0; i < 132; i++) {
    const n = spiral(i, 132);
    if (n.dot(pole) > cap - 0.058 || n.y < -0.9) continue;
    const size = 0.65 + 0.28 * cos(i * 1.38);
    coat.add(n, size, '#ffffff', 0, n);
  }
  coat.commit();
}

function vesicle(parent: T.Group) {
  const cargo = group(parent);
  const shell = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: true,
    side: T.DoubleSide,
  });
  const n = normalView;
  const p = positionLocal;
  const wave = p.x.mul(11).add(p.z.mul(7)).sin().mul(p.y.mul(10).sin());
  const fleck = p
    .dot(vec3(26, 16, 38))
    .add(wave.mul(7))
    .sin()
    .mul(p.dot(vec3(11, -31, 12)).sin())
    .mul(0.5)
    .add(0.5);
  const edge = float(1).sub(n.dot(positionViewDirection).abs().saturate()).pow(1.55);
  const gloss = n.dot(vec3(-0.48, 0.66, 0.58).normalize()).max(0);
  const fire = n
    .dot(vec3(0.58, -0.78, 0.22).normalize())
    .max(0)
    .pow(6);
  const glint = gloss.pow(95).mul(2.6).add(gloss.pow(12).mul(0.36));
  shell.colorNode = mix(color('#b12610'), color('#ffb52f'), edge.mul(1.4).add(fleck.mul(0.28)))
    .mul(edge.mul(1.3).add(0.38))
    .add(color('#ff7d16').mul(fire.mul(1.5)))
    .add(color('#fff3cb').mul(glint))
    .add(color('#ffed97').mul(edge.pow(3).mul(1.5)));
  shell.opacityNode = edge.mul(1.2).add(0.37).add(fleck.mul(0.13)).add(glint).clamp(0, 1);
  // The cut lip follows the same small circle on the two leaflets.
  // All wall samples use the same local pole, even as the cargo tumbles.
  const pole = new V(-0.19, -0.12, 1).normalize();
  const toPole = new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), pole);
  const aperture = 0.71;
  const cap = cos(aperture);
  surfaceProteins(cargo, pole, cap);
  const surface = new T.SphereGeometry(1, 192, 112, 0, turn, aperture, Math.PI - aperture);
  surface.applyQuaternion(toPole);
  const skin = new T.Mesh(surface, shell);
  skin.renderOrder = 3;
  cargo.add(skin);
  const lining = new T.Mesh(
    surface,
    new T.MeshStandardMaterial({
      color: '#d5550e',
      side: T.DoubleSide,
      roughness: 0.26,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }),
  );
  lining.scale.setScalar(0.916);
  lining.renderOrder = 2;
  cargo.add(lining);
  const rimCount = 142;
  const lipidHeads = new Batch(cargo, 2 * rimCount, 'bead');
  const tails = new Batch(cargo, 2 * rimCount, lipidTails());
  const sterols = new Batch(cargo, 2 * rimCount, 'speck');
  const rimRandom = random(45761);
  for (let i = 0; i < rimCount; i++) {
    const a = (turn * i) / rimCount;
    const normal = new V(-cos(a) * sin(aperture), cap, sin(a) * sin(aperture)).applyQuaternion(
      toPole,
    );
    for (const side of [-1, 1]) {
      const site = normal.clone().multiplyScalar(0.958 + side * 0.042);
      const axis = normal.clone().multiplyScalar(side);
      const lipid = lipidClass('plasma', side, 0, rimRandom());
      if (lipid === 'sterol') {
        lipidHeads.add(site, 0.008, '#ffeab3');
        sterols.add(site.addScaledVector(axis, -0.021), [0.007, 0.02, 0.007], '#f2bf5c', 0, axis);
        continue;
      }
      const pigment =
        lipid === 'ps'
          ? '#ffeaa0'
          : lipid === 'sphingo'
            ? '#fa6949'
            : side > 0
              ? '#ffdc72'
              : '#ff9138';
      lipidHeads.add(site, [0.014, 0.012, 0.014], pigment, 0, axis);
      tails.add(site, [0.059, 0.041, 0.059], side > 0 ? '#f2802d' : '#b33618', 0, axis);
    }
  }
  lipidHeads.commit();
  sterols.commit();
  tails.commit();

  const rnd = random(4923);
  const cargoGrains = new Batch(cargo, 420, 'bead', 'high');
  const foldedCargo = new Batch(cargo, 420, 'lobe');
  const folds = new Filaments();
  for (let j = 0; j < 420; j++) {
    const size = 0.017 + 0.113 * rnd() ** 5;
    const p = spiral(j, 420).multiplyScalar((0.903 - size) * rnd() ** 0.38);
    (size > 0.075 ? foldedCargo : cargoGrains).add(p, size, j % 3 ? '#e94715' : '#ffe5a2', j);
    if (size > 0.09) {
      const loop = Array.from({ length: 11 }, (_, i) => {
        const a = (turn * i) / 10;
        return new V(1.12 * cos(a), sin(a), 0.48 * sin(3 * a))
          .applyAxisAngle(new V(1, 0, 0), j)
          .multiplyScalar(size)
          .add(p);
      });
      folds.ribbon(loop, size * 0.29, Math.PI, j % 2 ? '#ffb751' : '#ffeb9a');
    }
  }
  folds.draw(cargo, 'ultra');
  cargoGrains.commit();
  foldedCargo.commit();
  const lipid = new Batch(cargo, 6700, 'speck', 'high');
  for (let i = 0; i < 6700; i++) {
    const normal = spiral(i, 6700);
    if (normal.dot(pole) > cap - 0.018) continue;
    const p = normal.clone().multiplyScalar(0.999 + rnd() * 0.007);
    const r = 0.005 + 0.012 * rnd() ** 2;
    lipid.add(p, [r, r * 0.9, r], i % 4 ? '#ff963c' : '#fff09b', 0, normal);
  }
  lipid.commit();

  // Recessed six-lobed membrane proteins. The mouth stays hollow, with a
  // short curved loop climbing from each pair of neighbouring lobes.
  const gate = new Filaments();
  for (let k = 0; k < 6; k++) {
    const a = (k * turn) / 6;
    const site = (radius: number, h: number, offset: number) =>
      new V(radius * cos(a + offset), h, radius * sin(a + offset));
    gate.tube(
      [
        site(0.58, -0.85, 0.32),
        site(0.49, -0.26, 0.18),
        site(0.59, 0.1, 0),
        site(0.7, 0.49, -0.21),
      ],
      0.23,
      '#aa4020',
    );
    gate.joint(site(0.7, 0.49, -0.21), 0.29, k % 2 ? '#ffa444' : '#ffdb73');
    if (k % 2 === 0)
      gate.tube(
        [
          site(0.7, 0.49, -0.21),
          site(0.84, 0.92, 0.02),
          site(0.75, 1.02, 0.51),
          site(0.7, 0.49, 0.84),
        ],
        0.085,
        '#ffbf70',
      );
  }
  const channels = new Batch(cargo, 24, gate.geometry(), 'high');
  for (let k = 0; k < 24; k++) {
    const dir = spiral(k, 24);
    if (dir.dot(pole) < cap - 0.1) channels.add(dir, 0.077 + 0.022 * rnd(), '#fff', 0, dir);
  }
  channels.commit();
  const proteins = new Batch(cargo, 150, 'lobe', 'high');
  for (let i = 0; i < 50; i++) {
    const dir = spiral(i, 50);
    if (dir.dot(pole) > cap - 0.06) continue;
    const p = dir.clone().multiplyScalar(1.007);
    const size = 0.017 + 0.045 * rnd() ** 2;
    for (let j = 0; j < 3; j++) {
      proteins.add(p, size, j === 0 ? '#ffbc55' : '#f15730', turn * rnd());
      p.addScaledVector(new V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5), size * 1.6);
    }
  }
  proteins.commit();
  halo(cargo, '#ff6612', 3.9, 0.23);
  halo(cargo, '#ffbd46', 1.5, 0.45).position.set(0.33, -0.49, 0.3);
  return cargo;
}

// A two-start helix. The repeat in the binding sites equals one complete
// two-foot stride. Translate the filament in the cargo's moving frame.
function filament(parent: T.Group) {
  const g = group(parent);
  const num = 106;
  const bodies = new Batch(g, num * 2, 'bead');
  const clefts = new Batch(g, num * 4, 'speck', 'high');
  const dust = new Batch(g, num * 18, 'speck', 'high');
  const axis = new V();
  for (let i = 0; i < num * 2; i++) {
    const x = ((i / 2 - num / 2) * repeat) / 13;
    const theta = turn * wrap(x / repeat) + ((i % 2) - 0.5) * Math.PI;
    const p = new V(x, cos(theta) * 0.205, sin(theta) * 0.205);
    axis.set(0, cos(theta), sin(theta));
    bodies.add(p, [0.209, 0.22, 0.235], i % 2 ? '#188b9c' : '#39caba', theta, axis);
    const edge = p.clone().addScaledVector(axis, 0.16);
    edge.x += 0.075;
    clefts.add(edge, 0.117, i % 2 ? '#3dd4c3' : '#74ecd0', theta);
    edge.x -= 0.16;
    edge.z += 0.082 * cos(theta);
    edge.y -= 0.082 * sin(theta);
    clefts.add(edge, 0.096, i % 2 ? '#1386a0' : '#40c6c9', -theta);
    for (let j = 0; j < 9; j++) {
      const grain = spiral(j, 9).multiplyScalar(0.218).add(p);
      dust.add(grain, 0.022 + j * 0.002, '#7ae6d2');
    }
  }
  bodies.commit();
  clefts.commit();
  dust.commit();
  return g;
}

function motor(parent: T.Group, side: number, model: Assembly, iq: Assembly) {
  const head = group(parent);
  // Vertebrate class V head as a homology illustration. Actin, the light
  // chain repeats and the cargo-binding domain have separate yeast sources.
  model.part(
    head,
    (r) => r.chain === 'A' && r.number < 700,
    () => '#f96837',
  );
  const converter = model.part(
    head,
    (r) => r.chain === 'A' && r.number >= 700,
    () => '#ffb139',
  );
  const light = model.part(
    head,
    (r) => r.chain === 'B',
    () => '#ffe088',
  );
  const flex = model.motion(converter, 'converter');
  const swing = model.motion(light, 'lightChain');
  const binding = model.at('A', 780);
  const contact = halo(head, '#ffb22c', 1.35, 0.7);
  contact.position.set(0, -0.28, 0.15);
  const lever = group(parent);
  // Repeat the two-IQ motif to suggest the light-chain-decorated lever.
  for (let i = 0; i < 3; i++) {
    const pair = group(lever, 0, (i + 0.5) / 3);
    pair.rotation.y = i * 2.1;
    iq.part(
      pair,
      () => true,
      (r) => (r.chain === 'C' ? '#ff7330' : r.chain === 'B' ? '#ffbe48' : '#fff098'),
    );
  }
  const up = new V(0, 1, 0),
    axis = new V();
  return (stride: number, hinge: T.Vector3) => {
    const step = wrap(stride + (side === 1 ? 0 : 0.5));
    const transfer = ease((step - 0.51) / 0.48);
    const lift = sin(Math.PI * transfer);
    const adp = ease((step - 0.72) / 0.25) + 1 - ease((step - 0.12) / 0.37);
    flex(adp);
    swing(adp);
    head.position.set(
      (0.25 - step + transfer) * repeat,
      trackY + 0.71 + lift * 0.36,
      side * (0.088 + lift * 0.78),
    );
    head.rotation.z = 0.08 + lift * 0.7;
    contact.material.opacity = 0.75 * (1 - lift) ** 5;
    lever.position
      .copy(binding)
      .applyQuaternion(converter.quaternion)
      .add(converter.position)
      .applyQuaternion(head.quaternion)
      .add(head.position);
    axis.subVectors(hinge, lever.position);
    lever.scale.y = axis.length();
    lever.quaternion.setFromUnitVectors(up, axis.normalize());
  };
}

export function transport(): Sequence {
  const root = new T.Group();
  const rig = group(root);
  rig.rotation.order = 'ZYX';
  rig.rotation.z = 0.106;
  rig.rotation.y = 0.46;
  const rail = group(rig);
  const actinModel = new Assembly('9GO5', repeat / (13 * 27.5));
  actinModel.filament(
    rail,
    Array.from({ length: 73 }, (_, i) => {
      const step = i - 31;
      return new T.Matrix4()
        .makeRotationX((-6 * turn * step) / 13)
        .setPosition((repeat * step) / 13, 0, 0);
    }),
  );
  rail.position.y = trackY;
  const spare = filament(rig);
  spare.position.set(0, trackY - 0.74, -0.7);
  spare.scale.setScalar(0.87);
  const cargo = vesicle(rig);
  cargo.scale.setScalar(2.04);
  const joint = group(rig);
  const tail = new Assembly('2F6H', 0.009);
  tail.part(
    group(joint, 0, 0.26),
    () => true,
    () => '#ffa636',
  );
  const headModel = new Assembly('7PLV', 0.0072);
  const iq = new Assembly('1N2D', 0.0049);
  const warm = new T.PointLight(0xff6024, 3.5, 5.5);
  warm.position.set(0, 0.64, 0.4);
  rig.add(warm);
  const legs = [-1, 1].map((side) => motor(rig, side, headModel, iq));
  const rear = filament(root);
  rear.position.set(0, 2.44, -11.2);
  rear.rotation.z = 0.59;
  const far = filament(root);
  far.position.set(0, -3.5, -13.5);
  far.rotation.z = 0.4;
  const actin = group(rig, 3.4, trackY, 0);
  return {
    root,
    backbone(on) {
      for (const part of [tail, actinModel, headModel, iq]) part.backbone(on);
    },
    labels: [
      { name: 'Secretory vesicle', anchor: cargo, side: 1 },
      { name: 'Myo2 motor', anchor: joint, side: -1 },
      { name: 'Actin cable', anchor: actin, side: 1 },
    ],
    pose(phase, activity = 1) {
      warm.intensity = 3.5 * activity;
      const stride = phase * 3;
      rail.position.x = -repeat * wrap(stride);
      spare.position.x = rail.position.x * 0.87;
      const bob = -cos(stride * turn * 2) * 0.094;
      cargo.position.set(0.08 * sin(phase * turn), 1.74 + bob, 0.08 * cos(stride * turn));
      cargo.rotation.set(
        0.085 * sin(phase * turn),
        0.19 * sin(phase * turn),
        -0.17 * cos(phase * turn),
      );
      joint.position.copy(cargo.position);
      joint.position.y -= 2.43;
      for (const leg of legs) leg(stride, joint.position);
    },
  };
}

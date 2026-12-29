import * as T from 'three/webgpu';
import { ease, group, type Sequence, turn, V, wrap } from './molecules';
import { halo } from './immersion';
import { Assembly } from './structure';
import { bilayer } from './bilayer';

export function pump(): Sequence {
  const root = new T.Group();
  const plane = group(root, 0.32, -0.68);
  plane.rotation.set(0.49, 0.11, -0.18);
  const hexamer = new Assembly('7VH6', 0.043);
  const sites = Array.from('ABCDEF', (chain, i) => {
    const shade = i % 2 ? '#e26b46' : '#f49f43';
    const belongs = (r: { chain: string }) => r.chain === chain;
    const nucleotide = (n: number) => n >= 372 && n < 510;
    const actuator = (n: number) => n >= 163 && n < 276;
    hexamer.part(
      plane,
      (r) => belongs(r) && !nucleotide(r.number) && !actuator(r.number),
      (r) => (r.ca.y < 19 ? (i % 2 ? '#ba3860' : '#dc4e6e') : shade),
    );
    const pocket = hexamer.at(chain, 378);
    const head = hexamer.part(
      plane,
      (r) => belongs(r) && nucleotide(r.number),
      () => (i % 2 ? '#fa9c32' : '#ffd75d'),
      pocket,
    );
    const lever = hexamer.part(
      plane,
      (r) => belongs(r) && actuator(r.number),
      () => (i % 2 ? '#9462df' : '#b477fc'),
      hexamer.at(chain, 162),
    );
    const entry = hexamer.at(chain, 162);
    const middle = hexamer.at(chain, 730);
    const exit = hexamer.at(chain, 140);
    const radial = middle.clone().setY(0).normalize();
    const path = new T.CatmullRomCurve3([
      entry
        .clone()
        .addScaledVector(radial, 1.45)
        .add(new V(0, 2, 0)),
      entry.clone().addScaledVector(radial, 0.28),
      middle,
      exit,
      exit
        .clone()
        .addScaledVector(radial, 0.58)
        .add(new V(0, -1.4, 0)),
      exit
        .clone()
        .addScaledVector(radial, 1.42)
        .add(new V(0, -3.5, 0)),
    ]);
    const proton = group(plane);
    proton.add(new T.Mesh(ionGeometry, ionMaterial));
    halo(proton, '#69fbff', 1.13, 1.5);
    const glint = halo(group(plane, ...pocket.toArray()), '#ffac21', 2, 1);
    const gate = halo(group(plane, ...exit.toArray()), '#48ffff', 1.65, 1);
    return { head, lever, path, proton, glint, gate };
  });
  const membrane = bilayer(plane, hexamer, 'plasma', 0);
  const flash = new T.PointLight(0x48efff, 3, 3.1);
  plane.add(flash);
  const binding = new T.PointLight(0xff8d25, 2, 2.8);
  plane.add(binding);
  binding.position.copy(hexamer.at('A', 378)).add(new V(0.1, 0.36, 1.18));
  return {
    root,
    framing: { portraitX: 0.91, focusZ: 2.35 },
    backbone: hexamer.backbone,
    labels: [
      {
        name: 'ATP-binding domain',
        anchor: group(plane, ...hexamer.at('B', 450).toArray()),
        side: -1,
      },
      { name: 'Actuator', anchor: group(plane, ...hexamer.at('F', 200).toArray()), side: 1 },
      { name: 'Proton exit', anchor: group(plane, ...hexamer.at('A', 140).toArray()), side: 1 },
      { name: 'Plasma membrane', anchor: group(plane, -4.6, 0.58, 0), side: -1 },
    ],
    pose(phase, activity = 1) {
      membrane.pose(phase);
      for (const [i, s] of sites.entries()) {
        // Stagger for visibility, without assuming concerted hexamer kinetics.
        const f = wrap(3 * phase + i * 0.382 + 0.13);
        const open = ease((f - 0.14) / 0.23) * (1 - ease((f - 0.53) / 0.25));
        const a = (i * turn) / 6;
        s.head.rotation.set(0.14 * open * Math.cos(a), 0.12 * open, -0.14 * open * Math.sin(a));
        s.lever.rotation.y = -0.19 * open;
        const t = f + 0.034 * Math.sin(f * turn);
        s.proton.position.copy(s.path.getPoint(t));
        s.proton.scale.setScalar(Math.min(1, Math.sin(f * Math.PI) * 3) * (0.58 + 0.42 * activity));
        s.glint.material.opacity = (0.18 + open) * activity;
        s.gate.material.opacity = Math.exp(-((f - 0.54) ** 2) / 0.005) * activity;
        if (i === 0) {
          flash.position.copy(s.proton.position);
          flash.intensity = 3.8 * activity * Math.sin(f * Math.PI);
          binding.intensity = 3.2 * open * activity;
        }
      }
    },
  };
}
const ionGeometry = new T.SphereGeometry(0.094, 18, 12);
const ionMaterial = new T.MeshBasicMaterial({ color: 0xcbffff });

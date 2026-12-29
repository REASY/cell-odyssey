import * as T from 'three/webgpu';
import { Batch, group, type Sequence, turn, V, wrap } from './molecules';
import { Assembly } from './structure';
import { halo } from './immersion';

export function proteasome(): Sequence {
  const root = new T.Group();
  const core = group(root, 0.82, -0.05);
  core.rotation.set(0.08, -0.025, 0.39);
  const particle = new Assembly('6J2C', 0.0257);
  // Section through the entrance, Rpt staircase and peptidase chamber.
  // Keep the back and flanks continuous, so orbiting reveals the outer wall.
  const section = (r: { ca: T.Vector3 }) => {
    const depth = r.ca.z + Math.max(0, r.ca.y) * 0.1;
    return depth < 0 || Math.abs(r.ca.x) > 9 + 0.244 * depth;
  };
  // Cut across complete layers. A section can remove whole subunits.
  for (const [row, chains] of ['cjdnmlk', 'bihgfea', '1234567', 'ABCDEFG'].entries()) {
    // Each alpha or beta layer has seven different chains.
    const tones = [
      ['#3980bb', '#67edd5'],
      ['#6353b6', '#b779d3'],
      ['#9951a9', '#dd6598'],
      ['#23849d', '#67dcc1'],
    ][row]!;
    particle.part(
      core,
      (r) => chains.includes(r.chain) && section(r),
      (r) => tones[chains.indexOf(r.chain) % 2]!,
    );
  }
  const grips = Array.from('HIJKLM', (c, i) =>
    particle.part(
      core,
      (r) => r.chain === c && section(r),
      () => ['#ec8949', '#ffd15b', '#eb5b48'][i % 3]!,
    ),
  );
  const cap = 'NOPQRSTUVWXYZ';
  particle.part(
    core,
    (r) => cap.includes(r.chain) && section(r),
    (r) =>
      r.chain === 'V'
        ? '#f2be46'
        : ['#4178c8', '#5250a9', '#af65c9', '#26999e'][cap.indexOf(r.chain) % 4]!,
  );
  const chain = new T.CatmullRomCurve3([
    new V(3.1, 7, 1.5),
    new V(2.85, 5.12, 0.81),
    new V(1.53, 4.55, 1.58),
    new V(0.45, 4.28, 1.08),
    new V(-0.25, 3.74, 0.76),
    new V(0.14, 3.09, -0.48),
    new V(0.04, 1.72, -0.22),
    new V(0.025, 0.25, -0.05),
    new V(0.04, -0.51, 0.02),
    new V(-0.28, -1.03, 0.02),
    new V(-0.15, -1.57, 0.05),
  ]);
  const beads = new Batch(core, 190, 'bead');
  const links = new Batch(core, 190, 'speck');
  const residues = new Batch(core, 240, 'speck', 'high');
  const sites = new Batch(core, 60, 'bead', 'ultra');
  const dyes = ['#ffcf58', '#ff6746', '#ff9955', '#ffef95'];
  const cut = group(core, -0.24, -1.41, 0.22);
  const light = new T.PointLight(0xff5322, 2.2, 2.6);
  const pulse = halo(cut, '#ff8027', 1.3, 0.6);
  cut.add(light);
  const entry = new T.PointLight(0x8dffdf, 1.5, 2.8);
  entry.position.set(0, 1.36, 0.56);
  core.add(entry);
  const fill = new T.PointLight(0x7dfaff, 3.2, 4.2);
  fill.position.set(1, -3.28, 2.0);
  core.add(fill);
  const mid = new V(),
    d = new V();
  function bond(a: T.Vector3, b: T.Vector3) {
    d.subVectors(b, a);
    links.add(
      mid.lerpVectors(a, b, 0.5),
      [0.05, 0.62 * d.length(), 0.05],
      '#ffa877',
      0,
      d.normalize(),
    );
  }
  return {
    root,
    framing: { portraitX: 0.85 },
    backbone: particle.backbone,
    labels: [
      { name: 'Unfolded protein', anchor: group(core, 0.3, 4.16, 0.92), side: 1 },
      { name: 'Rpt motor', anchor: group(core, -1, 1.48, 0.52), side: -1 },
      { name: 'α-ring gate', anchor: group(core, 0.82, 0, 0.72), side: 1 },
      { name: 'β chamber', anchor: group(core, 0.69, -1.48, 1.2), side: 1 },
    ],
    pose(phase, activity = 1) {
      const feed = phase * 48;
      const beat = phase * turn * 4;
      const glint = Math.cos(beat) ** 8;
      light.intensity = activity * (0.69 + 1.4 * glint);
      pulse.material.opacity = activity * (0.28 + 0.86 * glint);
      entry.intensity = activity * (1.22 + 0.38 * Math.sin(beat));
      for (const [i, g] of grips.entries()) {
        const t = wrap(phase * 4 + i / 6);
        // Descend with the chain, then reset while off the substrate.
        g.position.y = 0.13 * (0.5 - t + (t > 0.8 ? T.MathUtils.smootherstep(t, 0.8, 1) : 0));
        g.rotation.y = 0.026 * Math.sin(t * turn);
      }
      const length = chain.getLength();
      let previous: T.Vector3 | undefined;
      for (let i = 0; i < 100; i++) {
        const u = ((i + wrap(feed)) * 0.142) / length;
        if (u >= 1) break;
        const a = ((i - Math.floor(feed)) * turn) / 4;
        const p = chain.getPointAt(u);
        const coil = 0.029 + 0.16 * T.MathUtils.smoothstep(p.y, 3, 5);
        p.x += coil * Math.cos(a);
        p.z += coil * Math.sin(a);
        beads.add(p, 0.08, dyes[(i + 48 - Math.floor(feed)) % 4]!);
        if (previous) bond(previous, p);
        previous = p;
        residues.add(
          mid.copy(p).add(new V(0.097 * Math.cos(a), 0.026, 0.097 * Math.sin(a))),
          0.052,
          '#ffeb9d',
        );
      }
      // Short fragments remain in the opened core. Peptide exit route
      // and the chemistry of individual cleavages are unresolved.
      for (let j = 0; j < 6; j++) {
        const t = wrap(phase * 2 + j / 6),
          a = j * 2.4 + 4 * t;
        const f = Math.min(1, Math.sin(t * Math.PI) * 3);
        for (let k = 0; k < 4; k++) {
          const p = new V(
            0.33 * Math.cos(a) + k * 0.047,
            -1.37 - t * 0.68 + 0.15 * Math.sin(a + k * 0.5),
            0.21 * Math.sin(a) + 0.17 + k * 0.026,
          );
          beads.add(p, 0.068 * f, dyes[k]!);
          sites.add(mid.copy(p).addScalar(0.046), 0.036 * f, '#ffbb49');
        }
      }
      for (const batch of [beads, links, residues, sites]) batch.commit();
    },
  };
}

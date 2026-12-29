// Multi-lobed SDF liquid-crystal yeast vacuole and refractive honey-amber
// lipid droplets near the Nucleus-Vacuole Junction (NVJ).
// Soft X-ray tomography reference: https://doi.org/10.1091/mbc.E24-10-0486
import { handheld } from './resolution';
import { assemble, synthase, SurfaceChannels } from './assemblies';
import { Detail, sequence } from './detail';
import * as T from 'three/webgpu';
import { vacuoleSphere } from './geometry';
import { film, oil, microSurface } from './optics';
import { oilSection } from './sections';
import { tonoplastSection } from './tonoplast';
import { buildSdfMesh, smin, smax } from './sdf-mesh';

const V = T.Vector3;
const { sin, cos, PI } = Math;

export const droplets = [
  [0.08, -0.068, 0.3, 0.148],
  [-0.055, -0.277, 0.47, 0.103],
  [0.185, 0.067, 0.557, 0.087],
  [-0.34, -1.2, 0.73, 0.188],
  [-0.405, -1.39, 0.551, 0.071],
  [1.52, -0.99, 0.774, 0.149],
  [1.647, -0.841, 0.905, 0.068],
  [-1.646, 0.741, 0.954, 0.124],
  [0.405, 1.443, -0.31, 0.134],
  [0.75, -1.035, -0.874, 0.159],
  [-1.255, -0.52, -0.76, 0.126],
  [-1.42, -0.62, -0.639, 0.086],
] as const;

export function lipidDroplets(group: T.Group) {
  const [x, y, z, radius] = droplets[0];
  const center = new V(x, y, z);
  const inWindow = oilSection(group, center, radius);
  const intact = droplets.slice(1);
  const mesh = new T.InstancedMesh(
    new T.SphereGeometry(1, handheld ? 24 : 72, handheld ? 16 : 48),
    oil(),
    intact.length,
  );
  const frame = new T.Matrix4();
  for (const [i, [x, y, z, r]] of intact.entries()) {
    mesh.setMatrixAt(i, frame.makeScale(r, r, r).setPosition(x, y, z));
  }
  group.add(mesh);

  // Phospholipid-monolayer perilipin/Erg6 protein micro-domains seated on each droplet.
  const coat = new Detail();
  const random = sequence(31991);
  for (const [index, [x, y, z, r]] of droplets.entries()) {
    const center = new V(x, y, z);
    for (let i = 0; i < 26; i++) {
      const a = random() * 2 * PI;
      const h = random() * 2 - 1;
      for (let j = 0; j < 12; j++) {
        const y = T.MathUtils.clamp(h + random() * 0.26 - 0.13, -1, 1);
        const b = a + 0.65 * random();
        const f = Math.sqrt(1 - y * y);
        const dir = new V(cos(b) * f, y, sin(b) * f);
        const p = center.clone().addScaledVector(dir, r * (0.99 + 0.04 * random()));
        if (index === 0 && inWindow(dir)) continue;
        if (j === 0) coat.complex(p, r * 0.059, '#cf5812', '#ffcb66', i);
        else coat.bead(p, r * (0.014 + 0.035 * random()), j % 4 ? '#f58923' : '#ffe27b', 0.14);
      }
    }
    coat.glow(center, 2.2 * r, '#ff7209', 0.45);
  }
  coat.drawAt(group, 'high');

  return center;
}

// True smooth-min SDF fused multi-lobed yeast vacuole with soft nuclear/droplet
// contact dimples, meshed cleanly via Surface Nets with analytical gradient normals.
function buildMultiLobedVacuole() {
  return buildSdfMesh({
    bounds: [-1.3, -1.24, -1.2, 1.38, 1.3, 1.24],
    pitch: handheld ? 0.076 : 0.041,
    sdf: (x, y, z) => {
      // Three pronounced smoothly fused yeast vacuolar lobes matching soft X-ray tomography.
      const mainLobe = Math.hypot(x * 0.95, y * 1.02, z * 1.02) - 0.79;
      const upperLobe = Math.hypot(x - 0.54, y - 0.3, z - 0.18) - 0.52;
      const lowerLobe = Math.hypot(x + 0.38, y + 0.32, z - 0.12) - 0.48;
      const rearLobe = Math.hypot(x - 0.06, y - 0.22, z + 0.42) - 0.52;
      let d = smin(mainLobe, upperLobe, 0.28);
      d = smin(d, lowerLobe, 0.26);
      d = smin(d, rearLobe, 0.28);

      // Concave dimples where the nucleus and amber droplets press against the tonoplast.
      const shoulderIndent = -(Math.hypot(x + 0.54, y - 0.46, z - 0.62) - 0.55);
      const frontDimple = -(Math.hypot(x - 0.1, y + 0.2, z - 0.94) - 0.34);
      d = smax(d, shoulderIndent, 0.22);
      d = smax(d, frontDimple, 0.16);

      const ripple =
        0.032 * sin(4.2 * x + 1.1) * cos(4.8 * y + 2.6 * z) +
        0.013 * sin(8.6 * x - 4.2 * z) * sin(8.4 * y - 4.8 * z);
      return d + ripple;
    },
  });
}

// Build outward-facing V-ATPase silhouettes on the deformed tonoplast.
// Sampling the actual SDF surface keeps their collars seated on the folds.
function membranePumps(geometry: T.BufferGeometry) {
  const detail = new Detail();
  const sites = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const random = sequence(5243);
  const group = new T.Group();
  const pumps: T.Matrix4[] = [];
  const channels = new SurfaceChannels();
  const sitesRng = sequence(8281);
  const up = new V(0, 1, 0);
  for (let i = 0; i < sites.count; i++) {
    const site = new V().fromBufferAttribute(sites, i).multiplyScalar(vacuoleSphere.radius);
    const n = new V().fromBufferAttribute(normals, i).normalize();
    // Cluster proteins in patches and leave quiet areas where the
    // curvature of the membrane and the light underneath remain legible.
    const patch = sin(site.x * 21 + site.z * 8) + cos(site.y * 18 - 4 * site.z);
    if (patch > 1.31 && i % 7 === 0) detail.complex(site, 0.011, '#0088b4', '#72e2f4', i);
    if (random() < (patch > 0.65 ? 0.5 : 0.058))
      detail.bead(site, 0.003 + 0.005 * random(), random() < 0.3 ? '#70e0fa' : '#0c7b9b', 0.05);
    if (random() > 0.008) {
      if (sitesRng() < 0.012) channels.add(site, n, 0.012 + 0.013 * sitesRng());
      continue;
    }
    const crown = site.clone().addScaledVector(n, 0.043);
    if (i % 3 === 0)
      detail.transfer(crown, site.clone().addScaledVector(n, -0.19), 0.014, '#45fffd');
    const rotation = new T.Quaternion().setFromUnitVectors(up, n);
    rotation.multiply(new T.Quaternion().setFromAxisAngle(up, i * 2.4));
    pumps.push(new T.Matrix4().makeRotationFromQuaternion(rotation).setPosition(site));
  }
  const simple = new T.SphereGeometry(0.025, 9, 6).scale(1, 1.27, 1).translate(0, 0.032, 0);
  const colors = new Float32Array(simple.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([0.04, 0.65, 0.88], i);
  simple.setAttribute('color', new T.BufferAttribute(colors, 3));
  assemble(group, pumps, { overview: simple, close: synthase(true), diameter: 0.06 });
  detail.drawAt(group, 'high');
  channels.draw(group, '#0b618c', '#1bc2bc', '#a8fff4');
  return group;
}

// A light scattering of short, curved polyphosphate chains in the lumen.
// Chain lengths, colours and the contents of the bodies are illustrative.
function chains(group: T.Group) {
  const rand = sequence(874921);
  const grains = new Detail();
  const links = new Detail();
  for (let i = 0; i < 42; i++) {
    const p = new V(rand() - 0.5, rand() - 0.5, rand() - 0.5).setLength(0.396 * rand() ** 0.4);
    const heading = new V(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    const length = 11 + Math.floor(rand() * 20);
    const path = [];
    for (let j = 0; j < length; j++) {
      path.push(p.clone());
      grains.bead(p, 0.0046 + 0.002 * rand(), j % 3 ? '#218697' : '#55c5c2', 0.095);
      heading.add(new V(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(1.3)).normalize();
      p.addScaledVector(heading, 0.012).clampLength(0, 0.47);
    }
    links.strand(path, 0.0021, '#238293', length * 2);
  }
  // A diffuse population of small fragments remains independent of the
  // connected chains. Only these unbound granules drift in local space.
  const suspended = new Detail();
  for (let i = 0; i < 1120; i++) {
    const p = new V(rand() - 0.5, rand() - 0.5, rand() - 0.5).setLength(0.48 * rand() ** 0.4);
    const r = 0.0024 + 0.0065 * rand() ** 3;
    suspended.bead(p, r, i % 13 === 0 ? '#ffbc74' : i % 3 ? '#1793ad' : '#75f1ed', 0.19);
    if (i % 37 === 0) suspended.glow(p, 0.058, '#3eeff9', 0.28);
  }
  suspended.drawAt(group, 'high', 0.012);
  grains.draw(group);
  links.drawAt(group, 'ultra');
}

function inclusions(group: T.Group) {
  const cargo = new Detail();
  const fragments = new Detail();
  const rnd = sequence(78104);
  const centers = [
    [0.27, 0.158, 0.18, 0.161],
    [-0.242, -0.149, 0.203, 0.135],
    [0.045, -0.268, 0.136, 0.081],
    [0.093, 0.314, -0.065, 0.086],
    [-0.139, 0.131, -0.066, 0.121],
    [0.351, -0.106, 0.11, 0.075],
  ] as const;
  const membrane = film('vacuole', '#0e97a8', '#8cefff', 1, 0.29);
  const shell = new T.SphereGeometry(1, 56, 36);
  const positions = shell.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const p = new V().fromBufferAttribute(positions, i);
    const swell = sin(3 * p.x + 2 * p.z) * cos(4 * p.y - p.z);
    p.multiplyScalar(1 + 0.126 * swell + 0.032 * cos(6 * p.z - 4 * p.x));
    positions.setXYZ(i, p.x, p.y, p.z);
  }
  shell.computeVertexNormals();
  const bodies = new T.InstancedMesh(shell, membrane, centers.length);
  bodies.renderOrder = 3;
  const pose = new T.Matrix4();
  for (const [i, [x, y, z, r]] of centers.entries()) {
    const center = new V(x, y, z);
    pose.makeRotationFromEuler(new T.Euler(i * 3.54, i * 2.68, i * 1.21));
    pose.scale(new V(1.07 * r, 0.9 * r, r)).setPosition(center);
    bodies.setMatrixAt(i, pose);
    // Use the same frame as the surrounding vesicle. The inner arcs
    // and protein aggregates turn with the vesicle after inheritance.
    const at = (p: T.Vector3) => p.applyMatrix4(pose);
    const base = ['#148198', '#5147b3', '#277f98'][i % 3]!;
    const accent = ['#83edcf', '#ffaf73', '#71d8ff'][i % 3]!;
    for (let k = 0; k < 85; k++) {
      const pos = at(new V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).setLength(0.77 * rnd() ** 0.45));
      if (k < 16) cargo.complex(pos, r * (0.065 + 0.102 * rnd()), base, accent, k);
      else cargo.bead(pos, r * (0.018 + 0.066 * rnd() ** 3), k % 4 ? base : accent, 0.15);
    }
    for (let m = 0; m < 3; m++) {
      // A curl of folded membrane with a scalloped edge. Its individual
      // strands stay in register with the larger cargo in every preset.
      for (let strand = 0; strand < 7; strand++) {
        const path = [];
        for (let j = 0; j <= 32; j++) {
          const a = j * (0.115 + 0.022 * (i % 3)) + m * 1.53 + i;
          const reach = 0.368 + 0.037 * strand + 0.095 * sin((2 + (i % 3)) * a + m + i);
          const pt = at(
            new V(
              reach * cos(a),
              reach * sin(a),
              (m - 1) * 0.32 + 0.125 * sin(2 * a + 0.18 * strand),
            ),
          );
          path.push(pt);
          if (j % 2 === 0 && strand === 6) fragments.bead(pt, 0.033 * r, accent);
        }
        if (strand === 0) cargo.strand(path, r * 0.036, accent, 36);
        else fragments.strand(path, r * 0.021, strand === 6 ? accent : base, 36);
      }
    }
    cargo.glow(center, r * 2.55, i % 2 ? '#7952ef' : '#00bbed', 0.39);
  }
  group.add(bodies);
  cargo.draw(group);
  fragments.drawAt(group, 'ultra');
}

// Diffusion restores the exact spherical impermeable exclusion without altering
// the multi-lobed display vacuole or daughter landmarks.
export function vacuolarMembrane(group: T.Group) {
  const {
    outer: skin,
    inner: lining,
    section,
    heads,
    tails,
  } = tonoplastSection(buildMultiLobedVacuole());
  const sphere = new T.SphereGeometry(1, 64, 40);
  const tonoplast = film('vacuole', '#0062a7', '#49faff', 1, 0.63);
  // Keep the anchors, cross-section and the two skins registered. Only
  // the liquid highlights flow over this surface during playback.
  tonoplast.positionNode = null;
  const outer = new T.Mesh(skin, tonoplast);
  const inner = new T.Mesh(lining, film('lumen', '#041a2b', '#1ad8cc', 1, 1));
  outer.scale.setScalar(vacuoleSphere.radius);
  inner.scale.setScalar(vacuoleSphere.radius);
  outer.renderOrder = 4;
  // The lumen floor is opaque. Seal its depth so material behind the
  // vacuole does not contribute spurious contact shadows inside the window.
  inner.material.transparent = false;
  inner.material.depthWrite = true;
  const detail = membranePumps(skin);
  const rim = microSurface('#0275a0', 0.13, { rimTint: '#4efadc' });
  rim.side = T.DoubleSide;
  detail.add(new T.Mesh(section, rim));
  heads.drawAt(detail, 'high');
  tails.drawAt(detail, 'ultra');
  chains(detail);
  inclusions(detail);
  group.add(outer, inner, detail);
  return (field: boolean) => {
    detail.visible = !field;
    inner.scale.setScalar(field ? vacuoleSphere.radius - 0.015 : vacuoleSphere.radius);
    outer.geometry = field ? sphere : skin;
    inner.geometry = field ? sphere : lining;
  };
}

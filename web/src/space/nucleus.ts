// Open-quarter double-bilayer yeast nucleus in µm: true 3D sectioned outer &
// inner nuclear membranes with perinuclear bevel and nuclear lamina, 8-fold
// Cryo-ET NPCs (Kim et al., Nature 2018), multi-hue 3D chromosome territories
// with RNA Pol II transcription foci, phase-separated crescent nucleolus, and
// the embedded Spindle Pole Body (SPB) with intranuclear & astral microtubules.
import { handheld } from './resolution';
import { Spindle } from './spindle';
import { assemble, spool } from './assemblies';
import { nuclearShell, relief, spindleDirection as spbDir } from './envelope';
import { Detail, direction as sampleDirection, sequence } from './detail';
import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { microSurface, surface } from './optics';
import { detailAt } from './structure';

const V = T.Vector3;
const { sin, cos, PI, sqrt } = Math;
const tau = 2 * PI;
const limit = 0.728;
const forward = new V(0, 0, 1);

class Fibres {
  private readonly xyz: number[] = [];
  private readonly rgb: number[] = [];
  private readonly triangles: number[] = [];

  ring(
    center: T.Vector3,
    sides: number,
    first: boolean,
    offset: (angle: number) => T.Vector3,
    hue: T.Color,
    light: number,
  ) {
    const start = this.xyz.length / 3;
    for (let j = 0; j < sides; j++) {
      const p = offset((tau * j) / sides)
        .add(center)
        .clampLength(0, limit);
      this.xyz.push(p.x, p.y, p.z);
      this.rgb.push(hue.r * light, hue.g * light, hue.b * light);
      if (!first) {
        const a = start + j,
          b = start + ((j + 1) % sides);
        this.triangles.push(a - sides, b - sides, a, b - sides, b, a);
      }
    }
  }

  draw(group: T.Group, material: T.MeshSSSNodeMaterial) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
    geometry.setIndex(this.triangles);
    geometry.computeVertexNormals();
    material.vertexColors = true;
    group.add(new T.Mesh(geometry, material));
  }
}

function buildSectionedEnvelope(group: T.Group, radius: number) {
  const shell = nuclearShell(radius);
  const innerR = shell.innerRadius;
  const edge = new Detail();
  for (let i = 0; i < 312; i++) {
    const a = (tau * i) / 312;
    const dir = shell.lip(a);
    const ripple = relief(dir);
    edge.bead(dir.clone().multiplyScalar((radius - 0.006) * ripple), 0.0088, '#c689ff', 0.37);
    edge.bead(dir.multiplyScalar((innerR + 0.007) * ripple), 0.0084, '#f5c5ff', 0.21);
  }
  const rng = sequence(910);
  for (let i = 0; i < 5600; i++) {
    const dir = sampleDirection(i, 5600);
    if (!shell.available(dir)) continue;
    const p = dir.clone().multiplyScalar(radius * relief(dir));
    const r = 0.003 + 0.009 * rng() ** 3;
    edge.bead(p, r, rng() < 0.13 ? '#d793ff' : '#7143bd', 0.03);
  }
  edge.drawAt(group, 'high');
  const envMat = surface('#9050ea', 0.145, 1.15, {
    roughness: 0.24,
    clearcoat: 0.94,
    clearcoatRoughness: 0.11,
    sssTint: '#a662ff',
    sssStrength: 0.95,
    iridescence: 0.24,
    relief: 0.16,
  });
  envMat.vertexColors = true;
  const mesh = new T.Mesh(shell.geometry, envMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // Subtle translucent nucleoplasm sheen lining the carved window opening so
  // the nucleus reads as a cohesive wet compartment while staying crystal clear.
  const meniscusMat = new T.MeshBasicNodeMaterial({
    color: '#6b3ce0',
    transparent: true,
    opacity: 0.06,
    depthWrite: false,
    side: T.FrontSide,
  });
  const meniscus = new T.Mesh(new T.SphereGeometry(radius * 0.996, 48, 32), meniscusMat);
  meniscus.renderOrder = 4;
  meniscus.raycast = () => {};
  group.add(meniscus);

  // 4 direct tubular ONM-to-ER membrane continuity necks extending outward
  // into the surrounding perinuclear endoplasmic reticulum!
  const bridgeMat = surface('#5e66d4', 0.07, 1.0, {
    roughness: 0.28,
    clearcoat: 0.9,
    sssTint: '#6e8cff',
    sssStrength: 0.85,
    relief: 0.12,
  });
  const bridgeDirs: [number, number, number][] = [
    [-0.78, 0.56, 0.26],
    [-0.84, -0.38, 0.38],
    [-0.36, 0.88, -0.28],
    [-0.18, -0.86, 0.46],
  ];
  const bridgeGeos = bridgeDirs.map(([dx, dy, dz]) => {
    const dir = new V(dx, dy, dz).normalize();
    const curve = new T.CatmullRomCurve3([
      dir.clone().multiplyScalar(radius - 0.02),
      dir
        .clone()
        .multiplyScalar(radius + 0.14)
        .add(new V(0.03, 0.04, 0.02)),
      dir.clone().multiplyScalar(radius + 0.29),
    ]);
    return new T.TubeGeometry(curve, 24, 0.042, 18, false);
  });
  const mergedBridges = mergeGeometries(bridgeGeos, false);
  bridgeGeos.forEach((g) => g.dispose());
  group.add(new T.Mesh(mergedBridges, bridgeMat));
  return shell.pores;
}

// Sculpted 8-fold symmetric yeast Nuclear Pore Complex (NPC) outer/inner spoke
// ring + inner nuclear basket ring visible from inside the cutaway cavity.
function npcRingGeometry() {
  const majorSegs = 40;
  const minorSegs = 8;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const innerColor = new T.Color('#2b0b48');
  const midColor = new T.Color('#b85fe9');
  const crestColor = new T.Color('#f0c4ff');
  const tmp = new T.Color();

  for (let i = 0; i <= majorSegs; i++) {
    const u = (tau * i) / majorSegs;
    const oct = 0.5 + 0.5 * cos(8 * u);
    const subLobe = 0.5 + 0.5 * cos(16 * u);
    const majorR = 0.038 + 0.0048 * oct;
    const cu = cos(u);
    const su = sin(u);

    for (let j = 0; j <= minorSegs; j++) {
      const v = (tau * j) / minorSegs;
      const cv = cos(v);
      const sv = sin(v);
      const minorR = 0.011 + 0.0046 * oct * (0.4 + 0.6 * Math.max(0, sv));
      const axialCrown = 0.0058 * oct * Math.max(0, sv) + 0.0018 * subLobe * Math.max(0, sv);
      const r = majorR + minorR * cv;
      const z = minorR * sv * 0.94 + axialCrown;

      positions.push(r * cu, r * su, z);
      const heightTint = T.MathUtils.clamp((z + 0.011) / 0.029, 0, 1);
      const spokeHighlight = heightTint * (0.55 + 0.45 * oct);
      tmp.copy(innerColor).lerp(midColor, Math.min(1, spokeHighlight * 1.35));
      if (spokeHighlight > 0.55) tmp.lerp(crestColor, (spokeHighlight - 0.55) / 0.45);
      colors.push(tmp.r, tmp.g, tmp.b);

      if (i && j) {
        const a = (i - 1) * (minorSegs + 1) + (j - 1);
        const b = i * (minorSegs + 1) + (j - 1);
        const c = i * (minorSegs + 1) + j;
        const d = (i - 1) * (minorSegs + 1) + j;
        indices.push(a, b, d, b, c, d);
      }
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Eight ribs arch from the inner membrane to a smaller distal ring.
function basketGeometry() {
  const parts: T.BufferGeometry[] = [
    new T.TorusGeometry(0.04, 0.0074, 7, 32).translate(0, 0, -0.046),
    new T.TorusGeometry(0.031, 0.0038, 6, 32).translate(0, 0, -0.106),
  ];
  for (let k = 0; k < 8; k++) {
    const a = (tau * k) / 8;
    const point = (r: number, z: number, b: number) => new V(r * cos(a + b), r * sin(a + b), z);
    const rib = new T.CatmullRomCurve3([
      point(0.038, -0.044, 0),
      point(0.047, -0.067, 0.04),
      point(0.039, -0.086, 0.12),
      point(0.031, -0.106, 0.22),
    ]);
    parts.push(new T.TubeGeometry(rib, 7, 0.0032, 5));
    const spoke = new T.CatmullRomCurve3([
      point(0.062, -0.014, 0.11),
      point(0.044, 0.019, 0.06),
      point(0.032, 0.022, -0.1),
    ]);
    parts.push(new T.TubeGeometry(spoke, 10, 0.0062, 9));
  }
  return mergeGeometries(parts);
}

// Install architectural 8-fold Cryo-ET NPCs cleanly across the intact dome of
// the sectioned nuclear envelope, plus the iconic Spindle Pole Body (SPB) with
// intranuclear spindle microtubules and sweeping cytoplasmic astral microtubules.
function nuclearPoreComplexes(
  group: T.Group,
  radius: number,
  chromatin: T.Vector3[],
  sites: ReturnType<typeof buildSectionedEnvelope>,
) {
  const ringMat = surface('#e8c2ff', 0.08, 1.4, {
    roughness: 0.28,
    clearcoat: 0.92,
    clearcoatRoughness: 0.13,
    sssTint: '#b05cf0',
    sssStrength: 0.8,
    relief: 0.1,
  });
  ringMat.vertexColors = true;

  const rings = new T.InstancedMesh(npcRingGeometry(), ringMat, sites.length);
  const baskets = new T.InstancedMesh(
    basketGeometry(),
    microSurface('#c895ff', 0.17),
    sites.length,
  );
  const pose = new T.Matrix4();
  const q = new T.Quaternion();
  const twist = new T.Quaternion();
  const scale = new T.Vector3();
  const pores = new Detail();
  const filaments = new Detail();
  for (const [j, { center: pos, normal: dir, size: s }] of sites.entries()) {
    q.setFromUnitVectors(forward, dir);
    twist.setFromAxisAngle(forward, j * 1.17);
    q.multiply(twist);
    scale.set(s, s, 1);
    rings.setMatrixAt(j, pose.compose(pos, q, scale));
    baskets.setMatrixAt(j, pose);
    // Eight spoke assemblies flank the recessed central channel.
    const at = (r: number, a: number, z: number) =>
      new V(cos(a) * r * s, sin(a) * r * s, z).applyQuaternion(q).add(pos);
    for (let k = 0; k < 8; k++) {
      const a = (k * tau) / 8;
      pores.bead(at(0.041, a, 0.018), 0.0117, '#e6b7ff', 0.28);
      pores.bead(at(0.055, a + 0.16, 0.012), 0.0088, '#9256cd');
      pores.bead(at(0.034, a + 0.12, 0.025), 0.006, '#ffca76', 0.35);
      pores.bead(at(0.031, a + 0.22, -0.106), 0.0064, '#ffb3f1');
      // A side arm curls out from the cytoplasmic face. The channel
      // centre stays open and the basket remains on the nuclear side.
      const bend = sin(j * 1.77 + k * 3.23);
      const arm = [
        at(0.042, a, 0.014),
        at(0.044, a + 0.07, 0.029),
        at(0.039, a + 0.15, 0.04),
        at(0.032 + 0.007 * bend, a + 0.13 * bend, 0.056 + bend * 0.009),
      ];
      filaments.strand(arm, 0.0034, k % 2 ? '#e794f1' : '#a388ff', 9);
      filaments.bead(arm[3]!, 0.0051, '#ffe4ab', 0.18);
      filaments.strand(
        [at(0.05, a, 0.015), at(0.055, a + 0.31, 0.006), at(0.044, a + tau / 8, 0.019)],
        0.0043,
        '#c882ff',
        7,
      );
    }
    if (j % 3 === 0) {
      const inner = at(0, 0, -0.18);
      const outer = at(0, 0, 0.154);
      if (j % 2) pores.transfer(inner, outer, 0.024, '#ff9433');
      else pores.transfer(outer, inner, 0.023, '#ffd577');
    }
  }
  group.add(rings, baskets);
  pores.draw(group);
  filaments.drawAt(group, 'ultra');

  // Yeast Spindle Pole Body (SPB): triple-plaque centrosome embedded right on
  // the nuclear envelope rim, shooting luminous microtubules inward and outward.
  const spb = new T.Group();
  spb.position.copy(spbDir).multiplyScalar(radius - 0.01);
  spb.quaternion.setFromUnitVectors(forward, spbDir);

  const plaqueMat = surface('#c89ef0', 0.14, 0.6, {
    roughness: 0.24,
    clearcoat: 0.94,
    sssTint: '#7ae0f5',
    sssStrength: 0.75,
    relief: 0.08,
  });
  const centralPlaque = new T.Mesh(new T.CylinderGeometry(0.074, 0.078, 0.026, 24), plaqueMat);
  centralPlaque.rotation.x = PI / 2;
  const outerPlaque = new T.Mesh(
    new T.CylinderGeometry(0.058, 0.066, 0.02, 24),
    surface('#52dbd4', 0.2, 0.5, {
      roughness: 0.2,
      clearcoat: 0.96,
      sssTint: '#5cf5eb',
      sssStrength: 0.9,
      relief: 0.06,
    }),
  );
  outerPlaque.rotation.x = PI / 2;
  outerPlaque.position.z = 0.024;
  const innerPlaque = new T.Mesh(new T.CylinderGeometry(0.056, 0.064, 0.018, 24), plaqueMat);
  innerPlaque.rotation.x = PI / 2;
  innerPlaque.position.z = -0.024;
  spb.add(centralPlaque, outerPlaque, innerPlaque);

  // Intranuclear spindle microtubules fanning across the open cutaway cavity.
  const mtMat = surface('#7ce2f8', 0.24, 0.4, {
    roughness: 0.2,
    clearcoat: 0.92,
    sssTint: '#52d6ff',
    sssStrength: 1.0,
    relief: 0.04,
  });
  // Resolve the cylindrical wall into longitudinal protofilaments in
  // the same transported frame as the underlying microtubule.
  const tubulin = new Detail();
  const microtubule = (curve: T.CatmullRomCurve3) => {
    const n = Math.ceil(curve.getLength() / 0.008);
    const frame = curve.computeFrenetFrames(n, false);
    for (let i = 0; i <= n; i++) {
      const p = curve.getPointAt(i / n);
      for (let j = 0; j < 13; j++) {
        const a = (j * tau) / 13 + i * 0.002;
        const subunit = p
          .clone()
          .addScaledVector(frame.normals[i]!, 0.009 * cos(a))
          .addScaledVector(frame.binormals[i]!, 0.009 * sin(a));
        tubulin.bead(subunit, 0.0036, '#6bb4fd');
        if (i < n)
          tubulin.bead(subunit.addScaledVector(frame.tangents[i]!, 0.004), 0.0035, '#8af9f2');
      }
    }
    spb.add(new T.Mesh(new T.TubeGeometry(curve, 24, 0.0062, 10, false), mtMat));
  };
  const attachments = new Spindle(spb, chromatin);
  const intranuclearDirs: [number, number, number][] = [
    [-0.18, 0.11, -0.62],
    [0.14, -0.14, -0.66],
    [-0.1, -0.18, -0.56],
    [0.08, 0.16, -0.58],
    [-0.03, -0.02, -0.72],
    [0.2, 0.02, -0.52],
  ];
  for (const [dx, dy, dz] of intranuclearDirs) {
    const curve = new T.CatmullRomCurve3([
      new V(dx * 0.1, dy * 0.1, -0.026),
      new V(dx * 0.56, dy * 0.54, dz * 0.52),
      new V(dx, dy, dz),
    ]);
    microtubule(curve);
    attachments.attach(curve);
  }
  attachments.draw();

  // Sweeping cytoplasmic astral microtubules arching out toward the bud neck!
  const astralPaths: [number, number, number][][] = [
    [
      [0.01, 0.01, 0.03],
      [0.16, 0.09, 0.36],
      [0.42, 0.16, 0.72],
    ],
    [
      [-0.01, -0.01, 0.03],
      [-0.12, 0.08, 0.3],
      [-0.24, 0.18, 0.58],
    ],
    [
      [0.015, -0.015, 0.03],
      [0.11, -0.14, 0.28],
      [0.24, -0.28, 0.52],
    ],
  ];
  for (const pts of astralPaths) {
    const curve = new T.CatmullRomCurve3(pts.map((p) => new V(...p)));
    microtubule(curve);
  }
  tubulin.drawAt(spb, 'ultra');
  group.add(spb);
}

// Fibre tessellation changes the final population. Allocate the instance
// buffers once the sites are known, keeping draw counts and storage identical.
class Granules {
  private readonly poses: T.Matrix4[] = [];
  private readonly tints: T.Color[] = [];
  add(point: T.Vector3, r: number, color: T.Color) {
    const p = point.clone().clampLength(0, limit - r);
    this.poses.push(new T.Matrix4().makeScale(r, r * 0.86, r * 0.91).setPosition(p));
    this.tints.push(color);
  }

  draw(group: T.Group, detail: number) {
    const geo = new T.IcosahedronGeometry(1, detail);
    geo.setAttribute('normal', geo.getAttribute('position'));
    const mesh = new T.InstancedMesh(
      geo,
      microSurface('#f0d0ea', 0.06, { roughness: 0.34, rimTint: '#e67ad0' }),
      this.poses.length,
    );
    this.poses.forEach((pose, i) => {
      mesh.setMatrixAt(i, pose);
      mesh.setColorAt(i, this.tints[i]!);
    });
    group.add(mesh);
  }
}

// Phase-separated yeast crescent nucleolus curving along the upper-left periphery.
function crescent(t: number) {
  const a = 1.15 + t * 2.55;
  const radial = new V(cos(a), sin(a), 0);
  const center = radial.clone().multiplyScalar(0.39 + 0.03 * cos(t * 8) + 0.02 * sin(t * 17));
  center.z = 0.24 + 0.045 * sin(5.2 * t) + 0.018 * cos(16 * t);
  const span = sqrt(4 * t * (1 - t)) * (0.92 + 0.13 * sin(8 * t - 2) - 0.066 * cos(24 * t));
  const offset = (phi: number) => {
    const folds =
      1 +
      0.13 * sin(5 * phi + t * 21) * cos(14 * t) +
      0.08 * sin(35 * t - phi * 3) +
      0.05 * cos(phi * 9 + 57 * t);
    const x = span * folds * cos(phi),
      y = span * folds * sin(phi);
    const delta = radial.clone().multiplyScalar(0.19 * x - 0.075 * y);
    delta.z = -0.092 * x - 0.21 * y;
    return delta;
  };
  return { center, offset };
}

// rDNA transcription units lie along the visible flank of the crescent.
// Short transcripts fan into longer, folded strands with attached particles.
// Sample the same displaced contour as the body to seat the polymerases.
function nucleolarFibres(group: T.Group) {
  const scaffold = new Detail(),
    branches = new Detail();
  const sample = (t: number, phi: number, lift: number) => {
    const { center, offset } = crescent(t);
    const outward = offset(phi);
    return center.add(outward.clone().setLength(outward.length() + lift)).clampLength(0, 0.69);
  };
  for (let unit = 0; unit < 3; unit++) {
    const backbone = [];
    for (let i = 0; i <= 70; i++) {
      const u = i / 70;
      const t = 0.078 + 0.287 * unit + 0.262 * u;
      const a = -2.28 + 0.15 * sin(t * 24) + 0.055 * cos(u * 9);
      const p = sample(t, a, 0.028);
      backbone.push(p);
      if (i % 5 !== 2) continue;
      const sign = i % 2 ? -1 : 1;
      scaffold.complex(p, 0.012, '#ff7f67', '#ffe79d', i);
      const path = [p];
      const n = 6 + Math.round(12 * u);
      for (let j = 1; j <= n; j++) {
        const f = j / n;
        const phi = a + sign * (0.23 + u * 0.57) * f;
        const q = sample(
          t + 0.012 * f + 0.007 * sin(j * 1.45 + i),
          phi,
          0.029 + 0.013 * sin(j * 0.75) + 0.015 * f,
        );
        path.push(q);
        if (j % 3 === 1) branches.bead(q, 0.0054, j % 2 ? '#ffca89' : '#f47784', 0.19);
      }
      scaffold.strand(path, 0.0037, sign > 0 ? '#ffad82' : '#ff7494', n * 2);
      const tip = path[n]!;
      branches.complex(tip, 0.009 + u * 0.008, '#ed6285', '#ffca9f', i);
      if (i % 4 === 2) {
        scaffold.glow(tip, 0.084, '#ff774a', 0.2);
        branches.transfer(p, tip, 0.0058, '#ffe4a6');
      }
    }
    scaffold.strand(backbone, 0.0064, '#ffab8e', 92);
  }
  scaffold.drawAt(group, 'high');
  branches.drawAt(group, 'ultra');
}

function displace(p: T.Vector3) {
  const angle = Math.atan2(p.y, p.x);
  const t = T.MathUtils.clamp(((angle < 0 ? angle + tau : angle) - 1.15) / 2.55, 0, 1);
  const { center } = crescent(t);
  const d = Math.hypot(p.x - center.x, p.y - center.y);
  const width = 0.12 + 0.22 * sqrt(4 * t * (1 - t));
  p.z -= Math.max(0, p.z - 0.04) * (1 - T.MathUtils.smoothstep(d, width * 0.35, width));
  return p.clampLength(0, 0.65);
}

// Phase-separated crescent nucleolus, multi-hue 3D chromosome territories, and
// glowing RNA Polymerase II transcription foci inside the unobstructed cavity.
// The envelope and its machinery must use the very same pore sites, even
// when the camera first resolves the complexes much later.
export function buildNucleus(group: T.Group, radius: number) {
  const chromatin = nucleusDetail(group);
  const sites = buildSectionedEnvelope(group, radius);
  return (target: T.Group) => nuclearPoreComplexes(target, radius, chromatin, sites);
}

function nucleusDetail(group: T.Group) {
  let seed = 523859;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const direction = () => new V(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
  const pick = (palette: T.Color[]) => palette[Math.floor(random() * palette.length)]!;
  const blush = ['#961a4e', '#dd3f70', '#f56c8e', '#ffa2ba', '#ffd8bc'].map((c) => new T.Color(c));
  // Distinct chromosome territory hues (amethyst, indigo, orchid, luminous lilac).
  const territories = [
    ['#4f258a', '#7c3ec4', '#b46ef0'],
    ['#323294', '#5658cc', '#8ca4ff'],
    ['#75248c', '#b044bf', '#eb88f5'],
    ['#5e2fa6', '#9a68ea', '#d6b6ff'],
  ].map((row) => row.map((c) => new T.Color(c)));

  const grain = new Granules();
  const nodule = new Granules();

  // Luminous RNA Polymerase II transcription factories along active euchromatin loops.
  const polFociGeo = new T.IcosahedronGeometry(1, 1);
  const polFociMat = microSurface('#ffe48a', 0.92, { roughness: 0.2, rimTint: '#88f4ff' });
  const polFoci = new T.InstancedMesh(polFociGeo, polFociMat, 28);
  let fociCount = 0;
  const fociPose = new T.Matrix4();

  const nucleolus = new Fibres();
  for (let i = 0; i <= 104; i++) {
    const t = i / 104;
    const { center, offset } = crescent(t);
    const shade = 0.72 + 0.2 * sin(16 * t + 0.5) + 0.08 * cos(41 * t);
    nucleolus.ring(center, 48, i === 0, offset, blush[3]!, shade);
  }
  nucleolus.draw(
    group,
    surface('#f2757f', 0.38, 1.5, {
      roughness: 0.32,
      clearcoat: 0.8,
      clearcoatRoughness: 0.16,
      sssTint: '#ff5292',
      sssStrength: 1.05,
      relief: 0.22,
    }),
  );

  nucleolarFibres(group);
  for (let i = 0; i < 185; i++) {
    const t = 0.035 + random() * 0.93;
    const { center, offset } = crescent(t);
    const site = center.add(offset(random() * tau).multiplyScalar(0.77 + 0.27 * random()));
    const r = (0.015 + random() ** 2 * 0.036) * (0.55 + sqrt(t * (1 - t)));
    nodule.add(site, r, pick(blush));
    for (let j = 0; j < 8; j++) {
      const p = site.clone().addScaledVector(direction(), (0.72 + random()) * r);
      grain.add(p, 0.004 + 0.012 * random() ** 2, pick(blush));
    }
  }

  const nucleosomes = new Detail();
  const winding = new Detail();
  const cores: T.Matrix4[] = [];
  const bundles = new Fibres(),
    wisps = new Fibres();

  const weave = (
    path: T.Vector3[],
    radius: number,
    phase: number,
    heavy: boolean,
    palette: T.Color[],
  ) => {
    const curve = new T.CatmullRomCurve3(path);
    const segments = handheld ? (heavy ? 88 : 56) : heavy ? 336 : 232;
    const frame = curve.computeFrenetFrames(segments, false);
    const tube = heavy ? bundles : wisps;
    const loose: T.Vector3[] = [];
    const left: T.Vector3[] = [],
      right: T.Vector3[] = [];
    const hue = palette[heavy ? 1 : 2]!.clone().lerp(pick(palette), 0.5);
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const p = curve.getPointAt(u);
      const x = frame.normals[i]!,
        y = frame.binormals[i]!;
      const s = phase + 42 * u;
      p.addScaledVector(x, 0.0045 * sin(2.7 * s + 0.6 * cos(s))).addScaledVector(
        y,
        0.0055 * cos(3.1 * s),
      );
      const wave = 0.5 + 0.5 * sin(s * 0.74 + 1.1 * sin(s * 0.42));
      const nucleosome = 1 + (heavy ? 0.24 : 0.18) * sin(s * 6.0);
      const tip = Math.min(1, i / 8, (segments - i) / 8);
      const r = radius * (0.62 + 0.52 * wave + 0.14 * sin(2.4 * s)) * nucleosome * tip;
      const offset = (a: number) => x.clone().multiplyScalar(cos(a)).addScaledVector(y, sin(a));
      // Both strands follow the local fibre frame, including bends near
      // the nuclear envelope. Bridge the same stations across the groove.
      if (heavy) {
        const angle = s * 1.55;
        const out = offset(angle);
        const side = offset(angle + PI / 2);
        const middle = p.clone().addScaledVector(out, r + 0.012);
        const a = middle.clone().addScaledVector(side, 0.011).clampLength(0, limit);
        const b = middle.clone().addScaledVector(side, -0.011).clampLength(0, limit);
        left.push(a);
        right.push(b);
        if (i % 6 === 0) {
          winding.bead(a, 0.009, '#ffd0ec', 0.34);
          winding.bead(b, 0.009, '#91bfff', 0.26);
          winding.strand([a, b], 0.0039, '#e495cd', 1);
        }
      }
      tube.ring(
        p,
        handheld ? 6 : heavy ? 12 : 8,
        i === 0,
        (a) => offset(a).multiplyScalar(r * (1 + 0.12 * cos(3 * a - 0.8 * s))),
        hue,
        0.54 + 0.42 * wave + 0.14 * sin(s * 1.7),
      );
      // Sample attached structures at the original arc-length intervals.
      if (i % 2) continue;
      const site = i / 2;
      if (heavy && site % 4 === 0) {
        const delta = offset(0.78 * s + 0.87 * cos(0.52 * s));
        loose.push(p.clone().addScaledVector(delta, r + 0.015 + 0.036 * (1 - wave)));
      }
      if (heavy && site % 6 === 3) {
        const core = p.clone().addScaledVector(offset(s * 1.37), r * 1.07);
        const tangent = frame.tangents[i]!;
        const pose = new T.Matrix4().makeBasis(x, tangent, y.clone().negate());
        pose.multiply(new T.Matrix4().makeRotationZ(s * 0.79));
        cores.push(pose.scale(new V().setScalar(radius / 0.024)).setPosition(core));
      }
      if (heavy && site % 17 === 6) {
        nodule.add(p, radius * (1.1 + 0.5 * wave), pick(palette));
      }
      // Seed glowing transcription foci on exposed forward euchromatin loops.
      if (!heavy && site === (handheld ? 10 : 40) && fociCount < 28 && p.z > 0.02) {
        const fr = 0.014 + 0.009 * random();
        polFoci.setMatrixAt(fociCount++, fociPose.makeScale(fr, fr, fr).setPosition(p));
      }
      if (site % (heavy ? 2 : 5) === 0) {
        const q = p.clone().addScaledVector(offset(random() * tau), r * (0.65 + 0.52 * random()));
        grain.add(q, (heavy ? 0.007 : 0.0038) + random() ** 2 * 0.009, pick(palette));
      }
    }
    if (heavy) {
      winding.strand(left, 0.0064, '#f6a1f6', segments);
      winding.strand(right, 0.0064, '#85a7ff', segments);
    }
    return loose;
  };

  for (let k = 0; k < 40; k++) {
    const palette = territories[k % territories.length]!;
    const head = direction().multiplyScalar(0.46 + random() * 0.16);
    const tangent = direction();
    const path = [displace(head.clone())];
    for (let i = 0; i < 23; i++) {
      const inward = T.MathUtils.smoothstep(head.length(), 0.37, 0.64);
      tangent
        .addScaledVector(direction(), 0.85 + random() * 0.96)
        .addScaledVector(head, -inward * 2.76)
        .normalize();
      head.addScaledVector(tangent, 0.1 + 0.106 * random()).clampLength(0, 0.65);
      path.push(displace(head.clone()));
    }
    if (k < 19) {
      const tails = weave(path, 0.017 + 0.011 * random(), k * 2.39, true, palette);
      weave(tails, 0.0058 + 0.0045 * random(), k * 4.8, false, palette);
    } else {
      weave(path, 0.0058 + random() * 0.0065, k * 3.17, false, palette);
    }
  }

  for (let i = 0; i < 1400; i++) {
    const { center, offset } = crescent(0.025 + random() * 0.95);
    const p = center.add(offset(tau * random()).multiplyScalar(0.99 + 0.05 * random()));
    grain.add(p, 0.0038 + 0.008 * random() ** 2, pick(blush));
  }

  for (let j = 0; j < 22; j++) {
    const p = sampleDirection(j, 22).multiplyScalar(0.44 + 0.13 * sin(j * 4.71));
    nucleosomes.complex(p, 0.028, '#ff789a', '#ffe7aa', j);
    nucleosomes.glow(p, 0.31, '#fc4aab', 0.34);
  }
  nucleosomes.glow(new V(0.2, -0.15, 0.36), 0.74, '#8940fe', 0.29);
  nodule.draw(group, 1);
  const fine = new T.Group();
  grain.draw(fine, 0);
  nucleosomes.draw(fine);
  assemble(fine, cores, { overview: spool(false), close: spool(true), diameter: 0.047 });
  polFoci.count = fociCount;
  fine.add(polFoci);

  bundles.draw(
    group,
    surface('#cca2ff', 0.25, 1.25, {
      roughness: 0.32,
      clearcoat: 0.84,
      clearcoatRoughness: 0.16,
      sssTint: '#a65eff',
      sssStrength: 0.9,
      relief: 0.18,
    }),
  );
  wisps.draw(
    fine,
    surface('#f1ccff', 0.33, 0.95, {
      roughness: 0.26,
      clearcoat: 0.86,
      sssTint: '#c888ff',
      sssStrength: 1.0,
      relief: 0.12,
    }),
  );
  detailAt(fine, 'high');
  group.add(fine);
  winding.drawAt(group, 'ultra');
  return cores.map((m) => new V().setFromMatrixPosition(m));
}

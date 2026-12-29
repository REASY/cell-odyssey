// Endoplasmic reticulum sheets & peripheral cortical tubules, asymmetric 80S
// ribosomes (60S + 40S subunits), and dispersed yeast Golgi cisternae with
// separate geodesic clathrin triskelion protein coats.
import { handheld } from './resolution';
import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { motherAxes, nucleusSphere, vacuoleSphere } from './geometry';
import { ExitSites } from './er-exit';
import { Detail, sequence } from './detail';
import type { SurfaceOptions } from './optics';

const V = T.Vector3;
const { sin, cos, PI } = Math;
type XYZ = [number, number, number];
type Surface = (
  hex: string,
  glow?: number,
  scale?: number,
  opts?: SurfaceOptions,
) => T.MeshSSSNodeMaterial;
export type RibosomeDock = {
  setOriented(i: number, p: T.Vector3, normal: T.Vector3, spin: number, r: number): void;
  update(n: number): void;
};
type Sheet = [halfWidth: number, tilt: number, pores: [number, number][], spine: XYZ[]];

// Sculpted eukaryotic 80S ribosome (larger docked 60S subunit + smaller seated
// 40S cap with inter-subunit cleft), vertex-colored for molecular contrast.
export function ribosome80SGeometry() {
  const large = new T.SphereGeometry(1, 7, 5);
  const lp = large.getAttribute('position');
  const lc = new Float32Array(lp.count * 3);
  const v = new V();
  const c60 = new T.Color('#cf8e38');
  const c60Hi = new T.Color('#ebc072');
  const tmp = new T.Color();
  for (let i = 0; i < lp.count; i++) {
    v.fromBufferAttribute(lp, i);
    // Slightly flattened asymmetric dome with central stalk shoulder.
    const x = v.x * 1.02 + 0.14 * Math.max(0, v.x) * (1 - v.y * v.y);
    const y = v.y * 0.78 - 0.12;
    const z = v.z * 0.92;
    lp.setXYZ(i, x, y, z);
    tmp.copy(c60).lerp(c60Hi, T.MathUtils.clamp((v.y + 1) * 0.5, 0, 1));
    lc[i * 3] = tmp.r;
    lc[i * 3 + 1] = tmp.g;
    lc[i * 3 + 2] = tmp.b;
  }
  large.setAttribute('color', new T.BufferAttribute(lc, 3));

  const small = new T.SphereGeometry(1, 6, 4);
  const sp = small.getAttribute('position');
  const sc = new Float32Array(sp.count * 3);
  const c40 = new T.Color('#f2dfb8');
  const c40Sh = new T.Color('#ba9464');
  for (let i = 0; i < sp.count; i++) {
    v.fromBufferAttribute(sp, i);
    // Elongated 40S head/body nestled asymmetrically atop the 60S crown.
    const x = v.x * 0.76 + 0.18;
    const y = v.y * 0.54 + 0.68;
    const z = v.z * 0.62;
    sp.setXYZ(i, x, y, z);
    tmp.copy(c40Sh).lerp(c40, T.MathUtils.clamp((v.y + 0.8) * 0.6, 0, 1));
    sc[i * 3] = tmp.r;
    sc[i * 3 + 1] = tmp.g;
    sc[i * 3 + 2] = tmp.b;
  }
  small.setAttribute('color', new T.BufferAttribute(sc, 3));

  const merged = mergeGeometries([large, small], false);
  large.dispose();
  small.dispose();
  merged.computeVertexNormals();
  return merged;
}

// Perinuclear & cisternal ER sheets in µm.
const reticulum: Sheet[] = [
  [
    0.24,
    1.15,
    [
      [0.32, 0.58],
      [0.76, 0.34],
    ],
    [
      [-1.88, 0.79, 0.73],
      [-1.82, 1.1, 0.69],
      [-1.58, 1.31, 0.62],
      [-1.28, 1.435, 0.728],
      [-0.92, 1.46, 0.91],
      [-0.62, 1.45, 0.87],
    ],
  ],
  [
    0.26,
    1.28,
    [[0.45, 0.4]],
    [
      [-1.65, 0.83, -0.01],
      [-1.47, 1.13, -0.08],
      [-1.14, 1.32, 0.06],
      [-0.82, 1.35, 0.1],
      [-0.43, 1.36, 0.29],
      [-0.09, 1.19, 0.29],
      [0.064, 0.93, 0.13],
    ],
  ],
  [
    0.255,
    1.05,
    [
      [0.24, 0.44],
      [0.64, 0.65],
    ],
    [
      [-1.705, 0.56, 0.41],
      [-1.68, 0.17, 0.47],
      [-1.47, -0.17, 0.62],
      [-1.04, -0.4, 0.72],
      [-0.61, -0.48, 0.703],
      [-0.36, -0.43, 0.59],
    ],
  ],
  [
    0.3,
    1.2,
    [
      [0.38, 0.51],
      [0.75, 0.31],
    ],
    [
      [-1.69, 0.12, -0.14],
      [-1.57, -0.29, -0.1],
      [-1.26, -0.53, 0.07],
      [-0.89, -0.72, 0.04],
      [-0.48, -0.743, -0.012],
      [-0.12, -0.565, 0.067],
    ],
  ],
  [
    0.25,
    1.13,
    [[0.61, 0.56]],
    [
      [-1.805, 0.53, -0.38],
      [-1.96, 0.14, -0.21],
      [-1.91, -0.24, -0.09],
      [-1.69, -0.55, -0.16],
      [-1.48, -0.84, -0.12],
    ],
  ],
  [
    0.235,
    0.99,
    [[0.33, 0.6]],
    [
      [-0.29, 1.19, -0.39],
      [0.05, 0.98, -0.36],
      [0.19, 0.65, -0.32],
      [0.22, 0.32, -0.39],
      [0.11, 0.035, -0.31],
    ],
  ],
  [
    0.245,
    0.5,
    [
      [0.24, 0.47],
      [0.76, 0.59],
    ],
    [
      [-1.28, -0.27, -0.68],
      [-1.51, 0.12, -0.76],
      [-1.23, 0.61, -0.95],
      [-0.75, 0.88, -0.88],
      [-0.27, 0.87, -0.78],
    ],
  ],
  [
    0.235,
    0.65,
    [[0.49, 0.43]],
    [
      [-1.54, -0.629, -0.564],
      [-1.31, -1.005, -0.577],
      [-1.03, -1.14, -0.61],
      [-0.638, -1.26, -0.66],
      [-0.435, -1.25, -0.95],
    ],
  ],
  // Fanned rough sheets over the outer shoulder of the nucleus. The
  // foreground faces are tilted toward the viewer to expose the openings.
  [
    0.162,
    0.39,
    [
      [0.26, 0.49],
      [0.53, 0.62],
      [0.79, 0.36],
    ],
    [
      [-1.55, 0.92, 0.98],
      [-1.32, 1.1, 1.105],
      [-1.01, 1.23, 1.06],
      [-0.66, 1.225, 1.14],
      [-0.39, 1.18, 1.065],
      [-0.18, 1.09, 0.88],
    ],
  ],
  [
    0.158,
    -0.36,
    [
      [0.3, 0.56],
      [0.68, 0.42],
    ],
    [
      [-1.51, 1.16, 0.82],
      [-1.25, 1.37, 0.97],
      [-0.92, 1.49, 1.05],
      [-0.56, 1.52, 0.96],
      [-0.33, 1.44, 0.95],
      [-0.117, 1.33, 0.82],
    ],
  ],
  [
    0.136,
    0.37,
    [
      [0.22, 0.39],
      [0.47, 0.54],
      [0.77, 0.61],
    ],
    [
      [-1.82, 0.24, 0.65],
      [-1.72, -0.13, 0.78],
      [-1.41, -0.42, 0.91],
      [-1.04, -0.563, 0.91],
      [-0.72, -0.585, 0.836],
      [-0.42, -0.481, 0.789],
    ],
  ],
];

// Each cisterna has its own bowl axis. Stagger in depth as well as
// elevation to expose the fenestrated faces from the starting camera.
// The loose grouping at the transport landmark is illustrative.
const golgiSheets: Sheet[] = [
  [
    0.198,
    0.914,
    [
      [0.32, 0.48],
      [0.71, 0.61],
    ],
    [
      [0.19, 1.375, 0.74],
      [0.398, 1.23, 0.986],
      [0.63, 1.22, 1.082],
      [0.868, 1.41, 0.98],
    ],
  ],
  [
    0.209,
    1.08,
    [
      [0.36, 0.62],
      [0.66, 0.36],
    ],
    [
      [0.497, 1.137, 0.611],
      [0.66, 1.001, 0.612],
      [0.899, 1.01, 0.647],
      [1.17, 1.04, 0.74],
      [1.483, 1.157, 0.654],
    ],
  ],
  [
    0.231,
    1.052,
    [
      [0.25, 0.66],
      [0.51, 0.34],
      [0.754, 0.565],
    ],
    [
      [0.234, 1.012, 1.192],
      [0.477, 0.856, 1.164],
      [0.762, 0.824, 1.113],
      [1.031, 0.894, 1.144],
      [1.197, 1.071, 1.084],
    ],
  ],
  [
    0.187,
    2.11,
    [
      [0.4, 0.46],
      [0.71, 0.61],
    ],
    [
      [0.68, 0.742, 0.583],
      [0.898, 0.621, 0.595],
      [1.166, 0.608, 0.632],
      [1.425, 0.674, 0.56],
      [1.548, 0.827, 0.445],
    ],
  ],
  [
    0.194,
    1.14,
    [
      [0.34, 0.38],
      [0.63, 0.64],
    ],
    [
      [0.307, 0.535, 1.06],
      [0.488, 0.35, 1.255],
      [0.793, 0.323, 1.26],
      [1.066, 0.368, 1.077],
      [1.235, 0.508, 0.971],
    ],
  ],
  [
    0.213,
    1.14,
    [[0.5, 0.59]],
    [
      [-0.522, -1.056, 1.03],
      [-0.38, -1.23, 1.1],
      [-0.185, -1.31, 1.095],
      [0.116, -1.299, 0.963],
    ],
  ],
  [
    0.167,
    1.24,
    [],
    [
      [-0.38, -1.433, 1.17],
      [-0.18, -1.62, 1.04],
      [0.105, -1.594, 0.95],
      [0.265, -1.447, 0.75],
    ],
  ],
  [
    0.26,
    0.5,
    [[0.46, 0.44]],
    [
      [0.19, -0.32, -1.34],
      [0.414, -0.543, -1.31],
      [0.789, -0.48, -1.18],
      [1.04, -0.241, -1.04],
    ],
  ],
];

const obstacles = [nucleusSphere, vacuoleSphere].map(({ center, radius }) => ({
  point: new V(...center),
  radius: radius + 0.11,
}));

function constrain(p: T.Vector3) {
  for (const { point, radius } of obstacles) {
    const d = p.distanceTo(point);
    if (d < radius)
      p.sub(point)
        .setLength(radius - 0.044 * Math.tanh((radius - d) / 0.044))
        .add(point);
  }
  const r = Math.hypot(p.x / motherAxes[0], p.y / motherAxes[1], p.z / motherAxes[2]);
  if (r > 0.88) p.multiplyScalar((0.88 + 0.05 * Math.tanh((r - 0.88) / 0.05)) / r);
  return p;
}

interface Section {
  p: T.Vector3;
  normal: T.Vector3;
  thickness: number;
  top: number;
  bottom: number;
  u: number;
  v: number;
}

const budProfile = [
  [-0.2, 0.68],
  [0.02, 0.63],
  [0.22, 0.52],
  [0.38, 0.56],
  [0.63, 0.82],
  [0.91, 0.97],
  [1.21, 1],
  [1.54, 0.94],
  [1.82, 0.76],
  [2.02, 0.48],
  [2.12, 0.25],
] as const;
const grainProfile = [
  [-0.17, 0.84],
  [0.39, 1],
  [0.86, 0.69],
] as const;
type Attachment = { foot: T.Vector3; axis: T.Vector3; radius: number };

// Cortical & connecting peripheral ER tubules (West et al., 2011).
function peripheralER() {
  const cortex = (angle: number, z: number) => {
    const t = (angle * PI) / 180;
    const f = Math.sqrt(0.916 ** 2 - (z / motherAxes[2]) ** 2);
    return new V(-motherAxes[0] * cos(t) * f, -motherAxes[1] * sin(t) * f, z);
  };
  const a = cortex(33, 0.58),
    b = cortex(44, 0.48),
    c = cortex(57, 0.62);
  const d = cortex(39, 1.06),
    e = cortex(50, 1.17),
    f = cortex(58, 1.04);
  const g = cortex(51, 0.8),
    h = cortex(44, 0.89);
  const left = new V(-1.735, 0.49, 0.82);
  const above = new V(-0.398, 1.29, 0.867);
  const below = new V(-0.28, -0.332, 0.832);
  return [
    [left, new V(-1.68, 0.77, 0.9), new V(-1.55, 0.92, 0.98), new V(-1.51, 1.16, 0.82)],
    [above, new V(-0.18, 1.09, 0.88), new V(-0.042, 1.2, 0.83), new V(-0.117, 1.33, 0.82)],
    [below, new V(-0.42, -0.481, 0.789), new V(-0.61, -0.48, 0.703)],
    [new V(-1.68, 0.17, 0.47), new V(-1.82, 0.24, 0.65), left],
    [a, cortex(37, 0.46), b, cortex(52, 0.55), c, cortex(60, 0.84), f],
    [a, cortex(35, 0.89), d, cortex(44, 1.21), e, cortex(55, 1.08), f],
    [b, cortex(45, 0.68), h, cortex(41, 0.91), d],
    [e, cortex(51, 1.03), g, cortex(48, 0.81), h],
    [g, cortex(55, 0.83), f],
    [c, new V(-1.13, -1.58, 0.23), new V(-1.21, -1.32, -0.19), new V(-1.31, -1.005, -0.577)],
    [a, new V(-1.853, -0.902, 0.32), new V(-1.782, -0.64, 0.052), new V(-1.69, -0.55, -0.16)],
    [
      new V(-1.88, 0.79, 0.73),
      new V(-1.815, 0.653, 0.841),
      left,
      new V(-1.728, 0.247, 0.693),
      new V(-1.68, 0.17, 0.47),
    ],
    [left, new V(-1.645, 0.599, 0.664), new V(-1.698, 0.683, 0.383), new V(-1.65, 0.83, -0.01)],
    [
      new V(-0.62, 1.45, 0.87),
      new V(-0.485, 1.428, 0.933),
      above,
      new V(-0.449, 1.22, 0.656),
      new V(-0.43, 1.36, 0.29),
    ],
    [
      above,
      new V(-0.173, 1.266, 0.854),
      new V(-0.032, 1.128, 0.739),
      new V(-0.003, 1.079, 0.514),
      new V(-0.09, 1.19, 0.29),
    ],
    [
      new V(-0.61, -0.48, 0.703),
      new V(-0.491, -0.453, 0.858),
      below,
      new V(-0.204, -0.355, 0.687),
      new V(-0.36, -0.43, 0.59),
    ],
    [
      below,
      new V(-0.157, -0.241, 0.72),
      new V(-0.114, -0.118, 0.534),
      new V(-0.123, -0.168, 0.31),
      new V(-0.08, -0.379, 0.168),
      new V(-0.12, -0.565, 0.067),
    ],
    // Additional perinuclear-to-cortical sweeping ER bridges hugging the upper-right & lower cortex.
    [
      new V(-0.62, 1.45, 0.87),
      new V(-0.32, 1.62, 0.65),
      new V(0.06, 1.68, 0.32),
      new V(0.32, 1.56, -0.08),
    ],
    [
      new V(-1.48, -0.84, -0.12),
      new V(-1.24, -1.16, 0.16),
      new V(-0.92, -1.36, 0.42),
      new V(-0.56, -1.38, 0.36),
    ],
    [new V(-1.58, 1.31, 0.62), new V(-1.66, 1.42, 0.28), new V(-1.47, 1.13, -0.08)],
  ];
}

// Truncated icosahedron edges & vertices for geodesic clathrin triskelion coats.
export function cageEdges() {
  const shape = new T.IcosahedronGeometry(1, 0);
  const p = shape.getAttribute('position');
  const edges: [T.Vector3, T.Vector3][] = [];
  const third = (a: T.Vector3, b: T.Vector3) =>
    a
      .clone()
      .lerp(b, 1 / 3)
      .normalize();
  for (let i = 0; i < p.count; i += 3) {
    const tri = [0, 1, 2].map((j) => new V().fromBufferAttribute(p, i + j));
    for (let j = 0; j < 3; j++) {
      const a = tri[j]!,
        b = tri[(j + 1) % 3]!,
        c = tri[(j + 2) % 3]!;
      const start = third(a, b);
      edges.push([start, third(a, c)]);
      if (a.z < b.z || (a.z === b.z && (a.y < b.y || (a.y === b.y && a.x < b.x)))) {
        edges.push([start, third(b, a)]);
      }
    }
  }
  shape.dispose();
  return edges;
}

function build(
  group: T.Group,
  sheets: Sheet[],
  material: T.MeshSSSNodeMaterial,
  coatMaterial?: T.MeshSSSNodeMaterial,
  grains?: RibosomeDock,
) {
  const positions: number[] = [],
    colors: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  // Separate buffer batch for shimmering pearl-ivory clathrin triskelion cages
  // so protein coats visually separate from the ruby-coral lipid vesicle bud.
  const cPos: number[] = [],
    cCol: number[] = [],
    cUv: number[] = [],
    cIdx: number[] = [];

  const exits = grains && new ExitSites();
  const lipids = new Detail();
  const rim = new Detail();
  const domains = sequence(grains ? 474 : 742);
  const core = grains ? new T.Color(0.145, 0.34, 0.86) : new T.Color(0.58, 0.102, 0.29);
  const buds = new Detail();
  const edge = grains ? new T.Color(0.48, 0.84, 1.52) : new T.Color(1.24, 0.79, 0.71);
  const coatCore = new T.Color(0.66, 0.54, 0.56);
  const coatCrest = new T.Color(0.96, 0.89, 0.82);

  let count = 0;
  let state = 14127;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const margins: Attachment[] = [],
    coat: Attachment[] = [];
  const cage = grains ? [] : cageEdges();

  function vertex(p: T.Vector3, u: number, v: number, tint: number) {
    const index = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    colors.push(...core.clone().lerp(edge, tint).toArray());
    uvs.push(u, v);
    return index;
  }

  function coatVertex(p: T.Vector3, u: number, v: number, tint: number) {
    const index = cPos.length / 3;
    cPos.push(p.x, p.y, p.z);
    cCol.push(
      ...coatCore
        .clone()
        .lerp(coatCrest, T.MathUtils.clamp(tint, 0, 1))
        .toArray(),
    );
    cUv.push(u, v);
    return index;
  }

  // High-tessellation smooth ER tubules with gently rounded terminal caps, OR
  // crisp geodesic clathrin struts directed into the separate coat mesh.
  function filament(path: T.Vector3[], radius: number, phase: number, isCoat = false) {
    const wire = path.length === 2;
    const line = wire ? new T.LineCurve3(path[0]!, path[1]!) : new T.CatmullRomCurve3(path);
    const n = wire ? 4 : Math.ceil(line.getLength() / 0.025);
    const sides = wire ? 6 : 12;
    const basis = line.computeFrenetFrames(n, false);
    const targetIdx = isCoat ? cIdx : indices;
    const targetPos = isCoat ? cPos : positions;
    const addV = isCoat ? coatVertex : vertex;

    let first = 0;
    for (let i = 0; i <= n; i++) {
      const frac = i / n;
      const center = line.getPointAt(frac);
      const u = basis.normals[i]!,
        v = basis.binormals[i]!;
      const t = i * 0.022;
      let r: number;
      if (wire) {
        // Clathrin triskelion leg swells gently at its terminal vertex hubs.
        const endHub = 1 + 0.42 * Math.pow(Math.abs(frac - 0.5) * 2, 2);
        center.addScaledVector(v, radius * 0.46 * sin(PI * frac) * cos(phase));
        r = radius * endHub;
        if (i === 0) center.addScaledVector(basis.tangents[i]!, -radius * 0.52);
        else if (i === n) center.addScaledVector(basis.tangents[i]!, radius * 0.52);
      } else {
        // Rounded dome taper at the very tips prevents flat polygon endcaps.
        const endFade = i === 0 || i === n ? 0.42 : 1;
        r =
          radius *
          endFade *
          (1 +
            0.1 * cos(19 * t + phase) +
            0.08 * sin(42 * t - phase) +
            0.34 * Math.exp(-Math.min(i, n - i) * 0.65));
      }
      const start = targetPos.length / 3;
      if (!i) first = start;
      for (let j = 0; j < sides; j++) {
        const a = (2 * PI * j) / sides;
        const p = center
          .clone()
          .addScaledVector(u, r * cos(a))
          .addScaledVector(v, r * sin(a) * (wire ? 1 : 0.88 + 0.14 * sin(13 * t + phase)));
        const tint = isCoat
          ? 0.58 + 0.32 * cos(a + phase) + 0.14 * Math.abs(frac - 0.5) * 2
          : 0.49 + 0.2 * sin(12 * t + phase) + 0.15 * cos(2 * a + t);
        addV(p, t, a * r, tint);
        if (i) {
          const x = start + j,
            y = start + ((j + 1) % sides);
          targetIdx.push(x - sides, y - sides, y, x - sides, y, x);
        }
        // Dock oriented 80S ribosomes along the interior-facing flank of peripheral ER.
        if (
          grains &&
          !isCoat &&
          count < 1740 &&
          i > 1 &&
          i < n - 1 &&
          center.dot(p) < center.lengthSq() &&
          random() < 0.048
        ) {
          const size = 0.0115 + 0.0045 * random();
          const outward = p.clone().sub(center).normalize();
          grains.setOriented(
            count++,
            p.clone().addScaledVector(outward, 0.58 * size),
            outward,
            random() * 2 * PI,
            size,
          );
        }
      }
    }
    const last = first + n * sides;
    for (let j = 1; j < sides - 1; j++) {
      targetIdx.push(first, first + j + 1, first + j, last, last + j, last + j + 1);
    }
  }

  function lattice(
    { axis, foot, radius }: Attachment,
    radial: T.Vector3,
    lateral: T.Vector3,
    spin: number,
  ) {
    const point = (p: T.Vector3) => {
      const ripple = 1 + 0.048 * sin(4 * p.x + 6 * p.y + spin) * cos(spin + 3 * p.z);
      const height = p.z * 1.06 * ripple + 1.21;
      return foot
        .clone()
        .addScaledVector(axis, radius * height)
        .addScaledVector(
          radial,
          radius * (0.076 * height ** 2 + 1.12 * ripple * (cos(spin) * p.x - sin(spin) * p.y)),
        )
        .addScaledVector(lateral, radius * 1.08 * ripple * (sin(spin) * p.x + cos(spin) * p.y));
    };
    for (const [a, b] of cage) {
      if (Math.min(a.z, b.z) < -0.54 + 0.19 * sin(spin + 3 * a.x + b.y)) continue;
      const phase = spin + 7 * a.z + 4 * b.x;
      const start = point(a);
      const end = point(b);
      filament([start, end], radius * (0.057 + 0.011 * cos(phase)), phase, true);
      // Raised hubs follow the same curved cage as the bent legs.
      const hub = start.clone().lerp(end, 0.13);
      buds.bead(hub, radius * 0.079, '#ffe5ba', 0.16);
      buds.bead(hub.lerp(end, 0.72), radius * 0.062, '#ffab8f', 0.12);
    }
  }

  function attach({ foot, axis, radius }: Attachment, bud: boolean) {
    const radial = new V(0, 1, 0);
    if (Math.abs(axis.y) > 0.91) radial.set(1, 0, 0);
    radial.cross(axis).normalize();
    const lateral = axis.clone().cross(radial);
    const slices = bud ? 24 : 10;
    const spin = 2 * PI * random();
    const coated = bud && radius > 0.045 && axis.z > -0.45;
    const base = vertex(foot.clone().addScaledVector(axis, -0.38 * radius), 0, 0, 0);
    const hue = 0.45 + 0.55 * random();
    let previous: number[] = [];
    for (const [z, size] of bud ? budProfile : grainProfile) {
      const ring = [];
      const center = foot
        .clone()
        .addScaledVector(axis, z * radius)
        .addScaledVector(radial, 0.076 * radius * z * z);
      for (let i = 0; i < slices; i++) {
        const a = (2 * PI * i) / slices + spin;
        const r = size * radius * (1 + 0.044 * sin(3 * a + z + spin));
        const p = center
          .clone()
          .addScaledVector(radial, r * cos(a))
          .addScaledVector(lateral, r * sin(a) * 0.94);
        const tint = bud
          ? (coated ? 0.36 : 0.95) * (0.14 + hue * (0.22 + 0.32 * z) + 0.07 * sin(4 * a + z))
          : hue;
        ring.push(vertex(p, a * radius, z * radius, tint));
        if (bud && !coated && z > 0.6 && random() < 0.12) {
          const normal = p
            .clone()
            .sub(center)
            .addScaledVector(axis, (z - 1.21) * radius)
            .normalize();
          coat.push({ foot: p, axis: normal, radius: 0.005 + 0.006 * random() });
        }
      }
      for (let i = 0; i < slices; i++) {
        const j = (i + 1) % slices;
        if (!previous.length) indices.push(base, ring[j]!, ring[i]!);
        else indices.push(previous[i]!, previous[j]!, ring[j]!, previous[i]!, ring[j]!, ring[i]!);
      }
      previous = ring;
    }
    const tip = foot
      .clone()
      .addScaledVector(axis, radius * (bud ? 2.15 : 1.08))
      .addScaledVector(radial, radius * (bud ? 0.35 : 0.09));
    const pole = vertex(tip, 0, radius, hue);
    for (let i = 0; i < slices; i++) indices.push(pole, previous[i]!, previous[(i + 1) % slices]!);
    if (coated) lattice({ foot, axis, radius }, radial, lateral, spin);
    if (!bud) return;
    // A partial collar of coat adaptors seats in the neck of the bud.
    for (let i = 0; i < 13; i++) {
      const a = (i * PI * 2) / 13 + spin;
      const footpoint = foot
        .clone()
        .addScaledVector(axis, (0.25 + 0.079 * sin(3 * a)) * radius)
        .addScaledVector(radial, cos(a) * 0.57 * radius)
        .addScaledVector(lateral, sin(a) * 0.57 * radius);
      buds.complex(footpoint, radius * 0.13, '#c63661', i % 2 ? '#ffc488' : '#ff6479', i);
    }
  }

  function lip(loop: Section[], outer = false) {
    const n = loop.length;
    const outward = loop.map(({ normal }, i) =>
      loop[(i + 2) % n]!.p.clone()
        .sub(loop[(i + n - 2) % n]!.p)
        .cross(normal)
        .normalize(),
    );
    // A scalloped protein collar follows each rolled lip. The attachment
    // frame comes from the sheet, including along the edges of openings.
    for (const side of [-1, 1]) {
      const row = loop.map(({ p, normal, thickness }, i) => {
        const phase = (2 * PI * i * Math.round(n / 13)) / n;
        const foot = p.clone().addScaledVector(outward[i]!, thickness * (0.85 + 0.25 * sin(phase)));
        const site = foot.addScaledVector(normal, side * thickness * (0.74 + 0.19 * cos(phase)));
        if (i % (grains ? 5 : 7) === 0)
          rim.complex(
            site,
            outer ? 0.0105 : 0.007,
            grains ? '#6651cd' : '#c43970',
            grains ? '#99eaff' : '#ffcc84',
            i,
          );
        return site;
      });
      rim.strand(
        row,
        outer ? 0.0046 : 0.0027,
        grains ? (side > 0 ? '#83baff' : '#7664ed') : side > 0 ? '#ffb481' : '#de3665',
        n,
        true,
      );
    }
    // Sample the actual rolled rim, including the rims of fenestrations.
    // Two rows of lipid heads wrap around the curved edge.
    for (let i = 0; i < n; i++) {
      const { p, thickness, normal } = loop[i]!;
      const next = loop[(i + 1) % n]!;
      const steps = Math.max(1, Math.ceil(p.distanceTo(next.p) / 0.013));
      for (let j = 0; j < steps; j++) {
        const fraction = j / steps;
        const edge = p
          .clone()
          .lerp(next.p, fraction)
          .addScaledVector(outward[i]!, 0.8 * thickness);
        for (const side of [-1, 1]) {
          const at = edge.clone().addScaledVector(normal, side * 0.39 * thickness);
          lipids.bead(
            at,
            grains ? 0.0052 : 0.0042,
            grains ? (side > 0 ? '#78cbff' : '#8094ff') : side > 0 ? '#ffbea7' : '#f55f97',
            0.26,
          );
        }
      }
    }
    if (outer && !grains) {
      for (let i = 2; i < n; i += 10 + Math.floor(17 * random())) {
        const { p, normal, thickness } = loop[i]!;
        const axis = outward[i]!.clone()
          .addScaledVector(normal, 1.7 * random() - 0.85)
          .normalize();
        const foot = p.clone().addScaledVector(axis, thickness * 0.75);
        margins.push({ foot, axis, radius: 0.026 + 0.034 * random() ** 1.25 });
      }
    }
    let previous = loop.map((section) => section.top);
    const roll = handheld ? 4 : outer ? 12 : 8;
    for (let step = 1; step <= roll; step++) {
      const a = (step * PI) / roll;
      const ring = loop.map(({ p, normal, thickness, bottom, u, v }, i) => {
        if (step === roll) return bottom;
        const offset = p
          .clone()
          .addScaledVector(normal, thickness * cos(a))
          .addScaledVector(outward[i]!, 0.78 * thickness * sin(a));
        const sheen = grains ? 0.66 : 0.72 + 0.16 * cos(22 * u + 9 * v);
        return vertex(offset, u, v + thickness * sin(a), 0.42 + sheen * sin(a));
      });
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        indices.push(previous[i]!, ring[i]!, ring[j]!, previous[i]!, ring[j]!, previous[j]!);
      }
      previous = ring;
    }
  }

  sheets.forEach(([width, tilt, pores, spine], k) => {
    const curve = new T.CatmullRomCurve3(spine.map((point) => new V(...point)));
    const length = curve.getLength(),
      phase = 1.83 * k;
    const nx = handheld
        ? Math.max(26, Math.ceil(length / 0.052))
        : Math.max(54, Math.ceil(length / (grains ? 0.022 : 0.013))),
      ny = handheld ? 16 : grains ? 30 : 42;
    const holeRadius = handheld ? 2 : grains ? 4 : 6;
    // Correct site probabilities for the area of a refined grid cell.
    const area = handheld && grains ? 0.56 : grains ? 0.284 : 0.26;
    const holes = pores.map(([x, y]) => [Math.round(x * nx), Math.round(y * ny)] as const);
    const grid: (Section | undefined)[] = [];
    const at = (i: number, j: number) => i + (nx + 1) * j;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        let x = i,
          y = j,
          hole = false,
          inside = false;
        for (const [cx, cy] of holes) {
          const dx = i - cx,
            dy = j - cy;
          const r = Math.max(Math.abs(dx), Math.abs(dy));
          if (r < holeRadius) inside = true;
          if (r === holeRadius) {
            // A softly lobed opening. Each loop shares the same grid
            // vertices as the two membrane faces and the rolled lip.
            const wave = sin(3 * Math.atan2(dy, dx) + phase + cx);
            const scale = (holeRadius - 0.33 + 0.29 * wave) / Math.hypot(dx, dy);
            x = cx + dx * scale;
            y = cy + dy * scale;
            hole = true;
          }
        }
        if (inside) continue;
        const u = (2 * x) / nx - 1,
          v = (2 * y) / ny - 1;
        // Round the planform and curl the margin back on the face.
        const s = 0.5 * (1 + u * Math.sqrt(1 - (grains ? 0.27 : 0.445) * v * v)),
          q = v * Math.sqrt(1 - (grains ? 0.49 : 0.63) * u * u);
        const t = PI * s,
          angle = tilt + (grains ? 0.22 : 0.24) * sin(2 * t + phase);
        const tangent = curve.getTangentAt(s);
        const side = new V(-tangent.y, tangent.x, 0).normalize().applyAxisAngle(tangent, angle);
        const normal = tangent.cross(side).normalize();
        const reach =
          q *
          width *
          (1 +
            0.12 * sin(5 * t + phase) +
            0.07 * cos(13 * t - phase) +
            0.11 * q * sin(3 * t + phase) +
            (grains ? 0.034 : 0.06) * q ** 2 * cos(9 * t + 4 * q + phase));
        const crease = sin(7 * t + 2.1 * q + phase) * cos(3.3 * q - 2 * t);
        const fold =
          width *
          ((grains ? 0.18 : 0.234) * q * q +
            (grains ? 0.058 : 0.044) * crease +
            0.08 * cos(4 * t + 2 * q) +
            0.031 * sin(10 * q + 3 * t + phase));
        const p = constrain(
          curve.getPointAt(s).addScaledVector(side, reach).addScaledVector(normal, fold),
        );
        const boundary = 1 - (1 - u ** 6) * (1 - v ** 6);
        const swell = (0.5 + 0.5 * cos(5 * t + phase + 2.4 * q)) ** 2;
        const thickness = hole
          ? 0.012
          : (grains ? 0.025 : 0.017 + 0.004 * swell) *
            (1 + 0.13 * crease + boundary * (grains ? 0.42 : 0.31 + 0.96 * swell));
        const tint = hole
          ? 0.44
          : 0.225 + 0.14 * crease + 0.066 * cos(9 * q + phase) + boundary * (0.16 + 0.25 * swell);
        const top = vertex(
          p.clone().addScaledVector(normal, thickness),
          s * length,
          q * width,
          tint,
        );
        const bottom = vertex(
          p.clone().addScaledVector(normal, -thickness),
          s * length,
          q * width,
          tint,
        );
        grid[at(i, j)] = { p, normal, thickness, top, bottom, u: s * length, v: q * width };

        // Small protein-rich domains on the sheet faces, concentrated
        // near the rolled edges and clear of openings and docking sites.
        if (!hole && domains() < area * (0.055 + boundary * 0.23)) {
          const face = domains() < 0.5 ? -1 : 1;
          const site = p.clone().addScaledVector(normal, (thickness + 0.002) * face);
          if (domains() < 0.105)
            lipids.complex(
              site,
              0.012,
              grains ? '#5462cf' : '#be2c49',
              grains ? '#bcbaff' : '#feaa73',
              i + 3 * j,
            );
          else lipids.bead(site, 0.003 + domains() * 0.004, grains ? '#8b94e4' : '#f88789', 0.09);
        }

        // Dock oriented 80S ribosomes along rough ER sheets with subtle polysome
        // spiral/wave clustering bias so translating arrays read organically.
        const polysome = 0.5 + 0.5 * sin(s * 24 + q * 9 + phase);
        if (
          grains &&
          !hole &&
          boundary < 0.82 &&
          count < 1740 &&
          random() < area * (0.15 + 0.22 * polysome ** 2)
        ) {
          const r = 0.015 + 0.0085 * random();
          const faceSign = random() < 0.5 ? -1 : 1;
          const dockNormal = normal.clone().multiplyScalar(faceSign);
          const particle = p
            .clone()
            .addScaledVector(dockNormal, thickness + r * 0.54)
            .addScaledVector(side, (random() - 0.5) * 0.014);
          grains.setOriented(count++, particle, dockNormal, s * 14 + q * 8 + random() * 0.7, r);
        }
        if (!grains && !hole && random() < area * (0.036 + 0.11 * swell)) {
          const axis = normal.clone().multiplyScalar(random() < 0.5 ? -1 : 1);
          const foot = p.clone().addScaledVector(axis, thickness);
          coat.push({ foot, axis, radius: 0.0055 + 0.0095 * random() ** 2 });
        }
      }
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = grid[at(i, j)],
          b = grid[at(i + 1, j)],
          c = grid[at(i + 1, j + 1)],
          d = grid[at(i, j + 1)];
        if (a && b && c && d) {
          indices.push(
            a.top,
            b.top,
            c.top,
            a.top,
            c.top,
            d.top,
            a.bottom,
            c.bottom,
            b.bottom,
            a.bottom,
            d.bottom,
            c.bottom,
          );
        }
      }
    function perimeter(x0: number, y0: number, x1: number, y1: number) {
      const loop: Section[] = [];
      for (let i = x0; i < x1; i++) loop.push(grid[at(i, y0)]!);
      for (let j = y0; j < y1; j++) loop.push(grid[at(x1, j)]!);
      for (let i = x1; i > x0; i--) loop.push(grid[at(i, y1)]!);
      for (let j = y1; j > y0; j--) loop.push(grid[at(x0, j)]!);
      return loop;
    }
    if (exits) {
      for (const f of [0.17, 0.63, 0.87]) {
        const { p, normal, thickness } = grid[at(Math.round(nx * f), f === 0.63 ? 0 : ny)]!;
        const axis = normal.clone().multiplyScalar(normal.z < 0 ? -1 : 1);
        const foot = p.clone().addScaledVector(axis, thickness);
        const radius = 0.042 + 0.014 * cos(6 * f + k * 1.8);
        const center = foot.clone().addScaledVector(axis, radius);
        if (obstacles.some((o) => center.distanceTo(o.point) < o.radius + radius)) continue;
        if (
          center
            .clone()
            .divide(new V(...motherAxes))
            .length() < 0.887
        )
          exits.add(foot, axis, radius);
      }
    }
    if (!grains && k === 0) {
      const { p, normal, thickness } = grid[at(Math.round(nx * 0.57), ny)]!;
      const axis = new V(-0.37, 0.55, 1).addScaledVector(normal, 0.1).normalize();
      margins.unshift({
        foot: p.clone().addScaledVector(axis, thickness * 0.72),
        axis,
        radius: 0.058,
      });
    }
    lip(perimeter(0, 0, nx, ny), true);
    for (const [x, y] of holes)
      lip(perimeter(x - holeRadius, y - holeRadius, x + holeRadius, y + holeRadius).reverse());
  });

  if (grains)
    peripheralER().forEach((path, i) =>
      filament(path, 0.025 + 0.004 * cos(i * 2), i * 1.87, false),
    );

  const testPoint = new V();
  for (const site of margins) {
    const center = site.foot.clone().addScaledVector(site.axis, 1.21 * site.radius);
    const clearance = site.radius + 0.006;
    if (obstacles.some((o) => center.distanceTo(o.point) < o.radius + clearance)) continue;
    const r = Math.hypot(
      center.x / motherAxes[0],
      center.y / motherAxes[1],
      center.z / motherAxes[2],
    );
    if (r + clearance / motherAxes[2] > 0.935) continue;
    let clear = true;
    for (let i = 0; i < positions.length; i += 3) {
      if (testPoint.fromArray(positions, i).distanceToSquared(center) < clearance ** 2) {
        clear = false;
        break;
      }
    }
    if (clear) attach(site, true);
  }
  for (const cap of coat) attach(cap, false);

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  material.vertexColors = true;
  group.add(new T.Mesh(geometry, material));

  if (coatMaterial && cPos.length) {
    const coatGeo = new T.BufferGeometry();
    coatGeo.setAttribute('position', new T.Float32BufferAttribute(cPos, 3));
    coatGeo.setAttribute('color', new T.Float32BufferAttribute(cCol, 3));
    coatGeo.setAttribute('uv', new T.Float32BufferAttribute(cUv, 2));
    coatGeo.setIndex(cIdx);
    coatGeo.computeVertexNormals();
    coatMaterial.vertexColors = true;
    group.add(new T.Mesh(coatGeo, coatMaterial));
  }

  exits?.draw(group);
  grains?.update(count);
  lipids.drawAt(group, 'high');
  rim.drawAt(group, 'ultra');
  if (!grains) buds.drawAt(group, 'ultra');
}

export function membranes(
  er: T.Group,
  golgi: T.Group,
  grain: RibosomeDock,
  surface: Surface,
): void {
  const erMat = surface('#578cfa', 0.245, 1.0, {
    roughness: 0.28,
    clearcoat: 0.9,
    clearcoatRoughness: 0.14,
    sssTint: '#4888ff',
    sssStrength: 0.92,
    relief: 0.16,
    breathe: 0.0055,
  });
  const golgiMat = surface('#ff748b', 0.14, 1.0, {
    roughness: 0.3,
    clearcoat: 0.88,
    clearcoatRoughness: 0.15,
    sssTint: '#ff4882',
    sssStrength: 0.72,
    relief: 0.16,
    breathe: 0.005,
  });
  const clathrinMat = surface('#f0d8ca', 0.09, 1.3, {
    roughness: 0.22,
    clearcoat: 0.96,
    clearcoatRoughness: 0.1,
    sssTint: '#f5beaa',
    sssStrength: 0.7,
    iridescence: 0.24,
    relief: 0.08,
    breathe: 0.005,
  });
  build(er, reticulum, erMat, undefined, grain);
  build(golgi, golgiSheets, golgiMat, clathrinMat);
}

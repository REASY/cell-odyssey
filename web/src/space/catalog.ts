// Stable anatomical IDs are shared by scene groups, picking and inspection.
export const atlas = {
  nucleus: [
    'Nucleus',
    '#bf9bff',
    'Contains the genome. The nuclear envelope surrounds chromatin and the denser nucleolus. During budding the nucleus divides across the neck.',
    'M12 2a10 10 0 1 1-.1 0M14 8a4 4 0 1 1-.1 0M6 9l.1-.1M9 17l.1-.1M11 5l.1-.1',
  ],
  mitochondria: [
    'Mitochondria',
    '#ff975f',
    'A tubular network near the cell surface. Respiration builds an electrical gradient across the inner membrane that drives ATP synthesis.',
    'M3 12Q8 3 17 4C24 5 23 14 17 15Q12 15 9 19C3 23 0 17 3 12M6 11Q10 11 8 15M10 8Q14 8 12 13M15 7Q19 7 17 12',
  ],
  vacuole: [
    'Vacuole',
    '#56d9fb',
    'Stores nutrients and ions, buffers cellular conditions and breaks down recycled material.',
    'M12 2a10 10 0 1 1-.1 0M6 11Q6 7 11 6M15 16a1 1 0 1 0 1-1',
  ],
  er: [
    'Endoplasmic reticulum',
    '#859dff',
    'Sheets and tubules extend from the nuclear envelope to the cell cortex. The ER supports lipid synthesis and protein folding.',
    'M3 6C7 12 15 0 21 6M2 10C6 16 14 4 22 10M2 14C6 20 14 8 22 14M4 18C8 23 14 13 20 18',
  ],
  golgi: [
    'Golgi apparatus',
    '#fa8cb4',
    'Dispersed membrane cisternae modify and sort cargo for transport. The pink cisternae mark a source region for secretory vesicles.',
    'M4 5Q11 9 19 4L20 6Q10 12 4 5M3 11Q10 15 20 10M5 15Q12 20 18 14M6 19Q12 22 17 18M21 16h.1M3 16h.1',
  ],
  lipids: [
    'Lipid droplets',
    '#ffd383',
    'A single phospholipid layer surrounds a core of neutral lipids. The droplets show possible storage sites. Their size and number are illustrative and stay fixed during playback.',
    'M13 8a5 5 0 1 1-.01 0M6 3a3 3 0 1 1-.01 0M6 15a3 3 0 1 1-.01 0M19 4a2 2 0 1 1-.01 0',
  ],
  peroxisomes: [
    'Peroxisomes',
    '#80ebad',
    'These small compartments contain enzymes that break down fatty acids and help manage peroxide. The green cutaways expose clusters of enzymes inside a single membrane.',
    'M21 12a9 9 0 1 1-9-9M12 3l-3 7 12 2M14 15a2 2 0 1 1-4 0 2 2 0 0 1 4 0M6 12h1M16 6h1',
  ],
  vesicles: [
    'Vesicles',
    '#fadd77',
    'Membrane-bound carriers deliver cargo along actin cables toward the bud. Bright carriers dock at the cortex before delivery.',
    'M7 4a4 4 0 1 1-.1 0M15 10a5 5 0 1 1-.1 0M5 16a2 2 0 1 1-.1 0M18 3a2 2 0 1 1-.1 0',
  ],
  actin: [
    'Cytoskeleton',
    '#69edba',
    'Polarized actin cables guide cargo motors toward the bud. Patches turn over at the cortex. Their motions illustrate local transport.',
    'M3 5Q10 15 21 17M4 21C12 18 10 3 21 3M5 16L16 5M4 8Q14 16 19 21',
  ],
  ribosomes: [
    'Ribosomes',
    '#ffe0bd',
    'Ribosomes translate messenger RNA into proteins. The small grains are representative markers in the cytosol and along the ER.',
    'M7 4a2 2 0 1 1-.1 0M17 3a1.5 1.5 0 1 1-.1 0M13 10a2 2 0 1 1-.1 0M6 15a2 2 0 1 1-.1 0M18 17a2 2 0 1 1-.1 0',
  ],
  envelope: [
    'Cell wall & membrane',
    '#5ee9dd',
    'The wall supports the cell. The plasma membrane beneath controls exchange with the surroundings. The opening in the wall follows the camera.',
    'M12 2a10 10 0 1 1-.1 0M12 5a7 7 0 1 1-.1 0M5 5L7 7M17 17L19 19',
  ],
  bud: [
    'Bud',
    '#74dcc3',
    'The daughter cell grows at a polarized site. In Cell cycle, growth consumes resources and division separates the new cell from its mother.',
    'M9 8a7 7 0 1 1-.1 0M12 8a5 5 0 1 1 4 5M11 9l4 4',
  ],
} as const;
export type Part = keyof typeof atlas;
export const parts = Object.keys(atlas) as Part[];

const glyphs = {
  duplex: 'M6 2C6 12 18 12 18 22M18 2C18 12 6 12 6 22M7 5h10M7 19h10M9 9h6M9 15h6',
  pump: 'M2 7h5v10H2M22 7h-5v10h5M12 2v19M9 18l3 3 3-3M2 10h2M2 14h2M22 10h-2M22 14h-2',
  proteasome: 'M7 7h10l2 3v9l-2 2H7l-2-2v-9zM5 11h14M5 16h14M9 11v5M15 11v5M12 7V5l3-1V2M8 4H7',
  fusion: 'M2 18h6q3 0 1-3a6 6 0 1 1 6 0q-2 3 1 3h6M12 9v.2M12 14v.2M12 21v.2',
  backbone: 'M3 14a2 2 0 1 0 .1 0M10 5a2 2 0 1 0 .1 0M15 15a2 2 0 1 0 .1 0M21 6a2 2 0 1 0 .1 0M4 14l5-5M11 9l3 6M16 15l4-5',
  cinema: 'M2 12a10 10 0 1 1 20 0 10 10 0 1 1-20 0M10 8l6 4-6 4z',
  save: 'M12 2v13m-5-5 5 5 5-5M3 15v5h18v-5',
  back: 'M20 12H4M11 5l-7 7 7 7',
  tour: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM10 8.5v7l5.5-3.5z',
  sem: 'M4 4h16M9 4l1 5h4l1-5M12 11v2M7 18a5 3 0 1 0 10 0 5 3 0 1 0-10 0M3 21h18',
  stain: 'M10 12a5 5 0 1 0 .1 0M7 7a2 2 0 1 0 .1 0M18 2v8M14 6h8M18 16v5M15.5 18.5h5',
  pulse: 'M2 12H7L10 4L14 20L17 12H22',
  cloud:
    'M9 4a2 2 0 1 1-.1 0M18 7a3 3 0 1 1-.1 0M6 12a3 3 0 1 1-.1 0M15 16a2 2 0 1 1-.1 0M3 5h.1M21 17h.1M9 21h.1',
  split: 'M9 7A7 7 0 1 0 16 14M16 2a6 6 0 1 1-.1 0M12 9l3 3M6 14l2 2',
  arrow: 'M5 19L19 5M6 5H19V18',
  help: 'M12 2a10 10 0 1 1-.1 0M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5M12 17h.1',
  tag: 'M3 3h9l9 9-9 9-9-9zM8 7a1 1 0 1 1-.1 0',
  slice: 'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',
  opacity: 'M12 2a10 10 0 1 1-.1 0M12 2v20M13 8l3-4M13 13l6-7M13 18l8-9M16 20l5-6',
  rotate: 'M8 8C-2 9-1 17 12 17S26 9 15 8M15 4l-3 4 4 3M12 14v6',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  home: 'M3 9V4h5M16 4h5v5M21 15v5h-5M8 20H3v-5M12 8a4 4 0 1 1-.1 0',
  expand: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  mouse: 'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v4',
  play: 'M6 4l13 8-13 8z',
  pause: 'M6 4h4v16H6zM15 4h4v16h-4z',
  reset: 'M4 11a8 8 0 1 1 1 6M4 5v6h6',
  step: 'M5 5l11 7-11 7zM19 5v14',
  down: 'M6 9l6 6 6-6',
  flask: 'M8 3h8M10 3v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M7 15h10',
  target: 'M12 4a8 8 0 1 1-.1 0M12 1v5M12 18v5M1 12h5M18 12h5M12 10a2 2 0 1 1-.1 0',
  info: 'M12 2a10 10 0 1 1-.1 0M12 11v5M12 7h.1',
  close: 'M5 5l14 14M5 19L19 5',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM12 9a3 3 0 1 1-.1 0',
  hidden: 'M2 2L22 22M9 5Q16 3 22 12L19 16M5 8L2 12Q8 21 16 18',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
};
export function icon(name: string) {
  const part = Object.hasOwn(atlas, name) ? atlas[name as Part] : null;
  const path = part?.[3] ?? glyphs[name as keyof typeof glyphs];
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="' +
    (part ? part[1] + '33' : 'none') +
    '" stroke="' +
    (part?.[1] ?? 'currentColor') +
    '" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    path +
    '"/></svg>'
  );
}

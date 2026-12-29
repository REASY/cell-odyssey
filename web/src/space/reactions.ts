import type { Reaction } from './sources';

// Names correspond to docs/science/14-reactions.md. The Rust manifest owns
// the participant, stoichiometry and order of every compiled reaction.
const names: Record<string, string> = {
  G00: 'Hxt transport',
  G01: 'Hexokinases and glucokinase',
  G02: 'Isomerase',
  G03: 'Phosphofructokinase',
  G04: 'Aldolase',
  G05: 'Triose isomerase',
  G06: 'GAP dehydrogenase',
  G07: 'Phosphoglycerate kinase',
  G08: 'Mutase',
  G09: 'Enolase',
  G10: 'Pyruvate kinase',
  F01: 'Pyruvate decarboxylase',
  S01: 'Phosphoglucomutase',
  S02: 'UDP-glucose activation',
  S03: 'Trehalose phosphate synthesis',
  S04: 'Phosphatase',
  S05: 'Trehalase',
  S06: 'Glycogen elongation',
  S07: 'Glycogen phosphorolysis',
  S08: 'UTP regeneration',
  S09: 'Inorganic pyrophosphatase',
  R01: 'Adenylate kinase',
  R02: 'AMP deaminase',
  R03: 'IMP phosphatase',
  R04: 'Purine nucleoside phosphorylase',
  R05: 'Phosphoribomutase',
  R06: 'PRPP synthetase',
  R07: 'Hypoxanthine salvage',
  R08: 'Adenylosuccinate synthase',
  R09: 'GTP regeneration',
  R10: 'Adenylosuccinate lyase',
  N05: 'Reductive amination',
  N06: 'Aspartate aminotransferase',
  N07: 'Cytosolic fumarase',
  T01: 'Pyruvate carrier',
  T02: 'Pyruvate dehydrogenase',
  T03: 'Citrate synthase',
  T04: 'Aconitase',
  T05: 'NAD-dependent isocitrate oxidation',
  T06: '2-Oxoglutarate dehydrogenase',
  T07: 'Succinyl-CoA ligase',
  T08: 'Succinate dehydrogenase',
  T09: 'Hydration',
  T10: 'Malate dehydrogenase',
  W01: 'Ndi1',
  W02: 'Nde1/2',
  W03: 'Complex III',
  W04: 'Complex IV',
  W05: 'ATP synthase rotation',
  W06: 'AAC',
  W07: 'Phosphate carrier',
  W08: 'Inner membrane leak',
  D03: 'Residual cytosolic work',
  E01: 'Dissolved oxygen entry',
  E02: 'Matrix oxygen entry',
  E03: 'Matrix carbon dioxide exit',
  E04: 'Carbon dioxide release',
  U01: 'RNA incorporation',
  U02: 'RNA hydrolysis',
  'transfer.Glc.c': 'Unresolved glucose transfer',
  'transfer.Ald.c': 'Unresolved aldehyde transfer',
};

export type Locus = 'mitochondria' | 'surface' | 'cytosol';
function site(id: string): Locus {
  if (/^(W|T|E02|E03)/.test(id)) return 'mitochondria';
  if (['E01', 'E04', 'G00'].includes(id)) return 'surface';
  return 'cytosol';
}
const locationName = {
  surface: 'Plasma membrane',
  mitochondria: 'Mitochondrion',
  cytosol: 'Cytosol',
};
const fmt = (v: number) => (Math.abs(v) < 1e-4 && v !== 0 ? v.toExponential(2) : v.toFixed(5));
function element(id: string) {
  return document.getElementById(id)!;
}

export class Activity {
  private chosen = 'W05';
  private last: readonly Reaction[] = [];
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly search = element('search') as HTMLInputElement;
  private readonly list = element('rates');
  private expanded = false;
  constructor(private readonly onChange: () => void) {
    this.search.oninput = () => this.filter();
    element('activity').onclick = () => this.display(true);
    element('back').onclick = () => this.display(false);
  }
  get opened() {
    return this.expanded;
  }
  get highlighted() {
    if (!this.expanded) return undefined;
    const item = this.last.find((r) => r.id === this.chosen);
    return item ? { reaction: item, locus: site(item.id) } : undefined;
  }
  display(open: boolean) {
    this.expanded = open;
    element('info').hidden = open;
    element('layers').hidden = open;
    element('reaction-panel').hidden = !open;
    this.onChange();
  }
  private filter() {
    const query = this.search.value.toLowerCase().trim();
    let count = 0;
    for (const r of this.last) {
      const b = this.buttons.get(r.id)!;
      b.hidden = !(r.id + ' ' + names[r.id] + ' ' + r.equation).toLowerCase().includes(query);
      if (!b.hidden) count++;
    }
    element('result-count').textContent = count + ' of ' + this.last.length;
  }
  private populate() {
    const items = [...this.last].sort((a, b) => a.id.localeCompare(b.id));
    for (const item of items) {
      const b = document.createElement('button');
      b.dataset.reaction = item.id;
      const symbol = document.createElement('b');
      symbol.textContent = item.id;
      const name = document.createElement('span');
      name.textContent = names[item.id] ?? item.id;
      b.append(symbol, name);
      b.onclick = () => {
        this.chosen = item.id;
        this.paint();
        this.onChange();
      };
      this.list.append(b);
      this.buttons.set(item.id, b);
    }
    this.filter();
  }
  private paint() {
    for (const [id, b] of this.buttons) b.setAttribute('aria-pressed', String(id === this.chosen));
    const r = this.last.find((item) => item.id === this.chosen);
    if (!r) return;
    element('r-name').textContent = names[r.id] ?? r.id;
    element('r-info').textContent = r.id + ' · ' + locationName[site(r.id)];
    element('equation').textContent = r.equation;
    element('net').textContent = (r.rate > 0 ? '+' : '') + fmt(r.rate);
    element('direction').textContent =
      r.rate < 0 ? 'Reverse' : r.rate === 0 ? 'At stall' : 'Forward';
  }
  update(reactions: readonly Reaction[]) {
    if (!this.expanded || this.last === reactions) return;
    this.last = reactions;
    if (!this.buttons.size) this.populate();
    this.paint();
  }
}

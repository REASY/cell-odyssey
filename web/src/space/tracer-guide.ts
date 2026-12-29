import { Vector3 } from 'three/webgpu';
import { z } from 'zod';
import type { FieldSnapshot } from './field';
import type { Anatomy } from './anatomy';
import { tracerMarks } from './tracer-marks';
import { tracerMap } from './tracer-map';
import type { Channel } from './volume';

const probes = z.enum(['inlet', 'near', 'far', 'distal']);
const channels = z.enum(['mixed', 'substrate', 'bound', 'product']);
const locations = ['inlet', 'near', 'far'] as const;
const exchange = { in: 'Inflow', out: 'Outflow', closed: 'Closed', balanced: 'Balanced' };
type Flow = keyof typeof exchange;
type Point = { x: number; y: number; visible: boolean };

function explain(s: FieldSnapshot, flow: Flow, channel: Channel) {
  if (channel === 'product') {
    if (!s.controls.processing)
      return s.diagnostics.product
        ? 'Remaining product can still spread.'
        : 'Turn on Processing to make product.';
    return s.diagnostics.product
      ? 'Product spreads away from both sites.'
      : 'Play to see product form at the sites.';
  }
  if (channel === 'bound')
    return s.diagnostics.bound
      ? 'Gold rings show tracer held at each site.'
      : 'Play to see tracer bind at A and B.';
  if (flow === 'closed')
    return s.controls.processing
      ? 'Membrane closed. Tracer reacts inside.'
      : 'Membrane closed. Tracer can still bind.';
  if (flow === 'out') return 'Free tracer flows back out of the cell.';
  if (channel === 'substrate') return 'Free tracer spreads around the organelles.';
  if (!s.controls.processing) return 'Tracer can bind and detach. No conversion.';
  if (!s.diagnostics.product) return 'Sites A and B can capture free tracer.';
  return 'Sites A and B bind tracer and release product.';
}

function text(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value;
}

// Both the in-scene controls and inspector operate on one channel and one
// sample voxel. Nothing here advances the simulation or changes its fields.
export class TracerGuide {
  private readonly guide = document.getElementById('tracer-guide')!;
  private readonly sites = document.getElementById('tracer-sites')!;
  private readonly probe = document.querySelector<HTMLSelectElement>('#probe')!;
  private readonly filter = document.querySelector<HTMLSelectElement>('#channel')!;
  private readonly buttons = Array.from(this.guide.querySelectorAll('button'));
  private readonly labels = Array.from(this.sites.querySelectorAll('button'));
  private readonly context = document.getElementById('tracer-context')!;
  private readonly story = document.getElementById('tracer-story')!;
  private readonly conversion = document.getElementById('conversion')!;
  private readonly obstacles = document.querySelectorAll<HTMLElement>(
    '#tracer-guide, .toolset, #render-controls, #drawer, #settings, #scale, #expand, .hints',
  );
  private map?: ReturnType<typeof tracerMap>;
  private state?: FieldSnapshot;
  private selected: z.infer<typeof probes> = 'inlet';
  private direction: Flow = 'in';
  private current: Channel = 'mixed';

  constructor(refresh: () => void, revealProbe: () => void) {
    this.probe.onchange = () => {
      this.selected = probes.parse(this.probe.value);
      refresh();
    };
    this.filter.onchange = () => {
      this.current = channels.parse(this.filter.value);
      refresh();
    };
    for (const b of this.buttons)
      b.onclick = () => {
        this.filter.value =
          this.current === b.dataset.tracer ? 'mixed' : channels.parse(b.dataset.tracer);
        this.filter.dispatchEvent(new Event('change'));
      };
    for (const b of this.labels)
      b.onclick = () => {
        this.probe.value = probes.parse(b.dataset.probe);
        this.probe.dispatchEvent(new Event('change'));
        revealProbe();
      };
  }

  get voxel() {
    return this.map?.indices[this.selected] ?? 0;
  }
  private readonly point = new Vector3();
  private marks?: ReturnType<typeof tracerMarks>;

  paint(cell: Anatomy) {
    const s = this.state;
    if (!s) return;
    this.point.fromArray(s.positions, this.voxel * 3);
    cell.activeSite = { position: this.point };
    cell.volume.paint(s, this.current);
    if (!this.marks) {
      this.marks = tracerMarks(s);
      cell.root.add(this.marks.root);
    }
    this.marks.paint(s, this.current);
  }

  update(s: FieldSnapshot) {
    this.state = s;
    this.guide.hidden = false;
    const map = (this.map ??= tracerMap(s));
    this.direction = map.exchange(s);
    const on = s.controls.processing;
    text(this.conversion, on ? '→' : '×');
    this.conversion.setAttribute('aria-label', on ? 'Processing' : 'Processing off');
    text(
      this.context,
      this.current === 'mixed'
        ? 'Tracer spreads from high to low concentration.'
        : 'Select the same color to show all three.',
    );
    text(this.story, explain(s, this.direction, this.current));
    for (const b of this.buttons) {
      const selected = b.dataset.tracer === this.current;
      b.setAttribute('aria-pressed', String(selected));
      b.title = selected
        ? 'Show all tracers'
        : 'Isolate ' + b.textContent!.toLowerCase() + ' tracer';
    }
    locations.forEach((name, i) => {
      const b = this.labels[i]!;
      const title =
        name === 'inlet'
          ? exchange[this.direction]
          : 'Site ' +
            (name === 'near' ? 'A' : 'B') +
            ' · ' +
            Math.round(map.occupancy(s, name) * 100) +
            '% full';
      text(b, title);
      b.title =
        name === 'inlet'
          ? 'Direction of free tracer exchange. Select to move the probe.'
          : 'Occupied binding capacity. Select to move the probe.';
      b.setAttribute('aria-pressed', String(this.selected === name));
    });
  }

  // Project from the same camera and clipping plane as the volume. Place
  // labels outside the reaction zones where possible, including after orbit.
  annotate(
    show: boolean,
    lines: string[],
    project: (v: Vector3) => Point,
    w: number,
    h: number,
    scale: number,
  ) {
    const { state: s, map } = this;
    this.sites.hidden = !show || !s || !map;
    if (!show || !s || !map) return;
    const bounds = this.sites.getBoundingClientRect();
    const occupied = Array.from(this.obstacles, (el) => el.getBoundingClientRect())
      .filter((b) => b.width && b.height)
      .map((b) => ({ x: b.left - bounds.left, y: b.top - bounds.top, w: b.width, h: b.height }));
    const origin = project(new Vector3());
    const marks = locations.map((name) =>
      project(new Vector3().fromArray(s.positions, 3 * map.indices[name])),
    );
    for (const p of marks) if (p.visible) occupied.push({ x: p.x - 14, y: p.y - 14, w: 28, h: 28 });
    locations.forEach((name, i) => {
      const b = this.labels[i]!;
      const p = marks[i]!;
      const { x, y } = p;
      b.hidden = !p.visible || x < 0 || x > w || y < 0 || y > h;
      if (b.hidden) return;
      const inlet = name === 'inlet';
      const tint = inlet ? '#5afce6' : '#ffbe51';
      const angle = Math.atan2(y - origin.y, x - origin.x);
      if (inlet && (this.direction === 'in' || this.direction === 'out')) {
        const sign = this.direction === 'in' ? -1 : 1;
        const offset = (s.timeS * 2) % 1;
        lines.push(
          `<g data-exchange="${this.direction}" transform="translate(${x} ${y}) rotate(${(angle * 180) / Math.PI})" stroke="${tint}" stroke-width="2.6" stroke-linecap="round" fill="none">`,
        );
        for (let j = 0; j < 3; j++) {
          const a = (j + (sign < 0 ? 1 - offset : offset)) / 3;
          const d = 10 + a * Math.min(37, scale * 0.52, Math.max(15, x - 15));
          lines.push(
            `<path d="M${d - sign * 4} -5 L${d} 0 l${-sign * 4} 5" opacity="${0.32 + 0.68 * Math.sin(Math.PI * a)}"/>`,
          );
        }
        lines.push('</g>');
      }
      const bw = b.offsetWidth,
        bh = b.offsetHeight;
      const distance = Math.min(145, Math.max(55, scale * (inlet ? 0.68 : 1.12)));
      const sign = x < origin.x ? -1 : 1;
      let best: { x: number; y: number; score: number } | undefined;
      for (const delta of [0, 0.55, -0.55, 1.1, -1.1, 1.65, -1.65, 2.2, -2.2, Math.PI]) {
        const a = angle + delta;
        const tx = Math.max(
          6,
          Math.min(w - bw - 6, x + Math.cos(a) * (distance + bw / 2) - bw / 2),
        );
        const ty = Math.max(6, Math.min(h - bh - 6, y + Math.sin(a) * distance - bh / 2));
        if (
          occupied.some(
            (o) =>
              tx < o.x + o.w + 5 && tx + bw + 5 > o.x && ty < o.y + o.h + 5 && ty + bh + 5 > o.y,
          )
        )
          continue;
        const score =
          Math.abs(delta) * 14 +
          Math.max(0, distance - Math.hypot(tx + bw / 2 - x, ty + bh / 2 - y)) +
          (sign * (tx + bw / 2 - x) < 0 ? 10 : 0);
        if (!best || score < best.score) best = { x: tx, y: ty, score };
      }
      if (!best) {
        b.hidden = true;
        return;
      }
      b.style.left = best.x + 'px';
      b.style.top = best.y + 'px';
      occupied.push({ ...best, w: bw, h: bh });
      lines.push(
        `<path d="M${x} ${y} L${best.x + bw / 2} ${best.y + bh / 2}" stroke="${tint}" stroke-opacity=".8" stroke-width="1.35"/><circle data-sample="${name}" cx="${x}" cy="${y}" r="4" fill="${tint}" stroke="#051625" stroke-width="2"/>`,
      );
    });
  }
}

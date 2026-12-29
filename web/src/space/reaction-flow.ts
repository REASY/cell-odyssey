import type { Reaction } from './sources';

function svg<K extends keyof SVGElementTagNameMap>(
  parent: SVGElement,
  tag: K,
  attrs: Record<string, string | number>,
) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  parent.append(node);
  return node;
}

/** Project the written equation around its representative site. Keep its
 * left/right order fixed even when a negative net rate reverses the arrows.
 * Travel is a direction cue. Only the numeric inspector encodes magnitude. */
export function reactionFlow(
  layer: SVGSVGElement,
  point: { x: number; y: number },
  width: number,
  height: number,
  reaction: Reaction,
  flow: number,
) {
  const { id, rate, sides } = reaction;
  const phase = (flow * 0.64 + 0.43) % 1;
  const direction = Math.sign(rate);
  const compact = width < 650;
  const scale = Math.min(1, (width - 12) / 360);
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const half = 174 * scale;
  const x = clamp(point.x, half + (compact ? 0 : 78), width - half);
  const y = clamp(point.y, 90, height - (compact ? 152 : 82));
  const g = svg(layer, 'g', {
    'data-flow': id,
    transform: 'translate(' + x + ' ' + y + ') scale(' + scale + ')',
  });
  const offsetX = (point.x - x) / scale,
    offsetY = (point.y - y) / scale;
  if (Math.hypot(offsetX, offsetY) > 18) {
    svg(g, 'path', {
      d: 'M0 0 L' + offsetX + ' ' + offsetY,
      stroke: '#ffffffbf',
      'stroke-dasharray': '4 3',
    });
    svg(g, 'circle', { cx: offsetX, cy: offsetY, r: 5, fill: '#f7ffff', stroke: '#162233' });
  }
  for (const [index, terms] of sides.entries()) {
    const sign = index === 0 ? -1 : 1;
    const inbound = sign * direction < 0;
    const role = direction === 0 ? 'stationary' : inbound ? 'consumed' : 'produced';
    const tint = direction === 0 ? '#d6dfed' : inbound ? '#6ef3d9' : '#ffd382';
    const side = svg(g, 'g', { 'data-side': role });
    for (const [i, label] of terms.entries()) {
      const dy = (i - (terms.length - 1) * 0.5) * 32;
      const span = Math.max(69, label.length * 7.1 + 16);
      const dx = sign * Math.min(82, 172 - span);
      const path = 'M0 0 L' + dx + ' ' + dy;
      svg(side, 'path', { d: path, stroke: '#061520', 'stroke-width': 4 });
      svg(side, 'path', { d: path, stroke: tint, 'stroke-width': 1.3 });
      if (direction !== 0) {
        const t = inbound ? 1 - phase : phase;
        svg(side, 'circle', {
          cx: t * dx,
          cy: t * dy,
          r: 4,
          fill: tint,
          stroke: '#142033',
          'data-particle': '',
        });
      }
      const textX = dx + (sign * span) / 2;
      svg(side, 'rect', {
        x: textX - span / 2,
        y: dy - 12,
        width: span,
        height: 24,
        rx: 7,
        fill: '#071522f0',
        stroke: tint,
        'stroke-opacity': 0.75,
      });
      const text = svg(side, 'text', { x: textX, y: dy + 4, fill: tint, 'text-anchor': 'middle' });
      text.style.font = '600 12px var(--mono)';
      text.textContent = label;
    }
  }
  svg(g, 'circle', { r: 18, fill: '#071522', stroke: '#f2fffa', 'stroke-width': 2 });
  svg(g, 'path', {
    d: direction ? 'M-8 0 H8 M2 -6 L8 0 L2 6' : 'M-6 -3 H6 M-6 3 H6',
    stroke: '#f2fffa',
    transform: direction < 0 ? 'rotate(180)' : '',
    'stroke-width': 2.4,
    'stroke-linecap': 'round',
    fill: 'none',
  });
}

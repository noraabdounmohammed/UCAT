import { WIDTH, HEIGHT } from './core.mjs';
const NS = 'http://www.w3.org/2000/svg';
const palette = { ink: '#20362f', green: '#37765b', orange: '#ba5b38', blue: '#3269a0', muted: '#67756c' };
function el(tag, attrs = {}, text = null) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text !== null) n.textContent = text; return n; }
const pathFor = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
function label(text, x, y, size = 24, color = palette.ink, attrs = {}) { return el('text', { x, y, fill: color, 'font-family': 'Arial, sans-serif', 'font-size': size, ...attrs }, text); }
function wrap(text, max) { const lines = []; let line = ''; for (const word of text.split(/\s+/)) { if ((line + ' ' + word).length > max && line) { lines.push(line); line = word; } else line += (line ? ' ' : '') + word; } if (line) lines.push(line); return lines; }
export class TeachingCanvas {
  constructor(svg, scene, { onContribution, onStart, onText, onSelection } = {}) {
    this.svg = svg; this.scene = scene; this.onContribution = onContribution; this.onStart = onStart; this.onText = onText; this.onSelection = onSelection;
    this.mode = 'interact'; this.focusId = null; this.drawing = null; this.drag = null; this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    svg.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
    svg.addEventListener('pointerdown', e => this.down(e));
    svg.addEventListener('pointermove', e => this.move(e));
    svg.addEventListener('pointerup', e => this.up(e));
    svg.addEventListener('pointercancel', e => this.up(e));
    svg.addEventListener('keydown', e => { if (['Enter', ' '].includes(e.key) && e.target.dataset.part !== undefined) { e.preventDefault(); this.toggle(e.target.closest('[data-object-id]').dataset.objectId, Number(e.target.dataset.part)); } });
    this.render();
  }
  coords(e) { const p = this.svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(this.svg.getScreenCTM().inverse()); return [Math.max(0, Math.min(WIDTH, q.x)), Math.max(0, Math.min(HEIGHT, q.y))]; }
  down(e) {
    if (e.button && e.button !== 0) return;
    const [x, y] = this.coords(e), group = e.target.closest('[data-object-id]'), id = group?.dataset.objectId;
    if (this.mode === 'interact' && e.target.dataset.part !== undefined) { e.preventDefault(); return this.toggle(id, Number(e.target.dataset.part)); }
    if (this.mode === 'text') { this.onStart?.(); return this.onText?.({ x, y }); }
    if (this.mode === 'point' || this.mode === 'interact') {
      this.onStart?.(); this.scene.point(id, x, y, e.target.dataset.part ?? null); this.focusId = id;
      this.render(); this.onSelection?.(id); this.onContribution?.('point', { selection: this.scene.selection }, false); return;
    }
    this.onStart?.(); e.preventDefault(); this.svg.setPointerCapture(e.pointerId);
    if (this.mode === 'erase') {
      if (id) { this.scene.learnerChange(objects => objects.splice(objects.findIndex(o => o.id === id), 1)); this.render(); this.onContribution?.('erase', { id }); }
      return;
    }
    if (this.mode === 'pen') {
      if (this.scene.objects.length >= 50) return;
      const id = `learner-${Date.now().toString(36)}`;
      this.scene.learnerChange(objects => objects.push({ id, type: 'pen', author: 'learner', x: 0, y: 0, color: 'blue', width: 3, points: [[x, y], [x + .1, y + .1]] }));
      this.drawing = id; this.render();
    }
    if (this.mode === 'move' && id) {
      const o = this.scene.objects.find(o => o.id === id); this.scene.remember(); this.scene.version++;
      this.drag = { id, x, y, original: structuredClone(o) };
    }
  }
  move(e) {
    const [x, y] = this.coords(e);
    if (this.drawing) {
      const o = this.scene.objects.find(o => o.id === this.drawing); if (!o) return;
      const last = o.points.at(-1); if (Math.hypot(last[0] - x, last[1] - y) < 2) return;
      o.points.push([x, y]); if (o.points.length > 500) o.points = o.points.filter((_, i) => i % 2 === 0); this.render();
    }
    if (this.drag) {
      const d = this.drag, o = this.scene.objects.find(o => o.id === d.id); if (!o) return;
      if (o.type === 'pen') o.points = d.original.points.map(p => [Math.max(0, Math.min(WIDTH, p[0] + x - d.x)), Math.max(0, Math.min(HEIGHT, p[1] + y - d.y))]);
      else { o.x = Math.max(0, Math.min(WIDTH - (o.w || 100), d.original.x + x - d.x)); o.y = Math.max(0, Math.min(HEIGHT - (o.h || 70), d.original.y + y - d.y)); }
      this.render();
    }
  }
  up(e) {
    if (this.drawing) { const id = this.drawing; this.drawing = null; this.onContribution?.('drawing', { id }); }
    if (this.drag) { const id = this.drag.id; this.drag = null; this.onContribution?.('move', { id }); }
    if (this.svg.hasPointerCapture(e.pointerId)) this.svg.releasePointerCapture(e.pointerId);
  }
  toggle(id, part) {
    const o = this.scene.objects.find(o => o.id === id);
    if (!o || o.type !== 'fraction' || !o.editable || part < 0 || part >= o.denominator) return;
    this.onStart?.(); this.scene.learnerChange(() => { o.selected = o.selected.includes(part) ? o.selected.filter(n => n !== part) : [...o.selected, part].sort((a, b) => a - b); o.lastEditedBy = 'learner'; });
    this.focusId = id; this.render(); this.onSelection?.(id); this.onContribution?.('fraction', { id, numerator: o.selected.length, denominator: o.denominator });
  }
  partition(id, delta) {
    const o = this.scene.objects.find(o => o.id === id); if (!o || o.type !== 'fraction' || !o.editable) return;
    const d = Math.max(2, Math.min(12, o.denominator + delta)); if (d === o.denominator) return;
    this.onStart?.(); this.scene.learnerChange(() => { o.denominator = d; o.selected = []; o.lastEditedBy = 'learner'; });
    this.render(); this.onContribution?.('partition', { id, denominator: d, selectionReset: true });
  }
  setMode(mode) { this.mode = mode; this.svg.dataset.mode = mode; }
  render() {
    const svg = this.svg; svg.replaceChildren();
    svg.append(el('rect', { width: WIDTH, height: HEIGHT, fill: '#fffefa' }));
    const compact = innerWidth < 600;
    for (const o of this.scene.objects) {
      const g = el('g', { 'data-object-id': o.id, 'aria-label': o.text || o.label || `${o.author} ${o.type}` });
      const c = palette[o.color] || palette.ink;
      if (o.type === 'text') {
        const size = Math.max(o.size, compact ? 38 : 0), lines = wrap(o.text, Math.max(12, Math.floor((o.w || 800) / (size * .52))));
        lines.slice(0, 4).forEach((line, i) => g.append(label(line, o.x, o.y + size + i * size * 1.28, size, c)));
      } else if (o.type === 'pen') {
        g.append(el('path', { d: pathFor(o.points), fill: 'none', stroke: c, 'stroke-width': o.width || 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
        g.append(el('path', { d: pathFor(o.points), fill: 'none', stroke: 'transparent', 'stroke-width': 18, 'pointer-events': 'stroke' }));
      } else if (o.type === 'rect') g.append(el('rect', { x: o.x, y: o.y, width: o.w, height: o.h, rx: 8, fill: o.filled ? c : 'none', 'fill-opacity': .1, stroke: c, 'stroke-width': 3 }));
      else if (o.type === 'ellipse') g.append(el('ellipse', { cx: o.x + o.w / 2, cy: o.y + o.h / 2, rx: o.w / 2, ry: o.h / 2, fill: o.filled ? c : 'none', 'fill-opacity': .1, stroke: c, 'stroke-width': 3 }));
      else if (o.type === 'arrow') {
        const x2 = o.x + o.w, y2 = o.y + o.h, angle = Math.atan2(o.h, o.w), l = 18;
        g.append(el('path', { d: `M${o.x} ${o.y} L${x2} ${y2} M${x2 - l * Math.cos(angle - .5)} ${y2 - l * Math.sin(angle - .5)} L${x2} ${y2} L${x2 - l * Math.cos(angle + .5)} ${y2 - l * Math.sin(angle + .5)}`, fill: 'none', stroke: c, 'stroke-width': 3, 'stroke-linecap': 'round' }));
      } else if (o.type === 'fraction') this.fraction(g, o, compact);
      if (this.focusId === o.id && o.type !== 'pen') g.append(el('rect', { x: Math.max(3, o.x - 9), y: Math.max(3, o.y - 9), width: Math.min(o.w || 300, WIDTH - o.x - 10) + 18, height: (o.h || 60) + 18, rx: 14, fill: 'none', stroke: palette.orange, 'stroke-width': 2, 'stroke-dasharray': '5 7', 'pointer-events': 'none' }));
      svg.append(g);
    }
    const s = this.scene.selection;
    if (s) { svg.append(el('circle', { cx: s.x, cy: s.y, r: 12, fill: palette.orange, opacity: .2, 'pointer-events': 'none' })); svg.append(el('circle', { cx: s.x, cy: s.y, r: 5, fill: palette.orange, 'pointer-events': 'none' })); }
    this.onSelection?.(this.focusId);
  }
  fraction(g, o, compact) {
    const n = o.denominator, c = palette[o.color] || palette.green, size = compact ? 36 : 23;
    g.append(el('rect', { x: o.x, y: o.y, width: o.w, height: o.h, rx: 18, fill: '#f2f5ed', stroke: '#dce4d8', 'stroke-width': 1 }));
    const labelLines = wrap(o.label, Math.floor((o.w - 44) / (size * .52)));
    labelLines.slice(0, 2).forEach((line, i) => g.append(label(line, o.x + 22, o.y + 42 + i * size * 1.1, size, palette.ink)));
    const cellAttrs = i => ({ fill: o.selected.includes(i) ? c : '#fffefa', stroke: '#fffefa', 'stroke-width': 4, 'data-part': i, tabindex: o.editable ? 0 : -1, role: 'button', 'aria-label': `${o.label}: piece ${i + 1} of ${n}`, 'aria-pressed': String(o.selected.includes(i)), style: o.editable ? 'cursor:pointer' : '' });
    if (o.representation === 'bar') {
      const cw = (o.w - 44) / n, h = Math.min(115, o.h - 135);
      for (let i = 0; i < n; i++) g.append(el('rect', { x: o.x + 22 + i * cw, y: o.y + 85, width: cw, height: h, rx: 4, ...cellAttrs(i) }));
    } else if (o.representation === 'circle') {
      const r = Math.min((o.h - 115) / 2, (o.w - 80) / 2), cx = o.x + o.w / 2, cy = o.y + 62 + r;
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + i * Math.PI * 2 / n, b = a + Math.PI * 2 / n;
        g.append(el('path', { d: `M${cx} ${cy} L${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)} A${r} ${r} 0 0 1 ${cx + r * Math.cos(b)} ${cy + r * Math.sin(b)} Z`, ...cellAttrs(i) }));
      }
    } else {
      const x = o.x + 36, y = o.y + 135, cw = (o.w - 72) / n;
      g.append(el('path', { d: `M${x} ${y} H${x + cw * n}`, stroke: palette.ink, 'stroke-width': 3 }));
      for (let i = 0; i < n; i++) g.append(el('rect', { x: x + i * cw, y: y - 55, width: cw, height: 50, rx: 5, ...cellAttrs(i) }));
      for (let i = 0; i <= n; i++) g.append(el('path', { d: `M${x + cw * i} ${y - 8} V${y + 8}`, stroke: palette.ink, 'stroke-width': 3 }));
      g.append(label('0', x - 7, y + 42, size), label('1 whole', x + cw * n, y + 42, size, palette.ink, { 'text-anchor': 'end' }));
    }
    const value = o.showValue ? `${o.selected.length} / ${n}` : `${n} equal pieces`;
    g.append(label(value, o.x + o.w - 22, o.y + o.h - 22, compact ? 42 : 30, palette.ink, { 'text-anchor': 'end' }));
  }
  async animate(actions, signal) {
    const strokes = actions.filter(a => a.op === 'upsert' && a.object.type === 'pen');
    const targets = strokes.map(a => ({ object: this.scene.objects.find(o => o.id === a.object.id), points: structuredClone(a.object.points) })).filter(x => x.object);
    if (this.reducedMotion || !targets.length) { this.render(); await this.painted(); return; }
    for (const t of targets) t.object.points = t.points.slice(0, 2);
    this.render();
    for (const { object, points } of targets) {
      if (signal.aborted) break;
      await new Promise(resolve => {
        const start = performance.now(), duration = Math.min(900, Math.max(240, points.length * 12));
        const step = now => { if (signal.aborted) return resolve(); const f = Math.min(1, (now - start) / duration); object.points = points.slice(0, Math.max(2, Math.ceil(points.length * f))); this.render(); if (f < 1) requestAnimationFrame(step); else resolve(); };
        requestAnimationFrame(step);
      });
    }
    await this.painted();
  }
  painted() { return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); }
  async image() {
    const serialized = new XMLSerializer().serializeToString(this.svg);
    const url = URL.createObjectURL(new Blob([serialized], { type: 'image/svg+xml' }));
    try {
      const img = new Image(); img.src = url; await img.decode();
      const c = document.createElement('canvas'); c.width = WIDTH; c.height = HEIGHT; const ctx = c.getContext('2d'); ctx.fillStyle = '#fffefa'; ctx.fillRect(0, 0, WIDTH, HEIGHT); ctx.drawImage(img, 0, 0);
      let encoded = c.toDataURL('image/jpeg', .72);
      // Keep image messages below the conservative SCTP message budget.
      for (const scale of [.8, .65, .5]) {
        if (encoded.length < 44000) break;
        c.width = Math.round(WIDTH * scale); c.height = Math.round(HEIGHT * scale);
        const small = c.getContext('2d'); small.fillStyle = '#fffefa'; small.fillRect(0, 0, c.width, c.height); small.drawImage(img, 0, 0, c.width, c.height); encoded = c.toDataURL('image/jpeg', .6);
      }
      return encoded;
    } finally { URL.revokeObjectURL(url); }
  }
}

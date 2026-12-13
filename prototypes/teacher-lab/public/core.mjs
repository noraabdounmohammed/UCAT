/** Domain state is independent of the renderer, model and media transport. */
export const WIDTH = 960;
export const HEIGHT = 640;
export const COLORS = ['ink', 'green', 'orange', 'blue', 'muted'];
export const CONCEPTS = [
  { concept_id: 'math.fractions.equal-parts', title: 'Equal parts of one whole', prerequisites: [] },
  { concept_id: 'math.fractions.unit', title: 'What the denominator means', prerequisites: ['math.fractions.equal-parts'] },
  { concept_id: 'math.fractions.equivalence', title: 'Different fractions, same amount', prerequisites: ['math.fractions.unit'] },
  { concept_id: 'math.fractions.transfer', title: 'Use equivalence in a new problem', prerequisites: ['math.fractions.equivalence'] }
];
const copy = value => structuredClone(value);
const finite = (n, lo, hi) => Number.isFinite(n) && n >= lo && n <= hi;
const integer = (n, lo, hi) => Number.isInteger(n) && finite(n, lo, hi);
const idOK = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(id);
const textOK = (s, max = 300) => typeof s === 'string' && s.length <= max;

export function validateObject(o) {
  if (!o || !idOK(o.id)) throw Error('Every object needs a short stable id.');
  if (!['text', 'rect', 'ellipse', 'arrow', 'pen', 'fraction'].includes(o.type)) throw Error('Unsupported visual component.');
  if (!finite(o.x, 0, WIDTH) || !finite(o.y, 0, HEIGHT)) throw Error('Object coordinates are outside the canvas.');
  if (o.color && !COLORS.includes(o.color)) throw Error('Use a palette color.');
  const safe = { id: o.id, type: o.type, x: o.x, y: o.y, color: o.color || 'ink', author: 'teacher' };
  if (o.type === 'text') {
    if (!textOK(o.text) || !finite(o.size ?? 28, 18, 56)) throw Error('Invalid text or text size.');
    return { ...safe, text: o.text, size: o.size || 28, w: Math.min(o.w || 800, WIDTH - o.x), h: 65 };
  }
  if (o.type === 'pen') {
    if (!Array.isArray(o.points) || o.points.length < 2 || o.points.length > 500 || o.points.some(p => !Array.isArray(p) || p.length !== 2 || !finite(p[0], 0, WIDTH) || !finite(p[1], 0, HEIGHT))) throw Error('Invalid pen points.');
    return { ...safe, points: o.points.map(p => [...p]), width: finite(o.width, 1, 12) ? o.width : 3 };
  }
  if (!finite(o.w, 10, WIDTH - o.x) || !finite(o.h, 10, HEIGHT - o.y)) throw Error('Invalid object bounds.');
  Object.assign(safe, { w: o.w, h: o.h });
  if (o.type === 'fraction') {
    if (!['bar', 'circle', 'numberline'].includes(o.representation)) throw Error('Unknown fraction representation.');
    if (!integer(o.denominator, 2, 12) || !Array.isArray(o.selected) || o.selected.some(i => !integer(i, 0, o.denominator - 1))) throw Error('Invalid fraction configuration.');
    if (o.w < 220 || o.h < 180 || !textOK(o.label || '', 80)) throw Error('Fraction model needs space and a short label.');
    return { ...safe, representation: o.representation, denominator: o.denominator, selected: [...new Set(o.selected)].sort((a, b) => a - b), editable: o.editable !== false, showValue: o.showValue !== false, label: o.label || 'Explore the whole' };
  }
  return { ...safe, filled: !!o.filled };
}

export class Scene {
  constructor() { this.version = 0; this.objects = []; this.selection = null; this.history = []; }
  snapshot() { return copy({ version: this.version, width: WIDTH, height: HEIGHT, objects: this.objects, selection: this.selection }); }
  transaction(actions, baseVersion) {
    if (baseVersion !== this.version) return { ok: false, reason: 'stale_canvas', currentVersion: this.version };
    if (!Array.isArray(actions) || actions.length > 20) throw Error('At most 20 visual actions per teaching move.');
    let next = copy(this.objects);
    // Validate the entire batch before committing any of it.
    for (const a of actions) {
      if (a.op === 'clear') next = [];
      else if (a.op === 'remove' && idOK(a.id)) next = next.filter(o => o.id !== a.id);
      else if (a.op === 'upsert') {
        const o = validateObject(a.object);
        const at = next.findIndex(x => x.id === o.id);
        if (at === -1) next.push(o); else next[at] = o;
      } else throw Error('Invalid visual action.');
    }
    if (next.length > 50) throw Error('Canvas is full. Simplify it first.');
    this.remember(); this.objects = next; this.version++; this.selection = null;
    return { ok: true, version: this.version, objectIds: next.map(o => o.id) };
  }
  remember() { this.history.push(copy(this.objects)); if (this.history.length > 30) this.history.shift(); }
  learnerChange(fn) { this.remember(); fn(this.objects); this.version++; }
  point(id, x, y, part = null) { this.selection = { id: id || null, x, y, part }; this.version++; }
  undo() { if (!this.history.length) return false; this.objects = this.history.pop(); this.selection = null; this.version++; return true; }
}

export function equivalent(n1, d1, n2, d2) {
  return [n1, d1, n2, d2].every(Number.isInteger) && d1 > 0 && d2 > 0 && n1 * d2 === n2 * d1;
}
export class LearnerModel {
  constructor(saved = null) {
    this.schemaVersion = 1;
    this.evidence = Array.isArray(saved?.evidence) ? saved.evidence.slice(-100) : [];
    this.observations = Array.isArray(saved?.observations) ? saved.observations.slice(-100) : [];
    this.used = Array.isArray(saved?.used) ? saved.used.slice(-100) : [];
    this.exposed = [];
    this.challenge = null;
  }
  begin(scene, representation = 'bar', random = Math.random) {
    const pool = [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5]];
    // A held-out item must differ from every equivalent amount shown in this session.
    const shown = scene.objects.filter(o => o.type === 'fraction' && o.selected.length).map(o => [o.selected.length, o.denominator]);
    const usedAmounts = [...this.used, ...this.exposed].map(s => s.split('/').map(Number));
    const available = pool.filter(([n, d]) => ![...shown, ...usedAmounts].some(([a, b]) => equivalent(n, d, a, b)));
    if (!available.length) throw Error('No unseen item remains in this small item bank. A new item family is needed.');
    const [n, d] = available[Math.min(available.length - 1, Math.floor(random() * available.length))];
    const id = `check-${Date.now().toString(36)}-${this.used.length}`;
    const prompt = `Make the same amount as ${n}/${d}, using a different number of equal pieces. Tell me why it is the same.`;
    const ch = { id, concept_id: 'math.fractions.equivalence', n, d, prompt, support: [], createdAt: Date.now(), submitted: false, speechTurns: 0, objectId: 'your-model' };
    scene.transaction([{ op: 'clear' }, { op: 'upsert', object: { id: 'challenge-prompt', type: 'text', text: `Same amount as ${n}/${d}. Different pieces.`, x: 75, y: 65, size: 30 } }, { op: 'upsert', object: { id: 'your-model', type: 'fraction', x: 75, y: 190, w: 810, h: 350, representation, denominator: 4, selected: [], label: 'Your independent try', showValue: true, editable: true } }], scene.version);
    this.challenge = ch; this.used.push(`${n}/${d}`);
    return copy(ch);
  }
  support(reason) { const c = this.challenge; if (c && !c.submitted && !c.support.includes(reason)) c.support.push(reason); }
  noteExposure(scene, text = '') {
    const amounts = scene.objects.filter(o => o.type === 'fraction' && o.selected.length > 0).map(o => `${o.selected.length}/${o.denominator}`);
    for (const match of [text, ...scene.objects.filter(o => o.type === 'text').map(o => o.text)].join(' ').matchAll(/\b(\d+)\s*\/\s*(\d+)\b/g)) amounts.push(`${Number(match[1])}/${Number(match[2])}`);
    this.exposed = [...new Set([...this.exposed, ...amounts])].slice(-100);
  }
  speechTurn() { const c = this.challenge; if (c && !c.submitted && ++c.speechTurns > 1) this.support('Teacher spoke again during the check'); }
  assess(scene, sourceEventId) {
    const c = this.challenge;
    if (!c || c.submitted) throw Error('There is no unsubmitted independent check.');
    if (!sourceEventId) throw Error('An actual learner contribution is required.');
    const o = scene.objects.find(o => o.id === c.objectId && o.type === 'fraction');
    if (!o) throw Error('The learner model is missing. Ask the learner to rebuild it.');
    if (o.lastEditedBy !== 'learner') throw Error('Wait for the learner to contribute to the model before assessing it.');
    const success = equivalent(o.selected.length, o.denominator, c.n, c.d) && o.denominator !== c.d;
    const independent = c.support.length === 0;
    const evidence = { id: c.id, concept_id: c.concept_id, sourceEventId, sceneVersion: scene.version, source: 'deterministic_component', success, independent, support: copy(c.support), answer: { numerator: o.selected.length, denominator: o.denominator }, target: { numerator: c.n, denominator: c.d }, at: Date.now(), explanation: 'The amount is checked by exact cross multiplication. Verbal reasoning requires a separate observation.' };
    this.evidence.push(evidence); c.submitted = true;
    return evidence;
  }
  observe(observation, sourceEventId, sceneVersion) {
    if (!CONCEPTS.some(c => c.concept_id === observation.concept_id) || !textOK(observation.observed, 500) || !textOK(observation.hypothesis, 300)) throw Error('Invalid learner observation.');
    if (!sourceEventId) throw Error('No learner event supports this observation.');
    const id = `${sourceEventId}:${observation.concept_id}`;
    if (this.observations.some(o => o.id === id)) return { duplicate: true };
    const result = { id, ...copy(observation), sourceEventId, sceneVersion, source: 'model_interpretation', verified: false, at: Date.now() };
    this.observations.push(result); return result;
  }
  summary() {
    return CONCEPTS.map(c => {
      const evidence = this.evidence.filter(e => e.concept_id === c.concept_id);
      const independent = evidence.filter(e => e.independent);
      const successes = independent.filter(e => e.success).length;
      // Only independent observable trials update this deliberately simple, uncalibrated prior.
      const alpha = 1 + successes, beta = 1 + independent.length - successes;
      return { ...c, evidenceCount: evidence.length, independentSuccesses: successes,
        status: successes ? `Independently demonstrated ${successes === 1 ? 'once' : `${successes} times`}` : evidence.some(e => e.success) ? 'Demonstrated with support' : evidence.length ? 'Needs another look' : 'Not assessed',
        posterior: { family: 'Beta', alpha, beta, mean: alpha / (alpha + beta), calibrated: false, meaning: 'Estimated success on this narrow item family, not global mastery' },
        retention: 'Not tested after a delay', observations: this.observations.filter(o => o.concept_id === c.concept_id)
      };
    });
  }
  export() { return copy({ schemaVersion: this.schemaVersion, evidence: this.evidence, observations: this.observations, used: this.used, concepts: this.summary() }); }
}

export class TurnGate {
  constructor() { this.epoch = 0; this.controller = new AbortController(); this.seen = new Map(); }
  cancel() { this.controller.abort(); this.controller = new AbortController(); return ++this.epoch; }
  capture(version) { return { epoch: this.epoch, version, signal: this.controller.signal }; }
  current(ticket, version) { return !ticket.signal.aborted && ticket.epoch === this.epoch && ticket.version === version; }
}

export class Telemetry {
  constructor() { this.events = []; this.usage = []; this.startedAt = Date.now(); }
  record(name, details = {}) { this.events.push({ name, at: Date.now(), ...details }); if (this.events.length > 500) this.events.shift(); }
  addUsage(id, usage) { if (usage && !this.usage.some(u => u.id === id)) this.usage.push({ id, ...copy(usage) }); }
  export() {
    // Published gpt-realtime-2.1 list rates, checked 2026-12-13. This is not an invoice.
    let usd = 0, pricingComplete = true;
    for (const u of this.usage) {
      const i = u.input_token_details || {}, o = u.output_token_details || {}, c = i.cached_tokens_details || {};
      if (i.text_tokens === undefined || o.text_tokens === undefined || (i.cached_tokens > 0 && !i.cached_tokens_details)) pricingComplete = false;
      usd += (Math.max(0, (i.text_tokens || 0) - (c.text_tokens || 0)) * 4 + Math.max(0, (i.audio_tokens || 0) - (c.audio_tokens || 0)) * 32 + Math.max(0, (i.image_tokens || 0) - (c.image_tokens || 0)) * 5 + (c.text_tokens || 0) * .4 + (c.audio_tokens || 0) * .4 + (c.image_tokens || 0) * .5 + (o.text_tokens || 0) * 24 + (o.audio_tokens || 0) * 64) / 1e6;
    }
    return { events: copy(this.events), providerUsage: copy(this.usage), estimatedRealtimeUsd: pricingComplete ? usd : null, pricingComplete, priceModel: 'gpt-realtime-2.1', priceChecked: '2026-12-13', excludes: ['input transcription', 'hosting', 'taxes'], actualBilledCost: null };
  }
}

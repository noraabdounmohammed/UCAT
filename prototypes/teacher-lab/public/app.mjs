import { Scene, LearnerModel, Telemetry } from './core.mjs';
import { TeachingCanvas } from './canvas.mjs';
import { TeacherSession } from './realtime.mjs';
const $ = id => document.getElementById(id);
const icons = {
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>',
  settings: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="var(--paper)"/><circle cx="16" cy="12" r="2" fill="var(--paper)"/><circle cx="8" cy="18" r="2" fill="var(--paper)"/>',
  pen: '<path d="m16 3 5 5-12 12-6 1 1-6Z M13 6l5 5 M4 15l5 5"/>',
  pointer: '<path d="m5 3 14 10-7 1-3 7Z"/>',
  hand: '<path d="M8 12V5a2 2 0 0 1 4 0v6-8a2 2 0 0 1 4 0v8-5a2 2 0 0 1 4 0v9c0 4-3 7-7 7-3 0-5-2-7-5l-3-4a2 2 0 0 1 3-2l2 2"/>',
  move: '<path d="M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4"/>',
  type: '<path d="M4 4h16M12 4v16M8 20h8M4 4v4M20 4v4"/>',
  erase: '<path d="m14 3 7 7-11 11H5l-4-4Z M7 11l7 7M12 21h10"/>',
  undo: '<path d="M8 4 3 9l5 5M3 9h10a7 7 0 0 1 0 14"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  notebook: '<path d="M5 3h14v18H5zM8 3v18M11 8h5M11 12h5"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h1M11 9h1M16 9h1M6 13h1M11 13h1M16 13h1M7 16h10"/>'
};
for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[node.dataset.icon] || ''}</svg>`;
let stored = null;
try { stored = JSON.parse(localStorage.getItem('studyedit.learner.v1') || 'null'); } catch { /* Storage is optional. */ }
const scene = new Scene(), learner = new LearnerModel(stored), telemetry = new Telemetry();
let session, configured = false, textPosition = null, recap = null, remember = !!stored, captionId = null, selectedModelId = null;
let invitation = new URLSearchParams(location.hash.slice(1)).get('invite');
try {
  if (invitation) { sessionStorage.setItem('studyedit.invite', invitation); history.replaceState(null, '', location.pathname + location.search); }
  else invitation = sessionStorage.getItem('studyedit.invite');
} catch { /* Invitation can remain in memory without storage. */ }

function show(id) { $(id).showModal(); }
function hide(id) { $(id).close(); }
function error(message, code) {
  $('error').hidden = false; $('error').textContent = message;
  if (code === 'autoplay') { const b = document.createElement('button'); b.textContent = 'Resume audio'; b.className = 'quiet'; b.onclick = () => $('teacher-audio').play().then(() => { $('error').hidden = true; }); $('error').append(b); }
}
function explored() { $('welcome').hidden = true; $('canvas-help').hidden = scene.objects.length > 0; }
function persist() { if (remember) { try { localStorage.setItem('studyedit.learner.v1', JSON.stringify(learner.export())); } catch { error('This browser could not save your learning record. You can export it instead.'); } } }
function selected(id) {
  const o = scene.objects.find(o => o.id === id && o.type === 'fraction') || scene.objects.find(o => o.type === 'fraction' && o.editable);
  selectedModelId = o?.id;
  $('model-controls').hidden = !o;
  if (o) { $('model-label').textContent = 'Partition the whole'; $('parts-count').textContent = `${o.denominator} pieces`; $('selected-count').textContent = o.showValue ? `${o.selected.length} shaded` : 'Tap pieces to explore'; $('parts-less').disabled = !o.editable || o.denominator <= 2; $('parts-more').disabled = !o.editable || o.denominator >= 12; }
  $('canvas-help').hidden = scene.objects.length > 0 || !$('welcome').hidden;
}
const canvas = new TeachingCanvas($('board'), scene, {
  onStart: () => { if (session?.connected) session.interrupt('canvas'); },
  onContribution: (type, detail, respond) => { explored(); session?.contribute(type, detail, respond); selected(); },
  onSelection: selected,
  onText: pos => { textPosition = pos; $('canvas-text').hidden = false; $('drawing-text').focus(); }
});
function makeSession() {
  return new TeacherSession({ scene, canvas, learner, telemetry, audio: $('teacher-audio'),
    onStatus: text => { $('status').textContent = text; }, onError: error,
    onCaption: (text, reset, id) => { if (reset || id !== captionId) { $('caption').textContent = ''; captionId = id; } $('caption').textContent += text; },
    onRecord: (summary, open = true) => { if (summary) recap = summary; persist(); renderRecord(); if (open) show('record-dialog'); },
    onConnected: connected => {
      $('status-orb').classList.toggle('live', connected);
      for (const id of ['pause', 'mute', 'end']) $(id).hidden = !connected;
      $('connect').hidden = connected;
      $('connection-label').textContent = connected ? 'Live AI teacher · microphone connected' : 'Canvas only · teacher not connected';
      $('privacy-label').textContent = connected ? 'Audio and canvas shared with OpenAI.' : 'Nothing is being recorded.';
      if (!connected) { $('pause').textContent = 'Pause'; $('mute').textContent = 'Mute mic'; }
    }
  });
}
session = makeSession();
async function checkConfig() {
  try {
    const r = await fetch('/api/session', { cache: 'no-store' }); if (!r.ok) throw Error(); const data = await r.json(); configured = data.configured;
    $('availability').textContent = configured ? (invitation ? 'Your private live lesson is ready.' : 'Open your private invitation to connect.') : 'Live teacher awaiting secure configuration.';
    if (!session.connected) $('status').textContent = configured ? 'Ready when you are' : 'Canvas ready · teacher offline';
  } catch { $('availability').textContent = 'The live connection could not be checked.'; $('status').textContent = 'Canvas ready · connection unavailable'; }
}
checkConfig();
function begin() { $('error').hidden = true; if (!configured) return show('setup-dialog'); if (!invitation) return error('Open your private invitation link to start the live teacher.'); $('remember').checked = remember; show('consent-dialog'); }
$('begin').onclick = $('connect').onclick = begin;
$('explore').onclick = explored;
$('setup-explore').onclick = () => { hide('setup-dialog'); explored(); };
$('consent-start').onclick = async () => {
  remember = $('remember').checked; hide('consent-dialog'); explored(); $('canvas-help').hidden = true; $('error').hidden = true;
  if (session.closed) session = makeSession();
  await session.connect(invitation);
};
$('mute').onclick = () => { $('mute').textContent = session.mute() ? 'Unmute mic' : 'Mute mic'; $('privacy-label').textContent = session.muted ? 'Microphone muted. Canvas is still shared.' : 'Audio and canvas shared with OpenAI.'; };
$('pause').onclick = () => { session.pause(); $('pause').textContent = session.paused ? 'Resume' : 'Pause'; $('privacy-label').textContent = session.paused ? 'Paused. Microphone off.' : 'Audio and canvas shared with OpenAI.'; };
$('end').onclick = () => { session.stop(); persist(); renderRecord(); show('record-dialog'); };
$('type-open').onclick = () => { $('message-form').hidden = !$('message-form').hidden; if (!$('message-form').hidden) $('message').focus(); };
$('message-form').onsubmit = e => { e.preventDefault(); const text = $('message').value.trim(); if (text) { session.text(text); if (session.connected) $('message').value = ''; } };
function setMode(mode) { explored(); canvas.setMode(mode); for (const button of document.querySelectorAll('[data-mode]')) { const active = button.dataset.mode === mode; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); } }
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
$('undo').onclick = () => { session.interrupt('undo'); if (scene.undo()) { canvas.render(); session.contribute('undo', {}); } };
$('parts-less').onclick = () => canvas.partition(selectedModelId, -1);
$('parts-more').onclick = () => canvas.partition(selectedModelId, 1);
$('model-open').onclick = () => show('model-dialog');
document.querySelectorAll('[data-representation]').forEach(b => b.onclick = () => {
  hide('model-dialog'); explored(); session.interrupt('learner_added_model');
  const id = `model-${Date.now().toString(36)}`;
  const old = scene.objects.filter(o => o.type === 'fraction');
  const actions = old.map(o => ({ op: 'remove', id: o.id }));
  actions.push({ op: 'upsert', object: { id, type: 'fraction', x: 65, y: 145, w: 830, h: 370, color: 'green', representation: b.dataset.representation, denominator: 4, selected: [], editable: true, showValue: true, label: 'One whole. Your way of dividing it.' } });
  scene.transaction(actions, scene.version); scene.objects.find(o => o.id === id).author = 'learner';
  if (learner.challenge && !learner.challenge.submitted) learner.support('Learner replaced the assessment model');
  canvas.focusId = null; canvas.render(); session.contribute('new_model', { id, representation: b.dataset.representation }); setMode('interact');
});
$('canvas-text').onsubmit = e => { e.preventDefault(); const text = $('drawing-text').value.trim(); if (!text) return; session.interrupt('writing'); const id = `text-${Date.now().toString(36)}`; const x = Math.min(textPosition.x, 640), y = Math.min(textPosition.y, 540); scene.transaction([{ op: 'upsert', object: { id, type: 'text', x, y, text, color: 'blue', size: 32, w: 960 - x - 20 } }], scene.version); scene.objects.find(o => o.id === id).author = 'learner'; canvas.render(); session.contribute('writing', { id, text }); $('canvas-text').hidden = true; $('drawing-text').value = ''; };
$('text-cancel').onclick = () => { $('canvas-text').hidden = true; };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => hide(b.dataset.close));
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click', e => { if (e.target === dialog) { const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close(); } });
$('settings-open').onclick = () => show('settings-dialog');
$('captions').onchange = () => { $('caption-wrap').hidden = !$('captions').checked; };
$('contrast').onchange = () => { document.documentElement.classList.toggle('high-contrast', $('contrast').checked); };
$('large-type').onchange = () => { document.documentElement.classList.toggle('large-type', $('large-type').checked); canvas.render(); };
$('motion').checked = canvas.reducedMotion; $('motion').onchange = () => { canvas.reducedMotion = $('motion').checked; };
$('forget').onclick = () => { try { localStorage.removeItem('studyedit.learner.v1'); } catch {} learner.evidence = []; learner.observations = []; learner.used = []; learner.challenge = null; remember = false; recap = null; $('forget').textContent = 'Learning record deleted'; };
function paragraph(parent, text, cls = '') { const p = document.createElement('p'); p.textContent = text; if (cls) p.className = cls; parent.append(p); return p; }
function renderRecord() {
  $('recap').replaceChildren();
  if (recap) { paragraph($('recap'), recap.learned); paragraph($('recap'), `Still uncertain: ${recap.uncertain}`); paragraph($('recap'), `Next: ${recap.next}`); }
  if (!learner.evidence.length && !learner.observations.length) paragraph($('recap'), 'No learning evidence has been recorded yet. Exploring the canvas alone does not certify understanding.');
  $('concept-record').replaceChildren();
  for (const c of learner.summary()) { const row = document.createElement('div'); row.className = 'concept-row'; const title = document.createElement('strong'); title.textContent = c.title; row.append(title); paragraph(row, c.status); if (c.observations.length) paragraph(row, `Teacher’s tentative observation: ${c.observations.at(-1).hypothesis}`); $('concept-record').append(row); }
}
$('record-open').onclick = () => { renderRecord(); show('record-dialog'); };
function download(name, value) { const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
$('export-record').onclick = () => download('study-edit-learning-record.json', learner.export());
$('save-record').onclick = () => { remember = true; persist(); $('save-record').textContent = 'Kept on this device'; };
function row(table, a, b) { const tr = document.createElement('tr'); for (const value of [a, b]) { const td = document.createElement('td'); td.textContent = String(value); tr.append(td); } table.append(tr); }
function renderDiagnostics() {
  const d = telemetry.export(), parent = $('diagnostics'); parent.replaceChildren();
  paragraph(parent, session.connected ? 'A live provider connection is active. These are observed events from this tab.' : 'There is no live provider connection. Local canvas interactions are available; AI capability tests remain unverified.');
  const table = document.createElement('table'); const body = document.createElement('tbody'); table.append(body);
  row(body, 'Provider responses with usage', d.providerUsage.length);
  row(body, 'Realtime cost estimate', d.estimatedRealtimeUsd === null ? 'Incomplete usage detail; no reliable estimate' : `$${d.estimatedRealtimeUsd.toFixed(4)} (${d.providerUsage.length ? 'from provider tokens' : 'no calls recorded'})`);
  row(body, 'Actual billed cost', 'Not reconciled with provider billing');
  for (const [name, label] of [['connected', 'Connection time'], ['turn_to_audio_start', 'Turn end → audio start'], ['interrupt_clear_ack', 'Interrupt → server audio-clear acknowledgment'], ['visual_commit', 'Visual commit and paint']]) {
    const values = d.events.filter(e => e.name === name && Number.isFinite(e.milliseconds)).map(e => e.milliseconds).sort((a, b) => a - b);
    row(body, label, values.length ? `${Math.round(values[Math.floor(values.length / 2)])} ms median · ${values.length} samples` : 'Not measured');
  }
  row(body, 'Canvas version', scene.version); row(body, 'Rejected stale actions', d.events.filter(e => e.reason === 'stale_canvas').length);
  row(body, 'Independent successful checks', learner.evidence.filter(e => e.independent && e.success).length);
  parent.append(table);
  paragraph(parent, 'Cost uses published gpt-realtime-2.1 token rates and excludes transcription, hosting and tax. It is an estimate, not an invoice. Audio-start events are not a physical measurement of what reached your ears.', 'small');
  paragraph(parent, 'No raw audio or transcript is included in diagnostics. Exporting your separate learning record can include short teacher observations about your contributions.', 'small');
}
$('diagnostics-open').onclick = () => { renderDiagnostics(); show('diagnostics-dialog'); };
$('export-diagnostics').onclick = () => download('study-edit-session-diagnostics.json', telemetry.export());
$('read-canvas').onclick = () => { const p = $('scene-description'); p.replaceChildren(); if (!scene.objects.length) paragraph(p, 'The canvas is blank.'); for (const o of scene.objects) paragraph(p, o.type === 'text' ? o.text : o.type === 'fraction' ? `${o.label}. ${o.representation}. ${o.denominator} equal pieces; ${o.selected.length} shaded.` : o.type === 'pen' ? `${o.author === 'learner' ? 'Your' : 'Teacher’s'} freehand drawing. Its meaning has not been independently verified.` : `${o.author} ${o.type}.`); show('read-dialog'); };
document.addEventListener('keydown', e => {
  if (e.target.matches('input,textarea') || document.querySelector('dialog[open]')) return;
  const modes = { d: 'pen', p: 'point', v: 'interact', m: 'move', t: 'text', e: 'erase' };
  if (modes[e.key.toLowerCase()] && !e.ctrlKey && !e.metaKey) { e.preventDefault(); setMode(modes[e.key.toLowerCase()]); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $('undo').click(); }
  if (e.key === 'Escape' && session.connected) { session.interrupt('escape'); session.status('Your turn'); }
});
addEventListener('pagehide', () => session.stop());
addEventListener('resize', () => canvas.render());

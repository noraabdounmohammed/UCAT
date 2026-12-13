import type { QuestionData } from '@/components/practice/questionTypes';

// Capture only the dedicated invitation fragment; do not touch auth/recovery fragments.
let ephemeralInvite = '';
export function captureCoachInvite() {
  try {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const v = h.get('voice-invite');
    if (v && /^[A-Za-z0-9_-]{32,100}$/.test(v)) {
      ephemeralInvite = v;
      try { sessionStorage.setItem('studyedit.coach.invite', v); } catch {}
      h.delete('voice-invite');
      history.replaceState(history.state, '', location.pathname + location.search + (h.size ? '#' + h.toString() : ''));
    }
  } catch {}
}
export function coachInvite() {
  if (ephemeralInvite) return ephemeralInvite;
  try { return sessionStorage.getItem('studyedit.coach.invite') || ''; } catch { return ''; }
}
export type CoachCase = {
  id: string; concept_id: string; title: string; vignette: string; question: string;
  options: string[]; optionIds: string[]; correct: number; explanation: string;
  fact: string; source: string; url: string; position: number;
};
export function toCoachCase(q: QuestionData, position: number): CoachCase | null {
  if (!['sba','ukmla_sba'].includes(q.format || 'ukmla_sba')) return null;
  if (q.chart || q.table || q.data_block || !q.options || q.options.length !== 5) return null;
  const stem = String(q.clinical_vignette || q.question_stem || q.question || q.content || '').trim();
  if (/\b(?:image|figure|diagram|radiograph|trace|photograph|table|graph)\s+(?:shown|above|below|provided|attached)|as shown/i.test(stem)) return null;
  const lead = [q.question_text, q.stem_question, q.individual_question, q.question].map(x=>String(x||'').trim()).find(x=>x.length<=180&&x.endsWith('?'))
    || stem.split(/(?<=[.!?])\s+(?=[A-Z])/).filter(x=>x.endsWith('?')).at(-1) || '';
  if (!stem || !lead) return null;
  const opts=q.options.map((o,i)=>typeof o==='string'?{id:String.fromCharCode(65+i),text:o}:o);
  if(opts.some(o=>!o||!o.id||!o.text)||new Set(opts.map(o=>o.id)).size!==opts.length)return null;
  const raw=q.correctAnswer??q.correct_answer;
  const correct=typeof raw==='number'?raw:opts.findIndex(o=>o.id===String(raw));
  const explanation=String(q.explanation||q.worked_solution||'');
  if (!Number.isInteger(correct)||correct<0||correct>=opts.length||!explanation) return null;
  const vignette=stem.endsWith(lead)?stem.slice(0,-lead.length).trim():stem;
  if(!vignette)return null;
  return {id:q.id,concept_id:q.concept_id||'',title:String(q.concept_title||q.title||'Clinical case'),vignette,question:lead,options:opts.map(o=>o.text),optionIds:opts.map(o=>o.id),correct,explanation,fact:String(q.key_fact||explanation),source:q.guideline||'',url:q.guideline_url||'',position};
}

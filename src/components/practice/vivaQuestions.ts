import type { QuestionData } from './questionTypes';

export type SpokenQuestion = { id:string; conceptId?:string; prompt:string; options:string[]; correct:number; explanation:string; title:string };
const plain=(v:unknown)=>typeof v==='string'?v.replace(/<[^>]*>/g,' ').replace(/[*#_`]/g,'').replace(/\s+/g,' ').trim():'';
export const normalizeViva=(s:string)=>s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
export function toSpokenQuestion(q:QuestionData):SpokenQuestion|null {
  if(!q||!Array.isArray(q.options)||q.options.length<2||q.options.length>6||q.table||q.chart||q.data_block||(q.data_type&&!['none','text'].includes(q.data_type))||q.image_url||q.image||q.imageUrl) return null;
  if(q.format&&!['sba','ukmla_sba','mcq'].includes(q.format))return null;
  const options=q.options.map(x=>plain(typeof x==='string'?x:x.text));
  if(options.some(x=>!x)||new Set(options.map(normalizeViva)).size!==options.length)return null;
  const raw=q.correctAnswer??q.correct_answer;
  let correct=-1;
  if(typeof raw==='number')correct=raw;
  else if(typeof raw==='string'){
    const v=raw.trim();
    const matches=q.options.map((x,i)=>typeof x!=='string'&&x.id===v?i:-1).filter(i=>i>=0);
    if(matches.length===1)correct=matches[0];
    else if(/^[A-F]$/i.test(v))correct=v.toUpperCase().charCodeAt(0)-65;
    else correct=options.findIndex(x=>normalizeViva(x)===normalizeViva(v));
  }
  const stem=plain(q.question_stem);
  const vignette=plain(q.clinical_vignette);
  const question=plain(q.question_text)||plain(q.question)||plain(q.individual_question)||plain(q.content);
  const parts=[vignette,stem||question].filter(Boolean);
  const prompt=parts.length===2&&parts[1].includes(parts[0])?parts[1]:parts.filter((x,i,a)=>i===0||!a[0].includes(x)).join(' ');
  const explanation=plain(q.explanation)||plain(q.worked_solution);
  if(!prompt||!explanation||!Number.isInteger(correct)||correct<0||correct>=options.length||/\b(image|photograph|radiograph|diagram|tracing|chart|table|figure) (above|below|shown|provided)\b|\b(as shown|see image|following image)\b/i.test(prompt))return null;
  return {id:q.id,conceptId:q.concept_id,prompt,options,correct,explanation,title:plain(q.concept_title)||plain(q.title)||'Clinical concept'};
}
// Conservative recognition: never infer correctness from a partial match.
export function matchSpokenOption(input:string,options:string[],choicesRead:boolean):number {
  const s=normalizeViva(input);
  const exact=options.map((x,i)=>normalizeViva(x)===s?i:-1).filter(i=>i>=0);
  if(exact.length===1)return exact[0];
  if(!choicesRead)return -1;
  const letter=s.match(/^(?:option |answer )?([a-f])$/);
  if(letter){const i=letter[1].charCodeAt(0)-97;return i<options.length?i:-1;}
  const ordinal=s.match(/^(?:option |answer )?(one|two|three|four|five|six|1|2|3|4|5|6)$/);
  if(ordinal){const words=['one','two','three','four','five','six'];const i=words.includes(ordinal[1])?words.indexOf(ordinal[1]):Number(ordinal[1])-1;return i<options.length?i:-1;}
  return -1;
}

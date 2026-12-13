import { useEffect, useRef, useState } from 'react';
import { Headphones, ChevronLeft } from 'lucide-react';
import type { CoachCase } from '@/lib/liveCoach';
export type CoachAnswer = { id: string; choice: number; assisted: boolean; confidence?: 'know'|'unsure'|'guess' };
export function LiveCoach({cases,invite,onAnswer,onPosition,onReturn}:{cases:CoachCase[];invite:string;onAnswer:(a:CoachAnswer)=>void;onPosition:(i:number)=>void;onReturn:(completed:boolean)=>void}) {
  const frame=useRef<HTMLIFrameElement>(null);
  const [channel]=useState(()=>crypto.randomUUID());
  const [finished,setFinished]=useState(false);
  const [completed,setCompleted]=useState(false);
  const [ready,setReady]=useState(false);
  const callbacks=useRef({onAnswer,onPosition});
  callbacks.current={onAnswer,onPosition};
  const init=()=>frame.current?.contentWindow?.postMessage({type:'coach-init',channel,invite,questions:cases.map(({optionIds,position,...q})=>q)},location.origin);
  useEffect(()=>{
    const listener=(e:MessageEvent)=>{
      if(e.origin!==location.origin||e.source!==frame.current?.contentWindow)return;
      const d=e.data;
      if(d?.type==='coach-ready'){setReady(true);init();return}
      if(!d||d.channel!==channel)return;
      const q=cases.find(q=>q.id===d.id);
      if(d.type==='coach-answer'&&q&&Number.isInteger(d.choice)&&d.choice>=0&&d.choice<q.options.length&&typeof d.assisted==='boolean'){
        callbacks.current.onAnswer({id:q.id,choice:d.choice,assisted:d.assisted,confidence:['know','unsure','guess'].includes(d.confidence)?d.confidence:undefined});
      } else if(d.type==='coach-position'&&q){callbacks.current.onPosition(q.position)}
      else if(d.type==='coach-finished'){setFinished(true);setCompleted(d.completed===true)}
    };
    window.addEventListener('message',listener);
    return ()=>window.removeEventListener('message',listener);
  },[cases,channel,invite]);
  return <section className="flex min-h-0 flex-1 flex-col bg-[#F4ECDF]">
    <div className="flex items-center justify-between gap-2 border-b border-[#D7CCB7] px-3 py-2">
      <button type="button" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-[#344B36]" onClick={()=>onReturn(finished&&completed)}><ChevronLeft size={18}/>{finished&&completed?'Continue session':'Back to questions'}</button>
      <span className="flex items-center gap-2 text-xs text-[#53674c]"><Headphones size={16}/> Live tutor beta</span>
    </div>
    {!ready&&<p role="status" className="px-4 py-2 text-sm text-[#695D4E]">Opening your tutor…</p>}
    <iframe ref={frame} onLoad={init} title="Study Edit live clinical coach" src="/live-coach.html?v=1" allow="microphone; autoplay" className="w-full min-h-0 flex-1 border-0"/>
  </section>;
}

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Headphones, ChevronLeft } from 'lucide-react';
import type { CoachCase } from '@/lib/liveCoach';
import { liveCoachDocument } from './liveCoachDocument';
export type CoachAnswer = { id: string; choice: number; assisted: boolean; confidence?: 'know'|'unsure'|'guess' };

export function LiveCoach({cases,invite,onAnswer,onPosition,onReturn}:{cases:CoachCase[];invite:string;onAnswer:(a:CoachAnswer)=>void;onPosition:(i:number)=>void;onReturn:(completed:boolean)=>void}) {
  const frame=useRef<HTMLIFrameElement>(null);
  const [channel]=useState(()=>crypto.randomUUID());
  const [finished,setFinished]=useState(false);
  const [completed,setCompleted]=useState(false);
  const [ready,setReady]=useState(false);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [mounted,setMounted]=useState(false);
  const callbacks=useRef({onAnswer,onPosition});
  callbacks.current={onAnswer,onPosition};
  const init=()=>frame.current?.contentWindow?.postMessage({type:'coach-init',channel,invite,questions:cases.map(({optionIds,position,...q})=>q)},location.origin);
  useEffect(()=>{
    const listener=(e:MessageEvent)=>{
      if(e.origin!==location.origin||e.source!==frame.current?.contentWindow)return;
      const d=e.data;
      if(d?.type==='coach-ready'){init();return}
      if(!d||d.channel!==channel)return;
      if(d.type==='coach-initialized'){setReady(true);setFailed(false);return}
      const q=cases.find(q=>q.id===d.id);
      if(d.type==='coach-answer'&&q&&Number.isInteger(d.choice)&&d.choice>=0&&d.choice<q.options.length&&typeof d.assisted==='boolean'){
        callbacks.current.onAnswer({id:q.id,choice:d.choice,assisted:d.assisted,confidence:['know','unsure','guess'].includes(d.confidence)?d.confidence:undefined});
      } else if(d.type==='coach-position'&&q){callbacks.current.onPosition(q.position)}
      else if(d.type==='coach-finished'){setFinished(true);setCompleted(d.completed===true)}
    };
    window.addEventListener('message',listener);
    setMounted(true);
    return ()=>window.removeEventListener('message',listener);
  },[cases,channel,invite]);
  useEffect(()=>{
    if(ready||failed)return;
    const timer=window.setTimeout(()=>setFailed(true),12000);
    return ()=>window.clearTimeout(timer);
  },[ready,failed,attempt]);
  useEffect(()=>{
    const previous=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{document.body.style.overflow=previous};
  },[]);
  return createPortal(
    <section role="dialog" aria-label="Live clinical tutor" aria-modal="true" style={{position:'fixed',top:0,left:0,right:0,height:'100dvh',zIndex:2147483000,paddingTop:'env(safe-area-inset-top)',paddingBottom:'env(safe-area-inset-bottom)'}} className="flex min-h-0 flex-col overflow-hidden bg-[#F4ECDF]">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#D7CCB7] px-3 py-2">
        <button type="button" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-[#344B36]" onClick={()=>onReturn(finished&&completed)}><ChevronLeft size={18}/>{finished&&completed?'Continue session':'Back to questions'}</button>
        <span className="flex items-center gap-2 text-xs text-[#53674c]"><Headphones size={16}/> Live tutor beta</span>
      </div>
      {!ready&&!failed&&<p role="status" className="shrink-0 px-4 py-2 text-sm text-[#695D4E]">Opening your tutor…</p>}
      {failed&&!ready ? <div className="p-6 text-[#695D4E]" role="alert"><p>The tutor couldn't open. Your question session is unchanged.</p><button className="mt-4 rounded-lg border border-[#C3CDB5] bg-[#E2E9D5] px-4 py-3" onClick={()=>{setFailed(false);setReady(false);setAttempt(n=>n+1)}}>Retry tutor</button></div> :
        mounted&&<iframe key={attempt} ref={frame} onLoad={init} title="Study Edit live clinical coach" srcDoc={liveCoachDocument} allow="microphone; autoplay" style={{flex:'1 1 0',height:0,minHeight:0,width:'100%',border:0,display:'block'}}/>}
    </section>,document.body);
}

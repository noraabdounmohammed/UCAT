import { useEffect, useRef, useState } from 'react';
import { Headphones, Mic, Pause, Play, RotateCcw, X, ArrowRight } from 'lucide-react';
import type { SpokenQuestion } from './vivaQuestions';
import { matchSpokenOption, normalizeViva } from './vivaQuestions';

type Recognition = { lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onerror:((e:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;abort:()=>void };
type RecognitionWindow=Window&{SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
type Phase='ready'|'speaking'|'listening'|'paused'|'feedback'|'done';
type Turn='answer'|'confirm'|'next';
type Outcome={id:string;title:string;correct:boolean|null};
export function HandsFreeViva({questions,onAnswer,onClose}:{questions:SpokenQuestion[];onAnswer:(id:string,correct:boolean)=>void;onClose:()=>void}){
 const [phase,setPhase]=useState<Phase>('ready'),[index,setIndex]=useState(0),[outcomes,setOutcomes]=useState<Outcome[]>([]),[transcript,setTranscript]=useState(''),[message,setMessage]=useState(''),[choices,setChoices]=useState(false),[pending,setPending]=useState<number|null>(null);
 const idx=useRef(0),active=useRef(false),generation=useRef(0),rec=useRef<Recognition|null>(null),turn=useRef<Turn>('answer'),shown=useRef(false),candidate=useRef<number|null>(null),last=useRef(''),lastNext=useRef<Turn|null>('answer'),silence=useRef(0),scored=useRef(new Set<string>()),outcomeRef=useRef<Outcome[]>([]),frozen=useRef(questions),answerCallback=useRef(onAnswer);
 answerCallback.current=onAnswer;
 const qs=frozen.current,q=qs[index];
 const browser=typeof window!=='undefined'?window as RecognitionWindow:null;
 const supported=Boolean(browser&&'speechSynthesis' in browser&&(browser.SpeechRecognition||browser.webkitSpeechRecognition));
 function stop(){generation.current++;active.current=false;const r=rec.current;rec.current=null;if(r){r.onend=null;r.onresult=null;r.onerror=null;try{r.abort()}catch{/* already closed */}}if(browser&&'speechSynthesis' in browser)browser.speechSynthesis.cancel();}
 function pause(note='Paused. Tap resume when you are ready.'){stop();setPhase('paused');setMessage(note);}
 useEffect(()=>{const hide=()=>{if(document.hidden&&active.current)pause('Paused when the page moved to the background. Resume here.');};document.addEventListener('visibilitychange',hide);return()=>{document.removeEventListener('visibilitychange',hide);stop();};},[]);
 function speak(text:string,next:Turn|null){
  if(!browser||!active.current)return;
  last.current=text;lastNext.current=next;if(next)turn.current=next;setPhase('speaking');setMessage('Tutor speaking');
  const token=++generation.current;
  const old=rec.current;rec.current=null;if(old){old.onend=null;old.onresult=null;old.onerror=null;try{old.abort()}catch{/* closed */}}
  const u=new SpeechSynthesisUtterance(text);u.lang='en-GB';u.rate=.95;
  u.onend=()=>{if(token!==generation.current||!active.current)return;if(next){turn.current=next;listen();}else{active.current=false;setPhase('done');setMessage('Session complete');}};
  u.onerror=()=>{if(token===generation.current&&active.current)pause('Audio playback stopped. Tap resume to retry.');};
  browser.speechSynthesis.cancel();browser.speechSynthesis.speak(u);
 }
 function listen(){
  if(!active.current||!browser)return;
  const Ctor=browser.SpeechRecognition||browser.webkitSpeechRecognition;
  if(!Ctor){pause('Voice recognition is unavailable in this browser.');return;}
  const token=++generation.current;const r=new Ctor();rec.current=r;r.lang='en-GB';r.continuous=false;r.interimResults=false;r.maxAlternatives=1;
  let heard=false;setPhase('listening');setMessage(turn.current==='confirm'?'Say yes or no':turn.current==='next'?'Say next, repeat or stop':'Listening for your answer');
  r.onresult=e=>{if(token!==generation.current||!active.current)return;heard=true;const text=e.results[0]?.[0]?.transcript||'';setTranscript(text);silence.current=0;handle(text);};
  r.onerror=e=>{if(token!==generation.current||!active.current)return;if(e.error==='no-speech'){return;}heard=true;pause(e.error==='not-allowed'?'Microphone permission was denied. Enable it and resume.':'Voice recognition interrupted. Tap resume to retry.');};
  r.onend=()=>{if(token!==generation.current||!active.current||heard)return;rec.current=null;if(++silence.current>=2){pause('No answer heard. Tap resume when ready.');return;}speak('I did not hear you. Please try again.',turn.current);};
  try{r.start();}catch{pause('Could not start the microphone. Tap resume to retry.');}
 }
 function ask(){const item=qs[idx.current];if(!item){finish();return;}shown.current=false;setChoices(false);candidate.current=null;setPending(null);setTranscript('');silence.current=0;turn.current='answer';speak('Question '+(idx.current+1)+'. '+item.prompt,'answer');}
 function readChoices(){const item=qs[idx.current];shown.current=true;setChoices(true);candidate.current=null;setPending(null);speak(item.options.map((x,i)=>'Option '+String.fromCharCode(65+i)+'. '+x).join('. ')+'. Say the option letter or its answer.','answer');}
 function next(){if(idx.current+1>=qs.length){finish();return;}idx.current++;setIndex(idx.current);ask();}
 function record(value:boolean|null){
  const item=qs[idx.current];if(!item||scored.current.has(item.id))return;
  scored.current.add(item.id);const result={id:item.id,title:item.title,correct:value};outcomeRef.current=[...outcomeRef.current,result];setOutcomes(outcomeRef.current);if(value!==null)answerCallback.current(item.id,value);
 }
 function reveal(value:number|null){
  const item=qs[idx.current];record(value===null?null:value===item.correct);candidate.current=null;setPending(null);turn.current='next';setPhase('feedback');
  speak((value===null?'The answer is. ':value===item.correct?'Correct. ':'Not quite. The answer is. ')+item.options[item.correct]+'. '+item.explanation+' Say next when ready, or repeat.','next');
 }
 function finish(){turn.current='next';speak('Session complete. You answered '+outcomeRef.current.filter(x=>x.correct===true).length+' correctly out of '+outcomeRef.current.filter(x=>x.correct!==null).length+' scored questions. You can review your results on screen.',null);}
 function handle(text:string){
  const s=normalizeViva(text);
  if(/^(stop|end session|pause|pause session)$/.test(s)){pause();return;}
  if(/^(repeat|repeat question|say that again)$/.test(s)){speak(last.current,turn.current);return;}
  if(turn.current==='next'){if(/^(next|continue|next question)$/.test(s)){next();return;}speak('Say next, repeat, or pause.','next');return;}
  if(turn.current==='confirm'){
   if(/^(yes|yes correct|confirm|that is right)$/.test(s)&&candidate.current!==null){reveal(candidate.current);return;}
   if(/^(no|nope|incorrect|try again)$/.test(s)){candidate.current=null;setPending(null);speak('Please try your answer again.','answer');return;}
   speak('Please say yes to confirm or no to try again.','confirm');return;
  }
  if(/^(skip|pass|i do not know|i don t know|show answer|tell me the answer)$/.test(s)){reveal(null);return;}
  if(/^(options|choices|read options|give me the options|read choices)$/.test(s)){readChoices();return;}
  const match=matchSpokenOption(text,qs[idx.current].options,shown.current);
  if(match>=0){candidate.current=match;setPending(match);speak('I heard '+qs[idx.current].options[match]+'. Is that your answer?','confirm');return;}
  speak('I could not match that answer reliably. Say the exact answer, or say options.','answer');
 }
 function start(){if(!supported||!qs.length)return;active.current=true;silence.current=0;setMessage('');ask();}
 function resume(){if(!supported)return;active.current=true;silence.current=0;if(last.current)speak(last.current,lastNext.current);else ask();}
 function touch(action:()=>void){if(!supported)return;active.current=true;silence.current=0;action();}
 return <section className="mx-auto max-w-xl rounded-[30px] bg-[#e7ecdf] p-5 text-[#26382c] sm:p-8" aria-label="Hands-free viva">
  <div className="flex items-center justify-between gap-4"><div className="text-xs font-bold tracking-widest text-[#405a38]">STUDY EDIT · VIVA BETA</div><button type="button" className="min-h-11 min-w-11 rounded-full border border-[#aab9a0] grid place-items-center" aria-label="Exit viva" onClick={()=>{stop();onClose();}}><X size={20}/></button></div>
  <div className="mt-5 rounded-[26px] bg-[#283e30] p-7 text-[#fff9eb] text-center"><div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border border-[#a8b99b] bg-[#425b43]"><Headphones size={42} strokeWidth={1.4}/></div><h1 className="mt-5 text-4xl leading-tight" style={{fontFamily:'Fraunces, Georgia, serif'}}>Medicine, in your ears.</h1><p className="mt-3 text-sm text-[#e1ead8]" role="status">{message||'Listen. Answer. Keep moving.'}</p><div className="mt-4 flex justify-center gap-2">{qs.map((x,i)=><span key={x.id} className="h-1.5 flex-1 rounded-full" style={{background:phase==='done'||i<index?'#a8c29a':i===index?'#fff4d7':'#647d68'}}/>)}</div></div>
  {!supported&&<p className="mt-4 text-sm font-semibold">This browser does not support the required speech features. Try a supported mobile browser.</p>}
  {!qs.length&&<p className="mt-4 text-sm">No questions in this session are suitable for audio-only practice. Return to the learning map and choose another area.</p>}
  {phase==='ready'&&<><p className="mt-5 text-sm leading-relaxed">A spoken clinical question session. Answer aloud, or say “options” to hear the choices. Your browser may send audio to its speech recognition provider. Study Edit does not save the audio or transcript. Keep this page open; background and locked-screen use are not supported in this beta.</p><button type="button" disabled={!supported||!qs.length} onClick={start} className="mt-5 flex w-full min-h-12 items-center justify-center gap-3 rounded-full bg-[#304e35] p-3 font-semibold text-white disabled:opacity-50"><Play size={19}/> Start voice session</button></>}
  {phase!=='ready'&&phase!=='done'&&q&&<><div className="mt-5 flex items-center justify-between"><span className="text-sm font-semibold">Question {index+1} of {qs.length}</span><span className="flex items-center gap-2 text-sm"><Mic size={16}/>{phase==='listening'?'Listening':phase==='paused'?'Paused':'Tutor'}</span></div><p className="mt-3 text-sm leading-relaxed">{q.prompt}</p>{choices&&<div className="mt-3 space-y-2">{q.options.map((o,i)=><p key={i} className="text-sm">{String.fromCharCode(65+i)}. {o}</p>)}</div>}{transcript&&<p className="mt-4 rounded-xl bg-[#fffdf6] p-3 text-sm">Heard: {transcript}</p>}{pending!==null&&<p className="mt-2 text-sm">Confirm: {q.options[pending]}</p>}
   <div className="mt-5 flex flex-wrap justify-center gap-2"><button type="button" className="flex items-center gap-2 rounded-full border border-[#9baa94] px-4 py-3 text-sm font-semibold" onClick={()=>phase==='paused'?resume():pause()}>{phase==='paused'?<Play size={17}/>:<Pause size={17}/>} {phase==='paused'?'Resume':'Pause'}</button><button type="button" className="flex items-center gap-2 rounded-full border border-[#9baa94] px-4 py-3 text-sm font-semibold" onClick={()=>touch(()=>speak(last.current,lastNext.current))}><RotateCcw size={17}/> Repeat</button>{turn.current==='answer'&&<button type="button" className="rounded-full border border-[#9baa94] px-4 py-3 text-sm font-semibold" onClick={()=>touch(readChoices)}>Options</button>}{turn.current==='next'&&<button type="button" className="flex items-center gap-2 rounded-full bg-[#304e35] px-4 py-3 text-sm font-semibold text-white" onClick={()=>touch(next)}>Next <ArrowRight size={17}/></button>}</div><p className="mt-4 text-center text-xs text-[#40543c]">Voice controls: options · repeat · skip · next · pause</p></>}
  {phase==='done'&&<div className="mt-5"><h2 className="text-2xl font-semibold">Your session</h2><p className="mt-2 text-sm">{outcomes.filter(x=>x.correct===true).length} correct · {outcomes.filter(x=>x.correct===false).length} to revisit · {outcomes.filter(x=>x.correct===null).length} unscored</p>{outcomes.map(x=><div key={x.id} className="mt-3 rounded-xl bg-[#fffdf6] p-3 text-sm">{x.title}<br/><strong>{x.correct===null?'Skipped — no grade':x.correct?'Correct response':'Needs practice'}</strong></div>)}<button type="button" className="mt-5 w-full rounded-full bg-[#304e35] p-3 text-white font-semibold" onClick={()=>{stop();onClose();}}>Return to your map</button></div>}
 </section>;
}

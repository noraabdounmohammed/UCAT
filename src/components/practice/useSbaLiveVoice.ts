import { useEffect, useRef, useState } from 'react';

type Recognition = { lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onerror:((e:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;abort:()=>void };
type VoiceWindow=Window&{SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
export function hasSbaVoice(){
 if(typeof window==='undefined')return false;
 const w=window as VoiceWindow;
 return Boolean('speechSynthesis' in w&&(w.SpeechRecognition||w.webkitSpeechRecognition));
}
export type VoiceTurn={key:string;text:string;onHeard:(text:string)=>void};
export function useSbaLiveVoice(enabled:boolean,turn:VoiceTurn|null){
 const current=useRef(turn);current.current=turn;
 const [status,setStatus]=useState(''),[paused,setPaused]=useState(false),[retry,setRetry]=useState(0);
 const resume=()=>{setPaused(false);setRetry(n=>n+1)};
 const pause=()=>setPaused(true);
 useEffect(()=>{if(!enabled)setPaused(false)},[enabled]);
 useEffect(()=>{
  if(!enabled||!turn||paused||!hasSbaVoice())return;
  const w=window as VoiceWindow;
  if(document.hidden){setPaused(true);setStatus('Page is in the background. Resume when you return.');return;}
  let cancelled=false,recognition:Recognition|null=null,attempts=0;
  const clean=()=>{if(recognition){recognition.onresult=null;recognition.onerror=null;recognition.onend=null;try{recognition.abort()}catch{/* closed */}recognition=null;}w.speechSynthesis.cancel();};
  const fail=(message:string)=>{if(cancelled)return;clean();setStatus(message);setPaused(true);};
  const hidden=()=>{if(document.hidden)fail('Paused in background. Resume when you return.')};
  document.addEventListener('visibilitychange',hidden);
  function listen(){
   if(cancelled)return;
   const Ctor=w.SpeechRecognition||w.webkitSpeechRecognition;if(!Ctor)return;
   const rec=new Ctor();recognition=rec;rec.lang='en-GB';rec.continuous=false;rec.interimResults=false;rec.maxAlternatives=1;
   let heard=false;setStatus('Listening — speak or tap an answer');
   rec.onresult=e=>{if(cancelled||heard)return;heard=true;const text=e.results[0]?.[0]?.transcript?.trim()||'';if(!text){fail('Nothing heard. Tap resume to try again.');return;}clean();setStatus('Heard: '+text);current.current?.onHeard(text);};
   rec.onerror=e=>{if(cancelled||heard||e.error==='no-speech')return;heard=true;fail(e.error==='not-allowed'?'Microphone access denied. Allow it and resume.':'Microphone interrupted. Tap resume.');};
   rec.onend=()=>{if(cancelled||heard)return;recognition=null;if(++attempts<2)speak('I did not hear you. Please try again.');else fail('Nothing heard. Tap resume to try again.');};
   try{rec.start()}catch{fail('Microphone could not start. Tap resume.')}
  }
  function speak(text:string){
   if(cancelled)return;
   setStatus('Tutor speaking');
   const u=new SpeechSynthesisUtterance(text.replace(/[*#_`]/g,'').replace(/<[^>]*>/g,' '));u.lang='en-GB';u.rate=.97;
   u.onend=()=>{if(!cancelled)listen()};
   u.onerror=()=>{if(!cancelled)fail('Audio interrupted. Tap resume.')};
   w.speechSynthesis.speak(u);
  }
  speak(turn.text);
  return()=>{cancelled=true;document.removeEventListener('visibilitychange',hidden);clean();};
 },[enabled,turn?.key,paused,retry]);
 return {status:enabled?(paused?'Paused · '+status:turn?status:'Tutor thinking…'):'',paused,pause,resume,repeat:()=>setRetry(n=>n+1)};
}

import { useId } from 'react';

export function AtlasArtwork({label,axis}:{label:string;axis:string}){
 const uid=useId().replace(/:/g,'');
 const name=label.toLowerCase();
 const id=(s:string)=>uid+s;
 const fill=(s:string)=>'url(#'+id(s)+')';
 const heart=<g><path d="M82 45Q70 14 95 13Q120 10 119 31" fill="none" stroke="#ad8272" strokeWidth="11" strokeLinecap="round"/><path d="M59 49L54 21" stroke="#8daca7" strokeWidth="12" strokeLinecap="round"/><path d="M80 48Q93 26 126 35" stroke="#91a69e" strokeWidth="11" fill="none" strokeLinecap="round"/><path d="M78 45C45 24 35 58 45 80Q58 108 100 119Q134 85 132 60Q124 35 92 48Z" fill={fill('rose')}/><path d="M79 48Q87 65 81 79T98 111M81 69L55 82M84 88L116 65" stroke="#f3d3ad" strokeWidth="2.3" fill="none" strokeLinecap="round"/></g>;
 const lungs=<g><path d="M90 18V49M90 39L64 61M90 39L117 61" stroke="#9aaba2" strokeWidth="9" fill="none" strokeLinecap="round"/><path d="M77 43C52 24 36 60 31 88C25 111 40 118 64 111Q80 101 80 77Z M103 43C128 24 144 60 149 88C155 111 140 118 116 111Q100 101 100 77Z" fill={fill('sage')}/><path d="M65 57L46 81M65 57L68 92M115 57L134 81M115 57L112 92M49 77L40 100M132 77L141 100" stroke="#e6efdd" strokeWidth="2.7" fill="none" strokeLinecap="round"/></g>;
 const brain=<g><path d="M86 32C68 14 42 27 42 43C21 42 20 73 33 84C30 107 61 118 80 105Q89 116 91 99V40Z M94 32C112 14 138 27 138 43C159 42 160 73 147 84C150 107 119 118 100 105Q91 116 89 99V40Z" fill={fill('sand')}/><path d="M47 44Q73 41 68 64T48 84M35 67Q58 60 55 105M77 38Q69 51 82 58M75 75Q65 91 80 99M133 44Q107 41 112 64T132 84M145 67Q122 60 125 105M103 38Q111 51 98 58M105 75Q115 91 100 99" stroke="#947e72" fill="none" strokeWidth="2" strokeLinecap="round"/></g>;
 const blood=<g>{[[48,45,22,-25],[113,35,20,24],[89,86,28,-16],[143,96,17,27],[31,98,15,12]].map(([x,y,r,a],i)=><g key={i} transform={'translate('+x+' '+y+') rotate('+a+')'}><ellipse rx={r} ry={r*.65} fill={fill('rose')}/><ellipse rx={r*.48} ry={r*.26} fill="#a66f5f"/></g>)}</g>;
 const person=<g><circle cx="90" cy="30" r="22" fill={fill('sand')}/><path d="M75 49L66 61Q44 64 37 89L31 116H149L143 89Q136 64 114 61L105 49" fill={fill('sage')}/><path d="M75 51Q90 64 105 51" fill="none" stroke="#b3bca5" strokeWidth="2"/><path d="M83 35Q90 38 97 35" fill="none" stroke="#8d7160" strokeWidth="1.5"/></g>;
 const kidney=<g><path d="M72 29C38 9 25 49 38 77Q54 109 76 86Q85 70 70 58Q91 39 72 29Z M108 29C142 9 155 49 142 77Q126 109 104 86Q95 70 110 58Q89 39 108 29Z" fill={fill('rose')}/><path d="M69 59Q90 71 85 115M111 59Q90 71 95 115" fill="none" stroke="#c9ab87" strokeWidth="5" strokeLinecap="round"/></g>;
 const thyroid=<g><path d="M90 19V113" stroke="#b8ac98" strokeWidth="21" strokeLinecap="round"/>{[29,41,53,65,77,89,101].map(y=><path key={y} d={'M81 '+y+'H99'} stroke="#e8d9bd" strokeWidth="3"/>)}<path d="M78 35Q45 16 45 64Q44 105 77 94L89 76L103 94Q136 105 135 64Q135 16 102 35L90 55Z" fill={fill('rose')}/></g>;
 const stomach=<g><path d="M91 13V45Q135 39 138 67Q141 105 106 110Q85 112 76 92Q53 103 40 84Q29 62 51 51Q72 43 76 23" fill={fill('rose')} stroke="#bd927b" strokeWidth="2"/><path d="M60 85Q46 69 65 66Q87 62 88 82Q93 101 117 87" fill="none" stroke="#f3d2b3" strokeWidth="3"/></g>;
 const bone=<g transform="rotate(-26 90 66)"><path d="M76 39Q49 13 68 12Q83 7 90 21Q103 7 116 15Q130 31 104 42L104 90Q130 101 116 116Q101 123 90 109Q77 123 64 114Q50 98 76 89Z" fill={fill('sand')} stroke="#bcaa93"/></g>;
 const eye=<g><path d="M20 66Q90 5 160 66Q90 127 20 66Z" fill="#faf5e7" stroke="#9b8e7a" strokeWidth="2"/><circle cx="90" cy="66" r="28" fill={fill('sage')}/><circle cx="90" cy="66" r="13" fill="#34473e"/><circle cx="82" cy="57" r="5" fill="#fff9ea"/></g>;
 const cells=<g>{[[57,42,25],[115,44,20],[88,93,25]].map(([x,y,r],i)=><g key={i}><circle cx={x} cy={y} r={r} fill={fill('sage')} stroke="#91a18c"/><circle cx={x+3} cy={y-2} r={r*.35} fill="#728e72"/><circle cx={x-8} cy={y+7} r="4" fill="#e2e8d8"/></g>)}</g>;
 const child=<g><path d="M59 72Q45 85 47 110L65 116L75 99L81 125H99L105 99L115 116L133 110Q135 85 121 72Q90 60 59 72Z" fill={fill('sage')}/><path d="M66 25Q79 9 99 13Q120 18 120 41L118 53Q111 69 91 70Q71 70 62 52L60 40Z" fill={fill('sand')}/><path d="M61 39Q52 17 77 11Q104 3 118 21L120 36Q104 26 97 20Q77 36 61 39Z" fill="#77614f"/><circle cx="79" cy="43" r="2" fill="#574c40"/><circle cx="102" cy="43" r="2" fill="#574c40"/><path d="M84 55Q90 59 97 54" stroke="#9a7262" fill="none" strokeWidth="1.8" strokeLinecap="round"/><path d="M77 72Q90 84 103 72" fill="none" stroke="#dce8d3" strokeWidth="3"/></g>;
 const microbe=<g>{[[49,39,-30,1],[119,41,28,.84],[85,92,8,1.05]].map(([x,y,a,s],i)=><g key={i} transform={'translate('+x+' '+y+') rotate('+a+') scale('+s+')'}><g stroke="#748b68" strokeWidth="1.6" strokeLinecap="round">{Array.from({length:12},(_,j)=>{const t=j*Math.PI/6;return <path key={j} d={'M'+(26*Math.cos(t))+' '+(14*Math.sin(t))+'L'+(32*Math.cos(t))+' '+(20*Math.sin(t))}/>})}</g><rect x="-28" y="-15" width="56" height="30" rx="15" fill={fill('sage')} stroke="#829578"/><path d="M-16 -3Q-5 -11 4 -2T18 0" fill="none" stroke="#536f56" strokeWidth="2" strokeLinecap="round"/><g fill="#dfebd3"><circle cx="-12" cy="5" r="2"/><circle cx="10" cy="-6" r="2.5"/><circle cx="15" cy="6" r="1.7"/></g></g>)}</g>;
 const abstract=<g fill="none" stroke="#7c9874" strokeWidth="1.6"><path d="M40 48L90 25L139 48L139 92L90 114L40 92Z M40 48L90 70L139 48M90 70V114M40 92L139 48M90 25V70"/>{[[40,48],[90,25],[139,48],[139,92],[90,114],[40,92],[90,70]].map(([x,y],i)=><circle key={i} cx={x} cy={y} r={i===6?12:7} fill={fill(i===6?'rose':'sage')}/>)}</g>;
 const focus=(x:number,y:number)=><g><circle cx={x} cy={y} r="19" fill="#bb7459" opacity=".23"/><circle cx={x} cy={y} r="11" fill="none" stroke="#a56e58" strokeWidth="2"/></g>;
 let art=abstract;
 if(axis==='presentations'){
  art=<g>{person}{/headache|dizz|confus|vision|seizure/.test(name)?focus(90,25):/chest|breath|cough|palpitat|wheeze/.test(name)?focus(90,77):/abdom|vomit|diarr|constipat/.test(name)?focus(90,105):/limb|joint|weakness|swelling/.test(name)?focus(50,94):null}{/chest pain/.test(name)&&<path d="M126 116Q116 91 91 80" fill="none" stroke="#d8baa2" strokeWidth="14" strokeLinecap="round"/>}</g>;
 }else if(/cardio|coronary|infarct|atrial|heart|aort|angina/.test(name))art=heart;
 else if(/respir|asthma|lung|pneum|bronch|pulmon|copd/.test(name))art=lungs;
 else if(/neuro|stroke|epilep|parkinson|mening|headache|dement/.test(name))art=brain;
 else if(/haemat|anaemia|anemia|leukaem|coagul|thrombocyt/.test(name))art=blood;
 else if(/renal|kidney|nephr|urinar|urolog/.test(name))art=kidney;
 else if(/endocr|thyroid|diabet|adrenal/.test(name))art=thyroid;
 else if(/gastro|bowel|stomach|digest|hepat|abdom|colit/.test(name))art=stomach;
 else if(/musculo|ortho|rheum|fract|arthrit|bone/.test(name))art=bone;
 else if(/ophthal|eye|retin|glaucoma|cataract/.test(name))art=eye;
 else if(/infect|microb|sepsis/.test(name))art=microbe;
 else if(/immun|dermat|cell/.test(name))art=cells;
 else if(/child|paed/.test(name))art=child;
 else if(/psychiatr|mental|depress|obstet|gynae|pregnan|general|elder|ageing|palliat/.test(name))art=person;
 return <svg className="se-tile-art" viewBox="0 0 180 132" aria-hidden="true" focusable="false"><defs>{[['rose','#e9b7a2','#956657'],['sage','#c8d5b9','#648368'],['sand','#f1dfc9','#aa8c7b']].map(([s,a,b])=><radialGradient key={s} id={id(s)} cx="29%" cy="19%" r="91%"><stop stopColor={a}/><stop offset=".34" stopColor={a}/><stop offset="1" stopColor={b}/></radialGradient>)}</defs><ellipse cx="90" cy="67" rx="65" ry="55" fill="#fffdf5" opacity=".22"/><ellipse cx="90" cy="122" rx="42" ry="4" fill="#58664c" opacity=".09"/>{art}</svg>;
}

import { useEffect, useRef, useState } from 'react';
import { Pause, Play, ArrowDownRight } from 'lucide-react';

type V = [number, number, number];
const sub = (a: V,b: V): V => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross = (a: V,b: V): V => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = (a: V): V => { const n=Math.hypot(...a)||1;return [a[0]/n,a[1]/n,a[2]/n]; };
const dot = (a: V,b: V) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
// Only this uncompressed, provenance-pinned GLB is supported. Do not invent anatomy on failure.
type Accessor={bufferView:number;byteOffset?:number;componentType:number;count:number;type:string;sparse?:unknown};
type BufferView={buffer:number;byteOffset?:number;byteLength:number;byteStride?:number};
type AnatomyGLB={accessors:Accessor[];bufferViews:BufferView[];meshes:Array<{name:string;primitives:Array<{mode?:number;attributes:{POSITION:number;NORMAL:number};indices:number}>}>;nodes:Array<{name:string;mesh:number;matrix?:number[];translation?:number[];rotation?:number[];scale?:number[]}>;extensionsRequired?:string[]};
const expectedNames=['right-atrium','left-atrium','ventricular-wall','right-ventricle','left-ventricle','ascending-aorta','aortic-arch','pulmonary-trunk','superior-vena-cava','left-coronary','right-coronary'];
function anatomicalMeshes(buffer:ArrayBuffer){
  const dv=new DataView(buffer);
  if(buffer.byteLength!==2524400||dv.getUint32(0,true)!==0x46546c67||dv.getUint32(4,true)!==2||dv.getUint32(8,true)!==buffer.byteLength)throw Error('Unexpected model');
  const jsonLength=dv.getUint32(12,true),bin=20+jsonLength;
  if(dv.getUint32(16,true)!==0x4e4f534a||dv.getUint32(bin+4,true)!==0x004e4942||bin+8+dv.getUint32(bin,true)!==buffer.byteLength)throw Error('Invalid model chunks');
  const j:AnatomyGLB=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonLength)));
  if(j.extensionsRequired?.length||j.nodes.length!==expectedNames.length||expectedNames.some(n=>!j.nodes.some(x=>x.name===n)))throw Error('Unexpected model structure');
  function read(index:number,at:number,component=0){
    const a=j.accessors[index],v=j.bufferViews[a.bufferView],bytes=a.componentType===5123?2:4,components=a.type==='VEC3'?3:1;
    if(!a||!v||v.buffer!==0||a.sparse||at<0||at>=a.count||component>=components||![5123,5125,5126].includes(a.componentType))throw Error('Unsupported accessor');
    const stride=v.byteStride||bytes*components,offset=(a.byteOffset||0)+at*stride+component*bytes;
    if(offset<0||offset+bytes>v.byteLength)throw Error('Model bounds');
    const p=bin+8+(v.byteOffset||0)+offset;
    return a.componentType===5126?dv.getFloat32(p,true):a.componentType===5123?dv.getUint16(p,true):dv.getUint32(p,true);
  }
  return j.nodes.filter(n=>!['right-ventricle','left-ventricle'].includes(n.name)).map(n=>{
    // Cavity surfaces are spaces, not tissue; keep them out of this exterior-only view.
    if(n.matrix||n.translation||n.rotation||n.scale)throw Error('Unexpected model transform');
    const m=j.meshes[n.mesh];if(m.name!==n.name||m.primitives.length!==1)throw Error('Unexpected mesh mapping');
    const p=m.primitives[0],pos=j.accessors[p.attributes.POSITION],normal=j.accessors[p.attributes.NORMAL],ix=j.accessors[p.indices];
    if(p.mode!==4||pos.type!=='VEC3'||normal.type!=='VEC3'||pos.componentType!==5126||normal.componentType!==5126||pos.count!==normal.count||ix.type!=='SCALAR'||![5123,5125].includes(ix.componentType)||ix.count%3)throw Error('Unexpected triangles');
    const data=new Float32Array(ix.count*6);
    for(let i=0;i<ix.count;i++){
      const v=read(p.indices,i);
      for(let k=0;k<3;k++){data[i*6+k]=read(p.attributes.POSITION,v,k);data[i*6+3+k]=read(p.attributes.NORMAL,v,k);}
    }
    if(!data.every(Number.isFinite))throw Error('Nonfinite model data');
    const color:V=n.name.includes('coronary')?[.80,.47,.29]:n.name.includes('aorta')?[.73,.29,.24]:['pulmonary-trunk','superior-vena-cava'].includes(n.name)?[.33,.47,.56]:[.68,.34,.29];
    return {data,color,metal:0};
  });
}
function camera(eye:V,at:V){
  const z=unit(sub(eye,at)),x=unit(cross([0,1,0],z)),y=cross(z,x);
  return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);
}
function projection(a:number){const f=1/Math.tan(Math.PI/7),n=.1,z=100;return new Float32Array([f/a,0,0,0,0,f,0,0,0,0,(z+n)/(n-z),-1,0,0,2*z*n/(n-z),0]);}
function mountSculpture(canvas: HTMLCanvasElement, model:ArrayBuffer, shouldMove:()=>boolean, onFailure:()=>void) {
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false});
  if(!gl){onFailure();return ()=>{};}
  const g=gl;
  let raf=0,disposed=false,visible=true,dirty=true,clock=0,last=0;
  const buffers:WebGLBuffer[]=[],shaders:WebGLShader[]=[];
  const program=g.createProgram();
  if(!program){onFailure();return ()=>{};}
  const shader=(type:number,src:string)=>{
    const s=g.createShader(type);if(!s)throw Error('Shader unavailable');
    shaders.push(s);g.shaderSource(s,src);g.compileShader(s);
    if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error('Shader compilation');
    return s;
  };
  const cleanup=()=>{disposed=true;cancelAnimationFrame(raf);buffers.forEach(b=>g.deleteBuffer(b));shaders.forEach(s=>g.deleteShader(s));g.deleteProgram(program);};
  try{
    g.attachShader(program,shader(g.VERTEX_SHADER,'attribute vec3 p,n; uniform mat4 P,V; varying vec3 N,W; void main(){N=n;W=p;gl_Position=P*V*vec4(p,1.);}'));
    g.attachShader(program,shader(g.FRAGMENT_SHADER,'precision mediump float; varying vec3 N,W; uniform vec3 c,eye; uniform float metal; void main(){vec3 n=normalize(N);vec3 v=normalize(eye-W);vec3 l=normalize(vec3(-.7,1.4,1.6));float d=abs(dot(n,l));float spec=pow(max(dot(reflect(-l,n),v),0.),metal>.5?28.:12.);float rim=pow(1.-abs(dot(n,v)),2.);vec3 col=c*(.30+.65*d)+vec3(.93,.76,.55)*spec*(.16+metal*.32)+vec3(.21,.13,.08)*rim;gl_FragColor=vec4(col,1.);}'));
    g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error('WebGL link');
    g.useProgram(program);g.enable(g.DEPTH_TEST);
    const ap=g.getAttribLocation(program,'p'),an=g.getAttribLocation(program,'n');
    g.enableVertexAttribArray(ap);g.enableVertexAttribArray(an);
    const P=g.getUniformLocation(program,'P'),Vloc=g.getUniformLocation(program,'V'),C=g.getUniformLocation(program,'c'),E=g.getUniformLocation(program,'eye'),M=g.getUniformLocation(program,'metal');
    const mesh=(data:Float32Array,color:V,metal=0)=>{
      const b=g.createBuffer();if(!b)throw Error('Buffer unavailable');buffers.push(b);
      g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,data,g.STATIC_DRAW);
      return {b,count:data.length/6,color,metal};
    };
    const meshes=anatomicalMeshes(model).map(m=>mesh(m.data,m.color,m.metal));
    function render(now:number) {
      if(disposed)return;
      const dt=last?Math.min(.05,(now-last)/1000):0;last=now;
      if(visible&&!document.hidden){
        const ratio=Math.min(window.devicePixelRatio||1,1.45);
        const w=Math.round(canvas.clientWidth*ratio),h=Math.round(canvas.clientHeight*ratio);
        if(w&&h&&(dirty||shouldMove()||canvas.width!==w||canvas.height!==h)){
          if(shouldMove())clock+=dt;
          if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
          g.viewport(0,0,w,h);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
          const yaw=.28+clock*.16,aspect=w/h,r=Math.max(6.5,5.5/aspect),eye:V=[r*Math.sin(yaw),.6,r*Math.cos(yaw)];
          g.uniformMatrix4fv(P,false,projection(aspect));g.uniformMatrix4fv(Vloc,false,camera(eye,[0,.18,0]));g.uniform3fv(E,eye);
          meshes.forEach(m=>{g.bindBuffer(g.ARRAY_BUFFER,m.b);g.vertexAttribPointer(ap,3,g.FLOAT,false,24,0);g.vertexAttribPointer(an,3,g.FLOAT,false,24,12);g.uniform3fv(C,m.color);g.uniform1f(M,m.metal);g.drawArrays(g.TRIANGLES,0,m.count);});
          dirty=false;
        }
      }
      raf=requestAnimationFrame(render);
    }
    const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??true;dirty=true;}):null;
    observer?.observe(canvas);
    const lost=(e:Event)=>{e.preventDefault();cancelAnimationFrame(raf);onFailure();};
    canvas.addEventListener('webglcontextlost',lost);raf=requestAnimationFrame(render);
    return ()=>{observer?.disconnect();canvas.removeEventListener('webglcontextlost',lost);cleanup();};
  }catch{cleanup();onFailure();return ()=>{};}
}

export function ClinicalSculpture({ total, headline, onExplore }: { total:number; headline:string; onExplore:()=>void }) {
  const canvas=useRef<HTMLCanvasElement>(null),moving=useRef(true);
  const [paused,setPaused]=useState(()=>typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [fallback,setFallback]=useState(false);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{moving.current=!paused;},[paused]);
  useEffect(()=>{
    const mq=window.matchMedia('(prefers-reduced-motion: reduce)');
    const change=()=>setPaused(mq.matches);mq.addEventListener?.('change',change);
    return ()=>mq.removeEventListener?.('change',change);
  },[]);
  useEffect(()=>{
    const controller=new AbortController();let cleanup:(()=>void)|undefined;
    const fail=()=>{if(!controller.signal.aborted){setFallback(true);setLoading(false);}};
    fetch('/anatomy/heart-bodyparts3d.glb',{signal:controller.signal,credentials:'same-origin'})
      .then(res=>{if(!res.ok)throw Error('Anatomical asset unavailable');return res.arrayBuffer();})
      .then(async buffer=>{
        if(controller.signal.aborted)return;
        const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),n=>n.toString(16).padStart(2,'0')).join('');
        if(hash!=='b80a727d022a4ab07ccfcf15caccc228eaccb6d69ec0e72923324946ac35a946')throw Error('Model checksum mismatch');
        if(controller.signal.aborted||!canvas.current)return;
        cleanup=mountSculpture(canvas.current,buffer,()=>moving.current,fail);setLoading(false);
      }).catch(fail);
    return ()=>{controller.abort();cleanup?.();};
  },[]);
  return <section className="se-visual-hero" aria-labelledby="studyedit-home-heading">
    <div className="se-visual-top"><span>UKMLA AKT / THE LEARNING ATLAS</span><button type="button" onClick={()=>setPaused(v=>!v)} aria-pressed={paused} aria-label={paused?'Play sculpture motion':'Pause sculpture motion'}>{paused?<Play size={15}/>:<Pause size={15}/>}</button></div>
    <div className="se-sculpture-space" aria-hidden="true">
      <div className="se-sculpture-halo"/>
      <canvas ref={canvas} className={fallback||loading?'se-sculpture-hidden':''}/>
      {(loading||fallback)&&<svg viewBox="0 0 300 260" className="se-sculpture-fallback"><g fill="none" stroke="#b7ab8b" opacity=".65"><ellipse cx="150" cy="130" rx="110" ry="63" transform="rotate(35 150 130)"/><ellipse cx="150" cy="130" rx="110" ry="63" transform="rotate(-35 150 130)"/><ellipse cx="150" cy="130" rx="110" ry="63" transform="rotate(90 150 130)"/></g><circle cx="150" cy="130" r="22" fill="#b7ab8b" opacity=".5"/></svg>}
      <span className="se-art-index">{loading?'LOADING REFERENCE MODEL':fallback?'ABSTRACT LEARNING MOTIF':'FIG. 01 / BODY PARTS 3D'}</span>
    </div>
    <div className="se-visual-copy">
      
      <h1 id="studyedit-home-heading">{headline === 'All of medicine. Mapped to you.' ? <>All of medicine.<em>Mapped to you.</em></> : headline}</h1>
      <p>Every concept connected. Every learning experience personalised.</p>
      <button type="button" onClick={onExplore} className="se-visual-explore"><span><strong>{total?total.toLocaleString('en-GB'):'Explore'}</strong><small>{total?'UKMLA concepts to explore':'the curriculum'}</small></span><ArrowDownRight size={21} aria-hidden="true"/></button>
    </div>
    <details className="se-anatomy-credit"><summary>About this anatomical model</summary><a href="/anatomy/heart-attribution.txt" target="_blank" rel="noreferrer">BodyParts3D · CC BY 4.0 · model credits</a><span> Reference geometry · independent clinical review pending.</span></details>
  </section>;
}

export function CurriculumConstellation({items,onSelect}:{items:Array<{id:string;count:number;covered:number}>;onSelect:(id:string)=>void}){
  if(!items.length)return null;
  const top=items.slice(0,6),total=top.reduce((s,x)=>s+x.count,0);
  return <div className="se-constellation" aria-label="Largest specialties in your curriculum">
    <div className="se-constellation-head"><span>THE CURRICULUM / AT A GLANCE</span><span>Explore a specialty ↘</span></div>
    <div className="se-constellation-grid">
      {top.map((x,i)=>{
        const pct=x.count?Math.round(x.covered/x.count*100):0;
        const label=x.id.replace(/[-_]/g,' ').replace(/\b\w/g,s=>s.toUpperCase());
        return <button type="button" key={x.id} className="se-constellation-node" onClick={()=>onSelect(x.id)} aria-label={label+', '+x.count+' concepts, '+pct+' percent encountered'}>
          <span className="se-node-orbit" aria-hidden="true" style={{width:Math.round(44+50*Math.sqrt(x.count/Math.max(1,total)))+'px',height:Math.round(44+50*Math.sqrt(x.count/Math.max(1,total)))+'px',backgroundColor:['#ad8174','#87917c','#bb9c6e','#8d8798','#9b9a78','#c39380'][i]}}><span>{pct}%</span></span>
          <span className="se-node-label">{label}</span><small>{x.count.toLocaleString('en-GB')}</small>
        </button>
      })}
    </div>
    <p>Sphere size reflects concept count. The percentage is encountered, not exam readiness.</p>
  </div>;
}

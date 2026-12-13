import { useEffect, useRef, useState } from 'react';
import { Pause, Play, ArrowDownRight } from 'lucide-react';

type V = [number, number, number];
const TAU = Math.PI * 2;
const sub = (a: V,b: V): V => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross = (a: V,b: V): V => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = (a: V): V => { const n=Math.hypot(...a)||1;return [a[0]/n,a[1]/n,a[2]/n]; };
const dot = (a: V,b: V) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function surface(fn:(u:number,v:number)=>V,nu=72,nv=40) {
  const data:number[]=[];
  const vertex=(u:number,v:number)=>{
    const p=fn(u,v),n=unit(cross(sub(fn(u+.0001,v),fn(u-.0001,v)),sub(fn(u,v+.0001),fn(u,v-.0001))));
    return [...p,...n];
  };
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
    const a=i/nu,b=(i+1)/nu,c=j/nv,d=(j+1)/nv;
    data.push(...vertex(a,c),...vertex(b,c),...vertex(a,d),...vertex(a,d),...vertex(b,c),...vertex(b,d));
  }
  return new Float32Array(data);
}
function heart(u:number,v:number):V {
  const a=TAU*u,p=Math.PI*v,k=Math.sin(p);
  return [16*Math.sin(a)**3/17*k*1.5,(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))/17*k*1.5,Math.cos(p)*.82];
}
function tube(fn:(t:number)=>V,r:number){
  return surface((u,v)=>{
    const p=fn(u),d=unit(sub(fn(u+.0001),fn(u-.0001)));
    const n=unit(cross(d,Math.abs(d[2])>.9?[0,1,0]:[0,0,1])),b=cross(d,n),a=v*TAU;
    return [p[0]+r*(n[0]*Math.cos(a)+b[0]*Math.sin(a)),p[1]+r*(n[1]*Math.cos(a)+b[1]*Math.sin(a)),p[2]+r*(n[2]*Math.cos(a)+b[2]*Math.sin(a))];
  },64,12);
}
function bezier(a:V,b:V,c:V,d:V){return (t:number):V=>a.map((x,i)=>(1-t)**3*x+3*(1-t)**2*t*b[i]+3*(1-t)*t*t*c[i]+t**3*d[i]) as V;}
function camera(eye:V,at:V){
  const z=unit(sub(eye,at)),x=unit(cross([0,1,0],z)),y=cross(z,x);
  return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);
}
function projection(a:number){const f=1/Math.tan(Math.PI/7),n=.1,z=100;return new Float32Array([f/a,0,0,0,0,f,0,0,0,0,(z+n)/(n-z),-1,0,0,2*z*n/(n-z),0]);}
function mountSculpture(canvas: HTMLCanvasElement, shouldMove:()=>boolean, onFailure:()=>void) {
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
    const brass:V=[.72,.53,.32], clay:V=[.68,.34,.29];
    const meshes=[mesh(surface(heart),clay)];
    const vessels:[V,V,V,V,number][]=[
      [[-.28,.85,.19],[-.75,1.8,.12],[.75,2.5,-.2],[.87,1.32,-.4],.15],
      [[.32,.95,-.12],[.62,1.5,-.2],[1.12,1.9,-.5],[1.37,1.55,-.5],.11],
      [[-.32,.81,.69],[-.95,.4,.83],[.68,-.2,.79],[.12,-1.0,.45],.037],
      [[-.43,.39,.77],[-.93,.08,.72],[-.9,-.35,.61],[-.4,-.65,.48],.023],
      [[.13,.18,.86],[.62,.29,.82],[.94,.02,.67],[.82,-.36,.53],.023]
    ];
    vessels.forEach(([a,b,c,d,r])=>meshes.push(mesh(tube(bezier(a,b,c,d),r),brass,1)));
    // Orbiting filaments are a design motif, not anatomical vessels or prerequisite edges.
    for(let k=0;k<3;k++){
      const angle=k*.85;
      meshes.push(mesh(tube(t=>{const a=TAU*t,x=2.0*Math.cos(a),y=1.72*Math.sin(a);return [x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle),.57*Math.sin(a*2+k)];},.012),[.48,.49,.36],1));
    }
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
  useEffect(()=>{moving.current=!paused;},[paused]);
  useEffect(()=>{
    const mq=window.matchMedia('(prefers-reduced-motion: reduce)');
    const change=()=>setPaused(mq.matches);mq.addEventListener?.('change',change);
    return ()=>mq.removeEventListener?.('change',change);
  },[]);
  useEffect(()=>canvas.current?mountSculpture(canvas.current,()=>moving.current,()=>setFallback(true)):undefined,[]);
  return <section className="se-visual-hero" aria-labelledby="studyedit-home-heading">
    <div className="se-visual-top"><span>UKMLA AKT / THE LEARNING ATLAS</span><button type="button" onClick={()=>setPaused(v=>!v)} aria-pressed={paused} aria-label={paused?'Play sculpture motion':'Pause sculpture motion'}>{paused?<Play size={15}/>:<Pause size={15}/>}</button></div>
    <div className="se-sculpture-space" aria-hidden="true">
      <div className="se-sculpture-halo"/>
      <canvas ref={canvas} className={fallback?'se-sculpture-hidden':''}/>
      {fallback&&<svg viewBox="0 0 300 260" className="se-sculpture-fallback"><defs><radialGradient id="se-heart-color" cx=".32" cy=".25" r=".82"><stop stopColor="#e4a08a"/><stop offset="1" stopColor="#6e312e"/></radialGradient></defs><g fill="none" stroke="#a58e62" opacity=".55"><ellipse cx="150" cy="130" rx="116" ry="72" transform="rotate(35 150 130)"/><ellipse cx="150" cy="130" rx="116" ry="72" transform="rotate(-35 150 130)"/><ellipse cx="150" cy="130" rx="110" ry="75" transform="rotate(88 150 130)"/></g><path d="M145 87 C110 30 153 10 180 47 L188 85" fill="none" stroke="#c6a679" strokeWidth="12" strokeLinecap="round"/><path d="M150 224 C111 193 56 147 61 100 C65 62 111 52 150 91 C186 52 232 62 240 103 C250 151 187 198 150 224Z" fill="url(#se-heart-color)"/><path d="M147 91 C110 124 193 151 150 211 M125 128 Q91 140 106 166" stroke="#c6a679" strokeWidth="4" fill="none" strokeLinecap="round"/></svg>}
      <span className="se-art-index">FIG. 01 / CLINICAL SCULPTURE</span>
    </div>
    <div className="se-visual-copy">
      <span className="se-visual-kicker">A different way to learn medicine.</span>
      <h1 id="studyedit-home-heading">{headline}</h1>
      <p>Connect clinical concepts. Understand your mistakes. Know what to learn next.</p>
      <button type="button" onClick={onExplore} className="se-visual-explore"><span><strong>{total?total.toLocaleString('en-GB'):'Explore'}</strong><small>{total?'learning concepts':'the curriculum'}</small></span><ArrowDownRight size={21} aria-hidden="true"/></button>
    </div>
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

// Relay only to the existing invitation-protected teacher lab. No provider secret is exposed.
export default async (req) => {
  const json=(body,status)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  if(req.method!=='POST')return json({error:'Method not allowed'},405);
  const origin=req.headers.get('origin');
  if(!origin||origin!==new URL(req.url).origin)return json({error:'Same-origin requests only'},403);
  if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Invalid content type'},415);
  try{
    const raw=await req.text();
    if(raw.length>100000)return json({error:'Request too large'},413);
    const body=JSON.parse(raw);
    if(typeof body.sdp!=='string'||!body.sdp.startsWith('v=0')||typeof body.invitation!=='string'||!/^[A-Za-z0-9_-]{32,100}$/.test(body.invitation))return json({error:'Invalid invitation or connection request'},400);
    const result=await fetch('https://study-edit-teacher-lab.vercel.app/api/session',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://study-edit-teacher-lab.vercel.app'},body:JSON.stringify({sdp:body.sdp,invitation:body.invitation}),redirect:'error',signal:AbortSignal.timeout(24000)});
    const reply=await result.json();
    if(!result.ok)return json({error:'Voice session could not start. Check your invitation.'},result.status>=400&&result.status<500?result.status:502);
    if(typeof reply.sdp!=='string')return json({error:'Invalid voice session response'},502);
    return json({sdp:reply.sdp},200);
  }catch{return json({error:'Voice service unavailable'},502)}
};

import {NodeIO} from '@gltf-transform/core';import {KHRONOS_EXTENSIONS} from '@gltf-transform/extensions';
const io=new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);
const [,,f,K]=process.argv; const k=+K; const doc=await io.read(f);
// glTF is Y-up, face toward +Z. Neck axis: x=0, z=-AXY (Blender y=AXY)
const AZ=Number(process.env.NECK_AXIS_Z??-0.0093);
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
const skip=new Set(['Ringlets','Profile','MC_HeadHair','Hands','LowTops','thread',...(process.env.SKIPHEAD?['MC_HeadSkin']:[])]);
const done=new Set(); let n=0;
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { if (m.getName()==='Base') continue;
  const mat=p.getMaterial()?.getName()||''; if (skip.has(mat)) continue;
  const a=p.getAttribute('POSITION'); if(done.has(a)) continue; done.add(a);
  const isHead=mat==='MC_HeadSkin'; const v=[0,0,0];
  for (let i=0;i<a.getCount();i++){ a.getElement(i,v); const [x,y,z]=v;
    if (y<1.42||y>1.64) continue;
    const r=Math.hypot(x,z-AZ);
    // full growth on the neck column; fades out under the jaw and toward the shoulders
    let w=ss(1.42,1.47,y)*(1-ss(1.575,1.67,y))*(1-ss(0.10,0.14,r));
    if (isHead) w*=1-ss(AZ+0.035,AZ+0.075,z)*ss(1.565,1.595,y);   // chin and jaw underside: fade out
    if (w<=0) continue;
    const s=1+(k-1)*w; a.setElement(i,[x*s,y,AZ+(z-AZ)*s]); n++; }
}
await io.write(f,doc); console.log('moved',n);

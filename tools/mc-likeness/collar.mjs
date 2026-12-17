// Pull the tee collar in to hug the new neck (only shrinks, never grows).
import {NodeIO} from '@gltf-transform/core';import {KHRONOS_EXTENSIONS} from '@gltf-transform/extensions';
const io=new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);
const [,,f,GAP]=process.argv; const gap=+(GAP||0.004); const doc=await io.read(f);
const AZ=-0.0093, NB=48, ZB=[1.44,1.54], NZ=20;
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
const R=new Float32Array(NB*NZ).fill(0); const v=[0,0,0];
const prims=[]; for(const m of doc.getRoot().listMeshes()) for(const p of m.listPrimitives()) prims.push([m.getName(),p]);
const bin=(x,z,y)=>{const a=Math.atan2(x,z-AZ); const ia=Math.floor((a+Math.PI)/(2*Math.PI)*NB)%NB; const iz=Math.floor((y-ZB[0])/(ZB[1]-ZB[0])*NZ); return iz<0||iz>=NZ?-1:iz*NB+ia};
for(const [n,p] of prims) if(p.getMaterial()?.getName()==='MC_HeadSkin'){const a=p.getAttribute('POSITION');for(let i=0;i<a.getCount();i++){a.getElement(i,v);const b=bin(v[0],v[2],v[1]);if(b>=0)R[b]=Math.max(R[b],Math.hypot(v[0],v[2]-AZ));}}
const done=new Set(); let moved=0;
for(const [n,p] of prims){ if(n!=='Crewneck') continue; const a=p.getAttribute('POSITION'); if(done.has(a))continue; done.add(a);
  for(let i=0;i<a.getCount();i++){a.getElement(i,v); const [x,y,z]=v; if(y<1.46) continue; const b=bin(x,z,y); if(b<0||!R[b]) continue;
    const r=Math.hypot(x,z-AZ), want=R[b]+gap; if(r<=want||r-want>0.04) continue;
    if(Math.abs(Math.atan2(x,z-AZ))<0.9) continue;   // front neckline stays open
    const w=ss(1.46,1.49,y); const nr=r+(want-r)*w; const k=nr/r; a.setElement(i,[x*k,y,AZ+(z-AZ)*k]); moved++; } }
// drop the old body's neck stub hidden under the new neck (it pokes through at the back)
let cut=0;
for(const [n,p] of prims){ if(n!=='Base') continue; const a=p.getAttribute('POSITION'), I=p.getIndices(); const idx=I.getArray(); const out=[];
  for(let t=0;t<idx.length;t+=3){ let hi=true;
    for(let k=0;k<3;k++){a.getElement(idx[t+k],v); if(!(v[1]>1.465 && Math.hypot(v[0],v[2]-AZ)<0.085)) hi=false;}
    if(hi){cut++;continue} out.push(idx[t],idx[t+1],idx[t+2]); }
  I.setArray(new (idx.constructor)(out)); }
await io.write(f,doc); console.log('collar moved',moved,'stub tris cut',cut);

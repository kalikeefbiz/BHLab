import {NodeIO} from '@gltf-transform/core';
const [,,inp,out,scalpMM,tailK]=process.argv;
const io=new NodeIO(); const doc=await io.read(inp);
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
const done=new Set();
for (const m of doc.getRoot().listMeshes()) if (m.getName()==='Curls') for (const p of m.listPrimitives()) {
 const a=p.getAttribute('POSITION'); if(done.has(a))continue; done.add(a);
 const v=[0,0,0];
 for(let i=0;i<a.getCount();i++){a.getElement(i,v);
  let [x,y,z]=v;
  // scalp lift: radial from skull centre, fades in above the ears, less at the front hairline
  const c=[0,1.70,-0.01]; let d=[x-c[0],y-c[1],z-c[2]]; const L=Math.hypot(...d)||1;
  const lift=scalpMM/1000*ss(1.60,1.69,y)*(1-0.6*ss(0.03,0.08,z));
  x+=d[0]/L*lift; y+=d[1]/L*lift; z+=d[2]/L*lift;
  // ponytail: spread around its own axis, more toward the tip
  const tail=ss(0.10,0.13,-z)*ss(0,0.06,1.69-y);
  const k=1+(tailK-1)*tail*ss(0,0.2,1.69-y)*1.0;
  x*=k; z=-0.15+(z+0.15)*(1+(k-1)*0.7);
  a.setElement(i,[x,y,z]);
 }
}
await io.write(out,doc);

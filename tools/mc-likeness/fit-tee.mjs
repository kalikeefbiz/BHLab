// fit-tee.mjs <character.glb>
// Last step for a body whose plain tee is seen (jacket off), above all the heavy H01 body:
// 1. The tee is painted from a photo projected on the body. H01 is wider than the man in the photo, so the
//    sides of his shirt land on the photo's grey backdrop. The backdrop round the figure takes the colour of
//    the nearest shirt or skin instead (tee-backdrop.py).
// 2. Arm skin well inside the sleeves can never be seen, but swells through the cloth when the arm is
//    raised. Those triangles are removed; the arm keeps INSIDE metres of skin above the sleeve's hem.
// Safe to run again: a second run finds nothing more to do.
import {NodeIO} from '@gltf-transform/core';import {KHRONOS_EXTENSIONS} from '@gltf-transform/extensions'
import fs from 'fs';import {execFileSync} from 'child_process';import path from 'path';import os from 'os'
const file=process.argv[2], INSIDE=0.035, here=path.dirname(new URL(import.meta.url).pathname)
const io=new NodeIO().registerExtensions(KHRONOS_EXTENSIONS); const doc=await io.read(file); const root=doc.getRoot()
const prims=(mesh,mat)=>root.listMeshes().filter(m=>m.getName()===mesh).flatMap(m=>m.listPrimitives()).filter(p=>p.getMaterial()?.getName()===mat)
const [tee]=prims('Crewneck','tee'), [arms]=prims('Base','tee')
if(!tee||!arms) throw new Error('needs the MC 03 Crewneck and Base meshes')

const image=tee.getMaterial().getBaseColorTexture(), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tee-'))
const a=path.join(tmp,'in.jpg'), b=path.join(tmp,'out.jpg'); fs.writeFileSync(a,image.getImage())
console.log(execFileSync('python3',['-I',path.join(here,'tee-backdrop.py'),a,b]).toString().trim())
if(fs.existsSync(b)) image.setImage(new Uint8Array(fs.readFileSync(b))).setMimeType('image/jpeg')

// the sleeve hems: open edges of the tee out on the arms
const at=(p,i)=>p.getAttribute('POSITION').getElement(i,[]), key=v=>v.map(x=>x.toFixed(4)).join()
const edges=new Map(), T=tee.getIndices().getArray()
for(let i=0;i<T.length;i+=3) for(const [x,y] of [[0,1],[1,2],[2,0]]){
  const p=at(tee,T[i+x]),q=at(tee,T[i+y]),k=[key(p),key(q)].sort().join('|'),e=edges.get(k)||{n:0,p,q}; e.n++; edges.set(k,e)}
const open=[...edges.values()].filter(e=>e.n===1).flatMap(e=>[e.p,e.q])
// The sleeve edge lies in a plane across the arm: find it per side, by the line from shoulder to hand
const hem=side=>{
  const h=open.filter(p=>p[0]*side>0.2&&p[1]>1.2); if(h.length<8) throw new Error('no sleeve hem found')
  const c=[0,1,2].map(k=>h.reduce((s,p)=>s+p[k],0)/h.length)
  const A=arms.getAttribute('POSITION'), hand=[0,0,0]; let n=0
  for(let i=0;i<A.getCount();i++){const p=at(arms,i); if(p[0]*side>c[0]*side+0.12){p.forEach((v,k)=>hand[k]+=v);n++}}
  const d=hand.map((v,k)=>v/n-c[k]), l=Math.hypot(...d); return {c,d:d.map(v=>v/l)}}
const hems={1:hem(1),[-1]:hem(-1)}
const inside=i=>{const p=at(arms,i),h=hems[p[0]<0?-1:1]; return p.reduce((s,v,k)=>s+(v-h.c[k])*h.d[k],0)<-INSIDE}
const I=arms.getIndices(), old=I.getArray(), keep=[]
for(let i=0;i<old.length;i+=3) if(![0,1,2].every(k=>inside(old[i+k]))) keep.push(old[i],old[i+1],old[i+2])
I.setArray(new old.constructor(keep))
console.log(`arm triangles under the sleeves removed: ${(old.length-keep.length)/3} of ${old.length/3}`)
await io.write(file,doc); console.log('wrote',file)

import {NodeIO} from '@gltf-transform/core';
import {mergeDocuments, prune, unpartition} from '@gltf-transform/functions';
import {KHRONOS_EXTENSIONS} from '@gltf-transform/extensions';
const [,,base,donor,out]=process.argv;
const io=new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);
const doc=await io.read(base), don=await io.read(donor);
const R=doc.getRoot();
const skin=R.listSkins()[0]; const tgtNames=skin.listJoints().map(j=>j.getName());
const dSkin=don.getRoot().listSkins()[0]; const srcNames=dSkin.listJoints().map(j=>j.getName());
const map=srcNames.map(n=>{const i=tgtNames.indexOf(n); if(i<0) throw Error('missing joint '+n); return i});
const scene=R.listScenes()[0];
const headNode=R.listNodes().find(n=>n.getMesh()?.getName()==='Head');
const parent=headNode.getParentNode()||null;
// drop old head, curls, studs
for (const n of R.listNodes()) { const m=n.getMesh(); if(m && ['Head','Curls','Studs'].includes(m.getName())) { n.dispose(); } }
const dMeshNodes=don.getRoot().listNodes().filter(n=>n.getMesh());
const before=new Set(R.listNodes());
mergeDocuments(doc,don);
const added=R.listNodes().filter(n=>!before.has(n));
const addedScenes=R.listScenes().slice(1);
for (const n of added) {
  const m=n.getMesh(); if(!m) continue;
  for (const p of m.listPrimitives()) {
    const J=p.getAttribute('JOINTS_0'), W=p.getAttribute('WEIGHTS_0');
    const jA=new Uint16Array(J.getCount()*4), wA=new Float32Array(W.getCount()*4); const j=[0,0,0,0],w=[0,0,0,0];
    for (let i=0;i<J.getCount();i++){ J.getElement(i,j); W.getElement(i,w);
      const pr=[0,1,2,3].map(k=>[map[j[k]],w[k]]).sort((a,b)=>b[1]-a[1]); const t=pr.reduce((s,x)=>s+x[1],0)||1;
      pr.forEach((x,k)=>{jA[i*4+k]=x[1]>0?x[0]:0; wA[i*4+k]=x[1]/t}); }
    J.setArray(jA).setType('VEC4'); W.setArray(wA);
    if (J.getComponentType && J.getComponentType()!==5123) {}
  }
  n.setSkin(skin);
  n.setMatrix([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  if (m.getName()==='Head') m.setName('Neck');
  (parent||scene).addChild(n);
}
for (const s of addedScenes) s.dispose();
for (const n of added) if(!n.getMesh()) n.dispose();
for (const s of R.listSkins()) if (s!==skin) s.dispose();
await doc.transform(prune(),unpartition());
await io.write(out,doc);
console.log(R.listMeshes().map(m=>m.getName()).join(' '));

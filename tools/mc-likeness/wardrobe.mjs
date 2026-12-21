// wardrobe.mjs <character.json> <in.glb> <out.glb>
// Recolours MC 03's three garment images (front, back, tee) with wardrobe.py and gives the chain
// its own metal colour. Garments and their weights are untouched.
import {NodeIO} from '@gltf-transform/core';import {KHRONOS_EXTENSIONS} from '@gltf-transform/extensions'
import fs from 'fs';import {execFileSync} from 'child_process';import path from 'path';import os from 'os'
const [cfgPath,inp,out]=process.argv.slice(2); const cfg=JSON.parse(fs.readFileSync(cfgPath)).WARDROBE||{}
const here=path.dirname(new URL(import.meta.url).pathname), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'wd-'))
const io=new NodeIO().registerExtensions(KHRONOS_EXTENSIONS); const doc=await io.read(inp); const root=doc.getRoot()
const done=new Set()
for(const view of ['front','back','tee']){
  const m=root.listMaterials().find(m=>m.getName()===view); const t=m?.getBaseColorTexture()
  if(!t||done.has(t)) continue; done.add(t)
  const a=path.join(tmp,view+'.jpg'),b=path.join(tmp,view+'-out.jpg'); fs.writeFileSync(a,t.getImage())
  console.log(execFileSync('python3',[path.join(here,'wardrobe.py'),cfgPath,view,a,b]).toString().trim())
  t.setImage(new Uint8Array(fs.readFileSync(b))).setMimeType('image/jpeg')
}
if(cfg.gold){ // chain only: the zipper pulls keep the shared silver
  const chain=root.listMeshes().find(m=>m.getName()==='Chain')
  for(const p of chain?.listPrimitives()||[]){const g=p.getMaterial().clone().setName('gold')
    g.setBaseColorFactor([...cfg.gold.map(v=>Math.pow(v/255,2.2)),1]).setMetallicFactor(0.9).setRoughnessFactor(0.3); p.setMaterial(g)}
}
if(cfg.skin){ // hands: tint the hand material toward the character's skin (MC 03's hands measure ~[160,103,88])
  const src=cfg.skin_source||[160,103,88], hm=root.listMaterials().find(m=>m.getName()==='skin')
  // The hands usually sample the front garment image, which wardrobe.py has already recoloured to
  // the target skin. Tinting again doubles the shift and turned every hand yellow (2026-12-21).
  if(hm&&done.has(hm.getBaseColorTexture())) hm.setBaseColorFactor([1,1,1,1])
  else hm?.setBaseColorFactor([...cfg.skin.map((v,i)=>Math.pow(Math.min(1.5,v/src[i]),2.2)),1])
}
await io.write(out,doc); console.log('wrote',out)

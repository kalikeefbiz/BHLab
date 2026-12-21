// fix-hands.mjs <glb>...: reset the hand tint on GLBs built before the wardrobe.mjs double-tint fix
// (2026-12-21). Only the 'skin' material's colour factor changes; meshes and images are untouched.
import {NodeIO} from '@gltf-transform/core';import {KHRONOS_EXTENSIONS} from '@gltf-transform/extensions'
const io=new NodeIO().registerExtensions(KHRONOS_EXTENSIONS)
for(const f of process.argv.slice(2)){
  const doc=await io.read(f),root=doc.getRoot(),hm=root.listMaterials().find(m=>m.getName()==='skin')
  const front=root.listMaterials().find(m=>m.getName()==='front')?.getBaseColorTexture()
  if(!hm||hm.getBaseColorTexture()!==front){console.log('skip',f);continue}
  hm.setBaseColorFactor([1,1,1,1]);await io.write(f,doc);console.log('fixed',f)
}

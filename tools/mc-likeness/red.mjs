import {NodeIO} from '@gltf-transform/core';import {KHRONOS_EXTENSIONS} from '@gltf-transform/extensions';
const io=new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);const [,,i,o,name,r,g,b]=process.argv;const d=await io.read(i);
for(const m of d.getRoot().listMeshes()) if(m.getName()===name) for(const p of m.listPrimitives()){const mt=p.getMaterial().clone();mt.setBaseColorTexture(null).setBaseColorFactor([+r,+g,+b,1]);p.setMaterial(mt)}
await io.write(o,d);

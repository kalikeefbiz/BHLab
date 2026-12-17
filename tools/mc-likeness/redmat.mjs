import {NodeIO} from '@gltf-transform/core';import {KHRONOS_EXTENSIONS} from '@gltf-transform/extensions';
const io=new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);const [,,i,o,name,r,g,b]=process.argv;const d=await io.read(i);
for(const m of d.getRoot().listMaterials()) if(m.getName()===name){m.setBaseColorTexture(null).setBaseColorFactor([+r,+g,+b,1])}
await io.write(o,d);

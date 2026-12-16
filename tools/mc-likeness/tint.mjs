import {NodeIO} from '@gltf-transform/core';import {KHRONOS_EXTENSIONS} from '@gltf-transform/extensions';
const io=new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);const [,,f,r,g,b]=process.argv;const doc=await io.read(f);
for(const m of doc.getRoot().listMaterials()) if(m.getName()==='Complexion') m.setBaseColorFactor([+r,+g,+b,1]);
for(const m of doc.getRoot().listMeshes()) if(m.getName().startsWith('Mesh_')) m.setName('Head');
await io.write(f,doc);

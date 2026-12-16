import {NodeIO} from '@gltf-transform/core';
import fs from 'fs';
const [,,inp,out,png,rough]=process.argv;
const io=new NodeIO(); const doc=await io.read(inp);
for (const m of doc.getRoot().listMaterials()) if (m.getName()==='Ringlets') {
  const t=m.getBaseColorTexture(); t.setImage(fs.readFileSync(png)); t.setMimeType('image/png');
  m.setRoughnessFactor(+rough); m.setAlphaCutoff(0.35);
  console.log('swapped', m.getAlphaMode(), m.getMetallicFactor());
}
await io.write(out,doc);

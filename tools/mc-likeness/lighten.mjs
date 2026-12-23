// lighten.mjs <character.json> <file.glb>
// DROP: base meshes this character never wears. FACES: the head is thinned to about this many triangles,
// keeping its outline and texture seams (meshopt), so the scan costs a phone what the other heads do.
import { NodeIO } from '@gltf-transform/core'; import { KHRONOS_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, unpartition, simplifyPrimitive, weld } from '@gltf-transform/functions'; import { MeshoptSimplifier } from 'meshoptimizer'
import fs from 'fs'
const [cfg, f] = process.argv.slice(2), { DROP = [], FACES = 0 } = JSON.parse(fs.readFileSync(cfg))
const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS), doc = await io.read(f), root = doc.getRoot()
for (const n of root.listNodes()) if (DROP.includes(n.getMesh()?.getName())) n.dispose()
const parts = root.listMeshes().flatMap(m => m.listPrimitives()).filter(p => /^Likeness_/.test(p.getMaterial()?.getName()))
const count = p => p.getIndices().getCount() / 3, all = parts.reduce((s, p) => s + count(p), 0)
if (FACES && all > FACES) {
  await MeshoptSimplifier.ready
  for (const p of parts) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: FACES / all, error: .004, lockBorder: true })
}
await doc.transform(prune(), unpartition()); await io.write(f, doc)
console.log('head triangles', all, '->', parts.reduce((s, p) => s + count(p), 0), 'file MB', (fs.statSync(f).size / 1e6).toFixed(1))

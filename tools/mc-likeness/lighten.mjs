// lighten.mjs <character.json> <file.glb>
// DROP: base meshes this character never wears. FACES: the head is thinned to about this many triangles,
// keeping its outline and texture seams (meshopt), so the scan costs a phone what the other heads do.
// Skin under redrawn tattoos (INK_AT) is left alone, or their straight lines go crooked.
import { NodeIO } from '@gltf-transform/core'; import { KHRONOS_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, unpartition, simplifyPrimitive, compactPrimitive } from '@gltf-transform/functions'; import { MeshoptSimplifier } from 'meshoptimizer'
import fs from 'fs'
const [cfg, f] = process.argv.slice(2), { DROP = [], FACES = 0, INK_AT, INK_FIT, INK_SIDE, S = .245, X = 0, Y = 0, Z = 1.62 } = JSON.parse(fs.readFileSync(cfg))
const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS), doc = await io.read(f), root = doc.getRoot()
for (const n of root.listNodes()) if (DROP.includes(n.getMesh()?.getName())) n.dispose()
const parts = root.listMeshes().flatMap(m => m.listPrimitives()).filter(p => /^Likeness_/.test(p.getMaterial()?.getName()))
const count = p => p.getIndices().getCount() / 3, all = parts.reduce((s, p) => s + count(p), 0)
if (FACES && all > FACES) {
  await MeshoptSimplifier.ready
  const minding = (p, ratio) => {
    const at = p.getAttribute('POSITION'), uv = p.getAttribute('TEXCOORD_0'), ix = p.getIndices(), n = at.getCount(), P = new Float32Array(n * 3), T = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { P.set(at.getElement(i, []), i * 3); T.set(uv.getElement(i, []), i * 2) }
    const left = INK_SIDE === 'left', [kx, cx, cy, ky = kx] = INK_FIT.split(' ').map(Number), boxes = INK_AT.split(';').map(b => b.trim().split(/\s+/).map(Number)).map(v => { const x = v.filter((_, i) => i % 2 === 0), y = v.filter((_, i) => i % 2); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] }), lock = new Uint8Array(n)
    for (let i = 0; i < n; i++) {                 // the file is Y up, facing +Z
      const x = cx + (left ? -P[i * 3 + 2] - Y : P[i * 3] - X) / S * kx, y = cy - (P[i * 3 + 1] - Z) / S * ky
      if (P[i * 3 + (left ? 0 : 2)] > 0 && boxes.some(([a, b, c, d]) => x > a && x < c && y > b && y < d)) lock[i] = 1
    }
    const old = new Uint32Array(ix.getArray())
    const [kept] = MeshoptSimplifier.simplifyWithAttributes(old, P, 3, T, 2, [4, 4], lock, Math.floor(old.length * ratio / 3) * 3, .01, ['LockBorder'])
    p.setIndices(ix.clone().setArray(kept))
  }
  for (const p of parts) INK_AT ? minding(p, FACES / all) : simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: FACES / all, error: .004, lockBorder: true })
}
if (INK_AT) for (const p of parts) compactPrimitive(p)
await doc.transform(prune(), unpartition()); await io.write(f, doc)
console.log('head triangles', all, '->', parts.reduce((s, p) => s + count(p), 0), 'file MB', (fs.statSync(f).size / 1e6).toFixed(1))

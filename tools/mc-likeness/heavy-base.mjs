// Build a dressed heavy-set male base body (H01-dressed.glb) by applying Astra's H01 warp
// (tools/female/heavy.mjs) to tools/mc-likeness/base/MC03-dressed.glb without editing the original.
// Usage: node tools/mc-likeness/heavy-base.mjs [out.glb]
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { warpDoc } from '../female/warp.mjs'
import { shift } from '../../character/3/profile.js'
import { shape, reweight } from '../../bodies/h01.js'
import landmarks from '../../character/3/rig.json' with { type: 'json' }

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const path = p => new URL('../../' + p, import.meta.url).pathname
const outPath = process.argv[2] || '/tmp/work/mega/H01-dressed.glb'
const doc = await io.read(path('tools/mc-likeness/base/MC03-dressed.glb'))
const root = doc.getRoot()
const shiftedNodes = new Set()

for (const skin of root.listSkins()) {
  const joints = skin.listJoints()
  const ib = skin.getInverseBindMatrices()
  joints.forEach((j, i) => {
    const name = j.getName()
    const offset = shift(name)
    if (ib) {
      const mat = ib.getElement(i, [])
      mat[12] -= offset
      ib.setElement(i, mat)
    }
    if (!shiftedNodes.has(j)) {
      shiftedNodes.add(j)
      const parentName = landmarks[name]?.[0] ?? ''
      const tr = j.getTranslation().slice()
      tr[0] += offset - shift(parentName)
      j.setTranslation(tr)
    }
  })
}

for (const node of root.listNodes()) {
  const mesh = node.getMesh(), skin = node.getSkin()
  if (!mesh || !skin) continue
  const names = skin.listJoints().map(j => j.getName())
  for (const prim of mesh.listPrimitives()) {
    const P = prim.getAttribute('POSITION')
    const J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0')
    if (!P || !J || !W) continue
    for (let i = 0; i < P.getCount(); i++) {
      const [, y, z] = P.getElement(i, [])
      const w = W.getElement(i, []), j = J.getElement(i, [])
      const inf = reweight(j.map((k, m) => [names[k], w[m]]), y, z)
      J.setElement(i, inf.map(v => names.indexOf(v[0])))
      W.setElement(i, inf.map(v => v[1]))
    }
  }
}

await warpDoc(doc, { smooth: false, shape })
await io.write(outPath, doc)
console.log('wrote', outPath)

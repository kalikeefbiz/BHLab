// Write one body type (bodies/types.js) as a GLB, for the head-graft pipeline or for export.
// Usage (repo root, after npm install in tools/female):
//   node tools/female/type.mjs male-lean /tmp/work/male-lean.glb            graft base: a character's settings
//                                                                          file sets "BASE" to this output
//   node tools/female/type.mjs male-lean out.glb bodies/base.glb           any other A01-fitted model as input
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {warpDoc} from './warp.mjs'
import {typeOf} from '../../bodies/types.js'
import {proportions, shift, reweight} from '../../bodies/shape.js'
import landmarks from '../../character/3/rig.json' with {type: 'json'}

const root = p => new URL('../../' + p, import.meta.url).pathname
const [, , id, output, input = root('tools/mc-likeness/base/MC03-dressed.glb')] = process.argv
if (!output) throw Error('usage: type.mjs <body type> <out.glb> [in.glb]')
const type = typeOf(id)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(input), moved = new Set()
for (const skin of doc.getRoot().listSkins()) {
  const ib = skin.getInverseBindMatrices()
  skin.listJoints().forEach((j, i) => {
    const n = j.getName(), d = shift(type, n)
    const m = ib.getElement(i, []); m[12] -= d; ib.setElement(i, m)
    if (moved.has(j)) return
    moved.add(j)
    const t = j.getTranslation().slice(); t[0] += d - shift(type, landmarks[n][0] ?? ''); j.setTranslation(t)
  })
}
if (type.base === 'H01') for (const node of doc.getRoot().listNodes()) {
  const skin = node.getSkin(); if (!node.getMesh() || !skin) continue
  const names = skin.listJoints().map(j => j.getName())
  for (const prim of node.getMesh().listPrimitives()) {
    const [P, J, W] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map(a => prim.getAttribute(a))
    for (let i = 0; i < P.getCount(); i++) {
      const [, y, z] = P.getElement(i, []), w = W.getElement(i, [])
      const inf = reweight(J.getElement(i, []).map((k, m) => [names[k], w[m]]), y, z)
      J.setElement(i, inf.map(v => names.indexOf(v[0]))); W.setElement(i, inf.map(v => v[1]))
    }
  }
}
await warpDoc(doc, {shape: proportions(type)})
await io.write(output, doc)
console.log('wrote', output)

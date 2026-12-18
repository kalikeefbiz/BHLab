// Build a dressed heavy-set male base body (H01-dressed.glb) by applying Astra's H01 warp
// (tools/female/heavy.mjs) to tools/mc-likeness/base/MC03-dressed.glb without editing the original.
// Usage: node tools/mc-likeness/heavy-base.mjs [out.glb]
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { warpDoc } from '../female/warp.mjs'
import { shift } from '../../character/3/profile.js'
import landmarks from '../../character/3/rig.json' with { type: 'json' }

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const path = p => new URL('../../' + p, import.meta.url).pathname
const bell = (x, c, r) => Math.exp(-(((x - c) / r) ** 2))
function ramp(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
function shape([x, y, z]) {
  const s = Math.sign(x), u = Math.abs(x)
  const t = (u - .201) * .5 + (1.44 - y) * .866
  const r = (u - .201) * .866 + (y - 1.44) * .5
  const arm = ramp(.15, .226, u) * ramp(-.136, -.075, r) * ramp(1.59, 1.46, y)
  const bulk = .46 * bell(t, .142, .152) + .25 * bell(t, .397, .113)
  const ax = .032 + .866 * r * bulk, ay = .5 * r * bulk, az = z * bulk
  const leg = ramp(1.005, .83, y)
  const thigh = .38 * bell(y, .768, .192) + .20 * bell(y, .342, .13)
  const dx = u - (.113 - .019 * ramp(.08, .94, y))
  const lx = .016 * ramp(0, .06, u) + dx * thigh * ramp(0, .075, u)
  const belly = bell(y, 1.079, .163), chest = bell(y, 1.338, .152)
  const neck = bell(y, 1.535, .087) * ramp(.15, .065, u)
  const front = ramp(-.039, .1, z)
  const flank = .55 * belly + .24 * chest + .23 * bell(y, .89, .119) + .48 * neck
  const depth = (.39 * belly + .19 * chest + .29 * bell(y, .904, .132) + .36 * neck) * z
  const apron = front * belly * ramp(.185, .025, u)
  const bx = leg * lx + (1 - leg) * u * flank
  const bz = leg * (z - .009) * thigh + (1 - leg) * (depth + .118 * apron + .023 * front * chest)
  return [x + s * (arm * ax + (1 - arm) * bx), y + arm * ay - (1 - arm) * .024 * apron, z + arm * az + (1 - arm) * bz]
}
function reweight(inf, y, z) {
  const core = ramp(.88, .992, y) * ramp(1.24, 1.076, y) * ramp(.01, .11, z)
  const v = inf.map(([name, w]) => [name, w * (name === 'lumbar' ? 1 + .46 * core : name.startsWith('thigh') ? 1 - .48 * core : 1)])
  const sum = v.reduce((a, b) => a + b[1], 0) || 1
  return v.sort((a, b) => b[1] - a[1]).map(([n, w]) => [n, w / sum])
}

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

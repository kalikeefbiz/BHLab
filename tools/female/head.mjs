// Give a dressed body (MC 03's garments with the MC's head removed) the plain A01 head and neck, tucked
// under the tee collar. D: the dressed document, A: the A01 body document on the same shaping.
const NECK = 1.47                    // the head piece runs from here up; the collars hide the join

export function addBlankHead(D, A, SKIN) {
const body = A.getRoot().listMeshes()[0].listPrimitives()[0]
const skinNode = D.getRoot().listNodes().find(n => n.getSkin())
const skin = skinNode.getSkin(), names = skin.listJoints().map(j => j.getName())
const aNames = A.getRoot().listSkins()[0].listJoints().map(j => j.getName())
const remap = aNames.map(n => { const i = names.indexOf(n); if (i < 0) throw Error('joint ' + n); return i })

// Base's neck stub (black, under the tee) is drawn inside the new neck
for (const m of D.getRoot().listMeshes()) if (m.getName() === 'Base') for (const p of m.listPrimitives()) {
  const a = p.getAttribute('POSITION'), v = a.getArray()
  for (let i = 0; i < v.length; i += 3) {
    if (Math.abs(v[i]) > 0.11) continue
    const t = Math.min(1, Math.max(0, (v[i + 1] - 1.43) / 0.04)), k = 1 - 0.3 * t
    v[i] *= k; v[i + 2] = -0.01 + (v[i + 2] + 0.01) * k
  }
  a.setArray(v)
}

// head and neck: the A01 faces above the neck line, copied with weights and correctives
const P = body.getAttribute('POSITION').getArray(), idx = body.getIndices().getArray()
const keepV = new Int32Array(P.length / 3).fill(-1), order = [], tris = []
const up = i => P[3 * i + 1] > NECK + 0.05 || Math.abs(P[3 * i]) < 0.085
for (let t = 0; t < idx.length; t += 3) {
  const f = [idx[t], idx[t + 1], idx[t + 2]]
  if (!f.every(i => P[3 * i + 1] > NECK && up(i))) continue
  for (const i of f) if (keepV[i] < 0) { keepV[i] = order.length; order.push(i) }
  tris.push(...f.map(i => keepV[i]))
}
// tuck the bottom of the neck under the tee collar: no skin edge may sit outside the collar
{
  const AZ = -0.008, NB = 48, bin = (x, z) => Math.floor((Math.atan2(x, z - AZ) + Math.PI) / (2 * Math.PI) * NB) % NB
  const cloth = []
  for (const m of D.getRoot().listMeshes()) if (m.getName() === 'Crewneck') for (const p of m.listPrimitives()) {
    const a = p.getAttribute('POSITION').getArray()
    for (let i = 0; i < a.length; i += 3) if (a[i + 1] > 1.44 && Math.hypot(a[i], a[i + 2] - AZ) < 0.13) cloth.push([a[i], a[i + 1], a[i + 2]])
  }
  let tucked = 0
  for (const i of order) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2]
    if (y > 1.54) continue
    const b = bin(x, z); let R = Infinity
    for (const c of cloth) if (Math.abs(c[1] - y) < 0.01 && Math.min((bin(c[0], c[2]) - b + NB) % NB, (b - bin(c[0], c[2]) + NB) % NB) <= 1) R = Math.min(R, Math.hypot(c[0], c[2] - AZ))
    const r = Math.hypot(x, z - AZ)
    if (R < Infinity && r > R - 0.004) { const k = (R - 0.004) / r; P[3 * i] = x * k; P[3 * i + 2] = AZ + (z - AZ) * k; tucked++ }
  }
  console.log('neck verts tucked under the collar', tucked)
}
const pick = (arr, size, T = Float32Array) => { const o = new T(order.length * size); order.forEach((i, k) => { for (let a = 0; a < size; a++) o[k * size + a] = arr[i * size + a] }); return o }
const buf = D.getRoot().listBuffers()[0]
const acc = (arr, type) => D.createAccessor().setType(type).setArray(arr).setBuffer(buf)
const J = pick(body.getAttribute('JOINTS_0').getArray(), 4, Uint16Array).map(j => remap[j])
const prim = D.createPrimitive()
  .setAttribute('POSITION', acc(pick(P, 3), 'VEC3'))
  .setAttribute('NORMAL', acc(pick(body.getAttribute('NORMAL').getArray(), 3), 'VEC3'))
  .setAttribute('JOINTS_0', acc(J, 'VEC4'))
  .setAttribute('WEIGHTS_0', acc(pick(body.getAttribute('WEIGHTS_0').getArray(), 4), 'VEC4'))
  .setIndices(acc(new Uint32Array(tris), 'SCALAR'))
  .setMaterial(D.createMaterial('Skin').setBaseColorFactor(SKIN).setRoughnessFactor(0.62).setMetallicFactor(0))
for (const t of body.listTargets()) {
  const src = t.getAttribute('POSITION')
  prim.addTarget(D.createPrimitiveTarget(t.getName()).setAttribute('POSITION', acc(pick(src.getArray(), 3), 'VEC3')))
}
const head = D.createMesh('Head').addPrimitive(prim)
const weightsN = D.getRoot().listMeshes().find(m => m.getWeights().length)?.getWeights()
if (weightsN) head.setWeights(weightsN.map(() => 0))
const node = D.createNode('Head').setMesh(head).setSkin(skin)
skinNode.getParentNode() ? skinNode.getParentNode().addChild(node) : D.getRoot().listScenes()[0].addChild(node)
return {verts: order.length, tris: tris.length / 3}
}

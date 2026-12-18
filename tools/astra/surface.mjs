// Reference implementation of the dual quaternion vertex pass used by QA.
// Deliberately independent of Three's linear skinning and WebGL readback.
import { readFileSync } from 'node:fs'
import { V, Q, names } from '../../character/3/rig.js'

export function geometry(name = 'field') {
  const bytes = readFileSync('public/astra/' + name + '.glb')
  const len = bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + len))
  const buf = bytes.buffer,
    start = bytes.byteOffset + 28 + len
  const access = (k) => {
    const acc = doc.accessors[k],
      n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[acc.type]
    const ctor = { 5126: Float32Array, 5121: Uint8Array, 5123: Uint16Array }[acc.componentType]
    const view = (i, T, count) => new T(buf, start + doc.bufferViews[i].byteOffset, count)
    if (!acc.sparse) return view(acc.bufferView, ctor, acc.count * n)
    const { indices, values, count } = acc.sparse,
      arr = new ctor(acc.count * n)
    const ix = view(indices.bufferView, Uint16Array, count),
      val = view(values.bufferView, ctor, count * n)
    for (let j = 0; j < count; j++) for (let c = 0; c < n; c++) arr[ix[j] * n + c] = val[j * n + c]
    return arr
  }
  const mesh = doc.meshes[0],
    prim = mesh.primitives[0],
    a = prim.attributes
  const v = access(a.POSITION),
    w = access(a.WEIGHTS_0),
    ix = access(a.JOINTS_0)
  const indices = access(prim.indices)
  const morphs = prim.targets.map((t) => access(t.POSITION))
  return surface(v, w, ix, indices, morphs)
}
export function surface(v, w, ix, indices, morphs) {
  const qr = Q(),
    qd = Q(),
    p = V()
  function vertex(i, rig, out = V()) {
    const pal = rig.palette
    const base = ix[i * 4] * 8
    let a = 0,
      b = 0,
      c = 0,
      d = 0,
      x = 0,
      y = 0,
      z = 0,
      t = 0
    for (let k = 0; k < 4; k++) {
      const j = ix[4 * i + k] * 8
      let weight = w[4 * i + k]
      if (!weight) break
      if (
        pal[j] * pal[base] +
          pal[j + 1] * pal[base + 1] +
          pal[j + 2] * pal[base + 2] +
          pal[j + 3] * pal[base + 3] <
        0
      )
        weight *= -1
      a += pal[j] * weight
      b += pal[j + 1] * weight
      c += pal[j + 2] * weight
      d += pal[j + 3] * weight
      x += pal[j + 4] * weight
      y += pal[j + 5] * weight
      z += pal[j + 6] * weight
      t += pal[j + 7] * weight
    }
    const norm = 1 / Math.sqrt(a * a + b * b + c * c + d * d)
    qr.set(a * norm, b * norm, c * norm, d * norm)
    qd.set(x * norm, y * norm, z * norm, t * norm)
    out.fromArray(v, i * 3)
    for (let k = 0; k < morphs.length; k++)
      if (rig.morph[k]) out.addScaledVector(p.fromArray(morphs[k], 3 * i), rig.morph[k])
    out.applyQuaternion(qr)
    qd.multiply(qr.conjugate())
    return out.add(p.set(qd.x * 2, qd.y * 2, qd.z * 2))
  }
  function filter(fn) {
    const result = []
    for (let i = 0; i < v.length / 3; i++) if (fn(p.fromArray(v, 3 * i), names[ix[i * 4]], i)) result.push(i)
    return result
  }
  return { v, w, ix, indices, vertex, filter }
}

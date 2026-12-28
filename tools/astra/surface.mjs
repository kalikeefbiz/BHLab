// Reference implementation of the dual quaternion vertex pass used by QA.
// Deliberately independent of Three's linear skinning and WebGL readback.
import { readFileSync } from 'node:fs'
import { V, Q, names } from '../../character/3/rig.js'

export function geometry(name = 'field') {
  return readMesh('public/astra/' + name + '.glb')()
}

// Studio characters also use interleaved buffer views, several materials
// and sparse deltas. Read the real footwear and garments, not a proxy shape.
export function readMesh(path) {
  const bytes = readFileSync(path)
  const len = bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + len))
  const buf = bytes.buffer,
    start = bytes.byteOffset + 28 + len
  const read = (ref, format, count, n) => {
    const T = { 5126: Float32Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array }[format]
    if (ref.bufferView == null) return new T(count * n)
    const b = doc.bufferViews[ref.bufferView]
    const base = start + (b.byteOffset || 0) + (ref.byteOffset || 0)
    const step = b.byteStride ? b.byteStride / T.BYTES_PER_ELEMENT : n
    if (step === n) return new T(buf, base, n * count)
    const src = new T(buf, base, step * (count - 1) + n)
    const out = new T(count * n)
    for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) out[i * n + k] = src[i * step + k]
    return out
  }
  const access = (k) => {
    const acc = doc.accessors[k],
      n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type]
    const out = read(acc, acc.componentType, acc.count, n)
    if (acc.sparse) {
      const { indices, values, count } = acc.sparse
      const index = read(indices, indices.componentType, count, 1),
        data = read(values, acc.componentType, count, n)
      for (let j = 0; j < count; j++) for (let c = 0; c < n; c++) out[index[j] * n + c] = data[j * n + c]
    }
    if (acc.normalized) return Float32Array.from(out, (k) => k / (acc.componentType === 5121 ? 255 : 65535))
    return out
  }
  const parts = (name, index = 0) => {
    const mesh = typeof name === 'string' ? doc.meshes.find((m) => m.name === name) : doc.meshes[name ?? 0]
    const prim = mesh.primitives[index],
      a = prim.attributes
    const v = access(a.POSITION).slice(),
      w = access(a.WEIGHTS_0).slice(),
      ix = access(a.JOINTS_0).slice()
    const indices = access(prim.indices)
    const morphs = (prim.targets || []).map((t) => access(t.POSITION))
    const normal = a.NORMAL == null ? null : access(a.NORMAL).slice()
    return evaluator(v, w, ix, indices, morphs, normal)
  }
  parts.doc = doc
  return parts
}

export function evaluator(v, w, ix, indices, morphs, normal) {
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
  return { v, w, ix, indices, vertex, filter, morphs, normal }
}

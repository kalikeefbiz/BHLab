// Apply the female shaping (shape.mjs) to every skinned mesh in a GLB: positions, normals and the
// 13 correctives. Joints, weights, UVs, materials and names are untouched.
// Usage: node warp.mjs in.glb out.glb
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {warp} from './shape.mjs'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
// which garment profile a mesh uses for the bust (see SHAPE.cloth)
const clothOf = (mesh, mat) => /Hoodie/.test(mesh) ? 'hoodie' : /Crewneck|Chain/.test(mesh) ? 'tee' : /Denim/.test(mesh) ? 'denim' : 'body'

// Soften the male muscle lines (pecs, abs, serratus) on the bare body: Laplacian relax of the front
// and sides of the torso. Only the bare body uses it; garments never sat in those grooves.
function relax(prim, pos, iters = 10) {
  const idx = prim.getIndices().getArray(), n = pos.length / 3
  const nb = Array.from({length: n}, () => new Set())
  for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) { const u = idx[t + a], v = idx[t + (a + 1) % 3]; nb[u].add(v); nb[v].add(u) }
  const st = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  const w = new Float32Array(n)
  for (let i = 0; i < n; i++) { const x = Math.abs(pos[3 * i]), y = pos[3 * i + 1]; w[i] = st(0.95, 1.02, y) * (1 - st(1.42, 1.5, y)) * (1 - st(0.17, 0.22, x)) * 0.5 }
  for (let k = 0; k < iters; k++) {
    const old = pos.slice()
    for (let i = 0; i < n; i++) {
      if (!w[i]) continue
      let c = [0, 0, 0]; for (const j of nb[i]) for (let a = 0; a < 3; a++) c[a] += old[3 * j + a]
      for (let a = 0; a < 3; a++) pos[3 * i + a] += w[i] * (c[a] / nb[i].size - old[3 * i + a])
    }
  }
}
function renormal(prim, pos, nrm) {
  const idx = prim.getIndices().getArray(); nrm.fill(0)
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]]
    const u = [0, 1, 2].map(k => pos[3 * b + k] - pos[3 * a + k]), v = [0, 1, 2].map(k => pos[3 * c + k] - pos[3 * a + k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) nrm[3 * i + k] += n[k]
  }
  for (let i = 0; i < nrm.length; i += 3) { const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1; nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l }
}
let smoothBody = false
export async function warpDoc(doc, opts = {}) {
  smoothBody = !!opts.smooth
  const root = doc.getRoot()
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(), skin = node.getSkin()
    if (!mesh || !skin) continue
    const joints = skin.listJoints().map(j => j.getName())
    for (const prim of mesh.listPrimitives()) {
      const cloth = clothOf(mesh.getName(), prim.getMaterial()?.getName())
      const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL')
      const J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0')
      const pos = P.getArray(), out = new Float32Array(pos.length)
      const nrm = N && N.getArray().slice()
      const targets = prim.listTargets().map(t => t.getAttribute('POSITION')).filter(Boolean)
      const tOut = targets.map(t => new Float32Array(t.getArray().length))
      const j = [], w = [], h = 1e-4
      for (let i = 0; i < P.getCount(); i++) {
        J.getElement(i, j); W.getElement(i, w)
        const inf = j.map((k, m) => [joints[k], w[m]])
        const p = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]
        const shape = opts.shape ?? warp, q = shape(p, inf, cloth)
        out.set(q, 3 * i)
        // Jacobian by finite differences, for normals and corrective deltas
        const col = [0, 1, 2].map(a => { const r = p.slice(); r[a] += h; const s = shape(r, inf, cloth); return [(s[0] - q[0]) / h, (s[1] - q[1]) / h, (s[2] - q[2]) / h] })
        if (nrm) {
          // inverse transpose applied to the normal = cofactor matrix times n
          const [a, b, c] = col, n = [nrm[3 * i], nrm[3 * i + 1], nrm[3 * i + 2]]
          const cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
          const r0 = cr(b, c), r1 = cr(c, a), r2 = cr(a, b)
          const m = [r0[0] * n[0] + r1[0] * n[1] + r2[0] * n[2], r0[1] * n[0] + r1[1] * n[1] + r2[1] * n[2], r0[2] * n[0] + r1[2] * n[1] + r2[2] * n[2]]
          const l = Math.hypot(...m) || 1
          nrm.set([m[0] / l, m[1] / l, m[2] / l], 3 * i)
        }
        targets.forEach((t, k) => {
          const d = t.getArray()
          for (let a = 0; a < 3; a++) tOut[k][3 * i + a] = col[0][a] * d[3 * i] + col[1][a] * d[3 * i + 1] + col[2][a] * d[3 * i + 2]
        })
      }
      P.setArray(out)
      if (smoothBody && mesh.getName() === 'A01') { relax(prim, out); P.setArray(out); if (nrm) { renormal(prim, out, nrm) } }
      if (nrm) N.setArray(nrm)
      targets.forEach((t, k) => t.setArray(tOut[k]))
    }
  }
  return doc
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , input, output] = process.argv
  const doc = await io.read(input)
  await warpDoc(doc, {smooth: process.env.SMOOTH === '1'})
  await io.write(output, doc)
  console.log('wrote', output)
}

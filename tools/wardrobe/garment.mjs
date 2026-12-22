// Shared helpers for building garments from the base body's own clothes: read a mesh with its bone weights
// and corrective shapes, cut it, and write the result as a wardrobe GLB (A01 rest pose, 68 joints).
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, dedup, unpartition } from '@gltf-transform/functions'
import fs from 'node:fs'
import { names } from '../../character/3/rig.js'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
export const BASE = new URL('../mc-likeness/base/MC03-dressed.glb', import.meta.url).pathname

/** One welded mesh from a named part: verts {p, uv?, view, w: [[bone, weight]], m: Float32Array(13)} and tris. */
export async function read(part, file = BASE) {
  const doc = await io.read(file), node = doc.getRoot().listNodes().find(n => n.getName() === part && n.getMesh())
  const joints = node.getSkin().listJoints().map(j => j.getName()), verts = [], tris = [], seen = new Map()
  for (const prim of node.getMesh().listPrimitives()) {
    const g = s => prim.getAttribute(s), P = g('POSITION'), N = g('NORMAL'), U = g('TEXCOORD_0'), J = g('JOINTS_0'), W = g('WEIGHTS_0'), mat = prim.getMaterial().getName()
    const T = prim.listTargets().map(t => t.getAttribute('POSITION')), map = []
    for (let i = 0; i < P.getCount(); i++) {
      const p = P.getElement(i, []), k = p.map(v => Math.round(v * 2e5)).join()
      if (!seen.has(k)) {
        const n = N.getElement(i, []), j = J.getElement(i, []), w = W.getElement(i, [])
        seen.set(k, verts.length)
        verts.push({ p, n, uv: U?.getElement(i, []), w: j.map((b, a) => [joints[b], w[a]]).filter(x => x[1] > 0), m: Float32Array.from({ length: 13 }, (_, t) => { const d = T[t]?.getElement(i, []); return d ? d[0] * n[0] + d[1] * n[1] + d[2] * n[2] : 0 }) })
      }
      map.push(seen.get(k))
    }
    const I = prim.getIndices(), at = i => I ? I.getScalar(i) : i
    for (let t = 0; t < (I ? I.getCount() : P.getCount()); t += 3) { const v = [map[at(t)], map[at(t + 1)], map[at(t + 2)]]; if (new Set(v).size === 3) tris.push({ v, mat }) }
  }
  return outward({ verts, tris })
}

/** Some of the base clothes are inside out and drawn double-sided: turn each piece to face outward. */
function outward(mesh) {
  for (const piece of pieces(mesh)) {
    const V = piece.map(t => mesh.tris[t].v.map(i => mesh.verts[i].p)), c = [0, 1, 2].map(k => V.reduce((s, t) => s + t[0][k], 0) / V.length)
    let volume = 0
    for (const t of V) { const [a, b, d] = t.map(p => p.map((x, k) => x - c[k])); volume += a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0]) }
    if (volume < 0) for (const t of piece) { const { v } = mesh.tris[t]; mesh.tris[t].v = [v[0], v[2], v[1]] }
    const n = smoothNormals(mesh.verts, piece.map(t => mesh.tris[t])), used = new Set(piece.flatMap(t => mesh.tris[t].v))
    for (const i of used) { const o = mesh.verts[i]; if (n[i][0] * o.n[0] + n[i][1] * o.n[1] + n[i][2] * o.n[2] < 0) { o.n = o.n.map(x => -x); o.m = o.m.map(x => -x) } }
  }
  return mesh
}

/** Connected pieces, largest first: arrays of triangle numbers. */
export function pieces({ verts, tris }) {
  const up = verts.map((_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }
  for (const { v } of tris) { up[find(v[0])] = find(v[1]); up[find(v[1])] = find(v[2]) }
  const by = new Map(); tris.forEach(({ v }, i) => { const r = find(v[0]); by.has(r) ? by.get(r).push(i) : by.set(r, [i]) })
  return [...by.values()].sort((a, b) => b.length - a.length)
}

export const lerpWeights = (a, b, t) => {
  const s = new Map(); for (const [n, w] of a) s.set(n, (s.get(n) || 0) + w * (1 - t)); for (const [n, w] of b) s.set(n, (s.get(n) || 0) + w * t)
  return [...s].sort((x, y) => y[1] - x[1]).slice(0, 4)
}
export const mix = (a, b, t) => ({ p: a.p.map((v, k) => v + (b.p[k] - v) * t), n: a.n.map((v, k) => v + (b.n[k] - v) * t), w: lerpWeights(a.w, b.w, t), m: a.m.map((v, k) => v + (b.m[k] - v) * t) })

/** Keep the side of a mesh where f(vertex) > 0, cutting triangles cleanly along f = 0. */
export function cut({ verts, tris }, f) {
  const V = [...verts], d = V.map(f), made = new Map(), out = []
  const edge = (a, b) => { const k = a < b ? a + ',' + b : b + ',' + a; if (!made.has(k)) { made.set(k, V.length); V.push(mix(V[a], V[b], d[a] / (d[a] - d[b]))) } return made.get(k) }
  for (const { v, ...rest } of tris) {
    const poly = []
    for (let i = 0; i < 3; i++) { const a = v[i], b = v[(i + 1) % 3]; if (d[a] > 0) poly.push(a); if ((d[a] > 0) !== (d[b] > 0)) poly.push(edge(a, b)) }
    for (let i = 1; i + 1 < poly.length; i++) out.push({ ...rest, v: [poly[0], poly[i], poly[i + 1]] })
  }
  return { verts: V, tris: out }
}

/** Border loops of a mesh, as vertex numbers in order. */
export function borders({ tris }) {
  const next = new Map(), has = new Set(); for (const { v } of tris) for (let i = 0; i < 3; i++) has.add(v[i] + ',' + v[(i + 1) % 3])
  for (const { v } of tris) for (let i = 0; i < 3; i++) { const a = v[i], b = v[(i + 1) % 3]; if (!has.has(b + ',' + a)) next.set(a, b) }
  const loops = []; while (next.size) { const start = next.keys().next().value, l = []; let a = start; while (next.has(a)) { l.push(a); const b = next.get(a); next.delete(a); a = b } loops.push(l) }
  return loops
}

export function smoothNormals(verts, tris) {
  const N = verts.map(() => [0, 0, 0])
  for (const { v } of tris) {
    const [a, b, c] = v.map(i => verts[i].p), u = [0, 1, 2].map(k => b[k] - a[k]), w = [0, 1, 2].map(k => c[k] - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    for (const i of v) for (let k = 0; k < 3; k++) N[i][k] += n[k]
  }
  return N.map(n => { const l = Math.hypot(...n) || 1; return n.map(x => x / l) })
}

/**
 * Write a wardrobe GLB. parts: [{ name, material, verts, tris }], where each triangle corner may carry its own uv
 * (tri.uv = [[u, v] x 3]) or use the vertex's. materials: { key: { color, image, normal, roughness, metalness, twoSided } }.
 */
export async function write(out, parts, materials) {
  const doc = await io.read(BASE), root = doc.getRoot(), scene = root.listScenes()[0], skin = root.listSkins()[0], buffer = root.listBuffers()[0]
  const order = skin.listJoints().map(j => j.getName()); if (order.some((n, i) => n !== names[i])) throw Error('joint order')
  for (const n of root.listNodes()) if (n.getMesh()) n.dispose()
  for (const m of root.listMeshes()) m.dispose(); for (const m of root.listMaterials()) m.dispose(); for (const t of root.listTextures()) t.dispose()
  for (const s of root.listSkins()) if (s !== skin) s.dispose()
  const mats = {}
  for (const [k, m] of Object.entries(materials)) {
    const tex = f => doc.createTexture(f.split('/').pop()).setImage(new Uint8Array(fs.readFileSync(f))).setMimeType(f.endsWith('.png') ? 'image/png' : 'image/jpeg')
    const x = mats[k] = doc.createMaterial(k).setRoughnessFactor(m.roughness ?? 0.82).setMetallicFactor(m.metalness ?? 0).setDoubleSided(!!m.twoSided)
    if (m.color) x.setBaseColorFactor([...m.color.map(v => ((v / 255 + 0.055) / 1.055) ** 2.4), 1])
    if (m.image) x.setBaseColorTexture(tex(m.image)); if (m.normal) x.setNormalTexture(tex(m.normal))
  }
  const by = new Map(), report = []
  for (const part of parts) {
    if (!by.has(part.name)) { const mesh = doc.createMesh(part.name); by.set(part.name, mesh); scene.addChild(doc.createNode(part.name).setMesh(mesh).setSkin(skin)) }
    const nrm = part.normals || smoothNormals(part.verts, part.tris), key = new Map(), P = [], N = [], U = [], J = [], W = [], M = [], I = []
    for (const t of part.tris) t.v.forEach((i, c) => {
      const v = part.verts[i], uv = t.uv?.[c] || v.uv || [0, 0], k = i + '|' + uv.map(x => x.toFixed(5)).join()
      if (!key.has(k)) {
        key.set(k, P.length / 3); P.push(...v.p); N.push(...nrm[i]); U.push(...uv); M.push(v.m || new Float32Array(13))
        const w = [...v.w].sort((a, b) => b[1] - a[1]).slice(0, 4), s = w.reduce((a, b) => a + b[1], 0)
        for (let q = 0; q < 4; q++) { J.push(w[q] ? names.indexOf(w[q][0]) : 0); W.push(w[q] ? w[q][1] / s : 0) }
      }
      I.push(key.get(k))
    })
    const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer)
    const small = (arr, max, Type) => Type.from(arr, x => Math.round(x * max))
    const prim = doc.createPrimitive().setMaterial(mats[part.material]).setIndices(acc('SCALAR', new Uint16Array(I)))
      .setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N)))
      .setAttribute('JOINTS_0', acc('VEC4', new Uint8Array(J))).setAttribute('WEIGHTS_0', acc('VEC4', small(W, 65535, Uint16Array)).setNormalized(true))
    if (materials[part.material].image || materials[part.material].normal) prim.setAttribute('TEXCOORD_0', acc('VEC2', small(U, 65535, Uint16Array)).setNormalized(true))
    if (!part.stiff) for (let t = 0; t < 13; t++) prim.addTarget(doc.createPrimitiveTarget().setAttribute('POSITION', acc('VEC3', Float32Array.from(N, (n, i) => Math.abs(M[i / 3 | 0][t]) < 2e-5 ? 0 : n * M[i / 3 | 0][t])).setSparse(true)))
    by.get(part.name).addPrimitive(prim); report.push(`${part.name}/${part.material} ${I.length / 3} tris`)
    if (P.length / 3 > 65535) throw Error('too many points for 16-bit indices')
  }
  await doc.transform(dedup(), prune({ keepLeaves: true }), unpartition())
  await io.write(out, doc)
  console.log(out.split('/').pop(), (fs.statSync(out).size / 1024 | 0) + ' KB', report.join(', '))
}

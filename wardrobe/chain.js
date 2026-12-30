// Chains. makeChain(spec, meshes) drapes a chain over what the wearer has on (drape.js) and builds its links.
// It returns ordinary skinned geometry for hero/deform.js, in two parts: `gold` (metal) and `ice` (stones).
// Every link is stiff: all of its points share the bone weights of the cloth under it.
//
// spec: { link: 'cuban' | 'rope' | 'tennis', width, drop, iced, metal: METALS name or '#hex', pendant: { shape, width, depth } }
// lift: stand further off the cloth: thin chains need it, and so does the upper of two layers
// (metres; see items.js for the catalogue)
import * as T from 'three'
import { Surface, drape, stations, dot, sub, cross, unit } from './drape.js'

export class Build {
  constructor() { this.parts = { gold: part(), ice: part(), dark: part() } }
  /** Add one stiff piece. pts, nrm, uv are flat arrays in the piece's own frame; f places it. */
  add(kind, { pos, nrm, uv, idx }, f, w, hang = 0) {
    const o = this.parts[kind], base = o.pos.length / 3
    for (let i = 0; i < pos.length; i += 3) {
      const q = [pos[i], pos[i + 1], pos[i + 2]], n = [nrm[i], nrm[i + 1], nrm[i + 2]]
      for (let k = 0; k < 3; k++) { o.pos.push(f.p[k] + f.t[k] * q[0] + f.b[k] * q[1] + f.n[k] * q[2]); o.nrm.push(f.t[k] * n[0] + f.b[k] * n[1] + f.n[k] * n[2]) }
      o.uv.push(uv ? uv[i / 3 * 2] : 0, uv ? uv[i / 3 * 2 + 1] : 0)
      o.ji.push(...w.joints); o.jw.push(...w.weights); o.hang.push(hang)
    }
    for (const i of idx) o.idx.push(base + i)
  }
  done() {
    const out = {}
    for (const k in this.parts) {
      const o = this.parts[k]; if (!o.idx.length) continue
      const g = out[k] = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(o.pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(o.nrm, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(o.uv, 2)); g.setAttribute('hang', new T.Float32BufferAttribute(o.hang, 1))
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(o.ji, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(o.jw, 4))
      g.setIndex(o.idx)
    }
    return out
  }
}
/** Metal names used in items.js. */
export const METALS = { gold: '#d8a052', white: '#d9dbe0', rose: '#d08a6c', black: '#2c2b30' }
export const metalOf = m => METALS[m] || m || METALS.gold

const part = () => ({ pos: [], nrm: [], uv: [], idx: [], ji: [], jw: [], hang: [] })

/** A closed tube along a ring of centres, with a cross-section [[across, up, iced], ...]. Splits stones from metal. */
function ring(centre, section, turns = 20) {
  const S = section.length, pos = [], nrm = [], uv = [], gold = [], ice = []
  const C = [...Array(turns)].map((_, i) => centre(i / turns * 2 * Math.PI))
  let run = 0
  for (let i = 0; i <= turns; i++) {
    const c = C[i % turns], t = unit(sub(C[(i + 1) % turns], C[(i + turns - 1) % turns]))
    const up = unit([-t[0] * t[2], -t[1] * t[2], 1 - t[2] * t[2]]), side = cross(t, up) // up: off the chest; side: away from the hole
    if (i) run += Math.hypot(...sub(c, C[i - 1]))
    section.forEach(([a, h], k) => {
      const [a0, h0] = section[(k + S - 1) % S], [a1, h1] = section[(k + 1) % S], m = unit([h0 - h1, a1 - a0, 0])
      for (let d = 0; d < 3; d++) { pos.push(c[d] + side[d] * a + up[d] * h); nrm.push(side[d] * m[0] + up[d] * m[1]) }
      uv.push(run, a)
    })
    if (i) for (let k = 0; k < S; k++) {
      const n = (k + 1) % S, a = (i - 1) * S + k, b = (i - 1) * S + n, c2 = i * S + k, d = i * S + n
      ;(section[k][2] && section[n][2] ? ice : gold).push(a, c2, b, b, c2, d)
    }
  }
  return face({ pos, nrm, uv }, gold, ice)
}

/** Point every triangle the way its normals face, and give each material only the points it uses. */
function face(m, gold, ice) {
  const P = i => m.pos.slice(3 * i, 3 * i + 3), N = i => m.nrm.slice(3 * i, 3 * i + 3)
  const pick = idx => {
    const map = new Map(), o = { pos: [], nrm: [], uv: [], idx: [] }
    for (let t = 0; t < idx.length; t += 3) {
      let v = [idx[t], idx[t + 1], idx[t + 2]]
      if (dot(cross(sub(P(v[1]), P(v[0])), sub(P(v[2]), P(v[0]))), N(v[0])) < 0) v = [v[0], v[2], v[1]]
      for (const i of v) {
        if (!map.has(i)) { map.set(i, o.pos.length / 3); o.pos.push(...P(i)); o.nrm.push(...N(i)); o.uv.push(m.uv[2 * i], m.uv[2 * i + 1]) }
        o.idx.push(map.get(i))
      }
    }
    return o
  }
  return { gold: gold.length ? pick(gold) : null, ice: ice.length ? pick(ice) : null }
}

// One link of each kind, lying flat: x along the chain, y across it, z off the chest. `width` is the chain's.
const LINKS = {
  // plump curb links that lean over each other: right end up on one side of the chain, down on the other
  cuban(w, iced) {
    const fine = w < 0.009 // too small for its shape to be seen: longer links, fewer sides
    const wire = w * 0.37, tall = w * (fine ? 0.2 : 0.13), pitch = w * (fine ? 0.78 : 0.56), a = pitch * 0.86, b = (w - wire) / 2
    const s = iced ? 1 : 0, r = wire / 2
    const section = fine ? [[0, tall, s], [r, 0, 0], [0, -tall * 0.7, 0], [-r, 0, 0]] : [[-r * 0.74, tall * 0.86, s], [0, tall * 1.08, s], [r * 0.74, tall * 0.86, s], [r, 0, 0], [0, -tall * 0.7, 0], [-r, 0, 0]]
    return { pitch, thick: tall * 1.9, ...ring(t => [a * Math.cos(t) + pitch * 0.42 * Math.sin(t), b * Math.sin(t), tall * 0.9 * Math.sin(2 * t)], section, fine ? 6 : w < 0.016 ? 12 : 18) }
  },
  // small round links set close, turned a little each time by makeChain
  rope(w) {
    const fine = w < 0.005 // as in cuban
    const r = w * 0.2, pitch = w * (fine ? 0.7 : 0.5), sides = fine ? 3 : 4
    const section = [...Array(sides)].map((_, k) => [Math.cos(k / sides * 2 * Math.PI) * r, Math.sin(k / sides * 2 * Math.PI) * r, 0])
    return { pitch, thick: w * 0.5, twist: 0.9, ...ring(t => [w * 0.42 * Math.cos(t) + w * 0.2 * Math.sin(t), (w / 2 - r) * Math.sin(t), w * 0.2 * Math.sin(2 * t)], section, fine ? 7 : 9) }
  },
  // a line of single stones in cups
  tennis(w) {
    const pos = [], nrm = [], uv = [], gold = [], ice = [], K = 10, h = w * 0.62
    const rows = [[0.46, -h / 2], [0.5, h * 0.2], [0.44, h * 0.42], [0.24, h * 0.55]]
    rows.forEach(([r, z], j) => { for (let k = 0; k < K; k++) { const c = Math.cos(k / K * 2 * Math.PI), s = Math.sin(k / K * 2 * Math.PI); pos.push(r * w * c, r * w * s, z); const up = [0, 0.1, 0.75, 0.96][j]; nrm.push(c * Math.sqrt(1 - up * up), s * Math.sqrt(1 - up * up), up); uv.push(r * c * 0.0027, r * s * 0.0027) } })
    pos.push(0, 0, h * 0.55); nrm.push(0, 0, 1); uv.push(0, 0)
    for (let j = 0; j < 3; j++) for (let k = 0; k < K; k++) { const n = (k + 1) % K; (j ? ice : gold).push(j * K + k, j * K + n, (j + 1) * K + k, j * K + n, (j + 1) * K + n, (j + 1) * K + k) }
    for (let k = 0; k < K; k++) ice.push(3 * K + k, 3 * K + (k + 1) % K, 4 * K)
    return { pitch: w * 1.06, thick: h / 2, ...face({ pos, nrm, uv }, gold, ice) }
  },
}

const outline = rings => rings.map(({ outline, holes }) => {
  const s = new T.Shape(outline.map(p => new T.Vector2(...p))); s.holes = holes.map(h => new T.Path(h.map(p => new T.Vector2(...p)))); return s
})
const flat = g => {
  const n = g.index ? g.toNonIndexed() : g
  return { pos: [...n.attributes.position.array], nrm: [...n.attributes.normal.array], idx: [...Array(n.attributes.position.count).keys()] }
}
/** A nameplate or charm from flat outlines (tools/wardrobe/name_pendant.py): gold body with stones set on its face. */
function plate(shape, width, depth) {
  const k = width, bevel = 0.0009 / k
  const body = flat(new T.ExtrudeGeometry(outline(shape.plate), { depth: depth / k - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, bevel))
  const top = flat(new T.ShapeGeometry(outline(shape.face)))
  for (const m of [body, top]) m.pos = m.pos.map(v => v * k)
  for (let i = 2; i < top.pos.length; i += 3) top.pos[i] = depth + 0.0008
  top.uv = []; for (let i = 0; i < top.pos.length; i += 3) top.uv.push(top.pos[i], top.pos[i + 1])
  return { body, top }
}
/** How high the plate reaches within `half` of its centre line: the lowest of the tops there, so nothing is left hanging. */
function topAt(plate, half) {
  const tops = [-half, 0, half].map(x => {
    let top = -9
    for (const { outline: o } of plate) o.forEach(([x0, y0], i) => { const [x1, y1] = o[(i + 1) % o.length]; if ((x0 - x) * (x1 - x) <= 0 && x0 !== x1) top = Math.max(top, y0 + (y1 - y0) * (x - x0) / (x1 - x0)) })
    return top
  })
  return Math.min(...tops)
}
/** The tapered loop that carries the pendant over the chain. */
function bail(w, wide, tall, deep) {
  const pos = [], nrm = [], uv = [], gold = [], ice = [], K = 20
  let run = 0, last
  for (let i = 0; i <= K; i++) {
    const a = i / K * 2 * Math.PI, y = Math.cos(a) * tall / 2, z = Math.sin(a) * deep / 2, half = wide / 2 * (0.66 + 0.34 * (y / tall + 0.5) * 1.15), n = unit([0, Math.cos(a) / tall, Math.sin(a) / deep])
    if (last) run += Math.hypot(y - last[0], z - last[1]); last = [y, z]
    const rim = 0.0009, lift = 0.0006
    for (const [x, up, s] of [[-half, 0, 0], [-half, lift, 0], [-half + rim, lift, 1], [half - rim, lift, 1], [half, lift, 0], [half, 0, 0]]) {
      pos.push(x, y + n[1] * up, z + n[2] * up); uv.push(x, run)
      nrm.push(...(up ? n : [Math.sign(x), 0, 0]))
    }
    if (i) for (let k = 0; k < 5; k++) { const a0 = (i - 1) * 6 + k, a1 = i * 6 + k; (k === 2 && Math.sin((i - 0.5) / K * 2 * Math.PI) > -0.2 ? ice : gold).push(a0, a1, a0 + 1, a0 + 1, a1, a1 + 1) }
  }
  return face({ pos, nrm, uv }, gold, ice)
}

/** meshes: [{ geometry, top }] the chain lies on, in the wearer's rest pose. */
export function makeChain(spec, meshes) {
  const surface = meshes instanceof Surface ? meshes : new Surface(meshes), out = new Build()
  const link = LINKS[spec.link](spec.width, spec.iced), path = drape(surface, { drop: spec.drop, thick: link.thick * 0.5 + 0.002 + (spec.lift || 0), load: spec.pendant ? 1.5 : 0 })
  let length = 0; path.forEach((p, i) => { length += Math.hypot(...sub(path[(i + 1) % path.length], p)) })
  const count = Math.round(length / link.pitch / 2) * 2, { list } = stations(surface, path, count)
  list.forEach((s, i) => {
    let f = s
    if (link.twist) { const c = Math.cos(i * link.twist), d = Math.sin(i * link.twist); f = { ...s, b: s.b.map((v, k) => v * c + s.n[k] * d), n: s.n.map((v, k) => v * c - s.b[k] * d) } }
    const w = surface.weights(s.p)
    for (const kind of ['gold', 'ice']) if (link[kind]) out.add(kind, link[kind], f, w)
  })
  if (spec.pendant) hangPendant(out, surface, spec, link, path)
  const parts = out.done()
  return { parts, pivot: path[path.length / 2], length, triangles: Object.values(parts).reduce((n, g) => n + g.index.count / 3, 0) }
}

function hangPendant(out, surface, spec, link, path) {
  const { shape, width, depth } = spec.pendant, low = path[path.length / 2], tall = shape.height * width
  // the bail's lower end goes into the plate, wherever the plate's edge is under it
  const ring = spec.width * 1.75, wide = spec.width * 0.92, bite = ring * 0.08, drop = ring * 0.76 - bite + topAt(shape.case || shape.plate, wide * 0.3 / width) * width
  // lie against the chest: tilt with it, then stand off until no part of the plate goes into the cloth
  const spots = []
  for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) spots.push([i / 8 * width, j / 4 * tall])
  const y0 = low[1] - drop, depthAt = (x, y) => surface.front(x, y)
  let top = -9, bottom = -9
  for (const x of [-0.3, 0, 0.3]) { top = Math.max(top, depthAt(x * width, y0 + tall / 2)); bottom = Math.max(bottom, depthAt(x * width, y0 - tall / 2)) }
  const n = unit([0, Math.max(-0.6, Math.min(0.75, (bottom - top) / tall)), 1]), t = [1, 0, 0], b = cross(n, t)
  let off = -9
  for (const [x, y] of spots) off = Math.max(off, depthAt(x, y0 + b[1] * y) - b[2] * y)
  const p = [0, y0, off + 0.0025], w = surface.weights([0, y0 + tall * 0.35, off], 0.03), f = { p, t, b, n }
  if (shape.case) {
    // The badge and leather backing share one print. Map the front face upright.
    const holder = plate({ plate: shape.case, face: [] }, width, depth).body
    holder.uv = []
    for (let i = 0; i < holder.pos.length; i += 3)
      holder.uv.push(0.5 + holder.pos[i] / width, 0.5 + holder.pos[i + 1] / tall)
    out.add('dark', holder, f, w, 1)
  } else {
    const { body, top: stones } = plate(shape, width, depth)
    out.add('gold', body, f, w, 1)
    if (shape.face.length) out.add('ice', stones, f, w, 1)
  }
  const loop = bail(spec.width, wide, ring, link.thick * 2 + 0.012), up = [low[0], low[1] - ring * 0.26, low[2] + 0.001]
  const g = { p: up, t, b, n }
  for (const kind of ['gold', 'ice']) out.add(kind, loop[kind], g, w, 0.35)
}

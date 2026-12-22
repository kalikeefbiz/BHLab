// Loose cargo trousers with thigh pockets and a belt, from the base jeans: each leg is resampled as a clean
// tube, let out, and given a layout that mega_cloth.py paints.
import { read, pieces, smoothNormals } from './garment.mjs'
import { polar, ramp, table } from './jacket.mjs'

const TAU = 2 * Math.PI
export const ATLAS = { leg: [0, 0, 0.62, 1], flap: [0.64, 0.01, 0.99, 0.13], pocket: [0.64, 0.15, 0.99, 0.45], belt: [0.64, 0.47, 0.99, 0.53], plain: [0.66, 0.57, 0.97, 0.75] }
const into = ([a, b, c, d], u, v) => [a + (c - a) * u, b + (d - b) * v]

/** loose: how much each height is let out, metres. */
export async function cargos({ loose = [[0.05, 0.020], [0.2, 0.024], [0.45, 0.020], [0.7, 0.012], [0.86, 0.004], [0.91, -0.004]], hem = 0.062, name = 'Cargos' } = {}) {
  const src = await read('Denim'), P = pieces(src).map(t => t.map(i => src.tris[i])), parts = []
  for (const leg of P.slice(0, 2)) {
    const used = [...new Set(leg.flatMap(t => t.v))].map(i => src.verts[i]), s = Math.sign(used.reduce((a, v) => a + v.p[0], 0))
    const line = Array.from({ length: 44 }, (_, k) => { const y = 0.1 + k * 0.02, near = used.filter(v => Math.abs(v.p[1] - y) < 0.022), lim = q => [Math.min(...near.map(v => v.p[q])), Math.max(...near.map(v => v.p[q]))]; return near.length ? [y, ...[0, 2].map(q => { const [a, b] = lim(q); return (a + b) / 2 })] : null }).filter(Boolean)
    const axis = y => { const k = Math.min(line.length - 1.001, Math.max(0, (y - 0.1) / 0.02)), i = Math.floor(k), u = k - i; return [1, 2].map(q => line[i][q] * (1 - u) + line[i + 1][q] * u) }
    const skin = polar(src.verts, leg, axis, 120, 220), top = 0.942
    const point = (th, y, off = 0) => {
      const yy = Math.max(y, 0.108), [cx, cz] = axis(yy), r = skin.r(th, yy) + table(loose, y) + off, x = cx + r * Math.sin(th)
      return [s * Math.max(0.0015, s * x), y, cz + r * Math.cos(th)]
    }
    const from = (th, y) => { const v = skin.near(th, Math.max(y, 0.108)); return { w: v.w, m: Array.from(v.m) } }
    const grid = (cols, rows, f, region, flip) => {
      const verts = [], tris = []
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const [th, y, off] = f(i / cols, j / rows); verts.push({ p: point(th, y, off), ...from(th, y), uv: into(region, i / cols, j / rows) }) }
      const id = (i, j) => j * (cols + 1) + i
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) tris.push({ v: [id(i, j), id(i, j + 1), id(i + 1, j)] }, { v: [id(i + 1, j), id(i, j + 1), id(i + 1, j + 1)] })
      if (flip) tris.forEach(t => t.v.reverse())
      return { verts, tris }
    }
    // u runs front to back across the outside of the leg on both legs, so one painting serves both
    const out = s * Math.PI / 2, G = grid(44, 56, (u, v) => [out + s * (u - 0.5) * TAU, top + (hem - top) * v ** 0.97, 0], ATLAS.leg, s < 0)
    // normals meet across the seam inside the leg
    const n = smoothNormals(G.verts, G.tris)
    for (let j = 0; j <= 56; j++) { const a = j * 45, b = a + 44, m = n[a].map((x, k) => x + n[b][k]), l = Math.hypot(...m); n[a] = n[b] = m.map(x => x / l) }
    parts.push({ name, material: 'cloth', ...G, normals: n })
    // pocket and flap: raised patches whose borders drop to the cloth
    const patch = (cols, rows, wide, y0, y1, high, region) => grid(cols, rows, (u, v) => {
      const iu = Math.min(1, Math.max(0, (u * cols - 1) / (cols - 2))), iv = Math.min(1, Math.max(0, (v * rows - 1) / (rows - 2))), edge = u === 0 || u === 1 || v === 0 || v === 1
      return [out + s * (iu - 0.5) * wide, y0 + (y1 - y0) * iv, edge ? 0.0008 : high * (0.75 + 0.5 * Math.sin(Math.PI * iu) * (0.4 + 0.6 * iv))]
    }, region, s < 0)
    const R = skin.r(out, 0.62) + 0.014
    parts.push({ name, material: 'cloth', ...patch(12, 12, 0.150 / R, 0.690, 0.515, 0.009, ATLAS.pocket) })
    parts.push({ name, material: 'cloth', ...patch(12, 6, 0.162 / R, 0.702, 0.640, 0.0145, ATLAS.flap) })
  }
  // the seat between the legs
  const seat = P[2], map = new Map(), V = []
  const F = seat.map(t => ({ v: t.v.map(i => { if (!map.has(i)) { map.set(i, V.length); const v = src.verts[i]; V.push({ ...v, p: [v.p[0], v.p[1] + Math.max(0, 0.9 - v.p[1]) * 0.5, v.p[2] * (1 - 0.22 * ramp(0.925, 0.87, v.p[1]))], uv: into(ATLAS.plain, 0.5 + v.p[0] * 2, 0.5) }) } return map.get(i) }) }))
  parts.push({ name, material: 'cloth', verts: V, tris: F })
  return parts
}

/** A belt round the hips under the shirt's hem, with a plate buckle. */
export async function belt({ y0 = 0.905, y1 = 0.939, name = 'Belt' } = {}) {
  const src = await read('Denim'), P = pieces(src), all = P.slice(0, 3).flat().map(i => src.tris[i]), hip = polar(src.verts, all, () => [0, -0.012], 180, 240, 0.85, 0.96), C = 72, verts = [], tris = [], prof = [[y0, 0.005], [y0 + 0.001, 0.009], [y1 - 0.001, 0.009], [y1, 0.005]]
  const mid = (y0 + y1) / 2, girth = (i, y) => hip.r(i / C * TAU, y)
  const R = [girth(0, mid)]
  for (let i = 0; i <= C; i++) { const th = i / C * TAU, q = hip.near(th, mid)
    prof.forEach(([y, o], j) => { const k = (girth(i - 1, y) + girth(i, y) + girth(i + 1, y)) / 3; verts.push({ p: [(k + o) * Math.sin(th), y, -0.012 + (k + o) * Math.cos(th)], w: q.w, m: Array.from(q.m), uv: into(ATLAS.belt, i / C, 1 - j / 3) }) }) }
  for (let i = 0; i < C; i++) for (let j = 0; j < 3; j++) { const a = i * 4 + j; tris.push({ v: [a, a + 4, a + 5] }, { v: [a, a + 5, a + 1] }) }
  // buckle: a stiff bevelled plate, and two keepers beside it
  const z = -0.012 + R[0] + 0.009, w = hip.near(0, mid).w, B = { verts: [], tris: [] }
  const box = (cx, hw, y, hh, d, bev) => { const zz = z - 0.35 * cx * cx * 14, s = [[hw, hh, 0], [hw, hh, d - bev], [hw - bev, hh - bev, d]], o = B.verts.length
    s.forEach(([a, b, e]) => [[-a, -b], [a, -b], [a, b], [-a, b]].forEach(([x, h]) => B.verts.push({ p: [cx + x, y + h, zz + e], w, m: new Array(13).fill(0) })))
    for (let k = 0; k < 2; k++) for (let i = 0; i < 4; i++) { const a = o + k * 4 + i, b = o + k * 4 + (i + 1) % 4; B.tris.push({ v: [a, b, b + 4] }, { v: [a, b + 4, a + 4] }) }
    B.tris.push({ v: [o + 8, o + 9, o + 10] }, { v: [o + 8, o + 10, o + 11] }) }
  box(0, 0.033, mid - 0.001, 0.021, 0.0075, 0.006); box(0, 0.021, mid - 0.001, 0.010, 0.0105, 0.004); box(0.052, 0.0035, mid, 0.0185, 0.004, 0.001); box(0.085, 0.0035, mid, 0.0185, 0.004, 0.001)
  const F = { verts: [], tris: [] }; for (const t of B.tris) { F.tris.push({ v: t.v.map(i => F.verts.push(B.verts[i]) - 1) }) } // hard edges
  return [{ name, material: 'cloth', verts, tris }, { name, material: 'jewel-gold', ...F }]
}

// A zip track jacket with a stand collar, worn open, from the base hoodie: its body is resampled as a clean
// sheet (so it can carry a printed cloth), the hood and drawstrings go, and a collar, lining and zip are added.
// Sleeves keep the hoodie's own folds. The texture layout below is what mega_cloth.py paints.
import { read, pieces, smoothNormals, lerpWeights } from './garment.mjs'
import { bind } from '../../character/3/rig.js'

const AXIS = -0.008, TAU = 2 * Math.PI
export const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
export const table = (rows, x) => { for (let i = 1; i < rows.length; i++) if (x <= rows[i][0] || i === rows.length - 1) { const [a, p] = rows[i - 1], [b, q] = rows[i]; return p + (q - p) * ramp(a, b, x) } }
// atlas regions, in 0..1 with v down: [u0, v0, u1, v1]
export const ATLAS = { body: [0, 0, 1, 0.55], sleeve: [0, 0.56, 0.62, 1], collar: [0.64, 0.57, 0.99, 0.66], lining: [0.66, 0.70, 0.80, 0.84], zip: [0.64, 0.90, 0.99, 0.93] }
const into = ([a, b, c, d], u, v) => [a + (c - a) * u, b + (d - b) * v]

/** Outermost radius of a set of triangles by angle and height, with the nearest point's weights and correctives. */
export function polar(verts, tris, axis = () => [0, AXIS], A = 180, H = 200, lo, hi) {
  lo ??= Math.min(...tris.flatMap(t => t.v.map(i => verts[i].p[1]))); hi ??= Math.max(...tris.flatMap(t => t.v.map(i => verts[i].p[1])))
  const R = new Float64Array(A * (H + 1)), at = new Int32Array(A * (H + 1)).fill(-1)
  for (const { v } of tris) {
    const q = v.map(i => { const p = verts[i].p, [cx, cz] = axis(p[1]); return [Math.atan2(p[0] - cx, p[2] - cz) / TAU * A, (p[1] - lo) / (hi - lo) * H, Math.hypot(p[0] - cx, p[2] - cz)] })
    for (let k = 1; k < 3; k++) q[k][0] -= Math.round((q[k][0] - q[0][0]) / A) * A
    const D = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (Math.abs(D) < 1e-10) continue
    for (let j = Math.max(0, Math.ceil(Math.min(...q.map(x => x[1])) - .01)); j <= Math.min(H, Math.max(...q.map(x => x[1])) + .01); j++)
      for (let i = Math.ceil(Math.min(...q.map(x => x[0]))); i <= Math.max(...q.map(x => x[0])); i++) {
        const b = ((i - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (j - q[0][1])) / D, c = ((q[1][0] - q[0][0]) * (j - q[0][1]) - (i - q[0][0]) * (q[1][1] - q[0][1])) / D, a = 1 - b - c
        if (a < -.02 || b < -.02 || c < -.02) continue
        const k = (i % A + A) % A + A * j, r = a * q[0][2] + b * q[1][2] + c * q[2][2]
        if (r > R[k]) { R[k] = r; at[k] = v[a > b ? (a > c ? 0 : 2) : b > c ? 1 : 2] }
      }
  }
  const look = (th, y) => { const a = (th / TAU * A % A + A) % A, h = Math.min(H - 1e-6, Math.max(0, (y - lo) / (hi - lo) * H)); return [Math.floor(a), Math.floor(h), a % 1, h % 1] }
  return {
    lo, hi,
    r(th, y) { const [i, j, u, v] = look(th, y); let s = 0, t = 0; for (const [d, e, w] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]]) { const q = R[(i + d) % A + A * (j + e)]; if (q) { s += q * w; t += w } } return t > 1e-6 ? s / t : 0 },
    near(th, y) { const [i, j] = look(th, y); for (let d = 0; d < 40; d++) for (const e of [0, 1, -1, 2, -2, 4, -4]) for (const s of [1, -1]) { const k = (i + s * d + A * 9) % A + A * Math.min(H, Math.max(0, j + e)); if (at[k] >= 0) return verts[at[k]] } return null },
  }
}

export async function jacket({ open, collar = {}, push = 0.055, name = 'TrackJacket' }) {
  const hood = await read('Hoodie'), P = pieces(hood).map(t => t.map(i => hood.tris[i])), body = polar(hood.verts, P[0])
  const at = (th, y) => { const r = body.r(th, y); return [r * Math.sin(th), y, AXIS + r * Math.cos(th)] }
  // the front edge: x of the opening by height -> angle
  const edge = y => { let th = 0.35; for (let i = 0; i < 40; i++) { const r = body.r(Math.max(th, 0.33), y); th = (th + Math.asin(Math.min(0.95, table(open, y) / r))) / 2 } return th }
  const COLS = 84, ROWS = 40, verts = [], tris = [], id = (i, j) => j * (COLS + 1) + i
  const C = { base: 0.108, front: 0.074, height: 0.062, flare: 0.022, neck: 1.53, ...collar }
  // each column runs up the body to the neck line; rows are spaced along the cloth, not by height
  const footAt = t => C.base * Math.sin(t) ** 2 + (Math.cos(t) > 0 ? C.front : C.base * 0.93) * Math.cos(t) ** 2
  // the body ends where the shoulder has narrowed to the collar's foot
  const neckAt = th => { let y = 1.42; while (y < C.neck && body.r(th, y) > footAt(th)) y += 0.001; return y }
  const rowsOf = (f, sg) => {
    const th = y => { const e = edge(Math.min(y, 1.45)); return e + (Math.PI - e) * f }, y1 = neckAt(th(1.45)), line = [], M = 200
    let len = 0, prev
    for (let k = 0; k <= M; k++) {
      const y = body.lo + (y1 - body.lo) * k / M, t = th(y); let p = at(t, y)
      const r = Math.max(footAt(t), Math.hypot(p[0], p[2] - AXIS)); p = [r * Math.sin(t), y, AXIS + r * Math.cos(t)]
      if (prev) len += Math.hypot(...p.map((v, i) => v - prev[i])); prev = p; line.push({ p, t, y, len })
    }
    return Array.from({ length: ROWS + 1 }, (_, j) => { const s = len * j / ROWS; let k = 1; while (k < M && line[k].len < s) k++; const a = line[k - 1], b = line[k], u = Math.min(1, (s - a.len) / (b.len - a.len || 1)); return { p: a.p.map((v, i) => (v + (b.p[i] - v) * u) * (i ? 1 : sg)), t: (a.t + (b.t - a.t) * u) * sg, y: a.y + (b.y - a.y) * u } })
  }
  const cols = Array.from({ length: COLS + 1 }, (_, i) => { const u = i / COLS * 2 - 1; return rowsOf(1 - Math.abs(u), u < 0 ? 1 : -1) }) // his left edge, round the back, his right edge
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
    const q = cols[i][j], from = body.near(q.t, Math.min(q.y, 1.49)), d = Math.min(i, COLS - i) / COLS
    const lift = 0.004 + 0.007 * Math.exp(-d * 26) * ramp(0.95, 1.05, q.y)                 // the open edges stand off the shirt
    const s = Math.hypot(q.p[0], q.p[2] - AXIS)
    verts.push({ p: [q.p[0] * (1 + lift / s), q.p[1], AXIS + (q.p[2] - AXIS) * (1 + lift / s)], w: from.w, m: Array.from(from.m), uv: into(ATLAS.body, i / COLS, 1 - j / ROWS) })
  }
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) tris.push({ v: [id(i, j), id(i + 1, j), id(i + 1, j + 1)] }, { v: [id(i, j), id(i + 1, j + 1), id(i, j + 1)] })
  // collar: stands on the neck line, leans out, and falls open at the front
  const CR = 6, c0 = verts.length
  for (let j = 0; j <= CR; j++) for (let i = 0; i <= COLS; i++) {
    const b = verts[id(i, ROWS)], h = j / CR, th = Math.abs(cols[i][ROWS].t), fr = ramp(1.5, 0.75, th)
    const r = Math.hypot(b.p[0], b.p[2] - AXIS), out = C.flare * h + 0.020 * fr * h * h + 0.004 * Math.sin(Math.PI * h), up = C.height * h * (1 - 0.18 * fr) - 0.004 * fr * h
    verts.push({ p: [b.p[0] * (1 + out / r) + Math.sign(b.p[0]) * 0.012 * fr * h, b.p[1] + up, AXIS + (b.p[2] - AXIS) * (1 + out / r * (1 - 0.6 * fr))], w: b.w, m: b.m.map(v => v * (1 - h)), uv: into(ATLAS.collar, i / COLS, 1 - h) })
  }
  const cid = (i, j) => c0 + j * (COLS + 1) + i
  for (let j = 0; j < CR; j++) for (let i = 0; i < COLS; i++) tris.push({ v: [cid(i, j), cid(i + 1, j), cid(i + 1, j + 1)] }, { v: [cid(i, j), cid(i + 1, j + 1), cid(i, j + 1)] })
  // shared normals across the body-collar seam
  const all = smoothNormals(verts, tris.map(t => ({ v: t.v.map(i => i >= c0 && i < c0 + COLS + 1 ? id(i - c0, ROWS) : i) })))
  for (let i = 0; i <= COLS; i++) all[cid(i, 0)] = all[id(i, ROWS)]
  const parts = [{ name, material: 'cloth', verts, tris, normals: all }]

  // lining: the inside, where an open jacket shows it
  const L = { verts: [], tris: [] }, seen = new Map(), T = 0.0035
  const inner = i => { if (!seen.has(i)) { seen.set(i, L.verts.length); const v = verts[i]; L.verts.push({ ...v, p: v.p.map((x, k) => x - all[i][k] * T), uv: into(ATLAS.lining, (i % 13) / 12, (i % 7) / 6), n: all[i].map(x => -x) }) } return seen.get(i) }
  const band = 11
  tris.forEach(({ v }) => { const c = v.map(i => i >= c0 ? 0 : Math.min(i % (COLS + 1), COLS - i % (COLS + 1))), r = v.map(i => i >= c0 ? ROWS : Math.floor(i / (COLS + 1))); if (Math.min(...c) <= band || Math.min(...r) >= ROWS - 5 || v.some(i => i >= c0)) L.tris.push({ v: [inner(v[0]), inner(v[2]), inner(v[1])] }) })
  parts.push({ name, material: 'cloth', ...L, normals: L.verts.map(v => v.n) })

  // zip: a flat gold tape along both front edges and round the collar's top, closing the gap to the lining
  const rim = [...Array(ROWS + 1).keys()].map(j => id(0, j)).concat([...Array(CR).keys()].map(j => cid(0, j + 1)), [...Array(COLS - 1).keys()].map(i => cid(i + 1, CR)), [...Array(CR + 1).keys()].map(j => cid(COLS, CR - j)), [...Array(ROWS).keys()].map(j => id(COLS, ROWS - 1 - j)))
  const Z = { verts: [], tris: [], normals: [] }; let run = 0
  rim.forEach((i, k) => {
    const v = verts[i], a = verts[rim[Math.max(0, k - 1)]].p, b = verts[rim[Math.min(rim.length - 1, k + 1)]].p, t = b.map((x, q) => x - a[q]), l = Math.hypot(...t), n = all[i]
    if (k) run += Math.hypot(...v.p.map((x, q) => x - verts[rim[k - 1]].p[q]))
    const side = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]].map(x => x / l) // away from the cloth
    const wide = 0.0042
    ;[[-wide, 0.0012, 0], [0.0016, 0.0016, 0.5], [0.0016, -T - 0.001, 0.8], [-wide, -T - 0.0012, 1]].forEach(([s, h, u]) => {
      Z.verts.push({ p: v.p.map((x, q) => x - side[q] * s + n[q] * h), w: v.w, m: v.m, uv: into(ATLAS.zip, (run / 0.03) % 1, u) })
      Z.normals.push(h > 0 ? n.map((x, q) => (s > 0 ? x - side[q] : x) / (s > 0 ? Math.SQRT2 : 1)) : n.map((x, q) => (s > 0 ? -x - side[q] : -x) / (s > 0 ? Math.SQRT2 : 1)))
    })
    if (k) for (let c = 0; c < 3; c++) { const o = 4 * (k - 1) + c, u0 = (run - l / 2) / 0.03, uvs = q => into(ATLAS.zip, (q ? 1 : 0), [0, .5, .8, 1][c]); Z.tris.push({ v: [o, o + 1, o + 5] }, { v: [o, o + 5, o + 4] }) }
  })
  Z.tris.forEach(t => { const [a, b, c] = t.v.map(i => Z.verts[i].p), u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], m = Z.normals[t.v[1]]; if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) t.v.reverse() })
  parts.push({ name, material: 'zip', ...Z })

  // sleeves: the hoodie's, with a layout along the arm (0 = top of the sleeve faces out)
  for (const side of [1, 2]) {
    const S = P[side], s = Math.sign(S.reduce((a, t) => a + hood.verts[t.v[0]].p[0], 0)), g = s > 0 ? '.L' : '.R'
    const J = ['upperArm', 'forearm', 'hand'].map(n => bind[n + g].toArray()), d1 = J[1].map((v, k) => v - J[0][k]), d2 = J[2].map((v, k) => v - J[1][k]), l1 = Math.hypot(...d1), l2 = Math.hypot(...d2)
    const place = p => {
      const a = p.reduce((x, v, k) => x + (v - J[0][k]) * d1[k], 0) / l1, b = p.reduce((x, v, k) => x + (v - J[1][k]) * d2[k], 0) / l2
      const k = ramp(-0.05, 0.05, a - l1), along = a * (1 - k) + (l1 + b) * k, dir = d1.map((v, i) => v / l1 * (1 - k) + d2[i] / l2 * k), foot = J[0].map((v, i) => (v + d1[i] / l1 * a) * (1 - k) + (J[1][i] + d2[i] / l2 * b) * k)
      const o = p.map((v, i) => v - foot[i]), out = [s * -dir[1] * s, dir[0], 0], L2 = Math.hypot(...out), top = s * (o[0] * -dir[1] + o[1] * dir[0]) / L2
      return [Math.atan2(o[2], top), along, dir]
    }
    const map = new Map(), V = [], F = S.map(t => ({ v: t.v.map(i => { if (!map.has(i)) { map.set(i, V.length); V.push({ ...hood.verts[i] }) } return map.get(i) }) }))
    const n = smoothNormals(V, F), q = V.map(v => place(v.p)), lo = Math.min(...q.map(x => x[1])), hi = Math.max(...q.map(x => x[1]))
    // pushed up the forearm: the cloth bunches from the elbow down, and the cuff opens to the thicker arm there
    V.forEach((v, i) => { const [, a, dir] = q[i], k = ramp(0.22, hi, a), shift = push * k; v.p = v.p.map((x, j) => x - dir[j] * shift + v.n[j] * (0.003 + 0.007 * k * (push / 0.055))) })
    for (const t of F) { const a = t.v.map(i => q[i][0]); for (let k = 1; k < 3; k++) a[k] -= Math.round((a[k] - a[0]) / TAU) * TAU; const m = (a[0] + a[1] + a[2]) / 3, sh = -Math.round(m / TAU) * TAU; t.uv = t.v.map((i, k) => into(ATLAS.sleeve, (q[i][1] - lo) / (hi - lo), Math.min(1, Math.max(0, (a[k] + sh) / TAU + 0.5)))) }
    parts.push({ name, material: 'cloth', verts: V, tris: F, normals: n })
  }
  return parts
}

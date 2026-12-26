// Lay a necklace on whoever is wearing it. The surface is read from the meshes they have on (tee, skin),
// already in their own body shape, so the same chain fits a skinny kid, a heavy man or a woman without
// any per-body numbers, and still fits after a head or an outfit is rebuilt.
// Pure functions, no renderer: they run in the page and in node.
import { names } from '../character/3/rig.js'

export const AXIS = -0.008                                   // the neck's own axis: x = 0, z = AXIS
const A = 128, H = 116, LOW = 1.02, TOP = 1.6, REACH = 0.34  // grid: angle x height, metres
const LIMB = new Set(names.map((n, i) => /^(upperArm|forearm|twist|hand|index|middle|ring|little|thumb)/.test(n) ? i : -1))

/** How far the clothes or skin stand out from the neck axis, by angle (0 = front) and height. */
export class Surface {
  /** meshes: [{ geometry, top }] in the wearer's rest pose. `top` ignores anything above that height. */
  constructor(meshes) {
    const R = this.R = new Float32Array(A * H), near = this.near = new Int32Array(A * H).fill(-1)
    this.meshes = meshes
    meshes.forEach(({ geometry: g, top = TOP }, m) => {
      const P = g.attributes.position, J = g.attributes.skinIndex, W = g.attributes.skinWeight, I = g.index
      const arm = i => { let s = 0; for (let k = 0; k < 4; k++) if (LIMB.has(J.getComponent(i, k))) s += W.getComponent(i, k); return s }
      const count = I ? I.count : P.count, at = k => I ? I.getX(k) : k
      for (let t = 0; t < count; t += 3) {
        const v = [at(t), at(t + 1), at(t + 2)], y = v.map(i => P.getY(i))
        if (Math.max(...y) < LOW || Math.min(...y) > top || v.some(i => arm(i) > 0.6)) continue
        const r = v.map(i => Math.hypot(P.getX(i), P.getZ(i) - AXIS))
        if (Math.max(...r) > REACH) continue
        const a = v.map(i => Math.atan2(P.getX(i), P.getZ(i) - AXIS) / (2 * Math.PI) * A)
        for (let k = 1; k < 3; k++) a[k] -= Math.round((a[k] - a[0]) / A) * A
        const h = y.map(q => (q - LOW) / (TOP - LOW) * H)
        const area = (a[1] - a[0]) * (h[2] - h[0]) - (a[2] - a[0]) * (h[1] - h[0])
        if (Math.abs(area) < 1e-9) continue
        const e = 0.02
        for (let j = Math.max(0, Math.ceil(Math.min(...h))); j <= Math.min(H - 1, Math.max(...h)); j++)
          for (let i = Math.ceil(Math.min(...a)); i <= Math.max(...a); i++) {
            const v1 = ((i - a[0]) * (h[2] - h[0]) - (a[2] - a[0]) * (j - h[0])) / area
            const v2 = ((a[1] - a[0]) * (j - h[0]) - (i - a[0]) * (h[1] - h[0])) / area, v0 = 1 - v1 - v2
            if (v0 < -e || v1 < -e || v2 < -e) continue
            const c = (i % A + A) % A + A * j, d = v0 * r[0] + v1 * r[1] + v2 * r[2]
            if (d > R[c]) { R[c] = d; near[c] = m * 1e6 + v[v0 > v1 ? (v0 > v2 ? 0 : 2) : v1 > v2 ? 1 : 2] }
          }
      }
    })
    if (!R.some(r => r)) throw Error('Nothing to hang a chain on: no torso mesh was given')
    // fill holes from above and below, then soften to what a chain can feel (it bridges small folds)
    for (let i = 0; i < A; i++) for (const step of [1, -1]) {
      let last = -1
      for (let j = step > 0 ? 0 : H - 1; j >= 0 && j < H; j += step) {
        const c = i + A * j
        if (R[c]) last = c; else if (last >= 0) { R[c] = R[last]; near[c] = near[last] }
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      const S = R.slice()
      for (let j = 1; j < H - 1; j++) for (let i = 0; i < A; i++) {
        const l = (i + A - 1) % A, r = (i + 1) % A
        const mean = (S[l + A * j] + S[r + A * j] + S[i + A * (j - 1)] + S[i + A * (j + 1)] + 2 * S[i + A * j]) / 6
        R[i + A * j] = Math.max(mean, S[i + A * j] - 0.0015)
      }
    }
  }
  cell(x, y, z) {
    const a = Math.atan2(x, z - AXIS) / (2 * Math.PI) * A + A, h = Math.min(H - 1.001, Math.max(0, (y - LOW) / (TOP - LOW) * H))
    return [a, h]
  }
  radius(a, h) {
    const i = Math.floor(a), j = Math.floor(h), u = a - i, v = h - j, R = this.R, l = i % A, r = (i + 1) % A
    return (R[l + A * j] * (1 - u) + R[r + A * j] * u) * (1 - v) + (R[l + A * (j + 1)] * (1 - u) + R[r + A * (j + 1)] * u) * v
  }
  /** How far forward the chest is at a point seen from the front. */
  front(x, y) {
    let z = 0.1
    for (let i = 0; i < 12; i++) { const r = this.radius(...this.cell(x, y, AXIS + z)); z = (z + Math.sqrt(Math.max(1e-6, r * r - x * x))) / 2 }
    return AXIS + z
  }
  /** Signed clearance of a point, and the outward direction of the surface there. */
  test(p) {
    const [a, h] = this.cell(...p), r = Math.hypot(p[0], p[2] - AXIS) || 1e-6, d = 0.75
    const hi = Math.min(H - 1.001, h + d), lo = Math.max(0, h - d)
    const Ra = (this.radius(a + d, h) - this.radius(a + A - d, h)) / (2 * d * 2 * Math.PI / A)
    const Ry = (this.radius(a, hi) - this.radius(a, lo)) / ((hi - lo) * (TOP - LOW) / H)
    const s = p[0] / r, c = (p[2] - AXIS) / r, t = -Ra / r
    const n = [s + t * c, -Ry, c - t * s], l = Math.hypot(...n)
    return { gap: (r - this.radius(a, h)) / l, n: n.map(v => v / l) }
  }
  /** Bone weights of the cloth under a point, averaged over a small patch so a stiff piece rides it calmly. */
  weights(p, size = 0.012) {
    const sum = new Map(), [a, h] = this.cell(...p), da = size / 0.1 / (2 * Math.PI) * A, dh = size / (TOP - LOW) * H
    for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = Math.round(a + u * da + A) % A + A * Math.min(H - 1, Math.max(0, Math.round(h + v * dh))), id = this.near[c]
      if (id < 0) continue
      const g = this.meshes[Math.floor(id / 1e6)].geometry, i = id % 1e6
      for (let k = 0; k < 4; k++) { const j = g.attributes.skinIndex.getComponent(i, k), w = g.attributes.skinWeight.getComponent(i, k); if (w) sum.set(j, (sum.get(j) || 0) + w) }
    }
    const top = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), t = top.reduce((s, x) => s + x[1], 0) || 1
    return { joints: [0, 1, 2, 3].map(k => top[k]?.[0] ?? 0), weights: [0, 1, 2, 3].map(k => (top[k]?.[1] ?? 0) / t) }
  }
}

/** A closed loop of rope dropped round the neck: returns points, starting at the nape. */
function hang(surface, length, thick, load) {
  const N = 84, seg = length / N, P = [], O = []
  // start above the collar, lifted at the back, wide enough to go round
  for (let i = 0; i < N; i++) {
    const a = Math.PI + i / N * 2 * Math.PI, r = length / (2 * Math.PI), front = Math.cos(a)
    P.push([Math.sin(a) * r * 0.8, 1.565 - 0.03 * front, AXIS + front * r]); O.push([...P[i]])
  }
  const mass = i => 1 + (load && Math.abs(i - N / 2) < 2 ? load : 0)
  for (let step = 0; step < 260; step++) {
    const damp = step < 180 ? 0.965 : 0.8
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { const v = (P[i][k] - O[i][k]) * damp; O[i][k] = P[i][k]; P[i][k] += v - (k === 1 ? 0.0002 : 0) }
    // people wear a chain up against the neck: draw the back and sides in, the front hangs free
    for (const p of P) { const s = Math.min(1, Math.max(0, (0.06 - p[2]) / 0.09)) * 0.00022, r = Math.hypot(p[0], p[2] - AXIS) || 1; p[0] -= s * p[0] / r; p[2] -= s * (p[2] - AXIS) / r }
    for (let it = 0; it < 8; it++) {
      for (let i = 0; i < N; i++) {
        const p = P[i], q = P[(i + 1) % N], d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d) || 1e-9
        const wp = 1 / mass(i), wq = 1 / mass((i + 1) % N), f = (l - seg) / l / (wp + wq)
        for (let k = 0; k < 3; k++) { p[k] += d[k] * f * wp; q[k] -= d[k] * f * wq }
      }
      if (it % 3 === 0) for (const p of P) {
        const { gap, n } = surface.test(p), push = thick - gap
        if (push > 0) for (let k = 0; k < 3; k++) p[k] += n[k] * push
      }
    }
    // rubbing on cloth: what touches loses most of its slide
    if (step > 150) for (let i = 0; i < N; i++) if (surface.test(P[i]).gap < thick + 0.0008) for (let k = 0; k < 3; k++) O[i][k] += (P[i][k] - O[i][k]) * 0.12
  }
  // drawn in behind the neck, spare rope bunches up at the nape: pull it straight there
  for (let turn = 0; turn < 60; turn++) {
    const was = P.map(p => [...p])
    for (let i = 0; i < N; i++) {
      const w = 0.5 * Math.min(1, Math.max(0, (AXIS - 0.015 - was[i][2]) / 0.02)), a = was[(i + N - 1) % N], b = was[(i + 1) % N]
      if (w) for (let k = 0; k < 3; k++) P[i][k] += w * ((a[k] + b[k]) / 2 - was[i][k])
    }
    if (turn % 4 === 3) for (const p of P) if (p[2] < AXIS - 0.015) { const { gap, n } = surface.test(p); if (gap < thick) for (let k = 0; k < 3; k++) p[k] += n[k] * (thick - gap) }
  }
  // left and right hang the same
  return P.map((p, i) => { const q = P[(N - i) % N]; return [(p[0] - q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2] })
}

/**
 * drop: how far below the pit of the neck the front of the chain hangs (metres, on the wearer's rest body).
 * The length is worked out for this neck and chest, as a jeweller would size it.
 */
export function drape(surface, { drop, thick, load = 0 }) {
  const want = 1.475 - drop
  let lo = 0.4, hi = 1.25, path
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) / 2
    path = hang(surface, mid, thick, load)
    const low = path[path.length / 2][1]
    if (Math.abs(low - want) < 0.002) break
    if (low > want) lo = mid; else hi = mid
  }
  return path
}

/** Evenly spaced places along the path: { p, t (along), n (out from the body), b (across) }. */
export function stations(surface, path, count) {
  const N = path.length, at = [0]
  for (let i = 0; i < N; i++) at.push(at[i] + Math.hypot(...path[i].map((v, k) => path[(i + 1) % N][k] - v)))
  const total = at[N], point = s => {
    s = (s % total + total) % total
    let i = 0; while (i < N - 1 && at[i + 1] <= s) i++
    const u = (s - at[i]) / (at[i + 1] - at[i]); return path[i].map((v, k) => v + (path[(i + 1) % N][k] - v) * u)
  }
  const step = total / count, out = []
  for (let i = 0; i < count; i++) {
    const s = i * step, p = point(s), t = unit(sub(point(s + step * 0.8), point(s - step * 0.8)))
    out.push({ p, t, raw: surface.test(p).n })
  }
  out.forEach((o, i) => { // neighbours turn together, so the links lie like one band
    let n = [0, 0, 0]
    for (const [d, w] of [[-2, 1], [-1, 2], [0, 3], [1, 2], [2, 1]]) n = n.map((v, k) => v + w * out[(i + d + count) % count].raw[k])
    const along = dot(n, o.t); o.n = unit(n.map((v, k) => v - along * o.t[k])); o.b = cross(o.n, o.t)
  })
  return { list: out, step, total }
}

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

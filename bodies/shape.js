// Reshape one point of Astra's A01 body (or of any garment fitted to it) into a body type.
// Pure functions with no renderer: the page runs them in the browser, tools/bodies/build.mjs in node.
// If Astra's base body changes, nothing here needs redoing: the same map is applied to the new one.
import { warp as woman, SHAPE, SEG, project } from '../tools/female/shape.mjs'
import { shape as heavy, reweight, ramp } from './h01.js'

export { reweight }
const kind = {}
for (const n of ['upperArm', 'forearm', 'twist', 'hand', ...['index', 'middle', 'ring', 'little', 'thumb'].flatMap(d => [1, 2, 3, 4].map(i => d + i))]) kind[n] = 'arm'
for (const n of ['thigh', 'shin', 'foot', 'toe', 'tip']) kind[n] = 'leg'
kind.head = kind.jaw = 'head'
const plain = n => n.replace(/\.[LR]$/, '')
// loose clothes keep part of their size on a thinner body, so they hang baggy instead of shrinking
const LOOSE = { hoodie: 0.6, denim: 0.65, tee: 0.8 }
const ease = (f, cloth) => f < 1 && LOOSE[cloth] ? 1 - (1 - f) * LOOSE[cloth] : f

// smooth curve through the torso rows, plus a last row that follows the shoulder joints
function curve(rows, k, y) {
  if (y <= rows[0][0]) return rows[0][k]
  for (let i = 1; i < rows.length; i++) if (y < rows[i][0]) return rows[i - 1][k] + (rows[i][k] - rows[i - 1][k]) * ramp(rows[i - 1][0], rows[i][0], y)
  return rows.at(-1)[k]
}

// ---- a man's shoulders and chest ----
// A01's shoulders are a level shelf: 1.50 m high all the way out to x = 0.23. These numbers turn it into a slope from
// the neck down to the arm, with collarbones and a chest carrying the width instead. Joints stay where they are.
const bell = (x, c, r) => Math.exp(-(((x - c) / r) ** 2))
const LINE = [[0.045, 0], [0.085, 0.02], [0.125, 0.017], [0.165, 0.003], [0.21, -0.016], [0.275, -0.034], [0.33, -0.036]] // how far the top moves, by x
function top(u) {
  for (let i = 1; i < LINE.length; i++) if (u < LINE[i][0]) return LINE[i - 1][1] + (LINE[i][1] - LINE[i - 1][1]) * ramp(LINE[i - 1][0], LINE[i][0], u)
  return LINE.at(-1)[1]
}
/** The step after a type's own map, in that type's proportions. Use it alone on a model already shaped as the type. */
export function builder(type) {
  const b = type.build
  if (!b) return null
  const wide = 1 + type.shoulder / 0.201 // the frame's width against A01's
  return (p, inf, cloth) => {
    let [x, y, z] = p
    if (y < 1.1 || y > 1.62) return p
    let arm = 0, lower = 0, head = 0
    for (const [n, w] of inf) { const k = plain(n); if (k === 'upperArm') arm += w; else if (kind[k] === 'arm') lower += w; else if (kind[k] === 'head') head += w }
    const s = Math.sign(x), body = 1 - lower - head
    if (body <= 0) return p
    const u = Math.abs(x) / wide, front = ramp(0.0, 0.05, z)
    // the cap of the shoulder is rounder and sits closer in
    const cap = b.slope * 0.24 * ramp(0.19, 0.27, u) * ramp(1.2, 1.4, y) * arm
    x -= s * cap * (Math.abs(x) - 0.201 * wide)
    // the line from the neck to the arm
    y += b.slope * body * top(u) * ramp(1.385 - 0.09 * ramp(0.19, 0.25, u), 1.49, y) * ramp(1.6, 1.53, y)
    // chest: a plate that is fullest low and outward, ends in a clear edge, and parts at the breastbone
    const across = ramp(0, 0.05, u) * ramp(0.175, 0.105, u), up = ramp(1.28, 1.322, y) * ramp(1.465, 1.375, y)
    // every cloth layer moves by the same amount, or the tee comes through the hoodie; only skin gets the fine grooves
    const skin = cloth === 'body'
    let out = 0.0115 * across * up
    if (skin) out -= 0.004 * bell(u, 0, 0.016) * bell(y, 1.36, 0.06) + 0.003 * bell(y, 1.272, 0.014) * bell(u, 0.085, 0.05)
    out *= b.chest * (1 - arm)
    // collarbones: from the notch at the throat, out and slightly up to the point of the shoulder
    const t = ramp(0.012, 0.03, u) * ramp(0.2, 0.165, u), bone = 1.452 + 0.13 * (u - 0.02) - 0.012 * Math.sin(Math.PI * Math.min(1, u / 0.18))
    const d = y - bone
    let ridge = 0.0075 * bell(d, 0, skin ? 0.0095 : 0.016) // cloth hangs over the bone in a wider, softer line
    if (skin) ridge -= 0.0065 * bell(d, 0.021, 0.012) * bell(u, 0.09, 0.05) + 0.003 * bell(d, -0.02, 0.012)
    out += b.collar * ridge * t
    if (skin) out -= b.collar * 0.005 * bell(u, 0, 0.013) * bell(y, 1.462, 0.012) // the notch
    z += body * front * out
    return [x, y, z]
  }
}

/** The point map for a type: (p, [[bone, weight], ...], cloth) => p. Bones move by shift() below. */
export function shaper(type) {
  const map = proportions(type), build = builder(type)
  return build ? (p, inf, cloth = 'body') => build(map(p, inf, cloth), inf, cloth) : map
}
/** A type's map without the shoulders-and-chest step. Model files are saved in this shape; the step is added when drawn. */
export function proportions(type) {
  const female = type.base === 'F01' && { ...SHAPE, ...type.female }
  const own = type.base === 'H01' ? 0 : 1            // H01's own map already moves its joints
  const top = 1 + own * type.shoulder / 0.201
  const rows = type.torso && [...type.torso, [1.45, top, 1]]
  const girth = type.girth || {}, neck = type.neck || 1, head = type.head || 1
  const by = type.bellyY || 1.07
  return (p, inf, cloth = 'body') => {
    if (female) p = woman(p, inf, cloth, female)
    else if (type.base === 'H01') p = heavy(p)
    let [x, y, z] = p
    const u = Math.abs(x), s = Math.sign(x)
    let dx = 0, dy = 0, dz = 0, trunk = 0
    for (const [name, w] of inf) {
      if (!w) continue
      const b = plain(name), k = kind[b]
      if (!k) { trunk += w; continue }
      if (k === 'head') { dx += w * (head - 1) * x; dy += w * (head - 1) * (y - 1.6); dz += w * (head - 1) * (z - 0.004); continue }
      const side = name.endsWith('.L') ? 1 : -1
      dx += w * side * own * (k === 'arm' ? type.shoulder : type.hip * ramp(0, 0.06, u))
      let f = ease(girth[b] ?? (k === 'arm' ? girth.hand : 1) ?? 1, cloth) - 1
      // thin legs fill back in toward the crotch, so the thighs still meet the hips
      if (b === 'thigh' && f < 0) f *= 1 - 0.6 * ramp(0.7, 0.9, y)
      if (!f) continue
      const joint = own ? 0 : side * (k === 'arm' ? type.shoulder : type.hip)
      const q = project([x - joint, y, z], SEG[name])
      // thighs may thicken outward, forward and back, but not through each other
      const inner = k === 'leg' && f > 0 ? ramp(0, 0.075, u) : 1
      dx += w * f * inner * (x - joint - q[0]); dy += w * f * (y - q[1]) * (k === 'leg' ? 0 : 1); dz += w * f * (z - q[2])
    }
    if (trunk) {
      const W = rows ? curve(rows, 1, y) : 1 + (top - 1) * ramp(1.2, 1.45, y), D = rows ? curve(rows, 2, y) : 1
      dx += trunk * x * (ease(W, cloth) - 1)
      dz += trunk * (z + 0.01) * (ease(D, cloth) - 1)
      if (type.belly) {
        const v = y > by ? Math.exp(-(((y - by) / 0.13) ** 2)) : Math.exp(-(((y - by) / 0.09) ** 2))
        const lump = v * ramp(-0.02, 0.09, z) * ramp(0.18, 0.03, u)
        dz += trunk * type.belly * lump; dy -= trunk * 0.2 * type.belly * lump
      }
    }
    x += dx; y += dy; z += dz
    // neck, by position so collars and chains come with it
    if (neck !== 1) {
      const r = Math.hypot(x, z + 0.008), k = 1 + (neck - 1) * ramp(1.4, 1.47, y) * ramp(1.63, 1.57, y) * (1 - ramp(0.09, 0.14, r))
      x *= k; z = -0.008 + (z + 0.008) * k
    }
    return [x, y, z]
  }
}

/** Metres a joint moves sideways on this type (character/3/rig.json is the A01 position). */
export function shift(type, joint) {
  const k = kind[plain(joint)]
  if (k !== 'arm' && k !== 'leg') return 0
  return (joint.endsWith('.L') ? 1 : -1) * (k === 'arm' ? type.shoulder : type.hip)
}

/** Which garment rules a mesh follows, by its name. */
export const clothOf = mesh => /Hoodie/.test(mesh) ? 'hoodie' : /Crewneck|Chain/.test(mesh) ? 'tee' : /Denim/.test(mesh) ? 'denim' : 'body'

/** Reshape a whole mesh. Arrays are flat; influences(i) gives [[bone, weight], ...]. Returns new arrays. */
export function reshape(type, pos, nrm, influences, cloth, map = shaper(type)) {
  const f = map, P = new Float32Array(pos.length), N = new Float32Array(pos.length), h = 1e-4, quick = type.base === 'A01'
  for (let i = 0; i < pos.length; i += 3) {
    const p = [pos[i], pos[i + 1], pos[i + 2]], inf = influences(i / 3)
    // a head only changes size, so its normals stay (hair is most of a character's points)
    if (quick && p[1] > 1.65 && inf.every(([n, w]) => !w || n === 'head' || n === 'jaw')) {
      P.set(f(p, inf, cloth), i); N.set([nrm[i], nrm[i + 1], nrm[i + 2]], i)
      continue
    }
    const q = f(p, inf, cloth)
    // the map's own slope turns the normal (cofactor matrix of the Jacobian)
    const c = [0, 1, 2].map(a => { const r = [...p]; r[a] += h; const v = f(r, inf, cloth); return [v[0] - q[0], v[1] - q[1], v[2] - q[2]] })
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
    const k = [cross(c[1], c[2]), cross(c[2], c[0]), cross(c[0], c[1])]
    const n = [0, 1, 2].map(a => k[0][a] * nrm[i] + k[1][a] * nrm[i + 1] + k[2][a] * nrm[i + 2]), l = Math.hypot(...n) || 1
    for (let a = 0; a < 3; a++) { P[i + a] = q[a]; N[i + a] = n[a] / l }
  }
  return { position: P, normal: N }
}

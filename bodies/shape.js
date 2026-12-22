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

/** The point map for a type: (p, [[bone, weight], ...], cloth) => p. Bones move by shift() below. */
export function shaper(type) {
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
export function reshape(type, pos, nrm, influences, cloth) {
  const f = shaper(type), P = new Float32Array(pos.length), N = new Float32Array(pos.length), h = 1e-4
  for (let i = 0; i < pos.length; i += 3) {
    const p = [pos[i], pos[i + 1], pos[i + 2]], inf = influences(i / 3)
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

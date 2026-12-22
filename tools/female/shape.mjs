// Female shaping of Astra's body. The skeleton stays exactly where it is (character/3/rig.json),
// so motion, poses, grip and the 68-joint skin carry over unchanged. Only the flesh moves:
//   1. girth per bone: each vertex is pulled toward (or pushed from) the bones it is weighted to,
//      blended by its skin weights, so garments that copied the body's weights move with the skin;
//   2. smooth position-based shaping: wider hips and seat, narrower waist and ribcage, breasts.
// Every step is a smooth one-to-one map, so a layer that sits outside the body stays outside it.
// Metres, +Y up, +Z forward, +X the character's left.
import rig from '../../character/3/rig.json' with {type: 'json'}

export const SHAPE = {
  // girth factors (1 = unchanged), per bone without its side suffix
  girth: {
    upperArm: 0.84, forearm: 0.88, twist: 0.88, hand: 0.9,
    index1: 0.9, index2: 0.9, index3: 0.9, middle1: 0.9, middle2: 0.9, middle3: 0.9,
    ring1: 0.9, ring2: 0.9, ring3: 0.9, little1: 0.9, little2: 0.9, little3: 0.9,
    thumb1: 0.9, thumb2: 0.9, thumb3: 0.9,
    thigh: 1.04, shin: 0.95, clavicle: 0.88,
  },
  neck: 0.84,           // neck girth; by position so collars and the chain come in with it
  head: 0.93,           // whole head, about the head joint
  jaw: 0.9,             // extra narrowing of the lower face
  hips: 0.13,           // added half-width at the widest hip (fraction)
  seat: 0.006,          // metres the buttocks move back
  waist: 0.9,           // width factor at the waist
  waistDepth: 0.94,
  deltoid: 0.76,        // shoulder caps pulled in toward the shoulder joint
  rib: 0.89,            // width factor across ribcage and upper back
  shoulder: 0.024,      // metres the top of the shoulders drops (softer slope)
  breast: 0.064,        // forward projection at the apex, metres
  // garments bridge across the cleavage and drape below the bust instead of tucking under
  cloth: {body: [0, 1], tee: [0.55, 1.8], hoodie: [0.85, 2.6]},
}

const bind = Object.fromEntries(Object.entries(rig).map(([n, [p, v]]) => [n, v]))
const parent = Object.fromEntries(Object.entries(rig).map(([n, [p]]) => [n, p]))
const childOf = {}
for (const n in parent) if (parent[n] && !childOf[parent[n]]) childOf[parent[n]] = n
// segment end for each bone: its first child, or a short extension for end bones
function segment(n) {
  const a = bind[n]
  let b = childOf[n] && bind[childOf[n]]
  if (n.startsWith('hand')) b = bind['middle1' + n.slice(-2)]
  if (n.startsWith('twist')) b = bind['hand' + n.slice(-2)]
  if (!b) { const p = bind[parent[n]]; b = a.map((v, i) => v + (v - p[i]) * 0.6) }
  return [a, b]
}
export const SEG = Object.fromEntries(Object.keys(bind).map(n => [n, segment(n)]))
const base = n => n.replace(/\.[LR]$/, '')

const g = (a, w) => Math.exp(-((a / w) ** 2))
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const band = (lo0, lo1, hi1, hi0, x) => step(lo0, lo1, x) * (1 - step(hi1, hi0, x))

export function project(p, [a, b]) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const L = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / L))
  return [a[0] + t * d[0], a[1] + t * d[1], a[2] + t * d[2]]
}

// p: [x,y,z]; inf: [[boneName, weight],...]; cloth: 'body'|'tee'|'hoodie'
export function warp(p, inf, cloth = 'body', S = SHAPE) {
  let [x, y, z] = p
  // 1. girth by bone
  let dx = 0, dy = 0, dz = 0
  for (const [n, w] of inf) {
    if (!w) continue
    const k = base(n)
    if (k === 'head') {
      const h = bind.head, f = S.head - 1
      dx += w * f * (x - h[0]); dy += w * f * (y - h[1] - 0.06); dz += w * f * (z - h[2])
      dx += w * (S.jaw - 1) * x * band(1.53, 1.56, 1.64, 1.7, y)
      continue
    }
    const f = S.girth[k]
    if (!f || f === 1) continue
    const q = project(p, SEG[n])
    dx += w * (f - 1) * (x - q[0]); dy += w * (f - 1) * (y - q[1]); dz += w * (f - 1) * (z - q[2])
  }
  x += dx; y += dy; z += dz
  // neck girth about the neck axis; fades out into the shoulders and under the jaw
  {
    const nz = -0.008, r = Math.hypot(x, z - nz)
    const k = 1 + (S.neck - 1) * band(1.4, 1.46, 1.57, 1.63, y) * (1 - step(0.085, 0.13, r))
    x *= k; z = nz + (z - nz) * k
  }
  const ax = Math.abs(x), sx = Math.sign(x)
  // torso-only mask by distance from the midline (arms hang outside 0.22 m below the chest)
  const torso = 1 - step(0.13, 0.215, ax)
  // 2a. hips and upper thighs wider, widest near the greater trochanter (y 0.90)
  const hipW = S.hips * band(0.6, 0.84, 0.95, 1.1, y)
  x += sx * ax * hipW * (1 - step(0.2, 0.3, ax))
  // seat
  z -= S.seat * band(0.76, 0.86, 0.94, 1.02, y) * step(0.0, 0.09, -z) * g(ax - 0.07, 0.09)
  // 2b. waist
  const wb = band(0.98, 1.06, 1.12, 1.24, y) * torso
  x *= 1 + (S.waist - 1) * wb
  z = (z + 0.005) * (1 + (S.waistDepth - 1) * wb) - 0.005
  // 2c. ribcage and upper back narrower, shoulders softer
  const rb = band(1.16, 1.24, 1.4, 1.5, y) * (1 - step(0.15, 0.23, ax))
  x *= 1 + (S.rib - 1) * rb
  y -= S.shoulder * g(ax - 0.13, 0.08) * band(1.38, 1.46, 1.56, 1.6, y)
  // shoulder caps: pull toward the shoulder joint (joints stay put)
  {
    const s = bind['upperArm.L'], bx = Math.abs(x), px = bx - s[0], py = y - s[1], pz = z - s[2]
    const r = Math.hypot(px, py, pz), m = (1 - step(0.05, 0.13, r)) * step(0.1, 0.16, bx) * (1 - S.deltoid)
    x = sx * (s[0] + px * (1 - m)); y = s[1] + py * (1 - m); z = s[2] + pz * (1 - m)
  }
  // 2d. breasts: two lobes, fuller below the apex; garments bridge and drape
  const [bridge, drape] = S.cloth[cloth] || S.cloth.body
  const cy = 1.31, cx = 0.094
  const vy = y > cy ? g(y - cy, 0.062) : g(y - cy, 0.046 * drape)
  let lobe = g(ax - cx, 0.06)
  if (ax < cx) lobe = lobe + (1 - lobe) * bridge
  const front = step(0.02, 0.1, z)
  z += S.breast * vy * lobe * front
  // a little lift and outward set for the lobes
  y += 0.006 * vy * lobe * front
  return [x, y, z]
}

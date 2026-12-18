import { heavy } from './profile.js'
import { V, Q } from './rig.js'

// Approximate normalized segment masses for the reference male body.
// The totals follow de Leva (1996). Torso subdivision, landmarks and
// within-segment offsets are specific to A01. This excludes held props.
const spans = [
  ['pelvis', 'lumbar', 0.46, 0.14],
  ['lumbar', 'spine', 0.55, 0.095],
  ['spine', 'neck', 0.5, 0.1996],
]
for (const s of ['.R', '.L']) {
  for (const [a, b, t, w] of [
    ['upperArm', 'forearm', 0.5772, 0.0271],
    ['forearm', 'hand', 0.4574, 0.0162],
    ['hand', 'middle2', 0.6, 0.0061],
    ['thigh', 'shin', 0.4095, 0.1416],
    ['shin', 'foot', 0.4459, 0.0433],
    ['foot', 'toe', 0.48, 0.0137],
  ])
    spans.push([a + s, b + s, t, w])
}
// H01 estimate, redistributed toward the lower trunk and proximal limbs.
if (heavy) {
  const fractions = [0.154, 0.135, 0.216, ...Array(2).fill([0.031, 0.015, 0.005, 0.132, 0.027, 0.010]).flat()]
  spans.forEach((span, i) => { span[3] = fractions[i] })
}
const temp = V()
export function centreOfMass(rig, out = V()) {
  const joint = rig.b
  out.copy(temp.set(0, 0.053, 0.009).applyQuaternion(joint.head.q).add(joint.head.p)).multiplyScalar(heavy ? 0.055 : 0.0694)
  for (const [a, b, t, w] of spans) out.addScaledVector(temp.copy(joint[a].p).lerp(joint[b].p, t), w)
  // The spine landmarks sit posterior to the mass centroid.
  if (heavy) return out.addScaledVector(temp.set(0, 0, 0.082).applyQuaternion(joint.lumbar.q), 0.135)
    .addScaledVector(temp.set(0, 0, 0.057).applyQuaternion(joint.chest.q), 0.216)
  return out.addScaledVector(temp.set(0, 0, 0.043).applyQuaternion(joint.chest.q), 0.2946)
}

const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
// Convex perimeter in the horizontal plane. Vertices still carry the
// individual contact heights for the on-screen overlay across stairs.
export function perimeter(points, hull = []) {
  hull.length = 0
  points.sort((a, b) => a.x - b.x || a.z - b.z)
  const n = points.length
  if (n < 3) {
    hull.push(...points)
    return hull
  }
  const add = (p, anchor) => {
    while (hull.length >= anchor + 2 && cross(hull.at(-2), hull.at(-1), p) <= 1e-10) hull.pop()
    hull.push(p)
  }
  for (const p of points) add(p, 0)
  const end = hull.length - 1
  for (let i = n - 2; i >= 0; i--) add(points[i], end)
  hull.pop()
  return hull
}
export function supportMargin(p, hull) {
  if (hull.length < 3) return null
  let nearest = Infinity,
    sign = 1
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i],
      b = hull[(i + 1) % hull.length],
      dx = b.x - a.x,
      dz = b.z - a.z
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    if (cross(a, b, p) < 0) sign = -1
    nearest = Math.min(nearest, (a.x + t * dx - p.x) ** 2 + (a.z + t * dz - p.z) ** 2)
  }
  return sign * Math.sqrt(nearest)
}

// Read back the currently loaded density on CPU. The runtime skinner
// and the QA reference use independent paths. No WebGL synchronization.
export class SoleProbe {
  constructor(geometry) {
    const { position, normal, skinIndex, skinWeight } = geometry.attributes
    this.indices = skinIndex.array
    this.weights = skinWeight.array
    this.samples = []
    this.com = V()
    this.hull = []
    this.contacts = []
    this.feet = ['R', 'L'].map((side) => ({ side, low: V(), gap: Infinity, contacts: 0 }))
    this.real = Q()
    this.dual = Q()
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) >= 0.13) continue
      const rest = V().fromBufferAttribute(position, i)
      const deltas = []
      for (let j = 0; j < 13; j++) {
        const v = geometry.attributes['correct' + (j >> 2)].array[4 * i + (j & 3)] * 1e-6
        if (v) deltas.push([j, v])
      }
      this.samples.push({
        base: i * 4,
        rest,
        normal: deltas.length ? V().fromBufferAttribute(normal, i) : null,
        deltas,
        foot: this.feet[+(rest.x > 0)],
        p: V(),
      })
    }
  }
  // The caller has already computed the DQ palette for this frame.
  sample(source) {
    const { rig, world } = source
    const pal = rig.palette,
      ix = this.indices,
      weights = this.weights,
      r = this.real,
      d = this.dual
    centreOfMass(rig, this.com)
    this.contacts.length = 0
    for (const foot of this.feet) {
      foot.gap = Infinity
      foot.contacts = 0
    }
    for (const { base, rest, normal, deltas, p, foot } of this.samples) {
      const ref = ix[base] * 8
      r.set(0, 0, 0, 0)
      d.set(0, 0, 0, 0)
      for (let k = 0; k < 4; k++) {
        let w = weights[base + k]
        if (!w) break
        const j = ix[base + k] * 8
        if (
          k &&
          pal[ref] * pal[j] +
            pal[ref + 1] * pal[j + 1] +
            pal[ref + 2] * pal[j + 2] +
            pal[ref + 3] * pal[j + 3] <
            0
        )
          w = -w
        r.x += pal[j] * w
        r.y += pal[j + 1] * w
        r.z += pal[j + 2] * w
        r.w += pal[j + 3] * w
        d.x += pal[j + 4] * w
        d.y += pal[j + 5] * w
        d.z += pal[j + 6] * w
        d.w += pal[j + 7] * w
      }
      const norm = 1 / r.length()
      r.set(r.x * norm, r.y * norm, r.z * norm, r.w * norm)
      p.copy(rest)
      for (const [k, w] of deltas) p.addScaledVector(normal, rig.morph[k] * w)
      p.applyQuaternion(r)
      d.multiply(r.conjugate())
      p.x += 2 * norm * d.x
      p.y += 2 * norm * d.y
      p.z += 2 * norm * d.z
      const height = world.height(p.x, p.z)
      const gap = p.y - height
      if (gap < foot.gap) {
        foot.low.copy(p)
        foot.low.y = height
        foot.gap = gap
      }
      if (gap >= -0.015 && gap <= 0.008) {
        p.y = height
        foot.contacts++
        this.contacts.push(p)
      }
    }
    perimeter(this.contacts, this.hull)
    this.margin = supportMargin(this.com, this.hull)
    return this
  }
}

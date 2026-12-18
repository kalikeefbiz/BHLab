import { heavy } from './profile.js'
import heavySamples from './heavy-support.json' with { type: 'json' }
import samples from './support.json' with { type: 'json' }
import { V, Q, names } from './rig.js'
// Resolve region membership and palette offsets once at startup.
const region = names.map((name) =>
  name.includes('.') ? (/^(thigh|shin|foot|toe)/.test(name) ? 'leg' : 'arm') + name.at(-1) : 'body',
)
const points = new Int16Array(samples.length * 11)
for (let i = 0; i < samples.length; i++) points.set((heavy ? heavySamples : samples)[i], 11 * i)
const r = Q(),
  dual = Q(),
  p = V()
// Minimum signed clearance over extremal vertices of each bone region.
// Use the same antipodal convention as the visible surface. This small
// support cloud intentionally omits muscle displacements.
export function clearanceByPart(rig, world, floor = Infinity, correction = null, centre = null) {
  const pal = rig.skin()
  // Side contact and ground support have different normals. A sample
  // entering a tall wall must never lift the actor to the wall's top.
  const nearby = []
  if (correction && centre) {
    correction.set(0, 0, 0)
    for (const b of world.blocks) {
      if (b.rise || b.h <= floor + 0.26) continue
      const dx = centre.x - b.x,
        dz = centre.z - b.z
      const sx = Math.abs(dx) - b.w * 0.5,
        sz = Math.abs(dz) - b.d * 0.5
      if (Math.max(sx, sz) > 1.34) continue
      const key = sx > sz ? 'x' : 'z'
      const sign = Math.sign(key === 'x' ? dx : dz) || 1
      nearby.push({ b, key, sign, edge: b[key] + sign * (0.012 + (key === 'x' ? b.w : b.d) * 0.5) })
    }
  }
  const output = { body: Infinity, legL: Infinity, legR: Infinity, armL: Infinity, armR: Infinity }
  for (let k = 0; k < points.length; k += 11) {
    let a = 0,
      b = 0,
      c = 0,
      d = 0,
      x = 0,
      y = 0,
      z = 0,
      t = 0
    const base = points[k + 3] * 8
    for (let i = 0; i < 4; i++) {
      const j = points[k + i + 3] * 8
      let w = points[k + i + 7]
      if (!w) break
      if (
        pal[base] * pal[j] +
          pal[base + 1] * pal[j + 1] +
          pal[base + 2] * pal[j + 2] +
          pal[base + 3] * pal[j + 3] <
        0
      )
        w = -w
      x += w * pal[j]
      y += w * pal[j + 1]
      z += w * pal[j + 2]
      t += w * pal[j + 3]
      a += w * pal[j + 4]
      b += w * pal[j + 5]
      c += w * pal[j + 6]
      d += w * pal[j + 7]
    }
    const inv = 1 / Math.sqrt(x * x + y * y + z * z + t * t)
    r.set(x * inv, y * inv, z * inv, t * inv)
    dual.set(a * inv, b * inv, c * inv, d * inv)
    p.set(points[k] * 0.001, points[k + 1] * 0.001, points[k + 2] * 0.001).applyQuaternion(r)
    dual.multiply(r.conjugate())
    p.x += 2 * dual.x
    p.y += 2 * dual.y
    p.z += 2 * dual.z
    const part = region[points[k + 3]]
    const surface = world.height(p.x, p.z)
    output[part] = Math.min(output[part], p.y - (surface > floor + 0.26 ? floor : surface))
    for (const { b, key, sign, edge } of nearby) {
      if (p.y > b.h || (b.type === 'stand' && p.y < b.h - 0.065)) continue
      if (key === 'x' ? Math.abs(p.z - b.z) > b.d * 0.5 : Math.abs(p.x - b.x) > b.w * 0.5) continue
      const depth = sign * (edge - p[key])
      if (depth > 0 && depth > sign * correction[key]) correction[key] = sign * depth
    }
  }
  return output
}

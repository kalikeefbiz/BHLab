import { V, rot, bind, suffix, digits, clamp, mix, smooth, along } from './rig.js'

export const props = [
  { name: 'Rod', radius: 0.019, span: 0, height: 0.27 },
  { name: 'Drum', radius: 0.032, span: 0, height: 0.17 },
  { name: 'Case', radius: 0.018, span: 0.388, height: 0.188 },
  { name: 'Tracker', radius: 0.017, span: 0.304, height: 0.162 },
]
// Use the chord of each phalanx to find a tangent on the padded cylinder.
// The centre is below the metacarpals in the local palm plane. Segment
// angles accumulate from MCP to DIP, so a wide grip leaves the tips open.
const centre = (radius) => 0.09 + 0.011 * smooth(0.019, 0.032, radius)
export function curlAngles(name, side, radius) {
  const bends = []
  const wrist = bind['hand' + side]
  const base = bind[name + '1' + side]
  const axis = V(side === '.L' ? 0.5 : -0.5, -Math.sqrt(0.75), 0)
  let x = base.clone().sub(wrist).dot(axis) - centre(radius)
  let y = radius + 0.0185
  let prev = 0
  for (let i = 1; i <= 3; i++) {
    const len = bind[name + i + side].distanceTo(bind[name + (i + 1) + side])
    const pad = radius + (name === 'little' ? 0.00789 : 0.00852)
    const tangent = Math.atan2(x, y) + Math.acos(clamp(pad / Math.hypot(x, y)))
    const angle = clamp(tangent, prev, prev + [0, 1.55, 1.83, 1.19][i])
    x += len * Math.cos(angle)
    y -= len * Math.sin(angle)
    bends.push(angle - prev)
    prev = angle
  }
  return bends
}
export function fingers(rig, s, { curl, grip, radius, time, individual, flat = 0, opposition = 0 }) {
  const side = suffix(s)
  let j = 0
  for (const name of digits) {
    const angles = grip > 0 ? curlAngles(name, side, radius) : null
    const flex = individual ? individual[j] : clamp(curl + 0.025 * j + 0.012 * Math.sin(time * 1.7 + j))
    for (let i = 1; i <= 3; i++) {
      const natural = [0, 1.31, 1.64, 1.08][i] * flex * (1 - flat)
      const bend = angles ? mix(natural, angles[i - 1], grip) : natural
      rig.local(name + i + side, rot(0, 0, -s * bend))
    }
    rig.update(rig.b[name + '4' + side])
    j++
  }
  const fold = individual ? individual[4] : mix(curl, 1, Math.max(grip, opposition))
  const wide = smooth(0.018, 0.038, radius)
  const opp = fold * (1 - flat)
  rig.local('thumb1' + side, rot(-0.16 * opp, s * (0.74 - 0.15 * wide) * opp, -s * 0.11 * opp))
  rig.local('thumb2' + side, rot(-0.61 * opp, s * 0.46 * opp, s * 0.15 * opp))
  rig.local('thumb3' + side, rot(-0.43 * opp, s * 0.52 * opp, 0))
  if (grip > 0 || fold > 0.04) {
    // Oppose the thumb around the proximal side. Aim each phalanx from its
    // actual base so changes of length and radius preserve the web space.
    const hand = rig.b['hand' + side]
    const pad = 0.011
    const R = radius + pad + 0.004 * wide
    const proximal = centre(radius) - R
    const targets = [
      [proximal - 0.012, -radius - 0.009, 0.037],
      [centre(radius) - 0.78 * R, -radius - 0.0185 - 0.66 * R, 0.03],
      [centre(radius) - 0.16 * R, -radius - 0.0185 - R, 0.023],
    ]
    for (let i = 0; i < 3; i++) {
      const joint = rig.b['thumb' + (i + 1) + side]
      rig.update(joint)
      const next = rig.b['thumb' + (i + 2) + side]
      const [t, r, z] = targets[i]
      const goal = along(hand.p, V(s * (0.5 * t + 0.8660254 * r), -0.8660254 * t + 0.5 * r, z), hand.q)
      const dir = goal.sub(joint.p).normalize().applyQuaternion(joint.par.q.clone().invert())
      const delta = joint.local.clone().setFromUnitVectors(next.offset.clone().normalize(), dir)
      joint.local.slerp(delta, Math.max(grip, opposition, 0.95 * fold * fold) * (1 - flat))
      rig.update(joint)
    }
  }
  rig.update(rig.b['thumb4' + side])
}
// Object transform to wrist transform, accounting for the palm thickness.
export function wristFor(p, q, s, shape) {
  return along(p, V(s * (shape.span * 0.5 + shape.radius + 0.0185), 0, -centre(shape.radius)), q)
}

// Extent of an oriented grip along one world direction, including its
// end collars. Cases have a flat central shell between the two handles.
export function propExtent(shape, q, direction) {
  const d = direction.clone().applyQuaternion(q.clone().invert())
  const radial = Math.hypot(d.x, d.z)
  const collar = (shape.radius + 0.003) * radial + (Math.abs(d.y) * shape.height) / 2
  if (!shape.span) return collar
  return Math.max(
    (Math.abs(d.x) * shape.span) / 2 + collar,
    (Math.abs(d.x) * (shape.span - 0.155)) / 2 +
      Math.abs(d.y) * (shape.height / 2 + 0.008) +
      Math.abs(d.z) * 0.068,
  )
}

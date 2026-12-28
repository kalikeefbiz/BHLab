// Repeatable geometry checks, independent of GPU readback. Invoke at repo root.
import { writeFileSync } from 'node:fs'
import { Motion, speeds, modes } from '../../character/3/motion.js'
import { V, names, suffix, sides, along } from '../../character/3/rig.js'
import { props, wristFor } from '../../character/3/grip.js'
import { geometry } from './surface.mjs'
import assert from 'node:assert/strict'
const out = { tickHz: 60, tests: {}, hands: {}, gripSequences: {}, volume: {} }
const mm = (n) => Math.round(n * 1e5) / 100
const g = geometry()
const feet = g.filter((p) => p.y < 0.13)

const all = g.filter(() => true)
function start(id, x, z, yaw = 0) {
  const m = new Motion(id)
  if (x != null) {
    m.setOrigin(x, z, yaw)
    m.tick(0)
  }
  return m
}
function evaluate(label, m, n, input, ids = feet, vs = g) {
  let worst = 0,
    maxFloat = 0,
    minHead = Infinity,
    maxInside = 0,
    maxFootGap = 0,
    maxKickGap = 0,
    maxSingle = 0,
    slips = [],
    pivotSlips = [],
    prev = [null, null]
  let worstSample = null
  let lastHip = m.rig.b.pelvis.p.y,
    peakHeightDelta = 0
  const p = V()
  for (let i = 0; i < n; i++) {
    m.tick(1 / 60, input(m, i) || {})
    assert.ok(m.rig.skin().every(Number.isFinite))
    const current = m.rig.b.pelvis.p.y
    peakHeightDelta = Math.max(peakHeightDelta, Math.abs(current - lastHip))
    lastHip = current
    let low = Infinity
    const soles = [Infinity, Infinity]
    for (const j of ids) {
      vs.vertex(j, m.rig, p)
      const h = p.y - m.world.height(p.x, p.z)
      if (h < 0) {
        // A large height difference at a vertical edge may be a small
        // sideways clip. Also report interior depth along the nearest box axis.
        let inside = -p.y
        for (const b of m.world.blocks) {
          const dx = b.w / 2 - Math.abs(p.x - b.x),
            dz = b.d / 2 - Math.abs(p.z - b.z)
          if (dx > 0 && dz > 0)
            inside = Math.max(inside, Math.min(dx, dz, b.h + b.rise * ((p.z - b.z) / b.d + 0.5) - p.y))
        }
        maxInside = Math.max(maxInside, inside)
      }
      if (ids === feet || m.attack?.name === 'kick') {
        const ix = +(vs.v[j * 3] > 0)
        if (vs.v[j * 3 + 1] < 0.13) soles[ix] = Math.min(soles[ix], h)
      }
      if (m.busy === 'roll' && names[vs.ix[j * 4]] === 'head') minHead = Math.min(minHead, h)
      if (h < low) low = h
      if (h < worst) {
        worst = h
        worstSample = [i, names[vs.ix[j * 4]]]
      }
    }
    if (ids === feet) {
      for (const f of m.gait.feet) {
        const toe = m.rig.b['toe' + suffix(f.s)]
        const j = +(f.s > 0)
        const ball = along(toe.p, V(0, -0.027, 0), toe.q)
        if (f.lock) maxSingle = Math.max(maxSingle, soles[j])
        // Retain the original raw ball travel including the time
        // it is airborne. Also measure the currently loaded pivot.
        const heel = f.rock < -0.00001
        const ankle = m.rig.b['foot' + suffix(f.s)]
        const pivot = heel ? along(ankle.p, V(0, -0.081, -0.074), ankle.q) : ball
        if (prev[j] && f.lock) {
          slips.push(prev[j].ball.distanceTo(ball))
          if (prev[j].heel === heel) {
            pivotSlips.push(Math.hypot(prev[j].pivot.x - pivot.x, prev[j].pivot.z - pivot.z))
          }
        }
        prev[j] = f.lock ? { ball, heel, pivot } : null
      }
      if (m.gait.feet.some((f) => f.lock)) maxFloat = Math.max(maxFloat, low)
    }
    if (m.attack?.name === 'kick') maxKickGap = Math.max(maxKickGap, soles[1])
    if (m.busy === 'roll') maxFootGap = Math.max(maxFootGap, low)
  }
  const row = {
    frames: n,
    depthMm: mm(-worst),
    interiorDepthMm: mm(maxInside),
    worstSample,
    peakHipDeltaMm: mm(peakHeightDelta),
  }
  if (minHead < Infinity) {
    row.minHeadClearanceMm = mm(minHead)
    row.maxRollGapMm = mm(maxFootGap)
  }
  if (label === 'Kick') row.maxSupportGapMm = mm(maxKickGap)
  if (slips.length) {
    slips.sort((a, b) => a - b)
    row.maxGapMm = mm(maxFloat)
    row.maxLockedFootGapMm = mm(maxSingle)
    row.maxHorizontalPivotDriftMm = mm(Math.max(0, ...pivotSlips))
    row.maxBallDriftMm = mm(slips.at(-1))
    row.p95BallDriftMm = mm(slips[Math.floor(0.95 * slips.length)])
  }
  out.tests[label] = row
  console.log(label, row.depthMm, row.maxGapMm, row.maxBallDriftMm)
}
for (let i = 0; i < 4; i++) {
  const speed = speeds[i]
  evaluate(modes[i], start(0), Math.ceil((60 * 8) / speed), () => ({ move: V(0, 0, 1), speed }))
}
evaluate('Stairs to ramp', start(1), 535, () => ({ move: V(0, 0, 1), speed: 1.36 }))
evaluate('Stairs down', start(1, 0, 1.5, Math.PI), 265, () => ({ move: V(0, 0, -1), speed: 1.36 }))
evaluate('Uneven', start(1, 3.3, -4, 0), 457, () => ({ move: V(0, 0, 1), speed: 1.36 }))
evaluate('Curb', start(1, -3.3, -4, 0), 368, () => ({ move: V(0, 0, 1), speed: 1.36 }))
evaluate('Reverse', start(0), 220, () => ({ move: V(0, 0, -1), speed: 1.36, strafe: true, heading: 0 }))
evaluate('Strafe', start(0), 220, () => ({ move: V(1, 0, 0), speed: 1.36, strafe: true, heading: 0 }))
evaluate('Sprint reversal', start(0), 220, (_, i) => ({
  move: V(0, 0, i < 75 ? 1 : i < 150 ? -1 : 0),
  speed: 6.6,
}))
for (const [key, id, n, command, spawn] of [
  ['Forward fall', 3, 196, 'fall'],
  ['Backward fall', 3, 196, 'back'],
  ['Brace', 3, 100, 'push'],
  ['Jump', 0, 98, 'jump'],
  ['Vault', 2, 91, 'traverse'],
  ['Climb', 2, 122, 'traverse', [0, 0.02]],
  ['Reverse climb', 2, 124, 'traverse', [0, 3.3, Math.PI]],
  ['Short climb', 2, 128, 'traverse', [-3.4, -1.8]],
  ['Wall-side fall', 3, 203, 'fall', [0.58, 0]],
  ['High wall miss', 2, 258, 'traverse', [3.4, -2.1]],
  ['Squat', 6, 61, 'squat'],
  ['Kick', 5, 64, 'kick'],
  ['Roll', 0, 49, 'roll'],
]) {
  const m = start(id, ...(spawn || []))
  if (command === 'roll') m.action = { name: 'roll', t: 0, speed: 5.5, dir: V(0, 0, 1) }
  else m.do(command)
  evaluate(key, m, n, () => {}, all)
}
for (const [name, startZ, when] of [
  ['Interrupted vault', -4.2, 51],
  ['Interrupted pull-up', 0.02, 48],
  ['Interrupted mantle', 0.02, 68],
]) {
  const m = start(2, 0, startZ)
  m.do('traverse')
  evaluate(
    name,
    m,
    when + 211,
    (actor, i) => {
      if (i === when) actor.do('hit')
    },
    all,
  )
}
evaluate('Ledge descent', start(2, 0, 1.11), 135, () => ({ move: V(0, 0, 1) }), all)
evaluate(
  'Sprint jump roll exit',
  start(0, 0, -6),
  191,
  (actor, i) => {
    if (i === 48) actor.do('jump')
    return { move: V(0, 0, 1), speed: 6.6 }
  },
  all,
)
for (const level of ['field', 'study']) {
  const vs = level === 'study' ? geometry(level) : g
  const digits = vs.filter((p) => Math.abs(p.x) > 0.46)
  const p = V()
  for (let i = 0; i < 4; i++) {
    const m = new Motion(i === 3 ? 5 : 4)
    m.prop = i
    if (i < 3) m.place()
    m.do(i === 3 ? 'aim' : 'grasp')
    for (let j = 0; j < 90; j++) m.tick(1 / 60)
    m.rig.skin()
    const shape = props[i],
      o = m.object,
      q = o.q.clone().invert()
    let maxError = 0
    const min = {}
    for (const s of sides) {
      if (s > 0 && !shape.span) continue
      const wrist = m.rig.b['hand' + suffix(s)]
      maxError = Math.max(maxError, wrist.p.distanceTo(wristFor(o.p, o.q, s, shape)))
    }
    for (const j of digits) {
      const sign = Math.sign(vs.v[j * 3])
      if (sign > 0 && !shape.span) continue
      vs.vertex(j, m.rig, p).sub(o.p).applyQuaternion(q)
      if (Math.abs(p.y) > shape.height / 2) continue
      const dist = Math.hypot(p.x - sign * shape.span * 0.5, p.z) - shape.radius
      const name = names[vs.ix[j * 4]].split('.')[0].replace(/[0-9]+/g, '')
      if (['twist', 'forearm'].includes(name)) continue
      min[name] = Math.min(min[name] ?? 999, mm(dist))
    }
    const label = level + ' ' + shape.name
    out.hands[label] = { minimumClearanceMm: min, maxWristErrorMm: mm(maxError) }
    // Dynamic pickup, load transfer, tilt in motion and withdrawal. Also
    // sample a changing upper-body track for the two-handle sensor.
    const actor = new Motion(i === 3 ? 5 : 4)
    actor.prop = i
    if (i !== 3) actor.place()
    actor.do(i === 3 ? 'aim' : 'grasp')
    let worst = 0,
      worstFrame = null,
      stand = 0,
      miss = 0,
      maxHoldError = 0
    for (let frame = 0; frame < 165; frame++) {
      let input = {}
      if (i === 3) {
        if (frame > 38)
          input = {
            look: 0.93 * Math.sin(frame * 0.033),
            elevation: 0.51 * Math.sin(frame * 0.041),
            move: V(1, 0, 0),
            speed: 1.36,
          }
        if (frame === 90) actor.do('pulse')
      } else {
        if (frame === 55) actor.do('tilt')
        if (frame === 134) actor.do('grasp')
        if (frame >= 65 && frame <= 128) input = { move: V(-0.7, 0, -1), speed: 2.65 }
      }
      actor.tick(1 / 60, input)
      actor.rig.skin()
      const item = actor.object
      const inv = item.q.clone().invert()
      const table = actor.world.blocks[0]
      const close = [Infinity, Infinity]
      for (const j of digits) {
        const sign = Math.sign(vs.v[j * 3])
        if (sign > 0 && !shape.span) continue
        vs.vertex(j, actor.rig, p)
        if (table)
          stand = Math.max(
            stand,
            Math.min(
              table.w / 2 - Math.abs(p.x - table.x),
              table.d / 2 - Math.abs(p.z - table.z),
              table.h - p.y,
              p.y - table.h + 0.055,
            ),
          )
        p.sub(item.p).applyQuaternion(inv)
        const y = Math.abs(p.y)
        const r = shape.radius + (y > shape.height / 2 - 0.018 ? 0.003 : 0)
        const d = Math.max(Math.hypot(p.x - sign * shape.span * 0.5, p.z) - r, y - shape.height * 0.5)
        if (d < worst) {
          worst = d
          worstFrame = frame
        }
        close[+(sign > 0)] = Math.min(close[+(sign > 0)], d)
      }
      if (frame >= 46 && frame < 134) {
        for (const s of sides) {
          if (s > 0 && !shape.span) continue
          miss = Math.max(miss, close[+(s > 0)])
          maxHoldError = Math.max(
            maxHoldError,
            actor.rig.b['hand' + suffix(s)].p.distanceTo(wristFor(item.p, item.q, s, shape)),
          )
        }
      }
    }
    out.gripSequences[label] = {
      frames: 165,
      maxHandleDepthMm: mm(-worst),
      worstFrame,
      standDepthMm: mm(stand),
      maxHeldGapMm: mm(miss),
      maxHeldWristErrorMm: mm(maxHoldError),
    }
  }
}
// Whole closed-surface volume. This is a coarse regression signal only.
const points = new Float64Array(g.v.length),
  a = V(),
  b = V(),
  c = V()
function volume(m) {
  if (m) {
    m.rig.skin()
    for (const j of all) g.vertex(j, m.rig, a).toArray(points, j * 3)
  } else points.set(g.v)
  let sum = 0
  for (let k = 0; k < g.indices.length; k += 3) {
    a.fromArray(points, 3 * g.indices[k])
    b.fromArray(points, 3 * g.indices[k + 1])
    c.fromArray(points, 3 * g.indices[k + 2])
    sum += a.dot(b.cross(c))
  }
  return (sum * 1000) / 6
}
const base = volume()
out.volume.bindL = base
for (const [k, id, n] of [
  ['idle', 0, 1],
  ['squat', 6, 85],
  ['raise', 6, 95],
  ['flex', 6, 90],
  ['kick', 5, 22],
  ['fall', 3, 55],
  ['traverse', 2, 46],
]) {
  const m = start(id)
  m.do(k)
  for (let i = 0; i < n; i++) m.tick(1 / 60)
  out.volume[k] = +((volume(m) / base - 1) * 100).toFixed(3)
}
console.log(out.volume)
writeFileSync(new URL('surface-validation.json', import.meta.url), JSON.stringify(out, null, 2) + '\n')
// Regression thresholds track independently observed sequences. They are
// engineering guardrails, not a declaration of production readiness.
for (const [key, depth] of Object.entries({
  Walk: 3,
  Jog: 3,
  Run: 3,
  Sprint: 3,
  'Stairs to ramp': 4,
  'Stairs down': 4,
  Uneven: 9,
  'Sprint reversal': 4,
  'Interrupted vault': 10,
})) {
  assert.ok(out.tests[key].depthMm <= depth, key + ' exceeds measured depth ' + depth + ' mm')
}
for (const [key, sequence] of Object.entries(out.gripSequences)) {
  assert.ok(sequence.maxHandleDepthMm <= 1.5, key + ' exceeds 1.5 mm handle overlap')
  assert.ok(sequence.maxHeldWristErrorMm <= 1, key + ' loses its wrist target')
  assert.ok(sequence.standDepthMm <= 1, key + ' intersects the stand')
}

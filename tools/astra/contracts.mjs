import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Motion, speeds } from '../../character/3/motion.js'
import { props, propExtent } from '../../character/3/grip.js'
import { V, Q, Rig, names, parent, poseSize, rot, Y } from '../../character/3/rig.js'
import { Replay } from '../../character/3/replay.js'
import { player, blend, difference, upperBody, retargetBVH } from '../../character/3/clips.js'
import { geometry } from './surface.mjs'
const step = 1 / 60
function tick(m, t, input) {
  for (let i = 0; i < t; i++) m.tick(step, input)
}
function check(m) {
  assert.ok(m.rig.skin().every(Number.isFinite))
  for (const b of m.rig.list) {
    assert.ok(Math.abs(1 - b.q.lengthSq()) < 1e-5, b.name)
    if (b.par) assert.ok(Math.abs(b.p.distanceTo(b.par.p) - b.length) < 1e-6)
  }
}
test('68 joints, ordered parents, normalized weights, closed and consistently wound surfaces', () => {
  assert.equal(names.length, 68)
  for (const [i, n] of names.entries()) if (i) assert.ok(names.slice(0, i).includes(parent(n)))
  for (const file of ['field', 'study']) {
    const { ix, w, v, indices } = geometry(file)
    assert.ok(ix.every((i) => i < names.length))
    assert.ok(v.every(Number.isFinite))
    for (let i = 0; i < w.length; i += 4)
      assert.ok(Math.abs(w[i] + w[i + 1] + w[i + 2] + w[i + 3] - 1) < 0.00001)
    const edges = new Set()
    for (let i = 0; i < indices.length; i++) {
      const a = indices[i],
        b = indices[i % 3 === 2 ? i - 2 : i + 1]
      assert.notEqual(a, b)
      assert.ok(!edges.has(a * 65536 + b))
      edges.add(a * 65536 + b)
    }
    for (const k of edges) assert.ok(edges.has((k % 65536) * 65536 + Math.floor(k / 65536)))
    assert.equal(v.length / 3 - edges.size / 2 + indices.length / 3, 2)
  }
})
test('controller reaches the four commanded gaits and arrests motion', () => {
  for (const speed of speeds) {
    const m = new Motion()
    tick(m, 62, { move: V(0, 0, 1), speed })
    assert.ok(Math.abs(m.speed - speed) < 1e-6)
    assert.ok(m.pos.z > 1)
    tick(m, 99)
    assert.ok(m.speed < 0.01)
    check(m)
  }
})
test('steps, ramp and vault, followed by a mantle', () => {
  const m = new Motion(1)
  tick(m, 274, { move: V(0, 0, 1) })
  assert.ok(m.floor > 0.85)
  check(m)
  tick(m, 230, { move: V(0, 0, 1) })
  assert.equal(m.floor, 0)
  const v = new Motion(2)
  v.do('traverse')
  assert.equal(v.busy, 'vault')
  tick(v, 110)
  assert.equal(v.busy, undefined)
  v.do('traverse')
  assert.equal(v.busy, 'climb')
  tick(v, 151)
  assert.equal(v.floor, 1.38)
  check(v)
})
test('wall support and opposite ground recoveries remain interruptible', () => {
  const m = new Motion(3)
  m.do('push')
  tick(m, 16)
  assert.ok(m.brace > 0)
  for (const [key, sign] of [
    ['fall', 1],
    ['back', -1],
  ]) {
    const n = new Motion(3)
    n.do(key)
    tick(n, 39)
    assert.equal(n.busy, 'fall')
    assert.equal(n.action.sign, sign)
    n.do('recover')
    tick(n, 127)
    assert.equal(n.busy, undefined)
    check(n)
  }
  const c = new Motion(2)
  c.do('traverse')
  tick(c, 35)
  c.do('hit')
  assert.equal(c.busy, 'fall')
  tick(c, 227)
  check(c)
})
test('momentum selects roll, slow jumps absorb, prop release preserves velocity', () => {
  const m = new Motion()
  m.do('jump')
  tick(m, 50)
  assert.notEqual(m.busy, 'roll')
  const n = new Motion()
  n.pos.z = -3
  n.gait = new n.gait.constructor(n.pos)
  const sprint = { move: V(0, 0, 1), speed: 6.6 }
  tick(n, 52, sprint)
  n.do('jump')
  let roll = false
  for (let i = 0; i < 87; i++) {
    n.tick(step, sprint)
    roll ||= n.busy === 'roll'
  }
  assert.ok(roll)
  const h = new Motion(4)
  h.do('grasp')
  tick(h, 60)
  h.do('tilt')
  tick(h, 30)
  assert.ok(h.object.visible && h.tiltAmount > 0.85)
  tick(h, 30, { move: V(1, 0, 0) })
  h.do('grasp')
  assert.ok(h.object.free && h.object.v.x > 0.7)
  tick(h, 90)
  assert.ok(h.object.p.y + 0.0001 >= propExtent(props[h.prop], h.object.q, Y))
  const resting = h.object.q.clone()
  tick(h, 65, { move: V(0, 0, -1) })
  assert.ok(h.object.q.angleTo(resting) < 0.02)
  check(h)
})
test('pose ring wraps without mutating live pose', () => {
  const n = new Motion(),
    r = new Replay(n.world, 1)
  const pose = new Float32Array(poseSize),
    after = new Float32Array(poseSize)
  for (let i = 0; i < 180; i++) {
    n.tick(step, { move: V(0, 0, 1) })
    r.record(n)
  }
  n.rig.pack(pose)
  const a = r.seek(0).rig.root.z
  assert.equal(r.last, 59)
  assert.ok(r.seek(r.last).rig.root.z - a > 1)
  n.rig.pack(after)
  assert.deepEqual(pose, after)
})
test('animation interchange and upper-body additive layer', async () => {
  const glb = readFileSync('public/astra/Astra.glb')
  const { animations } = await new GLTFLoader().parseAsync(
    glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length),
    '',
  )
  assert.equal(animations.length, 19)
  for (const clip of animations) {
    const p = player(clip)
    assert.ok(
      p
        .sample(p.duration / 2)
        .skin()
        .every(Number.isFinite),
    )
  }
  const walk = player(animations.find((c) => c.name === 'Walk'))
  assert.ok(Math.abs(walk.displacement.z / walk.duration - speeds[0]) < 1e-5)
  const rig = walk.sample(0.3)
  const base = new Rig()
  base.copy(rig)
  const pose = new Rig()
  pose.local('chest', rot(0.1, 0.45, 0.3))
  pose.local('thigh.L', rot(0.6))
  const delta = difference(pose, new Rig())
  blend(rig, delta, 1, { mask: upperBody, additive: true })
  assert.ok(rig.b.chest.local.angleTo(base.b.chest.local) > 0.2)
  assert.ok(rig.b['thigh.L'].local.angleTo(base.b['thigh.L'].local) < 1e-5)
})
test('BVH import with centimetre scaling, explicit mapping and root travel', () => {
  const sample = `HIERARCHY
ROOT Hips
{
 OFFSET 0 0 0
 CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
 JOINT Torso
 {
  OFFSET 0 15 0
  CHANNELS 3 Zrotation Xrotation Yrotation
  End Site
  {
   OFFSET 0 12 0
  }
 }
}
MOTION
Frames: 2
Frame Time: 0.05
0 100 0 0 0 0 0 0 0
0 100 15 0 0 0 0 30 0`
  const data = new BVHLoader().parse(sample)
  const p = retargetBVH(data, { pelvis: 'Hips', lumbar: 'Torso' }, { scale: 0.01 })
  const r = p.sample(0.05)
  assert.ok(Math.abs(r.root.z - 0.15) < 0.00001)
  assert.ok(r.b.lumbar.q.angleTo(Q()) > 0.4)
})
test('seeded turn, input, interruption and impact stress over 10,080 ticks', () => {
  let state = 712
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  const pool = [
    'jump',
    'hit',
    'fall',
    'push',
    'back',
    'recover',
    'traverse',
    'guard',
    'block',
    'kick',
    'punch',
    'flex',
    'raise',
    'squat',
  ]
  for (let id = 0; id < 7; id++) {
    const m = new Motion(id)
    let input = {}
    for (let i = 0; i < 1440; i++) {
      if (i % 18 === 0)
        input = {
          move: V(rand() * 2 - 1, 0, rand() * 2 - 1),
          speed: speeds[Math.floor(rand() * 4)],
          heading: rand() * 6,
          strafe: rand() > 0.5,
        }
      if (i % 37 === 0) m.do(pool[Math.floor(rand() * pool.length)])
      m.tick(step, input)
      if (i % 4 === 0) check(m)
      assert.ok(m.pos.length() < 10)
    }
  }
})
test('pixel budget adapts independently, with a slower resolution increase', async () => {
  const { PixelBudget } = await import('../../character/3/budget.js')
  const p = new PixelBudget()
  const high = p.ratio(3, 390, 664, 1100000)
  for (let k = 0; k < 72; k++) p.observe(65)
  assert.ok(p.ratio(3, 390, 664, 1100000) < high)
  const level = p.scale
  for (let k = 0; k < 96; k++) p.observe(16.67)
  assert.equal(p.scale, level)
  for (let k = 0; k < 24; k++) p.observe(16.67)
  assert.ok(p.scale > level)
  p.change(false)
  for (let k = 0; k < 72; k++) p.observe(70)
  assert.equal(p.ratio(3, 390, 664, 1100000), high)
})
test('elevated spawn establishes both foot supports before the first step', () => {
  const m = new Motion(0, {
    id: 0,
    spawn: V(3, 0, 5),
    height: () => 1.15,
    blocks: [],
    radius: 30,
    heading: Math.PI,
  })
  for (const f of m.gait.feet) assert.equal(f.ground, 1.15)
  tick(m, 20)
  assert.ok(m.rig.b.pelvis.p.y > 2.07)
  assert.equal(m.yaw, Math.PI)
})

test('fingers move independently, ease into a pose and leave the opposite hand unchanged', () => {
  const m = new Motion(6)
  const right = m.rig.b['index2.R'],
    left = m.rig.b['index2.L']
  const neutralLeft = left.local.clone(),
    neutralRight = right.local.clone()
  m.fingers.R[0] = 0.96
  m.tick(step)
  const change = right.local.angleTo(neutralRight)
  assert.ok(change > 0.02 && change < 0.4)
  tick(m, 35)
  assert.ok(right.local.angleTo(neutralRight) > 1)
  assert.ok(left.local.angleTo(neutralLeft) < 0.001)
  check(m)
})

test('an off-centre pickup aligns the body before acquiring both handles', () => {
  const m = new Motion(4)
  m.setOrigin(0.19, -0.19, 0.58)
  m.do('next')
  m.do('next')
  m.do('grasp')
  tick(m, 85)
  assert.equal(m.grip, 1)
  assert.ok(m.pos.length() < 0.001)
  assert.ok(Math.abs(m.yaw) < 0.001)
  const v = m.rig.b['hand.R'].p.distanceTo(m.rig.b['hand.L'].p)
  assert.ok(Math.abs(v - (props[2].span + 2 * props[2].radius + 0.037)) < 0.002)
  check(m)
})

test('a kick waits for support and never unloads the other foot during extension', () => {
  for (const variant of ['idle', 'guard', 'moving']) {
    const m = new Motion(5)
    if (variant === 'guard') {
      m.do('guard')
      tick(m, 70)
    }
    if (variant === 'moving') tick(m, 42, { move: V(0, 0, 1), speed: 4.25 })
    m.do('kick')
    let raised = false
    for (let i = 0; i < 150; i++) {
      m.tick(step, { move: V(0, 0, 1), speed: 1.36 })
      if (m.rig.b['foot.R'].p.y > 0.59) {
        raised = true
        assert.ok(m.gait.feet[1].lock)
        assert.ok(Math.abs(m.rig.b['foot.L'].p.y - 0.084) < 0.012)
      }
    }
    assert.ok(raised)
    assert.equal(m.attack, null)
    check(m)
  }
})

test('different ledge heights and both approaches have continuous exits and landings', () => {
  for (const [x, z, heading, height] of [
    [0, 0.02, 0, 1.38],
    [-3.4, -1.8, 0, 1.04],
    [0, 3.3, Math.PI, 1.38],
  ]) {
    const m = new Motion(2)
    m.setOrigin(x, z, heading)
    m.tick(0)
    m.do('traverse')
    let h = m.rig.b.pelvis.p.y,
      airborne = false
    for (let j = 0; j < 275; j++) {
      m.tick(step, j < 130 ? {} : { move: V(0, 0, Math.cos(heading)) })
      const hip = m.rig.b.pelvis.p.y
      assert.ok(Math.abs(hip - h) < 0.11, `vertical discontinuity at ${x} / ${z} on frame ${j}`)
      if (j === 129) assert.equal(m.floor, height)
      if (j > 130 && m.air > 0.2) airborne = true
      h = hip
    }
    assert.ok(airborne)
    assert.equal(m.floor, 0)
    assert.ok(!m.action)
    check(m)
  }
})

test('walls block side motion without becoming support during a fall', () => {
  const m = new Motion(3)
  m.setOrigin(0.58, 0)
  m.tick(0)
  m.do('fall')
  let h = m.rig.b.pelvis.p.y
  for (let j = 0; j < 203; j++) {
    m.tick(step)
    const y = m.rig.b.pelvis.p.y
    assert.ok(y < 1.02 && Math.abs(y - h) < 0.08)
    h = y
  }
  const v = new Motion(2)
  v.setOrigin(0, -3.25)
  assert.equal(v.rollPathClear(V(0, 0, 1), 5.5), false)
  assert.equal(v.rollPathClear(V(1, 0, 0), 5.5), false)
  check(m)
})

test('interruption during a reach, pull, mantle or vault transitions into a bounded recovery', () => {
  for (const [z, frames] of [
    [-4.2, 51],
    [0.02, 20],
    [0.02, 48],
    [0.02, 68],
    [0.02, 84],
  ]) {
    const m = new Motion(2)
    m.setOrigin(0, z)
    m.tick(0)
    m.do('traverse')
    tick(m, frames)
    m.do('hit')
    assert.equal(m.busy, 'fall')
    let hip = m.rig.b.pelvis.p.clone()
    for (let j = 0; j < 230; j++) {
      m.tick(step)
      assert.ok(hip.distanceTo(m.rig.b.pelvis.p) < 0.145)
      hip.copy(m.rig.b.pelvis.p)
    }
    assert.ok(!m.action)
    assert.ok(Math.abs(hip.y - m.floor - 0.932) < 0.03)
    check(m)
  }
})

test('the device test runs the same motion evaluator across all seven areas', async () => {
  const { Trial, lapTicks } = await import('../../character/3/trial.js')
  const t = new Trial(1)
  const visited = new Set()
  while (t.tick < t.total) {
    const actor = t.actor
    const y = actor.rig.b.pelvis.p.y
    t.advance()
    if (t.tick >= 0 && actor === t.actor) assert.ok(Math.abs(t.actor.rig.b.pelvis.p.y - y) < 0.125)
    if (t.tick % 17 === 0) check(t.actor)
    if (t.tick === 510) assert.equal(t.actor.landing, 0)
    visited.add(t.actor.status)
    // Synthetic timing fixture exercises aggregation only.
    t.record(20, 0.5, 1, 640, 360, 7)
  }
  for (const name of [
    'Walk',
    'Run',
    'Sprint',
    'Jump',
    'roll',
    'vault',
    'climb',
    'Brace',
    'fall',
    'recover',
    'Carry',
    'aim',
    'punch',
    'kick',
    'Flex',
    'Squat',
  ])
    assert.ok(visited.has(name), name)
  const report = t.result()
  assert.ok(report.complete)
  assert.equal(report.measuredTicks, 3600)
  assert.equal(report.areas.length, 7)
  assert.equal(report.overall.count, lapTicks)
  assert.equal(report.overall.effectiveFps, 50)
})

test('slow playback resolves 0.1× subframes and step selects the exact adjacent tick across a wrap', () => {
  const m = new Motion(),
    r = new Replay(m.world, 1)
  for (let i = 0; i < 120; i++) {
    m.tick(step, { move: V(0, 0, 1), speed: 4.35 })
    r.record(m)
  }
  const before = new Float32Array(r.data)
  const p = r.seek(21).rig.b.pelvis.p.clone()
  for (let i = 1; i <= 300; i++) {
    const f = r.seek(21 + i / 10),
      d = f.rig.b.pelvis.p.distanceTo(p)
    assert.ok(d > 0.001 && d < 0.008, String(d))
    p.copy(f.rig.b.pelvis.p)
    check(f)
  }
  assert.deepEqual(before, r.data)
  r.seek(25.6)
  r.step(-1)
  assert.equal(r.cursor, 25)
  r.step(1)
  assert.equal(r.cursor, 26)
  r.seek(0)
  r.step(-1)
  assert.equal(r.cursor, 0)
  r.seek(r.last)
  r.step(1)
  assert.equal(r.cursor, r.last)
  const live = r.sample(42.1)
  assert.ok(live.rig.b.pelvis.p.z < m.rig.b.pelvis.p.z)
  assert.equal(r.cursor, r.last)
})
test('subframe sampling follows short rotation arcs, morphs and prop releases, never a prop teleport', () => {
  const m = new Motion(4),
    r = new Replay(m.world, 2 / 60)
  m.yaw = Math.PI - 0.1
  m.rig.b.head.local.copy(rot(0, m.yaw))
  m.rig.morph[1] = 0
  m.object.p.set(0, 0, 0)
  m.object.q.copy(rot(0, m.yaw))
  r.record(m)
  m.yaw = -Math.PI + 0.1
  m.rig.b.head.local.copy(rot(0, m.yaw))
  m.rig.morph[1] = 1
  m.object.p.x = 0.1
  m.object.q.copy(rot(0, m.yaw))
  r.record(m)
  let f = r.seek(0.5)
  assert.ok(Math.abs(f.yaw - Math.PI) < 1e-5)
  assert.ok(f.rig.b.head.local.angleTo(rot(0, Math.PI)) < 1e-5)
  assert.equal(f.rig.morph[1], 0.5)
  assert.ok(f.object.q.angleTo(rot(0, Math.PI)) < 1e-5)
  assert.ok(Math.abs(f.object.p.x - 0.05) < 1e-6)
  m.prop++
  m.object.p.x = 0.2
  r.record(m)
  f = r.seek(0.8)
  assert.ok(Math.abs(f.object.p.x - 0.1) < 1e-6)
  assert.equal(f.prop, m.prop - 1)
  m.object.p.x = 6
  r.record(m)
  f = r.seek(0.99)
  assert.ok(Math.abs(f.object.p.x - 0.2) < 1e-6)
  assert.equal(r.seek(1).object.p.x, 6)
})

test('mass projection transforms with the body and the foot perimeter has a signed edge distance', async () => {
  const { centreOfMass, perimeter, supportMargin } = await import('../../character/3/balance.js')
  const rig = new Rig()
  const center = centreOfMass(rig)
  assert.ok(center.y > 0.96 && center.y < 1.09)
  assert.ok(Math.abs(center.x) < 1e-8)
  rig.root.set(2, 1, -3)
  const q = rot(0.59, -0.7, 0.8)
  rig.b.root.local.copy(q)
  rig.fk()
  assert.ok(centreOfMass(rig).distanceTo(center.applyQuaternion(q).add(rig.root)) < 1e-6)
  const hull = perimeter([V(2), V(), V(0, 0, 2), V(2, 0, 2), V(1, 0, 1), V(2)])
  assert.equal(hull.length, 4)
  assert.equal(supportMargin(V(0.5, 0, 1), hull), 0.5)
  assert.equal(supportMargin(V(-1, 0, 0), hull), -1)
  assert.equal(supportMargin(V(5, 0, 6), hull), -5)
  assert.equal(supportMargin(V(), []), null)
})
test('live diagnostics agree with independently skinned sole vertices on both LODs and resolve flight', async () => {
  const { SoleProbe } = await import('../../character/3/balance.js')
  const { createBody } = await import('../../character/3/skin.js')
  for (const level of ['field', 'study']) {
    const bytes = readFileSync('public/astra/' + level + '.glb')
    const gltf = await new GLTFLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
      '',
    )
    const m = new Motion(1),
      g = geometry(level)
    const probe = new SoleProbe(createBody(gltf, m.rig).geometry)
    const soles = g.filter((p) => p.y < 0.13)
    const counts = [0, 0]
    const point = V()
    let worst = 0
    for (let i = 0; i < 245; i++) {
      if (i === 152) m.do('jump')
      m.tick(step, { move: V(0, 0, 1), speed: i > 18 ? 1.36 : 0 })
      if (i % 3) continue
      m.rig.skin()
      const result = probe.sample(m)
      const low = [Infinity, Infinity]
      for (const j of soles) {
        g.vertex(j, m.rig, point)
        const k = +(g.v[j * 3] > 0)
        low[k] = Math.min(low[k], point.y - m.world.height(point.x, point.z))
      }
      for (let k = 0; k < 2; k++) worst = Math.max(worst, Math.abs(result.feet[k].gap - low[k]))
      if (i < 16) assert.ok(result.margin > 0 && result.margin < 0.19)
      if (result.margin === null) counts[0]++
      else counts[1]++
    }
    assert.ok(worst < 0.0000025, level + ' gap error ' + worst)
    assert.ok(counts[0] >= 4 && counts[1] > 20)
  }
})

test('terrain contacts and 180° turn keep every local foot and knee update under 30 degrees at 60 Hz', () => {
  const m = new Motion(1),
    prior = new Rig()
  for (let i = 0; i < 620; i++) {
    prior.copy(m.rig)
    m.tick(step, { move: V(0, 0, i < 520 ? 1 : -1), speed: 1.36 })
    for (const suffix of ['.L', '.R'])
      for (const link of ['thigh', 'shin', 'foot', 'toe']) {
        const name = link + suffix
        const q = m.rig.b[name].local
        assert.ok(prior.b[name].local.angleTo(q) < Math.PI / 6, name + ' at ' + i)
        if (link === 'foot') assert.ok(q.angleTo(Q()) < 1.1, name + ' exceeds 63° at ' + i)
      }
  }
})

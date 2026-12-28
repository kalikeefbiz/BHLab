// A take contains unmodified 60 Hz production poses in character space.
// Run from the repository root. The optional final argument is a separate
// character/3 checkout to compare an earlier controller on the same test.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { readMesh } from '../astra/surface.mjs'

const destination = process.argv[2] || '/tmp/stride'
const source = resolve(process.argv[3] || 'character/3')
const api = await import(pathToFileURL(join(source, 'motion.js')))
const { V, Rig, poseSize } = await import(pathToFileURL(join(source, 'rig.js')))
const Hero = api.StreetMotion || api.Motion
const model = readMesh('hero/MC-scan.glb')
const parts = [0, 1, 2].map((i) => model('LowTops', i))
const sole = parts.map((mesh) => [-1, 1].map((s) => mesh.filter((p) => s * p.x > 0 && p.y < 0.111)))
const p = V(),
  hz = 60,
  rad = 180 / Math.PI,
  round = (n) => Math.round(n * 100) / 100
const median = (a) => a.sort((a, b) => a - b)[Math.floor(a.length / 2)]
const output = { hz, poseSize, tests: {} }
mkdirSync(destination, { recursive: true })
if (existsSync(join(destination, 'index.json')))
  throw Error('Choose a fresh take folder. Recorded milestones are immutable.')

function record(mode, speed) {
  const m = new Hero(0)
  m.bound = m.world.radius = 1e6
  const rig = m.rig,
    old = new Rig(),
    step = poseSize + 3
  const data = new Float32Array(step * hz * 7)
  const previous = [null, null],
    first = [],
    strikes = [],
    touch = [],
    off = [],
    width = [],
    mid = [],
    lean = []
  let minThigh = 0,
    maxThigh = 0,
    maxShoulder = 0,
    highHand = 0,
    longest = 0,
    angle = 0
  let depth = 0,
    gap = 0,
    drift = 0,
    anchors = 0,
    frames = 0,
    air = 0,
    both = 0
  for (let i = -2 * hz; i < 7 * hz; i++) {
    old.copy(rig)
    m.tick(1 / hz, { move: V(0, 0, 1), speed })
    if (i < 0) continue
    assert.ok(Math.abs(m.speed - speed) < 1e-5)
    rig.skin()
    const b = rig.b,
      at = i * step
    // Subtract controller translation from root only. Never change strike
    // timing, limb rotations, finger pose or the values of the shape keys.
    const cursor = rig.pack(data, at)
    data[at] -= m.pos.x
    data[at + 2] -= m.pos.z
    data[cursor] = m.pos.z
    for (const joint of rig.list) {
      const before = old.b[joint.name]
      angle = Math.max(angle, rad * joint.local.angleTo(before.local))
      if (joint.name !== 'root') longest = Math.max(longest, joint.p.distanceTo(before.p))
    }
    const axis = V(0, 0, 1).applyQuaternion(b.chest.q)
    maxShoulder = Math.max(maxShoulder, rad * Math.abs(Math.atan2(axis.x, axis.z)))
    lean.push(rad * Math.atan2(-axis.y, axis.z))
    const active = +m.gait.feet[0].lock + +m.gait.feet[1].lock
    if (!active) air++
    if (active === 2) both++
    for (const [j, side] of ['.R', '.L'].entries()) {
      const foot = m.gait.feet[j],
        hip = b['thigh' + side].p,
        knee = b['shin' + side].p,
        ankle = b['foot' + side]
      const flex = rad * knee.clone().sub(hip).angleTo(ankle.p.clone().sub(knee))
      const thigh = rad * Math.atan2(knee.z - hip.z, hip.y - knee.y)
      const elbow = b['forearm' + side].p,
        shoulder = b['upperArm' + side].p
      highHand = Math.max(highHand, rad * Math.atan2(shoulder.z - elbow.z, shoulder.y - elbow.y))
      const ray = V(0, 0, 1).applyQuaternion(ankle.q)
      const pitch = rad * Math.atan2(ray.y, ray.z)
      const prior = previous[j]
      if (prior && !prior.lock && foot.lock) {
        strikes.push(i)
        if (j === 0) first.push(i)
        touch.push(pitch)
        width.push(Math.abs(foot.p.x) * 2)
      }
      if (prior?.lock && !foot.lock) off.push(-prior.pitch)
      if (foot.lock && Math.abs(ankle.p.z - hip.z) < 0.046) mid.push(flex)
      minThigh = Math.min(minThigh, thigh)
      maxThigh = Math.max(maxThigh, thigh)
      // Measure horizontal movement of the *loaded* pivot. A metatarsal is
      // airborne during heel strike. Exclude only the pivot-change interval.
      const heel = foot.rock < -0.00001
      const anchor = heel
        ? V(0, -0.081, -0.074).applyQuaternion(ankle.q).add(ankle.p)
        : V(0, -0.028, 0)
            .applyQuaternion(b['toe' + side].q)
            .add(b['toe' + side].p)
      if (prior?.lock && foot.lock && prior.heel === heel) {
        anchors++
        drift = Math.max(drift, Math.hypot(prior.anchor.x - anchor.x, prior.anchor.z - anchor.z))
      }
      previous[j] = { lock: foot.lock, anchor, pitch, heel }
      let y = Infinity
      for (let k = 0; k < parts.length; k++)
        for (const n of sole[k][j]) {
          parts[k].vertex(n, rig, p)
          y = Math.min(y, p.y)
        }
      data[cursor + 1 + j] = y
      depth = Math.max(depth, -y)
      if (foot.lock) {
        gap = Math.max(gap, y)
        frames++
      }
    }
  }
  assert.ok(first.length >= 4 && off.length && mid.length)
  const span = first.at(-1) - first[0]
  const slice = data.subarray(first[0] * step, (first.at(-1) + 1) * step)
  writeFileSync(
    join(destination, mode + '.bin'),
    Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength),
  )
  const stats = {
    speed,
    frames: span + 1,
    strides: first.length - 1,
    contacts: strikes.length,
    stepsPerSecond: round(((strikes.length - 1) * hz) / (strikes.at(-1) - strikes[0])),
    trackCm: round(100 * median(width)),
    heelDegrees: round(median(touch)),
    rollDegrees: round(median(off)),
    passingKneeDegrees: round(median(mid)),
    frontThighDegrees: round(maxThigh),
    rearThighDegrees: round(-minThigh),
    chestYawDegrees: round(maxShoulder),
    chestLeanDegrees: round(median(lean)),
    elbowDriveDegrees: round(highHand),
    doubleSupportPercent: round((100 * both) / (7 * hz)),
    flightPercent: round((100 * air) / (7 * hz)),
    maxLocalDegreesPerTick: round(angle),
    maxJointTravelMm: round(1000 * longest),
    loadedShoeSamples: frames,
    maxShoeDepthMm: round(depth * 1000),
    maxLoadedShoeGapMm: round(gap * 1000),
    loadedPivotIntervals: anchors,
    maxHorizontalPivotDriftMm: round(drift * 1000),
  }
  console.log(mode, stats)
  output.tests[mode] = stats
}
record('walk', 1.6)
record('run', 4.2)
writeFileSync(join(destination, 'index.json'), JSON.stringify(output, null, 2) + '\n')

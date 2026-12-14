// Bake the same deterministic evaluator used by the showroom. Export a
// standard animated GLB and an intermediate for the editable Blender scene.
import { readFileSync, writeFileSync } from 'node:fs'
import { Motion, modes, speeds } from '../../character/3/motion.js'
import { Q, V, names, smooth } from '../../character/3/rig.js'
const hz = 30,
  clips = []
function snapshot(m, origin) {
  return {
    p: m.rig.root.clone().sub(origin).toArray(),
    q: m.rig.list.map((b) => b.local.toArray()),
    shape: [...m.rig.morph],
  }
}
function bake(label, id, seconds, setup, update, loop = false) {
  const m = new Motion(id)
  let first = 0,
    last = Math.round(seconds * 60)
  const schedule = []
  if (setup) setup(m, schedule)
  if (typeof loop === 'number') {
    // Select a complete bilateral step after the acceleration ramp.
    const target = speeds[loop]
    const move = V(0, 0, 1)
    update = (m) => m.tick(1 / 60, { move, speed: target })
    let previous = 0
    for (let i = 0; i < 240; i++) {
      // Rebase the capture in the open floor when nearing the room boundary.
      if (m.pos.z > 7) {
        m.pos.z -= 6
        for (const f of m.gait.feet) {
          f.p.z -= 6
          if (f.swing) {
            f.swing.from.z -= 6
            f.swing.goal.z -= 6
          }
        }
      }
      update(m)
      if (i > 80 && m.gait.phase < 0.09 && previous > 0.65) break
      previous = m.gait.phase
    }
    if (m.pos.z > 3) {
      const dz = m.pos.z
      m.pos.z = 0
      m.rig.root.z -= dz
      for (const f of m.gait.feet) {
        f.p.z -= dz
        if (f.swing) {
          f.swing.from.z -= dz
          f.swing.goal.z -= dz
        }
      }
    }
    last = Math.round(60 / (target < 1.5 ? 1.66 + target * 0.32 : 2.6 + target * 0.245)) * 2
  }
  const origin = m.pos.clone(),
    frames = []
  for (let i = first; i <= last; i++) {
    if (i > 0) {
      for (const [tick, k] of schedule) if (tick === i) m.do(k)
      if (update) update(m, i / 60)
      else m.tick(1 / 60)
    }
    if (i % 2 === 0) frames.push(snapshot(m, origin))
  }
  const isLoop = loop === true || typeof loop === 'number'
  if (isLoop) {
    const begin = frames[0],
      end = frames.at(-1)
    const motion = typeof loop === 'number' ? (speeds[loop] * (frames.length - 1)) / hz : 0
    const error = V(...end.p)
      .sub(V(...begin.p))
      .sub(V(0, 0, motion))
    // Close residual phase and breath differences over the last fifth.
    const correction = end.q.map((q, i) => Q().fromArray(q).invert().multiply(Q().fromArray(begin.q[i])))
    const shapes = end.shape.map((w, i) => begin.shape[i] - w)
    frames.forEach((f, t) => {
      const u = smooth(0.8, 1, t / (frames.length - 1))
      if (!u) return
      f.p = V(...f.p)
        .addScaledVector(error, -u)
        .toArray()
      f.q = f.q.map((q, i) => Q().fromArray(q).multiply(Q().slerp(correction[i], u)).toArray())
      f.shape = f.shape.map((w, i) => Math.max(0, w + shapes[i] * u))
    })
  }
  // Keep quaternion curves in one hemisphere for scalar F-curves.
  for (let i = 1; i < frames.length; i++) {
    frames[i].q.forEach((q, k) => {
      if (
        Q()
          .fromArray(q)
          .dot(Q().fromArray(frames[i - 1].q[k])) < 0
      )
        frames[i].q[k] = q.map((w) => -w)
    })
  }
  if (!frames.every((f) => [...f.p, ...f.q.flat(), ...f.shape].every(Number.isFinite))) throw Error(label)
  clips.push({ label, hz, loop: isLoop, frames })
}
bake('Idle', 0, 4, null, null, true)
modes.forEach((name, i) => bake(name, 0, 0, null, null, i))
const keys =
  (...events) =>
  (m, plan) =>
    plan.push(...events)
bake('Jump', 0, 1.67, keys([8, 'jump']))
bake('Squat', 6, 2.4, keys([6, 'squat'], [81, 'squat']))
bake('Biceps', 6, 2.8, keys([9, 'flex'], [96, 'flex']))
bake('Overhead', 6, 3.2, keys([6, 'raise'], [100, 'raise']))
bake('Grasp', 4, 2.5, keys([8, 'grasp'], [63, 'tilt'], [105, 'grasp']))
bake('Carry', 4, 2.8, keys([1, 'next'], [2, 'next'], [8, 'grasp'], [128, 'grasp']))
bake('Tracker', 5, 3.3, keys([8, 'ready'], [55, 'aim'], [96, 'pulse'], [150, 'aim']), (m, t) =>
  m.tick(1 / 60, { look: 0.42 * Math.sin(t * 2.25) }),
)
bake('Guard', 5, 3.8, keys([8, 'guard'], [47, 'punch'], [89, 'block'], [134, 'kick'], [195, 'guard']))
bake('Brace', 3, 1.75, keys([9, 'push']))
bake('Prone recovery', 3, 3.42, keys([6, 'fall']))
bake('Supine recovery', 3, 3.42, keys([6, 'back']))
bake('Vault', 2, 1.87, keys([6, 'traverse']))
bake('Mantle', 2, 2.08, (m, plan) => {
  m.pos.z = 0.02
  m.gait = new m.gait.constructor(m.pos)
  m.tick(0)
  plan.push([5, 'traverse'])
})
bake(
  'Running roll',
  0,
  2.95,
  (m, plan) => {
    m.pos.z = -6
    m.gait = new m.gait.constructor(m.pos)
    m.tick(0)
    plan.push([48, 'jump'])
  },
  (m, t) => m.tick(1 / 60, { move: t < 2.75 ? V(0, 0, 1) : V(), speed: 6.6 }),
)
const raw = readFileSync('public/astra/field.glb')
const length = raw.readUInt32LE(12)
const doc = JSON.parse(raw.toString('utf8', 20, 20 + length))
const parts = [raw.subarray(28 + length)]
let offset = parts[0].length
function accessor(values, type) {
  const data = new Float32Array(values)
  const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type]
  const entry = { bufferView: doc.bufferViews.length, componentType: 5126, type, count: values.length / size }
  if (type === 'SCALAR') {
    entry.min = [Math.min(...data)]
    entry.max = [Math.max(...data)]
  }
  parts.push(Buffer.from(data.buffer))
  doc.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.byteLength })
  offset += data.byteLength
  return doc.accessors.push(entry) - 1
}
doc.animations = clips.map(({ label, hz, loop, frames }) => {
  const input = accessor(
    frames.map((_, i) => i / hz),
    'SCALAR',
  )
  const anim = { name: label, samplers: [], channels: [], extras: { loop } }
  function channel(node, path, values, type) {
    anim.channels.push({ sampler: anim.samplers.length, target: { node, path } })
    anim.samplers.push({ input, output: accessor(values, type), interpolation: 'LINEAR' })
  }
  channel(
    0,
    'translation',
    frames.flatMap((f) => f.p),
    'VEC3',
  )
  for (let i = 0; i < names.length; i++) {
    if (frames.every((f) => Math.abs(f.q[i][3]) > 0.99999999)) continue
    channel(
      i,
      'rotation',
      frames.flatMap((f) => f.q[i]),
      'VEC4',
    )
  }
  channel(
    names.length,
    'weights',
    frames.flatMap((f) => f.shape),
    'SCALAR',
  )
  return anim
})
doc.buffers[0].byteLength = offset
const text = Buffer.from(JSON.stringify(doc))
const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)])
const head = Buffer.alloc(20),
  chunk = Buffer.alloc(8)
head.write('glTF')
head.writeUInt32LE(2, 4)
head.writeUInt32LE(28 + json.length + offset, 8)
head.writeUInt32LE(json.length, 12)
head.write('JSON', 16)
chunk.writeUInt32LE(offset)
chunk.writeUInt32LE(0x004e4942, 4)
writeFileSync('public/astra/Astra.glb', Buffer.concat([head, json, chunk, ...parts]))
writeFileSync('/tmp/astra-clips.json', JSON.stringify({ names, clips }))
console.log(clips.map((c) => c.label + ' (' + c.frames.length + ')').join(', '))

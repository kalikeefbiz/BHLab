// Offline garment and sculpted-hand validation. Run from the lab root.
// The fully settled poses and the in-between samples are counted separately.
import { writeFileSync } from 'node:fs'
import { TYPES } from '../../bodies/types.js'
import { Rig, V } from '../../character/3/rig.js'
import { subject, frame } from './contact.mjs'

const clips = [0, 1.6, 4.2].map((speed) => {
  const m = frame(speed)
  const frames = []
  for (let i = 0; i < 230; i++) {
    m.tick(1 / 60, { move: V(0, 0, +!!speed), speed })
    const rig = new Rig()
    rig.copy(m.rig)
    frames.push(rig)
  }
  return { frames, speed }
})
const round = (x) => Math.round(x * 100) / 100
const bodyCount = (r) => r.sleeve + r.palm
const pairCount = (r) => r.thumb + r.rest + r.cuffs
const tracks = []
const single = process.argv[3]
for (const entry of [null, ...TYPES]) {
  const type = entry || TYPES[0],
    id = entry ? type.id : 'MC-scan'
  if (single && !id.includes(single)) continue
  const s = subject(type, !entry)
  const totals = {
    id,
    standing: {},
    samples: { neutral: 0, one: 0, two: 0, raising: 0 },
    intersections: { neutral: 0, one: 0, two: 0, raising: 0 },
    maxDeltaDeg: 0,
  }
  const hit = (name, count, speed, tick, kind = name) => {
    totals.samples[name]++
    if (count > 0) {
      totals.intersections[name]++
      if (!totals.first) totals.first = { name, kind, speed, tick, count }
    }
  }
  const standing = frame().rig
  s.solve(standing, 'one')
  const body = s.againstBody(true)
  s.solve(standing, 'two')
  const hands = s.againstHands(true)
  const all = Object.entries({ ...body, ...hands }).map(([k, v]) => [k, round(v)])
  totals.standing = Object.fromEntries(all)
  if (bodyCount(body) || pairCount(hands)) throw Error('standing contact failed ' + id)
  for (const { frames, speed } of clips) {
    for (const kind of ['off', 'one', 'two']) {
      for (let i = 0; i < 60; i += 6) {
        s.solve(frames[i], kind, 1, 2 + i / 60, !speed, +(kind !== 'off'))
        const issue = kind === 'two' ? pairCount(s.againstHands()) : bodyCount(s.againstBody())
        hit(kind === 'off' ? 'neutral' : kind, issue, speed, i)
      }
    }
    for (const kind of ['one', 'two']) {
      s.solve(frames[0], 'off', 1, 2, !speed, 0)
      for (let i = 1; i < 21; i++) {
        s.solve(frames[i], kind, 1 / 60, 2 + i / 60, !speed, i / 21)
        hit('raising', bodyCount(s.againstBody()) + pairCount(s.againstHands()), speed, i, kind)
      }
    }
    // Interrupt the draw, change support, drop to carry and resume.
    const was = new Rig()
    const events = {
      0: 'one',
      31: 'two',
      84: 'one',
      95: 'two',
      104: 'off',
      112: 'low',
      122: 'two',
      157: 'off',
      170: 'one',
      201: 'off',
    }
    let kind = 'off'
    for (let i = 0; i < 230; i++) {
      kind = events[i] || kind
      const r = s.solve(frames[i], kind, 1 / 60, 2 + i / 60, !speed)
      if (i > 0) {
        for (const bone of r.list) {
          const turn = (180 / Math.PI) * bone.local.angleTo(was.b[bone.name].local)
          if (!Number.isFinite(turn)) throw Error(id + ' non-finite turn')
          totals.maxDeltaDeg = Math.max(totals.maxDeltaDeg, turn)
        }
      }
      was.copy(r)
    }
  }
  totals.maxDeltaDeg = round(totals.maxDeltaDeg)
  tracks.push(totals)
  console.log(id, totals.intersections, totals.maxDeltaDeg, totals.first || '')
}
const summary = {
  subjects: tracks.length,
  simulationHz: 60,
  speeds: [0, 1.6, 4.2],
  measured: tracks.reduce((sum, s) => sum + Object.values(s.samples).reduce((v, w) => v + w, 0), 0),
  overlaps: tracks.reduce((sum, s) => sum + Object.values(s.intersections).reduce((v, w) => v + w, 0), 0),
  maxLocalDelta: Math.max(...tracks.map((s) => s.maxDeltaDeg)),
}
console.log(summary)
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ summary, tracks }, null, 2) + '\n')
if (summary.overlaps || summary.maxLocalDelta > 45) process.exitCode = 1

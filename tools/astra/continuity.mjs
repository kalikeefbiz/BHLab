// Audit local rotations and joint travel between consecutive simulation ticks.
// Skip world changes. The root is a coordinate transform and is excluded
// from linear measurements during the rotation of the pelvis about the roll.
import { Rig, V } from '../../character/3/rig.js'
import { Motion } from '../../character/3/motion.js'
import { Replay } from '../../character/3/replay.js'
import { Trial } from '../../character/3/trial.js'
import { areas } from '../../character/3/world.js'
import { writeFileSync } from 'node:fs'
const n = (x) => +x.toFixed(3)
const last = new Rig()
const trial = new Trial()
const rows = areas.map(([name]) => ({
  name,
  comparisons: 0,
  changesOver40: 0,
  rotation: { deg: 0 },
  translation: { mm: 0 },
  pelvis: { mm: 0 },
}))
let id = -1
while (trial.tick < trial.total) {
  trial.advance()
  if (trial.tick < 0) continue
  const { rig, status } = trial.actor
  if (id === trial.id) {
    const row = rows[id]
    row.comparisons++
    const info = { tick: trial.tick, status }
    for (const [i, b] of rig.list.entries()) {
      const old = last.list[i]
      const angle = (old.local.angleTo(b.local) * 180) / Math.PI
      const mm = b.p.distanceTo(old.p) * 1000
      if (angle > row.rotation.deg) row.rotation = { deg: n(angle), joint: b.name, ...info }
      if (angle > 40) row.changesOver40++
      if (i && mm > row.translation.mm) row.translation = { mm: n(mm), joint: b.name, ...info }
      if (b.name === 'pelvis' && mm > row.pelvis.mm) row.pelvis = { mm: n(mm), ...info }
    }
  }
  id = trial.id
  last.copy(rig)
}
const actor = new Motion()
const replay = new Replay(actor.world)
for (let i = 0; i < 120; i++) {
  actor.tick(1 / 60, { move: V(0, 0, 1), speed: 4.35 })
  replay.record(actor)
}
const slow = { intervals: 300, fromTick: 81, increment: 0.1, stationary: 0, peakDisplacementMm: 0 }
const pelvis = replay.seek(slow.fromTick).rig.b.pelvis.p.clone()
for (let i = 1; i <= slow.intervals; i++) {
  const p = replay.seek(slow.fromTick + i * slow.increment).rig.b.pelvis.p
  const delta = pelvis.distanceTo(p)
  if (delta < 1e-6) slow.stationary++
  slow.peakDisplacementMm = Math.max(slow.peakDisplacementMm, n(delta * 1000))
  pelvis.copy(p)
}
const report = {
  tickHz: 60,
  scope:
    'Seven-area device route. No area boundary deltas or pre-roll. The 40-degree screen is a regression indicator. It does not establish anatomical validity.',
  rows,
  slow,
}
writeFileSync(
  process.argv[2] || new URL('./continuity-validation.json', import.meta.url),
  JSON.stringify(report, null, 2) + '\n',
)
console.table(rows.map((r) => [r.name, r.rotation.deg, r.rotation.joint, r.changesOver40, r.translation.mm]))
console.log(slow)

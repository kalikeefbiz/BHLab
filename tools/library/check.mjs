// Plays a clip and measures what a bad import looks like: feet through the floor, joints bent past a body's
// range, pops between frames, planted feet that slide. These say where to look; a person still judges the move.
import { readFileSync } from 'node:fs'
import { Rig, Q, names } from '../../character/3/rig.js'
import { Clip } from '../../library/clip.js'
import { lowest } from './retarget.mjs'
import { ROOT } from './registry.mjs'

/** [ok up to, fail above] */
export const LIMITS = { sink: [0.03, 0.06], pop: [60, 120], slide: [0.25, null], elbow: [150, 165], knee: [150, 165] }
const deg = (r) => (r * 180) / Math.PI
const middle = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0
const angle = (b) => deg(b.local.angleTo(Q()))

export function check(move) {
  const clip = new Clip(move.rotations ? move : JSON.parse(readFileSync(new URL(move.file, ROOT), 'utf8')))
  const rig = new Rig(), out = { sink: 0, pop: 0, slide: 0, elbow: 0, knee: 0 }
  let where = ''
  let last = null
  const steps = []
  for (let i = 0; i < clip.frames; i++) {
    const f = clip.sample(i / clip.fps)
    out.sink = Math.max(out.sink, -lowest(rig, f))
    for (const s of ['.L', '.R']) {
      out.elbow = Math.max(out.elbow, angle(rig.b['forearm' + s]))
      out.knee = Math.max(out.knee, angle(rig.b['shin' + s]))
    }
    const now = { q: rig.list.map((b) => b.local.clone()), feet: ['.L', '.R'].map((s) => rig.b['toe' + s].p.clone()) }
    if (last) {
      now.q.forEach((q, j) => {
        const turn = deg(q.angleTo(last.q[j])) * (clip.fps / 30)
        if (turn > out.pop) { out.pop = turn; where = `${names[j]} at ${(i / clip.fps).toFixed(2)} s` }
      })
      now.feet.forEach((p, k) => { if (p.y < 0.045 && last.feet[k].y < 0.045) steps.push(p.clone().sub(last.feet[k]).multiplyScalar(clip.fps)) })
    }
    last = now
  }
  // A loop walks on the spot: its planted feet all move back at the walking speed, and only the rest is slide.
  const speed = clip.loop ? Math.max(0, -middle(steps.map((v) => v.z))) : 0
  out.slide = middle(steps.map((v) => Math.hypot(v.x, v.z + speed)))
  return { id: clip.id, seconds: clip.duration, speed, where, ...out }
}

/** Prints one line per clip. True when a hard limit is broken. */
export function report(r) {
  const show = { sink: [r.sink * 100, 'cm into the floor'], pop: [r.pop, `° biggest turn in a frame (${r.where})`], slide: [r.slide * 100, 'cm/s planted foot slide'], elbow: [r.elbow, '° elbow'], knee: [r.knee, '° knee'] }
  let failed = false
  const parts = Object.entries(show).map(([k, [n, unit]]) => {
    const [ok, max] = LIMITS[k], fail = max !== null && r[k] > max
    failed ||= fail
    return `${n.toFixed(1)}${unit}${fail ? ' FAIL' : r[k] > ok ? ' LOOK' : ''}`
  })
  console.log(`${r.id} (${r.seconds.toFixed(1)} s${r.speed ? `, walks at ${r.speed.toFixed(2)} m/s` : ''}): ${parts.join(', ')}`)
  return failed
}

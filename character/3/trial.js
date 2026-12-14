// Deterministic input tape for in-browser frame-pacing and controller tests.
// Every sampled frame includes normal motion evaluation and pose recording.
import { Motion } from './motion.js'
import { Replay } from './replay.js'
import { V } from './rig.js'
import { areas } from './world.js'

const HZ = 60
const route = [
  {
    seconds: 9,
    actions: { 102: 'jump' },
    input(i) {
      if (i < 226) return { move: V(0, 0, 1), speed: i < 40 ? 1.36 : 6.6 }
      if (i < 374) return { move: V(0.85, 0, -0.75), speed: 4.25 }
      if (i < 482) return { move: V(-0.9, 0, -0.3), speed: 2.65, strafe: true, heading: Math.PI }
      return {}
    },
  },
  {
    seconds: 10,
    input(i) {
      return { move: V(0, 0, i < 520 ? 1 : -1), speed: 1.36 }
    },
  },
  {
    seconds: 7,
    actions: { 8: 'traverse', 112: 'traverse' },
    input(i) {
      return i > 232 ? { move: V(0, 0, 1), speed: 1.36 } : {}
    },
  },
  { seconds: 8, actions: { 6: 'push', 105: 'fall', 213: 'recover', 291: 'back', 367: 'recover' } },
  {
    seconds: 8,
    actions: {
      5: 'grasp',
      54: 'tilt',
      92: 'grasp',
      142: 'next',
      143: 'grasp',
      205: 'grasp',
      239: 'next',
      240: 'grasp',
      298: 'tilt',
      418: 'grasp',
    },
    input(i) {
      return i > 308 && i < 424 ? { move: V(-0.65, 0, -0.76), speed: 1.36 } : {}
    },
  },
  {
    seconds: 9,
    actions: {
      4: 'ready',
      53: 'aim',
      105: 'pulse',
      151: 'pulse',
      191: 'aim',
      222: 'guard',
      268: 'block',
      327: 'punch',
      385: 'kick',
      469: 'guard',
      504: 'hit',
    },
    input(i) {
      if (i < 200)
        return {
          move: V(Math.sin(i * 0.029), 0, 0.4),
          speed: 1.36,
          heading: 1.2 * Math.sin(i * 0.018),
          look: 0.67 * Math.sin(i * 0.037),
          elevation: 0.27 * Math.sin(i * 0.051),
        }
      return {}
    },
  },
  {
    seconds: 9,
    actions: {
      6: 'flex',
      78: 'flex',
      102: 'raise',
      179: 'squat',
      263: 'raise',
      302: 'squat',
      361: 'flex',
      426: 'flex',
    },
  },
]
export const lapTicks = route.reduce((n, x) => n + x.seconds * HZ, 0)
export const warmup = 3 * HZ
export class Trial {
  constructor(laps = 1) {
    this.tick = -warmup
    this.laps = laps
    this.total = laps * lapTicks
    this.frames = []
    this.id = 0
    this.local = -warmup
    this.enter(0)
  }
  enter(id) {
    this.id = id
    this.actor = new Motion(id)
    if (!id) this.actor.setOrigin(0, -8)
    this.replay = new Replay(this.actor.world)
  }
  advance() {
    if (this.tick >= this.total) return
    if (this.local === route[this.id].seconds * HZ) {
      this.local = 0
      this.enter((this.id + 1) % route.length)
    }
    const m = this.actor
    const segment = route[this.id]
    const i = this.local
    if (i >= 0) {
      const key = segment.actions?.[i]
      if (key) m.do(key)
      if (this.id === 6 && i > 440) {
        const j = Math.floor((i - 441) / 16)
        if (j >= 0 && j <= 4) m.fingers.R[j] = 0.87
      }
    }
    m.tick(1 / HZ, i >= 0 && segment.input ? segment.input(i) : {})
    this.replay.record(m)
    this.local++
    this.tick++
  }
  get label() {
    return this.tick < 0 ? 'Warming up' : areas[this.id][0]
  }
  record(ms, poseMs, ticks, width, height, calls) {
    if (ms <= 0 || this.tick < ticks) return
    this.frames.push([
      this.tick,
      +ms.toFixed(2),
      +poseMs.toFixed(3),
      ticks,
      width,
      height,
      this.id,
      this.actor.status,
      calls,
    ])
  }
  result() {
    const frames = this.frames
    return {
      version: 1,
      tickHz: HZ,
      warmupTicks: warmup,
      plannedTicks: this.total,
      measuredTicks: Math.max(0, this.tick),
      complete: this.tick === this.total,
      overall: stats(frames),
      areas: areas.map(([name], i) => ({ name, ...stats(frames.filter((f) => f[6] === i)) })),
      laps: Array.from({ length: this.laps }, (_, i) =>
        stats(frames.filter((f) => f[0] > lapTicks * i && f[0] <= lapTicks * (i + 1))),
      ),
      columns: [
        'tick',
        'intervalMs',
        'poseBatchMs',
        'ticks',
        'width',
        'height',
        'area',
        'action',
        'primaryDraws',
      ],
      frames,
    }
  }
}
function stats(frames) {
  if (!frames.length) return { count: 0 }
  const ms = frames.map((f) => f[1]).sort((a, b) => a - b)
  const pose = frames.map((f) => f[2]).sort((a, b) => a - b)
  const elapsed = ms.reduce((a, b) => a + b, 0)
  const pct = (a, p) => a[Math.floor(a.length * p)]
  const pixels = frames.map((f) => f[4] * f[5])
  return {
    count: frames.length,
    elapsedMs: Math.round(elapsed),
    effectiveFps: +((1000 * frames.length) / elapsed).toFixed(2),
    medianMs: pct(ms, 0.5),
    p95Ms: pct(ms, 0.95),
    p99Ms: pct(ms, 0.99),
    maxMs: ms.at(-1),
    over34ms: ms.filter((n) => n > 34).length,
    medianPoseMs: pct(pose, 0.5),
    p95PoseMs: pct(pose, 0.95),
    minPixels: pixels.reduce((a, b) => Math.min(a, b)),
    maxPixels: pixels.reduce((a, b) => Math.max(a, b)),
  }
}

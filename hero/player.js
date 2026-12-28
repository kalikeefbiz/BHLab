// The city advances at 60 Hz. Keep simulation and presentation separate
// so quarter speed and high-refresh screens stay smooth, including the prop.
import { StreetMotion, streetPace } from '../character/3/motion.js'
import { Replay } from '../character/3/replay.js'
import { V } from '../character/3/rig.js'

const step = 1 / 60
export class ReviewMotion extends StreetMotion {
  constructor(id = 0) {
    super(id)
    this.preview = new Replay(this.world, 2 * step)
    this.preview.record(this)
    this.preview.record(this)
    this.anchor = this.pos.clone()
    this.previous = this.pos.clone()
    this.remainder = 0
    if (id === 0) this.world.radius = this.bound = 1e6
  }
  present(mode, dt, onTick) {
    const moving = mode === 1 || mode === 2
    const move = V(0, 0, +moving)
    const speed = mode === 2 ? streetPace.run : streetPace.walk
    this.remainder += dt
    while (this.remainder >= step) {
      this.previous.copy(this.pos)
      this.tick(step, { move, speed, look: mode === 0 ? 0.105 * Math.sin(this.time * 0.9) : 0 })
      this.remainder -= step
      onTick?.(step)
      this.preview.record(this)
    }
    const t = this.remainder / step
    this.anchor.lerpVectors(this.previous, this.pos, t)
    const view = this.preview.sample(t)
    view.at = this.anchor
    view.time = Math.max(0, this.time - step + this.remainder)
    return view
  }
}

export const route = new URLSearchParams(globalThis.location?.search)
export const startMode = ['idle', 'walk', 'run', 'guard'].indexOf(route.get('motion'))

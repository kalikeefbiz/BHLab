import { Rig, poseSize, V, Q, clamp } from './rig.js'
// A fixed-size pose ring is independent of display cadence. Scrubbing never
// edits the live controller. Every sample includes the held or released prop.
export class Replay {
  constructor(world, seconds = 10, hz = 60) {
    this.hz = hz
    this.size = seconds * hz
    this.stride = poseSize + 12
    this.data = new Float32Array(this.size * this.stride)
    this.labels = new Array(this.size)
    this.count = 0
    this.cursor = -1
    this.frame = { rig: new Rig(), object: { p: V(), q: Q() }, world }
  }
  record(m) {
    const index = this.count % this.size
    const i = m.rig.pack(this.data, index * this.stride)
    m.object.p.toArray(this.data, i)
    m.object.q.toArray(this.data, i + 3)
    this.data.set([m.floor, m.speed, m.prop, +m.object.visible, m.yaw], i + 7)
    this.labels[index] = m.status
    this.count++
  }
  get last() {
    return Math.max(0, Math.min(this.count, this.size) - 1)
  }
  seek(n) {
    this.cursor = clamp(n, 0, this.last)
    const index = (Math.max(0, this.count - this.size) + Math.round(this.cursor)) % this.size
    const f = this.frame,
      a = this.data,
      i = f.rig.unpack(a, index * this.stride)
    f.object.p.fromArray(a, i)
    f.object.q.fromArray(a, i + 3)
    f.floor = a[i + 7]
    f.speed = a[i + 8]
    f.prop = a[i + 9]
    f.object.visible = !!a[i + 10]
    f.yaw = a[i + 11]
    f.status = this.labels[index]
    return f
  }
}

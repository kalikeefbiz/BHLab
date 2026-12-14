import { Rig, poseSize, V, Q, clamp, mix, wrap } from './rig.js'

// A fixed size pose ring is independent of display cadence. Its packed
// rotations are local to each joint so interpolated bones retain their length.
// Sampling leaves the controller and all the original ticks untouched.
export class Replay {
  constructor(world, seconds = 10, hz = 60) {
    this.hz = hz
    this.size = Math.max(2, Math.ceil(seconds * hz))
    this.stride = poseSize + 12
    this.data = new Float32Array(this.size * this.stride)
    this.labels = new Array(this.size)
    this.count = 0
    this.cursor = -1
    this.helper = Q()
    this.offset = V()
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
    return this.sample(this.cursor)
  }
  step(direction) {
    const from = this.cursor < 0 ? this.last : this.cursor
    const next = direction < 0 ? Math.ceil(from - 1e-7) - 1 : Math.floor(from + 1e-7) + 1
    return this.seek(next)
  }
  sample(n) {
    if (!this.count) throw new Error('A replay requires at least one recorded tick')
    const time = clamp(n, 0, this.last)
    const tick = Math.floor(time)
    const index = (Math.max(0, this.count - this.size) + tick) % this.size
    const next = (index + 1) % this.size
    const t = time - tick
    const f = this.frame,
      rig = f.rig,
      a = this.data
    let i = index * this.stride,
      j = next * this.stride
    if (t === 0) {
      i = rig.unpack(a, i)
    } else {
      rig.root.fromArray(a, i).lerp(this.offset.fromArray(a, j), t)
      i += 3
      j += 3
      for (const b of rig.list) {
        b.local.fromArray(a, i).normalize().slerp(this.helper.fromArray(a, j).normalize(), t)
        rig.update(b)
        i += 4
        j += 4
      }
      for (let k = 0; k < rig.morph.length; k++) rig.morph[k] = mix(a[i++], a[j++], t)
    }
    f.object.p.fromArray(a, i)
    f.object.q.fromArray(a, i + 3).normalize()
    f.floor = a[i + 7]
    f.speed = a[i + 8]
    f.prop = a[i + 9]
    f.object.visible = !!a[i + 10]
    f.yaw = a[i + 11]
    f.status = this.labels[index]
    if (t) {
      f.floor = mix(f.floor, a[j + 7], t)
      f.speed = mix(f.speed, a[j + 8], t)
      f.yaw += wrap(a[j + 11] - f.yaw) * t
      // Never slide an object across the room on a Return, or blend
      // across two different meshes when the operator switches props.
      if (
        f.prop === a[j + 9] &&
        f.object.visible &&
        a[j + 10] &&
        this.offset.fromArray(a, j).distanceToSquared(f.object.p) < 0.16
      ) {
        f.object.p.lerp(this.offset, t)
        f.object.q.slerp(this.helper.fromArray(a, j + 3).normalize(), t)
      }
    }
    return f
  }
}

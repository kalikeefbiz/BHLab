import { Replay } from '../character/3/replay.js'
import { poseSize, mix } from '../character/3/rig.js'

// The three extra values are measured root travel and lowest shoe heights.
// Load a pair of complete takes into the production quaternion interpolator.
// Recentring is already in the source data and never moves an individual joint.
const cache = new Map()
function get(path) {
  if (!cache.has(path))
    cache.set(
      path,
      (async () => {
        const file = await fetch(import.meta.env.BASE_URL + 'stride/takes/' + path)
        if (!file.ok) throw Error('Recording unavailable: ' + path)
        return path.endsWith('.json') ? file.json() : new Float32Array(await file.arrayBuffer())
      })().catch((e) => {
        cache.delete(path)
        throw e
      }),
    )
  return cache.get(path)
}
export async function take(revision, mode) {
  const [header, data] = await Promise.all([
    get(revision + '/index.json'),
    get(revision + '/' + mode + '.bin'),
  ])
  const stats = header.tests[mode]
  const { hz } = header
  const count = stats.frames
  const stride = poseSize + 3
  if (poseSize !== header.poseSize || data.length !== count * stride || hz !== 60)
    throw Error('Incompatible recording')
  const replay = new Replay(null, (count + 0.1) / hz, hz)
  replay.count = count
  for (let j = 0; j < count; ++j) {
    const out = j * replay.stride
    replay.data.set(data.subarray(j * stride, j * stride + poseSize), out)
    replay.data[out + poseSize + 6] = 1
  }
  const last = count - 1
  const sample = { rig: replay.frame.rig, height: [0, 0], travel: 0 }
  return {
    revision,
    mode,
    stats,
    last,
    hz,
    sample(frame) {
      const n = frame > last ? frame % last : frame
      replay.sample(n)
      const i = Math.floor(n)
      const a = i * stride + poseSize,
        b = Math.min(last, i + 1) * stride + poseSize
      sample.travel = mix(data[a], data[b], n - i) - data[poseSize]
      sample.height[0] = mix(data[a + 1], data[b + 1], n - i)
      sample.height[1] = mix(data[a + 2], data[b + 2], n - i)
      return sample
    },
  }
}

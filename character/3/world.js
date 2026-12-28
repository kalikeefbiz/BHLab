// Authoritative surface descriptions. Intersections, stepping and drawing
// share these dimensions. Bounds refer to the centre of the floor.
import { V, clamp } from './rig.js'
export const areas = [
  ['Locomotion', 'move', 'Free floor'],
  ['Terrain', 'stairs', 'Stairs · ramp · curbs'],
  ['Traversal', 'vault', 'Obstacle course'],
  ['Balance', 'balance', 'Impulse response'],
  ['Handling', 'hand', 'Contact & grip'],
  ['Combat', 'target', 'Movement study'],
  ['Anatomy', 'body', 'Articulation'],
]
export const radius = 10
export function world(id) {
  const blocks = []
  const add = (x, z, w, d, h, type = 'step', rise = 0) => blocks.push({ x, z, w, d, h, type, rise })
  if (id === 1) {
    for (let i = 0; i < 6; i++) add(0, -2 + i * 0.44, 2.25, 0.44, (i + 1) * 0.15)
    add(0, 1.29, 2.25, 1.74, 0.9)
    add(0, 3.96, 2.25, 3.6, 0.9, 'ramp', -0.9)
    for (let i = 0; i < 10; i++)
      add(3.3, -2.5 + i * 0.78, 2, 0.78, [0.09, 0.16, 0.04, 0.13, 0.22, 0.12, 0.04, 0.11, 0.19, 0.08][i])
    add(-3.3, 0, 2, 4, 0.17)
    add(-3.3, 2.6, 2, 1.2, 0.17, 'ramp', -0.17)
  }
  if (id === 2) {
    add(0, -2, 2.7, 0.34, 0.76, 'vault')
    add(0, 1.4, 2.7, 1.8, 1.38, 'ledge')
    add(3.4, -0.2, 2.5, 0.45, 2.45, 'wall')
    add(-3.4, 0.3, 2.5, 1.5, 1.04, 'ledge')
  }
  if (id === 3) add(0.94, 0, 0.22, 4.8, 2.15, 'brace')
  if (id === 4) add(-0.07, 0.54, 0.79, 0.208, 0.946, 'stand')
  const spawn = V(0, 0, id === 1 || id === 2 ? -4.2 : 0)
  const height = (x, z) => {
    let y = 0
    for (const b of blocks) {
      const u = (z - b.z) / b.d + 0.5
      if (Math.abs(x - b.x) <= b.w * 0.5 + 1e-6 && u >= -1e-6 && u <= 1.000001)
        y = Math.max(y, b.h + clamp(u) * b.rise)
    }
    return y
  }
  return { id, blocks, height, spawn, footwear: 'field', radius: id === 0 ? 16 : radius }
}

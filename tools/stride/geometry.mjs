// Offline QA. Match the fitted, clothed cast and the shader's signed
// micrometre packing. No collider or body bounds are used as ground truth.
import { names, V } from '../../character/3/rig.js'
import { reshape, reweight, clothOf } from '../../bodies/shape.js'
import { readMesh, evaluator } from '../astra/surface.mjs'
import { Box3, Ray, Triangle } from 'three'

const base = readMesh('bodies/base.glb')
const character = readMesh('hero/MC-scan.glb')
export function fitted(type, name, part = 0, scan = false) {
  const { v, w, ix, indices, morphs, normal } = (scan ? character : base)(name, part)
  const read = (i) => [0, 1, 2, 3].map((k) => [names[ix[4 * i + k]], w[4 * i + k]])
  if (type.base === 'H01') {
    for (let i = 0; i < v.length / 3; i++) {
      const inf = reweight(read(i), v[3 * i + 1], v[3 * i + 2])
      for (let k = 0; k < 4; k++) {
        ix[4 * i + k] = inf[k] ? names.indexOf(inf[k][0]) : 0
        w[4 * i + k] = inf[k]?.[1] || 0
      }
    }
  }
  const out = reshape(type, v, normal, read, clothOf(name))
  const packed = morphs.map((d) => {
    const n = scan ? out.normal : normal
    const a = new Float32Array(d.length)
    for (let i = 0; i < d.length; i += 3) {
      const delta = 1e-6 * Math.round(1e6 * (d[i] * n[i] + d[i + 1] * n[i + 1] + d[i + 2] * n[i + 2]))
      for (let c = i; c < i + 3; c++) a[c] = delta * out.normal[c]
    }
    return a
  })
  return evaluator(out.position, w, ix, indices, packed, out.normal)
}

const axis = V()
function tree(faces) {
  if (!faces.length) throw Error('Check region labels against the source geometry')
  const box = new Box3()
  for (const face of faces) box.union(face.box)
  if (faces.length <= 8) return { box, faces }
  box.getSize(axis)
  const key = axis.x > axis.y && axis.x > axis.z ? 'x' : axis.y > axis.z ? 'y' : 'z'
  faces.sort((a, b) => a.mid[key] - b.mid[key])
  const i = faces.length >> 1
  return { box, left: tree(faces.slice(0, i)), right: tree(faces.slice(i)) }
}
function refit(node) {
  const { box, left, right, faces } = node
  if (faces) {
    box.makeEmpty()
    for (const t of faces)
      box.union(t.box.makeEmpty().expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c))
  } else box.copy(refit(left)).union(refit(right))
  return box
}
export function region(parts, match) {
  const points = [],
    faces = []
  for (const mesh of parts) {
    const selected = mesh.filter((p, n, i) => match(n, p, i))
    const map = new Map()
    for (const i of selected) {
      const p = V().fromArray(mesh.v, 3 * i)
      p.joint = names[mesh.ix[i * 4]]
      p.mesh = mesh
      p.index = i
      map.set(i, p)
      points.push(p)
    }
    const ix = mesh.indices
    for (let i = 0; i < ix.length; i += 3) {
      const a = map.get(ix[i]),
        b = map.get(ix[i + 1]),
        c = map.get(ix[i + 2])
      if (!a || !b || !c) continue
      const tri = new Triangle(a, b, c)
      tri.box = new Box3().expandByPoint(a).expandByPoint(b).expandByPoint(c)
      tri.mid = tri.getMidpoint(V())
      faces.push(tri)
    }
  }
  const root = tree(faces)
  return {
    points,
    root,
    update(rig) {
      for (const p of points) p.mesh.vertex(p.index, rig, p)
      refit(root)
      return this
    },
  }
}

// Count distinct crossing triangle pairs, including an edge of either
// surface entering the other. No distance threshold or contact padding.
// Coincident coplanar triangles are outside this test.
const ray = new Ray(),
  hit = V()
function cuts(a, b, t) {
  ray.origin.copy(a)
  ray.direction.subVectors(b, a)
  if (!ray.intersectTriangle(t.a, t.b, t.c, false, hit)) return false
  return hit.distanceToSquared(a) <= ray.direction.lengthSq()
}
function crosses(u, v) {
  return cuts(u.a, u.b, v) || cuts(u.b, u.c, v) || cuts(u.c, u.a, v)
}
function count(a, b, flag) {
  if (!a.box.intersectsBox(b.box)) return 0
  if (!a.faces) return count(a.left, b, flag) + count(a.right, b, flag)
  if (!b.faces) return count(a, b.left, flag) + count(a, b.right, flag)
  let n = 0
  for (const u of a.faces) {
    if (!u.box.intersectsBox(b.box)) continue
    for (const v of b.faces) {
      if (u.box.intersectsBox(v.box) && (crosses(u, v) || crosses(v, u))) {
        if (flag) flag(u, v)
        n++
      }
    }
  }
  return n
}
export const crossings = (a, b, flag) => count(a.root, b.root, flag)

const near = V(),
  clamped = V()
function distance(box, p) {
  return box.clampPoint(p, clamped).distanceToSquared(p)
}
function closest(node, p, best) {
  if (node.faces) {
    for (const t of node.faces) {
      if (distance(t.box, p) > best) continue
      t.closestPointToPoint(p, near)
      best = Math.min(best, p.distanceToSquared(near))
    }
    return best
  }
  const d = distance(node.left.box, p),
    e = distance(node.right.box, p)
  if (Math.min(d, e) < best) best = closest(d < e ? node.left : node.right, p, best)
  if (Math.max(d, e) < best) best = closest(d < e ? node.right : node.left, p, best)
  return best
}
// Minimum vertex-to-triangle distance, one direction. Check crossings
// separately since an edge can traverse a face without a vertex inside.
export function gap(a, b, pick = () => true) {
  let min = Infinity
  for (const p of a.points) if (pick(p.joint) && distance(b.root.box, p) < min) min = closest(b.root, p, min)
  return Math.sqrt(min)
}

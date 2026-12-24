// Pieces are cut on the athletic A01 body. fitTo(type) reshapes them for whoever puts them on, with the
// same map that made that body (bodies/shape.js), so one jacket serves all 13 body types.
//   new Closet(model, adapt, { fit: fitTo('male-heavy') })
import * as T from 'three'
import { typeOf } from '../bodies/types.js'
import { reshape, reweight, shaper, builder, clothOf } from '../bodies/shape.js'
import { names } from '../character/3/rig.js'

const CLOTH = { top: 'tee', outer: 'hoodie', legs: 'denim', waist: 'denim' }

export function fitTo(id) {
  const type = typeof id === 'string' ? typeOf(id) : id, done = new WeakMap()
  return (parts, item) => {
    if (item.body && item.body !== 'A01') throw Error(`A piece cut on ${item.body} cannot be worn by ${type.id}: cut it on A01`)
    if (!done.has(parts)) done.set(parts, parts.map(part => ({ name: part.name, material: part.material, geometry: shaped(type, part.geometry, part.name === 'Skin' ? 'body' : item.cloth || CLOTH[item.slot] || 'body') })))
    return done.get(parts)
  }
}

/** The character's own model on its body: call on each skinned mesh before it is adapted. Model files hold the type's
    proportions but not the shoulders and chest (bodies/shape.js builder); an A01 model also takes a figure's own changes. */
export function ownShape(id) {
  const type = typeof id === 'string' ? typeOf(id) : id, map = type.base === 'A01' ? shaper(type) : builder(type)
  return skin => { if (map) skin.geometry = shaped({ ...type, base: 'A01' }, skin.geometry, clothOf(skin.parent?.name + skin.name), map) }
}

/** A character whose whole model is still cut on A01 (gang/people), put on any body type, clothes and skin alike. */
export function fromA01(id) {
  const type = typeof id === 'string' ? typeOf(id) : id
  return skin => { skin.geometry = shaped(type, skin.geometry, clothOf(skin.parent?.name + skin.name)) }
}

function shaped(type, src, cloth, map) {
  const g = new T.BufferGeometry(), P = src.attributes.position, N = src.attributes.normal, J = src.attributes.skinIndex, W = src.attributes.skinWeight, n = P.count
  for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index)
  const list = Array.from({ length: n }, (_, i) => { const inf = [0, 1, 2, 3].map(k => [names[J.getComponent(i, k)], W.getComponent(i, k)]); return type.base === 'H01' ? reweight(inf, P.getY(i), P.getZ(i)) : inf })
  if (type.base === 'H01') {
    const ji = new Uint16Array(4 * n), wi = new Float32Array(4 * n)
    list.forEach((inf, i) => inf.forEach(([b, w], k) => { ji[4 * i + k] = names.indexOf(b); wi[4 * i + k] = w }))
    g.setAttribute('skinIndex', new T.BufferAttribute(ji, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(wi, 4))
  }
  const flat = a => Float32Array.from({ length: 3 * n }, (_, i) => a.getComponent(i / 3 | 0, i % 3)), nrm = flat(N), out = reshape(type, flat(P), nrm, i => list[i], cloth, map)
  g.setAttribute('position', new T.BufferAttribute(out.position, 3)); g.setAttribute('normal', new T.BufferAttribute(out.normal, 3))
  // corrective shapes push along the surface: same distance, new direction
  if (src.morphAttributes.position) g.morphAttributes.position = src.morphAttributes.position.map(m => {
    const d = new Float32Array(3 * n)
    for (let i = 0; i < n; i++) { const s = m.getX(i) * nrm[3 * i] + m.getY(i) * nrm[3 * i + 1] + m.getZ(i) * nrm[3 * i + 2]; if (s) for (let k = 0; k < 3; k++) d[3 * i + k] = s * out.normal[3 * i + k] }
    return new T.BufferAttribute(d, 3)
  })
  g.morphTargetsRelative = src.morphTargetsRelative
  return g
}

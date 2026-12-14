// Browser / Node integration helpers. These use Three's public track
// interpolants rather than changing the renderer or the imported scene.
import { Rig, V, Q, names, bind, parent, clamp } from './rig.js'

const canonical = new Map(
  names.flatMap((n) => [
    [n, n],
    [n.replace('.', ''), n],
  ]),
)
export const upperBody = (name) => (/^(root|pelvis|thigh|shin|foot|toe|tip)/.test(name) ? 0 : 1)
export function blend(target, source, weight, { mask = () => 1, additive = false, rootMotion = true } = {}) {
  const amount = clamp(weight)
  if (rootMotion) {
    const a = amount * mask('root')
    if (additive) target.root.addScaledVector(source.root, a)
    else target.root.lerp(source.root, a)
  }
  target.layer(source, amount, mask, additive)
  for (let i = 0; i < target.morph.length; i++) {
    const tag =
      i === 0
        ? 'chest'
        : ['upperArm', 'forearm', 'shin', 'thigh', 'clavicle', 'thigh'][(i - 1) % 6] + (i >= 7 ? '.R' : '.L')
    const w = amount * mask(tag)
    const delta = source.morph[i] - (additive ? 0 : target.morph[i])
    target.morph[i] = clamp(target.morph[i] + delta * w)
  }
  return target
}
// Build a local-space delta from a reference frame for additive playback.
export function difference(rig, reference, out = new Rig()) {
  out.root.copy(rig.root).sub(reference.root)
  for (const b of out.list) b.local.copy(reference.b[b.name].local).invert().multiply(rig.b[b.name].local)
  for (let i = 0; i < out.morph.length; i++) out.morph[i] = rig.morph[i] - reference.morph[i]
  out.fk()
  return out
}
function sampleTracks(clip) {
  return clip.tracks.map((track) => {
    const split = track.name.lastIndexOf('.')
    return {
      bone: track.name.slice(0, split),
      property: track.name.slice(split + 1),
      curve: track.createInterpolant(),
    }
  })
}
export function player(clip) {
  const curves = sampleTracks(clip)
  const duration = clip.duration
  const scratch = new Rig()
  function sample(seconds, { loop = true, inPlace = false } = {}) {
    const t =
      loop && duration > 0 ? ((seconds % duration) + duration) % duration : clamp(seconds, 0, duration)
    scratch.root.set(0, 0, 0)
    scratch.morph.fill(0)
    for (const b of scratch.list) b.local.identity()
    for (const { bone, property, curve } of curves) {
      const values = curve.evaluate(t)
      const name = canonical.get(bone)
      if (property === 'morphTargetInfluences') scratch.morph.set(values.subarray(0, 13))
      if (!name) continue
      if (name === 'root' && property === 'position') scratch.root.fromArray(values)
      if (property === 'quaternion') scratch.b[name].local.fromArray(values).normalize()
    }
    if (inPlace) {
      scratch.root.x = 0
      scratch.root.z = 0
    }
    scratch.fk()
    return scratch
  }
  const displacement = sample(duration, { loop: false }).root.clone().sub(sample(0).root)
  return { sample, displacement, duration }
}

// BVHLoader returns a rest skeleton and a clip. Supply explicit mappings
// (target name -> BVH joint name). Scene axis conversion and per-segment
// rest compensation are independent of the proportions of the performer.
export function retargetBVH(
  { skeleton, clip },
  map,
  { basis = Q(), scale = 1, translation = 'pelvis', alignment = {} } = {},
) {
  const target = new Rig(),
    curves = sampleTracks(clip)
  const source = Object.fromEntries(skeleton.bones.map((b) => [b.name, b]))
  const q0 = Object.fromEntries(skeleton.bones.map((b) => [b.name, b.quaternion.clone()]))
  const root = skeleton.bones[0]
  root.updateMatrixWorld(true)
  const ref = {},
    align = {},
    basisInv = basis.clone().invert()
  const mapped = Object.entries(map)
  for (const [dst, src] of mapped) {
    if (!target.b[dst] || !source[src]) throw Error('Unmapped joint ' + dst + ' / ' + src)
    const b = source[src]
    ref[dst] = b.getWorldQuaternion(Q()).invert()
    const child = names.find((n) => parent(n) === dst && map[n])
    align[dst] = alignment[dst]?.clone() || Q()
    if (child && !alignment[dst]) {
      const direction = source[map[child]]
        .getWorldPosition(V())
        .sub(b.getWorldPosition(V()))
        .applyQuaternion(basis)
      if (direction.lengthSq() > 1e-9)
        align[dst].setFromUnitVectors(bind[child].clone().sub(bind[dst]).normalize(), direction.normalize())
    }
  }
  if (!source[map[translation]]) throw Error('Map the source translation joint')
  const rootBone = source[map[translation]]
  let start = null
  function sample(seconds) {
    for (const b of skeleton.bones) b.quaternion.copy(q0[b.name])
    for (const { bone, property, curve } of curves) {
      const b = source[bone]
      if (b && (property === 'position' || property === 'quaternion'))
        b[property].fromArray(curve.evaluate(seconds))
    }
    root.updateMatrixWorld(true)
    const p = rootBone.getWorldPosition(V())
    if (!start) start = p.clone()
    target.root.copy(p).sub(start).applyQuaternion(basis).multiplyScalar(scale)
    for (const b of target.list) {
      const n = b.name
      if (!map[n]) target.local(n, Q())
      else {
        const q = source[map[n]].getWorldQuaternion(Q()).multiply(ref[n])
        q.premultiply(basis).multiply(basisInv).multiply(align[n])
        target.world(n, q)
      }
    }
    return target
  }
  sample(0)
  return { sample, duration: clip.duration }
}

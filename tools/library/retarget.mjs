// Turns a clip from another skeleton into frames on Astra's 68 joints.
// Known skeletons are the toolkit's alias maps (Mixamo, Hood Hero humanoid_v1, Meshy, Rigify), so a new
// source rig is added once, there. Each joint keeps the turn it made away from its own rest pose, and limb
// joints are first lined up with ours, so a T-pose and an A-pose source both land correctly.
import { readFileSync, readdirSync } from 'node:fs'
import { Rig, V, Q, names, bind, clamp, wrap } from '../../character/3/rig.js'
import { PELVIS } from '../../library/clip.js'

const ALIASES = new URL('../../toolkit/profiles/humanoid/aliases/', import.meta.url)
const SIDES = [['.l', '.L', 1], ['.r', '.R', -1]]
/** Our joint -> toolkit role, and the child joint that says which way the limb points. */
const LIMBS = { clavicle: ['clavicle'], upperArm: ['upperArm', 'forearm'], forearm: ['forearm', 'hand'], hand: ['hand', 'middle1'],
  thigh: ['thigh', 'shin'], shin: ['calf', 'foot'], foot: ['foot'], toe: ['toes'] }
const DIGITS = ['thumb', 'index', 'middle', 'ring', 'little']
/** How our three back joints share the source's whole spine. */
const BACK = [['lumbar', 0.33], ['spine', 0.67], ['chest', 1]]
const SOLE = 0.084

const clean = (n) => n.replace(/[\s:.[\]/]/g, '') // three.js strips these from node names when it loads a file

export function mapSkeleton(bones) {
  const byName = new Map(bones.map((b) => [clean(b.name), b]))
  for (const file of readdirSync(ALIASES)) {
    const alias = JSON.parse(readFileSync(new URL(file, ALIASES), 'utf8'))
    const find = (n) => ['', ...(alias.stripPrefixes ?? [])].map((p) => byName.get(clean(p + n))).find(Boolean)
    if (!(alias.detect?.all ?? []).every(find)) continue
    const role = (r) => (alias.roles[r] ?? []).map(find).find(Boolean)
    const map = { pelvis: role('pelvis'), neck: role('neck'), head: role('head') }
    for (const [low, up] of SIDES) {
      for (const [ours, [r]] of Object.entries(LIMBS)) map[ours + up] = role(r + low)
      for (const d of DIGITS) for (let i = 1; i <= 3; i++) map[d + i + up] = role(`${d}0${i}${low}`)
    }
    const back = []
    for (let b = map.neck?.parent; b && b !== map.pelvis; b = b.parent) back.unshift(b)
    const missing = Object.keys(map).filter((k) => !map[k])
    const vital = missing.filter((k) => !/^(thumb|index|middle|ring|little|toe|clavicle)/.test(k))
    if (vital.length) throw Error(`${alias.label}: the file has no joint for ${vital.join(', ')}`)
    if (!back.length) throw Error(`${alias.label}: no spine joints between the hips and the neck`)
    return { alias: alias.id, map, back, missing }
  }
  throw Error('This skeleton is not one we know. Add its joint names to toolkit/profiles/humanoid/aliases/.')
}

/** A file made on our own 68 joints (a GLB of ours posed in Blender): joint by name, or null when it isn't one. */
function ownSkeleton(bones) {
  const byName = new Map(bones.map((b) => [clean(b.name), b])), list = names.map((n) => byName.get(clean(n)))
  return list.every(Boolean) ? list : null
}
/** Nothing to translate: every joint keeps exactly the turn it was given. */
function sameSkeleton(list, { rest, pose, duration }, { fps, inPlace, facing }) {
  const face = Q().setFromAxisAngle(V(0, 1), facing), unface = face.clone().invert()
  const turned = (b) => face.clone().multiply(b.getWorldQuaternion(Q())).multiply(unface)
  const hip = list[names.indexOf('pelvis')], where = () => hip.getWorldPosition(V()).applyQuaternion(face)
  rest()
  const still = list.map((b) => turned(b).invert()), start = where(), scale = PELVIS / start.y
  const rig = new Rig(), frames = [], count = Math.max(2, Math.round(duration * fps) + 1)
  for (let i = 0; i < count; i++) {
    pose((i / (count - 1)) * duration)
    const at = where().sub(start)
    if (inPlace) at.x = at.z = 0
    list.forEach((b, j) => rig.world(names[j], turned(b).multiply(still[j])))
    frames.push({ hips: V(at.x * scale, PELVIS + at.y * scale, at.z * scale), q: rig.list.map((b) => b.local.clone()) })
  }
  ground(frames)
  return { frames, fps: (count - 1) / duration, alias: 'astra-68', missing: [] }
}

/**
 * `pose(t)` must put the source skeleton in its pose at t seconds (world matrices updated) and `rest()` in its
 * rest pose. Returns frames ready for encode(), and what the feet do.
 */
export function retarget({ bones, rest, pose, duration }, { fps = 30, inPlace = false, facing = 0 } = {}) {
  const own = ownSkeleton(bones)
  if (own) return sameSkeleton(own, { rest, pose, duration }, { fps, inPlace, facing })
  const { alias, map, back, missing } = mapSkeleton(bones)
  const face = Q().setFromAxisAngle(V(0, 1), facing), unface = face.clone().invert()
  const where = (b) => b.getWorldPosition(V()).applyQuaternion(face)
  const turned = (b) => face.clone().multiply(b.getWorldQuaternion(Q())).multiply(unface)
  rest()
  const line = {}, restQ = new Map()
  for (const b of [...Object.values(map).filter(Boolean), ...back]) restQ.set(b, turned(b).invert())
  for (const [, side] of SIDES) for (const [ours, [, child]] of Object.entries(LIMBS)) {
    const from = map[ours + side], to = child && map[child + side]
    if (from && to) line[ours + side] = Q().setFromUnitVectors(
      bind[child + side].clone().sub(bind[ours + side]).normalize(), where(to).sub(where(from)).normalize())
  }
  // Fingers lie along the hand in both rests, so they line up the way the hand did.
  for (const n of names) if (/^(thumb|index|middle|ring|little)[123]/.test(n)) line[n] = line['hand' + n.slice(-2)]
  const floor = Math.min(...['.L', '.R'].map((s) => where(map['foot' + s]).y))
  const legs = where(map.pelvis).y - floor
  const scale = (PELVIS - SOLE) / legs
  const start = where(map.pelvis)

  const rig = new Rig(), frames = []
  const count = Math.max(2, Math.round(duration * fps) + 1)
  for (let i = 0; i < count; i++) {
    pose((i / (count - 1)) * duration)
    // the joint's turn away from its rest pose, applied to ours
    const turn = (b, ours) => turned(b).multiply(restQ.get(b)).multiply(line[ours] ?? Q())
    const root = turn(map.pelvis, 'pelvis')
    const at = where(map.pelvis).sub(start)
    if (inPlace) at.x = at.z = 0
    const hips = V(at.x * scale, PELVIS + at.y * scale, at.z * scale)
    // As in the live motion, the root joint carries the hips' turn and the pelvis stays at rest.
    rig.local('root', root)
    rig.local('pelvis', Q())
    const spine = [map.pelvis, ...back].map((b) => turn(b))
    for (const [ours, share] of BACK) {
      const u = share * (spine.length - 1), k = Math.min(Math.floor(u), spine.length - 2)
      rig.world(ours, spine[k].clone().slerp(spine[k + 1], u - k))
    }
    rig.world('neck', turn(map.neck)); rig.world('head', turn(map.head)); rig.local('jaw', Q())
    for (const [, side, s] of SIDES) {
      const put = (n) => (map[n + side] ? rig.world(n + side, turn(map[n + side], n + side)) : rig.local(n + side, Q()))
      put('clavicle'); put('upperArm')
      // The forearm only bends at the elbow; its spin goes to the twist joint (most of it) and the wrist,
      // the way hero/pose.js shares it, so the skin does not wring at the elbow.
      const fore = put('forearm'), axis = V(0.5 * s, -Math.sqrt(0.75), 0)
      const about = 2 * Math.atan2(fore.local.x * axis.x + fore.local.y * axis.y, fore.local.w)
      rig.local('forearm' + side, fore.local.clone().multiply(Q().setFromAxisAngle(axis, -wrap(about))))
      const goal = map['hand' + side] ? turn(map['hand' + side], 'hand' + side) : fore.q.clone()
      const rel = fore.q.clone().invert().multiply(goal)
      const spin = clamp(wrap(2 * Math.atan2(rel.x * axis.x + rel.y * axis.y, rel.w)), -2.63, 2.63)
      rig.local('twist' + side, Q().setFromAxisAngle(axis, 0.72 * spin))
      rig.world('hand' + side, goal)
      for (const d of DIGITS) { for (let k = 1; k <= 3; k++) put(d + k); rig.local(d + 4 + side, Q()) }
      put('thigh'); put('shin'); put('foot'); put('toe'); rig.local('tip' + side, Q())
    }
    frames.push({ hips, q: rig.list.map((b) => b.local.clone()) })
  }
  ground(frames)
  return { frames, fps: (count - 1) / duration, alias, missing: missing.filter((m) => !m.includes('.R')) }
}

/** Lowest point of the feet in a frame: heel and ball, over the sole. */
export function lowest(rig, frame) {
  frame.q.forEach((q, i) => rig.list[i].local.copy(q))
  rig.root.copy(frame.hips).sub(V(0, PELVIS).applyQuaternion(frame.q[0]))
  rig.fk()
  return Math.min(...['.L', '.R'].flatMap((s) => [rig.b['foot' + s].p.y - SOLE, rig.b['toe' + s].p.y - 0.028]))
}
/** Our legs are not the source's, so set the whole clip on the floor by its usual lowest foot. */
export function ground(frames) {
  const rig = new Rig()
  const low = frames.map((f) => lowest(rig, f)).sort((a, b) => a - b)
  const lift = -low[Math.floor(low.length * 0.1)]
  for (const f of frames) f.hips.y += lift
  return lift
}

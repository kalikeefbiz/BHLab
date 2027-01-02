// The library's rules, checked on every push: npm run test:library
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Bone, Quaternion, Vector3 } from 'three'
import { Rig, V, Q, names } from '../../character/3/rig.js'
import { Motion } from '../../character/3/motion.js'
import { Clip, ClipLayer, encode, PELVIS } from '../../library/clip.js'
import { load, problems, ROOT } from './registry.mjs'
import { retarget } from './retarget.mjs'
import { check, report } from './check.mjs'

const near = (a, b, within, what) => assert.ok(a.distanceTo(b) < within, `${what}: ${a.toArray()} is not ${b.toArray()}`)

test('the registry is sound, and nothing approved has changed since', () => assert.deepEqual(problems(load()), []))

test('an approved file that changes, or an approval nobody gave, is caught', () => {
  const lib = load(), quanny = lib.characters.find((c) => c.id === 'quanny')
  quanny.approval.hash = 'sha256:old'
  assert.match(problems(lib).join(), /quanny: the file changed after it was approved/)
  delete quanny.approval
  assert.match(problems(lib).join(), /quanny: approved needs who, when and what was said/)
})

test('someone new in wardrobe/gangs.js who is not in the library is caught', () => {
  const lib = load()
  lib.characters = lib.characters.filter((c) => c.id !== 'boogie')
  assert.deepEqual(problems(lib), ['boogie: is in wardrobe/gangs.js but not in the library'])
})

test('every animation file plays, and every approved one keeps within the limits', () => {
  for (const m of load().moves.filter((m) => m.file)) {
    const data = JSON.parse(readFileSync(new URL(m.file, ROOT), 'utf8'))
    assert.equal(data.id, m.id)
    new Clip(data)
    if (m.status === 'approved') assert.ok(!report(check(m)), m.id)
  }
})

/** A Mixamo skeleton in its T-pose, in centimetres, with joint axes unlike ours. */
function mixamo() {
  const bones = [], odd = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.7)
  const add = (name, parent, x, y, z) => {
    const b = Object.assign(new Bone(), { name: 'mixamorig' + name })
    parent?.add(b)
    b.updateWorldMatrix(true, false)
    b.position.copy(new Vector3(x, y, z)); if (parent) parent.worldToLocal(b.position)
    if (!parent) b.quaternion.copy(odd)
    b.updateWorldMatrix(true, false)
    bones.push(b)
    return b
  }
  const hips = add('Hips', null, 0, 100, 0)
  const chest = add('Spine2', add('Spine1', add('Spine', hips, 0, 110, 0), 0, 122, 0), 0, 135, 0)
  add('Head', add('Neck', chest, 0, 150, 0), 0, 160, 2)
  for (const [n, s] of [['Left', 1], ['Right', -1]]) {
    const arm = add(n + 'Arm', add(n + 'Shoulder', chest, 6 * s, 144, 0), 18 * s, 144, 0)
    add(n + 'HandMiddle1', add(n + 'Hand', add(n + 'ForeArm', arm, 46 * s, 144, 0), 72 * s, 144, 0), 81 * s, 144, 0)
    const foot = add(n + 'Foot', add(n + 'Leg', add(n + 'UpLeg', hips, 9 * s, 95, 0), 9 * s, 52, 0), 9 * s, 10, 0)
    add(n + 'ToeBase', foot, 9 * s, 2, 12)
  }
  return bones
}
/** Turn a joint about a world axis through itself. */
function swing(bone, axis, angle) {
  const parent = bone.parent.getWorldQuaternion(new Quaternion())
  const turn = parent.clone().invert().multiply(new Quaternion().setFromAxisAngle(axis, angle)).multiply(parent)
  bone.quaternion.premultiply(turn)
}
function take(move) {
  const bones = mixamo(), still = bones.map((b) => [b, b.position.clone(), b.quaternion.clone()])
  const rest = () => { for (const [b, p, q] of still) { b.position.copy(p); b.quaternion.copy(q) } bones[0].updateMatrixWorld(true) }
  const pose = (t) => { rest(); move(Object.fromEntries(bones.map((b) => [b.name.slice(9), b])), t); bones[0].updateMatrixWorld(true) }
  const { frames } = retarget({ bones, rest, pose, duration: 0.5 })
  const rig = new Rig(), f = frames.at(-1)
  f.q.forEach((q, i) => rig.list[i].local.copy(q))
  rig.root.copy(f.hips).sub(V(0, PELVIS).applyQuaternion(f.q[0])); rig.fk()
  const toward = (a, b) => rig.b[b].p.clone().sub(rig.b[a].p).normalize()
  return { rig, toward }
}

test('a Mixamo T-pose lands as a T-pose, feet on the floor', () => {
  const { rig, toward } = take(() => {})
  near(toward('upperArm.L', 'forearm.L'), V(1), 0.02, 'left arm')
  near(toward('forearm.R', 'hand.R'), V(-1), 0.02, 'right forearm')
  assert.ok(Math.abs(rig.b['foot.L'].p.y - 0.084) < 0.01)
})
test('limbs point where the source points them, on both sides', () => {
  const { toward } = take((b) => {
    swing(b.LeftForeArm, new Vector3(0, 1, 0), -Math.PI / 2)
    swing(b.RightArm, new Vector3(0, 0, 1), Math.PI / 2)
    swing(b.RightUpLeg, new Vector3(1, 0, 0), -Math.PI / 2)
  })
  near(toward('upperArm.L', 'forearm.L'), V(1), 0.02, 'left upper arm')
  near(toward('forearm.L', 'hand.L'), V(0, 0, 1), 0.03, 'left forearm')
  near(toward('upperArm.R', 'forearm.R'), V(0, -1), 0.02, 'right upper arm')
  assert.ok(toward('thigh.R', 'shin.R').z > 0.99, 'right thigh')
})

test('a clip survives being saved, and the layer hands the live motion back untouched', () => {
  const lift = Q().setFromAxisAngle(V(0, 0, 1), 0.8), j = names.indexOf('upperArm.L')
  const still = () => names.map(() => Q())
  const up = still(); up[j].copy(lift)
  const data = encode({ id: 'x', fps: 30, loop: false, frames: Array.from({ length: 31 }, () => ({ hips: V(0, PELVIS), q: up })) })
  const clip = new Clip(JSON.parse(JSON.stringify(data)))
  assert.deepEqual(data.joints, ['upperArm.L'])
  assert.ok(clip.sample(0.5).q[j].angleTo(lift) < 0.001)
  const m = new Motion(0), layer = new ClipLayer()
  for (let i = 0; i < 30; i++) m.tick(1 / 60, { move: V(), speed: 1 })
  const before = m.rig.list.map((b) => b.local.toArray()), root = m.rig.root.toArray()
  layer.play(clip, { fade: 0.1 })
  for (let i = 0; i < 12; i++) { layer.restore(m.rig); layer.apply(m.rig, 1 / 60, V(0, 0, 0)) }
  assert.ok(m.rig.b['upperArm.L'].local.angleTo(lift) < 0.01)
  layer.restore(m.rig)
  assert.deepEqual(m.rig.list.map((b) => b.local.toArray()), before)
  assert.deepEqual(m.rig.root.toArray(), root)
  for (let i = 0; i < 90; i++) { layer.restore(m.rig); layer.apply(m.rig, 1 / 60, V(0, 0, 0)) }
  assert.equal(layer.playing, false, 'a one-shot leaves by itself')
})

test('a file posed on our own skeleton comes through unchanged', () => {
  const rig = new Rig(), bones = []
  for (const n of names) {
    const b = Object.assign(new Bone(), { name: n.replace('.', '') }), up = rig.b[n].par
    if (up) bones[names.indexOf(up.name)].add(b)
    b.position.copy(rig.b[n].offset); bones.push(b)
  }
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 0.6, 0.8), 0.9)
  const at = (q) => () => { bones[names.indexOf('forearm.L')].quaternion.copy(q); bones[0].updateMatrixWorld(true) }
  const { frames, alias } = retarget({ bones, rest: at(new Quaternion()), pose: at(turn), duration: 0.5 })
  assert.equal(alias, 'astra-68')
  assert.ok(frames.at(-1).q[names.indexOf('forearm.L')].angleTo(turn) < 1e-3)
  assert.ok(frames.at(-1).q.every((q, i) => names[i] === 'forearm.L' || q.angleTo(new Quaternion()) < 1e-3))
})

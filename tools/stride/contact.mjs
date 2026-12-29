import { fitted, region, crossings, gap } from './geometry.mjs'
import { V, Rig } from '../../character/3/rig.js'
import { StreetMotion } from '../../character/3/motion.js'
import { BodyRig } from '../../bodies/fit.js'
import { Pose, TRIM, STOUT } from '../../hero/pose.js'

export function subject(type, scan = false, PoseClass = Pose, RigClass = BodyRig) {
  const rig = scan ? new Rig() : new RigClass(type)
  const pose = new PoseClass(type.stout ? STOUT : TRIM)
  const get = (name, id = 0) => fitted(type, name, id, scan)
  const sweatshirt = [get('Hoodie'), get('Hoodie', 1), get('Hoodie', 2), get('Hoodie', 3)]
  const bare = [get('Base', 1)]
  const fingers = [get('Hands', 1), get('Hands', 0)]
  const body = (n) => /^(chest|spine|pelvis|lumbar|neck|clavicle)/.test(n)
  const trunk = region([...sweatshirt, get('Crewneck'), get('Crewneck', 1), get('Base'), ...bare], body)
  const wrist = (s) =>
    region([...sweatshirt, ...bare], (n) => n.endsWith(s) && /^(forearm|twist|hand)/.test(n))
  const hand = (s) => region(fingers, (n, p) => p.x * s > 0)
  const left = hand(1),
    right = hand(-1)
  const forearm = wrist('.L'),
    far = wrist('.R')
  const moving = type.scale
  const isThumb = (n) => n.startsWith('thumb')
  function solve(src, kind, dt = 1, clock = 2, still = true, raise = 1) {
    if (scan) rig.copy(src)
    else {
      rig.upright = raise
      rig.follow(src)
    }
    pose.set(kind)
    pose.apply(rig, dt, clock, still)
    pose.saved = null
    rig.skin()
    return rig
  }
  function againstBody(dist = false) {
    left.update(rig)
    forearm.update(rig)
    trunk.update(rig)
    return {
      palm: crossings(left, trunk),
      sleeve: crossings(forearm, trunk),
      ...(dist
        ? { palmMM: gap(left, trunk) * 1000 * moving, sleeveMM: gap(forearm, trunk) * 1000 * moving }
        : {}),
    }
  }
  function againstHands(dist = false) {
    left.update(rig)
    right.update(rig)
    far.update(rig)
    forearm.update(rig)
    let thumb = 0
    const pairs = crossings(left, right, (u) => {
      if (isThumb(u.a.joint) || isThumb(u.b.joint) || isThumb(u.c.joint)) thumb++
    })
    return {
      thumb,
      rest: pairs - thumb,
      cuffs: crossings(left, far) + crossings(right, forearm) + crossings(forearm, far),
      ...(dist
        ? {
            thumbMM: gap(left, right, isThumb) * 1000 * moving,
            fingerMM: gap(left, right, (n) => !isThumb(n)) * 1000 * moving,
          }
        : {}),
    }
  }
  return { rig, pose, solve, againstBody, againstHands, trunk, left, right, forearm, far, sweatshirt, bare }
}

export function frame(speed = 0, ticks = 120) {
  const m = new StreetMotion()
  m.bound = m.world.radius = 1e6
  for (let i = 0; i < ticks; i++) m.tick(1 / 60, { move: V(0, 0, +!!speed), speed })
  return m
}

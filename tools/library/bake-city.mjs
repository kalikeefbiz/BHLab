// Brings the player's moves into the library from Hood-Hero-Lab, where they are written as short pose tables
// (src/strip/player/moves.ts) and solved onto the same 68 joints (moveLayer.ts). Run it again after they change:
//   node --experimental-transform-types tools/library/bake-city.mjs ../Hood-Hero-Lab
// The tables stay the source of truth for the game, where a vault adapts to each fence. These are takes of them
// at one typical size, so every body can be checked doing them.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { encode, PELVIS } from '../../library/clip.js'
import { load, save, ROOT } from './registry.mjs'
import { check, report } from './check.mjs'

const lab = resolve(process.argv[2] ?? '../Hood-Hero-Lab')
const use = (p) => import(pathToFileURL(`${lab}/${p}`).href)
const { vaultMove, climbMove, jumpMove, leapMove, sampleMove, travelAt } = await use('src/strip/player/moves.ts')
const { MoveLayer } = await use('src/strip/player/moveLayer.ts')
const { Motion } = await use('src/astra/motion.js')
const { V } = await use('src/astra/rig.js')
const commit = execFileSync('git', ['-C', lab, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()

const fence = { top: 1.2, depth: 0.06 }, wall = { top: 1.8, depth: 0.06 }
const TAKES = [
  { id: 'vault', name: 'Vault a yard fence', move: vaultMove(fence.top, fence.depth, -0.75, 1.6), over: fence },
  { id: 'climb', name: 'Climb a tall fence', move: climbMove(wall.top, wall.depth, -0.6), over: wall },
  { id: 'jump', name: 'Jump on the spot', move: jumpMove() },
  { id: 'running-jump', name: 'Running jump', move: leapMove(), speed: 4.2 },
]
const FPS = 30
const lib = load()

for (const { id, name, move, over, speed = 0 } of TAKES) {
  const layer = new MoveLayer(), frames = [], count = Math.round(move.duration * FPS) + 1
  const m = new Motion(0)
  for (let i = 0; i < 60; i++) m.tick(1 / 60, { move: V(), speed: 0.01 })
  for (let i = 0; i < count; i++) {
    const t = (i / (count - 1)) * move.duration
    const at = V(0, 0, over ? travelAt(move, t) : speed * t), origin = over ? V() : at
    layer.apply(m.rig, { at, yaw: 0, speed: 0, stride: 0, time: t, crouch: 0, cover: null, empty: true },
      { pose: sampleMove(move, t), weight: 1, hips: at, origin, yaw: 0 })
    const q = m.rig.list.map((b) => b.local.clone())
    frames.push({ hips: m.rig.b.root.p.clone().add(V(0, PELVIS).applyQuaternion(m.rig.b.root.q)), q })
    layer.restore(m.rig)
  }
  const clip = encode({ id, fps: (count - 1) / move.duration, loop: false, frames, ...(over && { over }) })
  report(check(clip))
  const file = `public/library/moves/${id}.json`, url = new URL(file, ROOT), text = JSON.stringify(clip) + '\n'
  const old = lib.moves.find((r) => r.id === id)
  if (old && existsSync(url) && readFileSync(url, 'utf8') === text) continue // nothing new: keep its status
  writeFileSync(url, text)
  const row = { id, name, status: 'in-review', file, source: `Made by Claude for Hood Hero (Hood-Hero-Lab ${commit}, src/strip/player/moves.ts)`, inCity: 'player' }
  if (old) lib.moves[lib.moves.indexOf(old)] = row
  else lib.moves.push(row)
}
save(lib)


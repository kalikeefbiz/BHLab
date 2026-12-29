// Evaluate the installed city movement layer without copying its authored
// movement data to the lab or changing the checkout.
import { createRequire } from 'node:module'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { fitted } from './geometry.mjs'
import { V } from '../../character/3/rig.js'
import { StreetMotion } from '../../character/3/motion.js'
import { BodyRig } from '../../bodies/fit.js'
import { TYPES } from '../../bodies/types.js'

const city = resolve(process.argv[2] || '../Hood-Hero-Lab')
const { build } = createRequire(join(city, 'package.json'))('esbuild')
const directory = mkdtempSync(join(tmpdir(), 'vesper-city-'))
const file = join(directory, 'geometry.mjs')
let data
try {
  await build({
    absWorkingDir: city,
    stdin: {
      contents:
        "export * from './src/strip/player/moveLayer.ts'; export * from './src/strip/player/moves.ts'",
      resolveDir: city,
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: file,
  })
  data = await import(pathToFileURL(file))
} finally {
  rmSync(directory, { recursive: true, force: true })
}
const { sampleMove, vaultMove, climbMove, MoveLayer, fitCrossing } = data
const cases = [
  ['run', vaultMove(1.2, 0.05, -0.74, 4.2), 1.2],
  ['stand', vaultMove(0.9, 0.5, -0.4, 0), 0.9],
  ['left', vaultMove(1.2, 0.05, -0.74, 1, true), 1.2],
  ['climb', climbMove(1.8, 0.05, -0.5), 1.8],
  ['low', climbMove(1.5, 0.05, -0.5), 1.5],
  ['deep', vaultMove(1.33, 0.7, -0.44, 1), 1.33],
  ['left run', vaultMove(1.2, 0.05, -0.74, 4.2, true), 1.2],
]
const round = (x) => Math.round(x * 100) / 100
const results = []
for (const type of TYPES) {
  const m = new StreetMotion(),
    rig = new BodyRig(type)
  const shoes = [0, 1, 2].map((i) => fitted(type, 'LowTops', i))
  const hands = fitted(type, 'Hands', 1)
  const soles = ['.L', '.R'].map((s) =>
    shoes.map((shoe) => shoe.filter((p, n) => n.endsWith(s) && p.y < 0.115)),
  )
  const palms = ['.L', '.R'].map((s) => hands.filter((p, n) => n === 'hand' + s))
  const probe = V()
  for (const [name, move, top] of cases) {
    const depth = name === 'deep' ? 0.7 : name === 'stand' ? 0.5 : 0.05
    let minSole = Infinity,
      minPalm = Infinity,
      maxPalm = -Infinity,
      missedRail = 0
    const layer = new MoveLayer(type.stout ? 0.6 : 1)
    const prev = new Map()
    let samples = 0,
      contacts = 0,
      maxError = 0,
      low = Infinity,
      maxAngle = 0,
      elbow = 0,
      distorted = 0,
      worst = ''
    for (let j = 0; j <= Math.floor(60 * move.duration + 1e-6); j++) {
      const t = j / 60,
        raw = sampleMove(move, t),
        p = fitCrossing ? fitCrossing(raw, top, type.scale) : raw,
        hips = V(0, 0, p.hip[2])
      rig.follow(m.rig)
      layer.apply(
        rig,
        { at: hips, yaw: 0, speed: 0, time: t, crouch: 0, cover: null, empty: true },
        { pose: p, origin: V(), yaw: 0, hips, weight: 1, depth: depth / type.scale },
      )
      ++samples
      rig.skin()
      for (const bone of rig.list) {
        const change = (180 / Math.PI) * (prev.get(bone.name)?.angleTo(bone.local) || 0)
        if (change > maxAngle) {
          maxAngle = change
          worst = bone.name + ' @ ' + j
        }
        prev.set(bone.name, bone.local.clone())
        if (![...bone.p.toArray(), ...bone.local.toArray()].every(Number.isFinite))
          throw Error(type.id + '/' + name + ' non-finite joint ' + bone.name)
      }
      for (const [s, h] of [
        ['.L', p.handL],
        ['.R', p.handR],
      ]) {
        const at = (n) => rig.b[n + s].p
        const side = s === '.L' ? 0 : 1
        if (at('foot').y < 0.32) {
          for (let k = 0; k < shoes.length; k++)
            for (const v of soles[side][k]) {
              shoes[k].vertex(v, rig, probe)
              minSole = Math.min(minSole, probe.y * type.scale)
            }
        }
        low = Math.min(low, at('foot').y - 0.084, at('toe').y - 0.02)
        elbow = Math.max(
          elbow,
          (180 / Math.PI) *
            at('forearm')
              .clone()
              .sub(at('upperArm'))
              .angleTo(at('twist').clone().sub(at('forearm'))),
        )
        if (h[3] > 0.98) {
          ++contacts
          let contact = Infinity
          for (const v of palms[side]) {
            hands.vertex(v, rig, probe)
            const z = probe.z * type.scale
            if (z >= 0 && z <= depth) contact = Math.min(contact, probe.y * type.scale - top)
          }
          if (contact === Infinity) missedRail++
          else {
            minPalm = Math.min(minPalm, contact)
            maxPalm = Math.max(maxPalm, contact)
          }
          const target = V(h[0], top / (fitCrossing ? type.scale : 1) + 0.045, h[2])
          maxError = Math.max(maxError, at('hand').distanceTo(target))
          distorted = Math.max(distorted, Math.abs(at('hand').y * type.scale - (top + 0.045 * type.scale)))
        }
      }
      layer.restore(rig)
    }
    results.push({
      type: type.id,
      move: name,
      samples,
      contacts,
      shoeMm: round(minSole * 1000),
      minPalmMm: round(minPalm * 1000),
      maxPalmMm: round(maxPalm * 1000),
      missedRail,
      wristMm: round(maxError * 1000),
      lowMm: round(low * 1000),
      scaledHeightErrorMm: round(distorted * 1000),
      jointDelta: round(maxAngle),
      worst,
      elbow: round(elbow),
    })
  }
}
const summary = {
  fittedCrossing: !!fitCrossing,
  city: execFileSync('git', ['-C', city, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  builds: TYPES.length,
  cases: results.length,
  frames: results.reduce((a, b) => a + b.samples, 0),
  contacts: results.reduce((a, b) => a + b.contacts, 0),
}
for (const k of [
  'wristMm',
  'lowMm',
  'scaledHeightErrorMm',
  'jointDelta',
  'elbow',
  'shoeMm',
  'minPalmMm',
  'maxPalmMm',
  'missedRail',
]) {
  const high = results.reduce((a, b) =>
    (['lowMm', 'shoeMm', 'minPalmMm'].includes(k) ? -1 : 1) * (b[k] - a[k]) > 0 ? b : a,
  )
  summary[k] = [high[k], high.type, high.move, ...(k === 'jointDelta' ? [high.worst] : [])]
}
console.log(JSON.stringify(summary))
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ summary, results }, null, 2) + '\n')

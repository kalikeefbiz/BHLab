// Check every body type while it moves: joints match, feet stay on the ground, and the hands and forearms
// don't sink into the hips or stomach. One A01 motion drives them all, as on the page.
// Usage (repo root, after npm install in tools/female): node tools/female/check-types.mjs [library animation id, or all]
// With an id it checks that animation from public/library/moves instead of idle, walk and run.
import assert from 'node:assert/strict'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {TYPES} from '../../bodies/types.js'
import {reshape, reweight, clothOf} from '../../bodies/shape.js'
import {BodyRig} from '../../bodies/fit.js'
import {Motion} from '../../character/3/motion.js'
import {names, V, Q, Rig} from '../../character/3/rig.js'
import {readFileSync, readdirSync} from 'node:fs'
import {Clip, ClipLayer} from '../../library/clip.js'

const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(new URL('../../bodies/base.glb', import.meta.url).pathname)).getRoot()
const parts = root.listNodes().filter(n => n.getMesh() && n.getSkin()).flatMap(n => n.getMesh().listPrimitives().map(p => {
  n.getSkin().listJoints().forEach((j, i) => assert.equal(j.getName(), names[i]))
  const a = k => p.getAttribute(k)
  return {name: n.getMesh().getName(), P: Float32Array.from(a('POSITION').getArray()), N: Float32Array.from(a('NORMAL').getArray()), J: a('JOINTS_0'), W: a('WEIGHTS_0')}
}))
const qr = Q(), qd = Q(), v = V(), r = V()
function skin(pal, p, i, inf, out) { // dual quaternion, as hero/deform.js
  let x = 0, y = 0, z = 0, w = 0, X = 0, Y = 0, Z = 0, S = 0
  const a = 8 * inf[0][0]
  for (const [j, k] of inf) {
    const b = 8 * j, s = pal[a] * pal[b] + pal[a + 1] * pal[b + 1] + pal[a + 2] * pal[b + 2] + pal[a + 3] * pal[b + 3] < 0 ? -k : k
    x += s * pal[b]; y += s * pal[b + 1]; z += s * pal[b + 2]; w += s * pal[b + 3]; X += s * pal[b + 4]; Y += s * pal[b + 5]; Z += s * pal[b + 6]; S += s * pal[b + 7]
  }
  const l = 1 / Math.hypot(x, y, z, w); qr.set(x * l, y * l, z * l, w * l); qd.set(X * l, Y * l, Z * l, S * l)
  r.set(qr.x, qr.y, qr.z)
  v.set(qd.x, qd.y, qd.z)
  const t = v.clone().multiplyScalar(qr.w).addScaledVector(r, -qd.w).add(r.clone().cross(v)).multiplyScalar(2)
  return out.set(p[3 * i], p[3 * i + 1], p[3 * i + 2]).applyQuaternion(qr).add(t)
}
// record the A01 motion once
const frames = {}, moves = new URL('../../public/library/moves/', import.meta.url), want = process.argv[2]
if (want) for (const file of readdirSync(moves).filter(f => want === 'all' || f === want + '.json')) {
  const clip = new Clip(JSON.parse(readFileSync(new URL(file, moves), 'utf8'))), m = new Motion(0), layer = new ClipLayer()
  layer.play(clip, {fade: 0, hold: true}); frames[clip.id] = []
  for (let t = 0; t < clip.duration; t += clip.duration / 24) {
    layer.t = t; layer.apply(m.rig, 0, V(), 0)
    const rig = new Rig(); rig.copy(m.rig); frames[clip.id].push(rig); layer.restore(m.rig)
  }
}
else for (const [move, speed] of [['idle', 0], ['walk', 1.36], ['run', 4.25]]) {
  const m = new Motion(0); m.world.radius = m.bound = 1e6; frames[move] = []
  for (let t = 0; t < 270; t++) {
    m.tick(1 / 90, {move: V(0, 0, +!!speed), speed: speed || 1.36, look: 0})
    if (t > 150 && t % 6 === 0) { const rig = new Rig(); rig.copy(m.rig); frames[move].push(rig) }
  }
}
let bad = 0
for (const type of TYPES) {
  const body = new BodyRig(type), verts = []
  for (const {name, P, N, J, W} of parts) {
    const read = i => J.getElement(i, []).map((j, k) => [names[j], W.getElement(i, [])[k]])
    const inf = i => type.base === 'H01' ? reweight(read(i), P[3 * i + 1], P[3 * i + 2]) : read(i)
    const out = reshape(type, P, N, inf, clothOf(name)).position
    assert(out.every(Number.isFinite), type.id)
    for (let i = 0; i < out.length / 3; i += 2) verts.push({name, P: out, i, inf: inf(i).map(([n, w]) => [names.indexOf(n), w]), main: inf(i).sort((a, b) => b[1] - a[1])[0][0]})
  }
  const hands = verts.filter(q => q.name === 'Hands' && /^(hand|twist|forearm|index|middle|ring|little)/.test(q.main) && q.i % 6 === 0)
  const trunk = verts.filter(q => /Denim|Crewneck/.test(q.name) && /^(pelvis|lumbar|spine|thigh)/.test(q.main))
  const soles = verts.filter(q => q.name === 'LowTops')
  const line = []
  for (const move in frames) {
    let deep = 0, low = 9
    for (const f of frames[move]) {
      body.follow(f)
      const pal = body.skin(), inv = body.b.pelvis.q.clone().invert(), at = body.b.pelvis.p
      const place = q => skin(pal, q.P, q.i, q.inf, V())
      for (const q of soles) low = Math.min(low, place(q).y)
      // widest clothing point in each 3 cm cell of (side, height, depth), seen from the pelvis
      const cell = new Map(), key = (p, s) => s + '|' + Math.round(p.y / 0.03) + '|' + Math.round(p.z / 0.03)
      for (const q of trunk) { const p = place(q).sub(at).applyQuaternion(inv), s = p.x > 0, k = key(p, s); cell.set(k, Math.max(cell.get(k) ?? 0, Math.abs(p.x))) }
      for (const q of hands) { const s = q.main.endsWith('.L'), p = place(q).sub(at).applyQuaternion(inv), x = (s ? 1 : -1) * p.x; deep = Math.max(deep, (cell.get(key(p, s)) ?? 0) - x) }
    }
    line.push(`${move} ${(deep * 100).toFixed(1)}/${(low * 100).toFixed(1)}`)
    if (deep > 0.02 || Math.abs(low) > 0.03) { bad++; line.push('<-') }
  }
  console.log(type.id.padEnd(18), 'hand depth cm / lowest sole cm:', line.join('  '))
}
if (bad) { console.log(bad, 'to fix'); process.exitCode = 1 }

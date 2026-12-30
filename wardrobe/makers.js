// Pieces built in code to fit whoever puts them on: chains, watches and caps. Each maker gets the item's
// spec and every visible mesh, in the wearer's own rest shape, and returns the parts to wear.
import * as T from 'three'
import { Build, makeChain, metalOf } from './chain.js'
import { AXIS, dot, sub, cross, unit } from './drape.js'
import { gold, ice, glint } from './metal.js'
import { ITEMS } from './items.js'
import { names } from '../character/3/rig.js'

const pendants = import.meta.glob('./pendants/*.json', { import: 'default', eager: true })
const prints = import.meta.glob('./prints/*.jpg', { query: '?url', import: 'default', eager: true })
const nameOf = m => [m.name, m.parent?.name].join(' ')
const isSkin = m => /skin|complexion/i.test(m.material.name) && !/Hands/.test(nameOf(m))
const isHead = m => /Head|Curls|Scalp|Studs/.test(nameOf(m))

function wrap(mesh, name, change) { // add to a material that hero/deform.js has already changed
  for (const mat of [mesh.material, mesh.customDepthMaterial]) {
    const before = mat.onBeforeCompile
    mat.onBeforeCompile = (shader, r) => { before(shader, r); change(shader, mat === mesh.material) }
    mat.customProgramCacheKey = () => name + (mat === mesh.material)
  }
}
const leather = () => Object.assign(new T.MeshStandardMaterial({ map: printed('police-badge'), roughness: 0.46 }), { name: 'jewel-dark' })
const jewels = (parts, metal, finish) => Object.entries(parts).map(([k, geometry]) => ({ name: 'Jewel_' + k, geometry, material: k === 'ice' ? ice() : k === 'dark' ? leather() : gold(metal), finish: m => { finish?.(m); if (k === 'ice') wrap(m, 'ice' + !!finish, (s, colour) => colour && glint(s)) } }))

/** What a chain rests on: the shirt and the neck. An open jacket hangs outside it; a closed one (item.closed) is under it. */
function chest(meshes) {
  return meshes.filter(m => {
    const piece = m.userData.piece && ITEMS[m.userData.piece]
    if (piece) return piece.slot === 'top' || piece.skin || (piece.slot === 'outer' && piece.closed)
    return /Crewneck|Base|Tee|Body/.test(nameOf(m)) || isSkin(m)
  }).map(m => ({ geometry: m.geometry, top: isHead(m) ? 1.55 : undefined }))
}

export function chain(spec, meshes) {
  const p = spec.pendant && { ...spec.pendant, shape: pendants[`./pendants/${spec.pendant.shape}.json`] }
  const made = makeChain({ ...spec, pendant: p }, chest(meshes)), swing = new T.Vector2(), pivot = made.pivot[1]
  const parts = jewels(made.parts, metalOf(spec.metal), mesh => {
    wrap(mesh, 'swing', shader => {
      shader.uniforms.swing = { value: swing }; shader.uniforms.pivot = { value: pivot }
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float hang; uniform vec2 swing; uniform float pivot;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += vec3(swing.x, 0., swing.y) * hang * (.12 + max(0., pivot - position.y) * 8.);')
    })
  })
  // the pendant lags behind the chest and knocks back against it
  const at = new T.Vector3(), last = new T.Vector3(), speed = new T.Vector3(), q = new T.Quaternion(), v = new T.Vector2(); let ready = 0
  parts.tick = (dt, rig) => {
    if (!dt) return
    const b = rig.b.chest; at.copy(b.p); q.copy(b.q).invert()
    const now = at.clone().sub(last).divideScalar(dt), push = now.clone().sub(speed).divideScalar(dt).applyQuaternion(q).clampLength(0, 25); last.copy(at); speed.copy(now)
    if (ready++ < 3 || now.length() > 12) { swing.set(0, 0); v.set(0, 0); return }
    const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps
    for (let i = 0; i < steps; i++) {
      v.x += (-push.x * 0.10 - 90 * swing.x - 4.5 * v.x) * h; v.y += (-push.z * 0.10 + Math.abs(push.y) * 0.02 - 120 * swing.y - 6 * v.y) * h
      swing.x += v.x * h; swing.y += v.y * h
      if (swing.y < 0) { swing.y = 0; v.y = Math.abs(v.y) * 0.25 }
    }
    swing.x = T.MathUtils.clamp(swing.x, -0.022, 0.022); swing.y = Math.min(swing.y, 0.03)
  }
  return parts
}

/** Lets a hanging cloth piece (item.swing) lag behind the leg and fall back on it. Heights and lengths in metres:
 *  spec: { top: where it is held, length, out: [x, z] away from the body, side: the leg it hangs on } */
export function sway(parts, { top, length, out, side }) {
  const swing = new T.Vector2(), v = new T.Vector2(), face = new T.Vector2(...out).normalize(), at = new T.Vector3(), last = new T.Vector3(), speed = new T.Vector3(), q = new T.Quaternion(); let ready = 0
  const made = parts.map(({ name, geometry, material }) => ({ name, geometry, material, finish: mesh => wrap(mesh, 'sway', shader => {
    shader.uniforms.swing = { value: swing }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 swing;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat hang = clamp((${top.toFixed(4)} - position.y) / ${length.toFixed(4)}, 0., 1.2); hang *= hang;\ntransformed += vec3(swing.x, 0., swing.y) * hang; transformed.y += dot(swing, swing) * hang * 1.5;`)
  }) }))
  made.tick = (dt, rig) => {
    if (!dt) return
    const hip = rig.b.pelvis, knee = rig.b['shin' + side]; at.copy(hip.p).lerp(knee.p, 0.5); q.copy(hip.q).invert()
    const now = at.clone().sub(last).divideScalar(dt), push = now.clone().sub(speed).divideScalar(dt).applyQuaternion(q).clampLength(0, 40); last.copy(at); speed.copy(now)
    if (ready++ < 3 || now.length() > 12) { swing.set(0, 0); v.set(0, 0); return }
    const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps
    for (let i = 0; i < steps; i++) {
      v.x += (-push.x * 0.3 - 70 * swing.x - 7 * v.x) * h; v.y += (-push.z * 0.3 - 70 * swing.y - 7 * v.y) * h
      swing.addScaledVector(v, h)
      const inward = swing.dot(face); if (inward < 0) { swing.addScaledVector(face, -inward); const w = v.dot(face); if (w < 0) v.addScaledVector(face, -1.2 * w) }
    }
    swing.clampLength(0, 0.07)
  }
  return made
}

/** Several made pieces worn as one: layered chains, or something on each wrist. spec: [[maker, spec], ...] */
export function set(spec, meshes, closet) {
  const made = spec.map(([maker, s]) => ({ chain, watch })[maker](s, meshes, closet)), parts = made.flat()
  parts.tick = (dt, rig) => made.forEach(p => p.tick?.(dt, rig))
  return parts
}

/** A bracelet watch, iced all over, on the left or right wrist. Without a `face` it is a plain bracelet. */
export function watch(spec, meshes) {
  const g = spec.side === 'right' ? '.R' : '.L', hand = names.indexOf('hand' + g), twist = names.indexOf('twist' + g), fore = names.indexOf('forearm' + g), P = [], W = []
  for (const m of meshes) {
    if (m.userData.piece ? !ITEMS[m.userData.piece].skin : /Hoodie/.test(nameOf(m))) continue
    const { position: p, skinIndex: J, skinWeight: w } = m.geometry.attributes
    for (let i = 0; i < p.count; i++) { let h = 0, t = 0; for (let k = 0; k < 4; k++) { const j = J.getComponent(i, k), x = w.getComponent(i, k); if (j === hand) h += x; if (j === twist || j === fore) t += x } if (h + t > 0.9) (h > 0.5 ? W : P).push([p.getX(i), p.getY(i), p.getZ(i), h]) }
  }
  if (!P.length || !W.length) return []
  // arm direction: forearm toward hand, from the wearer's own points near the wrist
  const mean = l => [0, 1, 2].map(k => l.reduce((s, p) => s + p[k], 0) / l.length), s = g === '.L' ? 1 : -1
  let c = mean(P.filter(p => p[3] > 0.05).length > 20 ? P.filter(p => p[3] > 0.05) : W), d = unit(sub(mean(W), mean(P)))
  const near = [...P, ...W], slab = o => near.filter(p => Math.abs(dot(sub(p, c), d) - o) < 0.012)
  const up = spec.up ?? 0.008; c = c.map((v, k) => v - d[k] * up)
  const ringPts = slab(0), mid = mean(ringPts); c = mid
  // face of the watch looks out from the back of the wrist
  const n0 = unit([s, 0.45, 0.25]), n = unit(n0.map((v, k) => v - dot(n0, d) * d[k])), side = cross(d, n), R = new Float64Array(72)
  for (const p of near.filter(p => Math.abs(dot(sub(p, c), d)) < 0.016)) { const q = sub(p, c), a = Math.atan2(dot(q, side), dot(q, n)), r = Math.hypot(dot(q, side), dot(q, n)), i = Math.round(a / 2 / Math.PI * 72); for (let k = -3; k <= 3; k++) { const j = (i + k + 144) % 72; R[j] = Math.max(R[j], r * Math.cos(k / 72 * 2 * Math.PI)) } }
  const rad = a => { const x = (a / 2 / Math.PI * 72 + 144) % 72, i = Math.floor(x); return (R[i] * (1 - x + i) + R[(i + 1) % 72] * (x - i)) + 0.0025 }
  const out = new Build(), w = { joints: [twist, hand, 0, 0], weights: [0.7, 0.3, 0, 0] }, LINKS = 22, wide = spec.width
  const box = (hx, hy, hz, b, iced) => { // stones on top, metal round the sides
    const pos = [], nrm = [], uv = [], idx = [], top = { pos: [], nrm: [], uv: [], idx: [0, 1, 2, 0, 2, 3] }
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    C.forEach(([x, y], i) => { const [x2, y2] = C[(i + 1) % 4], m = unit([x + x2, y + y2, 0]), o = pos.length / 3; for (const [a, e, z, t] of [[x, y, -hz, 0], [x2, y2, -hz, 0], [x2, y2, hz, b], [x, y, hz, b]]) { pos.push(a * (hx - t), e * (hy - t), z); nrm.push(m[0] * 0.9, m[1] * 0.9, 0.43); uv.push(0, 0) } idx.push(o, o + 1, o + 2, o, o + 2, o + 3) })
    C.forEach(([x, y]) => { top.pos.push(x * (hx - b), y * (hy - b), hz); top.nrm.push(0, 0, 1); top.uv.push(x * hx + 0.3 * hy, y * hy) })
    return { side: { pos, nrm, uv, idx }, top, iced }
  }
  const put = (b, f) => { out.add('gold', b.side, f, w); out.add(b.iced ? 'ice' : 'gold', b.top, f, w) }
  for (let i = 0; i < LINKS; i++) {
    const a = i / LINKS * 2 * Math.PI, r = rad(a), e = 0.05, dir = x => n.map((v, k) => v * Math.cos(x) + side[k] * Math.sin(x)), at = x => dir(x).map((v, k) => c[k] + v * rad(x))
    if (spec.face && Math.abs(a > Math.PI ? a - 2 * Math.PI : a) < 0.42) continue
    const t = unit(sub(at(a + e), at(a - e))), nn = unit(cross(t, d).map((v, k) => v)), o = dot(nn, dir(a)) < 0 ? nn.map(v => -v) : nn, step = r * 2 * Math.PI / LINKS / 2 * 0.94, taper = spec.face ? 0.72 + 0.28 * Math.abs(Math.cos(a / 2)) : 1
    for (const [y, half, high] of [[0, 0.30, 0.0024], [0.62, 0.27, 0.0019], [-0.62, 0.27, 0.0019]]) { const b = cross(o, t); put(box(step, wide * half / 1.2 * taper, high, 0.0005, true), { p: at(a).map((v, k) => v + o[k] * 0.0022 + b[k] * y * wide * 0.8 * taper), t, b, n: o }) }
  }
  if (!spec.face) return jewels(out.done(), metalOf(spec.metal))
  // case, stone bezel, pale dial with twelve markers and hands
  const f = { p: n.map((v, k) => c[k] + v * (rad(0) + 0.0005)), t: cross(d, n), b: d, n }, K = 28, case_ = { pos: [], nrm: [], uv: [], idx: [] }, bezel = { pos: [], nrm: [], uv: [], idx: [] }, r0 = spec.face
  const lathe = (m, prof) => { const o = m.pos.length / 3; for (let i = 0; i <= K; i++) { const a = i / K * 2 * Math.PI; prof.forEach(([r, z, nr, nz]) => { m.pos.push(r * Math.cos(a), r * Math.sin(a), z); m.nrm.push(nr * Math.cos(a), nr * Math.sin(a), nz); m.uv.push(r * Math.cos(a), r * Math.sin(a)) }) } for (let i = 0; i < K; i++) for (let j = 0; j + 1 < prof.length; j++) { const p = o + i * prof.length + j, q = p + prof.length; m.idx.push(p, q, p + 1, p + 1, q, q + 1) } }
  lathe(case_, [[r0 * 0.92, -0.001, 1, 0], [r0, 0.003, 1, 0], [r0, 0.0075, 0.9, 0.4]]); lathe(bezel, [[r0, 0.0075, 0.5, 0.85], [r0 * 0.74, 0.0095, 0.1, 0.99]]); lathe(case_, [[r0 * 0.74, 0.0095, -0.7, 0.7], [r0 * 0.70, 0.0085, -0.7, 0.7]])
  out.add('gold', case_, f, w); out.add('ice', bezel, f, w); lathe(out.dial = { pos: [], nrm: [], uv: [], idx: [] }, [[r0 * 0.70, 0.0085, 0, 1], [0, 0.0085, 0, 1]])
  out.parts.dial = { pos: [], nrm: [], uv: [], idx: [], ji: [], jw: [], hang: [] }; out.add('dial', out.dial, f, w)
  const bar = (a, r1, r2, h) => { const x = Math.cos(a), y = Math.sin(a), m = { pos: [], nrm: [], uv: [], idx: [0, 1, 2, 0, 2, 3] }; for (const [r, q] of [[r1, -h], [r2, -h], [r2, h], [r1, h]]) { m.pos.push(x * r - y * q, y * r + x * q, 0.0088); m.nrm.push(0, 0, 1); m.uv.push(0, 0) } out.add('gold', m, f, w) }
  for (let i = 0; i < 12; i++) bar(i / 6 * Math.PI, r0 * 0.54, r0 * 0.66, 0.0005); bar(0.9, 0, r0 * 0.38, 0.0007); bar(2.7, 0, r0 * 0.56, 0.0005)
  const made = out.done(), dial = made.dial; delete made.dial
  const parts = jewels(made, metalOf(spec.metal))
  parts.push({ name: 'Jewel_dial', geometry: dial, material: Object.assign(new T.MeshStandardMaterial({ color: '#efe6d6', roughness: 0.35 }), { name: 'jewel-dial' }) })
  return parts
}

const print = new Map()
const printed = name => { if (!print.has(name)) { const t = new T.TextureLoader().load(prints[`./prints/${name}.jpg`]); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; print.set(name, t) } return print.get(name) }

/** Where a hat sits: the skull's outline at the brow, whoever's head it is. line(z): the height of the band there; ring(angle): how far out. */
function skullOf(spec, meshes) {
  // a head with a scalp of its own under the hair is measured there; a scanned one has only its hair to measure
  const heads = meshes.filter(m => isHead(m) && !m.userData.piece), scalp = heads.some(m => /Scalp/.test(nameOf(m))), skull = heads.filter(m => !scalp || isSkin(m) || /Scalp/.test(nameOf(m)))
  if (!skull.length) return null
  const each = (list, f) => { for (const m of list) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) f(p.getX(i), p.getY(i), p.getZ(i)) } }
  let top = 0, nose = [0, -9]; each(skull, (x, y, z) => { if (y > top) top = y }); each(skull, (x, y, z) => { if (Math.abs(x) < 0.012 && y > top - 0.2 && z + 0.35 * y > nose[1] + 0.35 * nose[0]) nose = [y, z] }) // the bias keeps lips and beards from passing for a nose
 
  const tall = top - nose[0], front = nose[0] + tall * (spec.brow ?? 0.50), tilt = spec.tilt ?? 0.16
  let zf = -9, zb = 9; each(skull, (x, y, z) => { if (Math.abs(y - front) < 0.006 && Math.abs(x) < 0.02) zf = Math.max(zf, z) }); each(skull, (x, y, z) => { if (Math.abs(y - front + 0.02) < 0.012 && Math.abs(x) < 0.03) zb = Math.min(zb, z) })
  
  const zc = (zf + zb) / 2, line = z => front - tilt * (zf - z), K = 48, ease = spec.ease ?? 0.006
  const R = new Float64Array(K); each(skull, (x, y, z) => { const h = y - line(z); if (h > -0.012 && h < 0.03) { const a = Math.atan2(x, z - zc) / 2 / Math.PI * K, r = Math.hypot(x, z - zc); for (let k = -1; k <= 1; k++) { const i = (Math.round(a) + k + 2 * K) % K; R[i] = Math.max(R[i], r) } } })
  for (let i = 0; i < K; i++) if (!R[i]) R[i] = Math.max(R[(i + 1) % K], R[(i + K - 1) % K], 0.08)
  const band = [...R].map((_, i) => { let s = 0, w = 0; for (let k = -4; k <= 4; k++) { const q = 5 - Math.abs(k); s += (R[(i + k + K) % K] + R[(K - i + k + K) % K]) / 2 * q; w += q } return s / w + ease })
  const ring = a => { const x = (a / 2 / Math.PI * K + 2 * K) % K, i = Math.floor(x); return band[i % K] * (1 - x + i) + band[(i + 1) % K] * (x - i) }
  return { heads, top, zc, line, ring }
}
/** Press the hair (and anything else) above the band inside a hat. room(angle, how high 0..1, distance out) => how far out it may be. Returns the undo. */
function press({ heads, zc, line }, high, room) {
  const undo = []
  for (const m of heads) {
    const p = m.geometry.attributes.position, was = p.array.slice(); let moved = 0
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), h = y - line(z); if (h < -0.03) continue
      const a = Math.atan2(x, z - zc), r = Math.hypot(x, z - zc), k = Math.min(1, Math.max(0, (h + 0.018) / 0.018)), lim = high - 0.006
      const most = room(a, Math.min(1, Math.max(0, h / high)))
      let q = r, y2 = y; if (r > most) q = r + (most - r) * k; if (h > lim * 0.9) y2 = line(z) + lim * 0.9
      if (q !== r || y2 !== y) { moved++; p.setXYZ(i, x * q / r, y2, zc + (z - zc) * q / r) }
    }
    if (moved) { p.needsUpdate = true; undo.push(() => { p.array.set(was); p.needsUpdate = true }) }
  }
  return () => undo.forEach(f => f())
}

/**
 * A fitted baseball cap. It finds the nose and the crown on whatever head is worn, sizes its band to the skull,
 * and presses the hair above the band inside, so it goes on a new or resized head without changes.
 */
export function cap(spec, meshes) {
  const on = skullOf(spec, meshes)
  if (!on) return []
  const { top, zc, line, ring } = on, K = 48
  const high = (top - line(zc)) + 0.012 + (spec.crown ?? 0.005), ROWS = 12, cx = 0
  // the crown: straight sides that round over; the front panels stand up
  const point = (a, v, out = 0) => { const f = Math.max(0, Math.cos(a)), e = 2.5 + 0.7 * f, r = Math.cos(v * Math.PI / 2) ** (2 / e), h = Math.sin(v * Math.PI / 2) ** (2 / e), q = (ring(a) + 0.003 * Math.sin(Math.PI * Math.min(1, v * 2)) + out) * r, z = zc + q * Math.cos(a); return [cx + q * Math.sin(a), line(z * 0.999) + (high + out) * h, z] }
  const pos = [], uv = [], idx = [], grid = (cols, rows, f, flip) => { const o = pos.length / 3; for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const [p, t] = f(i / cols, j / rows); pos.push(...p); uv.push(...t) } for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = o + j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c) } }
  // print layout: crown in the upper 0.6, brim top at lower left, plain at lower right
  grid(K, ROWS, (u, v) => [point((u - 0.5) * 2 * Math.PI, v), [u, 1 - 0.6 * (1 - v)]])
  grid(K, 1, (u, v) => { const a = (u - 0.5) * 2 * Math.PI, p = point(a, 0), k = 1 - v * 0.05; return [[p[0] * k, p[1] + v * 0.016 - 0.0005, zc + (p[2] - zc) * k], [0.75 + 0.1 * u, 0.2 + 0.05 * v]] }, true)
  const reach = spec.brim ?? 0.066, half = 1.12, brim = (u, v, y) => { const a = (u - 0.5) * 2 * half, p = point(a, 0), k = Math.cos((u - 0.5) * Math.PI) ** 0.62, x = p[0] * (1 + 0.10 * v * k), z = p[2] - 0.002 + (reach * k) * v; return [x, p[1] - y - 0.010 * v * k - 1.9 * x * x * (0.5 + 0.7 * v), z] }
  grid(24, 6, (u, v) => [brim(u, v, 0), [0.02 + 0.56 * u, 0.38 - 0.34 * v]], true)
  grid(24, 6, (u, v) => [brim(u, v, 0.0035), [0.66 + 0.1 * u, 0.3 - 0.1 * v]])
  grid(24, 1, (u, v) => [brim(u, 1, 0.0035 * v), [0.9, 0.08]], true)
  grid(10, 3, (u, v) => { const a = u * 2 * Math.PI, r = 0.0075 * Math.cos(v * Math.PI / 2), t = point(0, 1); return [[r * Math.sin(a), t[1] - 0.001 + 0.004 * Math.sin(v * Math.PI / 2), t[2] + r * Math.cos(a)], [0.9, 0.08]] })
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
  const nn = g.attributes.normal, seam = (a, b) => { const v = [0, 1, 2].map(k => nn.getComponent(a, k) + nn.getComponent(b, k)), l = Math.hypot(...v) || 1; for (const i of [a, b]) nn.setXYZ(i, v[0] / l, v[1] / l, v[2] / l) }
  for (let j = 0; j < ROWS; j++) seam(j * (K + 1), j * (K + 1) + K); for (let i = 0; i <= K; i++) nn.setXYZ(ROWS * (K + 1) + i, 0, 1, 0)
  const n = pos.length / 3, head = names.indexOf('head'); g.setAttribute('skinIndex', new T.Uint16BufferAttribute(Array.from({ length: 4 * n }, (_, i) => i % 4 ? 0 : head), 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(Array.from({ length: 4 * n }, (_, i) => +!(i % 4)), 4))
  // the hair goes inside the crown
  const undo = press(on, high, (a, up) => { const e = 2.5 + 0.7 * Math.max(0, Math.cos(a)); return Math.max(0.004, (ring(a) - 0.004) * Math.max(0, 1 - Math.min(0.98, up) ** e) ** (1 / e)) })
  const parts = [{ name: 'Cap', geometry: g, material: Object.assign(new T.MeshStandardMaterial({ map: printed(spec.print), roughness: 0.72 }), { name: 'cap' }) }]
  parts.undo = () => { undo(); printed(spec.print).dispose() }     // off the phone's graphics memory; it goes back on if anyone still wears it
  return parts
}

/**
 * A police officer's peaked cap: a lettered band, a crown that spreads wider than the head and stands up in front, a short
 * steep peak, a gold cord and a round badge. Sized like cap(), so it fits any head. The picture: tools/wardrobe/police_art.py
 */
export function peaked(spec, meshes) {
  const on = skullOf({ brow: 0.58, tilt: 0.10, ease: 0.005, ...spec }, meshes)
  if (!on) return []
  const { top, zc, line, ring } = on, K = 56, BAND = 0.040, high = Math.max(top - line(zc) + 0.010, 0.088)
  const pos = [], uv = [], idx = [], loops = []
  const grid = (cols, rows, f, { flip = false, round = false } = {}) => {
    const o = pos.length / 3
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const [p, t] = f(i / cols, j / rows, j); pos.push(...p); uv.push(...t) }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = o + j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c) }
    if (round) for (let j = 0; j <= rows; j++) loops.push([o + j * (cols + 1), o + j * (cols + 1) + cols])
  }
  // out: metres outside the band; k: share of the radius left, for the top of the crown
  const at = (a, out, h, k = 1) => { const r = (ring(a) + out) * k, z = zc + r * Math.cos(a); return [r * Math.sin(a), line(zc + ring(a) * Math.cos(a) * k) + h, z] }
  const turn = u => (u - 0.5) * 2 * Math.PI, stand = a => 0.016 * Math.cos(a)
  grid(K, 3, (u, v) => [at(turn(u), 0.0015 + 0.0012 * Math.sin(Math.PI * v), BAND * v), [u, 0.707 + 0.293 * v]], { round: true })
  // how far out, how high (0 the band, 1 the rim), radius left, place on the picture
  const rim = high - 0.004, SIDE = [[-0.0010, 0, 1], [0.0050, 0.02, 1], [0.0165, 0.34, 1], [0.0270, 0.70, 1], [0.0310, 0.90, 1], [0.0300, 1.02, 1], [0.0270, 1.09, 0.985], [0.0270, 1.12, 0.92], [0.0270, 1.13, 0.75], [0.0270, 1.12, 0.5], [0.0270, 1.12, 0.25], [0.0270, 1.12, 0.001]]
  const crown = (a, j) => { const [out, h, k] = SIDE[j]; return at(a, out * (1 - 0.12 * Math.cos(a) ** 2), BAND + (rim - BAND + stand(a) * k) * h, k) }
  grid(K, SIDE.length - 1, (u, v, j) => [crown(turn(u), j), [u, 0.700 - 0.375 * v]], { round: true })
  grid(K, 1, (u, v) => { const a = turn(u); return [at(a, 0.001 - 0.006 * v, -0.0005 + 0.02 * v), [0.51 + 0.01 * u, 0.02]] }, { flip: true })
  // the peak: short, and turned well down
  const half = 1.16, reach = spec.brim ?? 0.050
  const peak = (u, v, under) => { const a = (u - 0.5) * 2 * half, p = at(a, 0.001, 0.003), k = Math.max(0, Math.cos((u - 0.5) * Math.PI)) ** 0.6; return [p[0] * (1 + 0.06 * v * k), p[1] - under - reach * k * v * (0.52 + 0.16 * v) - 1.2 * p[0] * p[0] * v, p[2] - 0.002 + reach * k * v * 0.86] }
  grid(28, 7, (u, v) => [peak(u, v, 0), [0.02 + 0.46 * u, 0.30 - 0.28 * v]], { flip: true })
  grid(28, 7, (u, v) => [peak(u, v, 0.0032), [0.51 + 0.01 * u, 0.02]])
  grid(28, 1, (u, v) => [peak(u, 1, 0.0032 * v), [0.51 + 0.01 * u, 0.02]], { flip: true })
  // the cord over the peak, and a button at each end
  const cord = 1.22
  grid(36, 6, (u, v) => { const a = (u - 0.5) * 2 * cord, g = v * 2 * Math.PI, p = at(a, 0.0052 + 0.0024 * Math.cos(g), 0.0085 + 0.0024 * Math.sin(g) + 0.0007 * Math.sin(u * 180 + g)); return [p, [0.86 + 0.1 * u, 0.1 + 0.1 * v]] })
  for (const s of [-1, 1]) grid(12, 3, (u, v) => { const g = u * 2 * Math.PI, r = 0.0062 * Math.sin(v * Math.PI / 2 + 0.001), a = s * cord + r * Math.cos(g) / 0.09; return [at(a, 0.004 + 0.0055 * Math.cos(v * Math.PI / 2), 0.0085 + r * Math.sin(g)), [0.9, 0.12]] }, { flip: true })
  // the badge, lying on the front of the crown
  const low = crown(0, 1), up = crown(0, 5), e = unit(sub(up, low)), n = unit([0, -e[2], e[1]]), mid = low.map((v, k) => v + (up[k] - v) * 0.52), R = 0.0195
  grid(32, 5, (u, v) => { const g = u * 2 * Math.PI, r = R * Math.min(1, v * 1.25), z = v > 0.8 ? 0.0002 : 0.0062 - 0.0022 * v; return [[r * Math.cos(g), mid[1] + e[1] * r * Math.sin(g) + n[1] * z, mid[2] + e[2] * r * Math.sin(g) + n[2] * z], [0.586 + 0.0715 * r / R * Math.cos(g), 0.158 + 0.143 * r / R * Math.sin(g)]] }, { flip: true })
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
  const nn = g.attributes.normal
  for (const [a, b] of loops) { const v = unit([0, 1, 2].map(k => nn.getComponent(a, k) + nn.getComponent(b, k))); for (const i of [a, b]) nn.setXYZ(i, ...v) }
  const count = pos.length / 3, head = names.indexOf('head')
  g.setAttribute('skinIndex', new T.Uint16BufferAttribute(Array.from({ length: 4 * count }, (_, i) => i % 4 ? 0 : head), 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(Array.from({ length: 4 * count }, (_, i) => +!(i % 4)), 4))
  const undo = press(on, high, (a, h) => ring(a) - 0.004 + (h > 0.5 ? 0.012 : 0))
  const parts = [{ name: 'Cap', geometry: g, material: Object.assign(new T.MeshStandardMaterial({ map: printed(spec.print), roughness: 0.62, side: T.DoubleSide }), { name: 'cap' }) }]
  parts.undo = () => { undo(); printed(spec.print).dispose() }     // off the phone's graphics memory; it goes back on if anyone still wears it
  return parts
}

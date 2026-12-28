// Gang members in their hood's wardrobe, one at a time so a phone only holds one of them.
//   #boogie   who      ?hood=angels   the same clothes in another hood's colour
// Who they are and what they wear: ../wardrobe/gangs.js. Their build: FIGURES in ../bodies/types.js.
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { adapt } from '../hero/deform.js'
import { Pose, STOUT, TRIM } from '../hero/pose.js'
import { StreetMotion as Motion, streetPace } from '../character/3/motion.js'
import { names, V } from '../character/3/rig.js'
import { BodyRig } from '../bodies/fit.js'
import { typeOf } from '../bodies/types.js'
import { Closet } from '../wardrobe/wear.js'
import { fitTo, fromA01 } from '../wardrobe/fit.js'
import { pieces } from '../wardrobe/rack.js'
import { HOODS, PEOPLE, lookOf } from '../wardrobe/gangs.js'

const $ = s => document.querySelector(s), stage = $('#stage'), STEP = 1 / 90
const files = import.meta.glob('./people/*.glb', { query: '?url', import: 'default', eager: true })

// ---- the room
const scene = new T.Scene(), camera = new T.PerspectiveCamera(23, 1, 0.05, 30)
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
const orbit = new OrbitControls(camera, renderer.domElement)
Object.assign(orbit, { minDistance: 0.6, maxDistance: 9, maxPolarAngle: 1.9, enablePan: false })
const key = new T.DirectionalLight(0xfff4e9, 1.6), rim = new T.DirectionalLight(0xddeaff, 2)
key.position.set(-3, 5, 4); rim.position.set(2, 3, -4)
scene.add(key, rim, new T.HemisphereLight(0xffffff, 0xe7dbd5, 2.1))
{
  const c = document.createElement('canvas'); c.width = c.height = 128
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#16131a77'); g.addColorStop(1, '#16131a00'); x.fillStyle = g; x.fillRect(0, 0, 128, 128)
  const floor = new T.Mesh(new T.PlaneGeometry(1.42, 0.77), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false }))
  floor.rotation.x = -Math.PI / 2; scene.add(floor)
}
let near = false, him = null, mode = 0, time = 0, debt = 0, last = performance.now(), m = new Motion()
function look() {
  const tall = him?.type.height || 1.8, y = near && him ? him.eyes - 0.05 : tall / 2 + 0.09, span = near ? 0.72 : tall + 0.56
  orbit.target.set(0, y, 0)
  camera.position.set(0, y + 0.05, span / (2 * Math.tan(camera.fov * Math.PI / 360)) * Math.max(1, (near ? 0.9 : 0.62) / camera.aspect)); orbit.update()
}
function size() {
  const w = stage.clientWidth, h = stage.clientHeight
  if (!w || !h) return
  camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h)
}
size(); stage.append(renderer.domElement); new ResizeObserver(size).observe(stage)

// ---- one member
async function member(id) {
  const type = typeOf(id), model = (await new GLTFLoader().loadAsync(files[`./people/${PEOPLE[id].model || id}.glb`])).scene
  const rig = new BodyRig(type), pose = new Pose(type.stout ? STOUT : TRIM), root = new T.Group(), still = new T.Vector2()
  const palette = new T.DataTexture(rig.palette, 2 * names.length, 1, T.RGBAFormat, T.FloatType)
  const skins = []
  model.traverse(o => { if (o.isSkinnedMesh) skins.push(o) })
  skins.forEach(fromA01(type))
  const draw = skin => adapt(skin, rig, palette, still)
  const surfaces = skins.map(skin => { const mesh = draw(skin); mesh.name = skin.name; skin.parent.add(mesh); skin.removeFromParent(); return mesh })
  const closet = new Closet(model, draw, { fit: fitTo(type), swap: true })
  root.scale.setScalar(type.scale); root.add(model)
  return {
    id, type, root, closet,
    eyes: (rig.rest.head.y + 0.09) * type.scale,
    follow(dt) {
      rig.follow(m.rig); pose.apply(rig, dt, time, !mode); pose.saved = null   // the rig is copied fresh every frame
      model.position.copy(m.pos).negate()
      palette.image.data = rig.skin(); palette.needsUpdate = true
      root.position.y = closet.raised * type.scale
      closet.tick(dt, rig)
      for (const mesh of [...surfaces, ...closet.meshes]) mesh.userData.weights.value.set(rig.morph)
    },
    async dispose() {
      await closet.change([])
      for (const { geometry, material: q } of surfaces) { geometry.dispose(); for (const t of [q.map, q.normalMap]) if (t) { t.dispose(); t.source.data?.close?.() } q.dispose() }
      palette.dispose()
    },
  }
}
let hood = new URLSearchParams(location.search).get('hood'); if (!HOODS[hood]) hood = null
let turn = 0, fit = null    // fit: another of their outfits, by name (PEOPLE more)
async function show() {
  const now = ++turn, id = PEOPLE[location.hash.slice(1)] ? location.hash.slice(1) : Object.keys(PEOPLE)[0]
  delete document.body.dataset.ready
  const own = PEOPLE[id].gang, gang = own && (hood || own)
  $('#name').textContent = `${own ? HOODS[gang].name : PEOPLE[id].who} / ${PEOPLE[id].name}`.toUpperCase()
  document.body.style.setProperty('--hood', own ? HOODS[gang].cloth : '#8a5a44')
  const others = PEOPLE[id].more
  if (!others?.[fit]) fit = null
  $('#hoods').hidden = !own; $('#fits').hidden = own || !others
  $('#fits').replaceChildren(...(others ? [PEOPLE[id].first, ...Object.keys(others)] : []).map((name, i) => {
    const b = document.createElement('button'); b.dataset.id = name; b.textContent = name; b.onclick = () => { fit = i ? name : null; show() }; return b
  }))
  press('#people', id); press('#hoods', gang); press('#fits', fit || PEOPLE[id].first)
  try {
    let next = him
    if (him?.id !== id) { $('#status').textContent = `Loading ${PEOPLE[id].name}…`; $('#status').hidden = false; next = await member(id) }
    if (now !== turn) { if (next !== him) next.dispose(); return }
    if (!await next.closet.change(pieces(lookOf(id, gang, fit)))) return
    if (now !== turn) { if (next !== him) next.dispose(); return }
    if (next !== him) { const old = him; him = next; if (old) { scene.remove(old.root); old.dispose() } scene.add(him.root); look() }
    $('#status').hidden = true; document.body.dataset.ready = `${id}:${gang || fit || ''}`
  } catch (e) {
    console.error('gang', e)
    if (now === turn) { $('#status').hidden = false; $('#status').textContent = 'That didn’t load. Check your connection and try again.' }
  }
}

// ---- buttons
const press = (nav, id) => { for (const b of $(nav).children) { const on = b.dataset.id === id; b.setAttribute('aria-pressed', on); if (on) b.parentElement.scrollTo({ left: b.offsetLeft - b.parentElement.clientWidth / 2 + b.clientWidth / 2, behavior: 'smooth' }) } }
for (const [id, p] of Object.entries(PEOPLE)) { const b = document.createElement('button'); b.dataset.id = id; b.textContent = p.name; b.onclick = () => { location.hash = id }; $('#people').append(b) }
for (const [id, h] of Object.entries(HOODS)) {
  const b = document.createElement('button'), dot = document.createElement('i'); dot.style.background = h.cloth
  b.dataset.id = id; b.append(dot, h.name); b.onclick = () => { hood = id; show() }; $('#hoods').append(b)
}
const flip = (id, on) => { $(id).setAttribute('aria-pressed', on); return on }
$('#near').onclick = () => { near = flip('#near', !near); look() }
$('#turn').onclick = () => { orbit.autoRotate = flip('#turn', !orbit.autoRotate) }
;[...$('#moves').children].forEach((b, i) => { b.onclick = () => { mode = i; m = new Motion(); time = 0; [...$('#moves').children].forEach((x, k) => x.setAttribute('aria-pressed', k === i)) } })

// ---- every frame
function step() {
  if (mode) m.world.radius = m.bound = 1e6
  time += STEP
  m.tick(STEP, { move: V(0, 0, +!!mode), speed: mode === 2 ? streetPace.run : streetPace.walk, look: mode ? 0 : 0.105 * Math.sin(time * 0.9) })
}
function paint(dt) { him?.follow(dt); orbit.update(); renderer.render(scene, camera) }
renderer.setAnimationLoop(now => {
  const dt = Math.min(0.08, Math.max(0, (now - last) / 1000)); last = now
  if (window.gang.hold) return
  for (debt += dt; debt >= STEP; debt -= STEP) step()
  paint(dt)
})
// for review pictures: stop the clock, run it to a moment, look from an angle (degrees) at a height, read the frame
window.gang = {
  hold: false,
  shot({ move = 0, at = 1.2, angle = 0, close = false, y = null, x = 0, zoom = 1 }) {
    mode = move; m = new Motion(); time = 0; near = close; look()
    for (let t = 0; t < at; t += STEP) { step(); if (Math.round(t / STEP) % 3 === 0) him.follow(3 * STEP) }
    if (y !== null) { camera.position.y += y - orbit.target.y; orbit.target.y = y; camera.position.x += x; orbit.target.x = x }
    const d = camera.position.clone().sub(orbit.target).multiplyScalar(1 / zoom).applyAxisAngle(camera.up, angle * Math.PI / 180); camera.position.copy(orbit.target).add(d)
    paint(0); return renderer.domElement.toDataURL('image/jpeg', 0.9)
  },
}
addEventListener('hashchange', show)
show()

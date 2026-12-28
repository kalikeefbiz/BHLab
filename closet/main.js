// The main character's wardrobe: pick clothes, see them on him, keep three fits.
// What there is and what goes together: ../wardrobe/rack.js. Putting it on: ../wardrobe/wear.js.
// ?wear=joker-tank,mc-jeans:blue opens in that. The page's address never saves anything.
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { adapt } from '../hero/deform.js'
import { Pose } from '../hero/pose.js'
import { StreetMotion as Motion, streetPace } from '../character/3/motion.js'
import { names, V } from '../character/3/rig.js'
import { Closet } from '../wardrobe/wear.js'
import { ITEMS } from '../wardrobe/items.js'
import { fitTo, ownShape } from '../wardrobe/fit.js'
import { PLACES, RACK, START, inPlace, pieces, put, read, tidy } from '../wardrobe/rack.js'

const $ = s => document.querySelector(s), stage = $('#stage'), STEP = 1 / 90
const thumbs = import.meta.glob('./thumbs/*.webp', { query: '?url', import: 'default', eager: true })

// ---- the room -------------------------------------------------------------------------------------------------
const scene = new T.Scene(), camera = new T.PerspectiveCamera(23, 1, 0.05, 30)
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
stage.append(renderer.domElement)
const orbit = new OrbitControls(camera, renderer.domElement)
Object.assign(orbit, { minDistance: 0.8, maxDistance: 9, maxPolarAngle: 1.9, minPolarAngle: 0.7, enablePan: false, enableDamping: true })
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
// Where to look for each kind of clothing: [height, how much of him fills the view, in metres]
const VIEW = { top: [1.2, 1.25], outer: [1.2, 1.25], legs: [0.62, 1.4], feet: [0.2, 0.75], head: [1.62, 0.75], neck: [1.38, 0.75], wrist: [0.98, 1.0], waist: [0.88, 1.0] }, WHOLE = [1.0, 2.45]
let goal = null
function look([y, span], now) {
  const d = span / (2 * Math.tan(camera.fov * Math.PI / 360)) * Math.max(1, 0.62 / camera.aspect)
  goal = { y, d }
  if (now) { orbit.target.set(0, y, 0); camera.position.set(0, y + 0.06, d); goal = null }
}
renderer.domElement.addEventListener('pointerdown', () => { goal = null })
renderer.domElement.addEventListener('wheel', () => { goal = null }, { passive: true })
function size() {
  const w = stage.clientWidth, h = stage.clientHeight
  if (!w || !h) return
  camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h)
}
new ResizeObserver(size).observe(stage); size(); look(WHOLE, true)

// ---- him ------------------------------------------------------------------------------------------------------
let m = new Motion(), mode = 0, time = 0, still = false
const pose = new Pose(), follow = new T.Vector2(), velocity = new T.Vector2(), previous = V()
const shared = new T.DataTexture(m.rig.palette, 2 * names.length, 1, T.RGBAFormat, T.FloatType)
const failed = text => { $('#status').textContent = text; throw Error(text) }
const model = (await new GLTFLoader().loadAsync(new URL('../hero/MC-scan.glb', import.meta.url).href).catch(() => failed('Couldn’t load him. Check your connection and reload.'))).scene
scene.add(model); model.add(pose.gun)
const skins = []
model.traverse(o => { if (o.isSkinnedMesh) skins.push(o) })
skins.forEach(ownShape('male-athletic'))      // his shoulders and chest (bodies/README.md)
const draw = skin => adapt(skin, m.rig, shared, follow)
const surfaces = skins.map(skin => { const mesh = draw(skin); mesh.name = skin.name; skin.parent.add(mesh); skin.removeFromParent(); return mesh })
const closet = new Closet(model, draw, { fit: fitTo('male-athletic'), swap: true })

function hair() {
  const b = m.rig.b.head, tie = V(0, 0.095, -0.114).applyQuaternion(b.q).add(b.p).sub(m.pos)
  if (time < 0.025) { previous.copy(tie); follow.set(0, 0); velocity.set(0, 0) }
  const drift = previous.clone().sub(tie).multiplyScalar(90).applyQuaternion(b.q.clone().invert())
  previous.copy(tie)
  velocity.addScaledVector(new T.Vector2(drift.x * 0.38, -drift.z * 0.24 + drift.y * 0.12).clampLength(0, 0.19).sub(follow), 2).multiplyScalar(0.82)
  follow.addScaledVector(velocity, STEP)
}
function step(dt) {
  pose.restore(m.rig)
  if (mode) m.world.radius = m.bound = 1e6
  time += dt
  m.tick(dt, { move: V(0, 0, +!!mode), speed: mode === 2 ? streetPace.run : streetPace.walk, look: mode ? 0 : 0.105 * Math.sin(time * 0.9) })
  hair()
}
function paint(dt) {
  pose.apply(m.rig, dt, time, !mode)
  shared.image.data = m.rig.skin(); shared.needsUpdate = true
  model.position.copy(m.pos).negate()
  closet.tick(dt, m.rig)
  for (const mesh of [...surfaces, ...closet.meshes]) mesh.userData.weights.value.set(m.rig.morph)
  if (goal) {
    const k = 1 - Math.exp(-dt * 6), dir = camera.position.clone().sub(orbit.target), d = dir.length()
    const y = (goal.y - orbit.target.y) * k
    orbit.target.y += y
    camera.position.copy(orbit.target).addScaledVector(dir.normalize(), d + (goal.d - d) * k)
    if (Math.abs(goal.d - d) + Math.abs(y) < 0.002) goal = null
  }
  orbit.update(); renderer.render(scene, camera)
}
let last = performance.now(), debt = 0
renderer.setAnimationLoop(now => {
  const dt = Math.min(0.08, Math.max(0, (now - last) / 1000)); last = now
  if (still) return
  debt += dt
  while (debt >= STEP) { debt -= STEP; step(STEP) }
  paint(dt)
})
function motion(i) {
  mode = i; m = new Motion(); time = 0; pose.saved = null
  $('#move').querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)))
}
$('#move').querySelectorAll('button').forEach((b, i) => { b.onclick = () => motion(i) })

// ---- his fits -------------------------------------------------------------------------------------------------
const STORE = 'hood-hero-wardrobe-v1'
const FIRST = [
  START,
  { ...START, top: 'joker-tank', outer: null, legs: 'joker-cargos:olive', feet: 'joker-shoes:black', neck: 'cuban-gold', wrist: 'iced-watch', waist: 'joker-bandana:black' },
  { ...START, top: 'mc-tee:black', outer: 'dizzy-jacket:royal', legs: 'joker-cargos:cream', feet: 'joker-shoes:royal', neck: 'cuban-iced' },
]
let fits = FIRST.map(f => ({ ...f })), at = 0, place = 'top', worn = null
try {
  const saved = JSON.parse(localStorage.getItem(STORE))
  if (Array.isArray(saved?.fits)) { fits = FIRST.map((f, i) => tidy(saved.fits[i] || f)); at = [0, 1, 2].includes(saved.at) ? saved.at : 0 }
} catch { /* nothing saved, or saving is off */ }
const asked = new URLSearchParams(location.search).get('wear')
if (asked) for (const ref of asked.split(',')) { const slot = ITEMS[read(ref).id]?.slot; try { if (slot) fits[at] = put(fits[at], slot, ref).look } catch (e) { console.warn(e.message) } }

let quiet
function say(text) { clearTimeout(quiet); $('#note').textContent = text; $('#note').hidden = !text; if (text) quiet = setTimeout(() => { $('#note').hidden = true }, 3500) }

/** Wear a look. The buttons answer at once; he changes when the clothes have loaded. */
async function wear(next, notes = []) {
  const fit = at, before = worn || fits[fit]
  fits[fit] = next; list(); say(notes.join('. '))
  $('#rail').querySelector('[aria-pressed=true]')?.classList.add('busy')
  try {
    if (!await closet.change(pieces(next))) return false       // he picked something else meanwhile
    worn = next
    try { if (!asked) localStorage.setItem(STORE, JSON.stringify({ at, fits })) } catch { /* private browsing */ }
  } catch (e) {
    console.error('wardrobe', e)
    if (fits[fit] === next) { fits[fit] = before; say('That didn’t load. Check your connection and try again.') }
  }
  list()
  return true
}

function button(text, on, click) {
  const b = document.createElement('button')
  b.textContent = text; b.setAttribute('aria-pressed', String(on)); b.onclick = click
  return b
}
/** Draw the buttons. The rail keeps its place unless the kind of clothing changed. */
function list() {
  const now = fits[at], { id, colour } = read(now[place]), rail = $('#rail'), x = rail.dataset.place === place ? rail.scrollLeft : 0
  document.querySelectorAll('[data-fit]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.fit === at)))
  if (!$('#places').children.length) for (const p in PLACES) { const b = button(PLACES[p].label, false, () => { place = p; look(VIEW[p]); list(); b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }) }); b.dataset.place = p; $('#places').append(b) }
  for (const b of $('#places').children) b.setAttribute('aria-pressed', String(b.dataset.place === place))
  const choose = ref => { const r = put(fits[at], place, ref); wear(r.look, r.notes) }
  const cards = inPlace(place).map(i => {
    const b = button('', i === id, () => { if (i !== read(fits[at][place]).id) choose(i) }), img = new Image(), name = document.createElement('span')
    img.src = thumbs[`./thumbs/${i}.webp`] || ''; img.alt = ''; name.textContent = RACK[i].name
    b.append(img, name)
    return b
  })
  if (!PLACES[place].must) { const b = button(PLACES[place].none, !id, () => choose(null)); b.className = 'none'; cards.unshift(b) }
  rail.replaceChildren(...cards); rail.dataset.place = place; rail.scrollLeft = x
  const own = RACK[id]?.colours ? [['', ...RACK[id].colour], ...Object.entries(RACK[id].colours).map(([k, v]) => [k, ...v])] : []
  $('#colours').replaceChildren(...own.map(([k, name, hex]) => {
    const b = button('', (colour || '') === k, () => choose(k ? `${id}:${k}` : id)), dot = document.createElement('i')
    dot.style.background = hex; b.append(dot); b.setAttribute('aria-label', name); b.title = name
    return b
  }))
}
document.querySelectorAll('[data-fit]').forEach(b => { b.onclick = () => { at = +b.dataset.fit; look(WHOLE); wear(fits[at]) } })
$('#mix').onclick = () => {
  const any = a => a[Math.floor(Math.random() * a.length)]
  let next = fits[at]
  for (const p in PLACES) {
    const skip = !PLACES[p].must && Math.random() < { outer: 0.35, neck: 0.3, wrist: 0.5, head: 0.75, waist: 0.8 }[p]
    const id = skip ? null : any(inPlace(p))
    // a random piece must not push off one already picked: leave the slot empty instead
    const r = put(next, p, id && any([id, ...Object.keys(RACK[id].colours || {}).map(c => `${id}:${c}`)]))
    next = r.notes.length && !PLACES[p].must ? put(next, p, null).look : r.look
  }
  look(WHOLE); wear(next)
}

list()
await wear(fits[at])
$('#status').remove()

// For tools/wardrobe (thumbnails, layer check) and tests: the page held still, posed on demand.
window.wardrobe = {
  T, ITEMS, RACK, PLACES, closet, surfaces, scene, camera, renderer, orbit, model, pose, get rig() { return m.rig },
  get look() { return fits[at] }, wear: refs => closet.change(pieces(refs)), hold(on) { still = on },
  /** Run `seconds` of standing (0), walking (1) or running (2), then draw once. */
  at(i, seconds) { motion(i); for (let t = 0; t < seconds; t += STEP) step(STEP); goal = null; paint(STEP) },
  draw() { paint(0) },
}

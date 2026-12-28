// The body types page. One motion plays on every body; one model file is reshaped into all of them.
//   #men, #women   line-ups      #<body id>   one body      ?chain=<item id>   everyone in a chain (wardrobe/items.js)
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { ReviewMotion as Motion, route, startMode } from '../hero/player.js'
import { V } from '../character/3/rig.js'
import { TYPES } from './types.js'
import { loadBase, Body } from './crew.js'
import { ITEMS } from '../wardrobe/items.js'

const $ = s => document.querySelector(s)
const scene = new T.Scene(), camera = new T.PerspectiveCamera(23, 1, 0.05, 60)
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
document.body.prepend(renderer.domElement)
const orbit = new OrbitControls(camera, renderer.domElement)
orbit.enablePan = false; orbit.minDistance = 1.5; orbit.maxDistance = 30; orbit.maxPolarAngle = 1.75
const key = new T.DirectionalLight(0xfff4e9, 1.7); key.position.set(-3, 5, 4)
const rim = new T.DirectionalLight(0xddeaff, 2); rim.position.set(2, 3, -4)
scene.add(key, rim, new T.HemisphereLight(0xffffff, 0xe7dbd5, 2.1))
const blob = document.createElement('canvas'); blob.width = blob.height = 64
{ const c = blob.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#16131a77'); g.addColorStop(1, '#16131a00'); c.fillStyle = g; c.fillRect(0, 0, 64, 64) }
const shade = new T.MeshBasicMaterial({ map: new T.CanvasTexture(blob), transparent: true, depthWrite: false })
const plane = new T.PlaneGeometry(1.2, 0.7).rotateX(-Math.PI / 2)

const made = new Map(), labels = $('#labels')
let base, shown = [], view = '', m = new Motion(), mode = 0, last = performance.now(), jackets = false, paused = false
let chain = new URLSearchParams(location.search).get('chain') || ''; if (ITEMS[chain]?.slot !== 'neck') chain = ''

function spots(list) {
  // rows that fit the screen: four across on a phone, all in one row on a wide screen
  const across = innerWidth > innerHeight ? list.length : list.length > 5 ? 4 : 3
  return list.map((t, i) => {
    const row = Math.floor(i / across), n = Math.min(across, list.length - row * across)
    return V((i % across - (n - 1) / 2) * 0.92, -row * 2.25, 0)
  })
}
function frame() {
  camera.aspect = innerWidth / innerHeight
  renderer.setSize(innerWidth, innerHeight)
  if (!shown.length) return
  const xs = shown.map(b => b.spot.x), ys = shown.map(b => b.spot.y)
  const wide = Math.max(...xs) - Math.min(...xs) + (shown.length > 1 ? 1 : 1.25), tall = Math.max(...ys) - Math.min(...ys) + 1.95
  const room = Math.max(0.4, 1 - 250 / innerHeight) // the header and buttons cover the rest
  const d = Math.max(tall / room, wide / camera.aspect) / (2 * Math.tan(11.5 * Math.PI / 180)) + 0.4
  orbit.target.set(0, (Math.max(...ys) + Math.min(...ys)) / 2 + 0.87 - 0.38 * 80 / innerHeight * d, 0) // 80 px: the buttons take more than the header
  camera.position.set(0, orbit.target.y + 0.1, d)
  // a line-up turns every body on its own spot; a single body is orbited
  orbit.enabled = shown.length === 1
  camera.updateProjectionMatrix(); orbit.update()
}
addEventListener('resize', () => { shown.forEach((b, i) => place(b, spots(shown.map(s => s.type))[i])); frame() })
function place(b, spot) { b.spot = spot; b.root.position.copy(spot); b.shadow.position.set(spot.x, spot.y + 0.004, 0) }
function body(type) {
  if (!made.has(type.id)) {
    const b = new Body(type, base)
    b.shadow = new T.Mesh(plane, shade)
    b.tag = document.createElement('button'); b.tag.className = 'tag'
    b.tag.innerHTML = `<b>${type.label}</b>${type.height.toFixed(2)} m`
    b.tag.onclick = () => { location.hash = type.id }
    made.set(type.id, b)
  }
  return made.get(type.id)
}
let turn = 0, yaw = 0, drag = null
const surface = renderer.domElement
surface.addEventListener('pointerdown', e => { if (shown.length > 1) drag = e.clientX })
addEventListener('pointermove', e => { if (drag !== null) { yaw += (e.clientX - drag) * 0.012; drag = e.clientX } })
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { drag = null })
async function show() {
  const now = ++turn, want = location.hash.slice(1), one = TYPES.find(t => t.id === want)
  view = one ? one.id : want === 'women' ? 'women' : 'men'
  const list = one ? [one] : TYPES.filter(t => t.sex === (view === 'women' ? 'female' : 'male'))
  for (const b of shown) { scene.remove(b.root, b.shadow); b.tag.remove() }
  shown = []
  const sex = one ? one.sex : list[0].sex
  $('#men').classList.toggle('active', sex === 'male'); $('#women').classList.toggle('active', sex === 'female')
  $('#name').textContent = one ? `${one.sex === 'male' ? 'MAN' : 'WOMAN'} · ${one.label.toUpperCase()} · ${one.height.toFixed(2)} M` : sex === 'male' ? 'BODY TYPES · MEN' : 'BODY TYPES · WOMEN'
  $('#back').hidden = !one; $('#back').onclick = () => { location.hash = sex === 'male' ? 'men' : 'women' }
  const at = spots(list)
  for (let i = 0; i < list.length; i++) {
    if (!made.has(list[i].id)) await new Promise(r => setTimeout(r)) // let the page draw between bodies
    if (now !== turn) return
    const b = body(list[i])
    await dress(b); if (now !== turn) return
    place(b, at[i]); b.jacket(jackets); b.pose.set(gun)
    scene.add(b.root, b.shadow)
    if (!one) labels.append(b.tag)
    shown.push(b)
    if (i === 0) $('#status').hidden = true
  }
  yaw = 0; frame()
  document.body.dataset.ready = view
}

// chains: the same piece, sized to each body as it goes on
const chains = Object.keys(ITEMS).filter(id => ITEMS[id].slot === 'neck' && ITEMS[id].make)
async function dress(b) {
  const now = b.closet.inSlot('neck')
  if (now === (chain || undefined)) return
  await (chain ? b.closet.wear(chain) : b.closet.remove(now)); b.jacket(jackets)
}
async function wearAll(id) {
  chain = id; [...$('#chains').children].forEach(b => b.classList.toggle('active', b.dataset.id === (id || '')))
  for (const b of shown) { if (chain !== id) return; await dress(b); await new Promise(r => setTimeout(r)) }
}
for (const id of ['', ...chains]) {
  const b = document.createElement('button'); b.dataset.id = id; b.textContent = id ? ITEMS[id].label : 'No chain'; b.classList.toggle('active', id === chain)
  b.onclick = () => wearAll(id); $('#chains').append(b)
}
$('#jewel').onclick = () => { $('#chains').hidden = !$('#chains').hidden; $('#arms').hidden = !$('#chains').hidden }
if (chain) $('#jewel').click()

let gun = 'off'
const pick = (nav, i) => { nav.querySelector('.active')?.classList.remove('active'); nav.children[i].classList.add('active') }
;[...$('#moves').children].forEach((b, i) => { b.onclick = () => {
  pick($('#moves'), i)
  if(i>2||mode>2)m=new Motion()
  mode=i
  if (i === 3) m.do('guard')
} })
;[...$('#arms').children].forEach((b, i) => { b.onclick = () => {
  pick($('#arms'), i); gun = ['off', 'low', 'one', 'two'][i]
  shown.forEach(s => s.pose.set(gun))
} })
$('#men').onclick = () => { location.hash = 'men' }
$('#women').onclick = () => { location.hash = 'women' }
$('#layer').onclick = e => { jackets = !jackets; e.target.textContent = jackets ? 'Tee' : 'Hoodie'; shown.forEach(b => b.jacket(jackets)) }
$('#turn').onclick = e => { orbit.autoRotate = !orbit.autoRotate; e.target.textContent = orbit.autoRotate ? 'Stop' : 'Rotate' }
$('#pause').onclick = e => { paused = !paused; e.target.textContent = paused ? 'Play' : 'Pause' }

const at = V()
function step(dt) {
  const {rig,at,time}=m.present(mode,dt)
  for (const b of shown) b.follow(rig,at,dt,time,(mode===0&&m.speed<.18)||mode===3)
}
function draw() {
  for (const b of shown) b.root.rotation.y = shown.length > 1 ? yaw : 0
  renderer.render(scene, camera)
  for (const b of shown) {
    at.copy(b.spot); at.y -= 0.07; at.project(camera)
    b.tag.style.transform = `translate(-50%,0) translate(${(at.x + 1) / 2 * innerWidth}px,${(1 - at.y) / 2 * innerHeight}px)`
  }
}
// for tools/female/types-shots.cjs: hold the clock and draw one exact moment
window.bodies = { hold: false, at(seconds) { for (let t = 0; t < seconds; t += 1 / 30) step(1 / 30); draw() }, orbit, draw, turn(a) { if (shown.length > 1) yaw = a; else { const d = camera.position.clone().sub(orbit.target).applyAxisAngle(camera.up, a); camera.position.copy(orbit.target).add(d); orbit.update() } }, get shown() { return shown } }
try {
  base = await loadBase(new URL('./base.glb', import.meta.url).href)
  addEventListener('hashchange', show)
  await show()
  if (startMode>0) $('#moves').children[startMode].click()
  const arm=['off','low','one','two'].indexOf(route.get('gun'))
  if (arm>0) $('#arms').children[arm].click()
  if (route.get('view')==='side') window.bodies.turn(shown.length>1?Math.PI/2:-Math.PI/2)
  renderer.setAnimationLoop(now => {
    const dt = Math.max(0, Math.min(0.08, (now - last) / 1000)); last = now
    if (window.bodies.hold) return
    step(paused ? 0 : dt*(route.has('slow')?.25:1)); if (shown.length > 1 && orbit.autoRotate) yaw += dt * 0.6; else orbit.update(dt)
    draw()
  })
} catch (e) {
  $('#status').hidden = false; $('#status').textContent = 'The bodies could not load. Reload to try again.'
  throw e
}

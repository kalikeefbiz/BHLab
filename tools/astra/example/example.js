// Copy the kit's character modules and GLB into another Vite project, or run
// this example as provided. No connection to Black House Lab is required.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Stage } from '../character/3/stage.js'
import { Motion } from '../character/3/motion.js'
import { player, blend, upperBody } from '../character/3/clips.js'
const $ = (id) => document.getElementById(id)
const source = new Motion()
const scene = new Stage(document.querySelector('canvas'))
await scene.quality('field', source.rig)
scene.enter(source.world)
const { animations } = await new GLTFLoader().loadAsync('/astra/Astra.glb')
const clips = Object.fromEntries(animations.map((a) => [a.name, player(a)]))
for (const name of Object.keys(clips)) $('clip').add(new Option(name, name))
let time = 0,
  last = 0
$('clip').onchange = () => (time = 0)
window.onresize = () => scene.resize()
const canvas = scene.renderer.domElement
canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId)
canvas.onpointermove = (e) => {
  if (e.buttons) scene.az -= e.movementX * 0.008
}
function update(now) {
  const dt = Math.min((now - last) / 1000, 0.1)
  last = now
  time += dt * Number($('rate').value)
  const clip = clips[$('clip').value]
  source.rig.copy(clip.sample(time, { inPlace: $('inplace').checked }))
  if ($('overlay').checked) blend(source.rig, clips.Guard.sample(time), 0.82, { mask: upperBody })
  scene.render(source, dt)
  requestAnimationFrame(update)
}
requestAnimationFrame(update)

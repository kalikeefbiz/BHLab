// Draws one character on Astra's live motion with library clips laid over it, the same way the city will.
// The motion and the clip run once, on the A01 rig; BodyRig then fits the result to the body being shown.
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { adapt } from '../hero/deform.js'
import { StreetMotion as Motion, streetPace } from '../character/3/motion.js'
import { names, V } from '../character/3/rig.js'
import { BodyRig } from '../bodies/fit.js'
import { Body, loadBase } from '../bodies/crew.js'
import { Clip, ClipLayer } from './clip.js'

const STEP = 1 / 90
const SPEED = streetPace

export class Stage {
  id = null
  move = 'idle'
  layer = new ClipLayer()
  surfaces = []
  model = null
  /** The body being shown, fitted from the motion every frame. */
  rig = null
  debt = 0
  rest = 0
  constructor(canvas) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    this.scene = new T.Scene()
    this.scene.background = new T.Color(0x1b1c20)
    this.camera = new T.PerspectiveCamera(26, 1, 0.05, 60)
    this.orbit = new OrbitControls(this.camera, canvas)
    Object.assign(this.orbit, { minDistance: 1, maxDistance: 14, maxPolarAngle: 1.62, enablePan: false })
    const key = new T.DirectionalLight(0xfff4e9, 2), rim = new T.DirectionalLight(0xddeaff, 2)
    key.position.set(-3, 5, 4); rim.position.set(2, 3, -4)
    this.grid = new T.GridHelper(24, 48, 0x55565c, 0x303137)
    this.fence = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: 0xa9834f, transparent: true, opacity: 0.35, depthWrite: false }))
    this.world = new T.Group()
    this.scene.add(key, rim, new T.HemisphereLight(0xffffff, 0xe7dbd5, 2), this.grid, this.world)
    this.world.add(this.fence)
    this.start()
    this.frameUp()
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement)
    this.resize()
    let last = performance.now()
    this.tick = (now) => {
      const dt = Math.min(0.08, Math.max(0, (now - last) / 1000))
      last = now
      if (!document.hidden) this.advance(dt)
    }
    this.renderer.setAnimationLoop(this.tick)
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement.parentElement
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  /** Side on for moves that travel, otherwise from the front. */
  frameUp(side = false) {
    this.orbit.target.set(0, side ? 1.15 : 0.92, 0)
    const d = side ? 7.6 : 5
    this.camera.position.set(side ? d * 0.88 : d * 0.3, 1.35, side ? d * 0.47 : d * 0.95)
    this.orbit.update()
  }
  start() {
    this.motion = new Motion(0)
    this.motion.world.radius = this.motion.bound = 1e6
    this.debt = 0
  }

  /** A bare body type, reshaped from the one file they all share. */
  async loadBody(id, type) {
    const base = await (this.base ??= loadBase(new URL('../bodies/base.glb', import.meta.url).href).catch((e) => { this.base = null; throw e }))
    this.clear()
    this.body = new Body(type, base)
    this.body.jacket(false)
    this.wear(id, type, this.body.rig, this.body.model)
  }
  wear(id, type, rig, model) {
    this.rig = rig
    this.model = model
    this.world.scale.setScalar(type.scale)
    this.world.add(model)
    this.id = id
  }
  /** A finished character, on the body type it stands on. */
  async load(id, url, type) {
    const model = (await new GLTFLoader().loadAsync(url)).scene
    this.clear()
    const rig = new BodyRig(type)
    const skins = []
    model.traverse((n) => { if (n.isSkinnedMesh) skins.push(n) })
    this.palette = new T.DataTexture(rig.palette, 2 * names.length, 1, T.RGBAFormat, T.FloatType)
    const still = new T.Vector2()
    this.surfaces = skins.map((skin) => {
      const mesh = adapt(skin, rig, this.palette, still)
      skin.parent.add(mesh)
      skin.removeFromParent()
      return mesh
    })
    this.wear(id, type, rig, model)
  }
  /** Phones have little graphics memory: let the last character go before showing the next. */
  clear() {
    if (this.body) this.body.dispose() // its textures belong to the shared base, which stays
    else this.model?.traverse((n) => {
      if (!n.isMesh) return
      n.geometry.dispose()
      for (const m of [n.material].flat()) { for (const v of Object.values(m)) if (v?.isTexture) { v.dispose(); v.source.data?.close?.() } m.dispose() }
      n.customDepthMaterial?.dispose()
    })
    this.model?.removeFromParent()
    if (!this.body) this.palette?.dispose()
    this.body = this.palette = this.rig = this.model = null
    this.id = null
    this.surfaces = []
  }

  /** `data` is a clip file, or nothing for a movement the body makes itself. */
  play(id, data) {
    this.settle()
    const wasSide = this.travels
    this.move = id
    this.start()
    this.clip = data ? new Clip(data) : null
    const h = this.clip?.hips
    this.travels = Boolean(h) && Math.abs(h[h.length - 1] - h[2]) > 0.5
    this.layer = new ClipLayer()
    this.rest = 0
    if (this.clip) this.layer.play(this.clip, { fade: this.travels ? 0 : 0.3, hold: true })
    else if (id === 'guard') this.motion.do('guard')
    if (this.travels || wasSide) this.frameUp(this.travels)
    const over = this.clip?.over
    this.fence.visible = Boolean(over)
    if (over) {
      this.fence.scale.set(2.2, over.top, over.depth)
      this.fence.position.set(0, over.top / 2, over.depth / 2)
    }
  }
  settle() { this.layer.restore(this.motion.rig) }

  advance(dt) {
    const m = this.motion
    this.settle()
    this.debt += dt
    const speed = SPEED[this.move]
    while (this.debt >= STEP) {
      m.tick(STEP, { move: V(0, 0, speed ? 1 : 0), speed: speed ?? 1.36 })
      this.debt -= STEP
    }
    const at = m.pos.clone().setY(0)
    this.layer.apply(m.rig, dt, at, 0)
    // Play a one-shot again after a beat, so it can be watched over and over.
    if (this.layer.done && (this.rest += dt) > 0.7) { this.rest = 0; this.layer.t = 0 }
    const hips = V(0, 0.937).applyQuaternion(m.rig.b.root.q).add(m.rig.root).sub(at)
    if (this.body) this.body.follow(m.rig, at, dt, 0, true)
    else if (this.model) {
      this.palette.image.data = this.rig.follow(m.rig).skin()
      this.palette.needsUpdate = true
      for (const mesh of this.surfaces) mesh.userData.weights.value.set(this.rig.morph)
      this.model.position.copy(at).negate()
    }
    // Keep a travelling body in view by moving the ground, never the camera a person is holding.
    this.world.position.z = this.travels ? -hips.z * this.world.scale.x : 0
    const ground = this.travels ? this.world.position.z : speed ? -m.pos.z : 0
    this.grid.position.z = ground % 0.5
    this.orbit.update()
    this.renderer.render(this.scene, this.camera)
  }
}

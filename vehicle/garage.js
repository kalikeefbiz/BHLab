// One vehicle on a plain floor, by day or at night. A vehicle file faces -X with +Y up. Its first scene is the
// vehicle; an optional second scene is a roof kit that fits the empty node whose name ends in "RoofSocket".
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const VIEWS = { front: [-5.6, 1.7, 4.8], side: [0.01, 1.3, 7.8], rear: [5.6, 1.9, 4.8], badge: [-0.7, 0.95, 2.9] }
const LAMPS = { SCPDRed: 0xff0610, SCPDBlue: 0x054aff }

export class Garage {
  lamps = {}
  flashing = false
  constructor(canvas) {
    const r = (this.renderer = new T.WebGLRenderer({ canvas, antialias: true }))
    r.setPixelRatio(Math.min(2, devicePixelRatio))
    r.toneMapping = T.ACESFilmicToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = T.PCFSoftShadowMap
    this.scene = new T.Scene()
    const pmrem = new T.PMREMGenerator(r)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    this.key = new T.DirectionalLight(0xfff1de, 2.4)
    this.key.position.set(-4, 7, 5)
    this.key.castShadow = true
    this.key.shadow.mapSize.set(1024, 1024)
    Object.assign(this.key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 })
    this.key.shadow.bias = -0.0005
    this.floor = new T.Mesh(new T.CircleGeometry(30, 48), new T.MeshStandardMaterial({ roughness: 0.95 }))
    this.floor.rotation.x = -Math.PI / 2
    this.floor.receiveShadow = true
    this.scene.add(this.key, this.floor)
    this.camera = new T.PerspectiveCamera(32, 1, 0.05, 80)
    this.orbit = new OrbitControls(this.camera, canvas)
    Object.assign(this.orbit, { minDistance: 1.2, maxDistance: 16, maxPolarAngle: 1.56, enablePan: false })
    this.night(false)
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement)
    this.resize()
    this.view('front')
    r.setAnimationLoop((t) => { if (!document.hidden) this.draw(t / 1000) })
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement.parentElement
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  async load(url) {
    const { scene: model, scenes } = await new GLTFLoader().loadAsync(url)
    const box = new T.Box3().setFromObject(model, true), centre = box.getCenter(new T.Vector3())
    model.position.set(-centre.x, -box.min.y, -centre.z)
    this.socket = null
    model.traverse((o) => { if (o.name.endsWith('RoofSocket')) this.socket = o })
    this.roof = scenes[1] ?? null
    let triangles = 0
    for (const part of [model, this.roof]) part?.traverse((o) => {
      if (!o.isMesh) return
      if (part === model) triangles += (o.geometry.index ?? o.geometry.attributes.position).count / 3
      o.castShadow = !o.material.transparent
      o.receiveShadow = true
      // The gold lettering is cut out hard in the file, which eats letters away at a distance. Blend it.
      if (o.material.alphaTest > 0 && o.material.map) {
        Object.assign(o.material, { alphaTest: 0.02, transparent: true, depthWrite: false })
        o.material.map.anisotropy = 8
        o.castShadow = false
      }
      const lamp = LAMPS[o.material.name]
      if (lamp) { o.material.emissive.setHex(lamp); o.material.emissiveIntensity = 0; (this.lamps[o.material.name] ??= new Set()).add(o.material) }
    })
    this.scene.add(model)
    this.model = model
    return { triangles, hasKit: Boolean(this.roof && this.socket) }
  }
  view(id) {
    this.orbit.target.set(id === 'badge' ? -0.7 : 0, id === 'badge' ? 0.9 : 0.75, id === 'badge' ? 0.9 : 0)
    // Stand further back on a narrow phone, so the whole vehicle fits.
    const back = id === 'badge' ? 1 : Math.max(1, 1.5 / this.camera.aspect)
    this.camera.position.set(...VIEWS[id]).sub(this.orbit.target).multiplyScalar(back).add(this.orbit.target)
    this.orbit.update()
  }
  night(on) {
    this.scene.background = new T.Color(on ? 0x07090e : 0x8f979d)
    this.floor.material.color.setHex(on ? 0x22252b : 0x5d6165)
    this.scene.environmentIntensity = on ? 0.34 : 0.9
    this.key.intensity = on ? 0.7 : 2.4
    this.key.color.setHex(on ? 0x9db8ff : 0xfff1de)
  }
  flash(on) { this.flashing = on }
  kit(on) { if (on) this.socket.add(this.roof); else this.roof.removeFromParent() }
  draw(t) {
    const beat = Math.floor(t * 12) % 8
    for (const [name, set] of Object.entries(this.lamps)) {
      const b = name === 'SCPDRed' ? beat : (beat + 4) % 8
      for (const m of set) m.emissiveIntensity = this.flashing && (b === 0 || b === 2) ? 2.5 : 0
    }
    this.orbit.update()
    this.renderer.render(this.scene, this.camera)
  }
}

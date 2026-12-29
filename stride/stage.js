import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { adapt } from '../hero/deform.js'
import { ownShape } from '../wardrobe/fit.js'
import { names, Rig } from '../character/3/rig.js'

const url = new URL('../hero/MC-scan.glb', import.meta.url)
function shadow() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, '#1a1513a6')
  grad.addColorStop(0.49, '#221c1c36')
  grad.addColorStop(1, '#261b1a00')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const patch = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
    }),
  )
  patch.rotation.x = -Math.PI / 2
  return patch
}
// A faint longitudinal scale gives the eye a fixed reference during stance.
// The ground translates by the controller's actual distance on every frame.
function floor() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { travel: { value: 0 } },
    vertexShader: `varying vec2 land;
      void main() {
        vec4 p = modelMatrix*vec4(position,1.);
        land=p.xz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `varying vec2 land;
      uniform float travel;
      void main(){
        vec2 p=vec2(land.x,land.y+travel);
        float d=length(land*vec2(1.25,0.84));
        vec2 cells=p*2.;
        vec2 dist=abs(fract(cells+.5)-.5)/max(fwidth(cells),vec2(.0001));
        float line=1.-smoothstep(.0,.95,min(dist.x,dist.y));
        float fade=1.-smoothstep(.5,2.05,d);
        gl_FragColor=vec4(.2,.185,.159,fade*(.018+line*.167));
      }`,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(5, 5), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.renderOrder = -2
  return mesh
}

export async function stage(canvas, onOrbit) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(20, 1, 0.015, 35)
  const controls = new OrbitControls(camera, canvas)
  controls.minDistance = 0.6
  controls.maxDistance = 18
  controls.maxPolarAngle = 2.25
  controls.addEventListener('start', onOrbit)
  const key = new T.DirectionalLight(0xfff6e9, 1.9)
  key.position.set(-4, 6, 3)
  const rim = new T.DirectionalLight(0xeaf4ff, 2.42)
  rim.position.set(3, 4, -4)
  const broad = shadow()
  broad.scale.set(0.92, 1.91, 1)
  broad.material.opacity = 0.34
  const feet = ['.R', '.L'].map((side) => {
    const patch = broad.clone()
    patch.material = broad.material.clone()
    scene.add(patch)
    return { side, patch }
  })
  const grid = floor()
  const model = (await new GLTFLoader().loadAsync(url.href)).scene
  scene.add(model, key, rim, new T.HemisphereLight(0xfffdfa, 0xeae0dc, 2.05), broad, grid)
  const dummy = new Rig()
  const palette = new T.DataTexture(dummy.palette, 2 * names.length, 1, T.RGBAFormat, T.FloatType)
  const hair = new T.Vector2()
  const skins = []
  model.traverse((node) => {
    if (node.isSkinnedMesh) skins.push(node)
  })
  skins.forEach(ownShape('A01'))
  const meshes = skins.map((skin) => {
    const mesh = adapt(skin, dummy, palette, hair)
    skin.parent.add(mesh)
    skin.removeFromParent()
    return mesh
  })
  renderer.setScissorTest(true)
  let width = 0,
    height = 0,
    count = 0,
    scale = 0
  function resize(columns, mode) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (w !== width || h !== height || count !== columns) {
      renderer.setPixelRatio(Math.min(2, devicePixelRatio, Math.sqrt(2600000 / (w * h))))
      renderer.setSize(w, h, false)
      width = w
      height = h
      count = columns
      camera.aspect = w / columns / h
      camera.updateProjectionMatrix()
    }
    const room = h > 380 ? Math.min(0.2, 70 / h) : 0.09
    const aim = Math.max((mode === 'walk' ? 1.36 : 1.61) / camera.aspect, 2.1 / (1 - room))
    const dist = aim / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))
    if (!scale) {
      controls.target.set(0, 0.99, 0)
      camera.position.set(-dist, 1.33, 0)
    } else if (scale !== dist)
      camera.position
        .sub(controls.target)
        .multiplyScalar(dist / scale)
        .add(controls.target)
    scale = dist
    controls.update()
  }
  function reset(angle) {
    controls.target.set(0, 0.99, 0)
    const a = { Side: -Math.PI / 2, Front: 0, Rear: Math.PI, Other: Math.PI / 2 }[angle]
    camera.position.set(Math.sin(a) * scale, 1.33, Math.cos(a) * scale)
    controls.update()
  }
  function draw(tracks, frame) {
    controls.update()
    const w = width / tracks.length
    tracks.forEach((take, i) => {
      const { rig, height: gaps, travel } = take.sample(frame)
      grid.material.uniforms.travel.value = travel
      feet.forEach(({ patch, side }, j) => {
        const h = Math.max(0, gaps[j])
        const heel = rig.b['foot' + side],
          toe = rig.b['toe' + side]
        const t = 0.43 + T.MathUtils.clamp(heel.p.y - toe.p.y - 0.056, -0.044, 0.07) * 6
        patch.position.lerpVectors(heel.p, toe.p, t)
        patch.position.y = 0.0005
        patch.scale.set(0.195 + Math.min(0.11, h), 0.51 + Math.min(0.16, h), 1)
        patch.material.opacity = 0.84 * Math.exp(-h * 17)
      })
      palette.image.data = rig.skin()
      palette.needsUpdate = true
      for (const mesh of meshes) mesh.userData.weights.value.set(rig.morph)
      const start = Math.floor(i * w),
        end = Math.floor((i + 1) * w)
      renderer.setScissor(start, 0, end - start, height)
      renderer.setViewport(start, 0, end - start, height)
      renderer.render(scene, camera)
    })
  }
  return { resize, reset, draw, controls, renderer }
}

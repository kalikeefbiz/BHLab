// Does anything come through? Draws the main character in mixes from the rack, standing, walking and running, and
// measures how much of a layer underneath shows through the one over it.
//
//   npx vite --port 5173 &   node tools/wardrobe/mix.mjs [--all] [--only outer|top|legs] [--with piece,piece] [--sheet out.jpg]
//
// Each pair of pieces that touch is worn together (--all: in every movement and from eight sides; --only: those covered by a jacket, a top or trousers; --with: those with one of these in). A pixel counts as "through"
// when the under layer is seen there while the front of the over layer is less than 3 cm behind it, and
// carries on for 3 cm all round. LOOK means look at that mix, not that it is broken: a belt under a short tee or a
// shoe in front of its cuff also counts. (3.1% is the highest that was looked at and is right, 2026-12-23.)
import { writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const all = process.argv.includes('--all'), at = process.argv.indexOf('--sheet'), sheet = at > 0 ? process.argv[at + 1] : null
const want = process.argv.indexOf('--only'), only = want > 0 ? process.argv[want + 1] : null
const some = process.argv.indexOf('--with'), having = some > 0 ? process.argv[some + 1].split(',') : null
const LIMIT = 0.015        // part of the over layer's own area
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || (process.env.CI ? undefined : '/opt/pw-browsers/chromium'), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
page.on('pageerror', e => { console.error(String(e)); process.exitCode = 1 })
await page.goto(process.env.URL || 'http://localhost:5173/closet/')
await page.waitForFunction(() => window.wardrobe, null, { timeout: 60000 })

const result = await page.evaluate(async ({ all, only, having, pictures }) => {
  const w = window.wardrobe, { T, ITEMS, RACK, closet, surfaces, renderer, camera, orbit, scene } = w
  const of = slot => Object.keys(RACK).filter(id => ITEMS[id].slot === slot)
  const plain = { top: 'mc-tee', outer: null, legs: 'mc-jeans', feet: 'mega-shoes', head: null, neck: null, wrist: null, waist: null }
  const mixes = []
  for (const outer of of('outer')) for (const top of of('top')) if (!RACK[top].thick) mixes.push({ look: { ...plain, top, outer }, under: 'top', over: 'outer' })
  for (const top of of('top')) for (const legs of of('legs')) mixes.push({ look: { ...plain, top, legs }, ...(RACK[top].tucks && RACK[legs].loops ? { under: 'top', over: 'legs' } : { under: 'legs', over: 'top' }) })
  for (const legs of of('legs')) for (const feet of of('feet')) mixes.push({ look: { ...plain, legs, feet }, under: 'feet', over: 'legs' })
  w.hold(true)
  const W = 240, H = 400
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); camera.aspect = W / H
  camera.near = 2; camera.far = 8; camera.updateProjectionMatrix(); orbit.minDistance = 0.1
  const target = new T.WebGLRenderTarget(W, H, { type: T.FloatType, depthTexture: new T.DepthTexture(W, H, T.FloatType) })
  // reads depth back as metres
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { d: { value: target.depthTexture } }, vertexShader: 'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform highp sampler2D d;varying vec2 q;void main(){float z=texture2D(d,q).r;gl_FragColor=vec4(z>=1.?0.:16./(8.-z*6.),0.,0.,1.);}' }))
  const flat = new T.WebGLRenderTarget(W, H, { type: T.FloatType }), eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), room = new T.Scene(); room.add(quad)
  const everything = () => [...surfaces, ...closet.meshes]
  const meshesOf = slot => { const id = closet.inSlot(slot); return ITEMS[id].own ? closet.base.filter(b => b.keys.some(k => ITEMS[id].own.includes(k))).map(b => b.mesh) : closet.worn.get(id) }
  function depth(keep) {
    const was = everything().map(m => [m, m.visible])
    for (const [m, v] of was) m.visible = v && keep.includes(m)
    renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera)
    renderer.setRenderTarget(flat); renderer.render(room, eye)
    const px = new Float32Array(4 * W * H); renderer.readRenderTargetPixels(flat, 0, 0, W, H, px)
    renderer.setRenderTarget(null)
    for (const [m, v] of was) m.visible = v
    return px
  }
  const floor = scene.children.find(o => o.isMesh); floor.visible = false
  const out = [], cells = []
  const poses = all ? [[0, 0.5], [1, 1.1], [1, 1.45], [2, 1.1], [2, 1.3]] : [[0, 0.5], [2, 1.2]], sides = all ? [0, 45, 90, 135, 180, 225, 270, 315] : [0, 135, 250]
  const mine = { outer: m => m.over === 'outer', legs: m => m.under === 'feet', top: m => m.over !== 'outer' && m.under !== 'feet' }[only] || (() => true)
  for (const { look, under, over } of mixes.filter(m => mine(m) && (!having || having.includes(m.look[m.under]) || having.includes(m.look[m.over])))) {
    await w.wear(look)
    let worst = { part: 0 }
    for (const [mode, sec] of poses) {
      w.at(mode, sec)
      for (const side of sides) {
        const a = side * Math.PI / 180, low = under === 'feet', y = low ? 0.35 : 1.1, d = low ? 3 : 3.6
        orbit.target.set(0, y, 0); camera.position.set(d * Math.sin(a), y, d * Math.cos(a)); camera.lookAt(orbit.target); camera.updateMatrixWorld()
        const edge = 6, inside = (px, i) => { const k = i / 4, x = k % W, y = (k - x) / W; return x >= edge && x < W - edge && y >= edge && y < H - edge && px[i + 4 * edge] && px[i - 4 * edge] && px[i + 4 * W * edge] && px[i - 4 * W * edge] }
        const lower = depth(meshesOf(under)), upper = depth(meshesOf(over)); let through = 0, area = 0
        for (let i = 0; i < 4 * W * H; i += 4) if (upper[i]) { area++; if (lower[i] && lower[i] < upper[i] && upper[i] - lower[i] < 0.03 && inside(upper, i)) through++ }
        const part = area ? through / area : 0
        if (part > worst.part) worst = { part, mode: ['standing', 'walking', 'running'][mode], side }
      }
    }
    out.push({ mix: `${look[under]} under ${look[over]}`, ...worst })
    if (pictures) {
      w.at(1, 1.2); orbit.target.set(0, 0.92, 0); camera.position.set(1.6, 1, 5); w.draw()
      cells.push(await createImageBitmap(renderer.domElement))
    }
  }
  let picture
  if (pictures) {
    const c = document.createElement('canvas'), n = 12; c.width = W * n; c.height = H * Math.ceil(cells.length / n)
    const x = c.getContext('2d'); x.fillStyle = '#d9d6cf'; x.fillRect(0, 0, c.width, c.height)
    cells.forEach((b, i) => x.drawImage(b, W * (i % n), H * Math.floor(i / n)))
    picture = c.toDataURL('image/jpeg', 0.88)
  }
  return { out, picture }
}, { all, only, having, pictures: !!sheet })
await browser.close()
const bad = result.out.filter(r => r.part > LIMIT)
for (const r of result.out.sort((a, b) => b.part - a.part)) if (all || r.part > LIMIT / 3) console.log(`${r.part > LIMIT ? 'LOOK' : 'ok  '} ${(100 * r.part).toFixed(2)}%  ${r.mix}  (${r.mode}, ${r.side}°)`)
console.log(`${result.out.length} mixes, ${bad.length} over ${100 * LIMIT}%`)
if (sheet) writeFileSync(sheet, Buffer.from(result.picture.split(',')[1], 'base64'))

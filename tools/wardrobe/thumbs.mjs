// The rack's little pictures: every piece by itself, as it looks on him.
//   npx vite --port 5173 &   node tools/wardrobe/thumbs.mjs [piece ...]      -> closet/thumbs/<piece>.webp
import { writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
page.on('pageerror', e => { console.error(String(e)); process.exitCode = 1 })
await page.goto(process.env.URL || 'http://localhost:5173/closet/')
await page.waitForFunction(() => window.wardrobe, null, { timeout: 60000 })
const made = await page.evaluate(async only => {
  const w = window.wardrobe, { T, ITEMS, RACK, closet, surfaces, renderer, camera, orbit, scene } = w, S = 800, out = {}
  w.hold(true); renderer.setPixelRatio(1); renderer.setSize(S, S, false); camera.aspect = 1; camera.near = 0.01; camera.updateProjectionMatrix(); orbit.minDistance = 0.01
  scene.children.find(o => o.isMesh).visible = false
  const plain = { top: 'mc-tee', outer: null, legs: 'mc-jeans', feet: 'mega-shoes', head: null, neck: null, wrist: null, waist: null }
  for (const id of Object.keys(RACK)) {
    if (only.length && !only.includes(id)) continue
    const slot = ITEMS[id].slot, legs = slot === 'waist' ? Object.keys(RACK).find(i => RACK[i].loops) : plain.legs
    await w.wear({ ...plain, legs, [slot]: id })
    w.at(0, 0.5)
    if (ITEMS[id].make === 'cap') await new Promise(done => setTimeout(done, 1500))      // its print loads after it
    const mine = ITEMS[id].own ? closet.base.filter(b => b.keys.some(k => ITEMS[id].own.includes(k))).map(b => b.mesh) : closet.worn.get(id)
    for (const m of [...surfaces, ...closet.meshes]) m.visible = mine.includes(m)
    const box = new T.Box3()
    for (const m of mine) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox) }
    const c = box.getCenter(new T.Vector3()), z = box.getSize(new T.Vector3())
    const a = id === 'uprising-hoodie' ? Math.PI - 0.12 : { feet: 0.6, head: 0.45, waist: -0.2 }[slot] ?? 0.12, up = { feet: 0.35, head: 0.15, neck: 0.1 }[slot] ?? 0.04
    // a watch and a bracelet hang half a metre apart: show the watch
    const span = slot === 'wrist' ? 0.32 : Math.max(z.y, z.x, slot === 'feet' ? z.z * 0.95 : 0) * 1.25
    if (slot === 'wrist') { const g = mine[0].geometry.attributes.position, p = new T.Vector3(); let n = 0; c.set(0, 0, 0); for (let i = 0; i < g.count; i++) if (g.getX(i) > 0) { c.add(p.fromBufferAttribute(g, i)); n++ } c.divideScalar(n || 1) }
    const d = span / (2 * Math.tan(camera.fov * Math.PI / 360)) + z.z / 2, look = slot === 'wrist' ? 1.3 : a
    orbit.target.copy(c); camera.position.set(c.x + d * Math.sin(look), c.y + d * up, c.z + d * Math.cos(look)); w.draw()
    // cut to what is there, with a little air
    const px = document.createElement('canvas'); px.width = px.height = S
    const g = px.getContext('2d', { willReadFrequently: true }); g.drawImage(renderer.domElement, 0, 0)
    const data = g.getImageData(0, 0, S, S).data; let l = S, t = S, r = 0, b = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] > 40) { const k = i >> 2, x = k % S, y = k / S | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y) }
    const side = Math.max(r - l, b - t) * 1.06, OUT = 168
    const half = document.createElement('canvas'); half.width = half.height = OUT
    const x = half.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(px, (l + r - side) / 2, (t + b - side) / 2, side, side, 0, 0, OUT, OUT)
    out[id] = half.toDataURL('image/webp', 0.86)
    closet.off.clear()
  }
  return out
}, process.argv.slice(2))
await browser.close()
for (const [id, url] of Object.entries(made)) writeFileSync(new URL(`../../closet/thumbs/${id}.webp`, import.meta.url), Buffer.from(url.split(',')[1], 'base64'))
console.log(Object.keys(made).length, 'pictures')

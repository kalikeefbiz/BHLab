// Save equally spaced profile views of the controller in the development
// showroom. All panels use the same lens, camera height and mesh density.
import { chromium } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
const folder = process.argv[3] || '/tmp/astra-motion'
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || '/usr/bin/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 840 } })
  p.on('pageerror', (e) => console.error(e))
  await p.goto(process.argv[2] || 'http://127.0.0.1:4345/character/3/')
  await p.waitForFunction(() => !!window.app, null, { timeout: 90000 })
  await p.locator('#pause').click()
  await p.evaluate(async () => {
    await window.app.s.quality('field', window.app.m.rig)
  })
  const variants = [
    ['walk', 0, 74, 5, 1.36],
    ['sprint', 0, 69, 3, 6.6],
    ['stairs', 1, 89, 4, 1.36],
    ['vault', 2, 22, 6, 0, 'traverse'],
    ['roll', 0, 96, 5, 6.6, 'roll'],
    ['climb', 2, 11, 9, 0, 'climb'],
    ['push', 3, 1, 6, 0, 'push', 0.11],
    ['fall', 3, 1, 5, 0, 'fall'],
    ['back', 3, 1, 6, 0, 'back'],
    ['pickup', 4, 2, 5, 0, 'grasp', -0.98],
    ['kick', 5, 2, 4, 0, 'kick', -1.19],
    ['flex', 6, 1, 4, 0, 'flex', -0.38],
    ['recover', 3, 88, 9, 0, 'fall'],
    ['rise', 3, 88, 9, 0, 'back'],
  ]
  for (const seq of variants) {
    if (process.argv.length > 4 && !process.argv.slice(4).includes(seq[0])) continue
    const data = await p.evaluate(([name, id, start, step, speed, key, az = -1.51]) => {
      const app = window.app
      app.select(id)
      if (!document.querySelector('#pause').title.includes('Play')) document.querySelector('#pause').click()
      const m = app.m,
        s = app.s,
        r = s.renderer
      const plate = document.createElement('canvas')
      const W = 260,
        H = 282
      plate.width = W * 4
      plate.height = H * 3
      const ctx = plate.getContext('2d')
      s.clean = true
      r.setPixelRatio(1)
      r.setSize(W, H, false)
      const dir = m.vel.clone().set(0, 0, 1)
      s.camera.aspect = W / H
      s.camera.updateProjectionMatrix()
      s.az = az
      s.el = 0.04
      s.distance = id === 2 ? 6.9 : 5.12
      if (key === 'climb') {
        m.setOrigin(0, -0.16)
        m.tick(0)
        m.do('traverse')
      } else if (key && key !== 'roll') m.do(key)
      let n = 0
      for (let i = 0; i < 12; i++) {
        const tick = start + i * step
        while (n < tick) {
          if (key === 'roll' && n === 45) m.do('jump')
          m.tick(1 / 60, speed ? { move: dir, speed } : {})
          n++
        }
        s.aim.set(m.pos.x, (id === 2 ? 1.37 : 1.04) + (id === 1 ? m.floor : 0), m.pos.z)
        s.snap = false
        s.render(m, 0)
        const x = (i % 4) * W,
          y = Math.floor(i / 4) * H
        ctx.drawImage(r.domElement, x, y, W, H)
        ctx.fillStyle = '#efb865'
        ctx.font = '12px monospace'
        ctx.fillText(name + ' / ' + tick, x + 11, y + 18)
      }
      return plate.toDataURL('image/jpeg', 0.91).split(',')[1]
    }, seq)
    writeFileSync(join(folder, seq[0] + '.jpg'), Buffer.from(data, 'base64'))
    console.log(seq[0])
  }
} finally {
  await browser.close()
}

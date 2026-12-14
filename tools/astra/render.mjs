// Component isolation for the room renderer. Development mode only.
// A synchronous 1-pixel readback fences each draw. Use the device test for
// real frame intervals. These samples are deliberately serialized GPU work.
import { chromium, devices } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const url = process.argv[2] ?? 'http://127.0.0.1:4345/character/3/'
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || '/usr/bin/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const errors = []
try {
  const page = await browser.newPage({ ...devices['iPhone 13'], defaultBrowserType: 'chromium' })
  page.setDefaultTimeout(90000)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  if (process.argv.includes('--single')) {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, opts) {
        if (type === 'webgl2') opts = { ...opts, antialias: false }
        return get.call(this, type, opts)
      }
    })
  }
  await page.goto(url)
  await page.waitForFunction(() => !!window.app)
  await page.locator('#pause').click()
  const cases = await page.evaluate(() => {
    const { s, m } = window.app,
      r = s.renderer,
      gl = r.getContext()
    r.setPixelRatio(1)
    r.setSize(390, 664, false)
    const one = new Uint8Array(4)
    function frame() {
      s.render(m, 1 / 60)
      gl.readPixels(196, 330, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one)
    }
    const measurements = {}
    const keys = ['complete', 'noCast', 'roomOnly', 'actorOnly', 'empty']
    for (let sweep = 0; sweep < 2; sweep++)
      for (const key of sweep ? keys.reverse() : keys) {
        s.wall.visible = s.floor.visible = s.decal.visible = key !== 'actorOnly' && key !== 'empty'
        for (const sh of s.shadows) sh.visible = s.floor.visible
        s.body.visible = key !== 'roomOnly' && key !== 'empty'
        r.shadowMap.enabled = key === 'complete'
        r.shadowMap.needsUpdate = true
        for (let i = 0; i < 3; i++) frame()
        const samples = (measurements[key] ??= [])
        for (let i = 0; i < 9; i++) {
          const start = performance.now()
          frame()
          samples.push(+(performance.now() - start).toFixed(2))
        }
      }
    return {
      measurements,
      antialias: gl.getContextAttributes().antialias,
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      mesh: s.level,
    }
  })
  assert.deepEqual(errors, [])
  const summary = Object.fromEntries(
    Object.entries(cases.measurements).map(([k, v]) => [
      k,
      v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)],
    ]),
  )
  const result = {
    runtime: 'Linux Chromium ' + browser.version() + ' ANGLE SwiftShader',
    technique:
      'Fenced draw on a fixed pose, 3 warm-up and 9 samples, then reverse order. Median in milliseconds. Excludes simulation and browser compositing.',
    ...cases,
    summary,
  }
  if (process.argv[3] && !process.argv[3].startsWith('-'))
    writeFileSync(process.argv[3], JSON.stringify(result, null, 2) + '\n')
  console.log(summary)
} finally {
  await browser.close()
}

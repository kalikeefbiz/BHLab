// Black House browser acceptance smoke test + raw exported timing summary.
// PW_CHROMIUM=/usr/bin/chromium node tools/astra/browser.mjs <showroom URL>
import { chromium, devices } from '@playwright/test'
import { writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const url = process.argv[2] || 'http://localhost:4331/BHLab/character/3/'
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || '/usr/bin/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const errors = []
const results = {
  resolution: 'adaptive',
  chromium: browser.version(),
  renderer: 'SwiftShader',
  testURL: url,
  measurements: [],
}
const root = new URL('.', import.meta.url)
function stats(values) {
  const sorted = values.slice().sort((a, b) => a - b)
  return {
    count: values.length,
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    median: sorted[Math.floor(sorted.length * 0.5)],
    p95: sorted[Math.floor(sorted.length * 0.95)],
  }
}
try {
  for (const mobile of [true, false]) {
    const page = await browser.newPage(
      mobile
        ? { ...devices['iPhone 13'], defaultBrowserType: 'chromium' }
        : { viewport: { width: 1440, height: 900 } },
    )
    page.setDefaultTimeout(90000)
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 400))
    })
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push([r.status(), r.url()])
    })
    await page.goto(url)
    await page.locator('#loading').waitFor({ state: 'hidden' })
    const press = async (id) => page.locator(id)[mobile ? 'tap' : 'click']()
    const change = async (id) => {
      if (mobile) await press('#choose')
      await press('#zones button:nth-of-type(' + (id + 1) + ')')
    }
    const label = mobile ? 'phone' : 'desktop'
    const capture = async (name) =>
      page.screenshot({ path: '/tmp/' + label + '-' + name + '.png', timeout: 90000 })
    await capture('entry')
    console.log(label, 'loaded')
    await press('#physics')
    await press('#skeleton')
    await press('#pace')
    await press('#sheet button:nth-of-type(2)')
    assert.match(await page.locator('#pace').textContent(), /Jog/)
    if (mobile) {
      const area = await page.locator('#stick').boundingBox()
      const cdp = await page.context().newCDPSession(page)
      const touch = async (type, points) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
      const p = { x: area.x + area.width / 2, y: area.y + area.height / 2, id: 1 }
      await touch('touchStart', [p])
      await touch('touchMove', [{ ...p, y: p.y - 34 }])
      await page.waitForFunction(() => !document.querySelector('#readout').textContent.includes('0.00 m/s'))
      await page.waitForTimeout(2400)
      await touch('touchEnd', [])
    } else {
      await page.keyboard.down('w')
      await page.waitForTimeout(2300)
      await page.keyboard.up('w')
    }
    await press('#jump')
    await capture('moving')
    await press('#pause')
    assert.equal(await page.locator('#live').textContent(), 'Paused')
    await page.locator('#timeline').evaluate((el) => {
      el.value = 300
      el.dispatchEvent(new Event('input'))
    })
    assert.equal(await page.locator('#live').textContent(), 'Go live')
    await press('#live')
    await press('#replay')
    assert.equal(await page.locator('#replay').getAttribute('aria-pressed'), 'true')
    await press('#live')
    await press('#physics')
    await press('#skeleton')
    console.log(label, 'playback')
    await press('#rate')
    await press('#sheet button:nth-of-type(2)')
    assert.equal(await page.locator('#rate').textContent(), '0.25×')
    await press('#rate')
    await press('#sheet button:nth-of-type(4)')
    for (let id = 1; id <= 6; id++) {
      await change(id)
      const key = ['', 'strafe', 'traverse', 'fall', 'grasp', 'punch', 'flex'][id]
      await press('[data-action="' + key + '"]')
      if (id === 5) {
        await press('#discipline button:nth-child(2)')
        await press('[data-action="aim"]')
        await press('[data-action="pulse"]')
      }
      await page.waitForTimeout(700)
      if (id === 4 || id === 5) await capture('area' + id)
      console.log(label, 'area', id)
    }
    await press('[data-action="fingers"]')
    assert.equal(await page.locator('#sheet input').count(), 5)
    await press('#sheet .dismiss')
    await press('#camera')
    await press('#sheet button:nth-of-type(6)')
    await press('#reset')
    await press('#hide')
    assert.equal(await page.locator('#commands').isVisible(), false)
    await press('#hide')
    await press('#settings')
    const save = page.waitForEvent('download')
    await page.getByText('Export timings').click()
    const output = JSON.parse(readFileSync(await (await save).path()))
    const live = output.samples.filter((s) => !s.paused && !s.replaying && s.rate === 1).slice(5)
    assert.ok(live.length >= 10)
    const statsMs = stats(live.map((s) => s.ms))
    const statsPose = stats(live.map((s) => s.poseMs))
    results.measurements.push({
      label,
      viewport: output.viewport,
      buffer: output.buffer,
      level: live[0].level,
      intervalMs: statsMs,
      effectiveFps: 1000 / statsMs.mean,
      poseBatchMs: statsPose,
      buffers: [...new Set(live.map((s) => s.width + 'x' + s.height))],
      slow: live.filter((s) => s.ms > 1000 / 30).length,
    })
    writeFileSync('/tmp/astra-' + label + '-measurements.json', JSON.stringify(output, null, 2))
    console.log(label, 'timings saved')
    await press('#help')
    assert.equal(await page.locator('dialog a[download]').count(), 4)
    await press('#modal button')
    await page.close()
    console.log(label, 'completed', results.measurements.at(-1))
  }
  console.log('errors', errors)
  assert.deepEqual(errors, [])
  writeFileSync(new URL('browser-validation.json', root), JSON.stringify(results, null, 2) + '\n')
} finally {
  await browser.close()
}

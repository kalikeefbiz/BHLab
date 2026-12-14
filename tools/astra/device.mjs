// Run a complete interactive Device test from the production site.
// The emulated viewport and user agent never identify physical hardware.
import { chromium, devices } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
const url = process.argv[2] || 'http://localhost:4331/BHLab/character/3/'
const label = process.argv[3] || 'phone'
const mode = label === 'desktop' ? 'desktop' : 'phone'
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || '/usr/bin/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const errors = []
try {
  const page = await browser.newPage(
    mode === 'phone'
      ? { ...devices['iPhone 13'], defaultBrowserType: 'chromium' }
      : { viewport: { width: 1440, height: 900 } },
  )
  page.setDefaultTimeout(120000)
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 400))
  })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()])
  })
  await page.goto(url)
  await page.locator('#loading').waitFor({ state: 'hidden' })
  await page.locator('#settings').click()
  await page.getByRole('button', { name: /Device test/ }).click()
  await page.locator('#trialShort').click()
  await page.locator('#testBar').waitFor()
  console.log('started', new Date().toISOString())
  await page.locator('#trialSave').waitFor({ timeout: 1800000 })
  const save = page.waitForEvent('download')
  await page.locator('#trialSave').click()
  const data = readFileSync(await (await save).path())
  const report = JSON.parse(data)
  assert.ok(report.complete && report.measuredTicks === 3600)
  assert.ok(report.areas.every((a) => a.count > 0))
  await page.locator('#modal button[aria-label=Close]').click()
  assert.equal(await page.locator('#testBar').isVisible(), false)
  await page.locator('#settings').click()
  await page.getByRole('button', { name: /Device test/ }).click()
  await page.locator('#trialLong').click()
  await page.locator('#testBar button').click()
  assert.equal(await page.locator('#modal h2').innerText(), 'Test stopped')
  assert.deepEqual(errors, [])
  const context = { emulated: true, renderer: 'SwiftShader', chromium: browser.version(), mode, url, errors }
  const { frames, ...summary } = report
  const pathPrefix = new URL('./device-' + label, import.meta.url)
  writeFileSync(
    new URL(pathPrefix + '.json.gz'),
    gzipSync(JSON.stringify({ ...context, ...report }), { level: 9 }),
  )
  writeFileSync(new URL(pathPrefix + '.json'), JSON.stringify({ ...context, ...summary }, null, 2) + '\n')
  console.log(JSON.stringify(report.overall), new Date().toISOString())
} finally {
  await browser.close()
}

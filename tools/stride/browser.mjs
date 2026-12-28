// Exercises the same public controls in the built site and in Vite.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const site = process.argv[2] || 'http://127.0.0.1:4345/'
const out = process.argv[3] || '/tmp/stride-review'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || '/usr/bin/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const errors = []
try {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
  })
  page.setDefaultTimeout(60000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text().slice(0, 220))
    }
  })
  async function check(where, name) {
    await page.goto(site + where)
    await page.waitForSelector('#status', { state: 'hidden' })
    await page.waitForFunction(() => document.querySelector('#moves .active')?.textContent === 'Walk')
    await page.waitForFunction(() => document.querySelector('canvas')?.width > 160)
    for (const action of ['Walk', 'Run']) {
      if (action === 'Run') await page.locator('#moves button', { hasText: 'Run' }).tap()
      await page.evaluate(
        () =>
          new Promise((done) => {
            let n = 17
            function draw() {
              if (--n <= 0) done()
              else requestAnimationFrame(draw)
            }
            draw()
          }),
      )
      await page.screenshot({ path: out + '/' + name + '-' + action + '.jpg', quality: 93 })
      assert.equal(await page.locator('#moves .active').textContent(), action)
      console.log(
        name,
        action,
        await page.evaluate(() => [innerWidth, innerHeight, document.documentElement.scrollWidth]),
      )
    }
    await page.locator('#pause').tap()
    assert.equal(await page.locator('#pause').textContent(), 'Play')
    if (name === 'hero') {
      await page.locator('#inspect').tap()
      await page.locator('#quarter').tap()
      await page.locator('#pause').tap()
      await page.locator('#arms button').nth(2).tap()
      await page.locator('#arms button').nth(3).tap()
    } else {
      await page.locator('#layer').tap()
    }
    assert.deepEqual(errors, [])
  }
  await check('hero/?motion=walk&view=side#scan', 'hero')
  await check('bodies/?motion=walk&view=side#male-heavy', 'cast')
  console.log('No HTTP, page or render errors')
} finally {
  await browser.close()
}

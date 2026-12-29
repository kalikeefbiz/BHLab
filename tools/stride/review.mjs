import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const url = new URL('stride/?motion=walk&paused', process.argv[2] || 'http://127.0.0.1:4345/')
const out = process.argv[3] || '/tmp/stride-web'
mkdirSync(out, { recursive: true })
const b = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || '/usr/bin/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.url(), r.status()])
  })
  p.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text().slice(0, 180))
  })
  p.setDefaultTimeout(65000)
  await p.goto(url.href)
  await p.waitForSelector('body[data-ready]')
  const tap = (s) => p.locator(s).tap()
  const frame = () => p.locator('#time').inputValue()
  const shot = async (name) => {
    assert.deepEqual(errors, [])
    const info = await p.evaluate(() => {
      const buttons = [...document.querySelectorAll('header button,main button')].filter(
        (b) => b.offsetWidth,
      )
      return buttons
        .filter((b) => {
          const r = b.getBoundingClientRect()
          return !b.contains(document.elementFromPoint(r.x + r.width * 0.5, r.y + r.height * 0.5))
        })
        .map((b) => b.outerHTML.split('>')[0])
    })
    if (info.length) console.log(await p.evaluate(() => [innerWidth,innerHeight,...[...document.querySelectorAll("main,#stage,#transport,#screen")].map(e=>[e.id,e.clientWidth,e.clientHeight,e.getBoundingClientRect().y])]))
    assert.deepEqual(info, [], name)
    await p.screenshot({ path: out + '/' + name + '.jpg', quality: 93 })
    console.log(name, await frame())
  }
  assert.equal(await p.locator('#stage').getAttribute('data-show'), 'new')
  await shot('walk')
  await tap('#next')
  assert.equal(await frame(), '1')
  await tap('#prev')
  assert.equal(await frame(), '0')
  await tap('[data-show=both]')
  await tap('[data-motion=run]')
  await p.waitForFunction(() => document.querySelector('#pace').textContent.startsWith('4.2'))
  await tap('#stats')
  assert.equal(await p.locator('tbody tr:first-child td:last-child').textContent(), '2.84')
  await p.screenshot({ path: out + '/numbers.jpg', quality: 93 })
  await tap('#close')
  await tap('[data-rate=".25"]')
  await tap('#play')
  await p.waitForFunction(() => +document.querySelector('#time').value > 1)
  await tap('#play')
  await tap('#restart')
  assert.equal(await frame(), '0')
  await shot('run')
  for (const [width, height] of [
    [844, 390],
    [1280, 800],
    [320, 650],
    [667, 375],
    [1024, 768],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(() => document.querySelector('canvas').width === innerWidth)
    await shot(width + '')
  }
  await tap('#angle')
  await tap('[data-show=old]')
  await p.keyboard.press('ArrowRight')
  assert.equal(await frame(), '1')
  await shot('front')
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}

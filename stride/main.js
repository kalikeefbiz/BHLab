import { stage } from './stage.js'
import { take } from './take.js'

const $ = (q) => document.querySelector(q)
const query = new URLSearchParams(location.search)
const revision = ['01', '02', '03'].includes(query.get('take')) ? query.get('take') : '04'
const baseline = revision === '04' && query.get('base') === '03' ? '03' : '00'
if (baseline === '03') {
  $('#old .serial').textContent = baseline
  $('#old strong').textContent = 'Vesper'
  $('[data-show="old"]').textContent = 'Prior'
  $('thead th:nth-child(2)').textContent = 'Vesper 03'
  $('thead th:nth-child(3)').textContent = 'Vesper 04'
}
const mm = matchMedia('(min-width:760px), (orientation:landscape) and (min-width:640px)')
const panel = $('#report')
const slider = $('#time')
const screen = $('#screen')
let motion = query.get('motion') === 'run' ? 'run' : 'walk'
let show = ['both', 'new', 'old'].includes(query.get('show'))
  ? query.get('show')
  : mm.matches
    ? 'both'
    : 'new'
let angle = { front: 'Front', rear: 'Rear', other: 'Other' }[query.get('view')] || 'Side'
let rate = query.has('slow') ? 0.25 : 1
let paused = query.has('paused') || matchMedia('(prefers-reduced-motion: reduce)').matches
let version = 0,
  now = 0,
  last = 0,
  elapsed = 0,
  dirty = true,
  cameraChanged = false
let loaded,
  player,
  tracks,
  limit = 0
const page = stage(screen, () => {
  cameraChanged = true
  $('#angle span').textContent = 'Reset'
})
function press(name, choice) {
  document
    .querySelectorAll('[data-' + name + ']')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[name] === choice)))
}
function setPaused(value) {
  paused = value
  const label = paused ? 'Play' : 'Pause'
  $('#play use').setAttribute('href', paused ? '#triangle' : '#stop')
  $('#play').setAttribute('aria-label', label)
  $('#play').title = label + ' (space)'
  last = performance.now()
}
function speed(r) {
  rate = Number(r)
  $('#speed')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.rate === rate)))
}
function view(a) {
  angle = a
  cameraChanged = false
  $('#angle span').textContent = a
  $('#angle').setAttribute('aria-label', a + ' view. Change viewpoint')
  player?.reset(a)
  dirty = true
}
function updateURL() {
  const params = new URLSearchParams({ motion, show, take: revision })
  if (baseline !== '00') params.set('base', baseline)
  if (angle !== 'Side') params.set('view', angle.toLowerCase())
  if (rate === 0.25) params.set('slow', '')
  history.replaceState(null, '', '?' + params.toString())
}
function resize() {
  if (!player || !tracks) return
  player.resize(tracks.length, motion)
  dirty = true
}
function display(s) {
  show = s
  $('#stage').dataset.show = s
  press('show', s)
  if (!loaded) return
  tracks = s === 'both' ? loaded : [loaded[+(s === 'new')]]
  limit = tracks.at(-1).last
  slider.max = limit
  $('#duration').textContent = (limit / 60).toFixed(2) + ' s'
  resize()
}
function err(e) {
  console.error(e)
  $('#loading').hidden = false
  $('#loading').textContent = 'Couldn’t load the study. Reload to try again.'
}
function table() {
  const labels = [
    ['Steps per second', 'stepsPerSecond', '', 2],
    ['Track width', 'trackCm', ' cm'],
    ['Heel strike', 'heelDegrees', '°'],
    ['Heel lift at push-off', 'rollDegrees', '°'],
    ['Passing knee bend', 'passingKneeDegrees', '°'],
    ['Thigh forward', 'frontThighDegrees', '°'],
    ['Thigh back', 'rearThighDegrees', '°'],
    ['Chest turn', 'chestYawDegrees', '°'],
    ['Chest lean', 'chestLeanDegrees', '°'],
    ['Time airborne', 'flightPercent', '%'],
    ['Both feet planted', 'doubleSupportPercent', '%'],
  ]
  const body = $('tbody')
  body.replaceChildren()
  for (const [name, k, unit, digits = 1] of labels) {
    const row = body.insertRow()
    row.insertCell().textContent = name
    for (const t of loaded) row.insertCell().textContent = t.stats[k].toFixed(digits) + unit
  }
  const pace = loaded[0].stats.speed.toFixed(1) + ' m/s'
  $('#pace').textContent = pace
  $('#condition').textContent = (motion === 'walk' ? 'Walking' : 'Running') + ' at ' + pace
  $('#old .mono').textContent = loaded[0].stats.stepsPerSecond.toFixed(2) + ' steps/s'
  $('#new .serial').textContent = revision
  const alternate = { '04': '03', '03': '02', '02': '01', '01': '04' }[revision]
  $('#switch').href = '?' + new URLSearchParams({ motion, show, take: alternate })
  $('#switch').textContent = 'Compare with Vesper ' + alternate + ' instead'
  $('#new .mono').textContent = loaded[1].stats.stepsPerSecond.toFixed(2) + ' steps/s'
  $('#mcLink').href = $('#live').href = '../hero/?motion=' + motion + '&view=side#scan'
  $('#castLink').href = $('#cast').href = '../bodies/?motion=' + motion
}
async function choose(m) {
  const request = ++version
  press('motion', m)
  $('#loading').hidden = false
  $('#loading').textContent = player ? 'Loading take…' : 'Loading MC 03…'
  const [scene, a, b] = await Promise.all([page, take(baseline, m), take(revision, m)])
  if (request !== version) return
  motion = m
  loaded = [a, b]
  const initial = !player
  player = scene
  elapsed = 0
  table()
  display(show)
  if (initial) {
    view(angle)
    player.controls.addEventListener('change', () => {
      dirty = true
    })
    new ResizeObserver(resize).observe(screen)
    document.body.dataset.ready = 'true'
    requestAnimationFrame(tick)
  }
  $('#loading').hidden = true
  last = performance.now()
  draw()
}
function draw() {
  if (!tracks) return
  player.draw(tracks, elapsed)
  now = elapsed <= limit ? elapsed : elapsed % limit
  slider.value = Math.round(now)
  slider.style.setProperty('--progress', (100 * now) / limit + '%')
  $('#clock').textContent = (now / 60).toFixed(2) + ' s · F' + String(Math.round(now)).padStart(3, '0')
  dirty = false
}
function tick(ts) {
  if (!paused && !document.hidden && !panel.open) {
    elapsed += 60 * rate * Math.max(0, (ts - last) / 1000)
    dirty = true
  }
  last = ts
  if (dirty) draw()
  requestAnimationFrame(tick)
}
function step(d) {
  if (!tracks) return
  setPaused(true)
  elapsed = Math.max(0, d > 0 ? Math.floor(elapsed + 0.00001) + 1 : Math.ceil(elapsed - 0.00001) - 1)
  draw()
}
function restart() {
  elapsed = 0
  last = performance.now()
  draw()
}
slider.oninput = () => {
  setPaused(true)
  elapsed = elapsed - now + Number(slider.value)
  draw()
}
$('#play').onclick = () => setPaused(!paused)
$('#prev').onclick = () => step(-1)
$('#next').onclick = () => step(1)
$('#restart').onclick = restart
$('#angle').onclick = () => {
  view(cameraChanged ? 'Side' : { Side: 'Front', Front: 'Rear', Rear: 'Other', Other: 'Side' }[angle])
  updateURL()
}
$('#stats').onclick = () => {
  if (loaded) panel.showModal()
}
$('#close').onclick = () => panel.close()
panel.onclose = () => {
  last = performance.now()
}
panel.onclick = (e) => {
  if (e.target === panel && !panel.matches(':hover')) panel.close()
}
$('#speed').onclick = (e) => {
  if (e.target.dataset.rate) {
    speed(e.target.dataset.rate)
    updateURL()
  }
}
$('#takes').onclick = (e) => {
  if (e.target.dataset.show) {
    display(e.target.dataset.show)
    updateURL()
  }
}
$('#motion').onclick = (e) => {
  if (e.target.dataset.motion) choose(e.target.dataset.motion).then(updateURL, err)
}
document.addEventListener('visibilitychange', () => {
  last = performance.now()
})
document.addEventListener('keydown', (e) => {
  if (panel.open || e.metaKey || e.altKey || e.ctrlKey) return
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') step(e.key === 'ArrowLeft' ? -1 : 1)
  else if (e.key === ' ' && !e.target.closest('button,a')) setPaused(!paused)
  else if (e.key === 'Home') restart()
  else return
  e.preventDefault()
})
setPaused(paused)
speed(rate)
display(show)
choose(motion).catch(err)

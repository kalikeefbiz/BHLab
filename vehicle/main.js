// The Vehicle Lab: every vehicle in the library's list, to walk around and look at closely.
// The file shown is the full quality one, untouched. The list is public/library/library.json ("vehicles").
import { BASE, el, studioBar } from '../src/platform/shell'
import { declareMode } from '../src/platform/mode'
import { Garage } from './garage.js'
import '../library/library.css'
import './vehicle.css'

const STATUS = { approved: 'Approved', 'in-review': 'In review', 'needs-changes': 'Needs changes' }
declareMode('studio')
document.body.classList.add('bh', 'lib', 'veh')
const { bar } = studioBar({ mode: 'studio', current: 'vehicle', crumb: 'Vehicle Lab' })
const canvas = el('canvas', { 'aria-label': 'The vehicle. Drag to turn, pinch or scroll to get closer.' })
const state = el('p', { class: 'lib-state', role: 'status' }, 'Opening the garage…')
const side = el('div', { class: 'lib-side' })
document.body.append(bar, el('main', {}, el('div', { class: 'lib-stage' }, canvas, state), side))

const { vehicles } = await fetch(`${BASE}library/library.json`).then((r) => r.json())
const car = vehicles.find((v) => v.id === new URLSearchParams(location.search).get('v')) ?? vehicles[0]
const url = BASE + car.file.slice('public/'.length)
const garage = new Garage(canvas)

const button = (text, run) => { const b = el('button', { type: 'button' }, text); b.onclick = () => run(b); return b }
const toggle = (text, run) => {
  const b = button(text, () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); run(on) })
  b.setAttribute('aria-pressed', 'false')
  return b
}
const row = (name, ...kids) => el('div', { class: 'veh-row', role: 'group', 'aria-label': name }, ...kids)
const facts = el('p', {})
const controls = el('div', { class: 'veh-controls' })
controls.hidden = true
side.append(
  el('section', { class: 'lib-card' },
    el('div', { class: 'lib-card-h' }, el('h1', {}, car.name), el('span', { class: 'lib-badge', 'data-status': car.status }, STATUS[car.status])),
    ...(car.approval ? [el('p', {}, `${car.approval.by}: ${car.approval.note}`)] : []),
    ...(car.note ? [el('p', {}, car.note)] : []), facts),
  controls,
  el('div', { class: 'lib-card' }, el('div', { class: 'lib-links' }, el('a', { href: url, download: car.file.split('/').pop() }, 'Download'))))

async function open() {
  state.textContent = `Loading ${car.name}…`
  try {
    const { triangles, hasKit } = await garage.load(url)
    facts.textContent = `${triangles.toLocaleString()} triangles.`
    controls.replaceChildren(
      row('View', ...[['Front', 'front'], ['Side', 'side'], ['Rear', 'rear'], ['Badge', 'badge']].map(([t, id]) => button(t, () => garage.view(id)))),
      row('Lights', toggle('Night', (on) => garage.night(on)), toggle('Flash lights', (on) => garage.flash(on)),
        ...(hasKit ? [toggle('Roof light bar', (on) => garage.kit(on))] : [])))
    controls.hidden = false
    state.textContent = ''
  } catch (error) {
    console.error(error)
    state.textContent = `${car.name} did not load. Check the connection and open the page again.`
  }
}
window.__vehicle = garage
await open()

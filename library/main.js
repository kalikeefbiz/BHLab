// The studio library: every body, character, animation and place, with Keith's verdict on each. Pick a
// character and an animation and the one plays on the other. The list is public/library/library.json;
// docs/LIBRARY.md says how things get into it.
import { BASE, el, studioBar } from '../src/platform/shell'
import { declareMode } from '../src/platform/mode'
import { Stage } from './stage.js'
import './library.css'

const TABS = [['characters', 'Characters'], ['bodies', 'Bodies'], ['moves', 'Animations'], ['places', 'Places']]
const STATUS = { approved: 'Approved', 'in-review': 'In review', 'needs-changes': 'Needs changes' }
const ORDER = Object.keys(STATUS)
// Character files sit beside their own pages; the build gives each one its published address.
const built = import.meta.glob(['../*/*.glb'], { query: '?url', import: 'default', eager: true })
const address = (file) => (file.startsWith('public/') ? BASE + file.slice(7) : built['../' + file])

declareMode('studio')
document.body.classList.add('bh', 'lib')
const { bar } = studioBar({ mode: 'studio', crumb: 'Library' })
const canvas = el('canvas', { 'aria-label': 'The chosen character playing the chosen animation. Drag to turn.' })
const state = el('p', { class: 'lib-state', role: 'status' }, 'Opening the library…')
const now = el('p', { class: 'lib-now' })
const card = el('section', { class: 'lib-card', 'aria-live': 'polite' })
const tabs = el('div', { class: 'lib-tabs', role: 'tablist', 'aria-label': 'Library sections' })
const list = el('ul', { class: 'lib-list', id: 'lib-list', role: 'tabpanel' })
document.body.append(bar, el('main', {}, el('div', { class: 'lib-stage' }, canvas, now, state), el('div', { class: 'lib-side' }, card, tabs, list)))

const params = new URLSearchParams(location.search)
const lib = await fetch(`${BASE}library/library.json`).then((r) => r.json())
const everyone = [...lib.characters, ...lib.bodies]
let who = everyone.find((a) => a.id === params.get('c')) ?? lib.characters[0]
let move = lib.moves.find((m) => m.id === params.get('m')) ?? lib.moves[0]
let tab = TABS.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'characters'
let shown = params.get('m') && !params.get('c') ? move : who

const stage = new Stage(canvas)
const bodyOf = (a) => lib.bodies.find((b) => b.id === (a.body ?? a.id))
/** character/3/profile.js picks the heavy frame when a page opens, so changing frame means opening the page again. */
const frame = (a) => (bodyOf(a).code === 'H01' ? 'H01' : null)

function remember() {
  const q = new URLSearchParams({ c: who.id, m: move.id, tab })
  if (frame(who)) q.set('body', frame(who))
  return `?${q}`
}
const badge = (a) => el('span', { class: 'lib-badge', 'data-status': a.status }, STATUS[a.status])
const link = (href, text, more = {}) => el('a', { href, ...more }, text)

function describe() {
  const a = shown, lines = [], links = []
  if (a.approval) lines.push(`${a.approval.by}, ${new Date(a.approval.date + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}: ${a.approval.note}`)
  if (a.note) lines.push(a.note)
  if (lib.characters.includes(a)) lines.push(`Body: ${bodyOf(a).name}.${a.inCity ? ' In the city.' : ''}`)
  if (lib.moves.includes(a)) lines.push(a.live ? 'Generated live by the body itself, on everyone.' : `Works on every body here. ${a.inCity === 'player' ? 'In the city for the player only.' : 'Not in the city yet.'}`)
  if (a.credit) lines.push(a.credit)
  if (a.page) links.push(link(BASE + a.page, 'Open its page'))
  if (a.url) links.push(link(a.url, 'Open in the city'))
  if (a.file) links.push(link(address(a.file), 'Download', { download: a.file.split('/').pop() }))
  card.replaceChildren(el('div', { class: 'lib-card-h' }, el('h1', {}, a.name), badge(a)),
    ...lines.map((t) => el('p', {}, t)), el('div', { class: 'lib-links' }, ...links))
  now.textContent = `${who.name} · ${move.name}`
}
function draw() {
  tabs.replaceChildren(...TABS.map(([id, name]) => {
    const b = el('button', { type: 'button', role: 'tab', 'aria-selected': String(id === tab), 'aria-controls': 'lib-list' }, name)
    b.onclick = () => { tab = id; history.replaceState(null, '', remember()); draw() }
    return b
  }))
  const rows = [...lib[tab]].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status))
  list.replaceChildren(...rows.map((a) => {
    const b = el('button', { type: 'button', 'data-id': a.id, 'aria-pressed': String(a === who || a === move) }, el('span', {}, a.name), badge(a))
    b.onclick = () => choose(a)
    return el('li', {}, b)
  }))
  describe()
}
async function choose(a) {
  shown = a
  if (lib.moves.includes(a)) move = a
  else if (everyone.includes(a)) {
    const other = frame(a) !== frame(who)
    who = a
    if (other) return location.assign(remember())
  }
  history.replaceState(null, '', remember())
  draw()
  await show()
}
let turn = 0
async function show() {
  const mine = ++turn, body = who, act = move
  try {
    if (stage.id !== body.id) {
      state.textContent = `Loading ${body.name}…`
      await stage.load(body.id, address(body.file), bodyOf(body).scale)
    }
    const clip = act.file && (await fetch(address(act.file)).then((r) => r.json()))
    if (mine !== turn) return // something else was picked while this loaded
    stage.play(act.id, clip)
    state.textContent = ''
  } catch (error) {
    console.error(error)
    if (mine === turn) state.textContent = `${body.name} did not load. Check the connection and pick them again.`
  }
}
window.__library = { stage, get showing() { return { who: who.id, move: move.id, loaded: stage.id, playing: stage.move } } }
if (frame(who) !== params.get('body')) location.replace(remember())
else { draw(); await show() }

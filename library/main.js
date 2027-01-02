// The studio library: every body, character, animation and place, with Keith's verdict on each. Pick a
// character and an animation and the one plays on the other. The list is public/library/library.json;
// docs/LIBRARY.md says how things get into it.
import { BASE, el, studioBar } from '../src/platform/shell'
import { declareMode } from '../src/platform/mode'
import { Stage } from './stage.js'
import { typeOf } from '../bodies/types.js'
import { GROUPS, buildOf, clothesOf, groupOf, whoIs } from './people.js'
import './library.css'

const TABS = [['characters', 'Characters'], ['bodies', 'Bodies'], ['moves', 'Animations'], ['vehicles', 'Vehicles'], ['places', 'Places']]
const STATUS = { approved: 'Approved', 'in-review': 'In review', 'needs-changes': 'Needs changes' }
const ORDER = Object.keys(STATUS)
// Character files sit beside their own pages; the build gives each one its published address.
const built = import.meta.glob(['../*/*.glb', '../gang/people/*.glb'], { query: '?url', import: 'default', eager: true })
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
const remember = () => `?${new URLSearchParams({ c: who.id, m: move.id, tab })}`
const badge = (a) => el('span', { class: 'lib-badge', 'data-status': a.status }, STATUS[a.status])
const link = (href, text, more = {}) => el('a', { href, ...more }, text)

function describe() {
  const a = shown, lines = [], links = []
  if (lib.bodies.includes(a)) lines.push(`${typeOf(a.id).height.toFixed(2)} m tall.`)
  if (a.approval) lines.push(`${a.approval.by}, ${new Date(a.approval.date + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}: ${a.approval.note}`)
  if (a.note) lines.push(a.note)
  if (lib.characters.includes(a)) lines.push(`${whoIs(a.id) ? whoIs(a.id) + '. ' : ''}Body: ${bodyOf(a).name}, ${buildOf(a).height.toFixed(2)} m.${a.inCity ? ' In the city.' : ''}`)
  if (lib.moves.includes(a)) lines.push(a.live ? 'Generated live by the body itself, on everyone.' : `Works on every body here. ${a.inCity === 'player' ? 'In the city for the player only.' : a.inCity ? 'In the city, for everybody.' : 'Not in the city yet.'}`)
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
  // Characters go under their gang; everything else is one list. Approved first in each.
  const group = (a) => (tab === 'characters' ? GROUPS.indexOf(groupOf(a.id)) : 0)
  const rows = [...lib[tab]].sort((a, b) => group(a) - group(b) || ORDER.indexOf(a.status) - ORDER.indexOf(b.status))
  list.replaceChildren(...rows.flatMap((a, i) => {
    const b = el('button', { type: 'button', 'data-id': a.id, 'aria-pressed': String(a === who || a === move) }, el('span', {}, a.name), badge(a))
    b.onclick = () => choose(a)
    const first = tab === 'characters' && (!i || group(rows[i - 1]) !== group(a))
    return [...(first ? [el('li', { class: 'lib-group' }, GROUPS[group(a)])] : []), el('li', {}, b)]
  }))
  describe()
}
async function choose(a) {
  shown = a
  if (lib.moves.includes(a)) move = a
  else if (everyone.includes(a)) who = a
  history.replaceState(null, '', remember())
  draw()
  await show()
}
let turn = 0, busy = Promise.resolve()
/** One load at a time, and only the newest pick: a phone can't hold several people at once. */
function show() {
  const mine = ++turn
  return (busy = busy.then(() => mine === turn && bring(mine)))
}
async function bring(mine) {
  const body = who, act = move
  try {
    if (stage.id !== body.id) {
      state.textContent = `Loading ${body.name}…`
      if (lib.bodies.includes(body)) await stage.loadBody(body.id, typeOf(body.id))
      else await stage.load(body.id, address(body.file), buildOf(body), clothesOf(body.id))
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
draw()
await show()

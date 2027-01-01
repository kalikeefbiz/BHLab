// Reads and writes the library's registry, public/library/library.json. Every tool and test goes through here.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { TYPES, FIGURES } from '../../bodies/types.js'
import { PEOPLE } from '../../wardrobe/gangs.js'

export const ROOT = new URL('../../', import.meta.url)
const FILE = new URL('public/library/library.json', ROOT)
export const KINDS = ['bodies', 'characters', 'moves', 'vehicles', 'places']
export const STATUSES = ['approved', 'in-review', 'needs-changes']

export const load = () => JSON.parse(readFileSync(FILE, 'utf8'))
export const save = (lib) => writeFileSync(FILE, JSON.stringify(lib, null, 2) + '\n')
export const hash = (path) => 'sha256:' + createHash('sha256').update(readFileSync(new URL(path, ROOT))).digest('hex')
export function find(lib, id) {
  for (const kind of KINDS) {
    const asset = lib[kind].find((a) => a.id === id)
    if (asset) return { kind, asset }
  }
  throw Error(`No asset called ${id} in the library.`)
}

/** Everything wrong with the registry, in words. The unit tests fail on any of it. */
export function problems(lib) {
  const out = [], seen = new Set()
  if (lib.format !== 'bh-library' || lib.version !== 1) out.push('not a bh-library version 1 file')
  for (const kind of KINDS) for (const a of lib[kind] ?? []) {
    const say = (m) => out.push(`${a.id}: ${m}`)
    if (seen.has(a.id)) say('this id is used twice')
    seen.add(a.id)
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.id ?? '')) say('ids are lower case words joined by hyphens')
    if (!a.name) say('needs a name')
    if (!STATUSES.includes(a.status)) say(`unknown status ${a.status}`)
    const here = a.file && existsSync(new URL(a.file, ROOT))
    if (a.file && !here) say(`${a.file} does not exist`)
    if (a.status === 'needs-changes' && !a.note) say('says it needs changes, but not which')
    if (kind === 'moves' && !a.live && !a.source) say('needs a source, so we know where it came from and may use it')
    if (kind === 'characters' && !lib.bodies.some((b) => b.id === a.body)) say(`stands on ${a.body}, which is not in the library`)
    if (a.status === 'approved') {
      if (!a.approval?.by || !a.approval.date || !a.approval.note) say('approved needs who, when and what was said')
      else if (here && a.approval.hash !== hash(a.file)) say('the file changed after it was approved. Put it back in review: npm run library -- review ' + a.id)
    } else if (a.approval) say('has an approval but is not approved')
  }
  // bodies/types.js defines the bodies; the library only says what Keith thinks of each.
  for (const t of TYPES) if (!lib.bodies.some((b) => b.id === t.id)) out.push(`${t.id}: is in bodies/types.js but not in the library`)
  for (const b of lib.bodies) if (!TYPES.some((t) => t.id === b.id)) out.push(`${b.id}: is not in bodies/types.js`)
  // The same goes for the people in wardrobe/gangs.js.
  for (const [id, p] of Object.entries(PEOPLE)) {
    const c = lib.characters.find((a) => a.id === id)
    if (!c) { out.push(`${id}: is in wardrobe/gangs.js but not in the library`); continue }
    if (c.file !== `gang/people/${p.model || id}.glb`) out.push(`${id}: the library names ${c.file}, but the gang page draws ${p.model || id}.glb`)
    if (FIGURES[id] && c.body !== FIGURES[id].type) out.push(`${id}: stands on ${FIGURES[id].type} in bodies/types.js, not ${c.body}`)
  }
  return out
}

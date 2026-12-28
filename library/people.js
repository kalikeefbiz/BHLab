// Who a library character is: the build they stand on, the clothes they wear and the list they belong under.
// The people in gang/ come from wardrobe/gangs.js; the rest have an outfit in wardrobe/items.js, or only the
// clothes in their own model.
import { FIGURES, typeOf } from '../bodies/types.js'
import { HOODS, PEOPLE, lookOf } from '../wardrobe/gangs.js'
import { OUTFITS } from '../wardrobe/items.js'
import { pieces } from '../wardrobe/rack.js'

const key = (id) => (FIGURES[id] || OUTFITS[id] ? id : id.replaceAll('-', '')) // mr-lewis is mrlewis there
/** Their own build where they have one, otherwise the body type the registry names. */
export const buildOf = (a) => typeOf(FIGURES[key(a.id)] ? key(a.id) : (a.body ?? a.id))

/** What to put on them, for Stage.load(). */
export function clothesOf(id) {
  if (PEOPLE[id]) return { model: 'A01', change: pieces(lookOf(id)) }
  return { outfit: OUTFITS[key(id)] ?? [] }
}

export const GROUPS = ['Main cast', ...Object.values(HOODS).map((h) => h.name), 'Neighborhood', 'Stixx City Police']
export function groupOf(id) {
  const p = PEOPLE[id]
  if (!p) return GROUPS[0]
  if (p.gang) return HOODS[p.gang].name
  return GROUPS.includes(p.who) ? p.who : 'Neighborhood'
}
export const whoIs = (id) => (PEOPLE[id]?.gang ? null : PEOPLE[id]?.who)

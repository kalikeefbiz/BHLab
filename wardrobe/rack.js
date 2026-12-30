// The main character's rack: what a player can wear, in which colours, and what goes with what.
// Plain data and pure functions, no drawing, so a shop, a save file and the page all read the same rules.
//
//   let look = START
//   const next = put(look, 'legs', 'joker-cargos:olive')     // { look, notes }: notes say what else changed, and why
//   await closet.change(pieces(next.look))                    // wear.js puts it on
//   localStorage.fit = JSON.stringify(next.look)              // a look is plain text, one entry per slot
//   look = tidy(JSON.parse(localStorage.fit), owned)          // anything unknown or not owned falls back
import { ITEMS } from './items.js'
import { HOODS } from './gangs.js'

/** What the player picks, in the order the page shows. `must`: never empty. */
export const PLACES = {
  top: { label: 'Tops', must: true },
  outer: { label: 'Jackets', none: 'No jacket' },
  legs: { label: 'Pants', must: true },
  feet: { label: 'Shoes', must: true },
  head: { label: 'Hats', none: 'No hat' },
  neck: { label: 'Chains', none: 'No chain' },
  wrist: { label: 'Wrists', none: 'Bare wrists' },
  waist: { label: 'Extras', none: 'Nothing' },
}

// name     what the player reads
// colour   the colour it is made in: [name, swatch]
// colours  others it can be dyed: id -> [name, colour]. `dye` says what takes it:
//          on: these materials (all, if left out); key: only cloth of about this colour, so belts and soles keep theirs
//          (reach: how far off that colour still counts, 0.2)
// bare     the skin that shows with it: 'bare-arms' for sleeveless, 'bare-forearms' for any other top, 'long-sleeves' for none
// covered  the skin that shows instead with a jacket over it
// thick    a top too bulky to go under a jacket
// loops    trousers with a belt, which a bandana can hang from
// for      'women': cut for them; 'police': part of a uniform. Not on the main character's rack
// tucks    a top that goes inside trousers with a belt, and hangs over any others ('always': inside all of them)
const DARKS = { black: ['Black', '#1c1a1a'], navy: ['Navy', '#26324d'], olive: ['Olive', '#4c4f33'], burgundy: ['Burgundy', '#5c1f28'] }
const TEAM = { black: ['Black', '#252427'], navy: DARKS.navy, burgundy: DARKS.burgundy, forest: ['Forest', '#24402f'], stone: ['Stone', '#cfc6b6'], pink: ['Pale pink', '#dcb4be'] }
export const RACK = {
  'mc-tee': { name: 'Plain tee', bare: 'bare-forearms', colour: ['White', '#e9e7e6'], dye: {}, colours: { ...DARKS, grey: ['Grey', '#8b8781'], red: ['Red', '#a3262a'] } },
  'joker-tank': { name: 'Ribbed tank', bare: 'bare-arms', covered: 'bare-chest', tucks: true, colour: ['White', '#dedad4'], dye: {}, colours: { black: DARKS.black, grey: ['Grey', '#8b8781'], navy: DARKS.navy } },
  'dizzy-tee': { name: 'Skyline tee', bare: 'bare-forearms', colour: ['White', '#e2dedc'] },
  'canon-hoodie': { name: 'Heavy pullover', bare: 'bare-forearms', thick: true, colour: ['Black', '#1e1d1e'], dye: { on: ['Pullover', 'Cords'] }, colours: { grey: ['Grey', '#807c77'], navy: DARKS.navy, burgundy: DARKS.burgundy, sand: ['Sand', '#b39b7c'] } },
  'mc-hoodie': { name: 'Zip hoodie', colour: ['Heather grey', '#807c77'], dye: { on: ['ZipHoodie', 'Cords'] }, colours: { black: ['Black', '#252427'], navy: DARKS.navy, burgundy: DARKS.burgundy, forest: ['Forest', '#24402f'] } },
  'dizzy-jacket': { name: 'Track jacket', colour: ['Mustard', '#d28a14'], dye: { on: ['Jacket'], key: '#d28a14', reach: 0.36 }, colours: { red: ['Red', '#9c2327'], royal: ['Royal', '#27479b'], forest: ['Forest', '#24563b'] } },
  'mega-jacket': { name: 'Lattice jacket', colour: ['Black and gold', '#241f1d'] },
  'mc-jeans': { name: 'Straight jeans', colour: ['Blue', '#4d6684'], dye: {}, colours: { black: ['Washed black', '#38383b'], light: ['Light wash', '#8a9fb4'] } },
  'dizzy-jeans': { name: 'Ripped jeans', colour: ['Black', '#2a2a2d'], dye: {}, colours: { blue: ['Blue', '#3a4d66'] } },
  'joker-cargos': { name: 'Baggy cargos', loops: true, colour: ['Khaki', '#9e7246'], dye: { key: '#9e7246' }, colours: { black: ['Black', '#242120'], olive: ['Olive', '#5d6040'], grey: ['Grey', '#75716b'], cream: ['Cream', '#c9bb9f'] } },
  'canon-cargos': { name: 'Wide cargos', colour: ['Black', '#1f1e1f'], dye: {}, colours: { olive: ['Olive', '#4c4f33'], sand: ['Sand', '#a48d6c'] } },
  'mega-cargos': { name: 'Belted cargos', loops: true, colour: ['Black and gold', '#241f1d'] },
  'mega-shoes': { name: 'White leathers', colour: ['White', '#efeeec'] },
  'joker-shoes': { name: 'Court sneakers', colour: ['Yellow and white', '#e29e14'], dye: { key: '#e29e14' }, colours: { red: ['Red and white', '#b3272b'], royal: ['Royal and white', '#2450ad'], green: ['Green and white', '#24744a'], black: ['Black and white', '#242427'] } },
  'dizzy-shoes': { name: 'Two-tone sneakers', colour: ['Yellow and black', '#de9e16'] },
  'canon-shoes': { name: 'Blackout sneakers', colour: ['Black', '#1e1e1f'] },
  'mega-cap': { name: 'Lattice cap', colour: ['Black and gold', '#241f1d'] },
  'cuban-silver': { name: 'Thin silver', colour: ['Silver', '#d5d8dc'] },
  'cuban-gold': { name: 'Gold Cuban', colour: ['Gold', '#dfae3e'] },
  'rope-gold': { name: 'Gold rope', colour: ['Gold', '#dfae3e'] },
  'cuban-iced': { name: 'Iced Cuban', colour: ['Iced gold', '#efe3c2'] },
  'tennis': { name: 'Tennis chain', colour: ['Iced white', '#e8eef4'] },
  'iced-watch': { name: 'Iced watch', colour: ['Iced gold', '#efe3c2'] },
  'iced-wrists': { name: 'Watch and bracelet', colour: ['Iced gold', '#efe3c2'] },
  // Drop 01
  'yard-hoodie': { name: 'Yard hoodie', bare: 'bare-forearms', thick: true, colour: ['Heather grey', '#807c77'], dye: { on: ['Pullover', 'Cords'] }, colours: { black: ['Blackout', '#252427'], navy: DARKS.navy, burgundy: DARKS.burgundy, olive: DARKS.olive } },
  'guard-dog-tee': { name: 'Guard dog tee', bare: 'bare-forearms', colour: ['Washed black', '#363536'] },
  'circuit-tee': { name: 'Circuit 72 tee', bare: 'bare-forearms', colour: ['Cream', '#dfd5c6'] },
  'dagger-jeans': { name: 'Dagger jeans', colour: ['Washed black', '#2e2e30'] },
  'painter-jeans': { name: 'Painter jeans', colour: ['Blue', '#3e4b5c'] },
  'varsity-jacket': { name: 'Varsity jacket', colour: ['Oxblood', '#4c1821'], dye: { key: '#4c1821', reach: 0.3 }, colours: { navy: DARKS.navy, forest: ['Forest', '#24402f'], black: DARKS.black } },
  'thorn-hoodie': { name: 'Crystal thorn hoodie', for: 'women', colour: ['Black', '#201f21'] },
  'luck-tee': { name: 'Lucky dice baby tee', for: 'women', tucks: 'always', bare: 'bare-forearms', colour: ['White', '#ece9e9'] },
  'star-flares': { name: 'Starlight flares', for: 'women', colour: ['Blue', '#405674'] },
  'rose-trackpants': { name: 'Rose track pants', for: 'women', colour: ['Rose', '#c47684'] },
  'rose-trackjacket': { name: 'Rose track jacket', for: 'women', colour: ['Rose', '#c47684'] },
  'cargo-shorts': { name: 'Cargo shorts', colour: ['Olive', '#4a4a34'], dye: { on: ['Trousers'] }, colours: { black: DARKS.black, sand: ['Sand', '#a48d6c'], grey: ['Grey', '#75716b'] } },
  'ground-lows': { name: 'Ground Crew lows', colour: ['White', '#efeeec'] },
  'carbon-runners': { name: 'Carbon cage runners', colour: ['Carbon and red', '#ac2222'], dye: { key: '#ac2222', reach: 0.3 }, colours: { royal: ['Carbon and royal', '#2450ad'], white: ['Carbon and white', '#dcdad6'] } },
  'ring-top': { name: 'Espresso ring top', for: 'women', tucks: 'always', bare: 'bare-shoulder', colour: ['Espresso', '#3a2620'] },
  'dice-skirt': { name: 'Dice chain skirt', for: 'women', colour: ['Washed black', '#2e2e30'] },
  'rose-runners': { name: 'Rose mesh runners', for: 'women', colour: ['Rose and cream', '#dd8098'] },
  'platform-boots': { name: 'Midnight platform boots', for: 'women', colour: ['Black', '#1b1a1b'] },
  // Drop 02
  'yard-angel-tee': { name: 'Yard angel tee', bare: 'bare-forearms', colour: ['Washed black', '#323132'] },
  'gloss-puffer': { name: 'Gloss puffer', colour: ['Black', '#1d1e25'], dye: { on: ['Puffer'], key: '#1d1e25', reach: 0.13 }, colours: { red: ['Red', '#9c2327'], royal: ['Royal', '#27479b'], forest: ['Forest', '#24563b'], silver: ['Silver', '#a9abb0'] } },
  'dusk-hoodie': { name: 'Dusk sun hoodie', bare: 'bare-forearms', thick: true, colour: ['Sand', '#ccb89a'] },
  'letterman-jacket': { name: 'Letterman jacket', colour: ['Black and cream', '#212022'] },
  'uprising-hoodie': { name: 'Uprising hoodie', bare: 'bare-forearms', thick: true, colour: ['Black', '#212022'] },
  'piped-cargos': { name: 'Piped cargos', colour: ['Black and white', '#242325'] },
  'stacked-jeans': { name: 'Stacked jeans', colour: ['Black', '#222123'], dye: {}, colours: { grey: ['Grey', '#75757a'], blue: ['Blue', '#3a4d66'] } },
  'ash-jeans': { name: 'Ash ripped jeans', colour: ['Ash brown', '#4a3f37'] },
  'ladder-jeans': { name: 'Ladder ripped jeans', colour: ['Light blue', '#6886a4'] },
  'stone-cargos': { name: 'Stone cargos', colour: ['Stone', '#b09e86'], dye: { on: ['Trousers'] }, colours: { black: DARKS.black, olive: DARKS.olive, grey: ['Grey', '#75716b'] } },
  'mono-highs': { name: 'Monochrome high tops', colour: ['Black and cream', '#212021'] },
  'white-lows': { name: 'White leather lows', colour: ['White', '#efeeec'] },
  'sand-highs': { name: 'Sand high tops', colour: ['Sand and black', '#ba9c7a'] },
  'white-courts': { name: 'Chunky courts', colour: ['White', '#efeeec'] },
  'skate-lows': { name: 'Skate lows', colour: ['Black and cream', '#242324'] },
  // Drop 03
  'field-jersey': { name: 'Field jersey', bare: 'bare-forearms', colour: ['Forest', '#224832'], dye: { key: '#224832', reach: 0.24 }, colours: { black: TEAM.black, navy: TEAM.navy, burgundy: TEAM.burgundy, pink: TEAM.pink } },
  'cobalt-trackjacket': { name: 'Track jacket, panelled', colour: ['Cobalt', '#223c9e'], dye: { key: '#223c9e', reach: 0.34 }, colours: { ...TEAM } },
  'sand-workjacket': { name: 'Canvas work jacket', colour: ['Sand', '#ac8e68'] },
  'baggy-shorts': { name: 'Baggy denim shorts', colour: ['Blue', '#3a5272'], dye: { on: ['Trousers'] }, colours: { black: ['Washed black', '#38383b'], light: ['Light wash', '#8a9fb4'] } },
  'cobalt-trackpants': { name: 'Track pants, piped', colour: ['Cobalt', '#223c9e'], dye: { key: '#223c9e', reach: 0.34 }, colours: { ...TEAM } },
  'stacked-sweats': { name: 'Stacked sweatpants', colour: ['Heather grey', '#a0a0a3'], dye: {}, colours: { ...TEAM } },
  'wheat-boots': { name: 'Wheat work boots', colour: ['Wheat', '#ba7e3a'] },
  'butterfly-tee': { name: 'Butterfly baby tee', for: 'women', tucks: 'always', bare: 'bare-forearms', colour: ['Cream', '#e4d6c0'] },
  'shearling-bomber': { name: 'Shearling bomber', for: 'women', colour: ['Brown', '#4c3024'] },
  'dice-ziphoodie': { name: 'Dice zip hoodie', for: 'women', colour: ['Lavender', '#9270b6'], dye: { on: ['ZipHoodie', 'Cords'], key: '#9270b6', reach: 0.17 }, colours: { ...TEAM } },
  'red-stitch-jeans': { name: 'Red stitch wide jeans', for: 'women', colour: ['Black', '#222125'] },
  'cream-carpenters': { name: 'Cream carpenters', for: 'women', colour: ['Cream', '#ccba9e'] },
  'velour-flares': { name: 'Velour flares', for: 'women', colour: ['Lavender', '#9270b6'], dye: { key: '#9270b6', reach: 0.17 }, colours: { ...TEAM } },
  'skull-tee': { name: 'Skull tee', bare: 'bare-forearms', colour: ['Washed black', '#343335'] },
  'moon-hoodie': { name: 'Moon hoodie', bare: 'bare-forearms', thick: true, colour: ['Plum', '#42264a'] },
  'woodland-cargos': { name: 'Woodland cargos', colour: ['Woodland', '#5c5438'] },
  'charcoal-carpenters': { name: 'Charcoal carpenters', colour: ['Charcoal', '#343233'] },
  'forest-lows': { name: 'Forest court lows', colour: ['Forest and cream', '#203e34'] },
  'cobalt-runners': { name: 'Cobalt runners', colour: ['Silver and cobalt', '#264698'] },
  'cocoa-skates': { name: 'Cocoa skate lows', colour: ['Brown', '#4a3026'] },
  'plum-highs': { name: 'Plum high tops', colour: ['Plum and black', '#4c2a58'] },
  'racing-jacket': { name: 'Racing jacket', for: 'women', colour: ['Cherry and cream', '#961824'] },
  'star-mockneck': { name: 'North star mockneck', for: 'women', tucks: 'always', bare: 'bare-shoulder', colour: ['Black', '#242325'] },
  'charm-skirt': { name: 'Charm chain skirt', for: 'women', colour: ['Light wash', '#6a88a6'] },
  'parachute-pants': { name: 'Parachute pants', for: 'women', colour: ['Camo', '#605c44'] },
  'cherry-racers': { name: 'Cherry racers', for: 'women', colour: ['Cherry and cream', '#941a26'] },
  'lace-platforms': { name: 'Blue lace platforms', for: 'women', colour: ['White and blue', '#e6e4e0'] },
  'shearling-boots': { name: 'Shearling ankle boots', for: 'women', colour: ['Chestnut', '#92562e'] },
  'lilac-runners': { name: 'Lilac runners', for: 'women', colour: ['Silver and lilac', '#b094d0'] },
  'black-combats': { name: 'Combat boots', for: 'women', colour: ['Black', '#222123'] },
  // Stixx City Police
  'patrol-cap': { name: 'Patrol cap', for: 'police', colour: ['Ivory and oxblood', '#dcd0b6'] },
  'patrol-shirt': { name: 'Patrol shirt and tie', for: 'police', tucks: 'always', bare: 'long-sleeves', colour: ['Ivory', '#d6c7aa'] },
  'patrol-trousers': { name: 'Patrol trousers', for: 'police', colour: ['Forest', '#2d3428'] },
  'patrol-belt': { name: 'Patrol duty belt', for: 'police', colour: ['Brown', '#4a2e1e'] },
  'patrol-shoes': { name: 'Patrol shoes', for: 'police', colour: ['Dark brown', '#3a2118'] },
  'tactical-shirt': { name: 'Tactical shirt', for: 'police', tucks: 'always', bare: 'bare-forearms', colour: ['Olive', '#524e34'] },
  'tactical-vest': { name: 'Plate carrier', for: 'police', colour: ['Black', '#242423'] },
  'tactical-cargos': { name: 'Tactical cargos', for: 'police', colour: ['Forest', '#303427'] },
  'tactical-belt': { name: 'Tactical duty belt', for: 'police', colour: ['Dark brown', '#32241d'] },
  'police-boots': { name: 'Service boots', for: 'police', colour: ['Brown', '#5e402c'] },
  'narcotics-jacket': { name: 'Field jacket', for: 'police', colour: ['Olive', '#4b492f'] },
  'narcotics-jeans': { name: 'Crackle wash jeans', for: 'police', colour: ['Washed black', '#2f2c2b'] },
  'narcotics-holster': { name: 'Hip holster', for: 'police', colour: ['Black', '#212021'] },
  'detective-shirt': { name: 'Detective shirt', for: 'police', tucks: 'always', bare: 'bare-chest', colour: ['Forest', '#2b3326'] },
  'detective-coat': { name: 'Leather coat', for: 'police', colour: ['Brown', '#58321f'] },
  'detective-slacks': { name: 'Pinstripe slacks', for: 'police', colour: ['Espresso', '#322925'] },
  'detective-shoes': { name: 'Detective shoes', for: 'police', colour: ['Oxblood', '#421918'] },
  'badge-chain': { name: 'Badge on a chain', for: 'police', colour: ['Gold', '#dfae3e'] },
  'badge-chain-short': { name: 'Badge on a chain, short', for: 'police', colour: ['Gold', '#dfae3e'] },
  'joker-bandana': { name: 'Hanging bandana', colour: ['Yellow', '#e29c12'], dye: { key: '#e29c12' }, colours: { red: ['Red', '#a51f24'], blue: ['Blue', '#234a9e'], black: ['Black', '#222225'] } },
}

const TUCKED = -0.017      // metres: where it touches the trousers, they win (cloth.js)
const DEEP = -0.045        // and here they win even where a woman's hips push the top out

/** What he wears in the story, and what an empty or broken save falls back to. */
export const START = Object.freeze({ top: 'mc-tee', outer: 'mc-hoodie:black', legs: 'mc-jeans:black', feet: 'mega-shoes', head: null, neck: 'cuban-silver', wrist: null, waist: null })

/** 'mc-tee:navy' -> { id, colour }. */
export const read = ref => { const [id, colour = null] = (ref || '').split(':'); return { id, colour } }
/** The main character's rack for one slot, as ids. */
export const inPlace = place => Object.keys(RACK).filter(id => ITEMS[id]?.slot === place && !RACK[id].for)
const fits = (place, ref) => { const { id, colour } = read(ref); return ITEMS[id]?.slot === place && Object.hasOwn(RACK, id) && (!colour || Object.hasOwn(RACK[id].colours || {}, colour)) }
const about = ref => RACK[read(ref).id] || {}

/**
 * Put one piece on (or take the slot off with null). Always returns a look that can be worn: if the new piece
 * does not go with something, the new piece stays and the other gives way, with a note for the player.
 */
export function put(look, place, ref) {
  if (!PLACES[place]) throw Error(`No slot "${place}"`)
  if (ref ? !fits(place, ref) : PLACES[place].must) throw Error(`"${ref}" cannot go in ${place}`)
  const next = { ...look, [place]: ref || null }, notes = []
  if (next.outer && about(next.top).thick) {
    if (place === 'outer') { notes.push(`${about(next.top).name} is too thick for under a jacket, so it’s off`); next.top = START.top }
    else { notes.push(`Too thick for under a jacket, so the ${about(next.outer).name.toLowerCase()} is off`); next.outer = null }
  }
  if (next.waist && !about(next.legs).loops) {
    if (place === 'waist') { notes.push('A bandana needs a belt, so the baggy cargos are on'); next.legs = Object.keys(RACK).find(id => RACK[id].loops) }
    else { notes.push('No belt on these, so the bandana is off'); next.waist = null }
  }
  return { look: next, notes }
}

/** A saved look made safe to wear. owned: ids the player has (leave out for everything). */
export function tidy(saved, owned) {
  const has = ref => !owned || owned.includes(read(ref).id)
  let look = { ...START }
  for (const place in PLACES) if (saved && place in saved) {
    const ref = saved[place]
    look[place] = typeof ref === 'string' && fits(place, ref) && has(ref) ? ref : PLACES[place].must ? START[place] : null
  }
  if (look.outer && about(look.top).thick) look.outer = null
  if (look.waist && !about(look.legs).loops) look.waist = null
  return look
}

/** The list Closet.change() takes: every piece, its colour, and the skin that shows. */
export function pieces(look) {
  const list = []
  for (const place in PLACES) if (look[place]) {
    const { id, colour } = read(look[place]), { colours, tucks, bare, covered, dye } = RACK[id], skin = look.outer && covered || bare
    list.push({ id, dye: colour ? { ...dye, colour: colours?.[colour]?.[1] || HOODS[colour].cloth } : null, lift: tucks === 'always' ? DEEP : tucks && about(look.legs).loops ? TUCKED : undefined })
    if (skin) list.push({ id: skin, dye: null })
  }
  return list
}

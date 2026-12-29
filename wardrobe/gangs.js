// The hoods, their colours, and who wears what. For now every gang shares one wardrobe, dyed (Keith, 2026-12-23);
// outfits of their own come later. Plain data, no drawing.
//
//   cloth   the hood's colour as fabric. Any piece that takes dye can be worn in it: 'mc-hoodie:blocks'
//   second  the colour that goes with it
//   KIT     what every gang has in its own colour
//   PEOPLE  one member: their gang, and a look for rack.js pieces(). Body: FIGURES in bodies/types.js, same id.
//           gang: null is somebody from the neighbourhood who isn't in one; `who` says who she is.
//           more: other outfits by name, with `first` naming the usual one; the page offers them as buttons.
//           ':hood' becomes their gang's colour, so a look can be moved to another gang by changing one word
export const HOODS = {
  blocks: { name: 'Blocc Boys', cloth: '#274b8f', second: '#e9e7e6' },
  angels: { name: 'Gabriel’s Angels', cloth: '#dda520', second: '#f0ece2' },
  blips: { name: 'The Blips', cloth: '#66389e', second: '#1c1a1a' },
  muds: { name: 'Mudgang', cloth: '#b8601f', second: '#5c3b28' },
  backstreet: { name: 'Back Street', cloth: '#a8242b', second: '#1c1a1a' },
}
export const KIT = { hoodies: ['mc-hoodie', 'canon-hoodie', 'yard-hoodie'], shoes: ['joker-shoes', 'carbon-runners'], bandana: ['joker-bandana'] }

const POLICE = 'Stixx City Police'
const PATROL = ['patrol-shirt', null, 'patrol-trousers', 'patrol-shoes'], TACTICAL = ['tactical-shirt', 'tactical-vest', 'tactical-cargos', 'police-boots']
const NARCOTICS = ['mc-tee', 'narcotics-jacket', 'narcotics-jeans', 'police-boots'], DETECTIVE = ['detective-shirt', 'detective-coat', 'detective-slacks', 'detective-shoes']

const wear = (top, outer, legs, feet, more = {}) => ({ top, outer, legs, feet, ...more })
export const PEOPLE = {
  tone: { name: 'Tone', gang: null, who: 'Neighbor', look: wear('mc-tee:grey', null, 'mc-jeans:black', 'mega-shoes') },
  lex: { name: 'Lex', gang: null, who: 'Neighbor', look: wear('mc-tee:black', null, 'dizzy-jeans:blue', 'canon-shoes', { neck: 'cuban-silver' }) },
  otis: { name: 'Otis', gang: null, who: 'Neighbor', look: wear('mc-tee', 'mc-hoodie:black', 'canon-cargos:olive', 'canon-shoes') },
  rico: { name: 'Rico', gang: null, who: 'Neighbor', look: wear('mc-tee:black', 'varsity-jacket', 'mc-jeans', 'ground-lows') },
  junie: { name: 'Junie', gang: null, who: 'Neighbor', look: wear('circuit-tee', null, 'cargo-shorts', 'ground-lows') },
  walt: { name: 'Walt', gang: null, who: 'Neighbor', look: wear('mc-tee', 'varsity-jacket:forest', 'mc-jeans:black', 'canon-shoes') },
  cliff: { name: 'Cliff', gang: null, who: 'Neighbor', look: wear('mc-tee:grey', null, 'painter-jeans', 'mega-shoes') },
  corey: { name: 'Corey', gang: null, who: 'Neighbor', look: wear('guard-dog-tee', null, 'cargo-shorts:black', 'carbon-runners') },
  vince: { name: 'Vince', gang: null, who: 'Neighbor', look: wear('mc-tee', 'mc-hoodie:forest', 'mc-jeans', 'ground-lows') },
  lamont: { name: 'Lamont', gang: null, who: 'Neighbor', look: wear('yard-hoodie', null, 'joker-cargos:cream', 'mega-shoes') },
  nadine: { name: 'Nadine', gang: null, who: 'Neighbor', look: wear('mc-tee', null, 'mc-jeans', 'ground-lows') },
  bianca: { name: 'Bianca', gang: null, who: 'Neighbor', look: wear('mc-tee:black', null, 'star-flares', 'rose-runners') },
  tasha: { name: 'Tasha', gang: null, who: 'Neighbor', look: wear('luck-tee', 'rose-trackjacket', 'rose-trackpants', 'rose-runners') },
  'big-riq': { name: 'Big Riq', gang: 'blocks', look: wear('mc-tee', 'mc-hoodie:hood', 'joker-cargos:black', 'mega-shoes', { neck: 'cuban-gold' }) },
  dooda: { name: 'Dooda', gang: 'blocks', look: wear('yard-hoodie:hood', null, 'mc-jeans:black', 'joker-shoes:hood') },
  'j-money': { name: 'J-Money', gang: 'blocks', look: wear('guard-dog-tee', null, 'dagger-jeans', 'carbon-runners:hood', { neck: 'tennis', wrist: 'iced-watch' }) },
  bam: { name: 'Bam', gang: 'blocks', look: wear('mc-tee:hood', null, 'cargo-shorts', 'ground-lows', { neck: 'cuban-silver' }) },
  trell: { name: 'Trell', gang: 'blocks', look: wear('mc-tee:black', 'mc-hoodie:hood', 'mc-jeans', 'canon-shoes') },
  boogie: { name: 'Boogie', gang: 'blocks', look: wear('mc-tee', 'varsity-jacket:hood', 'painter-jeans', 'joker-shoes:hood', { neck: 'tennis', wrist: 'iced-wrists' }) },
  nook: { name: 'Nook', gang: 'blocks', look: wear('mc-tee:grey', 'mc-hoodie:black', 'joker-cargos:black', 'joker-shoes:hood', { waist: 'joker-bandana:hood' }) },
  'baby-reek': { name: 'Baby Reek', gang: 'blocks', look: wear('mc-tee:black', null, 'joker-cargos:cream', 'joker-shoes:hood', { waist: 'joker-bandana:hood', neck: 'rope-gold' }) },
  'tay-savage': { name: 'Tay Savage', gang: 'blocks', look: wear('joker-tank:black', 'mc-hoodie:hood', 'dizzy-jeans:blue', 'mega-shoes', { neck: 'cuban-silver' }) },
  k3: { name: 'K3', gang: 'blocks', look: wear('yard-hoodie:black', null, 'painter-jeans', 'joker-shoes:hood') },
  mookie: { name: 'Mookie', gang: 'blocks', look: wear('canon-hoodie', null, 'canon-cargos', 'joker-shoes:hood') },
  'lil-deuce': { name: 'Lil Deuce', gang: 'blocks', look: wear('mc-tee', 'mc-hoodie', 'dizzy-jeans:blue', 'joker-shoes:hood', { neck: 'tennis' }) },
  // Gabriel's Angels
  pablo: { name: 'Pablo', gang: 'angels', look: wear('mc-tee:black', 'dizzy-jacket:hood', 'mc-jeans:black', 'ground-lows', { wrist: 'iced-watch' }) },
  loco: { name: 'Loco', gang: 'angels', look: wear('joker-tank', null, 'joker-cargos', 'joker-shoes:hood', { waist: 'joker-bandana:hood', neck: 'cuban-gold' }) },
  marisol: { name: 'Marisol', gang: 'angels', look: wear('luck-tee', 'varsity-jacket:hood', 'star-flares', 'joker-shoes:hood') },
  'ga-nico': { name: 'Nico', gang: 'angels', look: wear('mc-tee:hood', null, 'dizzy-jeans:blue', 'joker-shoes:hood', { neck: 'rope-gold' }) },
  'ga-rafa': { name: 'Rafa', gang: 'angels', look: wear('mc-tee', 'mc-hoodie:hood', 'mc-jeans:black', 'joker-shoes:hood', { waist: 'joker-bandana:hood' }) },
  'ga-beto': { name: 'Beto', gang: 'angels', look: wear('mc-tee:black', 'varsity-jacket:hood', 'joker-cargos:black', 'mega-shoes') },
  'ga-tomas': { name: 'Tomas', gang: 'angels', look: wear('mc-tee:grey', 'dizzy-jacket:hood', 'mc-jeans', 'canon-shoes') },
  // The Blips
  zaire: { name: 'Zaire', gang: 'blips', look: wear('canon-hoodie:hood', null, 'dagger-jeans', 'carbon-runners:hood') },
  'blips-keel': { name: 'Keel', gang: 'blips', look: wear('mc-tee:grey', 'mc-hoodie:hood', 'mc-jeans:black', 'joker-shoes:hood') },
  'blips-dice': { name: 'Dice', gang: 'blips', look: wear('mc-tee:black', null, 'dagger-jeans', 'carbon-runners:hood', { waist: 'joker-bandana:hood', neck: 'cuban-silver' }) },
  'blips-wood': { name: 'Wood', gang: 'blips', look: wear('mc-tee:hood', null, 'joker-cargos:black', 'mega-shoes', { wrist: 'iced-watch' }) },
  'blips-vern': { name: 'Vern', gang: 'blips', look: wear('mc-tee', 'dizzy-jacket:hood', 'mc-jeans', 'canon-shoes') },
  // Mudgang
  imani: { name: 'Imani', gang: 'muds', look: wear('joker-tank:black', null, 'joker-cargos', 'joker-shoes:hood', { waist: 'joker-bandana:hood' }) },
  'muds-rell': { name: 'Rell', gang: 'muds', look: wear('yard-hoodie:hood', null, 'dizzy-jeans:blue', 'joker-shoes:hood') },
  'muds-flick': { name: 'Flick', gang: 'muds', look: wear('mc-tee', null, 'canon-cargos', 'joker-shoes:hood', { waist: 'joker-bandana:hood', neck: 'rope-gold' }) },
  'muds-banks': { name: 'Banks', gang: 'muds', look: wear('mc-tee:black', 'mc-hoodie:hood', 'mc-jeans:black', 'mega-shoes', { wrist: 'iced-watch' }) },
  'muds-sway': { name: 'Sway', gang: 'muds', look: wear('mc-tee:black', 'varsity-jacket:hood', 'painter-jeans', 'ground-lows') },
  // Back Street
  justice: { name: 'Justice', gang: 'backstreet', look: wear('mc-tee:black', 'dizzy-jacket:hood', 'dizzy-jeans', 'joker-shoes:hood', { neck: 'cuban-silver', wrist: 'iced-watch' }) },
  panic: { name: 'Panic', gang: 'backstreet', look: wear('joker-tank:black', 'mc-hoodie:hood', 'canon-cargos', 'joker-shoes:hood', { neck: 'cuban-gold' }) },
  'lil-vell': { name: 'Lil Vell', gang: 'backstreet', look: wear('yard-hoodie:hood', null, 'mc-jeans:black', 'joker-shoes:hood') },
  peso: { name: 'Peso', gang: 'backstreet', look: wear('mc-tee', 'varsity-jacket:hood', 'dagger-jeans', 'carbon-runners:hood', { neck: 'tennis' }) },
  'deuce-nine': { name: 'Deuce Nine', gang: 'backstreet', look: wear('mc-tee', null, 'mc-jeans:black', 'joker-shoes:hood', { waist: 'joker-bandana:hood', neck: 'cuban-silver' }) },
  marty: { name: 'Marty', gang: 'backstreet', look: wear('mc-tee:hood', null, 'joker-cargos:black', 'ground-lows', { neck: 'cuban-gold', wrist: 'iced-watch' }) },
  junebug: { name: 'Junebug', gang: 'backstreet', look: wear('mc-tee:black', 'mc-hoodie:hood', 'mc-jeans', 'mega-shoes') },
  scoot: { name: 'Scoot', gang: 'backstreet', look: wear('mc-tee:black', 'dizzy-jacket:hood', 'canon-cargos', 'canon-shoes', { neck: 'rope-gold' }) },
  'big-ro': { name: 'Big Ro', gang: 'backstreet', look: wear('mc-tee:black', 'varsity-jacket:hood', 'mc-jeans:black', 'mega-shoes', { wrist: 'iced-watch' }) },
  catfish: { name: 'Catfish', gang: 'backstreet', look: wear('mc-tee:grey', 'mc-hoodie:hood', 'canon-cargos:olive', 'canon-shoes') },
  // not in a gang
  sy: { name: 'Sy', gang: null, who: 'Mega’s girlfriend', look: wear('luck-tee', 'rose-trackjacket', 'rose-trackpants', 'rose-runners', { neck: 'tennis' }),
    more: { 'Night out': wear('ring-top', null, 'dice-skirt', 'platform-boots') }, first: 'Rose set' },
  keisha: { name: 'Keisha', gang: null, who: 'Reservoir', look: wear('luck-tee', 'thorn-hoodie', 'star-flares', 'ground-lows') },
  'tre-court': { name: 'Tre', gang: null, who: 'The Court', look: wear('mc-tee:grey', null, 'cargo-shorts:black', 'ground-lows') },
  smoke: { name: 'Smoke', gang: null, who: 'Back Street Liquor', look: wear('mc-tee:grey', 'mc-hoodie:black', 'canon-cargos:olive', 'canon-shoes') },
  nique: { name: 'Nique', gang: null, who: 'The Lot', look: wear('luck-tee', 'varsity-jacket:forest', 'star-flares', 'ground-lows') },
  'dre-towers': { name: 'Dre', gang: null, who: 'The Towers', look: wear('mc-tee', 'mc-hoodie', 'mc-jeans', 'mega-shoes') },
  // Stixx City Police: one uniform per job, several officers in each
  'police-patrol': { name: 'Carter', gang: null, who: POLICE, look: wear(...PATROL, { waist: 'patrol-belt', head: 'patrol-cap' }) },
  'police-patrol-2': { name: 'Reyes', gang: null, who: POLICE, look: wear(...PATROL, { waist: 'patrol-belt', head: 'patrol-cap' }) },
  'police-patrol-3': { name: 'Novak', gang: null, who: POLICE, look: wear(...PATROL, { waist: 'patrol-belt' }) },
  'police-patrol-4': { name: 'Okafor', gang: null, who: POLICE, look: wear(...PATROL, { waist: 'patrol-belt' }) },
  'police-tactical': { name: 'Bishop', gang: null, who: POLICE, look: wear(...TACTICAL, { waist: 'tactical-belt' }) },
  'police-tactical-2': { name: 'Kerr', gang: null, who: POLICE, look: wear(...TACTICAL, { waist: 'tactical-belt' }) },
  'police-narcotics': { name: 'Vega', gang: null, who: POLICE, look: wear(...NARCOTICS, { waist: 'narcotics-holster', neck: 'badge-chain' }) },
  'police-narcotics-2': { name: 'Tibbs', gang: null, who: POLICE, look: wear(...NARCOTICS, { waist: 'narcotics-holster', neck: 'badge-chain' }) },
  'police-detective': { name: 'Santos', gang: null, who: POLICE, look: wear(...DETECTIVE, { neck: 'badge-chain-short' }) },
  'police-detective-2': { name: 'Whitlock', gang: null, who: POLICE, look: wear(...DETECTIVE, { neck: 'badge-chain-short' }) },
}

/** A member's look in their hood's colour, ready for pieces() in rack.js. */
export function lookOf(id, gang = PEOPLE[id].gang, outfit = null) {
  return Object.fromEntries(Object.entries(PEOPLE[id].more?.[outfit] || PEOPLE[id].look).map(([slot, ref]) => [slot, ref && ref.replace(':hood', ':' + gang)]))
}

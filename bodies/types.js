// The Black House body types: one row per body. This table is the source of truth (page, build script
// and library all read it). Every type is Astra's A01 body reshaped, on the same 68 joints, names,
// order and rest rotations, so any animation made for A01 plays on all of them (see fit.js).
//
//   base       which finished shape it starts from: A01 (athletic man), F01 (woman), H01 (heavy man)
//   height     standing height in metres; the body is drawn at height / 1.834
//   shoulder   metres each shoulder joint moves out (+) or in (-)
//   hip        metres each hip joint moves out or in
//   girth      thickness of each limb part (1 = as the base)
//   torso      [height on the A01 body, width factor, depth factor], blended smoothly between rows
//   belly      metres the stomach comes forward; bellyY = its height
//   neck, head thickness and size factors
//   female     changes to the F01 shaping (tools/female/shape.mjs SHAPE)
//   stoop      0..1, rounded upper back with the head carried forward (posture, not shape)
//   arms       degrees the arms hang further out, to clear a wider body
//   build      men: { slope, chest, collar }, how much of the sloped shoulders, chest and collarbones (shape.js builder)
//   wear       clothes colours on the review page
export const A01_HEIGHT = 1.834

const limbs = (upperArm, forearm, hand, thigh, shin) => ({ upperArm, forearm, twist: (forearm + hand) / 2, hand, thigh, shin })
// H01's own frame (character/3/profile.js): wider shoulders and hips
const H01 = { base: 'H01', shoulder: 0.032, hip: 0.016 }

export const TYPES = [
  { id: 'male-athletic', code: 'A01', label: 'Athletic', sex: 'male', base: 'A01', build: { slope: 1, chest: 1, collar: 1 }, height: 1.834, wear: ['#ffffff', '#ffffff', '#ffffff'] },
  { id: 'male-average', label: 'Average', sex: 'male', base: 'A01', build: { slope: 0.8, chest: 0.45, collar: 0.5 }, height: 1.77, shoulder: -0.008, hip: 0.002,
    girth: limbs(0.92, 0.94, 0.97, 0.97, 0.95),
    torso: [[0.86, 1.03, 1.03], [1.0, 1.15, 1.08], [1.1, 1.19, 1.1], [1.3, 1.0, 1.0]], belly: 0.045, neck: 0.94, arms: 1.5,
    wear: ['#7f93ad', '#c9d2dc', '#9aa7bd'] },
  { id: 'male-lean', label: 'Skinny', sex: 'male', base: 'A01', build: { slope: 0.7, chest: 0.35, collar: 1.1 }, height: 1.84, shoulder: -0.026, hip: -0.014,
    girth: limbs(0.6, 0.68, 0.9, 0.62, 0.66),
    torso: [[0.86, 0.82, 0.78], [1.0, 0.77, 0.76], [1.1, 0.74, 0.74], [1.3, 0.76, 0.74]], neck: 0.74, arms: -2.5,
    wear: ['#a8483c', '#e6ded0', '#5d6370'] },
  { id: 'male-young', label: 'Young', sex: 'male', base: 'A01', build: { slope: 0.7, chest: 0.4, collar: 0.8 }, height: 1.68, shoulder: -0.034, hip: -0.012,
    girth: limbs(0.72, 0.79, 0.93, 0.76, 0.78),
    torso: [[0.86, 0.9, 0.88], [1.0, 0.91, 0.9], [1.1, 0.92, 0.88], [1.3, 0.84, 0.84]], neck: 0.76, head: 1.08, arms: -2,
    wear: ['#e0b04a', '#f2efe6', '#8fa3c4'] },
  { id: 'male-short', label: 'Short', sex: 'male', base: 'A01', build: { slope: 1, chest: 1, collar: 0.7 }, height: 1.58, shoulder: 0.012, hip: 0.008,
    girth: limbs(1.22, 1.2, 1.08, 1.24, 1.2),
    torso: [[0.86, 1.16, 1.14], [1.0, 1.27, 1.17], [1.1, 1.3, 1.17], [1.3, 1.12, 1.12]], belly: 0.03, neck: 1.06, head: 1.13, arms: 4,
    wear: ['#4d7a57', '#d8d3c2', '#6d6a64'] },
  { id: 'male-heavy', code: 'H01', label: 'Heavy', sex: 'male', ...H01, build: { slope: 0.8, chest: 0.4, collar: 0.25 }, height: 1.834, arms: 5, stout: true, wear: ['#6b5a4c', '#d9d9d9', '#77777d'] },
  { id: 'male-older', label: 'Older', sex: 'male', base: 'A01', build: { slope: 1, chest: 0.3, collar: 0.9 }, height: 1.72, shoulder: -0.016, hip: 0,
    girth: limbs(0.8, 0.87, 0.98, 0.84, 0.86),
    torso: [[0.86, 0.97, 0.9], [1.0, 1.07, 1.0], [1.1, 1.08, 1.02], [1.3, 0.92, 0.95]], belly: 0.038, bellyY: 1.05, neck: 0.88, head: 1.02, stoop: 0.8, arms: 1,
    wear: ['#8a8f7a', '#cfc9b8', '#8b7f70'] },
  { id: 'male-older-heavy', label: 'Older heavy', sex: 'male', ...H01, build: { slope: 0.9, chest: 0.3, collar: 0.25 }, height: 1.73,
    girth: limbs(0.88, 0.92, 1, 0.9, 0.9), neck: 0.95, stoop: 0.65, arms: 5, stout: true,
    wear: ['#39506e', '#b9c3cf', '#565b66'] },
  { id: 'female-average', code: 'F01', label: 'Average', sex: 'female', base: 'F01', height: 1.71, shoulder: -0.02, arms: 1,
    wear: ['#d98f9a', '#f4e6e4', '#a9b8d0'] },
  { id: 'female-young', label: 'Young', sex: 'female', base: 'F01', height: 1.63, shoulder: -0.028, hip: -0.006,
    girth: limbs(0.86, 0.9, 0.95, 0.86, 0.88),
    torso: [[0.86, 0.92, 0.9], [1.0, 0.92, 0.9], [1.1, 0.95, 0.9], [1.3, 0.9, 0.88]], head: 1.05, neck: 0.95, female: { breast: 0.044, hips: 0.09 },
    wear: ['#9c86c9', '#efe9f6', '#c5cfe2'] },
  { id: 'female-short', label: 'Short, curvy', sex: 'female', base: 'F01', height: 1.55, shoulder: -0.02, hip: 0.006,
    girth: limbs(1.06, 1.04, 1, 1.13, 1.08),
    torso: [[0.86, 1.1, 1.12], [1.0, 1.06, 1.06], [1.1, 0.98, 1], [1.3, 1.01, 1.02]], head: 1.07, female: { hips: 0.2, seat: 0.022, breast: 0.074 }, arms: 3,
    wear: ['#2f8f8b', '#e2f0ee', '#5b6478'] },
  { id: 'female-heavy', label: 'Heavy', sex: 'female', base: 'F01', height: 1.66, shoulder: 0.008, hip: 0.018,
    girth: limbs(1.42, 1.22, 1.06, 1.34, 1.24),
    torso: [[0.86, 1.22, 1.24], [1.0, 1.36, 1.3], [1.1, 1.42, 1.3], [1.3, 1.2, 1.22]], belly: 0.05, bellyY: 1.04, neck: 1.22, head: 1.03,
    female: { breast: 0.084, seat: 0.02 }, arms: 7, stout: true, wear: ['#b5557c', '#f0dfe6', '#4f5870'] },
  { id: 'female-older', label: 'Older', sex: 'female', base: 'F01', height: 1.59, shoulder: -0.022, hip: 0.004,
    girth: limbs(1.04, 0.98, 1, 0.98, 0.94),
    torso: [[0.86, 1.06, 1.04], [1.0, 1.2, 1.1], [1.1, 1.24, 1.12], [1.3, 1.06, 1.06]], belly: 0.03, bellyY: 1.05, head: 1.03,
    female: { breast: 0.056 }, stoop: 0.85, arms: 3, wear: ['#7c8f6a', '#ece6d3', '#8d8791'] },
].map(t => ({ shoulder: 0, hip: 0, arms: 0, stoop: 0, ...t, scale: t.height / A01_HEIGHT }))

// Named characters whose proportions are their own: a type, with changes. typeOf('joker') works like any type.
export const FIGURES = {
  // Keith, 2026-12-23: head and neck too small for the body
  joker: { type: 'male-athletic', neck: 1.03, girth: limbs(0.93, 0.95, 1, 1, 1) },
  // sixties, solid build; his neck is his own, so the older bodies' thin one is left out
  mrlewis: { type: 'male-average', height: 1.78, neck: 1.1, build: { slope: 1, chest: 0.4, collar: 0.6 } },
  // The Blocc Boys (gang/). Scanned necks and heads are their own size already, so the types' changes to them are undone
  'big-riq': { type: 'male-heavy', height: 1.85 },
  dooda: { type: 'male-lean', height: 1.75, neck: 0.95 },
  'j-money': { type: 'male-athletic', height: 1.78, neck: 1 },
  bam: { type: 'male-athletic', height: 1.8, neck: 1.05 },
  trell: { type: 'male-average', height: 1.82, neck: 1 },
  boogie: { type: 'male-lean', height: 1.8, neck: 0.95 },
  nook: { type: 'male-young', height: 1.76, neck: 0.95, head: 1 },
  'baby-reek': { type: 'male-young', height: 1.72, neck: 0.95, head: 1 },
  'tay-savage': { type: 'male-athletic', height: 1.77, neck: 1 },
  k3: { type: 'male-lean', height: 1.78, neck: 0.95 },
// Gabriel's Angels
  pablo: { type: 'male-average', height: 1.8, neck: 1 },
  loco: { type: 'male-athletic', height: 1.8, shoulder: 0.008, neck: 1.08, belly: 0.03, torso: [[0.86, 1.06, 1.05], [1.0, 1.12, 1.08], [1.1, 1.12, 1.08], [1.3, 1.06, 1.05]], girth: limbs(1.14, 1.1, 1.04, 1.08, 1.05) },
  // shaped from Keith's side and back reference for women
  marisol: { type: 'female-average', height: 1.68, shoulder: -0.05, hip: 0.002, arms: -2, girth: limbs(1.1, 1, 0.97, 1.06, 1.18), torso: [[0.86, 1.03, 1.02], [1.0, 1.0, 1.0], [1.1, 0.91, 0.96], [1.3, 0.89, 0.93]], build: { slope: 0.3, chest: 0, collar: 0.6 }, female: { head: 1.04, neck: 0.95 } },
  'ga-nico': { type: 'male-lean', height: 1.79, neck: 0.97 },
  'ga-rafa': { type: 'male-athletic', height: 1.78, neck: 1 },
  'ga-beto': { type: 'male-heavy', height: 1.79 },
  'ga-tomas': { type: 'male-average', height: 1.76, neck: 1.03 },
  // The Blips, Mudgang
  tone: { type: 'male-heavy', height: 1.83 },
  lex: { type: 'male-lean', height: 1.86, neck: 0.95 },
  otis: { type: 'male-older', height: 1.74, neck: 1 },
  rico: { type: 'male-athletic', height: 1.79, neck: 1.05 },
  junie: { type: 'male-young', height: 1.7, neck: 0.95, head: 1 },
  walt: { type: 'male-older', height: 1.77, neck: 1.02 },
  cliff: { type: 'male-heavy', height: 1.75 },
  corey: { type: 'male-young', height: 1.77 },
  vince: { type: 'male-average', height: 1.84, neck: 1.03 },
  lamont: { type: 'male-average', height: 1.82, neck: 1.05 },
  nadine: { type: 'female-average', height: 1.66, shoulder: -0.046, hip: 0.003, arms: -2, girth: limbs(1.12, 1.04, 0.98, 1.08, 1.18), torso: [[0.86, 1.04, 1.03], [1.0, 1.02, 1.02], [1.1, 0.95, 0.98], [1.3, 0.91, 0.95]], build: { slope: 0.3, chest: 0, collar: 0.6 }, female: { head: 1.03, neck: 1.06 } },
  bianca: { type: 'female-average', height: 1.72, shoulder: -0.05, hip: 0.002, arms: -2, girth: limbs(1.1, 1, 0.97, 1.06, 1.18), torso: [[0.86, 1.03, 1.02], [1.0, 1.0, 1.0], [1.1, 0.91, 0.96], [1.3, 0.89, 0.93]], build: { slope: 0.3, chest: 0, collar: 0.6 }, female: { head: 1.04, neck: 0.95 } },
  tasha: { type: 'female-young', height: 1.69, shoulder: -0.05, arms: -3, head: 1.03, neck: 1, girth: limbs(0.82, 0.88, 0.93, 0.9, 0.9), build: { slope: 0.35, chest: 0, collar: 0.6 }, female: { head: 1, neck: 0.94, breast: 0.046, hips: 0.11 } },
  zaire: { type: 'male-lean', height: 1.83, neck: 1 },
  'blips-keel': { type: 'male-athletic', height: 1.8, neck: 1.05 },
  'blips-dice': { type: 'male-lean', height: 1.82, neck: 0.97 },
  'blips-wood': { type: 'male-heavy', height: 1.85 },
  'blips-vern': { type: 'male-average', height: 1.8, neck: 1 },
  'muds-rell': { type: 'male-lean', height: 1.78, neck: 0.97 },
  'muds-flick': { type: 'male-athletic', height: 1.79, neck: 1 },
  'muds-banks': { type: 'male-heavy', height: 1.84 },
  'muds-sway': { type: 'male-athletic', height: 1.86, neck: 1 },
  imani: { type: 'female-average', height: 1.67, shoulder: -0.046, hip: 0.003, arms: -2, girth: limbs(1.12, 1.04, 0.98, 1.08, 1.18), torso: [[0.86, 1.04, 1.03], [1.0, 1.02, 1.02], [1.1, 0.95, 0.98], [1.3, 0.91, 0.95]], build: { slope: 0.3, chest: 0, collar: 0.6 }, female: { head: 1.03, neck: 0.97 } },
  // Back Street
  justice: { type: 'male-athletic', height: 1.85, neck: 1.05 },
  mookie: { type: 'male-athletic', height: 1.8, neck: 1.02 },
  'lil-deuce': { type: 'male-athletic', height: 1.76, neck: 1 },
  panic: { type: 'male-athletic', height: 1.83, neck: 1.03 },
  'lil-vell': { type: 'male-young', height: 1.77, neck: 1, head: 1 },
  peso: { type: 'male-lean', height: 1.81, neck: 0.97 },
  'deuce-nine': { type: 'male-lean', height: 1.85, neck: 0.97 },
  marty: { type: 'male-athletic', height: 1.8, neck: 1.05 },
  junebug: { type: 'male-heavy', height: 1.78 },
  scoot: { type: 'male-athletic', height: 1.86, neck: 1 },
  'big-ro': { type: 'male-heavy', height: 1.88 },
  catfish: { type: 'male-older', height: 1.79, neck: 1 },
  // Not in a gang
  sy: { type: 'female-average', height: 1.7, shoulder: -0.054, hip: 0.004, arms: -2, girth: limbs(0.96, 0.96, 0.95, 1.04, 1), torso: [[0.86, 1.05, 1.03], [1.0, 1.03, 1.02], [1.1, 0.95, 0.96], [1.3, 0.88, 0.93]], build: { slope: 0.3, chest: 0, collar: 0.6 }, female: { head: 1.07, neck: 0.95 } },
  nique: { type: 'female-average', height: 1.69, shoulder: -0.046, hip: 0.003, arms: -2, girth: limbs(1.12, 1.04, 0.98, 1.08, 1.18), torso: [[0.86, 1.04, 1.03], [1.0, 1.02, 1.02], [1.1, 0.95, 0.98], [1.3, 0.91, 0.95]], build: { slope: 0.3, chest: 0, collar: 0.6 }, female: { head: 1.03, neck: 1.06 } },
  'tre-court': { type: 'male-lean', height: 1.86, neck: 1 },
  smoke: { type: 'male-short', neck: 1.05 },
  'dre-towers': { type: 'male-athletic', height: 1.79, neck: 1 },
  // Stixx City Police: a trim patrolman, a big man for tactical, an ordinary one for narcotics, and a woman for detective
  'police-patrol': { type: 'male-athletic', height: 1.83, girth: limbs(0.95, 0.97, 1, 1, 1) },
  'police-tactical': { type: 'male-athletic', height: 1.86, shoulder: 0.006, torso: [[0.86, 1.03, 1.03], [1.0, 1.05, 1.04], [1.1, 1.05, 1.04], [1.3, 1.05, 1.05]], girth: limbs(1.13, 1.09, 1.03, 1.06, 1.04) },
  'police-narcotics': { type: 'male-average', height: 1.78 },
  'police-detective': { type: 'female-average', height: 1.71, shoulder: -0.046, hip: 0.003, arms: -2, girth: limbs(1.12, 1.04, 0.98, 1.08, 1.18), torso: [[0.86, 1.04, 1.03], [1.0, 1.02, 1.02], [1.1, 0.95, 0.98], [1.3, 0.91, 0.95]], build: { slope: 0.3, chest: 0, collar: 0.6 }, female: { head: 1.06, neck: 1 } },
  'police-patrol-2': { type: 'female-average', height: 1.68, shoulder: -0.046, hip: 0.003, arms: -2, girth: limbs(1.12, 1.04, 0.98, 1.08, 1.18), torso: [[0.86, 1.04, 1.03], [1.0, 1.02, 1.02], [1.1, 0.95, 0.98], [1.3, 0.91, 0.95]], build: { slope: 0.3, chest: 0, collar: 0.6 }, female: { head: 1.06, neck: 1 } },
  'police-patrol-3': { type: 'male-average', height: 1.79 },
  'police-patrol-4': { type: 'female-average', height: 1.73, shoulder: -0.04, hip: 0.004, arms: -2, girth: limbs(1.2, 1.12, 1.04, 1.12, 1.2), torso: [[0.86, 1.07, 1.06], [1.0, 1.06, 1.06], [1.1, 1.0, 1.03], [1.3, 0.94, 0.97]], build: { slope: 0.3, chest: 0, collar: 0.6 }, female: { head: 1.06, neck: 1 } },
  'police-tactical-2': { type: 'male-athletic', height: 1.8, torso: [[0.86, 1.02, 1.02], [1.0, 1.03, 1.03], [1.1, 1.03, 1.03], [1.3, 1.03, 1.03]], girth: limbs(1.07, 1.05, 1.02, 1.04, 1.03) },
  'police-narcotics-2': { type: 'male-average', height: 1.84, girth: limbs(0.94, 0.95, 1, 0.97, 1) },
  'police-detective-2': { type: 'male-average', height: 1.8, torso: [[0.86, 1.07, 1.08], [1.0, 1.1, 1.12], [1.1, 1.09, 1.1], [1.3, 1.06, 1.06]], girth: limbs(1.12, 1.08, 1.03, 1.06, 1.04) },
  keisha: { type: 'female-young', height: 1.65, shoulder: -0.05, arms: -3, head: 1.03, neck: 1, girth: limbs(0.82, 0.88, 0.93, 0.9, 0.9), build: { slope: 0.35, chest: 0, collar: 0.6 }, female: { head: 1, neck: 0.94, breast: 0.046, hips: 0.11 } },
}

export const typeOf = id => {
  if (FIGURES[id]) { const { type, ...own } = FIGURES[id]; return { ...typeOf(type), code: undefined, ...own, id } }
  const t = TYPES.find(t => t.id === id || (t.code && t.code === id))
  if (!t) throw Error(`No body type "${id}". Known: ${TYPES.map(t => t.id).join(', ')}`)
  return t
}

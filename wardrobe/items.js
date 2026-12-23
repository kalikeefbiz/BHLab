// Everything a character can wear, and who wears what. Each piece is its own GLB (or is made in code),
// put on when the page opens, so it can come off again and a new head never touches it.
//
//   slot   ink, legs, feet, top, waist, outer, face, head, wrist, neck: one piece per slot, put on in this order
//   file   wardrobe/<file>: skinned meshes on Astra's 68 joints, fitted to `body` (A01 unless it says H01)
//   make   instead of file: the name of a maker in makers.js, with its `spec`. Made pieces fit any body by themselves
//   closed an outer piece worn shut: chains lie over it instead of inside it
//   skin   true: bare skin in neutral grey, tinted to the wearer's own hands and neck when it goes on
//   toggle labels for the page's layer button, [on, off]
//   own    instead of file: base meshes that are this piece, for a wearer who changes clothes (Closet { swap: true })
//   hides  base meshes this piece replaces: 'Hoodie', or one part of a mesh as 'Base/thread' (mesh/material)
export const SLOTS = ['ink', 'legs', 'feet', 'top', 'waist', 'outer', 'face', 'head', 'wrist', 'neck']

export const ITEMS = {
  // The main character's own clothes, part of his model. What a player can choose from is in rack.js
  'mc-tee': { slot: 'top', own: ['Crewneck'] },
  'mc-hoodie': { slot: 'outer', own: ['Hoodie'] },
  'mc-jeans': { slot: 'legs', own: ['Denim'] },
  'mc-lows': { slot: 'feet', own: ['LowTops'] },
  'bare-arms': { slot: 'ink', file: 'bare-arms.glb', body: 'A01', skin: true },
  'bare-chest': { slot: 'ink', file: 'bare-chest.glb', body: 'A01', skin: true },
  'bare-forearms': { slot: 'ink', own: ['Base/tee'] },
  // Mega (Hood-Hero-Lab art/source/hood-hero/mega-*.jpeg)
  'mega-cargos': { slot: 'legs', file: 'mega-cargos.glb', hides: ['Denim'] },
  'mega-jacket': { slot: 'outer', file: 'mega-jacket.glb', hides: ['Hoodie', 'Chain'], toggle: ['Jacket', 'Tee'] },
  'mega-cap': { slot: 'head', make: 'cap', spec: { print: 'mega-cap' } },
  'iced-watch': { slot: 'wrist', make: 'watch', spec: { side: 'left', width: 0.017, face: 0.021 } },
  // Chains. Anyone can wear any of them. width and drop in metres; pendant.shape is a file in wardrobe/pendants
  'mega-chain': { slot: 'neck', label: 'Mega', make: 'chain', spec: { link: 'cuban', width: 0.030, drop: 0.095, iced: true, pendant: { shape: 'mega', width: 0.20, depth: 0.022 } } },
  'cuban-iced': { slot: 'neck', label: 'Iced Cuban', make: 'chain', spec: { link: 'cuban', width: 0.018, drop: 0.07, iced: true } },
  'cuban-gold': { slot: 'neck', label: 'Gold Cuban', make: 'chain', spec: { link: 'cuban', width: 0.014, drop: 0.09 } },
  'rope-gold': { slot: 'neck', label: 'Gold rope', make: 'chain', spec: { link: 'rope', width: 0.008, drop: 0.13 } },
  'tennis': { slot: 'neck', label: 'Tennis', make: 'chain', spec: { link: 'tennis', width: 0.0062, drop: 0.05, iced: true, metal: 'white' } },
  'cuban-silver': { slot: 'neck', label: 'Thin silver', make: 'chain', spec: { link: 'cuban', width: 0.0068, drop: 0.055, lift: 0.0055, metal: '#a4a8ae' } },
  'joker-chain': { slot: 'neck', label: 'Joker', make: 'chain', spec: { link: 'cuban', width: 0.0105, drop: 0.11, pendant: { shape: 'crest', width: 0.030, depth: 0.005 } } },
  // make: 'set' wears several made pieces as one: layered chains, or something on each wrist
  'dizzy-chains': { slot: 'neck', label: 'Dizzy', make: 'set', spec: [
    ['chain', { link: 'cuban', width: 0.0068, drop: 0.05, lift: 0.0055 }],
    ['chain', { link: 'cuban', width: 0.0068, drop: 0.085, lift: 0.006 }],
    ['chain', { link: 'cuban', width: 0.0085, drop: 0.125, lift: 0.0065, pendant: { shape: 'medal', width: 0.030, depth: 0.005 } }]] },
  'iced-wrists': { slot: 'wrist', make: 'set', spec: [['watch', { side: 'left', width: 0.015, face: 0.018 }], ['watch', { side: 'right', width: 0.013 }]] },
  // Joker (built by tools/wardrobe/pieces.py, as are the next two)
  'joker-skin': { slot: 'ink', file: 'joker-skin.glb', body: 'A01', skin: true, hides: ['Base'] },
  'joker-cargos': { slot: 'legs', file: 'joker-cargos.glb', body: 'A01', hides: ['Denim'] },
  'joker-shoes': { slot: 'feet', file: 'joker-shoes.glb', body: 'A01', hides: ['LowTops'] },
  'joker-tank': { slot: 'top', file: 'joker-tank.glb', body: 'A01', hides: ['Hoodie', 'Crewneck', 'Chain'] },
  'joker-bandana': { slot: 'waist', file: 'joker-bandana.glb', body: 'A01' },
  // Joker's second outfit, cut and draped as cloth (tools/wardrobe/joker_fresh.py). On trial beside the first
  'joker2-cargos': { slot: 'legs', file: 'joker2-cargos.glb', body: 'A01', hides: ['Denim'] },
  'joker2-shoes': { slot: 'feet', file: 'joker2-shoes.glb', body: 'A01', hides: ['LowTops'] },
  'joker2-tank': { slot: 'top', file: 'joker2-tank.glb', body: 'A01', hides: ['Hoodie', 'Crewneck', 'Chain'] },
  'joker2-bandana': { slot: 'waist', file: 'joker2-bandana.glb', body: 'A01' },
  // Dizzy
  'dizzy-jeans': { slot: 'legs', file: 'dizzy-jeans.glb', body: 'A01', hides: ['Denim'] },
  'dizzy-shoes': { slot: 'feet', file: 'dizzy-shoes.glb', body: 'A01', hides: ['LowTops'] },
  'dizzy-tee': { slot: 'top', file: 'dizzy-tee.glb', body: 'A01', hides: ['Crewneck'] },
  'dizzy-jacket': { slot: 'outer', file: 'dizzy-jacket.glb', body: 'A01', hides: ['Hoodie'], toggle: ['Jacket', 'Tee'] },
  // Baby Canon
  'canon-arms': { slot: 'ink', file: 'canon-arms.glb', body: 'A01', skin: true, hides: ['Base/tee'] },
  'canon-cargos': { slot: 'legs', file: 'canon-cargos.glb', body: 'A01', hides: ['Denim'] },
  'canon-shoes': { slot: 'feet', file: 'canon-shoes.glb', body: 'A01', hides: ['LowTops'] },
  'canon-hoodie': { slot: 'top', file: 'canon-hoodie.glb', body: 'A01', hides: ['Hoodie', 'Crewneck', 'Chain'] },
}

// page model name (<meta name="model">) -> pieces. A character who is not listed keeps the base clothes.
export const OUTFITS = {
  mega: ['mega-cargos', 'mega-jacket', 'mega-cap', 'iced-watch', 'mega-chain'],
  joker: ['joker-skin', 'joker-cargos', 'joker-shoes', 'joker-tank', 'joker-bandana', 'iced-wrists', 'joker-chain'],
  joker2: ['joker-skin', 'joker2-cargos', 'joker2-shoes', 'joker2-tank', 'joker2-bandana', 'iced-wrists', 'joker-chain'],
  dizzy: ['dizzy-jeans', 'dizzy-shoes', 'dizzy-tee', 'dizzy-jacket', 'dizzy-chains'],
  babycanon: ['canon-arms', 'canon-cargos', 'canon-shoes', 'canon-hoodie', 'iced-wrists'],
}

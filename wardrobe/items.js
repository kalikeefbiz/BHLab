// Everything a character can wear, and who wears what. Each piece is its own GLB (or is made in code),
// put on when the page opens, so it can come off again and a new head never touches it.
//
//   slot   ink, legs, feet, top, waist, outer, face, wrist, neck: one piece per slot, put on in this order
//   file   wardrobe/<file>: skinned meshes on Astra's 68 joints, fitted to `body` (A01 unless it says H01)
//   make   instead of file: the name of a maker in wear.js MAKERS, with its `spec`
//   skin   true: bare skin in neutral grey, tinted to the wearer's own hands and neck when it goes on
//   toggle labels for the page's layer button, [on, off]
//   hides  base meshes this piece replaces: 'Hoodie', or one part of a mesh as 'Base/thread' (mesh/material)
export const SLOTS = ['ink', 'legs', 'feet', 'top', 'waist', 'outer', 'face', 'wrist', 'neck']

export const ITEMS = {
  // Joker (built by tools/wardrobe/pieces.py, as are the next two)
  'joker-skin': { slot: 'ink', file: 'joker-skin.glb', body: 'A01', skin: true, hides: ['Base'] },
  'joker-cargos': { slot: 'legs', file: 'joker-cargos.glb', body: 'A01', hides: ['Denim'] },
  'joker-shoes': { slot: 'feet', file: 'joker-shoes.glb', body: 'A01', hides: ['LowTops'] },
  'joker-tank': { slot: 'top', file: 'joker-tank.glb', body: 'A01', hides: ['Hoodie', 'Crewneck', 'Chain'] },
  'joker-bandana': { slot: 'waist', file: 'joker-bandana.glb', body: 'A01' },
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
  joker: ['joker-skin', 'joker-cargos', 'joker-shoes', 'joker-tank', 'joker-bandana'],
  dizzy: ['dizzy-jeans', 'dizzy-shoes', 'dizzy-tee', 'dizzy-jacket'],
  babycanon: ['canon-arms', 'canon-cargos', 'canon-shoes', 'canon-hoodie'],
}

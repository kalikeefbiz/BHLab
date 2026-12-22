// Everything a character can wear, and who wears what. Each piece is its own GLB (or is made in code),
// put on when the page opens, so it can come off again and a new head never touches it.
//
//   slot   ink, legs, feet, top, waist, outer, face, wrist, neck: one piece per slot, put on in this order
//   file   wardrobe/<file>: skinned meshes on Astra's 68 joints, fitted to `body` (A01 unless it says H01)
//   make   instead of file: the name of a maker in wear.js MAKERS, with its `spec`
//   hides  base meshes this piece replaces: 'Hoodie', or one part of a mesh as 'Base/thread' (mesh/material)
export const SLOTS = ['ink', 'legs', 'feet', 'top', 'waist', 'outer', 'face', 'wrist', 'neck']

export const ITEMS = {
}

// page model name (<meta name="model">) -> pieces. A character who is not listed keeps the base clothes.
export const OUTFITS = {
}

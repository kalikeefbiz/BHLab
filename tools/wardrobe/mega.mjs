// Mega's jacket and cap; his trousers and sneakers are in outfits.py (Hood-Hero-Lab art/source/hood-hero/mega-*.jpeg). Run from the repo root:
//   npm install --prefix tools/wardrobe && python3 tools/wardrobe/mega_cloth.py && node tools/wardrobe/mega.mjs
// Everything is cut on the athletic A01 body; wardrobe/fit.js puts it on the wearer's own.
import { write } from './garment.mjs'
import { jacket } from './jacket.mjs'

const out = f => new URL('../../wardrobe/' + f, import.meta.url).pathname, art = f => new URL('./cloth/' + f, import.meta.url).pathname
await write(out('mega-jacket.glb'), await jacket({ open: [[0.93, 0.080], [1.10, 0.092], [1.32, 0.088], [1.45, 0.076]] }), {
  cloth: { image: art('mega-jacket.jpg'), normal: art('mega-jacket-n.jpg'), roughness: 0.6 },
  zip: { image: art('mega-jacket.jpg'), roughness: 0.4 },
})

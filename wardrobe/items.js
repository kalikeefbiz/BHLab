// Everything a character can wear, and who wears what. Each piece is its own GLB (or is made in code),
// put on when the page opens, so it can come off again and a new head never touches it.
//
//   slot   ink, legs, feet, top, waist, outer, face, head, wrist, neck: one piece per slot, put on in this order
//   file   wardrobe/<file>: skinned meshes on Astra's 68 joints, fitted to `body` (A01 unless it says H01)
//   make   instead of file: the name of a maker in makers.js, with its `spec`. Made pieces fit any body by themselves
//   closed an outer piece worn shut: chains lie over it instead of inside it
//   vest   an outer piece without sleeves: the top is drawn whole under it
//   crop   a short jacket: the height of its hem, so the top shows whole below it
//   skin   true: bare skin in neutral grey, tinted to the wearer's own hands and neck when it goes on
//   toggle labels for the page's layer button, [on, off]
//   raise  shoes: how far the sole reaches below bare feet; the page stands the wearer that much higher (closet.raised)
//   own    instead of file: base meshes that are this piece, for a wearer who changes clothes (Closet { swap: true })
//   swing  cloth that hangs free and lags behind the leg (sway in makers.js)
//   depth  how far back it gives way to other layers, instead of its slot's LIFT (cloth.js). bare-arms: behind the neck's own skin and tattoos
//   hides  base meshes this piece replaces: 'Hoodie', or one part of a mesh as 'Base/thread' (mesh/material)
export const SLOTS = ['ink', 'legs', 'feet', 'top', 'waist', 'outer', 'face', 'head', 'wrist', 'neck']

export const ITEMS = {
  // The main character's own clothes (tools/wardrobe/mc.py). What a player can choose from is in rack.js
  'mc-tee': { slot: 'top', file: 'mc-tee.glb', body: 'A01', hides: ['Crewneck'] },
  'mc-hoodie': { slot: 'outer', file: 'mc-hoodie.glb', body: 'A01', hides: ['Hoodie'] },
  'mc-jeans': { slot: 'legs', file: 'mc-jeans.glb', body: 'A01', hides: ['Denim'] },
  'bare-arms': { slot: 'ink', file: 'bare-arms.glb', body: 'A01', skin: true, depth: -0.018 },
  'bare-chest': { slot: 'ink', file: 'bare-chest.glb', body: 'A01', skin: true },
  'bare-forearms': { slot: 'ink', own: ['Base/tee'] },
  'long-sleeves': { slot: 'ink', own: [] }, // no skin at all: the sleeves reach the hands and lie close enough for the arms to show through
  // Mega (Hood-Hero-Lab art/source/hood-hero/mega-*.jpeg)
  'mega-cargos': { slot: 'legs', file: 'mega-cargos.glb', hides: ['Denim'] },
  'mega-shoes': { slot: 'feet', file: 'mega-shoes.glb', body: 'A01', hides: ['LowTops'] },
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
  // Joker. Trousers, sneakers, tank and bandana are draped cloth (tools/wardrobe/outfits.py); the rest is pieces.py
  'joker-skin': { slot: 'ink', file: 'joker-skin.glb', body: 'A01', skin: true, hides: ['Base'] },
  'joker-cargos': { slot: 'legs', file: 'joker-cargos.glb', body: 'A01', hides: ['Denim'] },
  'joker-shoes': { slot: 'feet', file: 'joker-shoes.glb', body: 'A01', hides: ['LowTops'] },
  'joker-tank': { slot: 'top', file: 'joker-tank.glb', body: 'A01', hides: ['Hoodie', 'Crewneck', 'Chain'] },
  'joker-bandana': { slot: 'waist', file: 'joker-bandana.glb', body: 'A01', swing: { top: 0.93, length: 0.33, out: [-0.45, 0.9], side: '.R' } },
  // Dizzy
  'dizzy-jeans': { slot: 'legs', file: 'dizzy-jeans.glb', body: 'A01', hides: ['Denim'] },
  'dizzy-shoes': { slot: 'feet', file: 'dizzy-shoes.glb', body: 'A01', hides: ['LowTops'] },
  'dizzy-tee': { slot: 'top', file: 'dizzy-tee.glb', body: 'A01', hides: ['Crewneck'] },
  'dizzy-jacket': { slot: 'outer', file: 'dizzy-jacket.glb', body: 'A01', hides: ['Hoodie'], toggle: ['Jacket', 'Tee'] },
  // Baby Canon
  'canon-arms': { slot: 'ink', file: 'canon-arms.glb', body: 'A01', skin: true, hides: ['Base/tee'] },
  'canon-cargos': { slot: 'legs', file: 'canon-cargos.glb', body: 'A01', hides: ['Denim'] },
  'canon-shoes': { slot: 'feet', file: 'canon-shoes.glb', body: 'A01', hides: ['LowTops'] },
  'canon-hoodie': { slot: 'top', file: 'canon-hoodie.glb', body: 'A01', hides: ['Hoodie', 'Crewneck', 'Chain', 'Base/thread'] },
  // Drop 01, drawn by Vesper (tools/wardrobe/drop01.py). M and W are the numbers on the drawings
  'yard-hoodie': { slot: 'top', file: 'yard-hoodie.glb', body: 'A01', hides: ['Hoodie', 'Crewneck', 'Chain', 'Base/thread'] }, // M01
  'guard-dog-tee': { slot: 'top', file: 'guard-dog-tee.glb', body: 'A01', hides: ['Crewneck'] }, // M02
  'circuit-tee': { slot: 'top', file: 'circuit-tee.glb', body: 'A01', hides: ['Crewneck'] }, // M03
  'dagger-jeans': { slot: 'legs', file: 'dagger-jeans.glb', body: 'A01', hides: ['Denim'] }, // M04
  'painter-jeans': { slot: 'legs', file: 'painter-jeans.glb', body: 'A01', hides: ['Denim'] }, // M05
  'varsity-jacket': { slot: 'outer', file: 'varsity-jacket.glb', body: 'A01', hides: ['Hoodie'] }, // M09
  'thorn-hoodie': { slot: 'outer', file: 'thorn-hoodie.glb', body: 'A01', crop: 1.02, hides: ['Hoodie'] }, // W01
  'luck-tee': { slot: 'top', file: 'luck-tee.glb', body: 'A01', hides: ['Crewneck'] }, // W02
  'star-flares': { slot: 'legs', file: 'star-flares.glb', body: 'A01', hides: ['Denim'] }, // W04
  'rose-trackpants': { slot: 'legs', file: 'rose-trackpants.glb', body: 'A01', hides: ['Denim'] }, // W06
  'cargo-shorts': { slot: 'legs', file: 'cargo-shorts.glb', body: 'A01', hides: ['Denim'] }, // M06, with bare legs
  'ground-lows': { slot: 'feet', file: 'ground-lows.glb', body: 'A01', hides: ['LowTops'] }, // M07
  'carbon-runners': { slot: 'feet', file: 'carbon-runners.glb', body: 'A01', hides: ['LowTops'] }, // M08
  'ring-top': { slot: 'top', file: 'ring-top.glb', body: 'A01', hides: ['Crewneck'] }, // W03
  'bare-shoulder': { slot: 'ink', file: 'bare-shoulder.glb', body: 'A01', skin: true },
  'dice-skirt': { slot: 'legs', file: 'dice-skirt.glb', body: 'A01', hides: ['Denim'] }, // W05, with bare legs and shorts under it
  'rose-runners': { slot: 'feet', file: 'rose-runners.glb', body: 'A01', hides: ['LowTops'] }, // W07
  'platform-boots': { slot: 'feet', file: 'platform-boots.glb', body: 'A01', raise: 0.045, hides: ['LowTops'] }, // W08
  'rose-trackjacket': { slot: 'outer', file: 'rose-trackjacket.glb', body: 'A01', crop: 1.035, hides: ['Hoodie'] }, // W09
  // Drop 02, drawn by Vesper (tools/wardrobe/drop02.py)
  'yard-angel-tee': { slot: 'top', file: 'yard-angel-tee.glb', body: 'A01', hides: ['Crewneck'] }, // M10
  'gloss-puffer': { slot: 'outer', file: 'gloss-puffer.glb', body: 'A01', closed: true, hides: ['Hoodie'] }, // M11
  'dusk-hoodie': { slot: 'top', file: 'dusk-hoodie.glb', body: 'A01', hides: ['Hoodie', 'Crewneck', 'Chain', 'Base/thread'] }, // M12
  'letterman-jacket': { slot: 'outer', file: 'letterman-jacket.glb', body: 'A01', hides: ['Hoodie'] }, // M13
  'uprising-hoodie': { slot: 'top', file: 'uprising-hoodie.glb', body: 'A01', hides: ['Hoodie', 'Crewneck', 'Chain', 'Base/thread'] }, // M14
  'piped-cargos': { slot: 'legs', file: 'piped-cargos.glb', body: 'A01', hides: ['Denim'] }, // M15
  'stacked-jeans': { slot: 'legs', file: 'stacked-jeans.glb', body: 'A01', hides: ['Denim'] }, // M16
  'ash-jeans': { slot: 'legs', file: 'ash-jeans.glb', body: 'A01', hides: ['Denim'] }, // M17
  'ladder-jeans': { slot: 'legs', file: 'ladder-jeans.glb', body: 'A01', hides: ['Denim'] }, // M18
  'stone-cargos': { slot: 'legs', file: 'stone-cargos.glb', body: 'A01', hides: ['Denim'] }, // M19
  'mono-highs': { slot: 'feet', file: 'mono-highs.glb', body: 'A01', hides: ['LowTops'] }, // M20
  'white-lows': { slot: 'feet', file: 'white-lows.glb', body: 'A01', hides: ['LowTops'] }, // M21
  'sand-highs': { slot: 'feet', file: 'sand-highs.glb', body: 'A01', hides: ['LowTops'] }, // M22
  'white-courts': { slot: 'feet', file: 'white-courts.glb', body: 'A01', hides: ['LowTops'] }, // M23
  'skate-lows': { slot: 'feet', file: 'skate-lows.glb', body: 'A01', hides: ['LowTops'] }, // M24
  // Drop 03, drawn by Vesper for the people of the city (tools/wardrobe/drop03.py)
  'field-jersey': { slot: 'top', file: 'field-jersey.glb', body: 'A01', hides: ['Crewneck'] }, // M25
  'cobalt-trackjacket': { slot: 'outer', file: 'cobalt-trackjacket.glb', body: 'A01', crop: 0.94, closed: true, hides: ['Hoodie'] }, // M27
  'sand-workjacket': { slot: 'outer', file: 'sand-workjacket.glb', body: 'A01', crop: 0.94, closed: true, hides: ['Hoodie'] }, // M28
  'baggy-shorts': { slot: 'legs', file: 'baggy-shorts.glb', body: 'A01', hides: ['Denim'] }, // M30, with bare legs
  'cobalt-trackpants': { slot: 'legs', file: 'cobalt-trackpants.glb', body: 'A01', hides: ['Denim'] }, // M32
  'stacked-sweats': { slot: 'legs', file: 'stacked-sweats.glb', body: 'A01', hides: ['Denim'] }, // M34
  'wheat-boots': { slot: 'feet', file: 'wheat-boots.glb', body: 'A01', hides: ['LowTops'] }, // M36
  'butterfly-tee': { slot: 'top', file: 'butterfly-tee.glb', body: 'A01', hides: ['Crewneck'] }, // W11
  'shearling-bomber': { slot: 'outer', file: 'shearling-bomber.glb', body: 'A01', crop: 1.02, closed: true, hides: ['Hoodie'] }, // W12
  'dice-ziphoodie': { slot: 'outer', file: 'dice-ziphoodie.glb', body: 'A01', crop: 1.02, closed: true, hides: ['Hoodie'] }, // W13
  'red-stitch-jeans': { slot: 'legs', file: 'red-stitch-jeans.glb', body: 'A01', hides: ['Denim'] }, // W15
  'cream-carpenters': { slot: 'legs', file: 'cream-carpenters.glb', body: 'A01', hides: ['Denim'] }, // W17
  'velour-flares': { slot: 'legs', file: 'velour-flares.glb', body: 'A01', hides: ['Denim'] }, // W18
  'skull-tee': { slot: 'top', file: 'skull-tee.glb', body: 'A01', hides: ['Crewneck'] }, // M26
  'moon-hoodie': { slot: 'top', file: 'moon-hoodie.glb', body: 'A01', hides: ['Hoodie', 'Crewneck', 'Chain', 'Base/thread'] }, // M29
  'woodland-cargos': { slot: 'legs', file: 'woodland-cargos.glb', body: 'A01', hides: ['Denim'] }, // M31
  'charcoal-carpenters': { slot: 'legs', file: 'charcoal-carpenters.glb', body: 'A01', hides: ['Denim'] }, // M33
  'forest-lows': { slot: 'feet', file: 'forest-lows.glb', body: 'A01', hides: ['LowTops'] }, // M35
  'cobalt-runners': { slot: 'feet', file: 'cobalt-runners.glb', body: 'A01', hides: ['LowTops'] }, // M37
  'cocoa-skates': { slot: 'feet', file: 'cocoa-skates.glb', body: 'A01', hides: ['LowTops'] }, // M38
  'plum-highs': { slot: 'feet', file: 'plum-highs.glb', body: 'A01', hides: ['LowTops'] }, // M39
  'racing-jacket': { slot: 'outer', file: 'racing-jacket.glb', body: 'A01', crop: 1.02, closed: true, hides: ['Hoodie'] }, // W10
  'star-mockneck': { slot: 'top', file: 'star-mockneck.glb', body: 'A01', hides: ['Crewneck'] }, // W14
  'charm-skirt': { slot: 'legs', file: 'charm-skirt.glb', body: 'A01', hides: ['Denim'] }, // W16, with bare legs and shorts under it
  'parachute-pants': { slot: 'legs', file: 'parachute-pants.glb', body: 'A01', hides: ['Denim'] }, // W19
  'cherry-racers': { slot: 'feet', file: 'cherry-racers.glb', body: 'A01', hides: ['LowTops'] }, // W20
  'lace-platforms': { slot: 'feet', file: 'lace-platforms.glb', body: 'A01', raise: 0.03, hides: ['LowTops'] }, // W21
  'shearling-boots': { slot: 'feet', file: 'shearling-boots.glb', body: 'A01', hides: ['LowTops'] }, // W22
  'lilac-runners': { slot: 'feet', file: 'lilac-runners.glb', body: 'A01', hides: ['LowTops'] }, // W23
  'black-combats': { slot: 'feet', file: 'black-combats.glb', body: 'A01', hides: ['LowTops'] }, // W24
  // Stixx City Police (tools/wardrobe/police.py). boots: patrol wears shoes, tactical and narcotics share the boots
  'patrol-cap': { slot: 'head', make: 'peaked', spec: { print: 'patrol-cap' } },
  'patrol-shirt': { slot: 'top', file: 'patrol-shirt.glb', body: 'A01', hides: ['Crewneck'] }, // with its tie and cross strap
  'patrol-trousers': { slot: 'legs', file: 'patrol-trousers.glb', body: 'A01', hides: ['Denim'] },
  'patrol-belt': { slot: 'waist', file: 'patrol-belt.glb', body: 'A01' },
  'patrol-shoes': { slot: 'feet', file: 'patrol-shoes.glb', body: 'A01', hides: ['LowTops'] },
  'tactical-shirt': { slot: 'top', file: 'tactical-shirt.glb', body: 'A01', hides: ['Crewneck'] },
  'tactical-vest': { slot: 'outer', file: 'tactical-vest.glb', body: 'A01', vest: true, closed: true, hides: ['Hoodie'] },
  'tactical-cargos': { slot: 'legs', file: 'tactical-cargos.glb', body: 'A01', hides: ['Denim'] },
  'tactical-belt': { slot: 'waist', file: 'tactical-belt.glb', body: 'A01' },
  'police-boots': { slot: 'feet', file: 'police-boots.glb', body: 'A01', hides: ['LowTops'] },
  'narcotics-jacket': { slot: 'outer', file: 'narcotics-jacket.glb', body: 'A01', hides: ['Hoodie'] },
  'narcotics-jeans': { slot: 'legs', file: 'narcotics-jeans.glb', body: 'A01', hides: ['Denim'] },
  'narcotics-holster': { slot: 'waist', file: 'narcotics-holster.glb', body: 'A01' },
  'detective-shirt': { slot: 'top', file: 'detective-shirt.glb', body: 'A01', hides: ['Crewneck'] },
  'detective-coat': { slot: 'outer', file: 'detective-coat.glb', body: 'A01', hides: ['Hoodie'] },
  'detective-slacks': { slot: 'legs', file: 'detective-slacks.glb', body: 'A01', hides: ['Denim'] },
  'detective-shoes': { slot: 'feet', file: 'detective-shoes.glb', body: 'A01', hides: ['LowTops'] },
  'badge-chain': { slot: 'neck', label: 'Badge', make: 'chain', spec: { link: 'rope', width: 0.0034, drop: 0.215, pendant: { shape: 'badge', width: 0.056, depth: 0.008 } } },
  'badge-chain-short': { slot: 'neck', label: 'Badge', make: 'chain', spec: { link: 'rope', width: 0.0034, drop: 0.125, pendant: { shape: 'badge', width: 0.056, depth: 0.008 } } }, // above the bust
}

// page model name (<meta name="model">) -> pieces. A character who is not listed keeps the base clothes.
export const OUTFITS = {
  mega: ['mega-cargos', 'mega-shoes', 'mega-jacket', 'mega-cap', 'iced-watch', 'mega-chain'],
  joker: ['joker-skin', 'joker-cargos', 'joker-shoes', 'joker-tank', 'joker-bandana', 'iced-wrists', 'joker-chain'],
  dizzy: ['dizzy-jeans', 'dizzy-shoes', 'dizzy-tee', 'dizzy-jacket', 'dizzy-chains'],
  babycanon: ['canon-arms', 'canon-cargos', 'canon-shoes', 'canon-hoodie', 'iced-wrists'],
  mrlewis: ['mc-jeans', 'mega-shoes', 'mc-tee'], // until his own jacket, shirt and apron are made
}

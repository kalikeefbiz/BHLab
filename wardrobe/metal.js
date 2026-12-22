// Gold and stones, made in code: no image files to download. The page's lights alone leave metal nearly
// black, so jewelry carries its own small studio to reflect.
import * as T from 'three'

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) }
let room, stones

/** Soft boxes in a dark room: what the metal mirrors. */
function studio() {
  if (room) return room
  const W = 128, H = 64, d = new Uint16Array(W * H * 4)
  const boxes = [[0.12, 0.66, 0.05, 0.13, 7], [0.40, 0.72, 0.07, 0.07, 9], [0.62, 0.60, 0.03, 0.2, 6], [0.86, 0.70, 0.06, 0.09, 8], [0.27, 0.45, 0.02, 0.12, 3], [0.75, 0.42, 0.025, 0.1, 3], [0.5, 0.40, 0.05, 0.03, 2.5]]
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = j / H; let l = 0.14 + 0.62 * T.MathUtils.smoothstep(v, 0.3, 0.55) + 0.3 * T.MathUtils.smoothstep(v, 0.6, 1), warm = 0
    for (const [x, y, a, b, k] of boxes) { const q = Math.max(Math.abs(((u - x + 1.5) % 1) - 0.5) / a, Math.abs(v - y) / b); l += k * T.MathUtils.smoothstep(1.25 - q, 0, 0.4) }
    warm = v < 0.35 ? 0.12 : 0
    d.set([l + warm, l + warm * 0.6, l * 1.03, 1].map(T.DataUtils.toHalfFloat), (j * W + i) * 4)
  }
  // half floats: iPhones cannot blend full-float textures, and the metal would mirror black
  room = new T.DataTexture(d, W, H, T.RGBAFormat, T.HalfFloatType)
  room.mapping = T.EquirectangularReflectionMapping; room.magFilter = room.minFilter = T.LinearFilter; room.needsUpdate = true
  return room
}

/** A tile of round brilliants, set close in rows: colour, slope and polish. TILE metres wide. */
export const TILE = 0.024
function pave() {
  if (stones) return stones
  const N = 256, rows = 6, colour = new Uint8Array(N * N * 4), slope = new Uint8Array(N * N * 4), polish = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let best = 9, cx = 0, cy = 0, dx = 0, dy = 0
    const u = x / N * rows, v = y / N * rows
    for (let j = Math.floor(v) - 1; j <= v + 1; j++) for (let i = Math.floor(u) - 1; i <= u + 1; i++) {
      const X = i + 0.5 + (j & 1) * 0.5, Y = j + 0.5, d = Math.hypot(u - X, v - Y)
      if (d < best) { best = d; dx = u - X; dy = v - Y; cx = (i % rows + rows) % rows; cy = (j % rows + rows) % rows }
    }
    const k = (y * N + x) * 4, r = best / 0.5, id = hash(cx + 1, cy + 3)
    if (r > 0.97) { colour.set([176, 128, 62, 255], k); slope.set([128, 128, 255, 255], k); polish.set([0, 90, 255, 255], k); continue }
    const a = Math.atan2(dy, dx) + id * 0.7, f = Math.floor(a / (Math.PI / 4) + 0.5) * (Math.PI / 4) - id * 0.7, star = Math.floor(a / (Math.PI / 8)), table = r < 0.46
    const tilt = table ? 0.10 : 0.42 + 0.22 * hash(star + 20, cx * 7 + cy), g = table ? id * 6.28 : f, nx = Math.cos(g) * tilt, ny = Math.sin(g) * tilt
    const spark = 0.55 + 0.45 * hash(star + cx * 13, cy * 5 + (table ? 1 : 2)), c = 255 * spark
    colour.set([Math.min(255, c * 0.98), Math.min(255, c * 0.99), Math.min(255, c * 1.05), 255], k)
    slope.set([128 + 127 * nx, 128 + 127 * ny, 128 + 127 * Math.sqrt(1 - nx * nx - ny * ny), 255], k); polish.set([0, 34, 180, 255], k)
  }
  const tex = (data, space) => {
    const t = new T.DataTexture(data, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.setScalar(1 / TILE); t.generateMipmaps = true
    t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4; t.colorSpace = space; t.needsUpdate = true; return t
  }
  return stones = { map: tex(colour, T.SRGBColorSpace), normalMap: tex(slope, T.NoColorSpace), rough: tex(polish, T.NoColorSpace) }
}

export const gold = (colour = '#d8a052') => Object.assign(new T.MeshStandardMaterial({ color: colour, metalness: 1, roughness: 0.24, envMap: studio(), envMapIntensity: 1.15 }), { name: 'jewel-gold' })
export function ice() {
  const p = pave()
  const m = new T.MeshStandardMaterial({ color: '#d3d8e2', map: p.map, normalMap: p.normalMap, roughnessMap: p.rough, metalnessMap: p.rough, metalness: 1, roughness: 1, envMap: studio(), envMapIntensity: 1.0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }) // stones sit on metal: from across the street they must still win
  m.name = 'jewel-ice'; return m
}

/** Stones flash as they turn: each one has its own facing, and lights up when that facing meets the eye. */
export function glint(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { vec2 cell = floor(vMapUv * 6.); vec2 h = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5);
    vec3 face = normalize(normal + vec3(h - .5, 0.) * 1.1); float s = pow(max(dot(face, normalize(vec3(.25, .45, .86))), 0.), 420.);
    vec2 c = fract(vMapUv * 6.) - .5; totalEmissiveRadiance += vec3(1., .97, .92) * s * 2. * smoothstep(.5, .1, length(c)); }`)
}

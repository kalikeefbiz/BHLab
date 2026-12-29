"""Hair for a scan that came bald: remix.py calls this for "hair": { "cut": "grown", ... }.

  style   buzz | waves | crop (combed forward) | part (combed over from a side parting) | curls | back (combed back)
  top, side   metres the hair stands off the scalp, on top and at the sides
  fade    [low, high]: heights over the eyes between which the sides go from bare skin to full hair. Without it the sides are full
  line    metres the front hairline sits higher (a receding one: .012); corners: how much further it recedes at the temples
  burns   metres the sideburns end lower
  bun     [y, z, radius] of a low bun at the back, for style back
  colour, grey   as in remix.py
Needs "ear": [front y, back y, top z] in the face's landmarks. The hair is the scalp itself, lifted and repainted: no extra triangles.
"""
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from PIL import Image, ImageDraw
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
G = 4000                                     # pixels a metre in the hairline's own little drawing

def hairline(f, h):
    """Distance inside the hairline, from the side: a drawing of the head's left profile, (y, height over the eyes)."""
    a, b, t = f['ear']; t -= f['eye']; up = h.get('line', 0); cor = h.get('corners', .006); low = -.020 - h.get('burns', 0); nape = -.036 if h.get('bun') else -.050; n = f['front']
    burn = [(a - .026, .030), (a - .019, .012), (a - .017, low), (a - .003, low - .002), (a - .001, t - .002)] if not h.get('bun') else [(a - .022, .030), (a - .010, .012), (a - .004, t - .002)]
    pts = [(n - .1, .058 + up), (n + .030, .058 + up), (n + .046, .058 + up + cor), (n + .062, .050 + up + cor)] + burn + \
          [(a + .010, t + .007), (b - .012, t + .006), (b + .003, t - .012), (b + .008, -.030), (b + .016, nape), (.2, nape), (.2, .3), (n - .1, .3)]
    im = Image.new('L', (int(.44 * G), int(.44 * G)), 0); ImageDraw.Draw(im).polygon([((y + .24) * G, (z + .12) * G) for y, z in pts], fill=1); m = np.array(im) > 0
    d = gaussian_filter(distance_transform_edt(m) - distance_transform_edt(~m), 8) / G
    return lambda y, z: map_coordinates(d, [np.clip((z - f['eye'] + .12) * G, 0, d.shape[0] - 1), np.clip((y + .24) * G, 0, d.shape[1] - 1)], order=1)

def noise1(rng):                             # smooth noise along a line, for strands
    t = rng.normal(0, 1, 4096); return lambda v: (lambda i, r: t[i % 4096] * (1 - r) + t[(i + 1) % 4096] * r)(np.floor(v).astype(int), (lambda q: q * q * (3 - 2 * q))(v - np.floor(v)))

def grown(f, h, seed):
    """Two functions of places on the head: how far the hair stands off there, and its cover, shade and lie."""
    rng = np.random.default_rng(seed + 7); inside = hairline(f, h); n1, n2, n3 = noise1(rng), noise1(rng), noise1(rng); eye, style = f['eye'], h.get('style', 'buzz')
    ph = rng.uniform(0, 6, 12); top, side = h.get('top', .004), h.get('side', .002); crown = np.array([.008, .035])
    def lumps(x, y, z, k):
        return (np.sin(x * k + ph[0] + 1.7 * np.sin(z * k * .7 + ph[1])) + np.sin(y * k * 1.1 + ph[2] + 1.7 * np.sin(x * k * .6 + ph[3])) + np.sin(z * k * .95 + ph[4] + 1.7 * np.sin(y * k * .8 + ph[5]))) / 3
    def strands(x, y, z):                    # -1 to 1: which strand a place belongs to
        r = np.hypot(x - crown[0], y - crown[1]); a = np.arctan2(x - crown[0], y - crown[1])
        if style == 'part':                  # across the top, then down the sides and the back
            k = np.maximum(ramp(eye + .088, eye + .055, z), ramp(.03, .07, y)); p, q = y + .10 * abs(x), a * .11 + .0035 * np.sin(r * 170 + 5 * a); many = lambda v, w: .55 * n1(v * 900 + 6 * n3(w * 30)) + .45 * n2(v * 2300 + 9 * n3(w * 45 + 50))
            return many(p, x) * (1 - k) + many(q, r) * k, r
        elif style == 'back' and h.get('bun'):
            by, bz, _ = h['bun']; v = np.arctan2(x, (z - bz) + 1e-9) * .06; w = np.hypot(x, z - bz) + (by - y)
        elif style == 'back': v = x + .02 * np.sin(y * 40); w = y
        else: v = a * .11 + .0035 * np.sin(r * 170 + 5 * a); w = r
        return .55 * n1(v * 900 + 6 * n3(w * 30)) + .45 * n2(v * 2300 + 9 * n3(w * 45 + 50)), w
    def tall(x, y, z):                       # sides to top
        return ramp(eye + .035, eye + .085, z)
    def stands(x, y, z):
        u = inside(y, z); L = side + (top - side) * tall(x, y, z)
        if style == 'part':                  # flat at the parting, full on the other side of it
            q = x - .030; L = L * (.35 + .65 * ramp(-.002, .016, abs(q))) * (1 + .25 * ramp(.0, -.05, q) * tall(x, y, z))
        if style == 'crop': L = L * (1 + .20 * lumps(x, y, z, 420) + .16 * strands(x, y, z)[0])
        if style == 'curls': L = L * (1 + .34 * lumps(x, y, z, 620))
        if style in ('back', 'part'): L = L * (1 + .10 * strands(x, y, z)[0])
        if h.get('fade'): lo, hi = h['fade']; L = L * ramp(eye + lo, eye + hi, z)
        return L * ramp(-.0005, .004 + (1.5 if style in ('back', 'part') else .6) * top, u)      # combed hair rises slowly from the hairline
    def paint(x, y, z, fine):
        u = inside(y, z); s, w = strands(x, y, z); soft = .0022 + .0016 * (style in ('crop', 'curls', 'back'))
        cover = ramp(-soft, soft, u + .0011 * n1(np.arctan2(x, -y) * 260 + z * 900)); shade = 1 + .30 * s + .10 * fine
        if style == 'crop': shade = 1 + .15 * s + .16 * fine + .12 * lumps(x, y, z, 420)
        if h.get('fade'):
            lo, hi = h['fade']; cover = cover * np.clip(ramp(eye + lo, eye + hi, z) ** .8 + .16 * fine * ramp(eye + lo, eye + lo + .01, z) * ramp(eye + hi + .01, eye + hi, z), 0, 1)
        if style == 'buzz': shade = 1 + .14 * fine + .04 * s; cover = cover * np.clip(.80 + .10 * fine, 0, 1) * ramp(-.002, .010, u)
        if style == 'waves':
            r = np.sqrt((x - crown[0]) ** 2 + (y - crown[1]) ** 2 + .6 * (z - eye - .118) ** 2); shade = 1 + .34 * np.sin(r * 620 + .8 * lumps(x, y, z, 90)) + .16 * fine; cover = cover * .97
        if style == 'curls': shade = 1 + .55 * lumps(x, y, z, 620) + .22 * lumps(y, z, x, 1500) + .18 * fine
        if style == 'part': cover = cover * (1 - .7 * ramp(.0016, .0006, abs(x - .030 - .0008 * n3(y * 200))) * ramp(eye + .06, eye + .075, z) * ramp(.05, .02, y))
        cover = cover * ramp(-.012, 0, u + .004)
        if h.get('bun'): cover = np.maximum(cover, ramp(1.02, .94, np.hypot(x, z - h['bun'][1]) / (1.2 * h['bun'][2])) * (y > .03))      # the bun is hair all round
        return cover, np.clip(shade, .35, 1.9), s
    return stands, paint, inside

def bun(Q, f, h):
    """The hair at the back drawn out into a ball: a disc of scalp becomes most of a sphere, its rim stays on the head."""
    _, bz, R = h['bun']; a, z = Q[:, 0], Q[:, 2] - bz; rho = np.hypot(a, z) / (1.2 * R); on = (Q[:, 1] > .03) & (rho < 1); b, rho = Q[on], rho[on]
    base = np.median(b[:, 1][rho < .5]); th = np.radians(150) * np.minimum(rho / .86, 1); way = np.arctan2(a[on], z[on]); ring = R * np.sin(th)
    ball = np.stack([ring * np.sin(way), base + .74 * R + .88 * R * np.cos(th), bz + ring * np.cos(way)], 1); w = ramp(1, .84, rho)[:, None]
    Q = Q.copy(); Q[on] = b * (1 - w) + ball * w; return Q

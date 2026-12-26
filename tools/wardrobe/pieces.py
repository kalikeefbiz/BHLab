"""Builds the first tops and the tattooed skin for Joker, Dizzy and Baby Canon (the rest is draped: outfits.py): python3 pieces.py [piece ...]  -> wardrobe/<piece>.glb

Each piece starts from MC 03's clothes or Astra's skin (tools/mc-likeness/base/MC03-dressed.glb, public/astra/Astra.glb),
so it keeps their weights and correctives, then is cut, reshaped, unwrapped and painted. References:
Hood-Hero-Lab art/reference/characters/<id>/. Nothing here depends on a character's head.
"""
import os
import sys
import numpy as np
from scipy.ndimage import map_coordinates
import art
from cloth import Source, bake, clip, noise, ramp, unit, unwrap, write

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
BASE = Source(os.path.join(ROOT, 'tools/mc-likeness/base/MC03-dressed.glb'))
ASTRA = Source(os.path.join(ROOT, 'public/astra/Astra.glb'))
SKIN = ASTRA.part('A01').weld().smooth_normals()
rgb = lambda *c: np.array(c, np.float32) / 255
TAU = 2 * np.pi


def tint(c, k):
    """Colour c, darker or lighter by k per point."""
    return np.asarray(c)[None] * np.asarray(k)[:, None]


def mix(a, b, w):
    return a * (1 - w[:, None]) + b * w[:, None]


def base(mesh, material=None):
    return BASE.part(mesh, material).weld().face_out()


# ---- where a point is on a limb -------------------------------------------------------------------------------
SHOULDER, ELBOW, WRIST = np.array([.201, 1.44, 0]), np.array([.3555, 1.1724, 0]), np.array([.49, .9394, 0])


def arm(P):
    """(t from shoulder 0 to wrist 1, angle round the arm in turns with 0 at the outside, distance from the bone)."""
    q = np.c_[np.abs(P[:, 0]), P[:, 1:]]
    axis = unit(WRIST - SHOULDER)
    t = ((q - SHOULDER) @ axis) / np.linalg.norm(WRIST - SHOULDER)
    mid = SHOULDER + np.outer(t, WRIST - SHOULDER)
    out = np.cross(np.array([0, 0, 1.]), axis)
    out *= np.sign(out[0])
    d = q - mid
    return t, np.arctan2(d[:, 2], d @ out) / TAU, np.hypot(d @ out, d[:, 2])


line = lambda d, w: np.exp(-(d / w) ** 2)                       # soft line of half-width w
weave = lambda a, b, n: np.sin(a * TAU / n) * np.sin(b * TAU / n)
rib = lambda a, n: np.abs(np.sin(a * np.pi / n))


def finish(name, parts):
    write(os.path.join(ROOT, 'wardrobe', name + '.glb'), parts, BASE)


def painted(m, paint, size=1024, bump=1.0, **mat):
    if os.environ.get('DRAFT'):  # half-size images, four times quicker, for trying things
        size //= 2
    m = unwrap(m, size)
    b = bake(m, paint, size, bump)
    n = b['normal']
    if n.width > 1024:  # half-size bumps look the same and save a phone 16 MB of texture memory a piece
        n = n.resize((1024, 1024), 1)
    return m, dict(color=b['color'], normal=n, **mat)


def slim_neck(P, to=([0, 45, 90, 135, 180], [.0545, .052, .069, .069, .073])):
    """Heads bring their own neck, slimmer than Astra's: draw the collar in to meet it (to: angles, and how far out)."""
    x, y, z = P.T
    r, a = np.hypot(x, z + .010), np.degrees(np.arctan2(np.abs(x), z + .010))
    goal = np.interp(a, *to)
    k = 1 + ramp(1.435, 1.507, y) * ramp(.16, .10, r) * np.minimum(goal / np.maximum(r, 1e-6) - 1, 0)
    return np.c_[x * k, y, -.010 + (z + .010) * k]


# the tank's cut: above 0 is cloth
def neckline(P):
    x, y, z = P.T
    u, v = np.abs(x) / .096, np.maximum(1.56 - y, 0)
    f, b = (u ** 2.6 + (v / .182) ** 2.6) ** (1 / 2.6), (u ** 2.6 + (v / .112) ** 2.6) ** (1 / 2.6)  # front scoop, back
    k = ramp(-.03, .03, z)
    return np.where(y > 1.56, -1, (f * k + b * (1 - k)) - 1) * .08


def armhole(P):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    strap = .137 - .008 * ramp(0, -.05, z)
    low = np.clip((1.40 - y) / .145, 0, 1)
    return np.where(y < 1.255, .1, strap + .085 * low ** 2.6 - x)


def muscle(P):
    """Collarbones, the notch between them, the breastbone and the groove beside the shoulder, for bare skin.
    Returns (height in metres, shade): the bodies carry the big shapes (bodies/shape.js builder), this is their edge."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    front = ramp(.0, .035, z)
    bell = lambda v, w: np.exp(-(v / w) ** 2)
    bone = y - (1.452 + .13 * (x - .02) - .012 * np.sin(np.pi * np.minimum(1, x / .18)))
    on = ramp(.010, .028, x) * ramp(.205, .165, x)
    ridge, above, below = bell(bone, .0075) * on, bell(bone - .017, .010) * on * ramp(.03, .06, x), bell(bone + .016, .009) * on
    notch = bell(x, .011) * bell(y - 1.464, .012)
    breast = bell(x, .008) * ramp(1.27, 1.31, y) * ramp(1.45, 1.42, y)
    groove = bell(x - (.168 + .10 * np.maximum(1.42 - y, 0)), .010) * ramp(1.32, 1.36, y) * ramp(1.455, 1.43, y)
    cord = bell(x - (.018 + .42 * np.maximum(y - 1.462, 0)), .006) * ramp(1.462, 1.475, y)      # the neck's two cords
    h = .0032 * ridge - .0030 * above - .0014 * below - .0030 * notch - .0016 * breast - .0016 * groove + .0014 * cord
    shade = .10 * ridge - .24 * above - .10 * below - .22 * notch - .12 * breast - .13 * groove + .04 * cord
    return h * front, shade * front


# ---- skin -----------------------------------------------------------------------------------------------------
def skin_piece(low, tattoo, torso, under=None, neck=None):
    """Bare arms (and shoulders) in neutral grey: wear.js tints them to the character's own hands and neck.
    under: how deep a point is beneath the top worn over it (metres), if that is not the tank.
    neck: slim_neck's collar, for a neck of another shape."""
    m = SKIN.copy()
    x, y, z = m.P.T
    if torso:
        m = clip(m, np.maximum(y - 1.16, np.abs(x) - .27))
        m = clip(m, lambda P: 1.507 - P[:, 1])
        m = clip(m, lambda P: np.maximum(.022 - (under(P) if under else np.minimum(neckline(P), armhole(P))), np.abs(P[:, 0]) - .235))  # nothing under the tank to come through it
    t, _, _ = arm(m.P)
    m = clip(m, 1.0 - t)
    if not torso:
        m = clip(m, lambda P: np.minimum(arm(P)[0] - low, .11 - arm(P)[2]))
    # the wrist slides just under the hands' own skin
    t, _, _ = arm(m.P)
    m.a['P'] -= m.N * (.0018 * ramp(.95, .99, t))[:, None]
    if torso:
        m.a['P'] = slim_neck(m.P, *([neck] if neck else []))
        x, y, z = m.P.T
        r = np.hypot(x, z + .010)
        m.relax(6, .5, hold=1 - ramp(1.42, 1.46, y) * ramp(.17, .12, r) * ~m.rim())
    m.smooth_normals()
    left, right = art.sleeve(3), art.sleeve(4)

    def paint(P, N, _):
        t, a, _ = arm(P)
        pores = noise(P, .0016, 2)
        tone = 1 + .05 * noise(P, .03) + .035 * pores
        tone *= .97 + .07 * ramp(.1, .5, np.abs(a)) * (np.abs(P[:, 0]) > .17)  # the inside of an arm is lighter
        form, shade = muscle(P) if torso else (0, 0)
        c = tint(rgb(186, 186, 186), tone * (1 + shade))
        ink = np.zeros(len(P), np.float32)
        if tattoo:
            for side, sheet in ((1, left), (-1, right)):
                k = np.sign(P[:, 0]) == side
                h, w = sheet.shape
                v = (t[k] + .06) / 1.04
                ink[k] = map_coordinates(sheet, [v * h, (a[k] % 1) * w], order=1, mode='grid-wrap') * ramp(-.05, .02, t[k]) * ramp(tattoo, tattoo - .03, t[k])
            ink *= ramp(.135, .175, np.abs(P[:, 0]))
        c = mix(c, tint(rgb(24, 27, 31), 1 + 0 * tone), np.clip(ink * 1.35, 0, .93))
        return dict(color=c, height=pores * .00006 + form)
    return painted(m, paint, 2048 if tattoo else 1024, name='skin_tone', rough=.62)


def joker_skin():
    finish('joker-skin', [('Skin', *skin_piece(-1, .93, True))])


def canon_skin():
    finish('canon-arms', [('Skin', *skin_piece(.60, .95, False))])


PIECES = {
    'joker-skin': joker_skin, 'canon-arms': canon_skin,
}
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name]()

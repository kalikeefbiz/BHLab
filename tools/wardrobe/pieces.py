"""Builds the first tops and the tattooed skin for Joker, Dizzy and Baby Canon (the rest is draped: outfits.py): python3 pieces.py [piece ...]  -> wardrobe/<piece>.glb

Each piece starts from MC 03's clothes or Astra's skin (tools/mc-likeness/base/MC03-dressed.glb, public/astra/Astra.glb),
so it keeps their weights and correctives, then is cut, reshaped, unwrapped and painted. References:
Hood-Hero-Lab art/reference/characters/<id>/. Nothing here depends on a character's head.
"""
import os
import sys
import numpy as np
from scipy.interpolate import NearestNDInterpolator
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
import art
from cloth import (Mesh, Photo, Source, bake, clip, edge_band, join, near, noise, outward, ramp, unit, unwrap, write)

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
BASE = Source(os.path.join(ROOT, 'tools/mc-likeness/base/MC03-dressed.glb'))
ASTRA = Source(os.path.join(ROOT, 'public/astra/Astra.glb'))
SKIN = ASTRA.part('A01').weld().smooth_normals()
rgb = lambda *c: np.array(c, np.float32) / 255
MUSTARD, BLACK, WHITE, KHAKI = rgb(198, 126, 20), rgb(24, 24, 26), rgb(226, 222, 220), rgb(146, 103, 62)
YELLOW, GOLD_LINE = rgb(222, 158, 22), rgb(250, 226, 150)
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


def leg_axis(y):
    return np.c_[np.interp(y, [0, .5, .94], [.112, .107, .097]), y, np.interp(y, [.1, .5, .75, .94], [0, .016, .002, -.008])]


def leg(P):
    """(angle in turns, 0 at the outside and + toward the front; radius) round the leg's axis."""
    c = leg_axis(P[:, 1])
    x, z = np.abs(P[:, 0]) - c[:, 0], P[:, 2] - c[:, 2]
    return np.arctan2(z, x) / TAU, np.hypot(x, z)


def rim_distance(m, where=None):
    """Distance from every vertex to the nearest open edge, for hems and bindings."""
    e = m.P[m.rim()] if where is None else m.P[m.rim()][where(m.P[m.rim()])]
    return cKDTree(e).query(m.P)[0]


line = lambda d, w: np.exp(-(d / w) ** 2)                       # soft line of half-width w
weave = lambda a, b, n: np.sin(a * TAU / n) * np.sin(b * TAU / n)
rib = lambda a, n: np.abs(np.sin(a * np.pi / n))


def both(photo_front, photo_back, P, N, field):
    """Front and back photo values, faded into each other (and out) round the side, where the photos smear."""
    f = ramp(-.15, .15, N[:, 2])
    edge = ramp(.15, .5, np.abs(N[:, 2]))
    return (photo_front.at(field(photo_front), P) * f + photo_back.at(field(photo_back), P) * (1 - f)) * edge, edge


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


def slim_neck(P):
    """Heads bring their own neck, slimmer than Astra's: draw the collar in to meet it."""
    x, y, z = P.T
    r, a = np.hypot(x, z + .010), np.degrees(np.arctan2(np.abs(x), z + .010))
    goal = np.interp(a, [0, 45, 90, 135, 180], [.0545, .052, .069, .069, .073])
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
def skin_piece(low, tattoo, torso):
    """Bare arms (and shoulders) in neutral grey: wear.js tints them to the character's own hands and neck."""
    m = SKIN.copy()
    x, y, z = m.P.T
    if torso:
        m = clip(m, np.maximum(y - 1.16, np.abs(x) - .27))
        m = clip(m, lambda P: 1.507 - P[:, 1])
        m = clip(m, lambda P: np.maximum(.022 - np.minimum(neckline(P), armhole(P)), np.abs(P[:, 0]) - .235))  # nothing under the tank to come through it
    t, _, _ = arm(m.P)
    m = clip(m, 1.0 - t)
    if not torso:
        m = clip(m, lambda P: np.minimum(arm(P)[0] - low, .11 - arm(P)[2]))
    # the wrist slides just under the hands' own skin
    t, _, _ = arm(m.P)
    m.a['P'] -= m.N * (.0018 * ramp(.95, .99, t))[:, None]
    if torso:
        m.a['P'] = slim_neck(m.P)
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


# ---- tops -----------------------------------------------------------------------------------------------------
def tee():
    m = base('Crewneck', 'tee')
    m.a['P'] -= m.N * (.007 * ramp(1.06, .97, m.P[:, 1]))[:, None]  # hangs inside the jacket's hem
    collar = base('Crewneck', 'sole')
    folds = Photo(BASE.image('tee'), BASE.part('Crewneck', 'tee'))
    F = folds.folds(1.5, 30)
    black, gold = art.skyline()

    def paint(P, N, _):
        x, y, z = P.T
        f = folds.at(F, P) * ramp(.1, .5, np.abs(N[:, 2]))
        c = tint(WHITE, 1 + .6 * f)
        u, v = (x + .135) / .27, (1.435 - y) / .29
        on = (z > 0) & (u > 0) & (u < 1) & (v > 0) & (v < 1) & (np.abs(x) < .15)
        for sheet, col in ((gold, MUSTARD), (black, rgb(30, 29, 30))):
            h, w = sheet.shape
            k = map_coordinates(sheet, [np.clip(v, 0, 1) * h, np.clip(u, 0, 1) * w], order=1, mode='nearest') * on
            c = mix(c, tint(col, 1 + .5 * f), np.clip(k, 0, 1) * .95)
        return dict(color=c, height=.0045 * f)
    c = lambda P, N, _: dict(color=tint(WHITE, .93 + .05 * rib(np.arctan2(P[:, 0], P[:, 2]) * .075, .0028)), height=.0004 * rib(np.arctan2(P[:, 0], P[:, 2]) * .075, .0028))
    finish('dizzy-tee', [('Tee', *painted(m, paint, rough=.88)), ('Collar', *painted(collar, c, 512, rough=.9))])


def creases(P, scale):
    """Sharp-topped creases, the way pressed and crumpled cloth breaks. About 0..1."""
    return np.clip(1 - 3.2 * np.abs(noise(P, scale, 2)), 0, 1) ** 1.5


def sleeve_folds(P):
    """Creases that gather toward the elbow and the cuff."""
    t, a, _ = arm(P)
    k = .35 + .65 * line(t - .50, .10) + .9 * line(t - .88, .09)
    q = t * 46 + 1.6 * np.sin(a * TAU + 5 * t) + 2.4 * noise(P, .07, 2)
    return k * (np.sin(q) * .5 + .5) ** 2


def jacket():
    body, *rest = base('Hoodie', 'front back').parts()
    parts = [body, *rest]
    m = join(*parts)
    is_arm = np.concatenate([np.full(len(p.P), float(np.abs(p.P[:, 0]).min() > .1)) for p in parts])
    is_hood = np.concatenate([np.full(len(p.P), float(p.P[:, 1].min() > 1.3)) for p in parts])
    m.a.update(A=is_arm, H=is_hood)
    # nylon blouses out over the ribbed hem and cuffs
    x, y, z = m.P.T
    t, a, _ = arm(m.P)
    trunk = (m.A < .5) & (m.H < .5)
    m.a['P'] += m.N * np.where(trunk, .010 * line(y - 1.015, .035) + .003 * ramp(1.0, .97, y) + .0035 * ramp(.99, 1.05, y) * noise(m.P, (.05, .16, .05), 2), 0)[:, None]
    m.a['P'] += m.N * np.where(m.A > .5, .008 * line(t - .87, .06) + .0025 * sleeve_folds(m.P) * ramp(.96, .90, t), 0)[:, None]
    m.a['P'] += m.N * np.where(m.H > .5, .003 * noise(m.P, .05, 2), 0)[:, None]
    m.relax(1, .4, hold=m.rim() * 1.)
    m.smooth_normals()
    front = m.P[m.rim() & (np.abs(m.P[:, 0]) < .072) & (m.P[:, 2] > .03)]
    m.a['E'] = np.minimum(cKDTree(front).query(m.P)[0], .05)

    def paint(P, N, at):
        x, y, z = P.T
        t, a, _ = arm(P)
        A, H = at['A'], at['H']
        trunk = (1 - A) * (1 - H)
        cuff = np.maximum(A * ramp(.945, .950, t), trunk * ramp(.982, .978, y))
        # shiny nylon: soft long creases from noise as well as the photo's folds
        g = noise(P, (.045, .15, .045), 3) * trunk + A * (sleeve_folds(P) - .35) * .9 + H * noise(P, (.03, .05, .03), 2)
        crush = creases(P, (.05, .10, .05)) * ramp(-.3, .4, noise(P + 5, .09, 2)) * (1 - H * .5)
        gather = trunk * line(y - 1.0, .03) * np.sin(np.arctan2(x, z) * 60 + 3 * noise(P, .05))
        k = 1 + .30 * g + .16 * gather + .09 * (crush - .2)
        c = tint(MUSTARD, np.clip(k, .55, 1.35))
        ribs = rib(np.where(A > .5, a * .20, np.arctan2(x, z) * .17), .0045)
        c = mix(c, tint(MUSTARD * .93, .72 + .30 * ribs), cuff)
        # black stripe down the outside of each sleeve, on to the shoulder
        stripe = A * ramp(.052, .048, np.abs(a - .02)) * (1 - cuff)
        piping = A * line(np.abs(a - .02) - .066, .005) * (1 - cuff)
        c = mix(c, tint(BLACK, 1 + .5 * g), np.clip(stripe + piping * .9, 0, 1))
        # zip tape, slanted pocket welts, a small plain chest tab
        zipper = trunk * ramp(.0085, .0065, at['E']) * (z > 0)
        teeth = line(at['E'] - .003, .0016) * (np.sin(y * TAU / .0034) > 0) * trunk * (z > 0)
        c = mix(c, tint(BLACK, 1 + 0 * y), zipper)
        c = mix(c, tint(rgb(120, 118, 112), 1 + 0 * y), teeth)
        ax = np.abs(x)
        px, py = ax - (.118 + (1.115 - y) * .30), y - 1.085
        welt = trunk * (z > 0) * ramp(.0065, .005, np.abs(px)) * ramp(.066, .063, np.abs(py))
        c = mix(c, tint(BLACK, .9 + 0 * y), welt)
        tab = trunk * (z > 0) * ramp(.017, .016, np.abs(x - .142)) * ramp(.0035, .003, np.abs(y - 1.375))
        c = mix(c, tint(rgb(36, 34, 32), 1 + 0 * y), tab)
        seam = np.clip(trunk * line(y - .984, .0014) + A * line(t - .943, .0025), 0, 1)
        c = c * (1 - .45 * seam[:, None])
        h = (.0045 * g + .0022 * crush) * (1 - cuff) + .0011 * ribs * cuff + .0022 * gather + .0010 * (welt + stripe * .3 + zipper) - .0016 * seam
        return dict(color=c, height=h)
    cords = base('Hoodie', 'thread')
    tips = base('Hoodie', 'silver')
    for p in (cords, tips):
        p.a['P'][:, 2] += .004
    finish('dizzy-jacket', [('Jacket', *painted(m, paint, 2048, rough=.56)), ('Cords', cords, dict(factor=BLACK, rough=.8)), ('Tips', tips, dict(factor=rgb(190, 188, 184), rough=.3, metal=.8))])


def pullover():
    body, *rest = base('Hoodie', 'front back').parts()
    hood = [p for p in rest if p.P[:, 1].min() > 1.3][0]
    arms = join(*[p for p in rest if p.P[:, 1].min() < 1.3])
    # close the zip front: bridge the two edges row by row, bowed out like the chest
    r, P = body.rim(), body.P
    side = [np.nonzero(r & (P[:, 0] * s > 0) & (np.abs(P[:, 0]) < .069) & (P[:, 2] > .03) & (P[:, 1] < 1.541))[0] for s in (-1, 1)]
    side = [q[np.argsort(P[q, 1], kind='stable')] for q in side]
    side = [np.array([q[np.abs(P[q, 1] - y).argmin()] if abs(y - .94) > .002 else q[(np.abs(P[q, 1] - .94) < .002)][np.abs(P[q[(np.abs(P[q, 1] - .94) < .002)], 0]).argmin()] for y in np.unique(P[side[0], 1].round(4))]) for q in side]
    a, b = side
    keep = P[a, 1] < 1.482
    a, b = a[keep], b[keep]
    n, cols = len(a), 13
    u = np.linspace(0, 1, cols)
    G = np.zeros((n, cols, 3))
    for i in range(n):
        p, q = P[a[i]], P[b[i]]
        bow = .010 * np.interp(p[1], [.94, 1.0, 1.42, 1.48], [.4, 1, 1, .2])
        G[i] = p + (q - p) * u[:, None] + np.c_[0 * u, 0 * u, bow * 4 * u * (1 - u)]
        G[i, :, 1] -= 4 * u * (1 - u) * .012 * ramp(1.40, 1.482, p[1])
    idx = np.arange(n * cols).reshape(n, cols)
    T = np.concatenate([np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:]], 2).reshape(-1, 3), np.stack([idx[:-1, :-1], idx[1:, 1:], idx[1:, :-1]], 2).reshape(-1, 3)])
    g = G.reshape(-1, 3)
    front = Mesh(T, P=g, N=np.tile([0, 0, 1.], (len(g), 1)), **near(g, body, 6, np.tile([0, 0, 1.], (len(g), 1))))
    for col, e in ((0, a), (-1, b)):
        i = idx[:, col]
        for k in ('P', 'J', 'W', 'C'):
            front.a[k][i] = body.a[k][e]
    trunk = join(body, front).weld()
    # heavy fleece: roomier than the zip hoodie, with a deep fold over the hem
    trunk.smooth_normals()
    x, y, z = trunk.P.T
    trunk.a['P'] += trunk.N * (.006 * ramp(.985, 1.02, y) * ramp(1.46, 1.40, y) + .008 * line(y - 1.02, .035) + .004 * ramp(1.0, 1.05, y) * ramp(1.45, 1.35, y) * noise(trunk.P, (.07, .13, .07), 2))[:, None]
    # kangaroo pocket stands off the front
    px = np.abs(x)
    top = 1.165
    width = np.where(y > 1.09, .098 + (top - y) * .42, .13)
    pocket = (z > .02) * ramp(0, .008, width - px) * ramp(1.0, 1.008, y) * ramp(top, top - .008, y)
    trunk.a['P'] += trunk.N * (.007 * pocket)[:, None]
    trunk.relax(1, .4, hold=trunk.rim() * 1.)
    # sleeves pushed up to the forearm: cut, then gather against a snug cuff
    cut = .715
    arms = clip(arms, lambda P: cut - arm(P)[0])
    t, an, r = arm(arms.P)
    d, n = outward(arms.P, SKIN)
    snug = ramp(cut - .085, cut - .06, t)
    arms.a['P'] -= n * (snug * (d - .008))[:, None]
    bunch = line(t - (cut - .13), .045) + .6 * line(t - (cut - .26), .06)
    arms.a['P'] += arms.N * (bunch * .012 + .0035 * sleeve_folds(arms.P) * (1 - snug) * ramp(0, .1, t))[:, None]
    arms.a['P'][:, 1] -= .008 * line(t - (cut - .10), .03)
    arms.smooth_normals()
    arms = edge_band(arms, .006, -arms.N)
    hood.a['P'] += hood.N * (.004 * noise(hood.P, .05, 2))[:, None]
    hood.smooth_normals()
    parts = [trunk, arms, hood]
    for i, p in enumerate(parts):
        p.a['K'] = np.eye(3)[np.full(len(p.P), i)]
    m = join(*parts)

    def paint(P, N, at):
        x, y, z = P.T
        body, sleeve, hd = at['K'].T
        t, a, _ = arm(P)
        big = noise(P, (.05, .11, .05), 3) * body + sleeve * (sleeve_folds(P) - .3) + .6 * hd * noise(P, .035, 2)
        fuzz = noise(P, .0011, 2)
        crush = creases(P, (.07, .12, .07)) * ramp(-.3, .4, noise(P + 5, .11, 2)) * (1 - hd * .6)
        ax = np.abs(x)
        width = np.where(y > 1.09, .098 + (1.165 - y) * .42, .13)
        inside = (z > .02) * body
        edge = np.minimum(np.minimum(width - ax, 1.165 - y), y - 1.004)
        stitch = inside * (line(edge - .001, .0014) + .6 * line(edge - .009, .0008))
        cuff = np.maximum(sleeve * ramp(cut - .075, cut - .070, t), body * ramp(.985, .981, y))
        ribs = rib(np.where(sleeve > .5, a * .20, np.arctan2(x, z) * .17), .0042)
        shoulder = sleeve * line(t + .02, .004)
        k = 1 + .34 * big + .28 * (crush - .2) + .10 * fuzz - .45 * np.clip(stitch, 0, 1) - .3 * shoulder
        c = tint(rgb(28, 28, 30), np.clip(k, .5, 1.6))
        c = mix(c, tint(rgb(25, 25, 27), .72 + .45 * ribs), cuff)
        return dict(color=c, height=(.0090 * big + .0045 * crush) * (1 - cuff) + .00012 * fuzz + .0011 * ribs * cuff - .0012 * np.clip(stitch, 0, 1))
    cords, tips = base('Hoodie', 'thread'), base('Hoodie', 'silver')
    for p in (cords, tips):
        s = np.sign(p.P[:, 0])
        p.a['P'][:, 0] = s * (np.abs(p.P[:, 0]) - .062)
        z0 = NearestNDInterpolator(trunk.P[trunk.P[:, 2] > 0][:, :2], trunk.P[trunk.P[:, 2] > 0][:, 2])
        q = np.c_[s * .038, np.round(p.P[:, 1], 2)]
        p.a['P'][:, 2] += z0(q) - .1075
    finish('canon-hoodie', [('Pullover', *painted(m, paint, 2048, rough=.94)), ('Cords', cords, dict(factor=rgb(20, 20, 21), rough=.9)), ('Tips', tips, dict(factor=rgb(150, 148, 145), rough=.35, metal=.8))])


PIECES = {
    'joker-skin': joker_skin, 'dizzy-jacket': jacket, 'dizzy-tee': tee, 'canon-hoodie': pullover, 'canon-arms': canon_skin,
}
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name]()

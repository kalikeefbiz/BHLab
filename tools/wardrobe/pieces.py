"""Builds the wardrobe pieces for Joker, Dizzy and Baby Canon: python3 pieces.py [piece ...]  -> wardrobe/<piece>.glb

Each piece starts from MC 03's clothes or Astra's skin (tools/mc-likeness/base/MC03-dressed.glb, public/astra/Astra.glb),
so it keeps their weights and correctives, then is cut, reshaped, unwrapped and painted. References:
Hood-Hero-Lab art/reference/characters/<id>/. Nothing here depends on a character's head.
"""
import os
import sys
import numpy as np
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator
from scipy.ndimage import map_coordinates
from scipy.spatial import ConvexHull, cKDTree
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
def tank():
    m = base('Crewneck', 'tee').parts()[0].split()
    d, n = outward(m.P, SKIN)
    y = m.P[:, 1]
    want = .0055 + .30 * np.maximum(d - .0055, 0) + .006 * ramp(1.05, .94, y)
    m.a['P'] -= (d - want)[:, None] * n
    m.relax(14, .5, hold=m.rim() * 1.)
    d, n = outward(m.P, SKIN)
    m.a['P'] += np.maximum(.0045 - d, 0)[:, None] * n
    m.relax(2, .4)
    d, n = outward(m.P, SKIN)
    flat = m.P - n * d[:, None]
    m.a['P'] = slim_neck(flat) + n * np.maximum(d, .0045)[:, None]
    # horizontal bunching round the waist, as in the reference
    x, y, z = m.P.T
    w = ramp(1.22, 1.08, y) * ramp(.94, .97, y)
    th = np.arctan2(x, z)
    m.a['P'] += m.N * (w * .0028 * np.sin(y * 210 + 2.5 * np.sin(th * 2.3) + 3 * noise(m.P, .12, 2)) * (.5 + .5 * noise(m.P, .09, 2)))[:, None]

    # Move exactly as the skin under it does, so a raised arm never comes through the strap.
    m.a.update(near(flat, SKIN, 6, m.N))
    m = clip(clip(m, neckline), armhole)
    m.smooth_normals()
    m.a['E'] = np.minimum(rim_distance(m, lambda P: P[:, 1] > 1.0), .05)
    m = edge_band(m, .005, -m.N)
    folds = Photo(BASE.image('tee'), BASE.part('Crewneck', 'tee'))
    F = folds.folds(1.5, 30)

    def paint(P, N, a):
        x, y, z = P.T
        th = np.arctan2(x, z)
        f = folds.at(F, P) * ramp(.1, .5, np.abs(N[:, 2])) * ramp(1.43, 1.38, y)  # above that the photo is a tee's collar
        bind = ramp(.0125, .0105, a['E'])
        hem = ramp(.963, .960, y)
        ribs = rib(th * .16, .0030)
        c = tint(WHITE, 1 + .55 * f - .055 * (1 - ribs) * (1 - bind) - .10 * line(a['E'] - .0118, .0011) * ramp(1.475, 1.455, y) - .10 * line(y - .961, .0010))
        return dict(color=c, height=.0045 * f + .00030 * ribs * (1 - bind) * (1 - hem) + .0007 * bind + .0003 * hem - .0006 * line(a['E'] - .0118, .001) * ramp(1.475, 1.455, y))
    finish('joker-tank', [('Tank', *painted(m, paint, rough=.9))])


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


# ---- legs -----------------------------------------------------------------------------------------------------
def denim_photo():
    front, back = Photo(BASE.image('tee'), BASE.part('Denim', 'front')), Photo(BASE.image('back'), BASE.part('Denim', 'back'))
    return front, back


def jeans():
    m = base('Denim')
    x, y, z = m.P.T
    c = leg_axis(y)
    out = unit(np.c_[x - np.sign(x) * c[:, 0], 0 * y, z - c[:, 2] - .01])
    m.a['P'] += out * (.012 * ramp(.21, .115, y))[:, None]  # the hem clears the shoe
    m.smooth_normals()
    front, back = denim_photo()
    F = {id(p): p.folds(.8, 60) for p in (front, back)}
    # rips, as the reference has them: thigh, above the knee, knee, on both legs  (leg, y, angle, half-width, half-height)
    rips = [(-1, .70, .20, .045, .012), (-1, .635, .23, .055, .016), (-1, .52, .25, .060, .020), (-1, .455, .22, .040, .010),
            (1, .72, .26, .040, .010), (1, .62, .22, .058, .018), (1, .505, .25, .055, .018), (1, .57, .29, .030, .009)]

    def paint(P, N, _):
        x, y, z = P.T
        a, r = leg(P)
        f, edge = both(front, back, P, N, lambda q: F[id(q)])
        f = np.clip(f, -.7, 1.2) * ramp(.938, .925, y)
        twill = noise(P, (.0012, .0035, .0012), 2)
        fade = line(y - .66, .10) * line(a - .23, .10) + .8 * line(y - .47, .06) * line(a - .25, .10)
        side = line(np.abs(a) * r * TAU, .0012) + .5 * line(np.abs(a) * r * TAU - .006, .0008)
        k = 1 + .55 * f + .10 * twill + .55 * fade * (.6 + .4 * noise(P, .02)) + .18 * noise(P, (.02, .05, .02), 3)
        c = tint(rgb(43, 42, 44), np.clip(k - .4 * side * (1 - edge), .35, 2.6))
        h = .0030 * np.clip(f, -.4, .6) + .00012 * twill - .0008 * side
        for s, ry, ra, w, t in rips:
            on = np.sign(x) == s
            u = (a - ra) * r * TAU
            v = y - ry - .12 * u * s + .006 * noise(P, .02)
            d = np.sqrt((u / w) ** 2 + (v / t) ** 2) + .25 * noise(P, .012)
            hole = on * ramp(1.05, .9, d)
            fray = on * ramp(1.75, 1.0, d) * (1 - hole)
            threads = ramp(.15, .6, np.sin(v * TAU / .0034 + 1.5 * noise(P, (.03, .004, .03))))
            skin = tint(rgb(24, 23, 24), .9 + .3 * noise(P, .02))
            c = mix(c, mix(skin, tint(rgb(176, 172, 168), .8 + .3 * noise(P, .006)), threads * .85), hole)
            c = mix(c, tint(rgb(150, 147, 145), 1 + 0 * y), fray * ramp(-.1, .5, noise(P, (.004, .014, .004))) * .75)
            h = h - .0022 * hole + .0009 * fray + .0008 * hole * threads
        return dict(color=c, height=h)
    finish('dizzy-jeans', [('Jeans', *painted(m, paint, 2048, rough=.86))])


def heap(P, seed):
    """Loose trouser cloth sitting on the shoe and breaking at the knee: a few uneven folds, none going all the way round."""
    a, _ = leg(P)
    out = np.zeros(len(P))
    for s in (-1, 1):
        rng = np.random.default_rng(seed + s)
        on = P[:, 0] * s > 0
        rows = [(y, 1.0) for y in np.arange(.135, .36, .027)] + [(y, .55) for y in (.40, .46, .50, .55, .61)] + [(y, .35) for y in (.70, .78, .83)]
        for y0, amp in rows:
            for _ in range(2):
                mid, wide = rng.random(), rng.uniform(.13, .30)
                da = (a - mid + .5) % 1 - .5
                slope = rng.choice([-1, 1]) * rng.uniform(.05, .22)
                d = P[:, 1] - (y0 + rng.uniform(-.012, .012) + slope * da + .25 * slope * np.abs(da))
                w = rng.uniform(.010, .017) * (1 + .5 * (amp < 1))
                # a fold is steeper under than over
                shape = np.exp(-(d / np.where(d > 0, w * 1.5, w * .8)) ** 2)
                out += on * amp * rng.uniform(.6, 1.1) * shape * np.exp(-(da / wide) ** 2 * 1.5)
    return out


def cargos(name, color):
    legs = base('Denim').parts()
    band = [p for p in legs if p.P[:, 1].min() > .8][0]
    legs = join(*[p for p in legs if p.P[:, 1].min() < .8])
    slim = join(legs, band)
    legs.relax(10, .5, hold=legs.rim() * 1.)  # the slim jeans' own creases go first
    side = np.sign(legs.P[:, 0])
    legs.a['O'] = legs.P.copy()
    x, y, z = legs.P.T
    c = leg_axis(y)
    dx, dz = np.abs(x) - c[:, 0], z - c[:, 2]
    a = np.arctan2(dz, dx) / TAU
    r = np.hypot(dx, dz)
    grow = np.interp(y, [.10, .13, .20, .30, .45, .60, .75, .86, .94], [.018, .034, .046, .046, .045, .041, .030, .014, 0])
    # folds over the shoe and behind the knee, long soft drapes above
    stack = .0135 * heap(legs.P, 7) * ramp(.10, .125, y) - .004 * ramp(.4, .2, y)
    drape = .009 * noise(legs.P + side[:, None] * 3, (.05, .22, .05), 2) * ramp(.92, .75, y)
    r2 = r + grow + stack + drape
    nx = c[:, 0] + r2 * np.cos(a * TAU)
    nx = np.where(nx < .012, .012 - .012 * np.tanh((.012 - nx) / .03), nx)  # legs do not cross the middle
    w = ramp(.86, .92, y)
    nx = nx * (1 - w) + np.abs(x) * w
    legs.a['P'][:, 0], legs.a['P'][:, 2] = side * nx, c[:, 2] + r2 * np.sin(a * TAU)
    legs.smooth_normals()

    # seat and front rise: one skin round both legs down to the crotch, closed underneath
    rows, nt = np.r_[np.linspace(.965, .845, 13), .832, .818, .803], 72
    th = np.arange(nt) * TAU / nt
    ring = []
    for y0 in rows:
        yy = min(y0, .925)
        q = legs.P[np.abs(legs.P[:, 1] - yy) < .012][:, [0, 2]]
        if y0 > .9:
            w = ramp(.90, .95, y0)
            q = np.concatenate([q, q * [-1, 1]])
            b0 = slim.P[np.abs(slim.P[:, 1] - min(y0, .955)) < .012][:, [0, 2]]
        h = q[ConvexHull(q).vertices]
        d = np.c_[np.sin(th), np.cos(th)]
        reach = lambda h: np.array([1 / max(np.max((e[:, 0] * v[0] + e[:, 1] * v[1]) / np.maximum(-e[:, 2], 1e-6)), 1e-6) for e in [ConvexHull(h).equations] for v in d])
        rr = reach(h)
        if y0 > .9:
            rr = rr * (1 - w) + (reach(b0) + .006) * w
        ring.append(rr + np.interp(y0, [.800, .835, .87, .90], [-.010, -.003, .0005, .003]))
    ring = np.array(ring)
    ring = (np.roll(ring, 1, 1) + 2 * ring + np.roll(ring, -1, 1)) / 4
    # the cloth dips between the legs, front and back
    dip = (line(np.sin(th), .22) * (.010 * (np.cos(th) > 0) + .016 * (np.cos(th) < 0)))[None] * ramp(.92, .84, rows)[:, None]
    ring -= dip
    G = np.stack([ring * np.sin(th), np.repeat(rows[:, None], nt, 1), ring * np.cos(th)], 2)
    G = np.concatenate([G, G[-1:] * [.5, 1, .5] - [0, .004, 0], G[-1:] * [0.02, 1, .02] - [0, .006, 0]])
    i = np.arange(len(G) * nt).reshape(len(G), nt)
    j = np.roll(i, -1, 1)
    T = np.concatenate([np.stack([i[:-1], i[1:], j[1:]], 2).reshape(-1, 3), np.stack([i[:-1], j[1:], j[:-1]], 2).reshape(-1, 3)])
    g = G.reshape(-1, 3)
    out = np.tile(np.c_[np.sin(th), 0 * th, np.cos(th)], (len(G), 1))
    band = Mesh(T, P=g, N=out, **near(g, slim, 24)).face_out()
    band.smooth_normals()
    # leg tops tuck in under it, and its lower edge takes the legs' shading so no line shows there
    n = legs.N.copy()
    y = legs.P[:, 1]
    legs.a['P'] -= legs.N * (.007 * ramp(.855, .905, y))[:, None]
    d, k = cKDTree(legs.P).query(band.P, k=4)
    w = ramp(.875, .845, band.P[:, 1]) * ramp(.014, .006, d[:, 0])
    band.a['N'] = unit(band.N * (1 - w)[:, None] + unit(n[k].sum(1)) * w[:, None])

    # cargo pockets: a bellows bag and a flap standing off the outside of each thigh
    pockets = []
    for s in (-1, 1):
        k = legs.P[:, 0] * s > 0
        LP = legs.P[k]
        la, lr = leg(LP)
        pts = np.concatenate([np.c_[la + o, LP[:, 1]] for o in (-1, 0, 1)])
        R = LinearNDInterpolator(pts * [.7, 1], np.tile(lr, 3))
        one = legs.take(k)
        for a0, a1, y0, y1, thick, kind in ((-.135, .135, .535, .755, .008, 0.), (-.145, .145, .700, .775, .012, 1.)):
            nu, nv = 25, 21 if kind == 0 else 11
            U, V = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
            U, V = U.ravel(), V.ravel()
            ang, yy = a0 + (a1 - a0) * U, y0 + (y1 - y0) * V
            yy = yy - (.012 * (1 - np.abs(2 * U - 1)) * (1 - V) if kind else 0)
            e = np.minimum(np.minimum(U, 1 - U) * (a1 - a0) * TAU * .12, np.minimum(V, 1 - V) * (y1 - y0))
            lift = np.where(e < 1e-6, -.006, thick * ramp(-.004, .014, e) + (.006 * np.sin(np.pi * U) * ramp(1, .3, V) if kind == 0 else 0))
            if kind:  # the flap is closed at the top and hangs open below
                lift = np.where((V < 1e-6), thick + .002, np.where(V > .999, -.004, thick * ramp(1.02, .85, V)))
                lift = np.where((U < 1e-6) | (U > .999), .004 * (V < .9), lift)
            smooth = R(np.c_[ang * .7, yy])
            rad = smooth + lift
            ax = leg_axis(yy)
            Q = np.c_[s * (ax[:, 0] + rad * np.cos(ang * TAU)), yy, ax[:, 2] + rad * np.sin(ang * TAU)]
            i = np.arange(nu * nv).reshape(nv, nu)
            T = np.concatenate([np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:]], 2).reshape(-1, 3), np.stack([i[:-1, :-1], i[1:, 1:], i[1:, :-1]], 2).reshape(-1, 3)])
            out = np.c_[s * np.cos(ang * TAU), 0 * yy, np.sin(ang * TAU)]
            g = Mesh(T, P=Q, N=out, **near(Q, one, 8)).face_out()
            g.smooth_normals()
            g.a['Q'] = np.c_[U * (a1 - a0) * TAU * .13, V * (y1 - y0), np.full(len(Q), 1 + kind), np.full(len(Q), (a1 - a0) * TAU * .13), np.full(len(Q), y1 - y0)]
            pockets.append(g)
    for p in (legs, band):
        p.a['Q'] = np.zeros((len(p.P), 5))
    band.a['O'] = band.P.copy()
    for p in pockets:
        p.a['O'] = p.P.copy()
    legs.a['B'], band.a['B'] = np.zeros(len(legs.P)), ramp(.915, .925, band.P[:, 1])
    for p in pockets:
        p.a['B'] = np.zeros(len(p.P))
    for p in (legs, band, *pockets):
        p.a['Y'] = np.full(len(p.P), float(p is band))
    m = join(legs, band, *pockets)

    def paint(P, N, at):
        x, y, z = P.T
        a, r = leg(P)
        arc = r * TAU
        q = at['Q']
        on = ramp(.5, .9, q[:, 2])
        flap = ramp(1.4, 1.6, q[:, 2])
        waist = at['B']
        seams = np.zeros(len(P))
        twill = noise(P, (.0014, .0030, .0014), 2)
        g = noise(P + np.sign(x)[:, None], (.035, .11, .035), 3)
        seams = np.maximum(seams, line(y - .919, .0016) * (at['Y'] > .5))
        crease = np.clip(heap(at['O'], 7), 0, 1.6) - .45 + .5 * noise(P, (.03, .02, .03), 2) * ramp(.5, .25, y)
        diag = np.sin((y * 9 + np.abs(a - .25) * 7 + 1.2 * noise(P, .15, 2)) * TAU) * ramp(.35, .5, y) * ramp(.9, .7, y)
        lines = np.zeros(len(P))

        def seam(d, w=1.0):
            nonlocal seams, lines
            seams = np.maximum(seams, line(d, .0013) * w)
            lines = np.maximum(lines, np.maximum(line(d - .005, .0007), .0) * w)
        leg_only = (1 - on) * (1 - waist)
        seam(np.abs(a) * arc, leg_only)
        seam((.5 - np.abs(a)) * arc, leg_only)
        ax = np.abs(x)
        seam(np.abs(ax - (.118 + (.90 - y) * .40)), leg_only * (z > .03) * ramp(.755, .76, y) * ramp(.905, .90, y))       # slash pockets
        seam(np.abs(np.hypot(x + .0, np.minimum(y - .86, 0) * .55) - .024), leg_only * (z > .05) * (x > 0) * ramp(.80, .81, y))    # fly
        bx, by = ax - .098, y - .815
        box = np.maximum(np.abs(bx) - .055, np.maximum(by - .055, -by - .062 + .25 * np.abs(bx)))
        seam(np.abs(box), leg_only * (z < -.03))                                                                          # back pockets
        seam(np.abs(y - .128), leg_only)
        # pocket bags: edge stitching, a centre pleat, flap edge
        e = np.minimum(np.minimum(q[:, 0], q[:, 3] - q[:, 0]), np.minimum(q[:, 1], q[:, 4] - q[:, 1]))
        seams = np.maximum(seams, on * line(e - .004, .0012) * .8)
        lines = np.maximum(lines, on * (line(e - .010, .0008) + flap * line(e - .015, .0008)))
        pleat = on * (1 - flap) * line(np.abs(q[:, 0] - q[:, 3] / 2) - .018, .0016)
        seams = np.maximum(seams, pleat * .7)
        belt = waist
        k = 1 + .16 * g + .24 * crease * leg_only + .10 * diag * leg_only + .05 * twill - .42 * seams + .10 * lines + .06 * noise(P, .004, 2)
        c = tint(color, np.clip(k, .4, 1.5))
        gathers = waist * np.sin(np.arctan2(x, z) * 70 + 2 * noise(P, .04))
        c = c * (1 + .08 * gathers * belt)[:, None]
        return dict(color=c, height=.0038 * g + .0030 * crease * leg_only + .0028 * diag * leg_only + .00014 * twill - .0013 * seams + .0005 * lines + .001 * gathers)
    finish(name, [('Cargos', *painted(m, paint, 2048, rough=.9))])


# ---- shoes ----------------------------------------------------------------------------------------------------
def shoes(name, body, toe, overlay, panel, sole, outsole, lace, lining):
    """A generic low-top cupsole: no brand marks or logo shapes."""
    m = base('LowTops', 'front back').split()
    c = np.array([.113, 0, .055])
    x, y, z = m.P.T
    s = np.sign(x)
    # crisp cupsole edge, a rounder toe
    side = np.c_[s * (np.abs(x) - c[0]), 0 * y, (z - c[2]) * .45]
    m.a['P'] += unit(side) * (.0035 * ramp(.036, .031, y) - .0025 * ramp(.034, .040, y) * ramp(.06, .045, y))[:, None]
    m.a['P'][:, 1] += .006 * line(z - .165, .03) * ramp(.035, .06, y)
    m.smooth_normals()
    laces = base('LowTops', 'sole')
    laces.a['P'] += laces.N * .0012
    laces.a['P'][:, 1] -= .001

    def paint(P, N, _):
        x, y, z = P.T
        u = np.abs(x) - c[0]            # - inside, + outside of the foot
        zz = z                          # heel -.087 .. toe .199
        grain = noise(P, .0014, 2)
        top = ramp(.25, .6, N[:, 1])
        layers = [(panel, np.ones(len(P)), 0.)]
        eyestay = ramp(.040, .037, np.abs(u) + .10 * np.clip(.10 - zz, -1, 0)) * ramp(.035, .040, zz) * ramp(.150, .146, zz) * ramp(.070, .075, y)
        vamp = ramp(.118, .121, zz - .25 * (y - .04))
        tip = ramp(.150, .153, zz + .35 * (y - .035) - 5.5 * u ** 2)
        heel = ramp(-.030, -.034, zz + .45 * (y - .035))
        foxing = ramp(.066, .063, y + .28 * np.clip(zz - .06, -1, .2)) * (1 - tip) * ramp(.045, .050, zz)
        collar = ramp(.116, .119, y - .10 * np.clip(-zz, -.02, 1)) * ramp(.045, .040, zz)
        tongue = ramp(.024, .022, np.abs(u)) * ramp(.035, .045, zz) * ramp(.140, .130, zz) * top
        layers += [(toe, vamp, .0), (overlay, tip * 1., .0012), (overlay, foxing, .0012), (body, heel, .0014), (body, eyestay, .0014), (lining, collar, -.0004), (toe, tongue, -.0010)]
        col, h, edge = tint(panel, 1 + 0 * y), np.zeros(len(P)), np.zeros(len(P))
        for tone, w, up in layers:
            col = mix(col, tint(tone, 1 + 0 * y), w)
            h = h * (1 - w) + up * w
            edge = np.maximum(edge * (1 - w), 4 * w * (1 - w) * (up != 0))
        dots = (vamp > .5) * (tip < .5) * (np.abs(u) < .028) * (zz > .138) * ramp(.0021, .0015, np.hypot((u + .1) % .0095 - .00475, (zz + .1) % .0095 - .00475)) * top
        col = col * (1 + .03 * grain - .45 * dots - .30 * edge)[:, None]
        # cupsole: stitched rim, textured toe and heel, coloured outsole
        so = ramp(.0345, .0335, y)
        ao = ramp(.040, .0345, y) * (1 - so)
        ridges = so * ramp(.012, .015, y) * ramp(.026, .023, y) * ((zz > .15) | (zz < -.055)) * (np.sin(np.arctan2(u, zz - .055) * 170) * .5 + .5)
        col = mix(col * (1 - .35 * ao)[:, None], tint(sole, 1 - .06 * ridges - .16 * line(y - .0300, .0008) - .10 * line(y - .0125, .0008)), so)
        col = mix(col, tint(outsole, 1 + 0 * y), ramp(.0105, .0095, y))
        stitch = so * line(y - .0300, .0007) * (np.sin(np.arctan2(u, zz - .055) * 260) > 0)
        return dict(color=col, height=h + .00006 * grain - .0008 * dots + .0007 * ridges + .0004 * stitch - .0010 * line(y - .0342, .0009))
    finish(name, [('Sneakers', *painted(m, paint, 1024, rough=.55)), ('Laces', laces, dict(factor=lace, rough=.85))])


# ---- waist bandana --------------------------------------------------------------------------------------------
def bandana():
    """Joker's flag: folded, tucked into the waistband over his right hip, hanging down the thigh."""
    cloth = base('Denim')
    pants = Source(os.path.join(ROOT, 'wardrobe/joker-cargos.glb')).part('Cargos')
    q = pants.P[(pants.P[:, 0] < .02) & (pants.P[:, 2] > -.02)]
    depth = LinearNDInterpolator(q[:, :2].round(5), q[:, 2])
    nu, nv = 19, 40
    U, V = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    U, V = U.ravel(), V.ravel()
    parts = []
    for layer, (x0, w0, w1, length, tail) in enumerate(((-.085, .046, .088, .30, .10), (-.098, .040, .070, .22, .09))):
        w = w0 + (w1 - w0) * ramp(0, .45, V)
        x = x0 - .012 * V + (U - .5) * w
        y = .972 - V * (length + tail * (1 - U if layer == 0 else U))
        pleat = .0065 * np.sin(U * TAU * 1.6 + .8 * layer + V * 1.2) * ramp(1.2, .1, V)
        n = np.array([[-.45, 0, .9]])
        z = np.empty(len(x))
        for v in np.unique(V):  # hang from the fullest part of the thigh above, like cloth does
            k = V == v
            zz = depth(np.c_[x[k], np.minimum(y[k], .945)])
            z[k] = np.nan_to_num(zz, nan=np.nanmax(zz) if np.isfinite(zz).any() else .1)
        Z = z.reshape(nv, nu)
        Z = np.maximum.accumulate(Z - np.linspace(0, .02, nv)[:, None], 0) + np.linspace(0, .02, nv)[:, None]
        P = np.c_[x, y, Z.ravel()] + n * (.010 - .005 * layer + pleat + .006 * ramp(0, .15, V) * ramp(.5, .1, V))[:, None]
        i = np.arange(nu * nv).reshape(nv, nu)
        T = np.concatenate([np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:]], 2).reshape(-1, 3), np.stack([i[:-1, :-1], i[1:, 1:], i[:-1, 1:]], 2).reshape(-1, 3)])
        m = Mesh(T, P=P, N=np.repeat(n, len(P), 0), **near(P, cloth, 12))
        m.a['C'] *= 0
        m.smooth_normals()
        # where on the square of cloth this is, folded corner to corner
        d = V * (length + tail) / .41
        m.a['S'] = np.c_[.04 + d * .90 + (U - .5) * .26, .04 + d * .90 - (U - .5) * .26] if layer == 0 else np.c_[.95 - (U * .24), .1 + d * .8]
        parts.append(m)
    m = join(*parts)
    light, dark = art.paisley()

    def paint(P, N, a):
        s = np.clip(a['S'], 0, 1).T * (light.shape[0] - 1)
        l, d = (map_coordinates(k, [s[1], s[0]], order=1) for k in (light, dark))
        g = noise(P, (.012, .05, .012), 2)
        c = tint(YELLOW, 1 + .12 * g)
        c = mix(mix(c, tint(GOLD_LINE, 1 + 0 * g), l * .9), tint(rgb(74, 48, 14), 1 + 0 * g), d * .95)
        return dict(color=c, height=.0012 * g + .00008 * weave(P[:, 0], P[:, 1], .0016))
    finish('joker-bandana', [('Bandana', *painted(m, paint, 1024, rough=.9))])


PIECES = {
    'joker-skin': joker_skin, 'joker-tank': tank, 'joker-cargos': lambda: cargos('joker-cargos', KHAKI), 'joker-bandana': bandana,
    'joker-shoes': lambda: shoes('joker-shoes', YELLOW, WHITE, YELLOW, YELLOW, WHITE, YELLOW, WHITE, WHITE),
    'dizzy-jacket': jacket, 'dizzy-tee': tee, 'dizzy-jeans': jeans,
    'dizzy-shoes': lambda: shoes('dizzy-shoes', YELLOW, YELLOW, BLACK, WHITE, WHITE, YELLOW, WHITE, BLACK),
    'canon-hoodie': pullover, 'canon-cargos': lambda: cargos('canon-cargos', rgb(31, 30, 31)), 'canon-arms': canon_skin,
    'canon-shoes': lambda: shoes('canon-shoes', *[rgb(30, 30, 31)] * 4, rgb(24, 24, 25), rgb(20, 20, 21), rgb(26, 26, 27), rgb(22, 22, 23)),
}
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name]()

"""The pieces of Drop 01 that show skin, drawn by Vesper: python3 drop01_bare.py [piece ...]

Cargo shorts and the pleated skirt bring the bare legs under them, as a mesh called Skin that wear.js tints to the wearer.
"""
import os
import sys
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
import cut
import shoe
from cloth import Mesh, clip, edge_band, join, near, noise, outward, ramp, unit
from pieces import SKIN, base, finish, mix, painted, rgb, skin_piece, slim_neck, tint
from shade import openness
from trousers import build, grid_faces

TAU = 2 * np.pi
STEEL = rgb(200, 200, 204)
line = lambda d, w: np.exp(-(d / w) ** 2)
dash = lambda s: ramp(-.35, .1, np.sin(s * TAU / .0042))


# ---- legs -----------------------------------------------------------------------------------------------------
def legs(top, shorts=None):
    """Bare legs from the ankle up to `top`, in the grey wear.js tints. shorts: height down to which tight black shorts cover them."""
    m = clip(SKIN.copy(), lambda P: np.minimum(np.minimum(top - P[:, 1], P[:, 1] - .142), .235 - np.abs(P[:, 0])))      # not the hands beside them
    m.smooth_normals()
    m.a['P'] -= m.N * (.005 * ramp(.185, .150, m.P[:, 1]))[:, None]                               # into the sock

    def paint(P, N, _):
        x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
        pores, front = noise(P, .0018, 2), ramp(-.1, .5, N[:, 2])
        cap = np.hypot((x - .112) / .042, (y - .505) / .050)
        knee = front * (line(cap - .95, .5) * -.035 + ramp(1.2, .2, cap) * .02)
        back = (1 - front) * line(y - .50, .010) * -.10
        shin = front * line(x - .105, .012) * ramp(.42, .36, y) * ramp(.14, .2, y) * .05
        c = tint(rgb(186, 186, 186), 1 + .05 * noise(P, .04) + .035 * pores + knee + back + shin)
        h = pores * .00006 + .0010 * front * ramp(1.4, .3, cap)
        if shorts:
            on = ramp(shorts - .001, shorts + .001, y)
            c = mix(c, tint(rgb(26, 26, 28), 1 + .1 * noise(P, .002, 2)), on)
            h = h + .0012 * on
        return dict(color=c, height=h)
    m, mat = painted(m, paint, 1024, name='skin_tone', rough=.62)
    mat.pop('normal')                                 # a second picture is not worth its place in a phone's memory
    return [('Skin', m, mat)]


# ---- M06: olive cargo shorts ----------------------------------------------------------------------------------
def canvas(a, c, h):
    """Heavy olive canvas, washed pale on its edges, with a seam round each leg above the hem."""
    row, on = a['row'], a['leg']
    d = (row - 34.6) * cut.STEP
    sewn = on * line(d, .0011)
    thread = on * (line(d - .0025, .0007) + line(d - .0080, .0007)) * dash(a['t'])
    c = c * (1 - .45 * sewn)[:, None]
    c = mix(c, tint(rgb(140, 138, 108), 1 + 0 * row), np.clip(thread, 0, 1) * .7)
    old = np.clip(noise(np.c_[a['s'], a['t'], a['sd']], (.05, .03, 1), 3), 0, 1)
    return c * (1 + .28 * old + .16 * line(row - 41, 1.2) * on)[:, None], h - .0008 * sewn


SHORTS = dict(
    name='cargo-shorts', cut=dict(girths=(.72, .73, .74, .75, .75, .75), slack=.07, seed=12, rows=42, cuff=0, bag=(17, 33, 12, 31), hem=.470, seat=1.02),
    cloth=rgb(74, 73, 51), worn=rgb(112, 110, 84), thread=rgb(134, 132, 104), shade=(.42, .40, .32), stud=rgb(168, 166, 160), soft=1.4, art=canvas,
    **{'with': lambda: legs(.66)})


# ---- W05: pleated denim skirt ---------------------------------------------------------------------------------
PLEATS, TOP, YOKE, HEM = 22, .962, .905, .672


def skirt_grid():
    """(points, smooth points without pleats, pattern place) as rows x columns, closed round."""
    y = np.r_[np.linspace(TOP, YOKE, 6), np.linspace(YOKE, HEM, 18)[1:]]
    phase, lift = np.array([0, .30, .62, .93]), np.array([0, .30, .64, 1.])
    f = ((np.arange(PLEATS)[:, None] + phase) / PLEATS).ravel()
    out = np.tile(lift, PLEATS)
    P, F = [], []
    for v in y:
        half = cut.hip_loop(max(v, .865), 200, 1.015)
        loop = np.r_[half, half[-2:0:-1] * [-1, 1]]
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[loop, loop[:1]], axis=0), axis=1))]
        k = 1 + .30 * np.clip((.875 - v) / .2, 0, 2) ** .9
        at = np.stack([np.interp(f * d[-1], d, np.r_[loop[:, c], loop[:1, c]]) for c in (0, 1)], 1)
        mid = np.array([0, -.012])
        n = unit((at - mid) * [.8, 1])
        flat = (at - mid) * k + mid
        fall = .004 * np.sin(f * TAU * 5 + 1) * ramp(YOKE, HEM, v)
        deep = .0215 * ramp(YOKE + .004, HEM + .05, v)
        q = flat + n * (deep * (out - .5) + fall)[:, None]
        F.append(np.c_[flat[:, 0], 0 * f + v, flat[:, 1]])
        P.append(np.c_[q[:, 0], 0 * f + v, q[:, 1]])
    return np.array(P), np.array(F), y, f


def hang_weights(F):
    """It swings from the hips, but each thigh carries the cloth over it; the change from one leg to the other is gradual."""
    r, c = F.shape[:2]
    q = near(F.reshape(-1, 3), SKIN, 16)
    full = np.zeros((r * c, 68), np.float32)
    for k in range(4):
        np.add.at(full, (np.arange(r * c), q['J'][:, k]), q['W'][:, k])
    full = full.reshape(r, c, 68)
    wide = gaussian_filter1d(full, 7, axis=1, mode='wrap')
    k = ramp(.90, .82, F[..., 1])[..., None]
    from cloth import four
    J, W = four((full * (1 - k) + wide * k).reshape(-1, 68))
    return dict(J=J, W=W, C=np.zeros((r * c, q['C'].shape[1]), np.float32))


def links(path, size=.0125, wire=.0017):
    """A chain of round-wire links along the points `path`, turned a quarter each time."""
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    n = max(2, int(d[-1] / (size * .74)))
    out = []
    for i in range(n):
        s = (i + .5) / n * d[-1]
        at = lambda u: np.array([np.interp(u, d, path[:, k]) for k in range(3)])
        c, way = at(s), unit((at(s + .003) - at(s - .003))[None])[0]
        side = unit(np.cross(way, [0, .2, 1.])[None])[0]
        up = np.cross(way, side)
        a = side if i % 2 else up * .8 + side * .6
        g = np.arange(10) / 10 * TAU
        ring = c + np.cos(g)[:, None] * way * size * .5 + np.sin(g)[:, None] * a * size * .33
        nn = np.cross(way, a)
        o = unit(ring - c)
        h = np.arange(5) / 5 * TAU
        p = (ring[:, None] + wire * (np.cos(h)[None, :, None] * o[:, None] + np.sin(h)[None, :, None] * nn)).reshape(-1, 3)
        ix = np.arange(50).reshape(10, 5)
        ix = np.c_[ix, ix[:, :1]]
        ix = np.r_[ix, ix[:1]]
        q = np.stack([ix[:-1, :-1], ix[:-1, 1:], ix[1:, 1:], ix[1:, :-1]], 2).reshape(-1, 4)
        out.append(solid(p, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.repeat(ring, 5, 0)))
    return out


def solid(p, t, inside):
    m = Mesh(t, P=p, N=0 * p).smooth_normals()
    if ((m.P - inside) * m.N).sum() < 0:
        m.T, m.a['N'] = m.T[:, ::-1], -m.N
    return m


def die(c, size, turn):
    """A die with its pips: (steel, black)."""
    a, b = np.cos(turn), np.sin(turn)
    R = np.array([[a, -b, 0], [b, a, 0], [0, 0, 1.]]) @ np.array([[1, 0, 0], [0, .92, -.39], [0, .39, .92]])
    body, pips = [], []
    spots = {1: [(0, 0)], 2: [(-1, -1), (1, 1)], 3: [(-1, -1), (0, 0), (1, 1)], 4: [(-1, -1), (1, 1), (-1, 1), (1, -1)], 5: [(-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)], 6: [(-1, -1), (1, 1), (-1, 1), (1, -1), (-1, 0), (1, 0)]}
    for k, (ax, s) in enumerate([(2, 1), (0, 1), (1, 1), (0, -1), (1, -1), (2, -1)]):
        n = np.eye(3)[ax] * s
        u = np.eye(3)[(ax + 1) % 3]
        v = np.cross(n, u)
        q = np.array([n * .5 + (i * u + j * v) * .5 for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]) * size
        body.append(Mesh(np.array([[0, 1, 2], [0, 2, 3]]), P=q @ R.T + c, N=np.repeat([R @ n], 4, 0)))
        for i, j in spots[k + 1]:
            g = np.arange(8) / 8 * TAU
            e = np.r_[[n * .505], n * .505 + (np.cos(g)[:, None] * u + np.sin(g)[:, None] * v) * .095] + (i * u + j * v) * .26
            pips.append(Mesh(np.array([[0, 1 + z, 1 + (z + 1) % 8] for z in range(8)]), P=e * size @ R.T + c, N=np.repeat([R @ n], 9, 0)))
    return body, pips


def skirt(name='dice-skirt', cloth_=rgb(52, 52, 55), worn=rgb(112, 111, 112), sewn=rgb(150, 148, 146), dark=.32, extra=None, hang_on=None):
    """extra(x, y, z, s, colour, height) paints more on it; hang_on(cloth, front) -> what hangs from it, instead of the chains and dice."""
    P, F, y, f = skirt_grid()
    r, c = P.shape[:2]
    m = Mesh(grid_faces(r, c + 1), P=np.concatenate([P, P[:, :1]], 1).reshape(-1, 3), N=np.zeros((r * (c + 1), 3)))
    w = hang_weights(F)
    ring = np.arange(r * c).reshape(r, c)
    ix = np.c_[ring, ring[:, :1]].ravel()
    for k, v in w.items():
        m.a[k] = v[ix]
    m.a['S'] = np.stack([np.repeat(y, c + 1), np.tile(np.r_[f, 1], r)], 1)
    m.smooth_normals()
    if (m.N * (m.P - [0, .8, -.012]) * [1, 0, 1]).sum() < 0:
        m.T, m.a['N'] = m.T[:, ::-1], -m.N
    a = m.N[np.arange(r) * (c + 1)] + m.N[np.arange(r) * (c + 1) + c]                    # one normal where the round closes
    m.a['N'][np.arange(r) * (c + 1)] = m.a['N'][np.arange(r) * (c + 1) + c] = unit(a)
    cloth = m.copy()
    m = edge_band(m, .003, -m.N)
    m.a['A'] = openness(m.P, m.N, [(cloth.P, cloth.T)], reach=.05)

    def paint(P, N, a):
        y, f = a['S'].T
        s = f * 1.15
        twill, grain = np.sin((y + s * 1.7) * TAU / .0030) * .5 + .5, noise(np.c_[s, y, 0 * y], (.004, .02, 1), 3)
        k = f * PLEATS
        crisp = ramp(YOKE + .002, YOKE - .010, y)
        valley = np.exp(-(k % 1) / .16) * crisp
        weave = 1 + .06 * (twill - .5) + .09 * grain
        c = tint(cloth_, weave * (1 - .55 * valley))
        old = np.clip(line((1 - k % 1) / PLEATS * 1.15 - .004, .0022) * crisp * .9 + line(y - HEM, .007) * .8 + line(y - TOP, .004) * .6 + .12 * ramp(.1, .7, grain), 0, 1)
        c = mix(c, tint(worn, weave), old * .7)
        h = .0001 * twill
        thread = 0 * y
        for d, on in ((y - (TOP - .034), y < 9), (y - YOKE, y < 9), (y - (HEM + .016), y < 9)):
            c = c * (1 - .5 * line(d, .0012) * on)[:, None]
            h = h - .0008 * line(d, .0012)
            thread = thread + (line(d - .003, .0007) + line(d - .009, .0007)) * dash(s)
        # fly, front pockets
        x, z = P[:, 0], P[:, 2]
        front = z > 0
        fly = front * (y < TOP - .034) * (y > YOKE - .035)
        thread = thread + fly * line(np.hypot(np.maximum(x, 0) - .026, 0 * x), .0007) * (x > 0) * dash(y)
        c = c * (1 - .5 * fly * line(x, .0012))[:, None]
        scoop = np.hypot((np.abs(x) - .165) / .062, (y - (TOP - .032)) / .040) - 1
        thread = thread + front * (y < TOP - .034) * (line(scoop, .02) + line(scoop - .14, .02)) * dash(s + y)
        c = c * (1 - .45 * front * (y < TOP - .034) * line(scoop + .06, .03))[:, None]
        c = mix(c, tint(sewn, 1 + 0 * y), np.clip(thread, 0, 1) * .6)
        if extra:
            c, h = extra(x, y, z, s, c, h)
        d = (ramp(1.0, .2, a['A']) ** .85)[:, None]
        return dict(color=c * (1 - d + d * dark), height=h + .0003 * np.clip(thread, 0, 1))
    # hardware: a button, two ring bolts, two chains between them and a pair of dice
    hold = cKDTree(cloth.P)
    front = lambda x, h: cloth.P[[np.argmin(np.abs(cloth.P[:, 0] - q) + 2 * np.abs(cloth.P[:, 1] - v) + 9 * (cloth.P[:, 2] < 0)) for q, v in zip(np.atleast_1d(x), np.atleast_1d(h))]]
    ends = front([-.105, .105], [.925, .925]) + [0, 0, .006]

    def swag(drop):
        u = np.linspace(0, 1, 25)
        q = ends[0] * (1 - u)[:, None] + ends[1] * u[:, None]
        q[:, 1] -= drop * 4 * u * (1 - u)
        d, i = cKDTree(cloth.P[cloth.P[:, 2] > 0][:, :2]).query(q[:, :2], k=6)
        q[:, 2] = gaussian_filter1d(cloth.P[cloth.P[:, 2] > 0][i][:, :, 2].max(1), 2) + .0045
        return q
    tail = np.stack([ends[1] + [.004, 0, .002], ends[1] + [.006, -.075, .020]])
    steel = hang_on(cloth, front) if hang_on else links(swag(.055)) + links(swag(.095)) + links(tail)
    black = []
    for e, (off, turn) in enumerate(() if hang_on else (((0, -.086, .024), .3), ((.008, -.110, .030), -.5))):
        b, p = die(ends[1] + off, .019, turn)
        steel += b
        black += p
    g = np.arange(14) / 14 * TAU
    btn = front(0, TOP - .017)[0] + [0, 0, .003]
    disc = Mesh(np.array([[0, 1 + z, 1 + (z + 1) % 14] for z in range(14)]), P=np.r_[[btn + [0, 0, .003]], btn + np.c_[np.cos(g), np.sin(g), 0 * g] * .0085], N=np.repeat([[0, 0, 1.]], 15, 0))
    disc.a['N'][1:] = unit(np.c_[np.cos(g), np.sin(g), 0 * g + .6])
    metal, pips = join(*steel, disc), join(*black) if black else None
    ref = Mesh(cloth.T, P=cloth.P, N=cloth.N, J=cloth.J, W=cloth.W, C=cloth.C)
    for q in (metal, pips) if black else (metal,):
        root = q.P.copy()
        low = root[:, 1] < .86                                    # what dangles hangs from its ring
        if not hang_on:
            root[low & (root[:, 0] > .09)] = ends[1]
        q.a.update(near(root, ref, 6))
    m, mat = painted(m, paint, 1024 if os.environ.get('DRAFT') else 2048, rough=.86)
    for q in 'SA':
        m.a.pop(q)
    more = [('Pips', pips, dict(name='pips', factor=rgb(20, 20, 22), rough=.5))] if black else []
    finish(name, [('Skirt', m, mat), ('Hardware', metal, dict(name='jewel-steel', factor=STEEL, metal=1, rough=.28)), *more, *legs(.93, .745)])


# ---- W08: platform boots --------------------------------------------------------------------------------------
DROP, RIM, ANKLE, SHAFT = -.045, .030, .135, .425


def boots():
    nf = 96
    f = np.arange(nf) / nf
    o = shoe.outline(f, [0, 1])
    leg = SKIN.P[(SKIN.P[:, 0] > 0) & (SKIN.P[:, 1] < .5)] - [shoe.CX, 0, 0]
    way = np.c_[np.sin(f * TAU), -np.cos(f * TAU)]

    def ring(y):
        near_ = leg[np.abs(leg[:, 1] - y) < .016]
        mid = (near_.max(0) + near_.min(0))[[0, 2]] / 2
        q = near_[:, [0, 2]] - mid
        r = np.array([np.max(q @ w) for w in way])                     # its outline from outside: no hollows
        r = gaussian_filter1d(r, 5, mode='wrap')
        return mid + way * (r + .0085 + .004 * ramp(.30, SHAFT, y))[:, None]
    ys = np.linspace(ANKLE, SHAFT, 24)
    R = gaussian_filter1d(np.stack([ring(y) for y in ys]), 1.5, axis=0, mode='nearest')
    rows, S = [], []
    a, b = np.c_[o[:, 0], RIM + shoe.spring(o[:, 1]), o[:, 1]], np.c_[R[0][:, 0], 0 * f + ANKLE, R[0][:, 1]]
    out = unit((a - b) * [1, 0, 1])
    d = np.linalg.norm(a - b, axis=1, keepdims=True)
    toe = ramp(.25, .42, f) * ramp(.75, .58, f)
    s = d * (np.array([0, 1, 0]) * (1.0 + .35 * toe)[:, None] + out * .16)
    e = d * (np.array([0, 1, 0]) * (1.0 + .25 * toe)[:, None] - out * (.10 + .55 * toe)[:, None])
    for t in np.linspace(0, 1, 18)[:-1]:
        h = 2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2
        rows.append(a * h[0] + s * h[1] + b * h[2] + e * h[3])
    for q, y in zip(R, ys):
        # leather settles at the ankle in a few soft rolls
        soft = ramp(.10, .15, y) * ramp(.30, .19, y)
        roll = .0045 * soft * np.sin(y * TAU / .040 + 1.3 * np.sin(f * TAU + 1) + .8 * np.sin(2 * f * TAU))
        n = unit(q - q.mean(0))
        p = q + n * (roll + .002 * soft)[:, None]
        rows.append(np.c_[p[:, 0], 0 * f + y + .010 * np.cos(f * TAU) * -ramp(.38, SHAFT, y), p[:, 1]])
    inner = rows[-1]
    rows += [inner - np.c_[way[:, 0], 0 * f, way[:, 1]] * .003, rows[-4] - np.c_[way[:, 0], 0 * f, way[:, 1]] * .005]
    mid = np.array([0, .1, .02])
    upper = shoe._outward(shoe._sheet(np.concatenate(rows), len(rows), nf, True, 0, f=np.tile(f, len(rows)), t=np.repeat(np.arange(len(rows)), nf)), mid)
    # platform: one slab under the ball of the foot, a block under the heel, daylight between them
    tan = np.roll(o, -1, 0) - np.roll(o, 1, 0)
    n = unit(np.c_[-tan[:, 1], tan[:, 0]])
    n *= np.sign((n * (o - [0, .05])).sum(1).mean())
    u = (o[:, 1] + .082) / .275
    gap = ramp(.335, .345, u) * ramp(.505, .480, u)
    low = DROP + (.052 - .020 * ramp(.44, .505, u)) * gap + .012 * ramp(.86, 1.0, u)
    lug = np.sin(o[:, 1] / .0115 * np.pi) > .1
    base_ = []
    for k, off in ((1.04, -.003), (1.03, .0035), (.96, .0055), (.80, .006), (.74, .0045), (.68, .006), (.45, .005), (.22, .005), (.20, .0062), (0, .0062)):
        yy = low + (RIM + shoe.spring(o[:, 1]) - low) * k
        cutin = .0045 * (~lug) * (k <= .2) * (1 - gap)
        q = o + n * (off - cutin)[:, None]
        base_.append(np.c_[q[:, 0], yy, q[:, 1]])
    base_.append(np.c_[o[:, 0] * .5, low, o[:, 1]])
    base_.append(np.c_[o[:, 0] * .02, low, o[:, 1]])
    sole = shoe._outward(shoe._sheet(np.concatenate(base_), len(base_), nf, True, 1, f=np.tile(f, len(base_)), t=np.concatenate(base_)[:, 1]), np.array([0, 0, .05]))
    m = join(upper, sole)
    m.a['P'] = m.P + [shoe.CX, 0, 0]
    m.a['A'] = openness(m.P, m.N, [(m.P, m.T)], reach=.05)

    def on(m):
        q = m.P * [1, 1, 1]
        foot, shin = near(np.maximum(q, [-9, .012, -9]), base('LowTops'), 8), near(q, SKIN, 10)
        k = ramp(.085, .150, q[:, 1])
        full = np.zeros((len(q), 68), np.float32)
        r = np.arange(len(q))
        for w, g in ((1 - k, foot), (k, shin)):
            for c in range(4):
                np.add.at(full, (r, g['J'][:, c]), g['W'][:, c] * w)
        from cloth import four
        m.a['J'], m.a['W'] = four(full)
        m.a['C'] = shin['C'] * k[:, None]

    def paint(P, N, a):
        f, t, part = a['Q'].T
        x, y, z = P[:, 0] - shoe.CX, P[:, 1], P[:, 2]
        up = np.round(part) == 0
        grain, wide = noise(P, .0018, 2), noise(P, (.05, .03, .05), 3)
        c = tint(rgb(33, 31, 32), 1 + .10 * grain + .25 * np.clip(wide, 0, 1))
        h = .00005 * grain + .0010 * noise(P, (.03, .012, .03), 2) * ramp(.09, .13, y) * ramp(.30, .22, y)
        # a seam up the back and the inside zip, one over the instep
        vamp = y - (.105 + .035 * np.cos(f * TAU))
        for d, where in ((np.minimum(f, 1 - f) * .26, y > .05), (vamp, up), (y - (SHAFT - .014), up)):
            c = c * (1 - .5 * where * line(d, .0011))[:, None]
            c = mix(c, tint(rgb(74, 71, 71), 1 + 0 * f), where * line(d - .0035, .0007) * dash(x + y + z + f * .2) * .7)
            h = h - .0009 * where * line(d, .0011)
        zip_ = (f - .80) * .26
        on_zip = (y > .06) * (y < SHAFT - .006)
        teeth = on_zip * ramp(.0026, .0020, np.abs(zip_))
        c = mix(c, tint(rgb(92, 91, 93), 1 + .5 * (np.sin(y * TAU / .0028) > 0)), teeth)
        h = h - .0008 * on_zip * line(np.abs(zip_) - .005, .001)
        rub = tint(rgb(25, 25, 27), 1 + .06 * grain - .4 * line(t - .0185, .0012))
        c = np.where(up[:, None], c, rub)
        d = (ramp(1.0, .15, a['A']) ** .8)[:, None]
        return dict(color=c * (1 - d + d * .4), height=np.where(up, h, 0))
    on(m)
    m, mat = painted(m, paint, 2048, rough=.34)
    mat['color'] = mat['color'].resize((1024, 1024), 1)
    r = m.copy()
    r.a['P'][:, 0] *= -1
    r.a['N'][:, 0] *= -1
    r.T = r.T[:, ::-1]
    on(r)
    for q in 'QA':
        m.a.pop(q), r.a.pop(q)
    finish('platform-boots', [('Boots', join(m, r), mat)])


# ---- W03: one-shoulder ring top -------------------------------------------------------------------------------
STRAP = .098


def ring_cut(P):
    """How far inside the top a point is: under a line that climbs from his right armpit to the left shoulder, plus the strap."""
    x, y, z = P.T
    bow = 1.352 + .30 * (x + .155) + .55 * np.maximum(x + .02, 0) ** 1.3
    top = np.minimum(bow, 1.452) - y
    side = np.minimum(.160 + .075 * np.clip((1.40 - y) / .145, 0, 1) ** 2.2 - np.abs(x), .1)
    side = np.where(y < 1.25, .1, side)
    band = np.minimum(.0195 - np.abs(x - STRAP), y - 1.40)
    return np.maximum(np.minimum(top, side), np.where(y > 1.40, band, -1))


def ring_top():
    m = base('Crewneck', 'tee').parts()[0].split()
    d, n = outward(m.P, SKIN)
    m.a['P'] -= (d - .006)[:, None] * n
    m.relax(10, .5, hold=m.rim() * 1.)
    d, n = outward(m.P, SKIN)
    flat = m.P - n * d[:, None]
    m.a.update(near(flat, SKIN, 6, m.N))
    m.a['P'] = slim_neck(flat) + n * .0052
    m = clip(clip(m, lambda P: ring_cut(P)), lambda P: P[:, 1] - .925)
    m.smooth_normals()
    knot = np.array([STRAP, 1.437])
    front = m.P[(m.N[:, 2] > .2)]
    at = front[np.argmin(np.hypot(front[:, 0] - knot[0], front[:, 1] - knot[1]))]

    def gathers(P, N):
        """Soft rolls across the waist, and folds that run from the ring."""
        x, y, z = P.T
        side = np.arctan2(x, z)
        roll = np.sin((y + .018 * np.sin(side * 2 + 1) + .010 * noise(P, .08, 2)) * TAU / .034) * ramp(1.27, 1.20, y) * ramp(.95, 1.0, y)
        r, g = np.hypot(x - knot[0], y - knot[1]), np.arctan2(x - knot[0], knot[1] - y)
        fan = np.sin(g * 15) * ramp(.20, .03, r) * ramp(.010, .03, r) * (y < 1.45)
        return .0022 * np.maximum(roll, -.4) + .0022 * fan
    m.a['P'] = m.P + m.N * gathers(m.P, m.N)[:, None]
    m.smooth_normals()
    m.a['E'] = np.clip(np.minimum(ring_cut(m.P), .05), 0, .05)
    body = m.copy()
    m.a['A'] = openness(m.P, m.N, [(m.P, m.T)], reach=.03)
    m = edge_band(m, .003, -m.N)

    def paint(P, N, a):
        x, y, z = P.T
        s = np.arctan2(x, z + .01) * .16
        rib = np.sin(s * TAU / .0046) * .5 + .5
        k = 1 - .26 * (1 - rib) + .05 * noise(P, .0015, 2)
        c = tint(rgb(70, 46, 39), k)
        sewn = line(a['E'] - .011, .0009)
        c = c * (1 - .3 * sewn)[:, None]
        d = (ramp(1.0, .3, a['A']) ** .8)[:, None]
        return dict(color=c * (1 - d + d * .5), height=.00045 * rib - .0005 * sewn + .35 * gathers(P, N))
    n = unit(np.array([[.12, .25, 1.]]))[0]
    g, h = np.arange(28) / 28 * TAU, np.arange(8) / 8 * TAU
    u = unit(np.cross([0, 1., 0], n)[None])[0]
    v = np.cross(n, u)
    c0 = at + n * .005
    o = np.cos(g)[:, None] * u + np.sin(g)[:, None] * v
    p = (c0 + o * .0205)[:, None] + .0026 * (np.cos(h)[None, :, None] * o[:, None] + np.sin(h)[None, :, None] * n)
    ix = np.arange(28 * 8).reshape(28, 8)
    ix = np.c_[ix, ix[:, :1]]
    ix = np.r_[ix, ix[:1]]
    q = np.stack([ix[:-1, :-1], ix[:-1, 1:], ix[1:, 1:], ix[1:, :-1]], 2).reshape(-1, 4)
    hoop = solid(p.reshape(-1, 3), np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.repeat(c0 + o * .0205, 8, 0))
    hoop.a.update(near(np.repeat([at], len(hoop.P), 0), body, 6))
    m, mat = painted(m, paint, 2048, rough=.9)
    mat['color'] = mat['color'].resize((1024, 1024), 1)
    for q in 'AE':
        m.a.pop(q)
    finish('ring-top', [('RingTop', m, mat), ('Ring', hoop, dict(name='jewel-steel', factor=STEEL, metal=1, rough=.25))])
    finish('bare-shoulder', [('Skin', *skin_piece(-1, 0, True, under=ring_cut))])


PIECES = {'cargo-shorts': lambda: build(SHORTS), 'dice-skirt': skirt, 'platform-boots': boots, 'ring-top': ring_top}
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name]()

"""Stixx City Police: patrol, tactical, narcotics and detective (Keith's picture of 2026-12-28), cut and draped.

    python3 police_art.py                 the shield, patches and lettering
    python3 police.py [piece ...]         (no name builds all; one or two minutes each)

The hard things on a uniform (belts, holster, radios, camera) come from kit.py. The peaked cap and the badges on chains are
made in code: wardrobe/makers.js.
"""
import sys
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from scipy.spatial import cKDTree
import kit
import trousers
from cloth import Mesh, join, near, noise, outward, ramp, unit
from drop01 import rubbed
from drop01_shoes import along, chunky, panels
from drop02 import heel, low_heel, patch_pocket, stay, strap
from jackets import ARM, Cut, cords, crew, even_neck, ribbing, seams, sleeve, standoff, stitched, tee_hang, zipper
from jackets import along as down_the_arm
from kit import BRASS, OXBLOOD, Waist
from outfits import sneakers
from pieces import SKIN, arm, finish, line, mix, rgb, slim_neck, tint
from prints import lay
from tops import dressed, hang, sew, shell
from trousers import build, grid_faces

TAU = 2 * np.pi
IVORY, OLIVE, FOREST = rgb(214, 199, 170), rgb(70, 66, 45), rgb(36, 43, 32)
ACROSS = .062 * TAU                                   # metres round a sleeve in one turn


# ---- trousers -------------------------------------------------------------------------------------------------
def pressed(a, c, h, soft=1.):
    """A crease ironed down the front and back of each leg."""
    d = np.minimum(np.abs(a['col'] - 11.5), np.abs(a['col'] - 34.5)) * .012
    k = a['leg'] * (a['row'] > 5) * line(d, .0016) * soft
    return c * (1 + .16 * k)[:, None], h + .0011 * k


def piped(a, c, h):
    c, h = pressed(a, c, h)
    d = np.abs(a['col'] - 23) * .012
    k = a['leg'] * ramp(.0118, .0111, d) * (a['row'] > 3.2)
    c = mix(c, tint(rgb(104, 28, 42), 1 + .06 * a['twill'] - .35 * line(d - .0118, .0011)), k)
    return c, h + .0005 * k


PATROL = dict(
    name='patrol-trousers', cut=dict(girths=(.66, .62, .54, .505, .485, .475), slack=.012, seed=61, rows=74, cuff=0, bag=None, hem=.098, seat=.985),
    cloth=rgb(36, 41, 32), worn=rgb(54, 59, 46), thread=rgb(50, 55, 43), shade=(.40, .41, .36), stud=rgb(40, 36, 28), soft=2.2, art=piped)


def fatigues(a, c, h):
    row, col = a['row'], a['col']
    c = rubbed(a, c, rgb(78, 78, 60), .22)
    # a second layer over the knee
    d = np.minimum((row - 35) * .012, (57 - row) * .012)
    d = np.where(a['front'], np.minimum(d, (22.5 - col) * .012), -1)
    return stitched(c, h + .0006 * a['leg'] * ramp(-.0006, .0006, d), d, a['s'] + a['t'], a['leg'], (.0028, .0085), rgb(78, 80, 60))


CARGOS = dict(
    name='tactical-cargos', cut=dict(girths=(.67, .64, .56, .52, .49, .46), slack=.055, seed=67, rows=78, cuff=3, bag=(18, 34, 14, 31), seat=1.), clear=.016,
    cloth=rgb(40, 43, 33), worn=rgb(66, 68, 51), thread=rgb(64, 66, 49), shade=(.40, .40, .34), stud=rgb(30, 31, 25), soft=1.5, art=fatigues)


def crackle(a, c, h):
    """Black denim washed until the creases went pale."""
    q = np.c_[a['s'], a['t'], a['sd']]
    c = rubbed(a, c, rgb(98, 93, 88), .42)
    vein = np.clip(1 - 9 * np.abs(noise(q, (.030, .024, 1), 3)), 0, 1) * ramp(-.4, .5, noise(q + 7, (.09, .08, 1), 2))
    return mix(c, tint(rgb(120, 114, 106), 1 + 0 * a['s']), a['leg'] * vein * .26), h


JEANS = dict(
    name='narcotics-jeans', kind='jeans', belt='leather', cut=dict(girths=(.68, .66, .60, .575, .56, .55), slack=.045, seed=71, rows=77, cuff=0, bag=None, hem=.098, seat=.995), clear=.016,
    cloth=rgb(40, 38, 37), worn=rgb(98, 93, 88), thread=rgb(168, 116, 62), shade=(.38, .36, .35), stud=BRASS, soft=1.6, art=crackle,
    **{'with': lambda: buckled(JEANS, .020, .0165)})


def pinstripe(a, c, h):
    c, h = pressed(a, c, h, .8)
    k = a['leg'] * line((a['t'] / .0165) % 1 - .5, .040) * ramp(-.5, .3, np.sin(a['s'] * TAU / .0021))
    return mix(c, tint(rgb(122, 104, 92), 1 + 0 * a['s']), k * .55), h


SLACKS = dict(
    name='detective-slacks', belt='leather', cut=dict(girths=(.66, .64, .61, .61, .62, .63), slack=.012, seed=73, rows=74, cuff=0, bag=None, hem=.094, seat=.985), clear=.010,
    cloth=rgb(42, 34, 31), worn=rgb(58, 48, 43), thread=rgb(62, 51, 46), shade=(.42, .37, .35), stud=rgb(40, 32, 28), soft=2.4, art=pinstripe,
    **{'with': lambda: buckled(SLACKS, .021, .0175)})


def cloth_of(st):
    g = trousers.hang(st)
    return g['X'], trousers.quads(g['F'])


def buckled(st, w, h):
    waist = Waist([cloth_of(st)], .932, .956, .004)
    return [('Buckle', *kit.metal([waist.wrap(kit.frame(w, h), 0, .944, .0085)]))]


# ---- shirts ---------------------------------------------------------------------------------------------------
def add(hung, c):
    """More cloth on something that already hangs: c is there in both the coarse and the fine mesh, as piece 1."""
    m, fine, X = hung
    n, k = len(m.P), len(c.P)
    c.a['K'] = np.ones(k)
    F = Mesh(np.concatenate([np.where(fine.T >= n, fine.T + k, fine.T), c.T + n]),
             **{q: np.concatenate([fine.a[q][:n], c.a[q], fine.a[q][n:]]) for q in ('P', 'N', 'R', 'K')})
    return join(m, c), F, np.concatenate([X[:n], c.P, X[n:]])


def surface(hung):
    """The cloth as it hangs, as something to lay other things on."""
    m, fine, X = hung
    s = Mesh(fine.T, P=X, N=X * 0).smooth_normals()
    if (s.N * fine.N).sum(1).mean() < 0:
        s.a['N'] *= -1
    return s


def over(P, s, gap, times=3):
    """P pushed out until it is this far off the cloth s."""
    for _ in range(times):
        d, n = outward(P, s)
        P = P + n * np.maximum(gap - d, 0)[:, None]
    return P


def ride(P, hung):
    """The joints of the cloth nearest to P."""
    m, _, X = hung
    i = cKDTree(X[:len(m.P)]).query(P)[1]
    return {k: m.a[k][i].copy() for k in 'JWC'}


def fold_collar(hung, stand=.030, fall=.050, point=.074, spread=.55, end=2.98, lean=-.014, gap=.0050, cols=64, low=1.44, kind=5., width=.012, flat=0.):
    """A collar that stands round the neck and folds down over itself. fall, point: how long it is behind and at its tips;
    spread: how far the tips lean apart; flat: how much wider than steep it falls; end: how far round it goes (pi meets in front)."""
    m, fine, X = hung
    i = np.nonzero(m.rim() & (m.R[:, 1] > low) & (np.abs(m.R[:, 0]) < .105) & (m.K < .5))[0]
    a = np.arctan2(X[i, 0], -(X[i, 2] + .008))
    o = np.argsort(a)
    i, a = i[o], a[o]
    end = min(end, a[-1], -a[0])
    u = np.linspace(-end, end, cols + 1)
    foot = np.stack([np.interp(u, a, X[i, k]) for k in range(3)], 1)
    for _ in range(4):
        foot[1:-1] = (foot[:-2] + 2 * foot[1:-1] + foot[2:]) / 4
    foot = (foot + foot[::-1] * [-1, 1, 1]) / 2
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(foot, axis=0), axis=1))]
    s -= s[-1] / 2
    out = unit(foot * [1, 0, 1] + [0, 0, .008])
    f = ramp(end - 1.15, end, np.abs(u))
    side = np.sign(u)
    rows, V = [], []
    rows.append(foot - out * .0010 - [0, .018, 0]), V.append(0)              # it starts well inside the neckline
    for h in np.linspace(0, 1, 5):
        q = foot + out * (lean * h + .0015) + np.c_[0 * u, stand * h * (1 - .15 * f) - .006, 0 * u]
        rows.append(over(q, SKIN, .0035 if h else 0))
        V.append(h * stand)
    top = rows[-1]
    rows.append(top + out * .0035 + [0, .0022, 0]), V.append(stand + .004)
    rows.append(top + out * .0070 + [0, .0004, 0]), V.append(stand + .008)
    long = fall + (point - fall) * f
    way = unit(out * (.24 + flat - .07 * f)[:, None] + np.c_[side * spread * f, -.80 - .25 * f, .10 * f])
    p, n, cloth_ = rows[-1], 9, surface(hung)
    for k in range(n):
        p = p + way * (long / n)[:, None]
        if k > 1:
            q = over(p, cloth_, gap)
            for _ in range(2):
                q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
            p = q
        rows.append(p), V.append(stand + .008 + (k + 1) / n * fall)
    P = np.concatenate(rows)
    c = Mesh(grid_faces(len(rows), cols + 1), P=P, N=np.tile(out, (len(rows), 1)))
    c.smooth_normals()
    fallen = slice(9 * (cols + 1), None)
    if (c.N[fallen] * (np.tile(out, (len(rows), 1)) + [0, .4, 0])[fallen]).sum() < 0:
        c.T, c.a['N'] = c.T[:, ::-1], -c.N
    b = i[np.abs(a[None] - u[:, None]).argmin(1)]
    w = {k: np.tile(m.a[k][b], (len(rows), 1)) for k in 'JWC'}
    c.a.update(w)
    c.a['R'] = np.c_[np.tile(s, len(rows)), np.repeat(V, cols + 1), np.full(len(P), kind)]
    c.a['span'] = np.full(len(P), 0.)
    return add(hung, c), dict(half=s[-1], top=stand + .008, end=stand + .008 + fall)


def shirt_hang(name, end, cuff=0., body=.020, arms=.014, push=.030, blouse=.030, wear=.07, vee=None, wide=.05, cell=.0125):
    """A shirt tucked into the trousers. end: where the sleeve stops, 0 shoulder to 1 wrist. cuff: how much of it is cuff.
    vee: how low the front is undone."""
    close = .0085
    room = lambda P: np.where(sleeve(P), close + .001 + arms * ramp(.1, .4, arm(P)[0]) * (1 - .55 * ramp(end - cuff - .10, end, arm(P)[0]) * (cuff > 0)),
                              close + body * ramp(1.32, 1.10, P[:, 1]))
    opened = lambda P: np.where((P[:, 2] > 0) & (vee is not None), (np.abs(P[:, 0]) - .50 * (P[:, 1] - (vee or 0))) * .9, 1)
    m = sew(shell(name, room, lambda P: np.where(sleeve(P), (end - arm(P)[0]) * .4, np.minimum(np.minimum(P[:, 1] - .932, crew(P)), opened(P))), cell))
    m.a['P'] = slim_neck(m.P)
    if vee is None:
        even_neck(m, np.nonzero(m.rim() & (m.P[:, 1] > 1.46))[0])

    def lengths(R, K):
        x, y, z = R.T
        w = 1 + wide * ramp(1.30, 1.02, y)
        t = arm(R)[0]
        long = np.interp(t, [0, .1, .5 * end, .94 * end, 1.1 * end], [0, 0, .43 * push, push, push])
        return np.where(sleeve(R)[:, None], R + down_the_arm(R, long), np.c_[x * w, y - blouse * ramp(1.36, .99, y), z * w])

    def held(R, K):
        neck = (np.hypot(R[:, 0] / .070, (R[:, 2] + .008) / .076) < 1.35) & (R[:, 1] > 1.465)
        edge = (opened(R) < .010) & (R[:, 1] > 1.36) & (vee is not None)
        return neck | edge | (R[:, 1] < .965) | (sleeve(R) & (cuff > 0) & (arm(R)[0] > end - cuff + .003))
    snug = lambda R, K: np.where(sleeve(R), .0065 * (arm(R)[0] > end - cuff + .003) * (cuff > 0), 0)
    return hang(name, m, lengths, held, gap=.0045, wear=wear, snug=snug)


def button(c, h, d, tone, r=.0052):
    k = ramp(r, r - .0006, d)
    return mix(c, tint(tone, 1.08 - .40 * line(d - r * .62, .0006)), k), h + .0014 * k


def flap_pocket(c, h, R, on, cx, top, w, tall, thread, stud, flap=.030):
    """A shirt pocket with a pleat, and a flap with a scooped point. on: where it may go."""
    u, v = R[:, 0] - cx, top - R[:, 1]
    d = np.minimum(np.minimum(w - np.abs(u), v - .006), tall - v - .10 * np.abs(u))
    f = np.minimum(np.minimum(w + .0015 - np.abs(u), v), flap + .008 * np.cos(np.clip(u / w, -1, 1) * np.pi * 1.0) * .8 - v)
    h = h + on * (.0011 * ramp(-.0006, .0010, d) + .0012 * ramp(-.0005, .0009, f))
    c, h = stitched(c, h, d, u + v, on & (f < -.0008), (.0026,), thread)
    c, h = stitched(c, h, np.abs(u) - .009, v, on & (d > .002) & (f < -.002), (), None)
    c = c * (1 - .38 * on * line(f + .0016, .0018) * (d > 0))[:, None]
    c, h = stitched(c, h, f, u + v, on, (.0026,), thread)
    return button(c, h, np.where(on, np.hypot(u, v - flap + .0045), 1), stud)


def sewn_on(c, h, look, proud=.0014):
    return mix(c, look[0], look[1]), h + proud * look[1]


def shoulder(R, name, side, wide, tall, t0):
    """A picture on the outside of one sleeve, the right way round for someone looking at it."""
    t, turn, _ = arm(R)
    return lay(name, .5 - side * turn * ACROSS / wide, (t - t0) * ARM / tall, sleeve(R) & (R[:, 0] * side > 0))


def shirting(tone, end, cuff, col, extra, stud, thread, vee=None, weave_=1.):
    """The paint of a shirt. extra(R, a, c, h, T, A) puts on what this one has."""
    def f(R, N, a):
        x, y, z = R.T
        K = a['K']
        C, A = K > .5, sleeve(R) & (K < .5)
        T = ~C & ~A
        t, turn, _ = arm(R)
        twill = noise(R, (.0016, .0040, .0016), 2)
        c = tint(tone, 1 + .008 * twill * weave_ + .035 * noise(R, (.05, .07, .05), 2) + .006 * noise(R, (.0012, .003, .0012), 2))
        h = .00005 * twill
        c, h = stitched(c, h, np.abs(x) - (.196 + .02 * np.clip((1.44 - y) / .2, -.3, 1)), y + z, (A | T) & (y > 1.27), (.0028,), thread)
        c, h = stitched(c, h, z + .012, y, T & (np.abs(x) > .11) & (y < 1.30), (), None)
        c, h = stitched(c, h, np.where(z < 0, 1.425 - y, 1), x, T & (np.abs(x) < .19), (.0028,), thread)      # yoke
        # the placket and its buttons
        F = T & (z > 0)
        c, h = stitched(c, h, .0165 - np.abs(x), y, F, (.0030,), thread)
        h = h + F * .0008 * ramp(.0170, .0160, np.abs(x))
        c = c * (1 - .20 * F * line(x + .0168, .0010))[:, None]
        c, h = button(c, h, np.where(F & (y < 1.47), np.hypot(x, (y - .985) % .082 - .041), 1), stud, .0048)
        # sleeve ends
        if cuff:
            c, h = stitched(c, h, (end - cuff - t) * ARM, turn * .3, A, (), None)
            c, h = stitched(c, h, (t - end + cuff) * ARM, turn * .3, A, (.0030,), thread)
            c, h = stitched(c, h, (end - t) * ARM, turn * .3, A, (.0050,), thread)
            c, h = button(c, h, np.where(A, np.hypot((np.abs(turn) - .40) * ACROSS * .72, (t - end + cuff * .5) * ARM), 1), stud, .0048)
        else:
            c, h = stitched(c, h, (end - t) * ARM - .022, turn * .3, A, (), None)
            c, h = stitched(c, h, (t - end) * ARM + .022, turn * .3, A, (.0020,), thread)
        c, h = extra(R, a, c, h, T, A)
        if C.any():
            rim = np.minimum(col['end'] - y, col['half'] - np.abs(x))
            on = C & (y > col['top'])
            c, h = stitched(c, h, rim, x + y, on, (.0050,), thread)
            c = c * (1 - .22 * on * ramp(.0016, .0002, rim))[:, None]
            c, h = button(c, h, np.where(on & (stud is BRASS), np.hypot(col['half'] - np.abs(x) - .013, col['end'] - y - .013), 1), stud, .0040)
        return dict(color=c, height=h)
    return f


# patrol
def patrol_hang():
    return fold_collar(shirt_hang('patrol-shirt', .985, .085, cell=.0136), end=3.12, spread=.42, point=.070)


def patrol_extra(R, a, c, h, T, A):
    x, y, z = R.T
    F, thread = T & (z > 0), IVORY * .80
    c, h = flap_pocket(c, h, R, F, -.094, 1.338, .045, .108, thread, BRASS)
    c, h = flap_pocket(c, h, R, F, .083, 1.338, .047, .108, thread, BRASS)
    # epaulettes
    e = np.minimum(np.minimum(.0205 - np.abs(z + .006), np.abs(x) - .098), .30 - np.abs(x)) if True else 0
    top = (T | A) & (y > 1.43) & (np.abs(x) < .212)
    c, h = stitched(c, h + .0014 * top * ramp(-.0005, .0009, e), e, x + z, top, (.0030,), thread)
    c, h = button(c, h, np.where(top, np.hypot(np.abs(x) - .110, z + .006), 1), BRASS, .0056)
    # the sash down his left side, with the shield and the plate on it
    d = .0175 - np.abs(x - .083)
    on = F & (y < 1.478)
    k = on * ramp(-.0003, .0003, d)
    c, h = mix(c, tint(rgb(108, 29, 44), 1 - .30 * line(d, .0012)), k), h + .0010 * k
    c, h = sewn_on(c, h, lay('police-plate', (x - .083) / .080 + .5, (1.302 - y) / .048, F))
    c, h = sewn_on(c, h, lay('police-badge', (x - .083) / .046 + .5, (1.382 - y) / .058, F), .0030)
    c, h = sewn_on(c, h, lay('police-name', (x + .106) / .064 + .5, (1.364 - y) / .0152, F), .0022)
    for side in (1, -1):
        c, h = sewn_on(c, h, shoulder(R, 'police-patch', side, .078, .106, .175))
    return c, h


def tie(hung, s):
    """A tie under the collar, down to the belt."""
    front = s.P[(s.P[:, 2] > .02) & (np.abs(s.P[:, 0]) < .10)]
    tree = cKDTree(front[:, :2])
    y = np.linspace(1.510, .962, 46)
    w = np.interp(y, [.962, .992, 1.05, 1.30, 1.474, 1.479, 1.510], [.002, .0365, .0365, .0265, .0145, .0150, .0215])
    u = np.linspace(-1, 1, 9)
    X, Y = u[None] * w[:, None], np.repeat(y[:, None], 9, 1)
    Z = front[tree.query(np.c_[np.clip(X, -.03, .03).ravel(), Y.ravel()], k=10)[1], 2].max(1).reshape(X.shape)
    Z = Z.max(1)
    neck = y > 1.478                                                    # over the collar it goes on the way it was going, but steeper, in between its wings
    Z[neck] = Z[~neck][0] - 1.15 * (y[neck] - 1.478)
    Z = gaussian_filter(Z, 2.0, mode='nearest')[:, None] - .22 * np.abs(X) ** 1.4
    knot = ramp(1.471, 1.478, y)[:, None]
    Z = Z + .0050 + .0030 * (1 - u ** 2) + knot * (.0075 * (1 - u[None] ** 4) - .0010)
    P = np.stack([X, Y, Z], -1).reshape(-1, 3)
    m = Mesh(grid_faces(46, 9), P=P, N=np.tile([0, 0, 1.], (len(P), 1))).face_out().smooth_normals()
    kit.part(m, 'tie', np.c_[X.ravel(), Y.ravel(), 0 * X.ravel()], [.04, .3, .002])
    m.a['H'][:, 0] = np.repeat(w, 9)
    from cloth import edge_band
    m = edge_band(m, .0035, -m.N)
    at = np.argmin(np.abs(y - 1.330))
    bar = kit.turned(kit.rbox((.024, .0024, .0018), .0012, 'gold'), at=(.004, y[at], Z[at].max() + .002))
    m.a.update(ride(m.P * [0, 1, 1], hung)), bar.a.update(ride(np.tile([0, y[at], Z[at].max()], (len(bar.P), 1)), hung))
    return m, bar


def cross_strap(hung, s, tie_, legs, shoulder_=(-.100, 1.508), hip=(.150, .912), wide=.030, thick=.0032):
    """A strap from one shoulder to the other hip, pulled tight over the shirt, front and back."""
    a, b = np.array([*shoulder_, 0]), np.array([*hip, 0])
    d = unit((a - b)[None])[0]
    n = np.array([-d[1], d[0], 0])
    mid = (a + b) / 2 + [0, 0, -.004]
    g = np.linspace(0, TAU, 161)
    way = np.cos(g)[:, None] * d + np.sin(g)[:, None] * [0, 0, 1.]
    trunk = np.abs(s.P[s.T]).max(1)[:, 0] < .24
    rows = []
    for off in (-wide / 2, 0, wide / 2):
        o = np.tile(mid + n * off, (161, 1))
        r = kit.hits(s.P, s.T[trunk], o, way)
        r = np.where(r < .6, r, np.nan)
        r = np.interp(g, g[np.isfinite(r)], r[np.isfinite(r)])
        for P, T in ((tie_.P, tie_.T), legs):                         # it goes over the tie, and on down to the trousers
            q = kit.hits(P, T, o, way)
            r = np.maximum(r, np.where(q < .6, q, 0))
        q = np.c_[np.cos(g), np.sin(g)] * r[:, None]
        from scipy.spatial import ConvexHull
        hull = q[ConvexHull(q[:-1]).vertices]
        ring = np.r_[hull, hull[:1]]
        dense = np.concatenate([np.linspace(u, v, 40)[:-1] for u, v in zip(ring, ring[1:])])
        t = np.arctan2(dense[:, 1], dense[:, 0]) % TAU
        k = np.argsort(t)
        r = np.interp(g, t[k], np.hypot(*dense[k].T), period=TAU)
        rows.append(gaussian_filter1d(r[:-1], 1.5, mode='wrap')[np.r_[0:160, 0]])
    R = np.array(rows)
    e = .0012
    prof = [(-1, 0), (-1, thick - e), (-.93, thick), (0, thick + .0002), (.93, thick), (1, thick - e), (1, 0)]
    P = []
    for v, out in prof:
        r = R[1] + (R[2] - R[1]) * max(v, 0) + (R[0] - R[1]) * max(-v, 0)
        P.append(mid + n * v * wide / 2 + way * (r + .0025 + out)[:, None])
    P = np.array(P)
    m = Mesh(grid_faces(len(prof), 161), P=P.reshape(-1, 3), N=(P - mid).reshape(-1, 3)).face_out().smooth_normals()
    along_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[3], axis=0), axis=1))]
    kit.part(m, 'strap', np.c_[np.tile(along_, len(prof)), np.repeat([v * wide / 2 for v, _ in prof], 161), 0 * P.reshape(-1, 3)[:, 0]], [2, wide / 2, thick])
    m = m.take(m.P[:, 1] > .935)
    m.a.update(ride(m.P, hung))
    # the buckle, on the front below his chest
    i = np.argmin(np.abs(P[3, :81, 1] - 1.165))
    c, t = P[3, i], unit((P[3, i + 1] - P[3, i - 1])[None])[0]
    z = unit(np.cross(t, n)[None])[0]
    z *= np.sign(z[2])
    f = kit.frame(.0165, .0195, .0021)
    M = np.stack([t, np.cross(z, t), z])
    f.a['P'], f.a['N'] = f.P @ M + c + z * .0015, f.N @ M
    f.a.update(ride(np.tile(c, (len(f.P), 1)), hung))
    return m, f


def patrol_shirt():
    hung, col = patrol_hang()
    s = surface(hung)
    p, mat = dressed('patrol-shirt', hung, shirting(IVORY, .985, .085, col, patrol_extra, BRASS, IVORY * .82), rough=.86, shade=(.62, .54, .46), lit=.64)
    t, bar = tie(hung, s)
    st, buckle = cross_strap(hung, s, t, cloth_of(PATROL))
    finish('patrol-shirt', [('Shirt', p, mat), ('Kit', *kit.made([t, st], [(s.P, s.T)], 768)), ('Buckle', *kit.metal([bar, buckle]))])


# tactical
def tactical_hang():
    return fold_collar(shirt_hang('tactical-shirt', .43, arms=.020, push=.012, blouse=.034, body=.022), end=2.80, spread=.62, point=.062, gap=.0075)


def tactical_extra(R, a, c, h, T, A):
    x, y, z = R.T
    t, turn, _ = arm(R)
    c, h = sewn_on(c, h, shoulder(R, 'police-stixx', -1, .066, .042, .165), .0008)
    c, h = sewn_on(c, h, shoulder(R, 'police-patch', 1, .072, .098, .150))
    d = np.minimum(.031 - np.abs(turn * ACROSS), .0085 - np.abs((t - .272) * ARM))
    k = A * (x < 0) * ramp(-.0003, .0003, d)
    c = mix(c, tint(rgb(106, 32, 44), 1 - .4 * line((t - .272) * ARM, .0012)), k)
    F = T & (z > 0)
    for cx in (-.083, .083):
        c, h = flap_pocket(c, h, R, F, cx, 1.350, .046, .105, OLIVE * 1.25, rgb(40, 38, 28))
    return c, h + .0009 * k


def tactical_shirt():
    hung, col = tactical_hang()
    p, mat = dressed('tactical-shirt', hung, shirting(OLIVE, .43, 0, col, tactical_extra, rgb(46, 44, 32), OLIVE * 1.25), rough=.90, shade=(.42, .40, .32), lit=.58)
    finish('tactical-shirt', [('Shirt', p, mat)])


# detective
def detective_hang():
    return fold_collar(shirt_hang('detective-shirt', .985, .085, body=.020, vee=1.405), end=2.62, spread=.80, point=.070, stand=.026)


def detective_shirt():
    hung, col = detective_hang()
    p, mat = dressed('detective-shirt', hung, shirting(FOREST, .985, .085, col, lambda R, a, c, h, T, A: (c, h), rgb(74, 78, 60), FOREST * 1.35), rough=.80, shade=(.40, .42, .36))
    finish('detective-shirt', [('Shirt', p, mat)])


# ---- plate carrier --------------------------------------------------------------------------------------------
def carrier_edge(P):
    """Above 0 is vest: how far inside its edge, in metres."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    front = ramp(-.02, .02, z)
    hole = np.interp(y, [1.20, 1.255, 1.30, 1.36, 1.41, 1.60], [.236, .205, .165, .143, .136, .136]) - x
    neck_f = np.hypot(x / .092, np.maximum(1.60 - y, 0) / .185) - 1
    neck_b = np.hypot(x / .092, np.maximum(1.60 - y, 0) / .130) - 1
    neck = (neck_f * front + neck_b * (1 - front)) * .07
    return np.where(sleeve(P), -1, np.minimum(np.minimum(y - 1.070, hole), neck))


def even_rim(m, times=12):
    """Smooth every open edge along itself, the way a bound edge runs."""
    e, n = m.edges()
    e = e[n == 1]
    for _ in range(times):
        tot, cnt = np.zeros_like(m.P), np.zeros(len(m.P))
        for a, b in (e.T, e.T[::-1]):
            np.add.at(tot, a, m.P[b])
            np.add.at(cnt, a, 1)
        on = cnt == 2
        m.a['P'][on] = .5 * m.P[on] + .25 * tot[on]


def carrier():
    under, _ = tactical_hang()
    off = standoff(under[2][:len(under[1].P)])

    def room(P):
        flat = .010 * ramp(1.10, 1.14, P[:, 1]) * ramp(1.42, 1.36, P[:, 1]) * ramp(.150, .115, np.abs(P[:, 0]))      # the plate
        side = ramp(.15, .19, np.abs(P[:, 0])) * ramp(1.18, 1.24, P[:, 1])
        return .024 + .012 * ramp(1.40, 1.30, P[:, 1]) * (1 - .5 * side) + flat
    m = sew(shell('tactical-vest', room, carrier_edge, .0125, 2.2))
    d, n = outward(m.P, SKIN)
    m.a['P'] = m.P + n * np.maximum(off(m.P) + .007 - d, 0)[:, None]
    m.relax(5, .5, hold=m.rim() * 1.)
    even_rim(m)
    m.smooth_normals()
    fine = m.split()
    fine.a['R'] = fine.P.copy()
    g = fine.copy()
    g.relax(4, .5, hold=g.rim() * .8)
    return m, fine, g.P


def webbing(c, h, u, y, on, y0, rows, pitch=.0300, tall=.0215, sew_=.038):
    """Rows of webbing, sewn down every so often, that pouches hang from."""
    k = (y - y0) / pitch
    i = np.floor(k)
    d = tall / 2 - np.abs((k - i - .5) * pitch)
    on = on * (i >= 0) * (i < rows)
    w = np.sin(u * TAU / .0022) * np.sin(y * TAU / .0022)
    band = on * ramp(-.0003, .0005, d)
    c = mix(c, tint(rgb(45, 44, 43), 1 + .16 * w), band) * (1 - .55 * on * line(d + .0004, .0010))[:, None]
    tack = on * (d > .001) * line(u % sew_ - sew_ / 2, .0012)
    return c * (1 - .35 * tack)[:, None], h + band * (.0014 + .00012 * w) - .0012 * tack


def carrier_paint(R, N, a):
    x, y, z = R.T
    F, B = z > 0, z < 0
    w = np.sin((x + z) * TAU / .0021) * np.sin(y * TAU / .0021)
    base_ = rgb(33, 32, 30)
    c, h = tint(base_, 1 + .12 * w + .10 * noise(R, (.05, .05, .05), 2)), .0001 * w
    e = carrier_edge(R)
    c = mix(c, tint(rgb(26, 26, 26), 1 + .10 * np.sin(e * TAU / .0018)), ramp(.0085, .0078, e))
    c, h = stitched(c, h + .0012 * ramp(.0085, .0070, e), e - .0085, x + y + z, y > 0, (.0030,), rgb(70, 69, 66))
    side = np.abs(x) > .150
    u = np.where(F, x, .5 - x) + np.where(side, z, 0)
    c, h = webbing(c, h, u, y, (e > .012) * 1., 1.092, 5)
    # the front panel: soft loop for the name and the shield
    d = np.minimum(.118 - np.abs(x), np.minimum(y - 1.268, 1.392 - y))
    on = F * 1.
    fuzz = noise(R, .0010, 2)
    k = on * ramp(-.0003, .0004, d)
    c, h = mix(c, tint(rgb(34, 34, 34), 1 + .30 * fuzz), k), h + k * (.0014 + .00020 * fuzz)
    c, h = stitched(c, h, d, x + y, F, (.0030,), rgb(76, 75, 72))
    c, h = sewn_on(c, h, lay('police-stixx', (x + .062) / .092 + .5, (1.376 - y) / .056, F), .0008)
    c, h = sewn_on(c, h, lay('police-badge', (x - .064) / .052 + .5, (1.384 - y) / .065, F), .0034)
    b = np.minimum(.024 - np.abs(x + .084), .0072 - np.abs(y - 1.300))
    k = F * ramp(-.0003, .0003, b)
    c, h = mix(c, tint(rgb(106, 32, 44), 1 - .4 * line(y - 1.300, .0010)), k), h + .0009 * k
    # his back, the same name larger
    d = np.minimum(.108 - np.abs(x), np.minimum(y - 1.258, 1.392 - y))
    k = B * ramp(-.0003, .0004, d)
    c, h = mix(c, tint(rgb(34, 34, 34), 1 + .30 * fuzz), k), h + k * .0014
    c, h = stitched(c, h, d, x + y, B, (.0030,), rgb(76, 75, 72))
    c, h = sewn_on(c, h, lay('police-stixx', .5 - x / .180, (1.380 - y) / .108, B), .0008)
    return dict(color=c, height=h)


def carrier_kit(hung):
    s = surface(hung)
    front = s.P[(s.P[:, 2] > .02)]
    tree = cKDTree(front[:, :2])
    z = lambda x, y, k=6: front[tree.query([[x, y]], k=k)[1][0], 2].max()

    def fix(m, at):
        m.a.update(ride(np.tile(at, (len(m.P), 1)), hung))
        return m

    def on(m, x, y, tilt=0., yaw=0., out=0.):
        q = np.array([x, y, z(x, y)])
        slope = np.arctan2(z(x, y - .02) - z(x, y + .02), .04)
        return fix(kit.turned(m, (2, tilt), (0, -slope), (1, yaw), at=q + [0, 0, out]), q)
    parts = [on(kit.bodycam(), .030, 1.205)]
    for side in (1, -1):                                                 # a quick-release buckle on each shoulder strap
        parts.append(on(kit.turned(kit.rbox((.021, .017, .0055), .003, 'black'), at=(0, 0, .005)), side * .096, 1.432, side * -.10, side * .15))
        parts.append(on(kit.turned(kit.rbox((.0165, .034, .0024), .0015, 'nylon'), at=(0, 0, .002)), side * .098, 1.440, side * -.10, side * .15))
    parts.append(on(kit.speaker(), .108, 1.474, .12, .25, .006))
    path = [(.110, 1.452), (.128, 1.425), (.121, 1.36), (.117, 1.28), (.118, 1.20), (.126, 1.13), (.146, 1.095), (.160, 1.105)]
    q = np.array(path)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    t = np.linspace(0, d[-1], 40)
    xy = np.stack([np.interp(t, d, q[:, k]) for k in (0, 1)], 1)
    c = kit.coil(np.c_[xy, gaussian_filter1d([z(*p) for p in xy], 2, mode='nearest') + .0065])
    c.a.update(ride(c.P, hung))
    return kit.made([*parts, c], [(s.P, s.T)])


def vest():
    hung = carrier()
    under, _ = tactical_hang()
    p, mat = dressed('tactical-vest', hung, carrier_paint, [(under[2], under[1].T)], thick=.012, rough=.84, shade=(.42, .42, .42))
    finish('tactical-vest', [('Vest', p, mat), ('Kit', *carrier_kit(hung))])


# ---- duty belts -----------------------------------------------------------------------------------------------
def duty_belt(name, st, shirt, kind, brown, left, wide=.050, extra=()):
    """left: what hangs on it, [(part, angle, kind of place)]."""
    s = surface(shirt()[0])
    w = Waist([cloth_of(st), (s.P, s.T)])
    parts = [w.belt(wide)]
    for make, a, how, y, out in left:
        m = make()
        parts.append(w.wrap(m, a, y, out) if how == 'wrap' else w.hold(m, a, y, out, how))
    for a in (.62, -.62, 2.0, -2.0):                                    # keepers that hold it to the belt under it
        parts.append(w.wrap(kit.turned(kit.rbox((.0095, wide / 2 + .003, .0028), .0018, 'pouch'), at=(0, 0, .0045)), a, .948, .002))
    gold = [w.wrap(kit.frame(.0235, wide / 2 + .005, .0027), 0, .948, .0072)]
    finish(name, [('Belt', *kit.made(parts, [(s.P, s.T)], brown=brown)), ('Buckle', *kit.metal(gold))])


def patrol_belt():
    box = lambda: kit.pouch(.0265, .034, .013)
    duty_belt('patrol-belt', PATROL, patrol_hang, 'belt', rgb(74, 46, 30), [
        (box, -.42, 'wrap', .946, .004), (kit.torch, -.98, 0., .955, .004), (kit.pistol_holster, -1.52, -.05, .955, .003),
        (box, .46, 'wrap', .946, .004), (kit.radio, .98, 0., .958, .004), (box, 2.45, 'wrap', .946, .004), (box, -2.45, 'wrap', .946, .004)])


def tactical_belt():
    box = lambda: kit.pouch(.0215, .038, .014)
    duty_belt('tactical-belt', CARGOS, tactical_hang, 'belt', rgb(50, 36, 29), [
        (box, -.42, 'wrap', .940, .004), (box, -.80, 'wrap', .940, .004), (box, .46, 'wrap', .940, .004), (box, .84, 'wrap', .940, .004),
        (kit.pistol_holster, -1.55, -.05, .950, .003), (kit.torch, 1.45, 0., .955, .004), (box, 2.45, 'wrap', .940, .004), (box, -2.45, 'wrap', .940, .004)])


def holster():
    """On his trouser belt, outside the tee: nothing else on it."""
    X, T = car_tee()[2], car_tee()[1].T
    w = Waist([cloth_of(JEANS)], .925, .960, .006)
    finish('narcotics-holster', [('Holster', *kit.made([w.hold(kit.pistol_holster(), -1.50, .925, .010, -.05)], [(X, T)], 512))])


# ---- narcotics field jacket -----------------------------------------------------------------------------------
from drop01 import car_hang as car_tee                                   # a tee of the same cut goes under it

FIELD = Cut('narcotics-jacket', end=.76, cuff=.050, body=.034, arms=.034, blouse=.030, push=.095, wide=.05, clear=.014, cell=.0140,
            front=([.93, 1.10, 1.35, 1.47, 1.55], [.082, .080, .076, .068, .058]), under=lambda: standoff(car_tee()[2]))


def field_paint(R, N, a):
    x, y, z = R.T
    t, turn, _ = arm(R)
    H = a['K'] > .5
    A = sleeve(R) & ~H
    T = ~A & ~H
    thread, stud = OLIVE * 1.30, rgb(52, 48, 34)
    twill = noise(R, (.0016, .0040, .0016), 2)
    c = tint(OLIVE * [.92, .93, .90], 1 + .05 * twill + .07 * noise(R, (.05, .08, .05), 3) + .03 * noise(R, (.0014, .003, .0014), 2))
    h = .00008 * twill + .0004 * noise(R, (.012, .010, .012), 2)
    c, h = stitched(c, h, np.abs(x) - (.196 + .02 * np.clip((1.44 - y) / .2, -.3, 1)), y + z, (A | T) & (y > 1.27), (.0028, .0085), thread)
    c, h = stitched(c, h, z + .01, y, T & (np.abs(x) > .12) & (y < 1.30), (.0028,), thread)
    c, h = stitched(c, h, y - .955, x + z, T, (.0028,), thread)
    c, h = stitched(c, h, (FIELD.end - .026 - t) * ARM, turn * .3, A, (.0028, .0085), thread)
    c, h = stitched(c, h, (t - FIELD.end + .105) * ARM, turn * .3, A, (.0028,), thread)       # where the sleeve is rolled
    F, d = T & (z > 0) & (y < 1.53), FIELD.zip(R)
    # storm flap: a wide sewn edge with snaps
    c, h = stitched(c, h + .0012 * F * ramp(.034, .032, d), .033 - d, y, F, (.0030, .0090), thread)
    c, h = zipper(c, h, d, y, F & (d < .012), rgb(120, 104, 70), rgb(40, 38, 26))
    c, h = button(c, h, np.where(F, np.hypot(d - .021, (y - .99) % .125 - .0625), 1), stud, .0062)
    ax = np.abs(x)
    q = np.c_[ax, y, z]
    c, h = flap_pocket(c, h, q, F & (d > .036), .148, 1.262, .034, .040, thread, stud, .030)
    c, h = flap_pocket(c, h, q, F & (d > .036), .150, 1.120, .036, .135, thread, stud, .040)
    c, h = sewn_on(c, h, lay('police-narcotics', (x - .143) / .062 + .5, (1.360 - y) / .057, F), .0007)
    # his left sleeve: a zipped pocket
    u, v = turn * ACROSS * 1.1 - .010, (t - .30) * ARM
    p = np.minimum(.030 - np.abs(u), .056 - np.abs(v))
    on = A & (x > 0)
    c, h = stitched(c, h + .0016 * on * ramp(-.0006, .0010, p), p, u + v, on, (.0030,), thread)
    k = on * ramp(-.0002, .0004, np.minimum(.0050 - np.abs(u - .006), .036 - np.abs(v)))
    c = mix(c, tint(rgb(186, 112, 48), 1 + .3 * np.sign(np.sin(v * TAU / .0034)) * line(u - .006, .0020)), k)
    c, h = sewn_on(c, h, shoulder(R, 'police-patch', -1, .070, .095, .165))
    if H.any():
        c = c * (1 - .10 * H)[:, None]
    # washed pale along every raised edge
    return dict(color=mix(c, tint(OLIVE * 1.5, 1 + 0 * x), np.clip(ramp(.0009, .0022, h), 0, 1) * .16), height=h)


def field_jacket():
    t, h = car_tee(), FIELD.hang()
    p, mat = dressed('narcotics-jacket', h, field_paint, [(t[2], t[1].T)], rough=.90, shade=(.42, .40, .32))
    finish('narcotics-jacket', [('Jacket', p, mat), *cords('narcotics', h[2], h[1].K, .088, rgb(44, 41, 28), rgb(150, 120, 66))])


# ---- detective's long coat ------------------------------------------------------------------------------------
HEM = .430
COAT = Cut('detective-coat', end=.985, cuff=.030, hood=False, body=.030, arms=.026, blouse=.012, push=.030, wide=.03, clear=.013, cell=.0152, up=.045,
           front=([.93, 1.10, 1.22, 1.35, 1.47, 1.55], [.060, .062, .064, .070, .062, .056]), under=lambda: standoff(detective_hang()[0][2]))
LAPEL = (1.205, 1.452)


def coat_trunk():
    c = COAT
    under = c.under()
    m = sew(shell(c.name, c.room, c.keep, c.cell))
    gap = lambda R, K: np.maximum(np.where(sleeve(R) & (arm(R)[0] > .5), .008, .012), under(R) + c.clear)
    return hang(c.name, m, c.lengths, c.held, gap=gap, soft=6e-4, wear=.045)


def skirts(hung, rows=24, cols=90):
    """The coat below the waist: it falls from the seam and flares, folded where it has cloth to spare."""
    m, fine, X = hung
    foot = m.R[~sleeve(m.R), 1].min()
    i = np.nonzero(m.rim() & (m.R[:, 1] < foot + .006) & ~sleeve(m.R))[0]
    a = np.arctan2(X[i, 0], -(X[i, 2] + .012))
    o = np.argsort(a)
    i, a = i[o], a[o]
    ring = X[i]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))]
    u = np.linspace(0, s[-1], cols + 1)
    top = np.stack([gaussian_filter1d(np.interp(u, s, ring[:, k]), 2.0, mode='nearest') for k in range(3)], 1)
    top = (top + top[::-1] * [-1, 1, 1]) / 2
    u -= u[-1] / 2
    out = unit(top * [1, 0, 1] + [0, 0, .012])
    wide = standoff(cloth_of(SLACKS)[0])
    edge = ramp(.0, .07, u[-1] - np.abs(u))
    g = []
    for k in range(rows + 1):
        t = k / rows
        y = top[:, 1] + .004 - t * (top[:, 1].mean() + .004 - HEM)
        q = u + .25 * np.sin(u * 9) * t * .1
        fold = np.sin(q * TAU / .150 + .6) + .45 * np.sin(q * TAU / .083 + 1.7 + .8 * t)
        reach = .0015 + .085 * t ** 1.05 + .013 * ramp(.06, .8, t) * fold * (.35 + .65 * edge)
        p = top + out * reach[:, None]
        p[:, 1] = y
        g.append(p)
    P = np.array(g)
    far = P.reshape(-1, 3)
    for _ in range(4):
        d, _n = outward(far, SKIN)
        need = np.where(far[:, 1] > .55, wide(far) + .012, .012)
        far = far + np.tile(out, (rows + 1, 1)) * np.maximum(need - d, 0)[:, None]
    P2 = far.reshape(P.shape)
    push = gaussian_filter(np.linalg.norm(P2 - P, axis=2), (2, 2), mode='nearest')
    P = P + out[None] * (push * ramp(0, .16, np.linspace(0, 1, rows + 1))[:, None])[..., None]
    c = Mesh(grid_faces(rows + 1, cols + 1), P=P.reshape(-1, 3), N=np.tile(out, (rows + 1, 1))).face_out().smooth_normals()
    # it swings from the hips and each thigh takes the cloth over it along, the change from one to the other gradual
    q = near(c.P, SKIN, 16)
    full = np.zeros((len(c.P), 68), np.float32)
    for k in range(4):
        np.add.at(full, (np.arange(len(c.P)), q['J'][:, k]), q['W'][:, k])
    full = full.reshape(rows + 1, cols + 1, 68)
    # only the thighs: a long coat does not bend at the knee
    knee = np.minimum(np.arange(rows + 1), int(np.searchsorted(-P[:, 0, 1], -.66)))
    soft = gaussian_filter(full[knee], (3, 9, 0), mode='nearest')
    from cloth import four
    J, W = four(soft.reshape(-1, 68))
    j = np.concatenate([i[np.abs(s[None] - (u + u[-1])[:, None]).argmin(1)]] * (rows + 1))
    k = np.repeat(ramp(0, .16, np.linspace(0, 1, rows + 1)), cols + 1)
    from trousers import blend
    c.a.update(blend(dict(J=m.J[j], W=m.W[j]), dict(J=J, W=W), k), C=m.C[j] * (1 - k)[:, None])
    c.a['R'] = np.c_[np.tile(u, rows + 1), np.repeat(np.linspace(0, 1, rows + 1), cols + 1), np.full(len(c.P), 7.)]
    return add(hung, c), dict(half=u[-1], long=top[:, 1].mean() - HEM)


def lapel_width(t):
    return np.interp(t, [0, .10, .74, .80, 1], [.002, .014, .086, .083, .040])


def lapels(hung, rows=26, cols=10):
    s = surface(hung)
    y = np.linspace(*LAPEL, rows + 1)
    t = np.linspace(0, 1, rows + 1)
    front = s.P[(s.P[:, 2] > .02) & (np.abs(s.P[:, 0]) < .20)]
    tree = cKDTree(front[:, :2])
    for side in (1, -1):
        v = np.linspace(0, 1, cols + 1)
        e = np.interp(y, *COAT.front)
        x = e[:, None] - .003 + v[None] * lapel_width(t)[:, None]
        yy = y[:, None] - .020 * v[None] * ramp(.70, .82, t)[:, None]
        z = front[tree.query(np.c_[side * x.ravel(), yy.ravel()], k=5)[1], 2].mean(1).reshape(x.shape)
        z = gaussian_filter(z, 1.2, mode='nearest') + .0075 + .010 * np.sin(np.pi * np.clip(v, 0, 1)) [None] * np.minimum(t * 3, 1)[:, None] * .5
        z = z - .0045 * ramp(.12, .0, v)[None]
        P = np.stack([side * x, yy, z], -1).reshape(-1, 3)
        c = Mesh(grid_faces(rows + 1, cols + 1), P=P, N=np.tile([0, 0, 1.], (len(P), 1))).face_out().smooth_normals()
        c.a.update(ride(P, hung))
        w = lapel_width(t)[:, None]
        c.a['R'] = np.c_[(side * ((1 - v[None]) * w + .0)).ravel(), np.repeat(t * (LAPEL[1] - LAPEL[0]), cols + 1), np.full(len(P), 6.)]
        hung = add(hung, c)
    return hung


def coat_hang():
    trunk = coat_trunk()
    hung, tail = skirts(trunk)
    hung = lapels(hung)
    hung, col = fold_collar(hung, stand=.030, fall=.066, point=.060, spread=.95, end=2.55, lean=-.006, gap=.0120, low=1.44)
    return hung, tail, col


def coat_paint(tail, col):
    HIDE, RUST, DEEP = rgb(66, 38, 26), rgb(112, 63, 36), rgb(38, 22, 17)

    def f(R, N, a):
        x, y, z = R.T
        K = a['K'] > .5
        S, L, C = K & (z > 6.5), K & (z > 5.5) & (z < 6.5), K & (z < 5.5)
        A = sleeve(R) & ~K
        T = ~A & ~K
        t, turn, _ = arm(R)
        long = tail['long']
        # one place on the hide for every part of the coat
        q = np.where(S[:, None], np.c_[x, 1 - y * long, 0 * z + 3], np.where(A[:, None], np.c_[turn * ACROSS, t * ARM, np.sign(x) * 2], R))
        grain, blot, cloud = noise(q, (.0024, .0024, .0024), 2), noise(q, (.013, .016, .013), 3), noise(q + 5, (.060, .075, .060), 2)
        crack = np.clip(1 - 7 * np.abs(noise(q + 9, (.018, .014, .018), 3)), 0, 1)
        c = tint(HIDE, 1 + .08 * grain + .10 * cloud)
        c = mix(c, tint(RUST, 1 + .08 * grain), np.clip(.30 * ramp(.05, .60, blot + .5 * cloud) + .30 * crack * ramp(-.2, .5, cloud), 0, .7))
        c = mix(c, tint(DEEP, 1 + .1 * grain), .45 * ramp(-.05, -.65, blot + .4 * cloud))
        h = .00012 * grain - .00022 * crack + .0002 * blot
        thread = rgb(150, 96, 56)
        worn = 0 * x

        def seam(d, s, on, rows=(.0032,), pale=.5):
            nonlocal c, h, worn
            c, h = stitched(c, h, d, s, on, rows, thread, .0056)
            worn = np.maximum(worn, on * pale * line(d - .0012, .0030))
        seam(np.abs(x) - (.196 + .02 * np.clip((1.44 - y) / .2, -.3, 1)), y + z, (A | T) & (y > 1.27))
        seam(np.where(z < 0, 1, z + .004), x, T & (y > 1.44), (.0032,), .3)
        seam(z + .012, y, T & (np.abs(x) > .12) & (y < 1.30), (), .3)
        seam(np.where(z < 0, x, 1), y, T, (.0032,), .3)
        # edges down the front and round the hem
        F, d = T & (z > 0), COAT.zip(R)
        seam(d - .0065, y, F & (y < LAPEL[0] + .01), (.0,), .9)
        e, low = tail['half'] - np.abs(x), (1 - y) * long
        seam(e - .0065, y * long, S, (.0,), .9)
        seam(low - .0100, x, S, (.0,), .9)
        seam(np.where(S, y * long - .003, 1), x, S, (.0032,), .5)
        seam(np.where(S, np.abs(x), 1), y * long, S & (y > .30), (.0040,), .6)                 # the vent
        seam(np.where(S, np.abs(np.abs(x) - .200), 1), y * long, S, (), .3)
        # slanted pockets on the skirt
        u, v = np.abs(x) - (.300 - .22 * (y * long - .10)), y * long - .100
        p = np.minimum(.0145 - np.abs(u), .080 - np.abs(v))
        h = h + S * .0024 * ramp(-.0006, .0014, p)
        c = c * (1 - .55 * S * line(p + .0012, .0014))[:, None]
        seam(p, v, S, (.0032,), .7)
        # buttons, two rows
        for on, dd, yy in ((F, d, y), (S, e, .985 - y * long)):
            b = np.where(on & (yy < 1.20) & (yy > .84), np.hypot(dd - .034, (yy - .845) % .115 - .0575), 1)
            c, h = button(c, h, b, rgb(34, 24, 20), .0098)
        # straps round the cuffs
        w = (t - .885) * ARM
        k = A * ramp(-.0004, .0008, .0150 - np.abs(w))
        h = h + .0022 * k
        c = c * (1 - .5 * A * line(.0154 - np.abs(w) + .0012, .0013))[:, None]
        seam(np.where(A, .0150 - np.abs(w), 1), turn * ACROSS, A, (.0030,), .7)
        bu, bv = turn * ACROSS - .020, w
        ring = np.maximum(np.abs(bu) / .0115, np.abs(bv) / .0165)
        g = A * (ramp(1.0, .96, ring) * ramp(.70, .74, ring) + ramp(.0012, .0008, np.abs(bv)) * (np.abs(bu) < .010))
        c, h = mix(c, tint(BRASS * [.80, .76, .70], 1 + .2 * line(ring - .85, .1)), np.clip(g, 0, 1)), h + .0014 * np.clip(g, 0, 1)
        seam(np.where(A, (COAT.end - t) * ARM - .008, 1), turn * ACROSS, A, (.0,), .9)
        # lapels and collar
        rim = np.where(L, np.minimum(np.abs(x) + .0, (LAPEL[1] - LAPEL[0]) - y), 1)
        seam(rim - .0065, y, L, (.0,), 1.)
        if C.any():
            rim = np.minimum(col['end'] - y, col['half'] - np.abs(x))
            on = C & (y > col['top'])
            seam(np.where(on, rim - .0065, 1), x + y, on, (.0,), 1.)
        c = mix(c, tint(RUST * 1.12, 1 + .12 * grain), np.clip(worn * (.55 + .5 * blot), 0, .75))
        k = F * ramp(-.0004, .0004, np.minimum(.033 - np.abs(x - .146), .031 - np.abs(y - 1.274)))
        c = mix(c, tint(HIDE * .82, 1 + .08 * grain), k * .8)
        c, h = sewn_on(c, h, lay('police-detective', (x - .146) / .056 + .5, (1.300 - y) / .052, F), .0007)
        return dict(color=c, height=h)
    return f


def coat():
    hung, tail, col = coat_hang()
    under, _ = detective_hang()
    p, mat = dressed('detective-coat', hung, coat_paint(tail, col), [(under[2], under[1].T)], rough=.62, shade=(.36, .30, .27))
    finish('detective-coat', [('Coat', p, mat)])


# ---- shoes ----------------------------------------------------------------------------------------------------
def welt_sole(thick=.0115, step=.013):
    """A thin leather sole with a stacked heel."""
    import shoe

    def make(F, o, nrm):
        up = shoe.spring(o[:, 1])
        u = np.clip((o[:, 1] + .082) / .275, 0, 1)
        arch = step * ramp(.300, .312, u)                                  # in front of the heel the sole is off the ground
        arch = arch - (step - .001) * ramp(.42, .62, u)
        rows = []
        for a, k in ((-.004, 1.02), (.0030, 1.0), (.0052, .97), (.0054, .72), (.0044, .69), (.0046, .60), (.0044, .10), (.0036, 0.), (-.02, 0.)):
            y = .031 * k
            y = np.maximum(y, arch * (1 - .02 * k))
            q = o + nrm * a
            rows.append(np.c_[q[:, 0], y + up, q[:, 1]])
        rows.append(np.c_[o[:, 0] * .15, arch + up, .05 + (o[:, 1] - .05) * .55])
        return rows
    return make


def welt_art(P, f, t, c, h):
    stitch = line(t - .0305, .0008) * (np.sin(f * TAU * 150) > -.1)
    layers = .16 * (np.sin(t * TAU / .0042) > .3) * (t < .021)
    return c * (1 - layers + .5 * stitch)[:, None], h - .0004 * layers


def cap_toe(u, t, a):
    return (.112 - a) * .5


def vamp(u, t, a):
    return np.minimum((a - .124) * .5, (.250 - a) * .5)


def quarter(u, t, a):
    return np.minimum((a - .150 - .10 * (1 - t)) * .5, (.97 - t) * .07)


def polish(P, f, t, c, h):
    """Darker toward the seams and the sole, the way a brush leaves it."""
    return c * (1 - .28 * ramp(.22, .0, t) + .10 * noise(P, (.03, .02, .03), 2))[:, None], h


def scuffed(P, f, t, c, h):
    k = noise(P, (.010, .008, .010), 3)
    pale = ramp(.15, .65, k + .5 * line(np.abs(f - .5), .06)) * .45
    return mix(c, tint(rgb(116, 86, 62), 1 + .1 * k), pale) * (1 - .30 * ramp(.14, 0, t))[:, None], h + .0002 * k


DRESS = dict(proud=.0012, rows=19, sole=welt_sole())
SEWN = (.012, .022, .0035)
SHOES = {
    'patrol-shoes': lambda n: sneakers(
        n, (rgb(44, 25, 18),) * 2 + (rgb(34, 23, 18), rgb(36, 22, 17), rgb(40, 28, 22)), warm=(.40, .32, .28), rough=.27, over=panels(cap_toe, vamp, quarter),
        blocks=(rgb(48, 27, 20), rgb(44, 25, 18), rgb(42, 24, 18), rgb(44, 25, 18), rgb(44, 25, 18)), make=DRESS, wall_art=welt_art, art=polish, sewn=SEWN, holes=(.150, 5), edge=.30),
    'detective-shoes': lambda n: sneakers(
        n, (rgb(46, 18, 18),) * 2 + (rgb(40, 25, 19), rgb(44, 20, 18), rgb(36, 24, 21)), warm=(.40, .28, .27), rough=.25, over=panels(cap_toe, vamp, quarter),
        blocks=(rgb(50, 19, 19), rgb(46, 18, 18), rgb(44, 18, 17), rgb(46, 18, 18), rgb(46, 18, 18)), make=DRESS, wall_art=welt_art, art=polish, sewn=SEWN, holes=(.150, 5), edge=.30),
    'police-boots': lambda n: sneakers(
        n, (rgb(70, 46, 32), rgb(60, 40, 28), rgb(74, 57, 41), rgb(56, 38, 27), rgb(62, 44, 32)), warm=(.46, .36, .28), rough=.62, over=panels(cap_toe, lambda u, t, a: np.maximum(stay(u, t, a), strap(u, t, a)), low_heel),
        make=dict(proud=.0022, rows=24, nf=104, high=True, sole=chunky((.046, .044, .040, .039, .041, .045), (.006, .005, .004, .005, .006, .007), step=.030, deep=.0038, arch_=.006, tread=.0060)),
        art=scuffed, sewn=SEWN, holes=(.175, 8), edge=.36),
}

PIECES = {p['name']: (lambda _, p=p: build(p)) for p in (PATROL, CARGOS, JEANS, SLACKS)}
PIECES |= {k: (lambda _, f=f: f()) for k, f in {
    'patrol-shirt': patrol_shirt, 'patrol-belt': patrol_belt, 'tactical-shirt': tactical_shirt, 'tactical-vest': vest, 'tactical-belt': tactical_belt,
    'narcotics-jacket': field_jacket, 'narcotics-holster': holster, 'detective-shirt': detective_shirt, 'detective-coat': coat}.items()} | SHOES
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name](name)

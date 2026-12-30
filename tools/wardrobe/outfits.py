"""Everybody's draped clothes: Joker's tank and bandana, and the trousers and sneakers of all four.

    python3 outfits.py [piece ...]   -> wardrobe/<piece>.glb     (no name builds all; about a minute a pair of trousers)
"""
import os
import sys
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
import art
import shoe
from cloth import Mesh, Source, clip, edge_band, join, near, noise, outward, ramp, unit
from drape import Cloth, Solid
from pieces import BASE, ROOT, SKIN, armhole, base, finish, line, mix, neckline, painted, rgb, slim_neck, tint
from shade import openness
from trousers import blend, build, grid_faces, grid_normals, hang, kept, quads

TAU = 2 * np.pi
JOINTS = [BASE.j['nodes'][i]['name'] for i in BASE.j['skins'][0]['joints']]

# ---- trousers -------------------------------------------------------------------------------------------------
JOKER_CARGOS = dict(
    name='joker-cargos', cut=dict(girths=(.68, .66, .60, .54, .50, .46), slack=.13, seed=11), belt='leather',
    cloth=rgb(158, 114, 70), worn=rgb(190, 148, 100), thread=rgb(196, 152, 100))


def chance(i, seed):
    """A steady random number, 0..1, for thread i."""
    return np.abs(np.sin(i * 127.1 + seed * 311.7) * 43758.5453) % 1


def torn(a, c, h, holes, thread=rgb(158, 154, 149), gone=.38, thick=1.):
    """Tears with the white cross threads still in them. holes: (his left +1 or right -1, row, column, half width, half height).
    gone: how many of the threads are missing, 0 none to 1 all. thick: how heavy those left are."""
    s, t, row, col, sd, leg = (a[k] for k in ('s', 't', 'row', 'col', 'sd', 'leg'))
    fleck = noise(np.c_[s, t, sd], (.0016, .0055, 1), 2)
    for side, r0, c0, w, tall in holes:
        on = leg * (sd * side > 0)
        u, v = (col - c0) * .012, (row - r0) * .012
        v = v + .10 * u * side - .10 * np.abs(u) + .005 * noise(np.c_[u, u * 0, u * 0 + r0], .014, 2)
        d = np.sqrt((u / w) ** 2 + (v / tall) ** 2) + .16 * noise(np.c_[u, v, 0 * u + r0], (.006, .004, 1), 2)
        hole, fray = on * ramp(1.04, .96, d), on * ramp(1.75, 1.02, d)
        # the white cross threads that are left, sagging in the middle, and the frayed ends round the hole
        sag = (v - .12 * tall * np.cos(np.clip(u / w, -1, 1) * 1.5) + .0005 * np.sin(u * 110 + r0)) / .0036
        k = np.floor(sag)
        strand = hole * (chance(k, r0) > gone) * line(sag - k - .5, .30 * thick) * (np.abs(u / w - (chance(k, r0 + 7) - .5) * 1.2) > .10 * chance(k, r0 + 3))
        q = u / .0021 + .5 * np.sin(v * 700)
        i = np.floor(q)
        lint = fray * (1 - hole) * line(q - i - .5, .42) * ramp(1.10 + .62 * chance(i, r0 + 1), 1.05, d)
        n = chance(k, r0 + 5)
        c = mix(c, tint(rgb(17, 16, 17), 1 + 0 * s), hole)
        c = mix(c, tint(thread, .92 + .2 * n), strand * .95)
        c = mix(c, tint(thread * 1.09, 1 + .2 * fleck), np.clip(lint * .9 * thick, 0, .95))
        h = h - .0016 * hole + .0011 * strand + .0007 * lint
    return c, h


def washed(a, c, h):
    """Black denim: rubbed grey on the thighs, knees and seat, and torn across the front of both legs."""
    s, t, row, col, sd, leg, P = (a[k] for k in ('s', 't', 'row', 'col', 'sd', 'leg', 'P'))
    face = a['front'] * leg
    rub = face * (line(col - 10.5, 6) * (line(row - 24, 9) + .8 * line(row - 42, 6)))
    rub += .55 * a['back'] * leg * line(col - 35, 6) * (line(row - 15, 7) + .5 * line(row - 45, 6))
    fleck = noise(np.c_[s, t, sd], (.0016, .0055, 1), 2)
    c = mix(c, tint(rgb(104, 102, 103), 1 + .22 * fleck), np.clip(rub * (.34 + .22 * fleck + .25 * ramp(.7, .95, a['lift'])), 0, .75))
    c = c * (1 + .10 * fleck * leg)[:, None]
    # (his left +1 or right -1, row, column, half width, half height): thigh, over the knee, the knee
    return torn(a, c, h, ((-1, 20.5, 12, .034, .009), (-1, 27.5, 9.5, .056, .017), (-1, 38, 11, .066, .024),
                          (1, 23.5, 12, .046, .012), (1, 33, 10, .048, .013), (1, 39.5, 10.5, .064, .023)))


DIZZY_JEANS = dict(
    name='dizzy-jeans', kind='jeans', cut=dict(girths=(.62, .56, .475, .44, .43, .43), slack=.055, seed=5, rows=75, cuff=0, bag=None, hem=.100, seat=.97),
    cloth=rgb(36, 35, 37), worn=rgb(70, 68, 69), thread=rgb(74, 71, 70), shade=(.36, .35, .37), stud=rgb(120, 116, 110), soft=2., art=washed)

CANON_CARGOS = dict(
    name='canon-cargos', cut=dict(girths=(.68, .67, .62, .57, .55, .54), slack=.09, seed=21, rows=79, cuff=0, hem=.095, bag=(20, 37, 13, 31)),
    waist='elastic', cloth=rgb(31, 30, 32), worn=rgb(54, 52, 53), thread=rgb(62, 60, 61), shade=(.34, .33, .36))

GOLD, TAN = rgb(206, 150, 74), rgb(188, 138, 78)


def piped(a, c, h):
    """Mega's gold: a stripe down the outside of each leg, and piping round the flaps and along the pocket mouths."""
    s, t, row, col = (a[k] for k in ('s', 't', 'row', 'col'))
    d = np.abs(col - 23) * .012
    k = a['leg'] * ramp(.0125, .0118, d) * (row > 3.2)
    c = mix(c, tint(TAN, 1 + .05 * a['twill'] - .30 * line(d - .0125, .0012)), k)
    h = h + .0006 * k
    mouth = np.abs((col - (12.5 + (row - 3.2) * .52)) * .012 * .88 + .001)
    cord = a['leg'] * a['front'] * (row > 3.2) * (row < 16.5) * ramp(.0036, .0026, mouth)
    edge = a['flap'] * ramp(.0062, .0054, a['edge'])
    cord = np.maximum(cord, edge)
    tab = a['bag'] * ramp(.0095, .0088, np.abs(col - 21.5) * .012) * ramp(24, 24.1, row) * ramp(30.6, 30.5, row)
    c = mix(c, tint(GOLD, 1 + 0 * s), np.maximum(cord, tab))
    return c, h + .0012 * cord + .0010 * tab


MEGA_CARGOS = dict(
    name='mega-cargos', cut=dict(girths=(.66, .64, .59, .55, .53, .52), slack=.07, seed=8, rows=74, cuff=0, hem=.10, bag=(21, 38, 13, 30)), belt='plate', tucked=('Crewneck', 'tee'),
    cloth=rgb(38, 34, 35), worn=rgb(60, 53, 53), thread=rgb(70, 62, 60), shade=(.36, .33, .34), clear=.011, stud=GOLD, art=piped)


# ---- Joker's tank ---------------------------------------------------------------------------------------------
def hang_tank():
    m = base('Crewneck', 'tee').parts()[0].split()
    # start close to the skin, then cut
    d, n = outward(m.P, SKIN)
    y = m.P[:, 1]
    m.a['P'] -= (d - .0055)[:, None] * n
    m.relax(12, .5, hold=m.rim() * 1.)
    d, n = outward(m.P, SKIN)
    flat = m.P - n * d[:, None]
    m.a['P'] = slim_neck(flat) + n * np.clip(d, .0045, .012)[:, None]
    m.a.update(near(flat, SKIN, 6, m.N))
    m = clip(clip(clip(m, neckline), armhole), lambda P: P[:, 1] - .934)
    m.smooth_normals()
    m.a['R'] = m.P.copy()
    d, n = outward(m.P, SKIN)
    m.a['F'] = m.P - n * d[:, None]
    fine = m.split()
    solid = kept('trunk', lambda: Solid([SKIN.split()], [-.3, .85, -.25], [.3, 1.56, .27]))

    def hang(m, P, sec, soft, sep):
        # a size longer than he needs and roomier at the waist: it blouses over the belt and pulls from the chest
        x, y, z = m.R.T
        low = ramp(1.27, 1.06, y)
        R = np.c_[x * (1 + .06 * low), np.interp(y, [.9, 1.20, 1.34, 1.6], [.9 - .055, 1.20 - .010, 1.34, 1.6]), z * (1 + .06 * low)]
        edge = np.minimum(np.abs(neckline(m.R)), np.abs(armhole(m.R)))
        tucked = y < .955
        P = P.copy()
        P[tucked] = m.F[tucked] + m.N[tucked] * .0035
        pin = ((edge < .012) & (y > 1.2)) | tucked | (y > 1.40)
        e, _ = m.edges()
        t = m.T
        far = {}
        for a, b, c in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
            for p, q, o in zip(t[:, a], t[:, b], t[:, c]):
                far.setdefault((min(p, q), max(p, q)), []).append(o)
        bend = np.array([v for v in far.values() if len(v) == 2])
        L = lambda q: np.linalg.norm(R[q[:, 0]] - R[q[:, 1]], axis=1)
        # it has stretched unevenly, so it bunches in several places instead of one roll
        slack = 1 + .09 * ramp(1.32, 1.10, y) * noise(np.c_[x, y * 1.6, z] + 3, .055, 2)
        soften = lambda q: L(q) * (slack[q[:, 0]] + slack[q[:, 1]]) / 2
        c = Cloth(P, [], pin, solid, rest=R, ties=[(e, soften(e), 1e-7, False), (bend, soften(bend), soft, True)], gap=.0042, sep=sep, skip=.022)
        return c.run(sec, mu=.8, grav=.7)
    X = hang(m, m.P, 1.2, 1e-4, .007)
    # the finer cloth starts from it
    f2 = fine.copy()
    f2.a['P'][:len(X)] = X
    e = np.sort(np.concatenate([m.T[:, [0, 1]], m.T[:, [1, 2]], m.T[:, [2, 0]]]), 1)
    u = np.unique(e, axis=0)
    f2.a['P'][len(X):] = (X[u[:, 0]] + X[u[:, 1]]) / 2
    f2.relax(2, .4, hold=fine.rim() * 1.)
    return m, fine, hang(fine, f2.P, .2, 1e-4, .0045)


def tank():
    m, fine, X = kept('tank', hang_tank)
    high = Mesh(fine.T, P=X, N=X * 0).smooth_normals()
    pants = hang(JOKER_CARGOS)
    dark = kept('tank-open', lambda: openness(X, high.N, [(X, fine.T), (slim_neck(SKIN.P) - SKIN.N * .003, SKIN.T), (pants['X'], quads(pants['F']))], reach=.14))
    m.a['P'], m.a['N'] = X[:len(m.P)].copy(), high.N[:len(m.P)].copy()
    m.a['A'] = dark[:len(m.P)]
    m.a['E'] = np.minimum(cKDTree(m.R[m.rim() & (m.R[:, 1] > 1.0)]).query(m.R)[0], .05)
    at_ = cKDTree(fine.R)
    m = edge_band(m, .004, -m.N)

    def paint(P, NN, a):
        d, i = at_.query(a['R'], k=4)
        w = 1 / np.maximum(d, 1e-5) ** 2
        w /= w.sum(1, keepdims=True)
        real, lift = unit((high.N[i] * w[..., None]).sum(1)), (dark[i] * w).sum(1)
        x, y, z = a['R'].T
        th = np.arctan2(x, z)
        bind = ramp(.0135, .0115, a['E'])
        ribs = np.abs(np.sin(th * .16 * np.pi / .0034))
        knit = noise(a['R'], (.0011, .0022, .0011), 2)
        sewn = ramp(1.462, 1.435, y)                     # the straps' tops are all binding
        bind = np.maximum(bind, 1 - sewn)
        groove = line(a['E'] - .0128, .0010) * sewn
        thread = line(a['E'] - .0100, .0006) * sewn * (np.sin((x + y + z) * TAU / .003) > -.2)
        k = 1 - .10 * (1 - ribs) * (1 - bind) + .025 * knit - .22 * groove - .10 * thread
        c = tint(rgb(222, 217, 211), k)
        s = (ramp(1.0, .20, lift) ** .8)[:, None]
        c = c * (1 - s + s * np.array([.50, .46, .47]))
        return dict(color=c, normal=real, height=.00035 * ribs * (1 - bind) + .0007 * bind - .0007 * groove)
    m.a.pop('A')
    m, mat = painted(m, paint, 2048 if not os.environ.get('DRAFT') else 1024, rough=.92)
    for q in ('R', 'E', 'F'):
        m.a.pop(q)
    finish('joker-tank', [('Tank', m, mat)])


# ---- bandana --------------------------------------------------------------------------------------------------
def hang_flag():
    """A square of cotton folded corner to corner, bunched at the top and hung over the belt."""
    pants = hang(JOKER_CARGOS)
    P = pants['X']
    leg = Mesh(quads(pants['F']), P=P, N=P * 0).smooth_normals()
    solid = Solid([leg, SKIN.split()], [-.26, .5, -.02], [.02, 1.02, .27], .004)
    n, w, step = 60, 36, .0062                         # rows, columns
    u, v = np.meshgrid(np.linspace(-.5, .5, w + 1), np.arange(n + 1) * step)
    x0, z0 = -.092, .150
    # gathered into deep pleats at the belt, let go below it
    open_ = ramp(0, .16, v)
    G = np.stack([x0 + u * (.050 + .075 * open_) - .10 * v * .3, .966 - v * .97, z0 + .014 * np.sin(u * TAU * 3.5) * (1 - .5 * open_) + .02 * open_], 2)
    ix = np.arange(G.size // 3).reshape(n + 1, w + 1)
    lines = [(r, step * 1.0, False) for r in ix] + [(c, step, False) for c in ix.T]
    diag = np.array([(ix[i + a, j], ix[i + 1 - a, j + 1], step * 1.42) for a in (0, 1) for i in range(n) for j in range(w)])
    p = G.reshape(-1, 3)
    pin = (v < step * 3.5).ravel()
    gap = np.full(len(p), .006)
    gap[(v < .045).ravel()] = .0135                    # over the belt
    c = Cloth(p, lines, pin, solid, rest=np.c_[u.ravel() * w * step, -v.ravel(), 0 * v.ravel()], diagonals=diag, gap=gap, sep=.0062, skip=.02, fold=((2, 5e-5), (4, 2e-4)))
    c.run(2.2, mu=.5, grav=7)
    return c.X.reshape(n + 1, w + 1, 3)


def bandana():
    G = kept('flag', hang_flag)
    n, w = G.shape[:2]
    N = grid_normals(G)
    if N[..., 2].mean() < 0:
        N = -N
    p = G.reshape(-1, 3)
    sk = near(p, base('Denim'), 24)
    # hangs from the belt: only part of it goes with the thigh, so it falls back instead of standing out
    belt = Source(os.path.join(ROOT, 'wardrobe', 'joker-cargos.glb')).part('Trousers')
    hip = near(p, belt.take(belt.P[:, 1] > .945), 6)
    leg = np.array([n.startswith('thigh') for n in JOINTS])               # the knot stays at the belt when the leg comes up
    hip['W'] = np.where(leg[hip['J']], hip['W'] * .25, hip['W'])
    hip['W'] /= hip['W'].sum(1, keepdims=True)
    sk.update(blend(sk, hip, .05 + .95 * ramp(.88, .945, p[:, 1])))
    v, u = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, w), indexing='ij')
    pants = hang(JOKER_CARGOS)
    F = grid_faces(n, w)
    full = Mesh(F, P=G.reshape(-1, 3), N=N.reshape(-1, 3), J=sk['J'], W=sk['W'], C=sk['C'] * 0, S=np.c_[v.ravel(), u.ravel()])
    full.a['A'] = openness(full.P, full.N, [(full.P, full.T), (pants['X'], quads(pants['F']))], reach=.10)
    end = 1 - .30 * u.ravel()                                            # slanted end, long at his hip
    m = clip(full, end - v.ravel() + 1e-6)
    m.face_out()
    back = m.copy()                                                    # the folded-under layer, seen from behind and below
    back.a['P'] -= back.N * .0022
    back.a['N'] *= -1
    back.T = back.T[:, ::-1]
    m.a['F'], back.a['F'] = np.ones(len(m.P)), np.zeros(len(back.P))
    m = join(m, back)
    light, dark = art.paisley()

    def paint(P, NN, a):
        v, u = a['S'].T
        # across the diagonal of the square, so its printed border runs along both long edges
        L, Wd = .372, .223
        p, q = v * L / .56, (u - .5) * Wd / .56
        s = np.clip([p * .707 + q * .707 + .10, p * .707 - q * .707 + .10], 0, 1) * (light.shape[0] - 1)
        l, d = (map_coordinates(k, [s[1], s[0]], order=1) for k in (light, dark))
        weft = np.sin(v * L * TAU / .0016) * np.sin(u * Wd * TAU / .0016)
        hem = line(np.minimum(np.minimum(u, 1 - u) * Wd, (1 - .30 * u - v) * L) - .004, .0008)
        k = 1 + .06 * noise(P, .03, 2) + .03 * weft - .22 * hem
        c = tint(rgb(226, 156, 18), k)
        c = mix(mix(c, tint(rgb(248, 232, 190), k), l * .95), tint(rgb(62, 38, 12), k), d * .95)
        s = (ramp(1.0, .2, a['A']) ** .8)[:, None]
        c = c * (1 - s + s * np.array([.56, .36, .20])) * (.8 + .2 * a['F'][:, None])
        return dict(color=c, height=.00006 * weft - .0004 * hem)
    m, mat = painted(m, paint, 1024, rough=.82)
    for q in ('S', 'A', 'F'):
        m.a.pop(q)
    finish('joker-bandana', [('Bandana', m, mat)])


# ---- sneakers -------------------------------------------------------------------------------------------------
def on_foot(m):
    """A shoe goes with the foot, but the top of the sock with the shin, or it comes through the trousers when a heel lifts."""
    part, y = np.round(m.Q[:, 2]), m.P[:, 1]
    sock = (part == 4) * ramp(.07, .11, y)
    if y[part == 0].max() > .12:                           # a high-top's collar bends with the ankle
        sock = np.maximum(sock, ramp(.080, .135, y))
    m.a.update(near(m.P, base('LowTops'), 6))
    m.a.update(blend(dict(J=m.J, W=m.W), near(m.P * [1, .8, 1] + [0, .03, 0], SKIN, 6), sock))


def sneakers(name, tones, make=None, rough=.5, **k):
    m = shoe.build(over=k.get('over'), **(make or {}))
    y = min(m.P[:, 1].min(), 0)                            # a platform goes on down
    ground = (np.array([[-1, y, -1], [1, y, -1], [1, y, 1], [-1, y, 1.]]), np.array([[0, 1, 2], [0, 2, 3]]))
    m.a['A'] = openness(m.P, m.N, [(m.P, m.T), ground], reach=.05)
    on_foot(m)
    m, mat = painted(m, shoe.paint(tones, **k), 2048, rough=rough)
    mat['color'] = mat['color'].resize((1024, 1024), 1)
    r = m.copy()                                           # the right shoe is the left one mirrored, and shares its picture
    r.a['P'][:, 0] *= -1
    r.a['N'][:, 0] *= -1
    r.T = r.T[:, ::-1]
    on_foot(r)
    for q in ('Q', 'A'):
        m.a.pop(q), r.a.pop(q)
    finish(name, [('Sneakers', join(m, r), mat)])


YELLOW, BLACK, WHITE = rgb(226, 158, 20), rgb(31, 30, 31), rgb(232, 229, 222)
SHOES = {      # overlays, panels, sole, lace, lining; then toe guard, eyestay, strap, heel, toe box
    'joker-shoes': lambda n: sneakers(n, (YELLOW, WHITE, rgb(236, 233, 226), rgb(240, 238, 233), rgb(228, 225, 218))),
    'dizzy-shoes': lambda n: sneakers(n, (YELLOW, WHITE, rgb(236, 233, 226), rgb(240, 238, 233), BLACK), blocks=(BLACK, YELLOW, BLACK, YELLOW, YELLOW), warm=(.50, .40, .32)),
    'mega-shoes': lambda n: sneakers(n, (rgb(228, 225, 220), rgb(236, 233, 228), rgb(238, 236, 231), rgb(242, 240, 236), rgb(224, 221, 215)), warm=(.50, .45, .43)),
    'canon-shoes': lambda n: sneakers(n, (rgb(38, 37, 38), rgb(33, 32, 33), rgb(29, 28, 29), rgb(44, 43, 44), rgb(27, 26, 27)), warm=(.4, .4, .42)),
}

PIECES = {p['name']: (lambda _, p=p: build(p)) for p in (JOKER_CARGOS, DIZZY_JEANS, CANON_CARGOS, MEGA_CARGOS)}
PIECES |= {'joker-tank': lambda _: tank(), 'joker-bandana': lambda _: bandana(), **SHOES}
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name](name)

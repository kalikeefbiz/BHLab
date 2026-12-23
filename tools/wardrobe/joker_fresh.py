"""Joker's second outfit: every piece cut as cloth and draped (cut.py, drape.py), then painted on its flat pattern.

    python3 joker_fresh.py [cargos tank bandana shoes]   -> wardrobe/joker2-<piece>.glb
"""
import os
import pickle
import sys
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
import art
import cut
import shoe
from cloth import Mesh, bake, clip, edge_band, four, join, near, noise, outward, ramp, unit
from drape import Cloth, Solid
from pieces import SKIN, armhole, base, finish, line, mix, neckline, painted, rgb, slim_neck, tint
from shade import openness

TMP = os.environ.get('CACHE', '/tmp/joker-fresh')
os.makedirs(TMP, exist_ok=True)
TAU = 2 * np.pi
CLOTH = rgb(158, 114, 70)
SHADE = np.array([.46, .33, .27], np.float32)      # what khaki turns to in its folds


def kept(name, make):
    """Slow steps are kept between runs; delete the folder to redo them."""
    f = f'{TMP}/{name}.pkl'
    if not os.path.exists(f):
        made = make()
        with open(f, 'wb') as h:
            pickle.dump(made, h)
    with open(f, 'rb') as h:
        return pickle.load(h)


def quads(F):
    return np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])


def grid_faces(n, m, flip=False):
    i = np.arange(n * m).reshape(n, m)
    q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], 2).reshape(-1, 4)
    return quads(q[:, ::-1] if flip else q)


def grid_normals(G):
    a, b = np.gradient(G, axis=0), np.gradient(G, axis=1)
    return unit(np.cross(a, b))


def blend(a, b, k):
    """Joints and weights k of the way from a to b."""
    full, r = np.zeros((len(k), 68), np.float32), np.arange(len(k))
    for q, w in ((a, 1 - k), (b, k)):
        for c in range(4):
            np.add.at(full, (r, q['J'][:, c]), q['W'][:, c] * w)
    J, W = four(full)
    return dict(J=J, W=W)


def low_shoe():
    """Both sneakers' outer surface, for cloth to land on."""
    m = shoe.build()
    m = Mesh(m.T[np.isin(m.Q[m.T[:, 0], 2], (0, 1, 2, 4))], **m.a)
    r = m.copy()
    r.a['P'][:, 0] *= -1
    r.a['N'][:, 0] *= -1
    r.T = r.T[:, ::-1]
    return join(m, r)


# ---- cargos ---------------------------------------------------------------------------------------------------
def hang_cargos():
    solid = kept('solid', lambda: Solid([SKIN.split(), low_shoe()], [-.3, 0, -.25], [.3, 1.02, .27]))

    def hang(g, P, sec, **k):
        c = Cloth(P, g['lines'], g['pin'], solid, rest=np.c_[g['S'][:, 1:] * cut.STEP, g['S'][:, 0] + g['K'] * .5], diagonals=g['diag'],
                  mirror=np.sign(P[:, 0]) * (np.abs(P[:, 0]) > 1e-6), **k)
        return c.run(sec, mu=.8, grav=3)
    how = dict(girths=(.68, .66, .60, .54, .50, .46), slack=.13, seed=11)
    a, b = cut.cargos(**how), cut.cargos(fine=2, **how)
    X = hang(a, a['P'], 2., fold=((2, 1e-5), (4, 3e-5)), sep=.010)
    b['X'] = hang(b, cut.refine(a, X, b), .22, fold=((2, 1e-5), (4, 4e-5), (8, 8e-5)), sep=.006, skip=.02)
    return b


def open_cargos(X, N, side, casters):
    """Shadow on each leg without the other one in the way: he does not always stand with them together."""
    out = np.ones(len(X))
    for s in (1, -1):
        on = side == s
        mine = [(P, T[(P[T][:, :, 0] * s).mean(1) > 0]) for P, T in casters]
        out[on] = openness(X[on], N[on], mine, reach=.20)
    return out


def chart(G, S, uv, part, every=2, flip=False):
    """A low mesh over every second point of a grid, with its place on the pattern."""
    keep = lambda n: np.unique(np.r_[np.arange(0, n, every), n - 1])
    i, j = keep(G['P'].shape[0]), keep(G['P'].shape[1])
    pick = lambda a: a[np.ix_(i, j)].reshape(-1, a.shape[-1])
    m = Mesh(grid_faces(len(i), len(j), flip), **{k: pick(v) for k, v in G.items()})
    m.a['S'] = pick(S)
    m.a['U'] = pick(uv).astype(np.float32)
    m.a['K'] = np.full(len(m.P), float(part))
    return m


SIZE = 1.50        # metres of pattern across the texture


def cargos():
    g = kept('cargos', hang_cargos)
    X, f = g['X'], g['fine']
    N = Mesh(quads(g['F']), P=X, N=X * 0).smooth_normals().N
    slim = base('Denim')
    # the leg as it hangs without its folds, for skinning: folds then move with the leg instead of tearing on it
    smooth = g['P'].copy()
    rows = np.round(g['S'][:, 1] * f).astype(int)
    level = np.bincount(rows, X[:, 1]) / np.bincount(rows)
    smooth[:, 1] = np.minimum(level[rows], g['P'][:, 1] + .02)
    skin = near(smooth, slim, 24)
    # below the fork a leg follows its own thigh only, however close the other one is
    own = {k: v.copy() for k, v in skin.items()}
    for s in (1, -1):
        on = g['S'][:, 0] == s
        half = slim.take(slim.P[:, 0] * s > 0)
        for k, v in near(smooth[on], half, 24).items():
            own[k][on] = v
    skin.update(blend(skin, own, ramp(-1, 7, g['S'][:, 1] - cut.CROTCH) * (g['S'][:, 1] > cut.CROTCH)))
    # the waistband moves exactly as the body and the tank under it do, or the belt sinks in at the back
    body = near(smooth, SKIN, 10)
    k = ramp(7, 4, g['S'][:, 1])[:, None]
    skin.update(blend(skin, body, k[:, 0]), C=body['C'] * k)          # loose cloth does not follow muscles
    charts, casters = [], [(X, quads(g['F']))]
    s = low_shoe()
    casters.append((s.P, s.T))
    grids = {}                                                        # what the texture reads: fine normals by pattern place
    for k, side in enumerate((1, -1)):
        ia, ib = g['grids'][side]
        c = cut.CROTCH * f
        full = np.c_[ia[c:], ib[c:, 1:]]
        take = lambda ix: dict(P=X[ix], N=N[ix], J=skin['J'][ix], W=skin['W'][ix], C=skin['C'][ix])
        r, q = np.meshgrid(np.arange(ia.shape[0]) / f, np.arange(full.shape[1]) / f, indexing='ij')
        S = np.stack([r, q, 0 * r + side], 2)
        uv = np.stack([.012 + k * .745 + q * cut.STEP, .012 + r * cut.STEP], 2) / SIZE
        n = ia.shape[1]
        charts.append(chart(take(ia[:c + 1]), S[:c + 1, :n], uv[:c + 1, :n], 0, f, side < 0))
        charts.append(chart(take(full), S[c:], uv[c:], 0, f, side < 0))
        grids[side, 0] = (np.r_[np.c_[ia[:c], np.repeat(ia[:c, -1:], ib.shape[1] - 1, 1)], full], 0, 0)
        b = g['grids'][side, 1]
        r0, _, c0, _ = cut.BAG
        bs = S[r0 * f:r0 * f + b.shape[0], c0 * f:c0 * f + b.shape[1]]
        at = np.array([.012 + k * .23, 1.05])
        uvb = np.stack([at[0] + (bs[..., 1] - c0) * cut.STEP, at[1] + (bs[..., 0] - r0) * cut.STEP], 2) / SIZE
        charts.append(chart(take(b), bs, uvb, 1, f, side < 0))
        grids[side, 1] = (b, r0, c0)
        # flap: lies over the top of the pocket, a little wider than it
        i, j = np.arange((r0 - 1) * f, (r0 + 5) * f), np.arange(c0 * f - 2, cut.BAG[3] * f + 3)
        under = ia[np.ix_(i, j)]
        Q = X[under].copy()
        a0, b0 = f, 2
        Q[a0:, b0:-b0] = X[b[:len(i) - a0]]
        nrm = grid_normals(Q) * (1 if side > 0 else -1)
        nrm = nrm * np.sign((nrm * N[under]).sum(-1).mean())
        flat = np.stack([gaussian_filter(Q[..., d], (1.5, 2.5), mode='nearest') for d in range(3)], 2)
        nrm = unit(np.stack([gaussian_filter(nrm[..., d], 3, mode='nearest') for d in range(3)], 2))
        proud = np.maximum(((Q - flat) * nrm).sum(-1), 0).max(1, keepdims=True)
        t = np.linspace(0, 1, len(i))[:, None]
        flat = flat + nrm[..., :] * ((.0045 + .003 * t) * ramp(-.05, .15, t) + proud * .7)[..., None]
        fn = grid_normals(flat)
        fn = fn * np.sign((fn * nrm).sum(-1).mean())
        G = dict(P=flat, N=fn, J=skin['J'][under], W=skin['W'][under], C=skin['C'][under])
        fs = np.stack([*np.meshgrid(np.arange(len(i)) / f, np.arange(len(j)) / f, indexing='ij'), np.full(under.shape, float(side))], 2)
        uvf = np.stack([.50 + k * .25 + fs[..., 1] * cut.STEP, 1.05 + fs[..., 0] * cut.STEP], 2) / SIZE
        flap = chart(G, fs, uvf, 2, f, side < 0)
        flap.face_out()
        casters.append((flap.P, flap.T))
        charts.append(edge_band(flap, .0045, -flap.N))
    # belt and its loops, round the top
    ring = np.r_[g['grids'][1][0][:3 * f, :].T, g['grids'][-1][0][:3 * f, ::-1].T[1:-1]].T      # rows x round
    n = ring.shape[1]
    ring = np.c_[ring, ring[:, :1]]
    BP = np.stack([gaussian_filter(X[ring][..., d], (0, 2), mode='wrap') for d in range(3)], 2)
    BN = unit(BP * [1, 0, 1] - [0, 0, -.008])
    round_ = np.linspace(0, 1, n + 1)
    rr = np.arange(3 * f) / f

    def strap(i0, i1, j, lift, part, u0, v0):
        r = np.linspace(i0, i1, 4)
        jj = np.asarray(j) % n
        k = np.stack([[np.interp(r, rr, BP[:, q, d]) for d in range(3)] for q in jj]).transpose(2, 0, 1)
        nn = BN[0, jj][None].repeat(4, 0)
        up = lift * np.array([.55, 1, 1, .55])[:, None, None]
        jx = ring[0][jj]
        G = dict(P=k + nn * up, N=nn, J=np.repeat(skin['J'][jx][None], 4, 0), W=np.repeat(skin['W'][jx][None], 4, 0), C=np.repeat(skin['C'][jx][None], 4, 0))
        w = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G['P'][1], axis=0), axis=1))]
        S = np.stack([*np.meshgrid(np.linspace(0, 1, 4), w, indexing='ij'), np.zeros((4, len(w)))], 2)
        uv = np.stack([u0 + S[..., 1], v0 + S[..., 0] * (i1 - i0) * cut.STEP], 2) / SIZE
        m = chart(G, S, uv, part, 1)
        m.face_out()
        return edge_band(m, .003, -m.N)
    charts.append(strap(.25, 2.75, np.arange(0, n + 1), .0066, 3, .012, 1.33))
    for k, a in enumerate((.055, .16, .30, .42, .5, .58, .70, .84, .945)):
        c = int(a * n)
        charts.append(strap(-.05, 3.1, np.arange(c - 1, c + 2), .0098, 4, .012 + k * .03, 1.38))
    m = join(*charts)
    print('cargos', len(m.P), len(m.T))
    m.a['A'] = np.ones(len(m.P))
    # shadow is worked out on the fine cloth, then read by pattern place
    open_ = kept('cargos-open', lambda: open_cargos(X, N, g['S'][:, 0], casters))
    k = m.K > 1.5
    m.a['A'][k] = openness(m.P[k], m.N[k], casters, reach=.22)

    def paint(P, NN, at):
        row, col, sd = at['S'].T
        K = np.round(at['K'])
        real, shade = NN.copy(), at['A'].copy()
        for (side, part), (ix, r0, c0) in grids.items():
            on = (K == part) & (sd * side > 0)
            c = [(row[on] - r0) * f, (col[on] - c0) * f]
            real[on] = np.stack([map_coordinates(N[ix][..., d], c, order=2, mode='nearest') for d in range(3)], 1)
            shade[on] = map_coordinates(open_[ix], c, order=1, mode='nearest')
        s, t = row * cut.STEP, col * cut.STEP
        leg, bag, flap, belt, loop = (K == k for k in range(5))
        M = cut.STEP
        groove, thread, h = np.zeros(len(P)), np.zeros(len(P)), np.zeros(len(P))
        dash = lambda along: ramp(-.35, .1, np.sin(along * TAU / .0042))

        def seam(d, along, on, double=True, deep=1.):
            """A sewn seam: a sunken line, a raised lip beside it, one or two rows of stitches."""
            nonlocal groove, thread, h
            on = on * 1.
            groove = np.maximum(groove, line(d, .0011) * on * deep)
            pucker = np.sin(along * TAU / .013 + 3 * noise(P, .02, 2)) * line(np.abs(d) - .006, .006)
            h += on * (.0007 * ramp(0, .0012, d) * ramp(.0095, .0085, d) + .00016 * pucker)
            for o in ((.0022, .0075) if double else (.0028,)):
                thread = np.maximum(thread, line(d - o, .00075) * dash(along) * on)
        front, back = col < cut.NA / 2, (col > cut.NA / 2) & (col <= cut.NA)
        below = row > 3.2
        seam(t - cut.NA / 2 * M, s, leg & below & (row < cut.ROWS - 3))
        seam((cut.NA + cut.NB / 2) * M - t, s, leg & (row > cut.CROTCH) & (row < cut.ROWS - 3), False)
        seam(np.where(front, t, cut.NA * M - t), s, leg & below & (row < np.where(front, 10.5, cut.CROTCH + .3)) & (col <= cut.NA))
        seam(s - 3.2 * M, t, leg & (row < 6))
        # slash pocket mouths
        a = (col - (12.5 + (row - 3.2) * .52)) * M * .88
        seam(-a, s, leg & below & (row < 16.5), True, 1.6)
        # fly, on his left
        j = np.where(row < 10, 3.6 * M - t, 3.6 * M - np.hypot(t, (row - 10) * M * 1.0) )
        seam(j, s + t, leg & below & (sd > 0) & front & (row < 13.6), True, .35)
        groove = groove * (1 - .6 * (leg & front & (col < 1.2) & (row > 3.4)))
        # back welt pockets with a button
        bx, by = (col - (cut.NA - 9.5)) * M, (row - 7.2) * M
        welt = np.maximum(np.abs(bx) - .062, np.abs(by) - .0065)
        in_ = leg & back & (row < 14)
        groove = np.maximum(groove, in_ * (line(welt, .0010) + line(by + .001, .0011) * (np.abs(bx) < .06)) * 1.2)
        thread = np.maximum(thread, in_ * line(welt - .0035, .0007) * dash(bx + by))
        dart = in_ * below * (row < 6.6) * line(bx - .0, .0010)
        groove = np.maximum(groove, dart)
        # cargo bag: edge stitching and a box pleat; flap: double stitching and two snaps
        r0, r1, c0, c1 = cut.BAG
        e = np.minimum(np.minimum(col - c0, c1 - col), np.minimum(row - r0, r1 - row)) * M
        seam(e - .001, s + t, bag)
        mid = np.abs(col - (c0 + c1) / 2) * M
        groove = np.maximum(groove, bag * line(mid - .021, .0013) * 1.3)
        h += bag * .0016 * ramp(.0215, .0205, mid)
        fw, fh = (cut.BAG[3] - cut.BAG[2]) * M + .024, 11 / 2 * M
        fe = np.minimum(np.minimum(t, fw - t), fh - s)
        seam(fe - .001, s + t, flap)
        seam(s - .003, t, flap, True)
        snap = np.minimum(np.hypot(t - .032, s - fh + .017), np.hypot(t - fw + .032, s - fh + .017))
        button = np.where(flap, snap, np.where(in_ * 1 > 0, np.hypot(bx, by - .016), 1))
        stud = ramp(.0068, .0062, button)
        h += .0016 * stud - .0008 * line(button - .0045, .0008)
        # whiskers: creases that fan out from the fork over the thigh, from sitting and walking
        fan = np.where(front, col, cut.NA - col)
        q_ = (row - 13 + .36 * fan) + 1.2 * noise(np.c_[s, t, sd], (.09, .06, 1), 2)
        h += leg * (col <= cut.NA) * .0021 * np.clip(np.sin(q_ * 1.75), -.3, 1) ** 1 * ramp(3.6, 7, row) * ramp(26, 17, row) * ramp(16, 5, fan) * ramp(.3, 1.8, fan) * (.45 + .55 * front)
        # elastic at the ankle
        ribs = leg * ramp(cut.ROWS - 3.2, cut.ROWS - 3, row) * (np.sin(t * TAU / .009) * .5 + .5)
        # the cloth itself
        twill = np.sin((s + t * 1.7) * TAU / .0030) * .5 + .5
        slub = noise(np.c_[s, t, sd], (.007, .0022, 1), 2)
        age = noise(np.c_[s, t, sd + K], (.07, .05, 1), 3)
        lift = np.clip(shade, 0, 1)
        k = 1 + .045 * (twill - .5) + .05 * slub + .06 * age - .10 * ribs
        c = tint(CLOTH, k)
        # raised edges and fold tops fade a little, the way washed canvas does
        c = mix(c, tint(rgb(190, 148, 100), k), np.clip(ramp(.80, .97, lift) * .30 + ramp(.0003, .0009, h) * .22, 0, 1) * ~(belt))
        c = mix(c, tint(rgb(196, 152, 100), 1 + 0 * s), np.clip(thread, 0, 1) * .75)
        c = mix(c, tint(CLOTH * [.40, .34, .30], 1 + 0 * s), np.clip(groove, 0, 1) * .85)
        c = mix(c, tint(rgb(74, 52, 34), 1 + .3 * line(button - .0045, .001)), stud)
        # belt: black leather, stitched edges
        w = (cut.STEP * 2.5)
        edge = np.minimum(row, 1 - row) * w
        leather = tint(rgb(30, 28, 28), 1 + .25 * noise(P, .004, 2) + .8 * line(edge - .0035, .0006) * dash(col))
        c = np.where(belt[:, None], leather, c)
        h = np.where(belt, .0006 * ramp(0, .002, edge) - .0005 * line(edge - .0035, .0008), h)
        c = mix(c, tint(CLOTH * .7, 1 + 0 * s), loop * line(np.abs(col - .006) - .0045, .0008) * .7)
        # folds: warm and deep, never grey
        d = (ramp(1.0, .22, lift) ** .85)[:, None]
        c = c * (1 - d + d * np.where(belt[:, None], .5, SHADE))
        return dict(color=c, normal=real, height=h + .00010 * twill * ~belt - .0009 * np.clip(groove, 0, 1.2) + .0003 * thread + .0006 * ribs)
    draft = 2 if os.environ.get('DRAFT') else 1
    b = bake(m, paint, 2048 // draft)
    nm = b['normal'].resize((1024, 1024), 1) if not os.environ.get('NM2K') else b['normal']
    if os.environ.get('KEEP'):
        b['color'].save('/tmp/s/cargos-color.png'); b['normal'].save('/tmp/s/cargos-normal.png')
    for q in ('S', 'K', 'A'):
        m.a.pop(q)
    finish('joker2-cargos', [('Cargos', m, dict(color=b['color'], normal=nm, rough=.88))])


# ---- tank -----------------------------------------------------------------------------------------------------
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
    pants = kept('cargos', hang_cargos)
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
        groove = line(a['E'] - .0128, .0010)
        thread = line(a['E'] - .0100, .0006) * (np.sin((x + y + z) * TAU / .003) > -.2)
        k = 1 - .10 * (1 - ribs) * (1 - bind) + .025 * knit - .22 * groove - .10 * thread
        c = tint(rgb(222, 217, 211), k)
        s = (ramp(1.0, .20, lift) ** .8)[:, None]
        c = c * (1 - s + s * np.array([.50, .46, .47]))
        return dict(color=c, normal=real, height=.00035 * ribs * (1 - bind) + .0007 * bind - .0007 * groove)
    m.a.pop('A')
    m, mat = painted(m, paint, 2048 if not os.environ.get('DRAFT') else 1024, rough=.92)
    for q in ('R', 'E', 'F'):
        m.a.pop(q)
    finish('joker2-tank', [('Tank', m, mat)])


# ---- bandana --------------------------------------------------------------------------------------------------
def hang_flag():
    """A square of cotton folded corner to corner, bunched at the top and hung over the belt."""
    pants = kept('cargos', hang_cargos)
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
    hip = near(p * [1, 0, 1] + [0, .955, 0], SKIN, 10)
    sk.update(blend(sk, hip, .22 + .78 * ramp(.86, .95, p[:, 1])))
    v, u = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, w), indexing='ij')
    pants = kept('cargos', hang_cargos)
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
    finish('joker2-bandana', [('Bandana', m, mat)])


# ---- sneakers -------------------------------------------------------------------------------------------------
def shoes():
    m = shoe.build()
    pants = kept('cargos', hang_cargos)
    m.a['A'] = openness(m.P, m.N, [(m.P, m.T), (np.array([[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1.]]), np.array([[0, 1, 2], [0, 2, 3]]))], reach=.05)
    m.a.update(near(m.P, base('LowTops'), 6))
    m, mat = painted(m, shoe.paint((rgb(226, 158, 20), rgb(232, 229, 222), rgb(236, 233, 226), rgb(240, 238, 233), rgb(228, 225, 218))), 1024 if os.environ.get('DRAFT') else 2048, rough=.5)
    mat['color'] = mat['color'].resize((1024, 1024), 1)
    for q in ('Q', 'A'):
        m.a.pop(q)
    r = m.copy()                                           # the right shoe is the left one mirrored, and shares its picture
    r.a['P'][:, 0] *= -1
    r.a['N'][:, 0] *= -1
    r.T = r.T[:, ::-1]
    r.a.update(near(r.P, base('LowTops'), 6))
    finish('joker2-shoes', [('Sneakers', join(m, r), mat)])


PIECES = dict(cargos=cargos, tank=tank, bandana=bandana, shoes=shoes)
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name]()

"""Trousers cut as cloth and draped (cut.py, drape.py), then painted on their flat pattern. One builder for every pair:

    build(dict(name='joker-cargos', cut=dict(girths=..., rows=..., cuff=..., bag=...), cloth=rgb(...), ...))

name   the file, wardrobe/<name>.glb            cut    what cut.trousers() takes: widths, length, elastic, pocket
cloth, worn, thread   colours: the cloth, its rubbed edges, its stitches       shade  what the cloth turns to in its folds
plain  True for no fly and no back pockets
kind   'jeans' for scooped and patch pockets    waist  'elastic', or loops for a belt        belt   'leather' or 'plate'
tucked base mesh whose waist it moves with, if not the skin        clear  how far the hem stands off the shoe
soft   how easily it folds (1 = canvas)         art    function(places, colour, height) for a wash, tears or piping
See outfits.py for the pairs we have.
"""
import os
import pickle
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
import cut
import shoe
from cloth import Mesh, bake, edge_band, four, join, near, noise, ramp, unit
from drape import Cloth, Solid
from pieces import SKIN, base, finish, line, mix, rgb, tint
from shade import openness

TMP = os.environ.get('CACHE', '/tmp/joker-fresh')
os.makedirs(TMP, exist_ok=True)
TAU = 2 * np.pi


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


def hang(st):
    """The cloth of a pair of trousers after it has fallen (kept between runs)."""
    return kept(st["name"], lambda: _hang(st))


def _hang(st):
    solid = kept('solid', lambda: Solid([SKIN.split(), low_shoe()], [-.3, -.03, -.25], [.3, 1.02, .27], floor=0))

    def fall(g, P, sec, free, **k):
        hem = (g['S'][:, 1] > g['rows'] - .1) & (g['cuff'] == 0)
        c = Cloth(P, g['lines'], g['pin'] + hem, solid, rest=np.c_[g['S'][:, 1:] * cut.STEP, g['S'][:, 0] + g['K'] * .5], diagonals=g['diag'],
                  mirror=np.sign(P[:, 0]) * (np.abs(P[:, 0]) > 1e-6), **k)
        c.gap[P[:, 1] < .30] = st.get('clear', .004)          # off the sneaker
        run = dict(mu=.8, grav=st.get('grav', 3))
        c.run(sec, **run)
        if hem.any():                                # an open hem is held while the leg folds, then let go onto the shoe
            c.w[hem] = 1
            c.run(free, **run)
        return c.X
    a, b = cut.trousers(**st['cut']), cut.trousers(fine=2, **st['cut'])
    soft = st.get('soft', 1.)
    X = fall(a, a['P'], 2., .25, fold=((2, 1e-5 * soft), (4, 3e-5 * soft)), sep=.010)
    b['X'] = fall(b, cut.refine(a, X, b), .16, .06, fold=((2, 1e-5 * soft), (4, 4e-5 * soft), (8, 8e-5 * soft)), sep=.006, skip=.02)
    return b


def open_legs(X, N, side, casters):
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


def buckle(BP, BN, ring, skin, f):
    """A plain gold plate on the front of the belt."""
    n = ring.shape[1] - 1
    j = np.arange(-2 * f, 2 * f + 1)
    p = np.stack([[np.interp(r, np.arange(len(BP)) / f, BP[:, q % n, d]) for d in range(3)] for r in (.15, 2.85) for q in j]).reshape(2, len(j), 3)
    # flat across, not wrapped round him
    x = p[..., 0]
    front = p[..., 2].max() + .010
    G = np.stack([x, p[..., 1].mean(1, keepdims=True) + 0 * x, front - .35 * np.abs(x) ** 1.3], 2)
    G = np.stack([G[0] * (1 - u) + G[1] * u for u in np.linspace(0, 1, 5)])
    jx = ring[1][np.zeros(G.shape[:2], int)]
    m = Mesh(grid_faces(*G.shape[:2]), P=G.reshape(-1, 3), N=np.repeat([[0, 0, 1.]], G.shape[0] * G.shape[1], 0), **{k: skin[k][jx.ravel()] for k in 'JWC'})
    m.smooth_normals()
    if m.N[:, 2].mean() < 0:
        m.T, m.a['N'] = m.T[:, ::-1], -m.N
    m = edge_band(m, .007, -m.N)
    return [('Buckle', m, dict(name='jewel-gold', factor=rgb(216, 160, 82), metal=1, rough=.24))]


def knee_slack(J, W, g):
    """Loose cloth does not crease with the joint: it spreads the bend over the lower thigh and the top of the shin."""
    f, out = g['fine'], (J.copy(), W.copy())
    for side in (1, -1):
        ia, ib = g['grids'][side]
        ix = np.c_[ia, ib[:, 1:-1]][cut.CROTCH * f:]
        full = np.zeros((*ix.shape, 68), np.float32)
        r, c = np.indices(ix.shape)
        for k in range(4):
            np.add.at(full, (r, c, J[ix][..., k]), W[ix][..., k])
        wide = gaussian_filter(full, (5.5 * f, 1.5 * f, 0), mode=('nearest', 'wrap', 'nearest'))
        row = np.arange(len(ix)) / f + cut.CROTCH
        w = (ramp(18, 28, row) * ramp(62, 50, row))[:, None, None]
        a, b = four((full * (1 - w) + wide * w).reshape(-1, 68))
        out[0][ix.ravel()], out[1][ix.ravel()] = a, b
    return dict(J=out[0], W=out[1])


def build(st):
    g = hang(st)
    X, f, rows_, cuff, bag_ = g['X'], g['fine'], g['rows'], g['cuff'], g['bag']
    N = Mesh(quads(g['F']), P=X, N=X * 0).smooth_normals().N
    slim, cuff_waist = base('Denim'), st.get('waist') == 'elastic'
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
    skin.update(knee_slack(skin['J'], skin['W'], g))
    if not cuff:                                                      # an open hem rides on the shoe, so a lifted heel takes it along
        skin.update(blend(skin, near(X, base('LowTops'), 24), .9 * ramp(.19, .09, X[:, 1])))
    if bag_:                                                          # a pocket moves with the cloth it is sewn to
        r0, r1, c0, c1 = (k * f for k in bag_)
        for side in (1, -1):
            for q in 'JWC':
                skin[q][g['grids'][side, 1]] = skin[q][g['grids'][side][0][r0:r1 + 1, c0:c1 + 1]]
    # the waistband moves exactly as the body and the tank under it do, or the belt sinks in at the back
    body = near(smooth, base(*st['tucked']) if 'tucked' in st else SKIN, 10)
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
        if not bag_:
            continue
        b = g['grids'][side, 1]
        r0, _, c0, _ = bag_
        bs = S[r0 * f:r0 * f + b.shape[0], c0 * f:c0 * f + b.shape[1]]
        at = np.array([.012 + k * .23, 1.05])
        uvb = np.stack([at[0] + (bs[..., 1] - c0) * cut.STEP, at[1] + (bs[..., 0] - r0) * cut.STEP], 2) / SIZE
        charts.append(chart(take(b), bs, uvb, 1, f, side < 0))
        grids[side, 1] = (b, r0, c0)
        # flap: lies over the top of the pocket, a little wider than it
        i, j = np.arange((r0 - 1) * f, (r0 + 5) * f), np.arange(c0 * f - 2, bag_[3] * f + 3)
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
    if st.get('belt'):
        charts.append(strap(.25, 2.75, np.arange(0, n + 1), .0066, 3, .012, 1.33))
    for k, a in enumerate(() if cuff_waist else (.055, .16, .30, .42, .5, .58, .70, .84, .945)):
        c = int(a * n)
        charts.append(strap(-.05, 3.1, np.arange(c - 1, c + 2), .0098 if st.get('belt') else .0045, 4, .012 + k * .03, 1.38))
    more = buckle(BP, BN, ring, skin, f) if st.get('belt') == 'plate' else []
    m = join(*charts)
    print(st['name'], len(m.P), len(m.T))
    m.a['A'] = np.ones(len(m.P))
    # shadow is worked out on the fine cloth, then read by pattern place
    open_ = kept(st['name'] + '-open', lambda: open_legs(X, N, g['S'][:, 0], casters))
    k = m.K > 1.5
    m.a['A'][k] = openness(m.P[k], m.N[k], casters, reach=.22)

    CLOTH, SHADE = st['cloth'], np.array(st.get('shade', (.46, .33, .27)), np.float32)
    WORN, THREAD = st['worn'], st['thread']
    jeans = st.get('kind') == 'jeans'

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
        seam(t - cut.NA / 2 * M, s, leg & below & (row < rows_ - 3))
        seam((cut.NA + cut.NB / 2) * M - t, s, leg & (row > cut.CROTCH) & (row < rows_ - 3), False)
        seam(np.where(front, t, cut.NA * M - t), s, leg & below & (row < np.where(front, 10.5, cut.CROTCH + .3)) & (col <= cut.NA))
        seam(s - 3.2 * M, t, leg & (row < 6))
        # pocket mouths: slashed, or scooped with a coin pocket inside on jeans
        if jeans:
            mouth = np.hypot((col - 22.5) * M, (row - 3.2) * M * 1.15) - .118
            seam(mouth, s + t, leg & below & (col < 22.5) & (row < 13), True, 1.4)
            coin = np.maximum(np.abs(col - 17.2) * M - .036, (row - 9.2) * M)
            seam(-coin, s + t, leg & below & (sd < 0) & (mouth < -.004) & (row < 9.4), True, .6)
        else:
            a = (col - (12.5 + (row - 3.2) * .52)) * M * .88
            seam(-a, s, leg & below & (row < 16.5), True, 1.6)
        # fly, on his left
        j = np.where(row < 10, 3.6 * M - t, 3.6 * M - np.hypot(t, (row - 10) * M * 1.0) )
        seam(j, s + t, leg & below & (sd > 0) & front & (row < 13.6) & (not st.get('plain')), True, .35)
        groove = groove * (1 - .6 * (leg & front & (col < 1.2) & (row > 3.4)))
        # back welt pockets with a button
        bx, by = (col - (cut.NA - 9.5)) * M, (row - 7.2) * M
        welt = np.maximum(np.abs(bx) - .062, np.abs(by) - .0065)
        in_ = leg & back & (row < 14) & (not jeans) & (not st.get('plain'))
        if jeans:
            # yoke, and two patch pockets that end in a point
            seam((row - 5.6 - .055 * (cut.NA - col)) * M, t, leg & back & below & (row < 9))
            px, py = (col - (cut.NA - 9.8)) * M, (row - 14.2) * M
            patch_ = np.maximum(np.abs(px) - .068 + .10 * np.clip(py, 0, 1), np.abs(py) - .066 - .012 * (1 - np.abs(px) / .068) * (py > 0))
            seam(-patch_, s + t, leg & back & (row > 7.5) & (row < 22))
            h += (leg & back) * .0008 * ramp(.001, -.001, patch_)
        groove = np.maximum(groove, in_ * (line(welt, .0010) + line(by + .001, .0011) * (np.abs(bx) < .06)) * 1.2)
        thread = np.maximum(thread, in_ * line(welt - .0035, .0007) * dash(bx + by))
        dart = in_ * below * (row < 6.6) * line(bx - .0, .0010)
        groove = np.maximum(groove, dart)
        # cargo bag: edge stitching and a box pleat; flap: double stitching and two snaps
        r0, r1, c0, c1 = bag_ or cut.BAG
        e = np.minimum(np.minimum(col - c0, c1 - col), np.minimum(row - r0, r1 - row)) * M
        seam(e - .001, s + t, bag)
        mid = np.abs(col - (c0 + c1) / 2) * M
        groove = np.maximum(groove, bag * line(mid - .021, .0013) * 1.3)
        h += bag * .0016 * ramp(.0215, .0205, mid)
        fw, fh = ((bag_ or cut.BAG)[3] - (bag_ or cut.BAG)[2]) * M + .024, 11 / 2 * M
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
        # elastic at the ankle and waist, or a turned hem
        ribs = (leg * ramp(rows_ - 3.2, rows_ - 3, row) * (cuff > 0) + leg * ramp(3.1, 2.9, row) * cuff_waist) * (np.sin(t * TAU / .009) * .5 + .5)
        if not cuff:
            seam((rows_ - 1.9 - row) * M, t, leg & (row > rows_ - 4))
        # the cloth itself
        twill = np.sin((s + t * 1.7) * TAU / .0030) * .5 + .5
        slub = noise(np.c_[s, t, sd], (.007, .0022, 1), 2)
        age = noise(np.c_[s, t, sd + K], (.07, .05, 1), 3)
        lift = np.clip(shade, 0, 1)
        k = 1 + .045 * (twill - .5) + .05 * slub + .06 * age - .10 * ribs
        c = tint(CLOTH, k)
        # raised edges and fold tops fade a little, the way washed canvas does
        c = mix(c, tint(WORN, k), np.clip(ramp(.80, .97, lift) * .30 + ramp(.0003, .0009, h) * .22, 0, 1) * ~(belt))
        c = mix(c, tint(THREAD, 1 + 0 * s), np.clip(thread, 0, 1) * .75)
        c = mix(c, tint(CLOTH * (.2 + .8 * SHADE), 1 + 0 * s), np.clip(groove, 0, 1) * .85)
        c = mix(c, tint(st.get('stud', CLOTH * .46), 1 + .3 * line(button - .0045, .001)), stud)
        if 'art' in st:                                      # this pair's own wash, tears or piping
            c, h = st['art'](dict(P=P, s=s, t=t, row=row, col=col, sd=sd, leg=leg, bag=bag, flap=flap, front=front, back=back, lift=lift, edge=fe, fw=fw, fh=fh, twill=twill), c, h)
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
    for q in ('S', 'K', 'A'):
        m.a.pop(q)
    finish(st['name'], [('Trousers', m, dict(color=b['color'], normal=b['normal'].resize((1024, 1024), 1), rough=st.get('rough', .88))), *more, *(st['with']() if 'with' in st else [])])

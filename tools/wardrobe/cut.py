"""The cut of a pair of trousers as a woven grid: where each point starts, how long the cloth between points really is, and
where each point lies on the flat pattern (which is also its place in the texture).

trousers() is 12 mm cloth, for finding the folds. trousers(fine=2) is 6 mm cloth, laid on the first one's result by refine().
"""
import numpy as np
from scipy.interpolate import RectBivariateSpline
from cloth import ramp

TAU = 2 * np.pi
STEP = .012
NA, NB = 46, 14              # columns round the outside of a leg (front middle to back middle), and across its inner side
ROWS, CROTCH = 85, 14        # rows waist to hem (more rows: longer trousers, more folds), and the row where the legs part
KNEE = CROTCH + 26           # the spare length starts below this row
WAIST, FORK, HEM = .962, .785, .098
CUFF = 3                     # rows of elastic at the ankle
BAG = (22, 40, 13, 30)       # cargo pocket: rows and columns it is sewn to
GIRTHS = (.68, .67, .63, .58, .55, .51)


def _even(q, n):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    t = np.linspace(0, d[-1], n + 1)
    return np.stack([np.interp(t, d, q[:, k]) for k in range(q.shape[1])], 1)


def leg_loop(y, girth, na, nb):
    cx = np.interp(y, [0, .5, .94], [.112, .109, .103])
    cz = np.interp(y, [.1, .5, .75, .94], [.004, .016, .004, -.008])
    r, f = girth / TAU, NB / (NA + NB)
    pt = lambda t: np.c_[cx + r * np.cos(t), cz + r * np.sin(t)]
    return _even(pt(np.linspace((1 - f) * np.pi, -(1 - f) * np.pi, 200)), na), _even(pt(np.linspace(-(1 - f) * np.pi, -(1 + f) * np.pi, 80)), nb)


def hip_loop(y, na, seat=1.):
    a = np.interp(y, [.78, .86, .92, .97], [.212, .206, .192, .178])
    zf = np.interp(y, [.785, .82, .87, .92, .97], [.070, .108, .124, .124, .121])
    zb = np.interp(y, [.785, .82, .87, .92, .97], [-.092, -.140, -.156, -.150, -.130])
    t = np.linspace(0, np.pi, 300)
    s, c = np.sin(t), np.cos(t)
    q = np.c_[a * np.sign(s) * np.abs(s) ** .85, np.where(c > 0, zf, zb) * np.abs(c) ** .85]
    return _even((q - [0, -.012]) * seat + [0, -.012], na)


def trousers(fine=1, girths=GIRTHS, slack=.1, seed=3, rows=ROWS, cuff=CUFF, bag=BAG, hem=HEM, seat=1.):
    """girths: round a leg from the fork to the hem, metres. cuff: rows of elastic, 0 for an open hem. bag: the cargo
    pocket, or None. hem: height of the hem before it falls. seat: room round the hips.

    Returns a dict: P start, F quads, pin, K part (0 leg, 1 pocket), S (side, row, column) in 12 mm steps, lines and diag for
    drape.Cloth, grids {side: (outer, inner), (side, 1): pocket} of point numbers."""
    ROWS, CUFF = rows, cuff
    rows, crotch, na, nb, cuff, step = ROWS * fine, CROTCH * fine, NA * fine, NB * fine, CUFF * fine, STEP / fine
    I = np.arange(rows + 1) / fine                       # in 12 mm rows
    yc = np.interp(I, [0, CROTCH, KNEE, ROWS], [WAIST, FORK, FORK - (KNEE - CROTCH) * STEP * .93, hem])
    girth = np.interp(I / ROWS, [0, .2, .45, .7, .9, 1 - (CUFF + 1) / ROWS, 1 - CUFF / ROWS, 1], [*girths, *((.35, .33) if CUFF else (girths[-1],) * 2)])
    A, B = np.zeros((rows + 1, na + 1, 3)), np.zeros((rows + 1, nb + 1, 3))
    A[:, :, 1] = B[:, :, 1] = yc[:, None]
    u = np.linspace(0, 1, nb + 1)
    for i in range(rows + 1):
        q = hip_loop(max(yc[i], FORK), na, seat)
        if i <= crotch:
            A[i, :, 0], A[i, :, 2] = q.T
            B[i, :, 2] = q[-1, 1] + (q[0, 1] - q[-1, 1]) * u
        else:
            w = ramp(0, 11, I[i] - CROTCH)
            la, lb = leg_loop(yc[i], girth[i], na, nb)
            a, b = q * (1 - w) + la * w, np.c_[0 * u, q[-1, 1] + (q[0, 1] - q[-1, 1]) * u] * (1 - w) + lb * w
            A[i, :, 0], A[i, :, 2] = np.maximum(a[:, 0], .004), a[:, 1]
            B[i, :, 0], B[i, :, 2] = np.maximum(b[:, 0], .004), b[:, 1]
    rng = np.random.default_rng(seed)
    waves = [(rng.uniform(2, 7), rng.integers(1, 5), rng.random(3)) for _ in range(9)]

    def wear(i, j, k):
        """Where the cloth has stretched with wear, 0..1: it stands off there and folds round it."""
        i, j = np.asarray(i, float) / fine, np.asarray(j, float) / fine
        t = sum(np.sin(TAU * (a * i / ROWS + b * j / (NA + NB) + p[k % 3] + .37 * k)) for a, b, p in waves)
        return np.clip(.5 + t / 5, 0, 1)

    P, S, K, F, pin, lines, diag, shared, grids = [], [], [], [], [], [], [], {}, {}

    def add(p, s, k, h, key=None):
        if key is not None and key in shared:
            return shared[key]
        P.append(p), S.append(s), K.append(k), pin.append(h)
        if key is not None:
            shared[key] = len(P) - 1
        return len(P) - 1
    span = lambda G, i: np.linalg.norm(np.diff(G[i], axis=0), axis=1)
    down = np.where(np.arange(rows) < crotch, (WAIST - FORK) / crotch, step)
    for side in (1, -1):
        m = np.array([side, 1, 1])
        ia, ib = np.zeros((rows + 1, na + 1), int), np.zeros((rows + 1, nb + 1), int)
        for i in range(rows + 1):
            h = float(i <= 2 * fine or i > rows - cuff)
            for j in range(na + 1):
                ia[i, j] = add(A[i, j] * m, (side, I[i], j / fine), 0, h, ('a', i, j) if i <= crotch and j in (0, na) else None)
            if i >= crotch:
                ib[i, 0], ib[i, -1] = ia[i, -1], ia[i, 0]
                for j in range(1, nb):
                    ib[i, j] = add(B[i, j] * m, (side, I[i], NA + j / fine), 0, h, ('b', j) if i == crotch else None)
        quad = lambda g, a=0: [(g[i, j], g[i + 1, j], g[i + 1, j + 1], g[i, j + 1])[::side] for i in range(a, g.shape[0] - 1) for j in range(g.shape[1] - 1)]
        cross = lambda g, l: [(g[i + a, j], g[i + 1 - a, j + 1], l) for a in (0, 1) for i in range(g.shape[0] - 1) for j in range(g.shape[1] - 1)]
        F += quad(ia) + quad(ib, crotch)
        # the weave: rings round the leg (gathered at the ankle), and threads from waist to hem
        for i in range(rows + 1):
            if i <= crotch:
                lines.append((ia[i], span(A, i), False))
            else:
                w = np.interp(I[i], [CROTCH, CROTCH + 11, ROWS - CUFF - 1, ROWS - CUFF], [1, 1, 1, .6 if CUFF else 1]) * girth[min(i, rows - cuff - fine)] / ((NA + NB) * STEP)
                lines.append((np.r_[ia[i], ib[i, 1:-1]], w * step * (1 + slack * wear(i, np.arange(na + nb), side)), True))
        for j in range(na + 1):
            down[:crotch] = np.linalg.norm(np.diff(A[:crotch + 1, j], axis=0), axis=1)
            lines.append((ia[:, j], down * (1 + slack * wear(np.arange(rows), j, side + 5) * ramp(CROTCH - 8, CROTCH + 4, I[:-1])), False))
        for j in range(1, nb):
            lines.append((ib[crotch:, j], step * (1 + slack * wear(np.arange(crotch, rows), na + j, side + 5)), False))
        if side == 1:
            lines.append((ib[crotch], span(B, crotch), False))
        across = lambda g: [(p, q, l if s_ > crotch else np.linalg.norm(np.subtract(P[p], P[q]))) for (p, q, l), s_ in zip(cross(g, step * 1.42), np.tile(np.repeat(np.arange(rows), na), 2))]
        diag += across(ia) + cross(ib[crotch:], step * 1.42)
        # the cargo pocket, sewn to the leg on all sides and cut a little bigger, so it stands off and sags
        grids[side] = (ia, ib)
        if not bag:
            continue
        r0, r1, c0, c1 = (k * fine for k in bag)
        g = ia[r0:r1 + 1, c0:c1 + 1].copy()
        for i in range(1, r1 - r0):
            for j in range(1, c1 - c0):
                p = np.array(P[g[i, j]])
                out = (p - [side * .108, 0, .004]) * [1, 0, 1]
                g[i, j] = add(p + out / np.linalg.norm(out) * .009, (side, I[i + r0], (j + c0) / fine), 1, 0.)
        F += quad(g)
        lines += [(g[i], step * 1.06, False) for i in range(1, r1 - r0)] + [(g[:, j], step * 1.05, False) for j in range(1, c1 - c0)]
        diag += cross(g, step * 1.5)
        grids[side, 1] = g
    P = np.array(P)
    return dict(P=P, S=np.array(S, float), K=np.array(K), F=np.array(F), pin=np.array(pin), lines=lines, diag=np.array(diag), grids=grids,
                fine=fine, rows=ROWS, cuff=CUFF, bag=bag)


def refine(rough, X, fine):
    """Positions for the finer grid's points, on a smooth surface through the rough one's result."""
    P = fine['P'].copy()
    f = fine['fine'] / rough['fine']

    def lay(a, b):
        k = [RectBivariateSpline(np.arange(a.shape[0]), np.arange(a.shape[1]), X[a][..., c]) for c in range(3)]
        P[b] = np.stack([s(np.arange(b.shape[0]) / f, np.arange(b.shape[1]) / f) for s in k], -1)
    for side in (-1, 1):
        # round the whole leg at once, so no seam shows where outer and inner cloth meet
        c0, c1 = CROTCH * rough['fine'], CROTCH * fine['fine']
        if rough['bag']:
            lay(rough['grids'][side, 1], fine['grids'][side, 1])
        (a, b), (p, q) = rough['grids'][side], fine['grids'][side]
        wrap = lambda a, b: np.c_[b[:, -5 - 1:-1], a, b[:, 1:], a[:, 1:6]]
        r = wrap(a[c0:], b[c0:])
        k = [RectBivariateSpline(np.arange(r.shape[0]), np.arange(r.shape[1]) - 5, X[r][..., c]) for c in range(3)]
        full = np.c_[p[c1:], q[c1:, 1:-1]]
        P[full] = np.stack([s(np.arange(full.shape[0]) / f, np.arange(full.shape[1]) / f) for s in k], -1)
        lay(a[:c0 + 1], p[:c1 + 1])
    return P

"""Jackets, hoodies and tees draped as cloth; the garments themselves are in jackets.py. The solver hangs the sheet from the
shoulders, over the ribbed hem and down to the cuffs, and the folds are what is left over.

shell(...)      an even sheet round the trunk and arms, cut to a neckline, hem and sleeve ends
sew(parts)      one mesh of the pieces, each point knowing its place in the cut (R) and its piece (K)
hang(...)       where the cloth ends up, coarse and fine
dressed(...)    the coarse mesh with the fine one's folds and shadow, painted
"""
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
from cloth import Mesh, clip, edge_band, join, near, noise, outward, ramp, unit
from drape import Cloth, Solid
from pieces import SKIN, painted
from shade import openness
from trousers import kept

TAU = 2 * np.pi
APART = 10.                      # pieces lie this far apart when places in the cut are looked up


def shell(name, room, keep, h=.0125, soft=1.6):
    """An even sheet of cloth all the way round the trunk and arms in one piece, room(P) metres off the skin, cut where
    keep(P) > 0. Small cells of the same size everywhere, so it folds the same way everywhere."""
    def make():
        lo, hi = np.array([-.66, .86, -.26]), np.array([.66, 1.62, .26])
        s = Solid([SKIN.split()], lo, hi, h)
        D = gaussian_filter(s.D.astype(float), soft)
        n = D.shape
        ax = np.stack(np.meshgrid(*[lo[k] + h * np.arange(n[k]) for k in range(3)], indexing='ij'), -1)
        F = D - room(ax.reshape(-1, 3)).reshape(n)
        # surface nets: one point in every cell the surface passes, at the middle of its crossings
        inside = F < 0
        tot, cnt = np.zeros((*[k - 1 for k in n], 3)), np.zeros([k - 1 for k in n])
        for d in range(3):
            a, b = [slice(None)] * 3, [slice(None)] * 3
            a[d], b[d] = slice(0, -1), slice(1, None)
            fa, fb = F[tuple(a)], F[tuple(b)]
            hit = inside[tuple(a)] != inside[tuple(b)]
            t = np.where(hit, fa / np.where(hit, fa - fb, 1), 0)
            p = ax[tuple(a)].copy()
            p[..., d] += t * h
            u, v = [k for k in range(3) if k != d]
            for i in (0, 1):
                for j in (0, 1):
                    c = [slice(None)] * 3
                    c[u], c[v] = slice(i, n[u] - 1 + i), slice(j, n[v] - 1 + j)
                    tot += np.where(hit[tuple(c)][..., None], p[tuple(c)], 0)
                    cnt += hit[tuple(c)]
        ids = np.where(cnt > 0, np.cumsum((cnt > 0).ravel()).reshape(cnt.shape) - 1, -1)
        P = (tot / np.maximum(cnt, 1)[..., None])[cnt > 0]
        T = []
        for d in range(3):
            u, v = [k for k in range(3) if k != d]
            a, b = [slice(None)] * 3, [slice(None)] * 3
            a[d], b[d] = slice(0, -1), slice(1, None)
            q = np.argwhere(inside[tuple(a)] != inside[tuple(b)])
            q = q[(q[:, u] > 0) & (q[:, v] > 0) & (q[:, u] < n[u] - 1) & (q[:, v] < n[v] - 1)]
            at = lambda i, j: ids[tuple((q - np.eye(3, dtype=int)[u] * i - np.eye(3, dtype=int)[v] * j).T)]
            A, B, C, E = at(1, 1), at(0, 1), at(0, 0), at(1, 0)
            odd = (q.sum(1) % 2 == 0)[:, None]                 # diagonals both ways, so it has no grain
            T += [np.where(odd, np.c_[A, B, C], np.c_[A, B, E]), np.where(odd, np.c_[A, C, E], np.c_[B, C, E])]
        T = np.concatenate(T)
        g = np.stack(np.gradient(D, h), -1).reshape(-1, 3)
        N = unit(g[np.ravel_multi_index(np.clip(np.round((P - lo) / h).astype(int), 0, np.array(n) - 1).T, n)])
        m = Mesh(T, P=P, N=N)
        m.relax(6, .5)
        m.face_out().smooth_normals()
        d, out = outward(m.P, SKIN)
        m.a.update(near(m.P - out * np.maximum(d - .004, 0)[:, None], SKIN, 16))
        m.a['C'] *= .5                                          # loose cloth hardly follows a muscle
        m = clip(m, keep)
        return m.parts()[0].smooth_normals()
    return kept(name + '-shell', make)


def sew(*parts):
    """parts: meshes, in the order the paint knows them."""
    for k, p in enumerate(parts):
        p.a['K'] = np.full(len(p.P), float(k))
    m = join(*parts)
    m.a['R'] = m.P.copy()
    return m


def _bends(T):
    far = {}
    for a, b, c in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
        for p, q, o in zip(T[:, a], T[:, b], T[:, c]):
            far.setdefault((min(p, q), max(p, q)), []).append(o)
    return np.array([v for v in far.values() if len(v) == 2])


def hang(name, m, cut, pin, soft=1e-4, gap=.006, grav=2., seconds=(1.2, .2), wear=.06, sep=.008, mu=.6, scale=.055, snug=None):
    """m from sew(). cut(R, K): the same points in the garment laid out at its real, roomier size, which gives the cloth its
    lengths. pin(R, K): True where it is held. gap(R, K): how far off the skin the layer
    beneath reaches. snug(R, K): how far off the skin ribbing sits (0: not ribbing).
    Returns (m, fine mesh, its positions)."""
    def make():
        solid = kept(name + '-body', lambda: Solid([SKIN.split()], [-.62, .84, -.27], [.62, 1.60, .27], .006))
        fine = m.split()

        def fall(q, P, sec, sep):
            R, K = q.R, np.round(q.K)
            C = cut(R, K)
            e, _ = q.edges()
            bend = _bends(q.T)
            slack = 1 + wear * noise(R + K[:, None] * 3.1 + 3, scale, 2)
            length = lambda x: np.linalg.norm(C[x[:, 0]] - C[x[:, 1]], axis=1) * (slack[x[:, 0]] + slack[x[:, 1]]) / 2
            ties = [(e, length(e), 1e-8, False), (bend, length(bend), soft, True)]
            hold = pin(R, K)
            c = Cloth(P, [], hold, solid, rest=R + K[:, None] * [APART, 0, 0], ties=ties, gap=gap(R, K) if callable(gap) else gap, sep=sep, skip=.03)
            return c.run(sec, mu=mu, grav=grav)
        start = m.P.copy()
        if snug is not None:
            k = snug(m.R, np.round(m.K))
            on = k > 0
            d, n = outward(m.P[on], SKIN)
            start[on] -= n * (d - k[on])[:, None]
        if callable(gap):                                # what is held must clear the layer beneath too
            K = np.round(m.K)
            on = pin(m.R, K) & (K == 0) & ((snug(m.R, K) if snug is not None else 0 * K) <= 0)
            d, n = outward(start[on], SKIN)
            start[on] += n * np.maximum(gap(m.R, K)[on] - d, 0)[:, None]
        X = fall(m, start, seconds[0], sep)
        e = np.sort(np.concatenate([m.T[:, [0, 1]], m.T[:, [1, 2]], m.T[:, [2, 0]]]), 1)
        u = np.unique(e, axis=0)
        f = Mesh(fine.T, P=np.r_[X, (X[u[:, 0]] + X[u[:, 1]]) / 2])
        f.relax(2, .4, hold=fine.rim() * 1.)
        return m, fine, fall(fine, f.P, seconds[1], sep * .6)
    return kept(name, make)


def dressed(name, hung, paint, casters=(), thick=.004, size=2048, reach=.14, shade=(.46, .40, .38), dark=.8, lit=0., **mat):
    """paint(R, N, at) gets places in the cut, so seams and prints stay on the cloth however it folds; at['open'] is the
    shadow. lit: no place is darker than this, for thin layers that lie on each other. Returns (mesh, material)."""
    m, fine, X = hung
    m = m.copy()
    high = Mesh(fine.T, P=X, N=X * 0).smooth_normals()
    if ((high.N * fine.N).sum(1)).mean() < 0:
        high.a['N'] *= -1
    lift = kept(name + '-open', lambda: openness(X, high.N, [(X, fine.T), (SKIN.P - SKIN.N * .003, SKIN.T), *casters], reach=reach))
    n = len(m.P)
    m.a['P'], m.a['N'] = X[:n].copy(), high.N[:n].copy()
    place = lambda R, K: R + np.round(K)[:, None] * [APART, 0, 0]
    at_ = cKDTree(place(fine.R, fine.K))
    m = edge_band(m, thick, -m.N)

    def f(P, N, a):
        d, i = at_.query(place(a['R'], a['K']), k=4)
        w = 1 / np.maximum(d, 1e-5) ** 2
        w /= w.sum(1, keepdims=True)
        real, open_ = unit((high.N[i] * w[..., None]).sum(1)), np.maximum((lift[i] * w).sum(1), lit)
        a = dict(a, open=open_)
        out = paint(a['R'], N, a)
        s = (ramp(1.0, .20, open_) ** dark)[:, None]
        out['color'] = out['color'] * (1 - s + s * np.array(shade))
        out['normal'] = real
        return out
    m, mt = painted(m, f, size, **mat)
    for q in ('R', 'K', 'E'):
        m.a.pop(q, None)
    return m, mt

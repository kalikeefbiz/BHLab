"""A small cloth solver (XPBD): hangs a sewn garment on the body, so its folds come from the cut, gravity and the body.

    X = Cloth(P, lines, diagonals, pin, solids).run(seconds)

lines are runs of points along the weave, [(indices, spacing, closed)]: they hold their length, and resist folding over
short, middle and long spans, which sets how big the folds are. Needs `pip install numba`.
"""
import numpy as np
from numba import njit
from scipy.spatial import cKDTree
from cloth import outward


class Solid:
    """Signed distance to a closed body on a grid, with its gradient."""

    def __init__(self, meshes, lo, hi, h=.005, floor=None):
        self.lo, self.h = np.asarray(lo, float), h
        n = np.ceil((np.asarray(hi) - lo) / h).astype(int) + 1
        G = np.stack(np.meshgrid(*[lo[k] + h * np.arange(n[k]) for k in range(3)], indexing='ij'), -1).reshape(-1, 3)
        D = np.full(len(G), .08, np.float32)
        for m in meshes:
            d0 = cKDTree(m.P).query(G, distance_upper_bound=.08)[0]
            k = np.isfinite(d0)
            d = np.full(len(G), .08)
            d[k] = outward(G[k], m)[0]
            # far inside there is no close vertex; those points stay unknown and are never reached
            D = np.minimum(D, np.where(k, d, .08)).astype(np.float32)
        if floor is not None:
            D = np.minimum(D, G[:, 1] - floor).astype(np.float32)
        self.D = D.reshape(n)
        self.g = np.stack(np.gradient(self.D, h), -1).astype(np.float32)


@njit(cache=True, fastmath=True)
def _solve(X, V, w, goal, C, L, K, only, D, G, lo, h, gap, mu, steps, dt, grav, drag, sep, skip, mirror, wind):
    n = len(X)
    cell = sep
    size = 1 << 16
    head = np.full(size, -1, np.int64)
    nxt = np.full(n, -1, np.int64)
    pairs = np.zeros((n * 24, 2), np.int64)
    np_ = 0
    Q = X.copy()
    s = D.shape
    for it in range(steps):
        for i in range(n):
            if w[i] == 0:
                Q[i] = X[i]
                continue
            for k in range(3):
                Q[i, k] = X[i, k]
                V[i, k] *= drag
            V[i, 1] -= grav * dt
            for k in range(3):
                X[i, k] += V[i, k] * dt + wind[i, k] * dt * dt
        for c in range(len(C)):
            a, b = C[c, 0], C[c, 1]
            wa, wb = w[a], w[b]
            if wa + wb == 0:
                continue
            x, y, z = X[a, 0] - X[b, 0], X[a, 1] - X[b, 1], X[a, 2] - X[b, 2]
            d = np.sqrt(x * x + y * y + z * z) + 1e-12
            e = d - L[c]
            if only[c] and e > 0:   # folding springs push, never pull
                continue
            f = e / (wa + wb + K[c] / (dt * dt)) / d
            X[a, 0] -= wa * f * x; X[a, 1] -= wa * f * y; X[a, 2] -= wa * f * z
            X[b, 0] += wb * f * x; X[b, 1] += wb * f * y; X[b, 2] += wb * f * z
        if sep > 0:
            if it % 6 == 0:
                head[:] = -1
                np_ = 0
                r = cell * 1.5
                for i in range(n):
                    q0, q1, q2 = int(np.floor(X[i, 0] / r)), int(np.floor(X[i, 1] / r)), int(np.floor(X[i, 2] / r))
                    for a in range(-1, 2):
                        for b in range(-1, 2):
                            for c in range(-1, 2):
                                j = head[((q0 + a) * 73856093 ^ (q1 + b) * 19349663 ^ (q2 + c) * 83492791) & (size - 1)]
                                while j >= 0:
                                    d2 = (X[i, 0] - X[j, 0]) ** 2 + (X[i, 1] - X[j, 1]) ** 2 + (X[i, 2] - X[j, 2]) ** 2
                                    if d2 < r * r and np_ < len(pairs):
                                        s2 = (goal[i, 0] - goal[j, 0]) ** 2 + (goal[i, 1] - goal[j, 1]) ** 2 + (goal[i, 2] - goal[j, 2]) ** 2
                                        if s2 > skip * skip:
                                            pairs[np_, 0], pairs[np_, 1] = i, j
                                            np_ += 1
                                    j = nxt[j]
                    k = (q0 * 73856093 ^ q1 * 19349663 ^ q2 * 83492791) & (size - 1)
                    nxt[i] = head[k]
                    head[k] = i
            for p in range(np_):
                a, b = pairs[p]
                x, y, z = X[a, 0] - X[b, 0], X[a, 1] - X[b, 1], X[a, 2] - X[b, 2]
                d = np.sqrt(x * x + y * y + z * z) + 1e-12
                if d < sep and w[a] + w[b] > 0:
                    f = .5 * (d - sep) / (w[a] + w[b]) / d
                    X[a, 0] -= w[a] * f * x; X[a, 1] -= w[a] * f * y; X[a, 2] -= w[a] * f * z
                    X[b, 0] += w[b] * f * x; X[b, 1] += w[b] * f * y; X[b, 2] += w[b] * f * z
        for i in range(n):
            if w[i] == 0:
                continue
            if mirror[i] != 0 and X[i, 0] * mirror[i] < .002:   # each leg keeps to its own side
                X[i, 0] = .002 * mirror[i]
            u, v, t = (X[i, 0] - lo[0]) / h, (X[i, 1] - lo[1]) / h, (X[i, 2] - lo[2]) / h
            a, b, c = int(u), int(v), int(t)
            if a < 0 or b < 0 or c < 0 or a >= s[0] - 1 or b >= s[1] - 1 or c >= s[2] - 1:
                continue
            u -= a; v -= b; t -= c
            d = gx = gy = gz = 0.
            for p in range(2):
                for q in range(2):
                    for r_ in range(2):
                        m = (u if p else 1 - u) * (v if q else 1 - v) * (t if r_ else 1 - t)
                        d += m * D[a + p, b + q, c + r_]
                        gx += m * G[a + p, b + q, c + r_, 0]; gy += m * G[a + p, b + q, c + r_, 1]; gz += m * G[a + p, b + q, c + r_, 2]
            g = gap[i]
            if d < g:
                l = np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9
                push = g - d
                X[i, 0] += push * gx / l; X[i, 1] += push * gy / l; X[i, 2] += push * gz / l
                f = min(1., mu * push / (np.sqrt((X[i, 0] - Q[i, 0]) ** 2 + (X[i, 1] - Q[i, 1]) ** 2 + (X[i, 2] - Q[i, 2]) ** 2) + 1e-12))
                for k in range(3):
                    X[i, k] -= f * (X[i, k] - Q[i, k])
        big = .012
        for i in range(n):
            for k in range(3):
                e = X[i, k] - Q[i, k]
                if e > big: e = big
                if e < -big: e = -big
                V[i, k] = e / dt
    return X


class Cloth:
    def __init__(self, P, lines, pin, solid, rest=None, diagonals=(), ties=(), gap=.004, sep=.009, skip=.03, mirror=None,
                 stretch=1e-8, shear=2e-6, fold=((2, 3e-6), (4, 3e-6)), seed=1):
        """fold: (span in points, softness): bigger softness bends easier; long spans make big folds.
        rest: positions in the cut, only used to tell neighbours from cloth that has folded over."""
        self.X, self.w = P.astype(float).copy(), np.where(pin > 0, 0., 1.)
        self.goal = (P if rest is None else rest).astype(float)
        C, L, K, only = [], [], [], []

        def tie(a, b, l, k, push):
            C.append(np.c_[a, b]); L.append(np.broadcast_to(l, len(a))); K.append(np.full(len(a), k)); only.append(np.full(len(a), push))
        for ix, d, closed in lines:
            ix = np.asarray(ix)
            d = np.broadcast_to(d, len(ix) if closed else len(ix) - 1)
            for span, soft in ((1, stretch), *fold):
                if len(ix) <= span * (2 if closed else 1):
                    continue
                s = np.r_[0, np.cumsum(np.r_[d, d] if closed else d)]
                a = np.arange(len(ix) if closed else len(ix) - span)
                tie(ix[a], ix[(a + span) % len(ix)], s[a + span] - s[a], soft, span > 1)
        if len(diagonals):
            q = np.asarray(diagonals)
            tie(q[:, 0].astype(int), q[:, 1].astype(int), q[:, 2], shear, False)
        for q, l, k, push in ties:           # loose springs: (pairs, lengths, softness, push only)
            tie(q[:, 0], q[:, 1], l, k, push)
        C, self.L, self.K, self.only = np.concatenate(C), np.concatenate(L).astype(float), np.concatenate(K), np.concatenate(only)
        o = np.random.default_rng(seed).permutation(len(C))
        self.C, self.L, self.K, self.only = C[o], self.L[o], self.K[o], self.only[o]
        self.solid, self.gap, self.sep, self.skip = solid, np.broadcast_to(gap, len(P)).astype(float).copy(), sep, skip
        self.mirror = np.zeros(len(P)) if mirror is None else mirror.astype(float)
        self.V = np.zeros_like(self.X)

    def run(self, seconds, mu=.4, grav=9.81, drag=.998, dt=1 / 900, wind=None):
        s = self.solid
        wind = np.zeros_like(self.X) if wind is None else wind
        _solve(self.X, self.V, self.w, self.goal, self.C, self.L, self.K, self.only, s.D, s.g, s.lo, s.h, self.gap, mu,
               int(seconds / dt), dt, grav, drag, self.sep, self.skip, self.mirror, wind)
        return self.X

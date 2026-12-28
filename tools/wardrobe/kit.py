"""Hard things worn on a uniform: belts, pouches, a holster, radios, buckles. Each is a small rounded solid placed on the
clothes as they hang, and everything on one garment is painted on one picture.

A part carries G (what it is made of, KINDS), L (where a point is on the part, metres from its middle) and H (its half size).
"""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import ConvexHull, cKDTree
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from cloth import Mesh, join, near, noise, ramp, unit
from pieces import SKIN, line, mix, painted, rgb, tint
from shade import openness
from trousers import grid_faces

TAU = 2 * np.pi
KINDS = ('belt', 'tie', 'pouch', 'black', 'strap', 'nylon', 'gold', 'grip', 'lens')
BROWN, OXBLOOD, BRASS = rgb(70, 43, 28), rgb(96, 26, 39), rgb(206, 158, 88)


def part(m, kind, L, H):
    m.a['L'], m.a['H'] = L, np.tile(np.asarray(H, float), (len(m.P), 1))
    m.a['G'] = np.full(len(m.P), float(KINDS.index(kind)))
    return m


def rbox(half, r, kind='black', taper=(1., 1.)):
    """A box with rounded edges. taper: how wide and how deep it is at the bottom, next to the top."""
    h = np.asarray(half, float)
    r = min(r, h.min() * .98)
    T, P, n = [], [], 0
    ticks = [np.array([-a, -a + .3 * r, -a + r, a - r, a - .3 * r, a]) for a in h]
    for k in range(3):
        u, v = (k + 1) % 3, (k + 2) % 3
        for s in (1, -1):
            a, b = np.meshgrid(ticks[u], ticks[v], indexing='ij')
            p = np.zeros((*a.shape, 3))
            p[..., k], p[..., u], p[..., v] = s * h[k], a, b
            P.append(p.reshape(-1, 3))
            T.append(grid_faces(6, 6) + n)
            n += 36
    P = np.concatenate(P)
    q = np.clip(P, -(h - r), h - r)
    N = unit(P - q)
    m = Mesh(np.concatenate(T), P=q + N * r, N=N).weld().face_out()
    L = m.P.copy()
    k = np.clip((h[1] - m.P[:, 1]) / (2 * h[1]), 0, 1)
    m.a['P'] = m.P * np.c_[1 + (taper[0] - 1) * k, 0 * k + 1, 1 + (taper[1] - 1) * k]
    m.smooth_normals()
    return part(m, kind, L, h)


def rod(path, r, kind='black', sides=8):
    """A round rod or cord along these points, closed at the ends. r: one thickness, or one a point."""
    c = np.asarray(path, float)
    r = np.broadcast_to(r, len(c))
    way = unit(np.gradient(c, axis=0))
    a = unit(np.cross(way, [.31, .2, .93]))
    b = np.cross(way, a)
    g = np.arange(sides) / sides * TAU
    ring = [q + k * (np.cos(g)[:, None] * u + np.sin(g)[:, None] * v) for q, u, v, k in zip(c, a, b, r)]
    ring = [np.repeat(c[:1], sides, 0), *ring, np.repeat(c[-1:], sides, 0)]
    n = len(ring)
    i = np.arange(n * sides).reshape(n, sides)
    i = np.c_[i, i[:, 0]]
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], 2).reshape(-1, 4)
    m = Mesh(np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), P=np.concatenate(ring), N=np.concatenate([p - o for p, o in zip(ring, [c[0], *c, c[-1]])]))
    m.a['N'][:sides], m.a['N'][-sides:] = -way[0], way[-1]
    s = np.repeat(np.r_[0, np.cumsum(np.r_[0, np.linalg.norm(np.diff(c, axis=0), axis=1)]), 0], sides)
    m = part(m, kind, np.c_[0 * s, s, 0 * s], [r.max(), s.max(), r.max()]).weld()
    return m.face_out().smooth_normals()


def turned(m, *turns, at=(0, 0, 0)):
    """Turn it (axis 0 1 2, radians) and move it."""
    for k, a in turns:
        c, s = np.cos(a), np.sin(a)
        M = np.eye(3)
        i, j = (k + 1) % 3, (k + 2) % 3
        M[i, i], M[i, j], M[j, i], M[j, j] = c, -s, s, c
        m.a['P'], m.a['N'] = m.P @ M.T, m.N @ M.T
    m.a['P'] = m.P + at
    return m


def frame(w, h, r=.0022):
    """A buckle: a square ring of metal and its pin, standing in x and y."""
    q = np.array([(-w, -h), (w, -h), (w, h), (-w, h)], float)
    pts = np.concatenate([np.linspace(a, b, 5)[:-1] for a, b in zip(q, np.roll(q, -1, 0))])
    ring = rod(np.c_[np.r_[pts, pts[:1]], np.zeros(17)], r, 'gold', 6)
    pin = rod(np.array([(-w, 0, .001), (0, 0, .0035), (w, 0, .003)]), r * .6, 'gold', 6)
    return join(ring, pin)


def hits(X, T, o, d):
    """How far rays go before they meet the cloth."""
    scene = rtcore_scene.EmbreeScene()
    TriangleMesh(scene, X[T].astype(np.float32))
    return scene.run(o.astype(np.float32), d.astype(np.float32), query='DISTANCE')


class Waist:
    """Where a belt lies: at(angle, height, out) -> place, round (toward his left), outward. Angle 0 is his front."""
    MID = np.array([0, 0, -.012])

    def __init__(self, layers, low=.925, high=.972, clear=.003):
        self.a = np.linspace(-np.pi, np.pi, 181)
        self.ys = (low, high)
        d = np.c_[np.sin(self.a), 0 * self.a, np.cos(self.a)]
        rows = []
        for y in self.ys:
            r = np.zeros(181)
            for X, T in layers:
                for dy in (-.006, 0, .006):
                    q = hits(X, T, np.tile(self.MID + [0, y + dy, 0], (181, 1)), d)
                    r = np.maximum(r, np.where(q < .4, q, 0))
            p = d[:, [0, 2]] * r[:, None]                        # pulled tight, it bridges every hollow
            hull = p[ConvexHull(p[:-1]).vertices]
            g = np.arctan2(hull[:, 0], hull[:, 1])
            o = np.argsort(g)
            hull, g = hull[o], g[o]
            ring = np.r_[hull, hull[:1]]
            dense = np.concatenate([np.linspace(u, v, 40)[:-1] for u, v in zip(ring, ring[1:])])
            t = np.arctan2(dense[:, 0], dense[:, 1])
            o = np.argsort(t)
            r = np.interp(self.a, t[o], np.hypot(*dense[o].T), period=TAU)
            r[:-1] = gaussian_filter1d(r[:-1], 2.5, mode='wrap')
            r[-1] = r[0]
            rows.append(r + clear)
        steep = .012                                             # a stiff belt lies nearly upright, whatever is under it
        self.r = np.array([np.maximum(rows[0], rows[1] - steep), np.maximum(rows[1], rows[0] - steep)])

    def at(self, a, y, out=0.):
        a, y, out = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float), np.asarray(out, float))
        k = np.clip((y - self.ys[0]) / (self.ys[1] - self.ys[0]), -.3, 1.3)
        rad = lambda q: np.interp(q, self.a, self.r[0], period=TAU) * (1 - k) + np.interp(q, self.a, self.r[1], period=TAU) * k
        p = lambda q: np.stack([np.sin(q) * rad(q), y, np.cos(q) * rad(q)], -1) + self.MID
        t = unit(p(a + .02) - p(a - .02))
        n = np.stack([-t[..., 2] * -1, 0 * y, -t[..., 0]], -1)
        n = unit(n * np.sign((n * (p(a) - self.MID) * [1, 0, 1]).sum(-1, keepdims=True)))
        return p(a) + n * out[..., None], t, n

    def round(self, a):
        """Metres round from his front to this angle."""
        q = np.linspace(0, a, 60)
        return np.linalg.norm(np.diff(self.at(q, .948)[0], axis=0), axis=1).sum() * np.sign(a)

    def skin(self, m, a, y=.945):
        """The part goes with the belt at this place, all of it alike."""
        w = near(self.at(np.array([a]), y)[0], SKIN, 10)
        m.a.update({k: np.repeat(v, len(m.P), 0) for k, v in w.items()})
        return m

    def wrap(self, m, a, y, out):
        """Lay a part on the belt so that it bends round with it: its x runs round him, z out."""
        r = np.linalg.norm(self.at(np.array([a]), .948)[0][0] * [1, 0, 1] - self.MID)
        p, t, n = self.at(a + m.P[:, 0] / r, y + m.P[:, 1], out + m.P[:, 2])
        N = t * m.N[:, :1] + n * m.N[:, 2:] + np.c_[0 * a + 0 * m.N[:, 0], m.N[:, 1], 0 * m.N[:, 0]]
        m.a['P'], m.a['N'] = p, unit(N)
        return self.skin(m, a)

    def hold(self, m, a, y, out, lean=0.):
        """Stand a stiff part on the belt."""
        p, t, n = (q[0] for q in self.at(np.array([a]), y, out))
        t = unit(np.cross([0, 1., 0], n))
        up = np.cross(n, t)
        if lean:
            t, up = t * np.cos(lean) + up * np.sin(lean), up * np.cos(lean) - t * np.sin(lean)
        M = np.stack([t, up, n])
        m.a['P'], m.a['N'] = m.P @ M + p, m.N @ M
        return self.skin(m, a)

    def belt(self, tall=.050, thick=.0045, kind='belt', y=.948, n=120):
        """The strap itself, all the way round, with rounded edges."""
        a = np.linspace(-np.pi, np.pi, n + 1)
        h, e = tall / 2, .0014
        prof = np.array([(-h + e, 0), (-h, e), (-h, thick - e), (-h + e, thick), (-h * .4, thick + .0004), (h * .4, thick + .0004), (h - e, thick), (h, thick - e), (h, e), (h - e, 0)])
        P = np.stack([self.at(a, y + v, o)[0] for v, o in prof], 0)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[4], axis=0), axis=1))]
        s -= s[-1] / 2
        m = Mesh(grid_faces(len(prof), n + 1), P=P.reshape(-1, 3), N=(P - self.MID).reshape(-1, 3) * [1, 0, 1])
        m.face_out()
        m.smooth_normals()
        part(m, kind, np.c_[np.tile(s, len(prof)), np.repeat(prof, n + 1, 0)], [s[-1], h, thick])
        m.a.update(near(m.P * [.93, 1, .93], SKIN, 12))
        return m


# ---- the things themselves, upright, with their backs at z = 0 -------------------------------------------------
def pouch(w=.027, h=.034, d=.013, kind='pouch'):
    return turned(rbox((w, h, d), .006, kind), at=(0, 0, d))


def pistol_holster():
    """A duty holster with the grip showing: a tapered shell on a paddle, the slide's back and the grip leaning back."""
    shell = turned(rbox((.021, .078, .017), .009, 'black', (.80, .80)), at=(0, -.062, .026))
    rim = turned(rbox((.0235, .009, .0195), .004, 'black'), at=(0, .012, .026))
    guard = turned(rbox((.012, .026, .013), .006, 'black'), at=(.024, -.010, .026))
    loop = turned(rbox((.015, .038, .005), .003, 'black'), at=(0, -.004, .006))
    slide = turned(rbox((.0165, .018, .0115), .003, 'black'), at=(.002, .030, .026))
    grip = turned(rbox((.0165, .034, .0125), .006, 'grip'), (2, 1.05), at=(-.026, .038, .026))
    strap_ = turned(rbox((.006, .026, .0185), .003, 'black'), (2, -.25), at=(-.008, .022, .026))
    return join(shell, rim, guard, loop, slide, grip, strap_)


def torch():
    """A flashlight standing in its ring."""
    y = np.array([-.075, -.072, .010, .014, .034, .040, .058, .060])
    r = np.array([.010, .0115, .0115, .013, .013, .0165, .0165, .013])
    return join(rod(np.c_[0 * y, y, 0 * y + .018], r, 'black', 12), turned(rbox((.017, .014, .003), .002, 'black'), at=(0, -.020, .004)), rod([(0, -.034, .018), (0, -.008, .018)], .0145, 'black', 12))


def radio():
    body = turned(rbox((.021, .050, .013), .005, 'black'), at=(0, -.012, .016))
    clip = turned(rbox((.023, .020, .0145), .004, 'black'), at=(0, -.040, .016))
    knob = rod([(.011, .036, .016), (.011, .048, .016)], .0055, 'grip', 10)
    whip = rod([(-.011, .036, .016), (-.011, .050, .016), (-.011, .110, .016), (-.011, .122, .016)], [.0062, .0055, .0042, .0034], 'black', 8)
    screen = turned(rbox((.013, .008, .002), .001, 'lens'), at=(0, .016, .0285))
    return join(body, clip, knob, whip, screen)


def bodycam():
    body = turned(rbox((.021, .030, .0095), .005, 'black'), at=(0, 0, .0095))
    g = [(0, .010, .017), (0, .010, .0212), (0, .010, .0216)]
    return join(body, rod(g, [.0095, .0095, .0082], 'grip', 16), rod([(0, .010, .021), (0, .010, .0226)], .0048, 'lens', 12),
                turned(rbox((.012, .0035, .0015), .001, 'grip'), at=(0, -.013, .0195)))


def speaker():
    """The shoulder microphone."""
    return join(turned(rbox((.017, .024, .0105), .005, 'black', (.82, .9)), at=(0, 0, .0105)), turned(rbox((.0125, .0135, .0015), .001, 'grip'), at=(0, .005, .0212)))


def coil(path, wind=.0042, wire=.0013, turns=300):
    """A coiled cord along a path."""
    path = np.asarray(path, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    n = int(d[-1] / .0048)
    s = np.linspace(0, d[-1], n * 6 + 1)
    c = np.stack([gaussian_filter1d(np.interp(s, d, path[:, k]), 12, mode='nearest') for k in range(3)], 1)
    way = unit(np.gradient(c, axis=0))
    a = unit(np.cross(way, [0, 0, 1.]))
    b = np.cross(way, a)
    g = np.linspace(0, n * TAU, len(s))
    return rod(c + wind * (np.cos(g)[:, None] * a + np.sin(g)[:, None] * b), wire, 'black', 3)


# ---- paint ----------------------------------------------------------------------------------------------------
def paint(brown=BROWN, holes=True):
    """brown: the leather of belts and pouches."""
    def f(P, N, a):
        L, H, G = a['L'], a['H'], np.round(a['G'])
        on = {k: G == i for i, k in enumerate(KINDS)}
        x, y, z = L.T
        grain, wide = noise(P, .0022, 2), noise(P, (.030, .022, .030), 3)
        hide = tint(brown, 1 + .13 * grain + .22 * wide)
        plastic = tint(rgb(33, 32, 33), 1 + .10 * noise(P, .0012, 2) + .10 * wide)
        dash = lambda s: ramp(-.3, .1, np.sin(s * TAU / .0044))
        c, h = plastic, .00006 * noise(P, .0012, 2)
        flat = N[:, 2] * 0 + 1
        # leather: a stitched, burnished edge
        band = on['belt'] | on['strap']
        e = H[:, 1] - np.abs(y)
        c = np.where((band | on['pouch'])[:, None], hide, c)
        h = np.where(band | on['pouch'], .00010 * grain + .0002 * wide, h)
        st = band * line(e - .0042, .0007) * dash(x)
        c = mix(c * (1 - .45 * band * ramp(.0026, .0006, e))[:, None], tint(brown * 1.9 + .06, 1 + 0 * x), st * .75)
        h = h - .0004 * band * line(e - .0042, .0010) + .0003 * st
        if holes:
            d = np.hypot((np.abs(x) - .034) % .021 - .0105, y)
            hole = on['belt'] * (np.abs(x) > .034) * (np.abs(x) < .098) * ramp(.0027, .0021, d)
            c, h = mix(c, tint(rgb(18, 13, 10), 1 + 0 * x), hole), h - .0010 * hole
        # pouch: a flap that comes to a point, sewn round, held by a snap
        k = on['pouch']
        flap = y + .010 - .30 * np.abs(x)                     # above 0 is flap
        edge = np.minimum(H[:, 0] - np.abs(x), H[:, 1] - np.abs(y))
        h = h + k * .0016 * ramp(-.0006, .0010, flap)
        c = c * (1 - .55 * k * line(flap + .0014, .0016) - .35 * k * ramp(.0040, .0010, edge))[:, None]
        for q in (flap - .0036, edge - .0060):
            s = k * line(q, .0007) * dash(x + y) * (flap > .002)
            c, h = mix(c, tint(brown * 1.9 + .06, 1 + 0 * x), s * .7), h + .0002 * s
        snap = k * (z > 0) * ramp(.0046, .0040, np.hypot(x, y + .002))
        c, h = mix(c, tint(BRASS, 1.05 - .3 * line(np.hypot(x, y + .002) - .0028, .0006)), snap), h + .0012 * snap
        # the tie: ribbed silk on the bias
        k = on['tie']
        rib = np.sin((x + y) * TAU / .0022)
        silk = tint(OXBLOOD, 1 + .05 * rib + .06 * noise(P, (.012, .040, .012), 2) - .30 * line(H[:, 0] - np.abs(x), .0016))
        c, h = np.where(k[:, None], silk, c), np.where(k, .00006 * rib, h)
        # webbing, grips and glass
        k = on['nylon']
        w = np.sin(x * TAU / .0024) * np.sin(y * TAU / .0024)
        c, h = np.where(k[:, None], tint(rgb(38, 37, 36), 1 + .12 * w - .25 * line(H[:, 1] - np.abs(y) - .003, .0008)), c), np.where(k, .00012 * w, h)
        k = on['grip']
        dots = np.sin(x * TAU / .0034) * np.sin(y * TAU / .0034)
        c, h = np.where(k[:, None], tint(rgb(24, 23, 24), 1 + .25 * dots), c), np.where(k, .0003 * dots, h)
        c = np.where(on['lens'][:, None], tint(rgb(16, 20, 26), 1 + 0 * x), c)
        c = np.where(on['gold'][:, None], tint(BRASS, 1 + .1 * grain), c)
        s = (ramp(1.0, .15, a['A']) ** .85)[:, None]
        return dict(color=c * (1 - s + s * .34), height=h)
    return f


def made(parts, casters=(), size=1024, rough=.46, **k):
    """The parts as one painted mesh."""
    m = join(*parts)
    m.a['A'] = openness(m.P, m.N, [(m.P, m.T), *casters], reach=.05)
    m, mat = painted(m, paint(**k), size, rough=rough)
    for q in 'LHGA':
        m.a.pop(q)
    print('kit', len(m.P), len(m.T))
    return m, dict(mat, name='kit')


def metal(parts):
    m = join(*parts)
    for q in 'LHG':
        m.a.pop(q, None)
    return m, dict(name='jewel-gold', factor=BRASS, metal=1, rough=.3)

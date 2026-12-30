"""Tees, hoodies and jackets, draped: Dizzy's tee and zip hoodie, Baby Canon's pullover, Mega's track jacket.

    python3 jackets.py [piece ...]   -> wardrobe/<piece>.glb     (no name builds all; one or two minutes each)

Every garment is one sheet (tops.shell) given by its room off the skin, where it is cut, how much longer the cloth is than
the way it has to go (that is what folds), and what is sewn down: neckline, zip edge, ribbing.
"""
import sys
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
import art
import outfits
import trousers
from cloth import Mesh, join, noise, outward, ramp, unit
from mega_cloth import lattice
from pieces import SHOULDER, SKIN, WRIST, arm, base, finish, line, mix, rgb, rib, slim_neck, tint
from tops import dressed, hang, sew, shell

TAU = 2 * np.pi
ARM = np.linalg.norm(WRIST - SHOULDER)
DOWN = unit(WRIST - SHOULDER)
MUSTARD, BLACK = rgb(210, 138, 20), rgb(24, 23, 24)


def sleeve(P):
    return np.abs(P[:, 0]) > .20 + (1.44 - P[:, 1]) * .22


def along(P, more):
    """That much more cloth down the sleeve."""
    return np.c_[np.sign(P[:, 0]) * DOWN[0] * more, DOWN[1] * more, 0 * more]


def standoff(X, k=12):
    """How far off the skin a layer underneath reaches, near any place."""
    d, tree = outward(X, SKIN)[0], cKDTree(X)

    def f(P):
        far, i = tree.query(P, k=k)
        return np.where(far[:, 0] < .05, d[i].max(1), 0)
    return f


def stitched(c, h, d, s, on, rows=(.0028,), thread=None, pitch=.0040):
    """A seam at d = 0 running along s: the groove, the turned edge beside it and its rows of stitches."""
    g = line(d, .0011) * on
    c = c * (1 - .50 * g)[:, None]
    th = sum((line(d - o, .0006) for o in rows), 0 * d) * ramp(-.3, .1, np.sin(s * TAU / pitch)) * on
    if thread is not None:
        c = mix(c, tint(thread, 1 + 0 * s), np.clip(th, 0, 1) * .6)
    pucker = .0004 * np.sin(s * TAU / .012 + 3 * noise(np.c_[s, d, 0 * s], .02, 2)) * line(np.abs(d) - .006, .005)
    return c, h - .0011 * g + .0003 * th + (.0005 * ramp(0, .001, d) * ramp(.008, .006, d) + pucker) * on


# ---- tee ------------------------------------------------------------------------------------------------------
def crew(P, wide=1., low=0.):
    """Above 0 is below a round neckline. wide, low: opened up and let down by this much."""
    x, y, z = P.T
    ring = np.where(y > 1.46, (np.hypot(x / .070, (z + .008) / .076) - wide) * .07, 1)
    return np.minimum(ring, np.interp(z, [-.09, -.02, .02, .055, .08], [1.536, 1.545, 1.538, 1.508, 1.497]) - low * np.interp(z, [-.09, .02, .08], [.45, .6, 1]) - y)


def even_neck(m, ring, clear=.0045):
    """Draw a neckline into one smooth curve, a little clear of the skin, and the cloth beside it along."""
    P = m.P[ring]
    x, z = P[:, 0], P[:, 2] + .010
    turn = np.arctan2(x, z)
    waves = lambda a: np.stack([np.ones_like(a)] + [f(k * a) for k in (1, 2, 3, 4) for f in (np.sin, np.cos)], 1)
    fit = lambda v: waves(turn) @ np.linalg.lstsq(waves(turn), v, rcond=None)[0]
    r = fit(np.hypot(x, z)) + clear
    move = np.c_[r * np.sin(turn), fit(P[:, 1]), r * np.cos(turn) - .010] - P
    d, i = cKDTree(P).query(m.P, k=6)
    w = 1 / np.maximum(d, 1e-5)
    m.a['P'] = m.P + (move[i] * (w / w.sum(1, keepdims=True))[..., None]).sum(1) * ramp(.045, .0, d[:, 0])[:, None]


def tee_hang(name='dizzy-tee', over=outfits.DIZZY_JEANS, body=.022, wear=.10, end=.44, hem=.936, arms=.014, close=.009, drop=.020, tuck=False, wide=1., low=0.):
    """over: the trousers it hangs on. body: room at the waist. wear: how unevenly it has stretched, which is what folds.
    end: where the sleeve stops, 0 shoulder to 1 wrist. hem: its height. arms, close: room in the sleeve and on the chest.
    drop: spare length, which folds at the waist. tuck: worn inside the trousers. wide, low: an open neckline (crew)."""
    jeans = standoff(trousers.hang(over)['X']) if not tuck else lambda P: np.zeros(len(P))
    room = lambda P: np.where(sleeve(P), close + .001 + arms * ramp(.1, .4, arm(P)[0]), close + body * ramp(1.32, 1.10, P[:, 1]))
    m = sew(shell(name, room, lambda P: np.where(sleeve(P), (end - arm(P)[0]) * .4, np.minimum(P[:, 1] - hem, crew(P, wide, low)))))
    m.a['P'] = slim_neck(m.P)
    ring = np.nonzero(m.rim() & (m.P[:, 1] > 1.46 - low) & ~sleeve(m.P))[0]
    even_neck(m, ring)
    m.a['E'] = np.minimum(cKDTree(m.P[ring]).query(m.P)[0], .05)      # how far from the neckline

    def cut(R, K):
        x, y, z = R.T
        w = 1 + .05 * ramp(1.30, 1.02, y)
        return np.where(sleeve(R)[:, None], R + along(R, .012 * ramp(0, .4, arm(R)[0])), np.c_[x * w, y - drop * ramp(1.36, .95, y), z * w])
    pin = lambda R, K: (np.hypot(R[:, 0] / .070, (R[:, 2] + .008) / .076) < wide + .35) & (R[:, 1] > 1.465 - low) | (tuck & (R[:, 1] < .965))
    return hang(name, m, cut, pin, gap=lambda R, K: np.maximum(.0045 if tuck else .006, (jeans(R) + .009) * (R[:, 1] < 1.0) * (not tuck)), wear=wear)


def skyline(P):
    """The print on the chest: where its gold and its black go."""
    x, y, z = P.T
    u, v = (x + .135) / .27, (1.435 - y) / .29
    on = (z > 0) & (u > 0) & (u < 1) & (v > 0) & (v < 1)
    black, gold = art.skyline()
    pick = lambda s: map_coordinates(s, [np.clip(v, 0, 1) * s.shape[0], np.clip(u, 0, 1) * s.shape[1]], order=1, mode='nearest')
    return np.clip(pick(gold), 0, 1) * on, np.clip(pick(black), 0, 1) * on


def tee_paint(R, N, a):
    x, y, z = R.T
    collar = a['E'] < .0165
    knit, ribs = noise(R, (.0011, .0022, .0011), 2), rib(np.arctan2(x, z) * .078, .0030)
    hem = np.where(sleeve(R), (.44 - arm(R)[0]) * ARM, np.where(y < 1.1, y - .936, 1))
    seam = line(a['E'] - .0165, .0010)
    st = np.clip(line(hem - .020, .0007) + line(hem - .0165, .0007), 0, 1) * ~collar
    c = tint(rgb(228, 224, 220), np.where(collar, .93 + .05 * ribs, 1 + .03 * knit) - .16 * st - .25 * seam)
    gold, black = skyline(R)
    c = mix(c, tint(MUSTARD, 1 + .05 * knit), gold * .95 * ~collar)
    c = mix(c, tint(rgb(30, 29, 30), 1 + .05 * knit), black * .95 * ~collar)
    return dict(color=c, height=.00008 * knit + (.0004 * ribs + .0006) * collar - .0006 * seam - .0004 * st)


def tee():
    p, mat = dressed('dizzy-tee', tee_hang(), tee_paint, rough=.92, shade=(.60, .56, .55))
    finish('dizzy-tee', [('Tee', p, mat)])


# ---- jackets and hoodies --------------------------------------------------------------------------------------
class Cut:
    """What makes one jacket different from the next. Lengths in metres; end: where the sleeve stops, 0 shoulder to 1 wrist."""

    def __init__(self, name, end=.99, cuff=.048, front=None, hood=True, body=.030, arms=.014, blouse=.080, push=.105, under=None, clear=.012, cell=.0136, up=0., tall=.062, wide=.14):
        self.name, self.end, self.cuff, self.front, self.hood = name, end, cuff, front, hood
        self.body, self.arms, self.blouse, self.push, self.under, self.cell = body, arms, blouse, push, under, cell
        self.wide = wide            # how much more cloth there is round the waist than the ribbing takes
        self.clear = clear          # over the layer beneath
        self.up, self.tall = up, tall   # how much higher than the hips it ends; height of a stand collar, None for a bare neckline

    def zip(self, P):
        """Distance outside the zip's edge."""
        return np.abs(P[:, 0]) - np.interp(P[:, 1], *self.front) if self.front else np.full(len(P), 1.)

    def ring(self, P):
        """Distance outside the foot of a collar."""
        return np.where(P[:, 1] > 1.44, (np.hypot(P[:, 0] / .086, (P[:, 2] + .010) / .088) - 1) * .086, 1)

    def room(self, P):
        x, y, z = P.T
        pit = ramp(.13, .18, np.abs(x)) * ramp(1.08, 1.20, y)              # close under the arms, or a web of cloth grows there
        return np.where(sleeve(P), .016 + self.arms * ramp(.12, .45, arm(P)[0]), .017 + self.body * ramp(1.42, 1.15, y) * (1 - .8 * pit))

    def keep(self, P):
        x, y, z = P.T
        top = np.minimum(y - .935 - self.up, 1.532 - y - (.25 if self.front else .45) * np.maximum(z, 0))
        if not self.hood:                                                 # up to the foot of a collar
            top = np.minimum(np.minimum(y - .935 - self.up, 1.560 - y), self.ring(P))
        if self.front:
            top = np.minimum(top, np.where(z > 0, self.zip(P), 1))
        return np.where(sleeve(P), (self.end - arm(P)[0]) * .4, top)

    def lengths(self, R, K):
        t, (x, y, z), C = arm(R)[0], R.T, R.copy()
        w = 1 + self.wide * ramp(1.32, 1.08 + self.up, y) * ramp(.975, 1.0, y - self.up)
        drop = self.blouse * np.interp(y, [.985 + self.up, 1.10 + self.up, 1.36], [1, .4, 0])
        if self.front:                                                    # the zip does not stretch
            drop = drop * (1 - .85 * ramp(.10, .075, np.abs(x)) * (z > 0))
        trunk, on = (K == 0) & ~sleeve(R), (K == 0) & sleeve(R)
        C[trunk] = np.c_[x * w, y - drop, z * w][trunk]
        e = self.end
        C[on] += along(R, np.interp(t, [0, .1, .5 * e, .94 * e, 1.1 * e], [0, 0, .43 * self.push, self.push, self.push]))[on]
        return C

    def held(self, R, K):
        edge = (R[:, 2] > 0) & (self.zip(R) < .004) & (R[:, 1] < 1.54)
        trunk = (R[:, 1] < .980 + self.up) | edge | ((R[:, 1] > 1.475) & (np.abs(R[:, 0]) < .15))
        return (K == 1) | np.where(sleeve(R), arm(R)[0] > self.end - self.cuff + .003, trunk)

    def hang(self):
        under = self.under() if self.under else lambda P: np.zeros(len(P))
        m = shell(self.name, self.room, self.keep, self.cell)
        if self.hood:
            m = sew(m, [p for p in base('Hoodie', 'front back').parts() if p.P[:, 1].min() > 1.3][0])
        else:
            m = sew(m)

        def snug(R, K):
            hem = np.maximum(.019, under(R) + .004) * (R[:, 1] < .98 + self.up)
            return np.where(K == 1, 0, np.where(sleeve(R), .007 * (arm(R)[0] > self.end - self.cuff + .003), hem))
        gap = lambda R, K: np.maximum(np.where(sleeve(R) & (arm(R)[0] > .5), .008, .012), under(R) + self.clear * (.5 + .5 * ramp(1.35, 1.15, R[:, 1])))
        m, fine, X = hang(self.name, m, self.lengths, self.held, gap=gap, snug=snug)
        if self.hood:
            return m, fine, lying_hood(fine, X)
        return stand_collar(m, fine, X, self) if self.tall else (m, fine, X)


def lying_hood(fine, X):
    """A hood pushed back lies in deep crescents, one under the other."""
    R, on = fine.R, (fine.K > .5) * ramp(-.03, -.07, fine.R[:, 2])
    v = R[:, 1] - 1.354 - 1.5 * R[:, 0] ** 2 + .012 * noise(R + 9, (.06, .05, .06), 2)
    skew = .10 * R[:, 0]
    d = .006 * noise(R + 4, (.05, .03, .05), 2)
    for at, deep, wide in ((.040, .009, .010), (.082, .009, .012), (.122, .010, .010)):
        q = v + skew * (1 if at != .082 else -1.4) - at
        d += -deep * line(q, wide) + .55 * deep * line(q - 1.7 * wide, wide * 1.3)
    N = Mesh(fine.T, P=X, N=X * 0).smooth_normals().N
    N = N * np.sign((N * fine.N).sum(1).mean())
    return X + N * (d * on)[:, None] - on[:, None] * [0, 0, .010]     # off his back, so its lower edge is a clean one


def stand_collar(m, fine, X, cut, rows=6, cols=60):
    """A collar standing on the neckline as it hangs, leaning out and falling open at the front. Its place in the cut is
    (along, up, 5)."""
    n, tall = len(m.P), cut.tall
    i = np.nonzero(m.rim() & (m.R[:, 1] > 1.44) & (cut.ring(m.R) < .012))[0]
    a = np.arctan2(X[i, 0], -(X[i, 2] + .008))
    i, a = i[np.argsort(a)], np.sort(a)
    u = np.linspace(a[0], a[-1], cols + 1)
    foot = np.stack([np.interp(u, a, X[i, k]) for k in range(3)], 1)
    for _ in range(3):
        foot[1:-1] = (foot[:-2] + 2 * foot[1:-1] + foot[2:]) / 4
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(foot, axis=0), axis=1))]
    s -= s[-1] / 2
    out, front = unit(foot * [1, 0, 1] + [0, 0, .008]), ramp(1.3, 2.3, np.abs(u))
    P, R = [], []
    for j in range(rows + 1):
        h = j / rows
        lean = -.004 + (.020 + .024 * front) * h ** 1.5 + .0025 * h * noise(foot * [1, 0, 1] + [0, h * .03, 0], .035, 2)
        P.append(foot + out * lean[:, None] + np.c_[np.sign(u) * .010 * front * h, tall * h * (1 - .18 * front) - .007, 0 * u])
        R.append(np.c_[s, 0 * s + h * tall, 0 * s + 5])
    c = Mesh(trousers.grid_faces(rows + 1, cols + 1), P=np.concatenate(P), N=np.tile(out, (rows + 1, 1)))
    c.face_out().smooth_normals()
    b = np.tile(i[np.abs(a[None] - u[:, None]).argmin(1)], rows + 1)
    for k in ('J', 'W', 'C'):
        c.a[k] = m.a[k][b].copy()
    c.a.update(R=np.concatenate(R), K=np.ones(len(c.P)))
    both = join(m, c)
    # the coarse points stay first in the fine mesh
    k = len(c.P)
    F = Mesh(np.concatenate([np.where(fine.T >= n, fine.T + k, fine.T), c.T + n]),
             **{q: np.concatenate([fine.a[q][:n], c.a[q], fine.a[q][n:]]) for q in ('P', 'N', 'R', 'K')})
    return both, F, np.concatenate([X[:n], c.P, X[n:]])


def cords(kind, X, K, apart, black=BLACK, metal=rgb(190, 188, 184)):
    """The hood's drawstrings, laid on the cloth as it hangs."""
    front = X[(X[:, 2] > 0) & (K < .5)]
    on = cKDTree(front[:, :2])
    thread, tips = base('Hoodie', 'thread'), base('Hoodie', 'silver')
    mid = thread.P[:, 2].mean()
    for q in (thread, tips):
        s = np.sign(q.P[:, 0])
        q.a['P'][:, 2] += front[on.query(np.c_[s * apart, np.round(q.P[:, 1], 2)], k=6)[1], 2].max(1) + .004 - mid
        q.a['P'][:, 0] += s * (apart - np.abs(q.P[:, 0]).mean())
    return [('Cords', thread, dict(factor=black, rough=.8)), ('Tips', tips, dict(factor=metal, rough=.3, metal=.8))]


def ribbing(R, a, cut):
    """How much this is ribbing, and its ribs."""
    t, turn, _ = arm(R)
    A = sleeve(R) & (a['K'] < .5)
    on = np.where(A, ramp(cut.end - cut.cuff - .002, cut.end - cut.cuff + .002, t), np.where(a['K'] < .5, ramp(.986, .983, R[:, 1] - cut.up), 0))
    return on, rib(np.where(A, turn * .22, np.arctan2(R[:, 0], R[:, 2]) * .18), .0044)


def seams(c, h, R, a, cut, thread, side=True):
    """Armholes, ribbing, under the sleeves and down the sides."""
    x, y, z = R.T
    t, turn, _ = arm(R)
    A, T = sleeve(R) & (a['K'] < .5), ~sleeve(R) & (a['K'] < .5)
    c, h = stitched(c, h, np.abs(x) - (.196 + .02 * np.clip((1.44 - y) / .2, -.3, 1)), y + z, (A | T) & (y > 1.27), thread=thread)
    c, h = stitched(c, h, np.where(A, (cut.end - cut.cuff - t) * ARM, y - .987 - cut.up), np.where(A, turn * .3, x + z), A | T, (.003,), thread)
    c, h = stitched(c, h, np.abs(np.abs(turn) - .5) * TAU * .06, t * ARM, A & (t > .1), ())
    if side:
        c, h = stitched(c, h, z + .01, y, T & (np.abs(x) > .12) & (y < 1.30) & (y > .987 + cut.up), ())
    return c, h


def zipper(c, h, d, s, on, metal, tape=BLACK):
    """Tape and teeth along an open edge at d = 0."""
    c = mix(c, tint(tape, 1 + 0 * d), on * ramp(.0095, .0088, d))
    tooth = on * ramp(.0042, .0036, d) * ramp(-.2, .2, np.sin(s * TAU / .0036))
    return mix(c, tint(metal, 1 + 0 * d), tooth), h + .0009 * tooth


def welt(c, h, R, on, colour, at=.118, y0=1.095, wide=.0075):
    """A slanted pocket each side."""
    px, py = np.abs(R[:, 0]) - (at + (y0 + .02 - R[:, 1]) * .30), R[:, 1] - y0
    w = on * ramp(wide, wide - .0009, np.abs(px)) * ramp(.070, .0692, np.abs(py))
    edge = on * (np.abs(py) < .070) * line(np.abs(px) - wide, .0010)
    return mix(c, colour, w) * (1 - .55 * edge)[:, None], h + .0012 * w - .001 * edge


# ---- Dizzy's zip hoodie ---------------------------------------------------------------------------------------
DIZZY = Cut('dizzy-jacket', front=([.93, 1.1, 1.35, 1.5], [.068, .072, .066, .055]), body=.034, blouse=.100, push=.095, under=lambda: standoff(tee_hang()[2]))


def dizzy_paint(R, N, a):
    x, y, z = R.T
    t, turn, _ = arm(R)
    A, H = sleeve(R) & (a['K'] < .5), a['K'] > .5
    T = ~A & ~H
    rb, ribs = ribbing(R, a, DIZZY)
    weave = np.sin((x + y) * TAU / .0022) * np.sin((x - y) * TAU / .0022)
    c = mix(tint(MUSTARD, 1 + .012 * weave + .05 * noise(R, (.08, .10, .08), 2)), tint(MUSTARD * .92, .74 + .30 * ribs), rb)
    h = .00005 * weave * (1 - rb) + .0010 * ribs * rb
    # a black stripe from the neck down the outside of the sleeve
    top = T & (y > 1.40)
    d, on = np.abs(np.where(A, (turn - .02) * TAU * .060, np.where(top, z + .004, 1))), (A | top) * (1 - rb) * ramp(.095, .105, np.abs(x))
    stripe = ramp(.0195, .0188, d) * on
    c = mix(c, tint(rgb(27, 26, 27), 1 + .05 * weave), stripe) * (1 - .4 * line(d - .0195, .0009) * on)[:, None]
    c, h = seams(c, h + .0005 * stripe, R, a, DIZZY, MUSTARD * 1.25)
    F, d = T * (z > 0) * (y < 1.52), DIZZY.zip(R)
    c, h = zipper(c, h, d, y, F, rgb(128, 124, 116))
    c, h = stitched(c, h, d - .0115, y, F, (.0025,), MUSTARD * 1.25)
    c, h = welt(c, h, R, T * (z > 0), tint(MUSTARD * .92, 1 + .04 * weave))
    c = mix(c, tint(rgb(36, 34, 32), 1 + 0 * x), T * (z > 0) * ramp(.011, .0104, np.abs(x - .142)) * ramp(.0036, .0030, np.abs(y - 1.375)))
    return dict(color=c, height=h)


def dizzy_jacket():
    t, h = tee_hang(), DIZZY.hang()
    p, mat = dressed('dizzy-jacket', h, dizzy_paint, [(t[2], t[1].T)], rough=.55, shade=(.52, .36, .22))
    finish('dizzy-jacket', [('Jacket', p, mat), *cords('dizzy', h[2], h[1].K, .082)])


# ---- Baby Canon's pullover ------------------------------------------------------------------------------------
CANON = Cut('canon-hoodie', end=.74, cuff=.075, body=.040, arms=.024, blouse=.095, push=.150,
            under=lambda: standoff(trousers.hang(outfits.CANON_CARGOS)['X'][:]))


def pocket_edge(R):
    """Distance inside the kangaroo pocket."""
    ax, y = np.abs(R[:, 0]), R[:, 1]
    return np.minimum(np.minimum(np.where(y > 1.09, .098 + (1.165 - y) * .42, .13) - ax, 1.165 - y), y - 1.000)


def canon_paint(R, N, a):
    x, y, z = R.T
    A, H = sleeve(R) & (a['K'] < .5), a['K'] > .5
    T, coal, thread = ~A & ~H, rgb(30, 29, 31), rgb(58, 57, 60)
    rb, ribs = ribbing(R, a, CANON)
    fuzz = noise(R, .0012, 2)
    c = mix(tint(coal, 1 + .09 * fuzz + .09 * noise(R, (.07, .10, .07), 2)), tint(coal, .72 + .42 * ribs), rb)
    h = .00012 * fuzz * (1 - rb) + .0011 * ribs * rb
    F, d = T * (z > .02), pocket_edge(R)
    h = h + .0035 * F * ramp(-.001, .004, d)
    c, h = stitched(c, h, d, x + y, F, (.0028, .0085), thread)
    c, h = seams(c, h, R, a, CANON, thread)
    c = mix(c, tint(rgb(92, 90, 92), 1 + 0 * x), F * ramp(.011, .0104, np.abs(x - .105)) * ramp(.0022, .0017, np.abs(y - 1.365)))
    return dict(color=c, height=h)


def canon_hoodie():
    h = CANON.hang()
    p, mat = dressed('canon-hoodie', h, canon_paint, rough=.94, shade=(.45, .45, .47))
    finish('canon-hoodie', [('Pullover', p, mat), *cords('canon', h[2], h[1].K, .036, rgb(20, 20, 21), rgb(150, 148, 145))])


# ---- Mega's track jacket --------------------------------------------------------------------------------------
MEGA = Cut('mega-jacket', end=.80, cuff=.085, hood=False, cell=.0142, body=.026, arms=.020, blouse=.060, push=.130, clear=.026,
           front=([.93, 1.10, 1.32, 1.45, 1.53], [.080, .092, .088, .076, .066]), under=lambda: standoff(base('Crewneck', 'sole').P))
INK, TAN, GOLD = rgb(31, 26, 25), rgb(190, 142, 92), rgb(214, 160, 74)


def monogram(u, v, side=512):
    """Our own M in a diamond, printed all over: 44 mm to a repeat."""
    s = lattice(side, side, 44 / side, 44 / side)
    return map_coordinates(s, [v / .044 % 1 * side, u / .044 % 1 * side], order=1, mode='wrap')


def mega_paint(R, N, a):
    x, y, z = R.T
    t, turn, _ = arm(R)
    collar = a['K'] > .5
    A = sleeve(R) & ~collar
    T = ~A & ~collar
    rb, ribs = ribbing(R, a, MEGA)
    twill = np.sin((x + y + z) * TAU / .0019)
    c = tint(INK, 1 + .015 * twill + .06 * noise(R, (.07, .10, .07), 2))
    side = np.abs(N[:, 0]) > .8
    ink = np.where(A, monogram(turn * TAU * .070, t * ARM), monogram(np.where(side, z + .5, x), y)) * ~collar * (1 - rb)
    c = mix(c, tint(rgb(92, 63, 44), 1 + 0 * x), ink * .85)
    c = mix(c, tint(INK * .85, .70 + .45 * ribs), rb)
    h = .0011 * ribs * rb
    # tan stripe from the collar over the shoulder and down the sleeve, broken above the cuff
    top = T & (y > 1.40)
    d, on = np.abs(np.where(A, (turn - .02) * TAU * .062, np.where(top, z + .004, 1))), (A | top) * (1 - rb) * ~(A & (np.abs(t - .47) < .014))
    stripe = ramp(.0215, .0208, d) * on
    c = mix(c, tint(TAN, 1 + .05 * twill), stripe) * (1 - .5 * line(d - .0215, .0010) * on)[:, None]
    c, h = seams(c, h + .0006 * stripe, R, a, MEGA, INK * 1.9)
    F = T * (z > 0) * (y < 1.53)
    c, h = zipper(c, h, MEGA.zip(R), y, F, GOLD * 1.1, GOLD * .45)
    # the collar: gold zip up both ends and along the top
    if collar.any():
        end = np.abs(R[collar, 0]).max()
        rim = np.where(collar, np.minimum(end - np.abs(x), (.062 - y) * 1.6), 1)
        c = mix(c, tint(GOLD, .9 + .2 * ramp(-.2, .2, np.sin((x + y) * TAU / .0036))), collar * ramp(.0046, .0038, rim))
        c, h = stitched(c, h, np.where(collar, y - .009, 1), x, collar, (.003,), INK * 1.9)
    c, h = welt(c, h, R, T * (z > 0), tint(GOLD * .85, 1 + 0 * x), at=.135, wide=.0032)
    return dict(color=c, height=h)


def mega_jacket():
    tee_ = base('Crewneck', 'sole')
    p, mat = dressed('mega-jacket', MEGA.hang(), mega_paint, [(tee_.P, tee_.T)], rough=.74, shade=(.42, .38, .37))
    finish('mega-jacket', [('TrackJacket', p, mat)])


PIECES = {'dizzy-tee': tee, 'dizzy-jacket': dizzy_jacket, 'canon-hoodie': canon_hoodie, 'mega-jacket': mega_jacket}
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name]()

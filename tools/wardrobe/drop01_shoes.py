"""The sneakers of Drop 01, drawn by Vesper (Hood-Hero-Lab art/wardrobe/drop-01): python3 drop01_shoes.py [piece ...]

Same foot, upper and laces as shoe.py, with their own raised panels, soles and cords. Everything on a side is laid out as
the drawing shows it: u along the shoe from the heel (0) to the toe (1), t from the sole (0) to the eyelets (1).
"""
import sys
import numpy as np
import shoe
from cloth import noise, ramp
from outfits import sneakers
from pieces import mix, rgb, tint

line = lambda d, w: np.exp(-(d / w) ** 2)
along = lambda P: np.clip((P[:, 2] + .082) / .275, 0, 1)
WHITE, SILVER = rgb(236, 234, 230), rgb(176, 177, 180)
LONG, TALL = .275, .062                       # metres in one u and one t


def web(u, t, strands):
    """How far inside the nearest strand a point is, in metres. A strand is (u, t, u, t, half-width at each end)."""
    best = np.full(len(u), -1.)
    x, y = u * LONG, t * TALL
    for u0, t0, u1, t1, w0, w1 in strands:
        a, b = np.array([u0 * LONG, t0 * TALL]), np.array([u1 * LONG, t1 * TALL])
        k = np.clip(((x - a[0]) * (b - a)[0] + (y - a[1]) * (b - a)[1]) / ((b - a) ** 2).sum(), 0, 1)
        pinch = 1 - .35 * np.sin(np.pi * k)   # thin in the middle, wide where strands meet
        best = np.maximum(best, (w0 + (w1 - w0) * k) * pinch - np.hypot(x - a[0] - k * (b - a)[0], y - a[1] - k * (b - a)[1]))
    return best


def panels(*parts):
    """An overlay for shoe.py from functions (u, t, a) -> metres inside; a is 0 at the toe and .5 at the heel."""
    def over(f, t, P, which=False):
        q = np.stack([p(along(P - [0, 0, 0]), t, np.abs(f - .5)) for p in parts]) * 5
        d = q.max(0)
        return (ramp(-.004, .012, d), d, q.argmax(0)) if which else (ramp(-.004, .012, d), d)
    return over


# ---- a thick sculpted sole ------------------------------------------------------------------------------------
def lobes(z, y, step, lean, seed=0.):
    """(distance to the nearest groove 0..1, pod number) of pods along the sole that lean back with height."""
    q = z / step + lean * y / step + seed
    return 1 - np.abs(2 * (q - np.floor(q)) - 1), np.floor(q)


def chunky(top, flare, step=.040, deep=.005, arch_=.010, tread=.0045):
    """A sole that climbs the upper and swells out. top, flare: metres at u = 0, .2, .4, .6, .8, 1.
    arch_, tread: how far the middle lifts off the ground, and how deep the lugs are."""
    at = np.linspace(0, 1, 6)

    def make(F, o, nrm):
        t = np.linspace(0, .7, 40)
        U = np.stack([shoe.upper(F, np.full(len(F), k)) for k in t])                 # height, shoe, xyz
        u = np.clip((o[:, 1] + .082) / LONG, 0, 1)
        H, W, up = np.interp(u, at, top), np.interp(u, at, flare), shoe.spring(o[:, 1])
        edge = np.stack([[np.interp(H[i] + up[i], U[:, i, 1], U[:, i, d]) for d in (0, 2)] for i in range(len(F))])
        out = nrm
        rows = [np.c_[edge[:, 0], H + up, edge[:, 1]] - np.c_[out[:, 0], 0 * F, out[:, 1]] * .001]
        for k in (.985, .94, .86, .76, .66, .56, .47, .38, .29, .21, .13, .06, 0.):
            y = H * k
            swell = W * np.sin(np.pi * np.clip(1.08 - k, 0, 1) ** .7 * .62)          # full at two thirds of the way down
            pod, _ = lobes(o[:, 1], y, step, .55)
            cut = deep * ramp(.30, .0, pod) * ramp(.9, .6, k)
            base = edge * np.clip((k - .55) / .45, 0, 1)[None] if np.ndim(k) else edge * max((k - .4) / .6, 0) + o * (1 - max((k - .4) / .6, 0))
            q = base + out * (.0022 + swell - cut)[:, None]
            lug = tread * (np.sin(o[:, 1] / .0125 * np.pi) > .25) * (k == 0)         # tread
            arch = arch_ * line(u - .43, .075) * ramp(.30, 0, k)
            rows.append(np.c_[q[:, 0], y + up + arch + (tread * (k == 0) - lug), q[:, 1]])
        rows.append(np.c_[o[:, 0] * .8, up + .006 * (tread > 0) + arch_ * line(u - .43, .075), .05 + (o[:, 1] - .05) * .9])
        rows.append(np.c_[o[:, 0] * .1, up + .006 * (tread > 0), .05 + (o[:, 1] - .05) * .5])
        return rows
    return make


def pull(tall=.015, wide=.004):
    """The loop at the back of the collar, kept close to the ankle: long trousers fall right behind it."""
    g = np.linspace(0, np.pi, 13)
    return np.c_[0 * g, .090 + tall * np.sin(g) ** .8, -.050 - wide * (1 - np.cos(g)) * .8], .0022


def lashing(stops, lift=.0045):
    """A cord over the upper through (f, t) stops."""
    f, t = np.array(stops).T
    k = np.linspace(0, len(f) - 1, 9 * (len(f) - 1) + 1)
    ff, tt = np.interp(k, np.arange(len(f)), f), np.interp(k, np.arange(len(f)), t)
    p = shoe.upper(ff, tt)
    e = 1e-3
    n = np.cross(shoe.upper(ff + e, tt) - p, shoe.upper(ff, np.minimum(tt + e, 1)) - p)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    n *= np.sign((n * (p - [0, .045, .05])).sum(1, keepdims=True))
    return p + n * lift, .0016


def both(stops):
    return [lashing(stops), lashing([(1 - f, t) for f, t in stops])]


# ---- M07: white leather low, two stitched waves ---------------------------------------------------------------
def wave(low):
    def d(u, t, a):
        c = np.interp(u, [.16, .28, .42, .54, .66, .76], np.array([.42, .60, .70, .58, .28, -.05])) - low
        return np.where((u > .17) & (u < .80) & (a > .1), (.115 - np.abs(t - c)) * .045, -1)
    return d


def low_guard(u, t, a):
    return np.where(a < .27, ((.44 - 3.0 * np.clip(a - .06, 0, 1) ** 1.25) - t) * .06, -1)


def eyestay(u, t, a):
    return np.minimum(t - (.70 + .08 * ramp(.10, .02, a)), .262 - a) * .06


def heel_cup(u, t, a):
    return np.where(a > .33, np.minimum(a - .405 - .03 * np.sin(t * 2.6), .92 - t) * .06, -1)


def cup(F, o, nrm):
    """The tall straight cupsole. Its top edge closes in on the upper all the way round."""
    t, up = np.linspace(0, .6, 30), shoe.spring(o[:, 1])
    U = np.stack([shoe.upper(F, np.full(len(F), k)) for k in t])
    rows = []
    for a, y, hug in ((-.003, .0385, 1), (.0016, .0390, 1), (.0040, .0374, .8), (.0050, .034, .5), (.0054, .015, 0), (.0046, .0134, 0), (.0058, .0118, 0), (.0054, .003, 0), (.002, 0, 0), (-.02, 0, 0)):
        edge = np.stack([[np.interp(y + up[i], U[:, i, 1], U[:, i, d]) for d in (0, 2)] for i in range(len(F))])
        q = edge * hug + o * (1 - hug) + nrm * a
        rows.append(np.c_[q[:, 0], y + up, q[:, 1]])
    rows.append(np.c_[o[:, 0] * .15, up, .05 + (o[:, 1] - .05) * .55])
    return rows


def cup_art(P, f, t, c, h):
    stitch = line(t - .0352, .0009) * (np.sin(f * 2 * np.pi * 170) > -.2)
    ribs = (np.sin(f * 2 * np.pi * 130) * .5 + .5) * ramp(.0122, .0106, t)
    groove = line(t - .0134, .0010)
    return c * (1 - .16 * stitch - .13 * ribs - .22 * groove)[:, None], h - .0008 * groove + .0008 * ribs - .0004 * stitch


# ---- M08: carbon cage runner ----------------------------------------------------------------------------------
CAGE = [(.05, .92, .28, .60, .004, .008), (.28, .60, .54, .52, .008, .008), (.28, .60, .10, .10, .008, .008), (.28, .60, .44, .10, .008, .006),
        (.54, .52, .50, .95, .008, .005), (.54, .52, .68, .12, .008, .007), (.54, .52, .70, .56, .007, .004), (.70, .56, .84, .12, .004, .007), (.10, .10, .05, .92, .008, .004)]
RED = rgb(172, 34, 34)


def cage(u, t, a):
    return np.where(a > .07, web(u, t, CAGE), -1)


def toe_cap(u, t, a):
    return np.where(a < .2, (.40 - 2.2 * np.clip(a - .05, 0, 1) - t) * .06, -1)


def frayed(P, f, t, c, h):
    """Dark mesh with a loose, broken weave between the cage."""
    dark = c.mean(1) < .28
    knit = np.sin(P[:, 2] * 2200) * np.sin(P[:, 1] * 2200)
    worn = np.clip(noise(P, (.007, .005, .007), 3) * 1.6, 0, 1)
    c = np.where(dark[:, None], c * (1 + .35 * knit + 1.0 * worn)[:, None], c * (1 + .10 * noise(P, (.012, .003, .012), 3))[:, None])
    return c, h + dark * (.0004 * knit + .0007 * worn)


def pods(upper_tone, low_tone, heel_tone=None, step=.040, worn=0.):
    def art(P, f, t, c, h):
        u = along(P)
        edge, _ = lobes(P[:, 2], t, step, .55)
        split = .019 + .006 * np.sin(u * 15) + .010 * ramp(.35, .1, u)
        low = ramp(split + .001, split - .001, t)
        c = mix(tint(upper_tone, 1 + 0 * t), tint(low_tone, 1 + 0 * t), low)
        if heel_tone is not None:
            c = mix(c, tint(heel_tone, 1 + 0 * t), ramp(.40, .37, u + t * 2.4) * ramp(.050, .047, t))
        grey = noise(P, (.02, .006, .02), 3)
        c = c * (1 + worn * grey - .34 * line(edge, .12) - .30 * line(t - split, .0012))[:, None]
        return c, h - .0009 * line(edge, .10) - .0007 * line(t - split, .0014)
    return art


# ---- W07: rose mesh runner ------------------------------------------------------------------------------------
ROSE, ROSE_DEEP, CREAM = rgb(221, 128, 152), rgb(206, 104, 134), rgb(232, 224, 208)
VEINS = [(.24, .98, .40, .55, .007, .008), (.40, .55, .30, .08, .008, .009), (.40, .55, .62, .40, .007, .008), (.62, .40, .54, .95, .008, .006),
         (.62, .40, .72, .05, .008, .009), (.62, .40, .80, .62, .006, .005), (.30, .08, .72, .05, .007, .007), (.80, .62, .90, .15, .005, .008)]


def clip_(u, t, a):
    """The rose moulded clip that runs from the top of the heel down and forward."""
    return np.where(a > .27, web(u, t, [(.02, .92, .10, .45, .007, .010), (.10, .45, .27, .02, .010, .011)]), -1)


def crystals(P, f, t, c, h):
    """The mesh is set with small stones."""
    pink = (c[:, 0] - c[:, 1]) > .14
    s = .0034
    q = np.stack([P[:, 2] / s, P[:, 1] / s + .5 * (np.floor(P[:, 2] / s) % 2)], 1)
    r = np.hypot(*(q - np.floor(q) - .5).T)
    on = pink * (t < .98) * ramp(.40, .32, r) * (np.sin(np.floor(q[:, 0]) * 12.9 + np.floor(q[:, 1]) * 78.2) > -.55) * (along(P) > .18)
    return mix(c, tint(rgb(246, 236, 238), 1 - .5 * r), on * .8), h + .0006 * on * (1 - r)


SHOES = {
    'ground-lows': lambda n: sneakers(
        n, (rgb(229, 227, 223), rgb(235, 233, 229), rgb(238, 236, 232), rgb(243, 241, 238), rgb(228, 226, 222)), warm=(.52, .50, .50),
        over=panels(low_guard, eyestay, heel_cup, wave(0), wave(.34)), make=dict(sole=cup, proud=.0020, rows=19), wall_art=cup_art),
    'carbon-runners': lambda n: sneakers(
        n, (rgb(158, 159, 163), rgb(45, 45, 48), rgb(110, 110, 112), rgb(122, 122, 126), rgb(40, 40, 43)), warm=(.30, .30, .33),
        over=panels(cage, toe_cap, eyestay), blocks=(rgb(158, 159, 163), rgb(84, 84, 86), rgb(74, 74, 78), rgb(45, 45, 48), rgb(45, 45, 48)),
        make=dict(nf=112, rows=20, proud=.0042, sole=chunky((.052, .048, .043, .038, .036, .042), (.0035, .006, .004, .007, .009, .006)),
                  cords=[pull(), *both([(.262, .92), (.225, .45), (.300, .86), (.330, .30), (.350, .90), (.420, .25)])]),
        wall_art=pods(rgb(118, 118, 120), rgb(33, 33, 35), worn=.35), art=frayed, cord=RED),
    'rose-runners': lambda n: sneakers(
        n, (rgb(222, 219, 219), ROSE, CREAM, rgb(238, 231, 212), rgb(233, 226, 222)), warm=(.55, .42, .46),
        over=panels(lambda u, t, a: np.where(a > .07, web(u, t, VEINS), -1), toe_cap, eyestay, clip_),
        blocks=(rgb(222, 219, 219), rgb(226, 222, 221), rgb(228, 225, 224), ROSE_DEEP, ROSE),
        make=dict(nf=112, rows=20, proud=.0030, sole=chunky((.052, .049, .045, .038, .036, .042), (.0035, .006, .004, .008, .010, .006), step=.044), cords=[pull()]),
        wall_art=pods(CREAM, ROSE, ROSE, step=.044), art=crystals, cord=ROSE),
}

if __name__ == '__main__':
    for name in sys.argv[1:] or SHOES:
        SHOES[name](name)

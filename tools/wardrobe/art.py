"""Original artwork drawn in code: paisley bandana, sleeve tattoos, skyline print. All return float arrays 0..1."""
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

TAU = 2 * np.pi


class Ink:
    """Black-on-white line drawing with soft shading, in pixels."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.im = Image.new('L', (w * 2, h * 2), 0)
        self.d = ImageDraw.Draw(self.im)
        self.shade = np.zeros((h, w), np.float32)

    def line(self, pts, width=2.0, v=255):
        p = [(float(x) * 2, float(y) * 2) for x, y in pts]
        self.d.line(p, fill=v, width=max(1, int(round(width * 2))), joint='curve')

    def fill(self, pts, v=255):
        self.d.polygon([(float(x) * 2, float(y) * 2) for x, y in pts], fill=v)

    def soft(self, x, y, r, v):
        """Smoky dot-work shading."""
        x0, x1, y0, y1 = (int(max(0, a)) for a in (x - 2.5 * r, x + 2.5 * r, y - 2.5 * r, y + 2.5 * r))
        Y, X = np.mgrid[y0:min(y1, self.h), x0:min(x1, self.w)]
        if X.size:
            s = self.shade[y0:min(y1, self.h), x0:min(x1, self.w)]
            np.maximum(s, v * np.exp(-((X - x) ** 2 + (Y - y) ** 2) / r ** 2), out=s)

    def out(self):
        a = np.asarray(self.im.resize((self.w, self.h), Image.LANCZOS)).astype(np.float32) / 255
        return np.clip(np.maximum(a, self.shade), 0, 1)


def _spin(pts, x, y, a, s):
    p = np.asarray(pts, float) * s
    c, n = np.cos(a), np.sin(a)
    return np.c_[x + p[:, 0] * c - p[:, 1] * n, y + p[:, 0] * n + p[:, 1] * c]


def rose(k, x, y, s, a=0.0, rng=None):
    rng = rng or np.random.default_rng(1)
    for ring, n in ((1.0, 6), (0.74, 5), (0.5, 4)):
        for i in range(n):
            m = a + TAU * (i + 0.5 * (ring < 0.9)) / n + rng.uniform(-.1, .1)
            u = np.linspace(-1, 1, 22)
            wide = TAU / n * 0.62
            r = ring * (1 - 0.30 * np.abs(u) ** 3 + 0.05 * np.cos(3 * u + i))
            petal = np.c_[r * np.cos(m + u * wide), r * np.sin(m + u * wide)]
            inner = 0.45 * ring * np.c_[np.cos(m + u[::-1] * wide * .7), np.sin(m + u[::-1] * wide * .7)]
            k.fill(_spin(np.r_[petal, inner], x, y, 0, s), 40 + int(50 * (1 - ring)))
            k.line(_spin(petal, x, y, 0, s), 2.2)
            for q in (0.9, 0.8):
                k.line(_spin(petal[5:-5] * q, x, y, 0, s), 0.9, 150)
            k.soft(x + s * ring * .55 * np.cos(m), y + s * ring * .55 * np.sin(m), s * .2, .55)
    t = np.linspace(0, 2.3 * TAU, 60)
    k.line(_spin(np.c_[np.cos(t), np.sin(t)] * (0.04 + 0.30 * t[:, None] / t[-1]), x, y, a, s), 2.0)


def leaf(k, x, y, s, a):
    t = np.linspace(0, 1, 16)
    w = 0.3 * np.sin(np.pi * t ** 0.8) * (1 + 0.12 * np.sin(t * 26))
    k.fill(_spin(np.r_[np.c_[t, w], np.c_[t[::-1], -w[::-1]]], x, y, a, s), 70)
    k.line(_spin(np.r_[np.c_[t, w], np.c_[t[::-1], -w[::-1]]], x, y, a, s), 1.8)
    k.line(_spin(np.c_[t, 0 * t], x, y, a, s), 1.4)
    for u in np.linspace(.2, .8, 5):
        for g in (-1, 1):
            k.line(_spin([(u, 0), (u + .12, g * .2 * np.sin(np.pi * u))], x, y, a, s), .9, 190)


def scroll(k, x, y, s, a, flip=1):
    t = np.linspace(0, 1, 50)
    r = (1 - t) ** 1.2
    p = np.c_[t * .9 + r * .32 * np.cos(9 * t) - .3, flip * r * .42 * np.sin(9 * t)]
    k.line(_spin(p, x, y, a, s), 3.2)
    k.line(_spin(p * .86, x, y, a, s), 1.2, 170)


def cross(k, x, y, s):
    b = [(-.13, -1), (.13, -1), (.13, -.42), (.6, -.42), (.6, -.16), (.13, -.16), (.13, 1), (-.13, 1), (-.13, -.16), (-.6, -.16), (-.6, -.42), (-.13, -.42), (-.13, -1)]
    k.fill(_spin(b, x, y, 0, s), 120)
    k.line(_spin(b, x, y, 0, s), 2.6)
    for i in range(20):
        g = TAU * i / 20
        k.line(_spin([(.75 * np.cos(g), .75 * np.sin(g) - .28), (1.1 * np.cos(g), 1.1 * np.sin(g) - .28)], x, y, 0, s), 1.4, 200)


def clock(k, x, y, s):
    g = np.linspace(0, TAU, 60)
    ring = np.c_[np.cos(g), np.sin(g)]
    for r, w in ((1, 3), (.88, 1.4), (.56, 1)):
        k.line(_spin(ring * r, x, y, 0, s), w)
    for i in range(12):
        a = TAU * i / 12
        k.line(_spin([(.62 * np.cos(a), .62 * np.sin(a)), (.82 * np.cos(a), .82 * np.sin(a))], x, y, 0, s), 3)
    k.line(_spin([(0, 0), (.1, -.52)], x, y, 0, s), 3)
    k.line(_spin([(0, 0), (.36, .2)], x, y, 0, s), 3)


def wing(k, x, y, s, a, flip=1):
    for row, (n, l) in enumerate(((9, 1.0), (7, .66), (5, .38))):
        for i in range(n):
            u = i / (n - 1)
            b = a + flip * (-.5 + 1.25 * u)
            root = np.array([x, y]) + s * .30 * u * np.array([np.cos(a), np.sin(a)])
            t = np.linspace(0, 1, 12)
            w = .085 * np.sin(np.pi * t ** .6)
            f = np.r_[np.c_[t, w], np.c_[t[::-1], -w[::-1]]]
            k.fill(_spin(f, *root, b, s * l * (1 - .3 * u)), 50)
            k.line(_spin(f, *root, b, s * l * (1 - .3 * u)), 1.7)


def sleeve(seed=3, w=1024, h=2048):
    """A full tattoo sleeve: across = once around the arm (it wraps), down = shoulder to wrist."""
    rng = np.random.default_rng(seed)
    k = Ink(w * 3, h)  # drawn three times across so motifs wrap round the seam

    def at(f, x, y, *a, **q):
        for o in (0, w, 2 * w):
            f(k, x * w + o, y * h, *a, **q)
    # smoke and dot-work behind everything
    for _ in range(170):
        x, y, r, v = rng.random(), rng.uniform(.03, .98), rng.uniform(60, 120), rng.uniform(.12, .26)
        for o in (0, w, 2 * w):
            k.soft(x * w + o, y * h, r, v)
    flip = 1 if seed % 2 else -1
    for i in range(26):
        at(scroll, rng.random(), .05 + .92 * i / 26, rng.uniform(70, 120), rng.uniform(0, TAU), flip=rng.choice([-1, 1]))
    for i in range(34):  # leaves fill the ground between the big pieces
        at(leaf, rng.random(), .04 + .94 * i / 34, rng.uniform(80, 125), rng.uniform(0, TAU))
    spots = [(.30, .13, 150, 'rose'), (.78, .16, 170, 'wing'), (.02, .27, 105, 'clock'), (.52, .33, 140, 'cross'), (.82, .42, 135, 'rose'), (.22, .47, 125, 'rose'),
             (.55, .57, 120, 'wing'), (.95, .62, 105, 'cross'), (.34, .69, 130, 'rose'), (.72, .74, 125, 'rose'), (.08, .81, 90, 'clock'), (.45, .87, 105, 'rose'), (.85, .90, 95, 'wing')]
    for x, y, s, what in spots:
        x, s = (x if flip > 0 else 1 - x) % 1, s * 1.18
        if what == 'rose':
            for a in rng.uniform(0, TAU, 5):
                at(leaf, x + .8 * s * np.cos(a) / w, y + .8 * s * np.sin(a) / h, s * .95, a)
            a = rng.uniform(0, TAU)
            for o in (0, w, 2 * w):
                rose(k, x * w + o, y * h, s, a, np.random.default_rng(int(y * 1e4)))
        elif what == 'wing':
            at(wing, x, y, s * 1.5, -1.2, flip=flip)
        elif what == 'cross':
            at(cross, x, y, s)
        else:
            at(clock, x, y, s)
    a = k.out()[:, w:2 * w]
    return gaussian_filter(a, .8)


def paisley(size=1024):
    """One quarter-turn bandana square: field with small motifs, border of big ones. Returns (light lines, dark lines)."""
    lo, hi = Ink(size, size), Ink(size, size)

    def drop(k, x, y, s, a, v=255):
        t = np.linspace(0, TAU, 40)
        r = 1 - .0 * t
        p = np.c_[r * np.cos(t) * (.62 + .1 * np.sin(t)), r * np.sin(t)]
        p[:, 0] += .55 * np.clip(-p[:, 1], 0, 1) ** 2
        for q, w in ((1, 3), (.76, 1.6), (.45, 2.2)):
            k.line(_spin(p * q, x, y, a, s), w * s / 45, v)
        for i in range(14):
            g = TAU * i / 14
            c = _spin([(1.2 * np.cos(g) * .66 + .55 * max(0, -np.sin(g)) ** 2, 1.2 * np.sin(g))], x, y, a, s)[0]
            k.d.ellipse([2 * c[0] - s / 7, 2 * c[1] - s / 7, 2 * c[0] + s / 7, 2 * c[1] + s / 7], fill=v)

    def flower(k, x, y, s, v=255):
        for i in range(8):
            g = TAU * i / 8
            c = np.array([x + s * .62 * np.cos(g), y + s * .62 * np.sin(g)])
            k.d.ellipse([2 * (c[0] - s * .22), 2 * (c[1] - s * .22), 2 * (c[0] + s * .22), 2 * (c[1] + s * .22)], fill=v)
        k.d.ellipse([2 * (x - s * .24), 2 * (y - s * .24), 2 * (x + s * .24), 2 * (y + s * .24)], fill=v)
    m = size * .2
    for i in range(9):
        for j in range(9):
            x, y = m + (i + .5 + .5 * (j % 2)) * (size - 2 * m) / 9, m + (j + .5) * (size - 2 * m) / 9
            if x < size - m - 10:
                (drop(lo, x, y, 17, i * 2.1 + j) if (i + j) % 2 else flower(hi, x, y, 15))
    for side in range(4):
        def put(u, v):
            return [(u, v), (size - v, u), (size - u, size - v), (v, size - u)][side]
        for i in range(7):  # the corner motif belongs to the side that starts there
            u = size * (.105 + .79 * i / 7)
            x, y = put(u, size * .105)
            drop(lo if i % 2 else hi, x, y, 42, side * TAU / 4 + (i % 2) * np.pi)
            x, y = put(size * (.105 + .79 * (i + .5) / 7), size * .105)
            flower(lo if i % 2 else hi, x, y, 24)
        for v, w, k in ((.03, 5, hi), (.043, 2, lo), (.175, 5, hi), (.188, 2, lo)):
            k.line([put(size * v, size * v), put(size * (1 - v), size * v)], w)
        for i in range(55):
            x, y = put(size * (.05 + .9 * i / 55), size * .06)
            hi.d.ellipse([2 * x - 7, 2 * y - 7, 2 * x + 7, 2 * y + 7], fill=255)
    return hi.out(), lo.out()


def skyline(w=900, h=900, seed=5):
    """Dizzy's tee: a brushed black skyline over mustard strokes, slanting up to the right. No lettering.
    Returns (black, mustard) coverage."""
    rng = np.random.default_rng(seed)
    a, b = Ink(w, h), Ink(w, h)
    lean = lambda x: .20 * (.5 - x)  # rises to the right
    for i in range(190):  # dry-brush strokes
        x0, l, v = rng.uniform(.0, .55), rng.uniform(.2, .5), rng.normal(0, .5)
        y = .68 + .10 * v
        k, tone = (b, 255) if abs(v) < .75 else (a, 255)
        k.line([(w * x0, h * (y + lean(x0) * 1.5)), (w * min(x0 + l, 1), h * (y + lean(x0 + l) * 1.5))], rng.uniform(2, 9), tone)
    for i in range(46):
        x0, l = rng.uniform(.1, .7), rng.uniform(.1, .3)
        y = rng.uniform(.22, .5)
        b.line([(w * x0, h * (y + lean(x0) * 1.5)), (w * (x0 + l), h * (y + lean(x0 + l) * 1.5))], rng.uniform(1, 5), 200)
    x = .07
    while x < .93:
        bw = rng.uniform(.03, .07)
        top = .50 - rng.uniform(.08, .30) * np.sin(np.pi * np.clip(x + .05, 0, 1)) - .06
        base = .62 + lean(x) * 1.5
        top += lean(x) * 1.2
        box = [(w * x, h * base), (w * x, h * top), (w * (x + bw), h * top), (w * (x + bw), h * (base - .01))]
        a.fill(box)
        if rng.random() < .4:  # spire
            c = x + bw / 2
            a.fill([(w * (c - .008), h * top), (w * c, h * (top - rng.uniform(.05, .12))), (w * (c + .008), h * top)])
        for wy in np.arange(top + .025, base - .03, .022):
            for wx in np.arange(x + .008, x + bw - .008, .013):
                if rng.random() < .5:
                    a.d.rectangle([2 * w * wx, 2 * h * wy, 2 * w * wx + 7, 2 * h * wy + 13], fill=0)
        x += bw + rng.uniform(-.004, .006)
    dry = gaussian_filter(rng.random((h, w)).astype(np.float32), (1, 9))
    dry = (dry - dry.mean()) / dry.std()
    wear = np.clip(1.25 - .5 * np.clip(dry - .7, 0, 2), 0, 1)
    return a.out() * wear, b.out() * wear

"""Drop 01: the clothes Vesper drew (Hood-Hero-Lab art/wardrobe/drop-01, 2026-12-23), cut and draped.

    python3 drop01.py [piece ...]     (no name builds all; one or two minutes each)

The numbers in brackets are Vesper's own. Prints, patches and stones come off the sheets with prints.py. Things a player
can dye are made in a middle grey, because black cloth has no light and dark left to keep.
"""
import sys
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import map_coordinates
from cloth import noise, ramp
from jackets import ARM, Cut, cords, ribbing, seams, sleeve, standoff, stitched, tee_hang, welt, zipper
from mc import JEANS
from outfits import torn
from pieces import arm, finish, line, mix, rgb, rib, tint
from prints import lay
from tops import dressed
from trousers import build

TAU = 2 * np.pi
STEEL = rgb(196, 196, 198)


def across(R, name, x0, x1, top, foot, on=True):
    """A print on the chest between these places, in metres."""
    return lay(name, (R[:, 0] - x0) / (x1 - x0), (top - R[:, 1]) / (top - foot), (R[:, 2] > 0) & on)


def stones(c, h, look, bright=1.15):
    """Rhinestones: they catch light, so a touch brighter than their picture, and proud of the cloth."""
    col, a = look
    return mix(c, np.clip(col * bright, 0, 1), a), h + .0012 * a


# ---- trousers -------------------------------------------------------------------------------------------------
def patch(a, name, side, row, col, wide, tall):
    """A picture on a leg, upright, the same way round on both: his right leg as drawn."""
    u, v = (col - a['col']) * .012 / wide + .5, (a['row'] - row) * .012 / tall + .5
    return lay(name, u, v, (a['leg'] > 0) & (a['sd'] * side > 0))


def rubbed(a, c, pale, much=.55, at=21, low=40):
    """Worn pale down the front of the thighs, with whiskers at the hip and a pale seat."""
    s, t, row, col, sd, leg = (a[k] for k in ('s', 't', 'row', 'col', 'sd', 'leg'))
    front, back = a['front'] * leg, a['back'] * leg
    fleck, cloudy = noise(np.c_[s, t, sd], (.0016, .0055, 1), 2), noise(np.c_[s, t, sd], (.030, .055, 1), 2)
    rub = front * line(col - 8.5, 6) * (line(row - at, 11) + .7 * line(row - low, 7)) + .6 * back * line(col - 35, 6) * line(row - 13, 8)
    crease = sum(front * line(row - r0 - .28 * (11 - col) - .5 * cloudy, .8) * ramp(18, 13, col) * ramp(1.5, 5, col) for r0 in (4.5, 7.5, 11))
    k = np.clip(rub * (much + .12 * cloudy + .2 * ramp(.7, .95, a['lift'])) + .22 * crease, 0, .85) * (1 + .35 * fleck)
    return mix(c, tint(pale, 1 + .14 * fleck), np.clip(k, 0, .85)) * (1 + .10 * fleck * leg)[:, None]


def daggers(a, c, h):
    c = rubbed(a, c, rgb(112, 105, 97), .6, 26, 40)
    for side in (1, -1):
        for row, col in ((28, 16.5), (57, 17)):
            col_, k = patch(a, 'dagger', side, row, col, .130, .320)
            edge = patch(a, 'dagger', side, row, col, .137, .327)[1]
            c = c * (1 - .55 * np.clip(edge - k, 0, 1))[:, None]          # the shadow it throws
            c, h = mix(c, col_, k), h + .0022 * k
    return c, h


DAGGER = dict(      # M04
    name='dagger-jeans', kind='jeans', cut=dict(girths=(.69, .66, .60, .57, .55, .54), slack=.06, seed=31, rows=78, cuff=0, bag=None, hem=.098, seat=1.),
    cloth=rgb(40, 40, 42), worn=rgb(82, 80, 79), thread=rgb(92, 90, 87), shade=(.36, .35, .36), stud=rgb(178, 176, 170), soft=1.7, art=daggers)

INKS = [rgb(*q) for q in ((196, 52, 40), (222, 176, 60), (44, 84, 150), (232, 226, 214), (232, 226, 214), (58, 110, 128), (206, 104, 50))]


@lru_cache(None)
def splatter(seed, w=780, h=1040):
    """Flicked paint on one leg's pattern, a pixel to the millimetre."""
    rng = np.random.default_rng(seed)
    im = Image.new('RGBA', (w * 2, h * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for _ in range(330):
        x, y = rng.uniform(0, 2 * w), rng.triangular(40, 700, 2 * h)
        ink = tuple(int(255 * v * rng.uniform(.88, 1.05)) if v < .95 else 245 for v in INKS[rng.integers(len(INKS))]) + (255,)
        r, way = rng.lognormal(1.35, .62), rng.normal(1.57, .45)
        for k in range(rng.integers(1, 6)):                          # a flick: a drop and smaller ones after it
            q, px, py = r * .78 ** k, x + np.cos(way) * r * 2.6 * k + rng.normal(0, r * .5), y + np.sin(way) * r * 2.6 * k
            n = np.linspace(0, TAU, 14)
            e = q * (1 + rng.normal(0, .22, 14))
            long = rng.uniform(1, 2.1)
            u, v = np.cos(n) * e * long, np.sin(n) * e
            d.polygon([(px + a * np.cos(way) - b * np.sin(way), py + a * np.sin(way) + b * np.cos(way)) for a, b in zip(u, v)], fill=ink)
    a = np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255
    a[..., :3] *= a[..., 3:]
    return a


def painter(a, c, h):
    s, t, sd, leg, row, col = (a[k] for k in ('s', 't', 'sd', 'leg', 'row', 'col'))
    c = rubbed(a, c, rgb(134, 144, 150), .55)
    # carpenter's pocket and hammer loop on the outside of the legs
    ax = (col - 23) * .012
    p = np.minimum(np.minimum(ax + .078, .070 - ax), np.minimum((row - 26) * .012, (41 - row) * .012))
    loop = np.minimum(.010 - np.abs((row - 21.5) * .012), .075 - np.abs(ax))
    c, h = stitched(c, h, p, s + t, leg, (.0028, .0085), rgb(176, 138, 92))
    h = h + .0012 * leg * ramp(-.001, .001, p)
    c, h = stitched(c, h, loop, s + t, leg * (sd > 0), (.0025,), rgb(176, 138, 92))
    for side in (1, -1):
        on = leg * (sd * side > 0)
        pic = splatter(7 + side)
        at = [np.clip(s * 1000, 0, pic.shape[0] - 1), np.clip(t * 1000, 0, pic.shape[1] - 1)]
        rgba = np.stack([map_coordinates(pic[..., k], at, order=1) for k in range(4)], 1)
        k = rgba[:, 3] * on
        c = mix(c, rgba[:, :3] / np.maximum(rgba[:, 3:], .02), np.clip(k, 0, 1) * .93)
        h = h + .0003 * k
    return torn(a, c, h, ((-1, 39, 9.5, .078, .020), (-1, 42.5, 10, .050, .007), (1, 39.5, 9.5, .078, .020), (1, 36, 9, .048, .007)))


PAINTED = dict(     # M05
    name='painter-jeans', kind='jeans', cut=dict(girths=(.68, .65, .59, .56, .54, .53), slack=.06, seed=31, rows=78, cuff=0, bag=None, hem=.098, seat=.99),
    cloth=rgb(62, 75, 92), worn=rgb(116, 127, 138), thread=rgb(176, 138, 92), shade=(.40, .42, .48), stud=rgb(150, 132, 104), soft=1.7, art=painter)


def starred(a, c, h):
    c = rubbed(a, c, rgb(146, 162, 178), .55)
    for side, row, col in ((1, 19, 13), (1, 61, 10), (-1, 32, 11), (-1, 55, 13)):
        c, h = stones(c, h, patch(a, 'star', side, row, col, .135, .225), 1.4)
    return c, h


FLARES = dict(      # W04
    name='star-flares', kind='jeans', cut=dict(girths=(.60, .52, .42, .50, .70, .84), slack=.035, seed=23, rows=74, cuff=0, bag=None, hem=.098, seat=.965),
    cloth=rgb(64, 86, 116), worn=rgb(120, 142, 166), thread=rgb(176, 142, 100), shade=(.40, .43, .50), stud=rgb(180, 176, 168), soft=1.5, art=starred)

ROSE, PIPE = rgb(196, 118, 132), rgb(244, 236, 236)


def plush(P, c, open_):
    """Velour: brushed patches one way and the other, and pale where it turns to the light."""
    nap = noise(P, (.030, .050, .030), 3)
    return c * (1 + .07 * nap + .05 * noise(P, (.0012, .0020, .0012), 2) + .10 * ramp(.75, 1, open_))[:, None]


def velvet(a, c, h):
    s, t, row, col, sd, leg = (a[k] for k in ('s', 't', 'row', 'col', 'sd', 'leg'))
    c = plush(np.c_[s, t, sd], c, a['lift'])
    pipe = leg * ramp(.0032, .0025, np.abs(col - 23) * .012) * (row > 3.2)
    c, h = mix(c, tint(PIPE, 1 + 0 * s), pipe), h + .0014 * pipe
    u, v = (col - 8.5) * .012 / .085 + .5, (row - 14) * .012 / .060 + .5
    k = lay('dice', u, v, (leg > 0) & (sd > 0) & a['front'])[1]
    return mix(c, tint(PIPE, 1 + 0 * s), k), h + .0010 * k


TRACK = dict(       # W06
    name='rose-trackpants', waist='elastic', plain=True, cut=dict(girths=(.67, .65, .65, .69, .75, .80), slack=.04, seed=29, rows=77, cuff=0, bag=None, hem=.098, seat=.98),
    cloth=ROSE, worn=rgb(214, 142, 154), thread=rgb(176, 98, 112), shade=(.62, .42, .48), rough=.8, soft=2.4, art=velvet)


# ---- tees -----------------------------------------------------------------------------------------------------
def crew_tee(name, hung, tone, art, end, hem, shade, collar_at=.0175, faded=0.):
    def paint(R, N, a):
        x, y, z = R.T
        collar = a['E'] < collar_at
        knit, ribs = noise(R, (.0011, .0022, .0011), 2), rib(np.arctan2(x, z) * .078, .0030)
        edge = np.where(sleeve(R), (end - arm(R)[0]) * ARM, np.where(y < 1.1, y - hem, 1))
        seam = line(a['E'] - collar_at, .0010)
        st = np.clip(line(edge - .020, .0007) + line(edge - .0165, .0007), 0, 1) * ~collar
        k = np.where(collar, .93 + .05 * ribs, 1 + .03 * knit)
        if faded:                                                    # an acid wash: clouds, and pale along every edge
            cloud = noise(R, (.012, .018, .012), 3) + .7 * noise(R, (.003, .004, .003), 2)
            k = k * (1 + faded * (.55 * cloud + 1.3 * ramp(.012, .0, edge) + .9 * line(a['E'] - collar_at, .004)))
        c, h = tint(tone, k - .16 * st - .25 * seam), .00008 * knit + (.0004 * ribs + .0006) * collar - .0006 * seam - .0004 * st
        c = art(R, c, ~collar, knit)
        c, h = stitched(c, h, np.abs(x) - (.190 + .02 * np.clip((1.44 - y) / .2, -.3, 1)), y + z, (y > 1.27) & ~collar, ())
        return dict(color=c, height=h)
    p, mat = dressed(name, hung, paint, rough=.92, shade=shade)
    finish(name, [('Tee', p, mat)])


def printed(name, *at):
    def art(R, c, on, knit):
        col, k = across(R, name, *at)
        return mix(c, col * (1 + .05 * knit)[:, None], k * on * .97)
    return art


boxy = lambda name: lambda: tee_hang(name, DAGGER, body=.034, wear=.12, end=.56, hem=.905, arms=.030, close=.013, drop=.030)
dog_hang, car_hang = boxy('guard-dog-tee'), boxy('circuit-tee')
luck_hang = lambda: tee_hang('luck-tee', FLARES, body=.004, wear=.05, end=.27, hem=.915, arms=.004, close=.0055, drop=.014, tuck=True)

guard_dog = lambda: crew_tee('guard-dog-tee', dog_hang(), rgb(54, 53, 54), printed('dog', -.180, .180, 1.445, .985), .56, .905, (.42, .41, .42), faded=.30)   # M02
circuit = lambda: crew_tee('circuit-tee', car_hang(), rgb(223, 213, 198), printed('car', -.178, .178, 1.420, 1.120), .56, .905, (.62, .56, .52))                 # M03
luck = lambda: crew_tee('luck-tee', luck_hang(), rgb(236, 233, 233), printed('luck', -.118, .118, 1.415, 1.165), .27, .915, (.66, .62, .64), .0125)              # W02


# ---- pullover hoodie (M01) ------------------------------------------------------------------------------------
YARD = Cut('yard-hoodie', end=.99, cuff=.060, body=.036, arms=.022, blouse=.075, push=.075, under=lambda: standoff(car_hang()[2]))
HEATHER, SEAM = rgb(126, 123, 120), rgb(150, 147, 143)


def fleece(cut, tone, seam, art=None, nap=1.):
    """A pullover in this colour. art(R, a, colour, height, trunk, arm) prints on it.
    nap: how much its yarns show; pale cloth needs little, and less makes a smaller file."""
    def paint(R, N, a):
        x, y, z = R.T
        A, H = sleeve(R) & (a['K'] < .5), a['K'] > .5
        T = ~A & ~H
        rb, ribs = ribbing(R, a, cut)
        fuzz, fleck = noise(R, .0012, 2), noise(R, (.0010, .0035, .0010), 2)
        c = mix(tint(tone, 1 + nap * (.05 * fuzz + .05 * fleck) + .04 * noise(R, (.07, .10, .07), 2)), tint(tone, .74 + .32 * ribs), rb)
        h = .00012 * fuzz * (1 - rb) + .0011 * ribs * rb
        ax = np.abs(x)
        d = np.minimum(np.minimum(np.where(y > 1.09, .105 + (1.175 - y) * .45, .143) - ax, 1.175 - y), y - .998)
        F = T * (z > .02)
        h = h + .0035 * F * ramp(-.001, .004, d)
        c, h = stitched(c, h, d, x + y, F, (.0028, .0085), seam)
        c, h = seams(c, h, R, a, cut, seam)
        if art:
            c, h = art(R, a, c, h, T, A)
        return dict(color=c, height=h)
    return paint


def yard_hoodie():
    h = YARD.hang()
    p, mat = dressed('yard-hoodie', h, fleece(YARD, HEATHER, SEAM), rough=.95, shade=(.50, .49, .49))
    finish('yard-hoodie', [('Pullover', p, mat), *cords('yard', h[2], h[1].K, .036, rgb(150, 147, 143), rgb(150, 148, 145))])


# ---- crystal thorn hoodie (W01) -------------------------------------------------------------------------------
THORN = Cut('thorn-hoodie', end=.99, cuff=.060, body=.030, arms=.026, blouse=.060, push=.130, up=.085,
            front=([1.0, 1.15, 1.30, 1.50], [.010, .012, .022, .050]), under=lambda: standoff(luck_hang()[2]))


def thorn_paint(R, N, a):
    x, y, z = R.T
    t, turn, _ = arm(R)
    A, H = sleeve(R) & (a['K'] < .5), a['K'] > .5
    T, coal, seam = ~A & ~H, rgb(32, 31, 33), rgb(60, 59, 62)
    rb, ribs = ribbing(R, a, THORN)
    fuzz = noise(R, .0012, 2)
    c = mix(tint(coal, 1 + .09 * fuzz + .08 * noise(R, (.07, .10, .07), 2)), tint(coal, .72 + .42 * ribs), rb)
    h = .00012 * fuzz * (1 - rb) + .0011 * ribs * rb
    d, F = THORN.zip(R), T * (z > .02)
    ax = np.abs(x)
    pocket = np.minimum(np.minimum(np.where(y > 1.13, .098 + (1.205 - y) * .50, .135) - ax, 1.205 - y), y - 1.080)
    h = h + .0030 * F * ramp(-.001, .004, pocket)
    c, h = stitched(c, h, pocket, x + y, F * (d > .012), (.0028, .0085), seam)
    c, h = seams(c, h, R, a, THORN, seam)
    zone = T * (z > 0) * (y < 1.52)
    c, h = zipper(c, h, d, y, zone, STEEL, rgb(30, 30, 31))
    c, h = stitched(c, h, d - .0115, y, zone, (.0030,), seam)
    c, h = stones(c, h, lay('thorn-chest', (ax - .030) / .165, (1.440 - y) / .165, (z > 0) & T))
    # down the front of each sleeve
    c, h = stones(c, h, lay('thorn-sleeve', (.200 - turn) * TAU * .066 / .115 + .5, (t - .30) / .62, A))
    return dict(color=c, height=h)


def thorn_hoodie():
    t, h = luck_hang(), THORN.hang()
    p, mat = dressed('thorn-hoodie', h, thorn_paint, [(t[2], t[1].T)], rough=.92, shade=(.45, .45, .47))
    finish('thorn-hoodie', [('ZipHoodie', p, mat), *cords('thorn', h[2], h[1].K, .055, rgb(24, 24, 25), STEEL)])


# ---- varsity (M09) --------------------------------------------------------------------------------------------
VARSITY = Cut('varsity-jacket', end=.985, cuff=.070, hood=False, body=.030, arms=.024, blouse=.065, push=.050, clear=.014, tall=.040,
              front=([.93, 1.10, 1.35, 1.47, 1.55], [.052, .058, .060, .056, .052]), under=lambda: standoff(car_hang()[2]))
WOOL_SHADE = (.46, .38, .36)
WINE, CREAM = rgb(76, 24, 33), rgb(218, 207, 186)


def striped(c, d, on, thick=.0032, rows=(-.0085, .0085)):
    """Two knitted cream stripes either side of the middle of a band."""
    k = sum(ramp(thick, thick - .0008, np.abs(d - r)) for r in rows) * on
    return mix(c, tint(CREAM, .96 + 0 * d), np.clip(k, 0, 1))


def varsity_paint(wool_=WINE, patch_=('varsity-y', .084, .164, 1.400, 1.294)):
    def paint(R, N, a):
        x, y, z = R.T
        t, turn, _ = arm(R)
        collar = a['K'] > .5
        A = sleeve(R) & ~collar
        T = ~A & ~collar
        rb, ribs = ribbing(R, a, VARSITY)
        wool, hide = noise(R, (.0016, .0016, .0016), 2), noise(R, (.0045, .0045, .0045), 3)
        hole = np.abs(x) - (.196 + .02 * np.clip((1.44 - y) / .2, -.3, 1))
        arms = np.where(y > 1.27, ramp(-.0003, .0003, hole), np.maximum(A, np.abs(x) > .222)) * ~collar
        c = mix(tint(wool_, 1 + .13 * wool), tint(CREAM, 1 + .035 * hide - .05 * ramp(.3, 1.2, np.abs(hide))), arms)
        c = mix(c, tint(wool_ * .92, .72 + .40 * ribs), rb)
        h = (.00016 * wool * (1 - arms) + .00022 * hide * arms) * (1 - rb) + .0011 * ribs * rb
        c = striped(c, np.where(A, (t - VARSITY.end + VARSITY.cuff / 2) * ARM, y - .960), rb, rows=(-.0075, .0075))
        c, h = seams(c, h, R, a, VARSITY, None)
        F, d = T * (z > 0) * (y < 1.54), VARSITY.zip(R)
        c, h = stitched(c, h, d - .026, y, F * (y > .987), (), None)              # the snap band
        snap = np.hypot(d - .013, (y - .957) % .088 - .044)
        snap = np.where((d < .03) & (y < 1.47), snap, 1)
        on = F * ramp(.0078, .0070, snap)
        c = mix(c, tint(STEEL * .92, 1.05 - .35 * line(snap - .0052, .0008)), on)
        h = h + .0022 * on
        c, h = welt(c, h, R, T * (z > 0), tint(CREAM, 1 + .03 * hide), at=.140, y0=1.080, wide=.0065)
        col, k = across(R, *patch_, T)
        c, h = mix(c, col, k), h + .0018 * k
        if collar.any():
            c = mix(c, tint(wool_ * .92, .72 + .40 * rib(x, .0044)), collar * 1.)
            c = striped(c, y - .020, collar, rows=(-.0065, .0065))
        # pale leather stays pale in its folds, where wool goes dark
        s = (ramp(1.0, .20, a['open']) ** .8)[:, None]
        c = np.where((arms * (1 - rb) > .5)[:, None], c * (1 - s + s * .92) / (1 - s + s * np.array(WOOL_SHADE)), c)
        return dict(color=c, height=h)
    return paint


def varsity():
    t = car_hang()
    p, mat = dressed('varsity-jacket', VARSITY.hang(), varsity_paint(), [(t[2], t[1].T)], rough=.78, shade=WOOL_SHADE)
    finish('varsity-jacket', [('Varsity', p, mat)])


# ---- velour track jacket (W09) --------------------------------------------------------------------------------
VELOUR = Cut('rose-trackjacket', end=.985, cuff=.060, hood=False, body=.012, arms=.022, blouse=.030, push=.100, clear=.010, up=.100, tall=.046,
             front=([1.0, 1.15, 1.28, 1.42, 1.55], [.004, .005, .010, .040, .056]), under=lambda: standoff(luck_hang()[2]))


def velour_paint(R, N, a):
    x, y, z = R.T
    t, turn, _ = arm(R)
    collar = a['K'] > .5
    A = sleeve(R) & ~collar
    T = ~A & ~collar
    rb, ribs = ribbing(R, a, VELOUR)
    c = plush(R, tint(ROSE, 1 + 0 * x), a['open'])
    c = mix(c, tint(ROSE * .95, .84 + .20 * ribs), rb)
    h = .0008 * ribs * rb
    # piping: down the outside of the sleeve, and from the neck to under the arm the way a raglan is sewn
    top = T & (y > 1.40)
    outside = np.where(A, np.abs(turn - .02) * TAU * .060, np.where(top, np.abs(z + .004), 1)) + 1 * ((np.abs(x) < .085) & ~A)
    raglan = np.abs(np.abs(x) - np.interp(y, [1.26, 1.36, 1.44, 1.50, 1.53], [.196, .170, .135, .100, .080])) * .85
    d = np.minimum(np.where(rb > .5, 1, outside), np.where((y > 1.265) & ~collar, raglan, 1))
    pipe = ramp(.0030, .0023, d)
    c, h = mix(c, tint(PIPE, 1 + 0 * x), pipe), h + .0014 * pipe
    c, h = stitched(c, h, np.where(A, (VELOUR.end - VELOUR.cuff - t) * ARM, y - 1.087), np.where(A, turn * .3, x + z), A | T, (.003,), rgb(176, 98, 112))
    F = T * (z > 0) * (y < 1.55)
    c, h = zipper(c, h, VELOUR.zip(R), y, F, STEEL, rgb(206, 140, 152))
    k = across(R, 'dice', .070, .152, 1.375, 1.317, T)[1]
    c, h = mix(c, tint(PIPE, 1 + 0 * x), k), h + .0010 * k
    if collar.any():
        end = np.abs(R[collar, 0]).max()
        c = mix(c, tint(STEEL, .8 + .3 * ramp(-.2, .2, np.sin(y * TAU / .0036))), collar * ramp(.0046, .0038, end - np.abs(x)))
        c, h = stitched(c, h, np.where(collar, y - .009, 1), x, collar, (.003,), rgb(176, 98, 112))
    return dict(color=c, height=h)


def track_jacket():
    t = luck_hang()
    p, mat = dressed('rose-trackjacket', VELOUR.hang(), velour_paint, [(t[2], t[1].T)], rough=.8, shade=(.62, .42, .48))
    finish('rose-trackjacket', [('TrackJacket', p, mat)])


PIECES = {p['name']: (lambda p=p: build(p)) for p in (DAGGER, PAINTED, FLARES, TRACK)}
PIECES |= {'guard-dog-tee': guard_dog, 'circuit-tee': circuit, 'luck-tee': luck, 'yard-hoodie': yard_hoodie, 'thorn-hoodie': thorn_hoodie,
           'varsity-jacket': varsity, 'rose-trackjacket': track_jacket}
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name]()

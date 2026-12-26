"""Drop 02: the clothes Vesper drew (Hood-Hero-Lab art/wardrobe/drop-02, 2026-12-26), cut and draped.

    python3 drop02.py [piece ...]     (no name builds all; one or two minutes each; the sneakers are here too)

The numbers in brackets are Vesper's own. Whatever Drop 01 already knows how to sew comes from drop01.py.
"""
import sys
import numpy as np
from cloth import Mesh, noise, ramp
from drop01 import CREAM, STEEL, VARSITY, boxy, car_hang, crew_tee, fleece, printed, rubbed, varsity_paint
from drop01_shoes import along, chunky, cup, low_guard, panels, wave, web
from jackets import ARM, Cut, cords, ribbing, seams, sleeve, standoff, stitched, zipper
from outfits import sneakers, torn
from pieces import arm, finish, line, mix, rgb, tint
from prints import lay
from tops import dressed
from trousers import build

TAU = 2 * np.pi
COAL, SEAM = rgb(33, 32, 34), rgb(62, 61, 64)


# ---- trousers -------------------------------------------------------------------------------------------------
WHITE_PIPE = rgb(226, 224, 218)


def patch_pocket(a, c, h, box, flap=4.6, thread=SEAM, proud=.0030):
    """A second pocket low on the leg, sewn on flat with its own flap. Returns the distance inside it too."""
    s, t, row, col, leg = (a[k] for k in ('s', 't', 'row', 'col', 'leg'))
    r0, r1, c0, c1 = box
    d = np.minimum(np.minimum(col - c0, c1 - col), np.minimum(row - r0, r1 - row)) * .012
    f = np.minimum(np.minimum(col - c0 + .5, c1 + .5 - col), np.minimum(row - r0, r0 + flap - row)) * .012
    h = h + leg * (proud * ramp(-.001, .003, d) + .0022 * ramp(-.0008, .0014, f))
    c, h = stitched(c, h, d, s + t, leg * (f < -.001), (.0028, .0085), thread)
    c, h = stitched(c, h, f, s + t, leg, (.0028, .0085), thread)
    c = c * (1 - .45 * leg * line(f + .0022, .0022) * (d > 0))[:, None]        # what the flap throws on the pocket
    pleat = np.abs(col - (c0 + c1) / 2) * .012
    c, h = stitched(c, h, pleat, s, leg * (d > .003) * (f < -.004), ())
    snap = np.hypot((col - (c0 + c1) / 2) * .012, (row - r0 - flap + 1.5) * .012)
    on = leg * ramp(.0068, .0062, snap)
    return mix(c, tint(STEEL, 1 - .3 * line(snap - .0045, .001)), on), h + .0014 * on, d, f


def piping(a, c, h):
    row, col, leg, bag = (a[k] for k in ('row', 'col', 'leg', 'bag'))
    c = rubbed(a, c, rgb(74, 73, 74), .30)
    c, h, d, f = patch_pocket(a, c, h, LOW)
    r0, r1, c0, c1 = PIPED['cut']['bag']
    e = np.where(bag, np.minimum(np.minimum(col - c0, c1 - col), r1 - row) * .012, 1)
    cord = leg * (row > 3.2) * np.maximum(ramp(.0024, .0016, np.abs(d)) * (f < -.0015), ramp(.0024, .0016, np.abs(f)))
    cord = np.maximum(cord, bag * ramp(.0052, .0044, e))
    cord = np.maximum(cord, a['flap'] * ramp(.0052, .0044, a['edge']))
    return mix(c, tint(WHITE_PIPE, 1 + 0 * row), cord), h + .0013 * cord


LOW = (43, 56, 14, 29)
PIPED = dict(       # M15
    name='piped-cargos', kind='jeans', cut=dict(girths=(.70, .68, .64, .61, .59, .57), slack=.07, seed=41, rows=80, cuff=0, bag=(21, 37, 13, 30), hem=.098, seat=1.), clear=.015,
    cloth=rgb(36, 35, 37), worn=rgb(62, 61, 62), thread=rgb(80, 78, 78), shade=(.36, .35, .37), stud=rgb(196, 194, 188), soft=1.6, art=piping)

STACKED = dict(     # M16
    name='stacked-jeans', kind='jeans', cut=dict(girths=(.585, .51, .43, .405, .40, .40), slack=.05, seed=43, rows=84, cuff=0, bag=None, hem=.100, seat=.965), clear=.014,
    cloth=rgb(34, 33, 35), worn=rgb(62, 61, 62), thread=rgb(74, 72, 72), shade=(.36, .35, .37), stud=rgb(196, 194, 188), soft=1.5,
    art=lambda a, c, h: (rubbed(a, c, rgb(76, 75, 77), .34), h))


def ash(a, c, h):
    """Brown and black acid wash, worn to tan round the tears."""
    s, t, sd, row, col, leg = (a[k] for k in ('s', 't', 'sd', 'row', 'col', 'leg'))
    q = np.c_[s, t, sd]
    c = rubbed(a, c, rgb(158, 134, 106), .74, 27, 41)
    cloud = noise(q, (.050, .035, 1), 3) + .5 * noise(q, (.010, .008, 1), 2)
    c = mix(c, tint(rgb(128, 106, 84), 1 + 0 * s), leg * np.clip(.30 * cloud, 0, .5))
    return torn(a, c, h, (
        (-1, 17.5, 12.5, .026, .011), (-1, 23, 13, .034, .012), (-1, 28.5, 12, .050, .013), (-1, 37, 10.5, .078, .026), (-1, 45, 11.5, .050, .015),
        (1, 16.5, 12.5, .030, .012), (1, 25.5, 11.5, .056, .018), (1, 31.5, 12.5, .042, .012), (1, 39, 10.5, .078, .026)), rgb(206, 182, 148), .30, 1.7)


ASH = dict(         # M17
    name='ash-jeans', kind='jeans', cut=dict(girths=(.63, .58, .51, .485, .48, .48), slack=.055, seed=47, rows=82, cuff=0, bag=None, hem=.099, seat=.975), clear=.020,
    cloth=rgb(48, 43, 40), worn=rgb(116, 98, 80), thread=rgb(150, 122, 90), shade=(.38, .35, .33), stud=rgb(196, 190, 178), soft=1.6, art=ash)


def ladder(a, c, h):
    c = rubbed(a, c, rgb(188, 202, 214), .62)
    return torn(a, c, h, (
        (-1, 14.5, 13.5, .026, .011), (-1, 19, 12.5, .042, .013), (-1, 24.5, 12.5, .048, .015), (-1, 31, 12, .054, .014), (-1, 39.5, 10.5, .076, .021),
        (1, 15.5, 13.5, .028, .010), (1, 21.5, 12, .050, .012), (1, 27.5, 11.5, .060, .016), (1, 33, 12, .054, .012), (1, 39.5, 10.5, .074, .022)), rgb(236, 232, 224), .06, 1.7)


LADDER = dict(      # M18
    name='ladder-jeans', kind='jeans', cut=dict(girths=(.63, .58, .50, .475, .47, .47), slack=.055, seed=53, rows=82, cuff=0, bag=None, hem=.099, seat=.975), clear=.014,
    cloth=rgb(104, 134, 164), worn=rgb(160, 182, 202), thread=rgb(196, 176, 142), shade=(.46, .52, .60), stud=rgb(186, 178, 160), soft=1.6, art=ladder)


def stone(a, c, h):
    """Curved panels sewn on the front of the hips."""
    s, t, row, col, leg = (a[k] for k in ('s', 't', 'row', 'col', 'leg'))
    u, v = (col - 14) * .012, (row - 11) * .012
    d = np.where(v < 0, .092 - np.abs(u), .092 - np.hypot(u, v * 1.15))
    c, h = stitched(c, h, d, s + t, leg * a['front'] * (row > 3.2), (.0028, .0085), rgb(150, 132, 108))
    cloud = noise(np.c_[s, t, a['sd']], (.060, .045, 1), 3)
    return c * (1 + .05 * cloud)[:, None], h


STONE = dict(       # M19
    name='stone-cargos', cut=dict(girths=(.74, .74, .71, .68, .64, .60), slack=.075, seed=59, rows=81, cuff=0, bag=(23, 40, 13, 31), hem=.098, seat=1.02), clear=.014,
    cloth=rgb(176, 158, 134), worn=rgb(200, 184, 162), thread=rgb(140, 122, 98), shade=(.60, .52, .44), stud=rgb(96, 84, 70), soft=1.7, art=stone)


# ---- tee (M10) ------------------------------------------------------------------------------------------------
yard_hang = boxy('yard-angel-tee')
yard_angel = lambda: crew_tee('yard-angel-tee', yard_hang(), rgb(50, 49, 50), printed('yard', -.168, .168, 1.452, .946), .56, .905, (.42, .41, .42), faded=.30)


# ---- pullovers (M12, M14) -------------------------------------------------------------------------------------
DUSK = Cut('dusk-hoodie', end=.99, cuff=.060, body=.042, arms=.028, cell=.0140, blouse=.045, push=.080, under=lambda: standoff(car_hang()[2]))
RISE = Cut('uprising-hoodie', end=.99, cuff=.060, body=.044, arms=.026, cell=.0140, blouse=.050, push=.085, under=lambda: standoff(car_hang()[2]))
SAND = rgb(204, 184, 154)


def dusk_art(R, a, c, h, T, A):
    x, y, z = R.T
    t, turn, _ = arm(R)
    front = T & (z > 0)
    for look in (lay('dusk', x / .262 + .5, (1.428 - y) / .137, front), lay('sun', x / .272 + .5, (1.352 - y) / .190, front),
                 lay('flame', (.085 - turn) * TAU * .066 / .100 + .5, (t - .24) / .62, A & (x > 0))):
        c = mix(c, look[0], look[1] * .95)
    return c, h


def uprising_art(R, a, c, h, T, A):
    x, y, z = R.T
    col, k = lay('uprising', .5 - x / .300, (1.352 - y) / .350, T & (z < 0))
    return mix(c, col, k * .97), h


def pullover(cut, tone, seam, art, shade, cord, tips, nap=1.):
    h = cut.hang()
    p, mat = dressed(cut.name, h, fleece(cut, tone, seam, art, nap), rough=.95, shade=shade)
    finish(cut.name, [('Pullover', p, mat), *cords(cut.name, h[2], h[1].K, .036, cord, tips)])


dusk = lambda: pullover(DUSK, SAND, rgb(168, 146, 114), dusk_art, (.66, .56, .46), SAND * .94, rgb(176, 160, 134), .0)
uprising = lambda: pullover(RISE, COAL, SEAM, uprising_art, (.45, .45, .47), rgb(22, 22, 23), rgb(60, 60, 62))


# ---- letterman jacket (M13) -----------------------------------------------------------------------------------
LETTER = Cut('letterman-jacket', end=VARSITY.end, cuff=VARSITY.cuff, hood=False, body=.032, arms=.024, blouse=.024, push=.030, clear=.014, tall=.040, wide=.05,
             front=VARSITY.front, under=lambda: standoff(car_hang()[2]))


def letterman():
    t = car_hang()
    p, mat = dressed('letterman-jacket', LETTER.hang(), varsity_paint(rgb(33, 32, 34), ('varsity-b', .076, .172, 1.408, 1.281)), [(t[2], t[1].T)], rough=.78, shade=(.46, .38, .36))
    finish('letterman-jacket', [('Varsity', p, mat)])


# ---- puffer (M11) ---------------------------------------------------------------------------------------------
PUFF = Cut('gloss-puffer', end=.985, cuff=.050, body=.044, arms=.034, blouse=.012, push=.012, clear=.016, cell=.0143, wide=.03,
           front=([.93, 1.10, 1.34, 1.42, 1.50], [.002, .002, .003, .018, .050]), under=lambda: standoff(car_hang()[2]))
SHELL, ZIP = rgb(29, 30, 37), rgb(192, 190, 182)     # a cool black and a warm steel, so a dye can tell them apart
TUBE, SLEEVE = .083, .155                      # height of a quilted tube on the body, and on the arm as a share of its length


def quilt(R, K):
    """(how far across a tube 0..1, how much it is quilted) of a place in the cut."""
    t, A, H = arm(R)[0], sleeve(R) & (K < .5), K > .5
    q = np.where(A, (PUFF.end - PUFF.cuff - t) / SLEEVE, (R[:, 1] - .987) / TUBE)
    on = np.where(A, ramp(.0, .06, PUFF.end - PUFF.cuff - t), ramp(.985, .990, R[:, 1])) * ~H
    return q - np.floor(q), on


def stuffed(hung):
    """Down in the tubes: every one is pushed out round, and pulled in where it is stitched."""
    m, fine, X = hung
    g = Mesh(fine.T, P=X.copy(), N=X * 0)
    g.relax(14, .5, hold=fine.rim() * 1.)              # down fills out the small folds
    X = g.P
    g.smooth_normals()
    if (g.N * fine.N).sum(1).mean() < 0:
        g.a['N'] *= -1
    R, K = fine.R, np.round(fine.K)
    q, on = quilt(R, K)
    A = sleeve(R) & (K < .5)
    pit = ramp(.13, .18, np.abs(R[:, 0])) * ramp(1.42, 1.34, R[:, 1]) * ramp(1.05, 1.15, R[:, 1])
    fade = np.where(A, 1 - .55 * ramp(.30, .10, arm(R)[0]) * ramp(.05, .25, np.abs(arm(R)[1])), 1 - .75 * pit)
    zipped = np.where((R[:, 2] > 0) & ~A & (K < .5), ramp(.004, .035, PUFF.zip(R)), 1)
    full = np.sqrt(np.clip(1 - (2 * q - 1) ** 2, 0, 1)) * (1 + .22 * noise(R, (.055, .20, .055), 2))
    lump = .0050 * noise(R + 5, (.045, .040, .045), 2) * (K > .5)
    return m, fine, X + g.N * (np.where(A, .014, .019) * full * on * fade * zipped + lump)[:, None]


def puffer_paint(R, N, a):
    x, y, z = R.T
    K = a['K']
    A, H = sleeve(R) & (K < .5), K > .5
    T = ~A & ~H
    t, turn, _ = arm(R)
    q, on = quilt(R, K)
    edge = np.minimum(q, 1 - q) * np.where(A, SLEEVE * ARM, TUBE)
    rb, ribs = ribbing(R, a, PUFF)
    round_ = np.where(A, turn * .42, np.where(z > 0, x, .5 - x))
    # the shell gathers along every seam: short creases across it that die out over the tube
    pull = noise(np.c_[round_, edge * .22, np.floor(q * 0) + A], (.0085, .012, 1), 3)
    c = tint(SHELL, 1 + .05 * noise(R, (.05, .05, .05), 2) - .20 * rb * (1 - ribs))
    h = on * (.0026 * pull * ramp(.040, .004, edge) + .0007 * noise(R, (.012, .020, .012), 2)) + .0022 * ribs * rb
    h = h + H * .0016 * noise(R, (.014, .022, .014), 2)
    seam = line(edge, .0013) * on
    c, h = c * (1 - .45 * seam)[:, None], h - .0012 * seam
    zone, d = T * (z > 0) * (y < 1.50), PUFF.zip(R)
    c, h = zipper(c, h, d, y, zone, ZIP, rgb(22, 21, 19))
    # a steel zip on each side pocket, a little slanted
    px, py = np.abs(x) - (.128 + (1.115 - y) * .16), np.abs(y - 1.085)
    F = T * (z > 0) * (py < .078)
    c = mix(c, tint(rgb(22, 21, 19), 1 + 0 * x), F * ramp(.0078, .0070, np.abs(px)))
    tooth = F * ramp(.0036, .0030, np.abs(px))
    c = mix(c, tint(ZIP, .80 + .25 * (np.sin(y * TAU / .0034) > 0)), tooth)
    tab = T * (z > 0) * ramp(.0050, .0044, np.abs(px)) * ramp(.012, .0114, np.abs(y - 1.150))
    c = mix(c, tint(ZIP, 1.05 + 0 * x), tab)
    return dict(color=c, height=h + .0012 * tooth + .0020 * tab)


def puffer():
    t, h = car_hang(), stuffed(PUFF.hang())
    p, mat = dressed('gloss-puffer', h, puffer_paint, [(t[2], t[1].T)], rough=.30, shade=(.42, .42, .45))
    finish('gloss-puffer', [('Puffer', p, mat), *cords('puffer', h[2], h[1].K, .052, rgb(24, 24, 25), STEEL)])


# ---- sneakers -------------------------------------------------------------------------------------------------
INK, BONE, CLAY = rgb(33, 32, 33), rgb(226, 217, 202), rgb(186, 156, 122)
SNOW = (rgb(231, 230, 229), rgb(236, 235, 233), rgb(238, 237, 235), rgb(243, 242, 240), rgb(230, 229, 227))


# Each panel is how far inside it a point is, in metres: a full turn round the shoe is about .55, from sole to eyelets .06 to .11
def strap(u, t, a):
    """From the eyelets down to the sole."""
    return np.minimum((.030 - np.abs(a - .225 - .05 * (t - .7))) * .5, (.80 - t) * .07)


def stay(u, t, a):
    """Round the eyelets."""
    return np.minimum((t - (.70 + .08 * ramp(.10, .02, a))) * .07, (.262 - a) * .5)


def heel(u, t, a):
    return np.where(a > .33, np.minimum((a - .405 - .03 * np.sin(t * 2.6)) * .5, (.92 - t) * .07), -1)


def low_heel(u, t, a):
    """The counter of a high-top: the lower half of the heel, sloping down to the front."""
    return np.where(a > .28, np.minimum((a - .345 - .10 * np.clip(.5 - t, 0, 1)) * .5, (.50 - t) * .11), -1)


def ankle(u, t, a):
    """The band round the ankle, over the counter."""
    return np.where(a > .22, np.minimum(np.minimum(t - .64 - .30 * (a - .25), .93 - t) * .11, (a - .238) * .5), -1)


def slash(u, t, a):
    """A long panel from the back of the ankle down to the middle of the sole."""
    return np.where(a > .2, web(u, t * 1.7, [(.02, .98, .24, .78, .008, .010), (.24, .78, .40, .10, .010, .013)]), -1)


def either(*parts):
    return lambda u, t, a: np.maximum.reduce([p(u, t, a) for p in parts])


def rubber(tread=None, foxing=None, top=.0352, waves=False):
    """The wall of a plain sole: a stitched top edge and, if given, a tread in another colour, a line round it, or moulded waves."""
    def art(P, f, t, c, h):
        if tread is not None:
            low = ramp(.0112, .0106, t)
            c = mix(c, tint(tread, 1 - .35 * (np.sin(f * TAU * 34) > .75)), low)
            h = h - .0008 * low * (np.sin(f * TAU * 34) > .75)
        stitch = line(t - top, .0009) * (np.sin(f * TAU * 170) > -.2)
        groove = line(t - .0118, .0010) + (line(t - .025, .0008) if foxing else 0)
        if waves:                                                    # a line that steps up and down along the side, and a tread
            u = along(P)
            groove = groove + line(t - np.interp(u, [0, .12, .22, .34, .46, .60, .72, 1], [.030, .030, .038, .026, .022, .029, .021, .021]), .0011) \
                + line(t - np.interp(u, [0, .30, .42, .56, 1], [.020, .020, .013, .018, .016]), .0010) + .7 * ramp(.0095, .0085, t) * (np.sin(f * TAU * 44) > .8)
        return c * (1 - .16 * stitch - .22 * np.clip(groove, 0, 1))[:, None], h - .0010 * groove - .0004 * stitch
    return art


def window(P, f, t, c, h):
    """The slanted pale panel let into the side of the skate shoe."""
    u = along(P)
    d = np.minimum(np.minimum(u - .33 - .12 * (1 - t), .64 + .04 * t - u) * .275, np.minimum(t - .24 - .5 * np.clip(.46 - u, 0, 1), .72 - t) * .062)
    on = ramp(-.0003, .0003, d) * (np.abs(f - .5) > .16)
    c = mix(c, tint(BONE, 1 + .04 * noise(P, (.003, .003, .003), 2)), on)
    return c * (1 - .45 * line(d + .0006, .0008))[:, None], h - .0010 * on


NIGHT = rgb(36, 35, 36)
SEWN = (.013, .026, .0045)
HIGH = dict(proud=.0020, rows=24, high=True)
SHOES = {
    'mono-highs': lambda n: sneakers(          # M20
        n, (INK, BONE, BONE, INK, rgb(30, 29, 30)), warm=(.45, .45, .47), over=panels(low_guard, either(stay, strap), low_heel, ankle),
        blocks=(INK, INK, INK, INK, BONE), make=HIGH, wall_art=rubber(rgb(28, 27, 28), top=.0315), holes=(.175, 8), sewn=SEWN),
    'white-lows': lambda n: sneakers(          # M21
        n, SNOW, warm=(.60, .59, .60), over=panels(low_guard, stay, strap, heel), make=dict(sole=cup, proud=.0020, rows=19), wall_art=rubber(), sewn=SEWN, edge=.20),
    'sand-highs': lambda n: sneakers(          # M22
        n, (CLAY, BONE, BONE, INK, INK), warm=(.62, .50, .40), over=panels(either(low_guard, low_heel), either(stay, strap), ankle, slash),
        blocks=(CLAY, CLAY, CLAY, INK, BONE), make=HIGH, wall_art=rubber(rgb(28, 27, 28), top=.0315), holes=(.175, 8), sewn=SEWN),
    'white-courts': lambda n: sneakers(        # M23
        n, SNOW, warm=(.60, .59, .60), over=panels(low_guard, stay, wave(.10), heel),
        make=dict(nf=112, rows=20, proud=.0026, sole=chunky((.050, .048, .043, .038, .036, .041), (.004, .006, .004, .006, .006, .004), step=.090, deep=.0015, arch_=0, tread=0)),
        wall_art=rubber(waves=True), sewn=SEWN, edge=.20),
    'skate-lows': lambda n: sneakers(          # M24
        n, (NIGHT, NIGHT, BONE, BONE, BONE), warm=(.45, .45, .47), over=panels(low_guard, stay, strap, heel), blocks=(NIGHT,) * 5, art=window,
        make=dict(proud=.0012, rows=19), wall_art=rubber(foxing=True, top=.0315), sewn=SEWN),
}

PIECES = {p['name']: (lambda _, p=p: build(p)) for p in (PIPED, STACKED, ASH, LADDER, STONE)}
PIECES |= {'yard-angel-tee': lambda _: yard_angel(), 'gloss-puffer': lambda _: puffer(), 'dusk-hoodie': lambda _: dusk(),
           'letterman-jacket': lambda _: letterman(), 'uprising-hoodie': lambda _: uprising(), **SHOES}
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name](name)

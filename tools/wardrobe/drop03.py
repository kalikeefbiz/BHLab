"""Drop 03: the clothes Vesper drew for the people of the city (Hood-Hero-Lab art/wardrobe/drop-03, 2026-12-30), cut and draped.

    python3 drop03.py [piece ...]     (no name builds all; one or two minutes each)

The numbers in brackets are Vesper's own. What Drops 01 and 02 already know how to sew comes from there. The sweatpants, both
track sets, the jersey and the zip hoodie are made to be dyed, pale colours too: their own colour is kept off black.
"""
import sys
import numpy as np
from scipy.spatial import cKDTree
import drop01_bare
import shoe
from cloth import Mesh, join, near, noise, outward, ramp, unit
from drop01 import STEEL, across, crew_tee, fleece, luck_hang, plush, printed, rubbed
from drop01_bare import legs
from drop01_shoes import along, both, chunky, low_guard, panels, pods, pull, toe_cap, wave, web
from drop02 import DUSK, HIGH, SEWN, ankle, either, heel, low_heel, patch_pocket, rubber, stay, strap, yard_hang
from jackets import ARM, Cut, cords, crew, even_neck, ribbing, seams, sleeve, standoff, stitched, tee_hang, zipper
from outfits import sneakers
from pieces import SKIN, arm, armhole, finish, line, mix, painted, rgb, rib, slim_neck, tint
from police import add, button, fold_collar
from prints import lay
from shade import openness
from tops import dressed, hang, sew, shell
from trousers import blend, build, grid_faces

TAU = 2 * np.pi
CREAM, WHITE = rgb(222, 208, 184), rgb(232, 230, 226)
M = .012                                     # a row or a column of a trouser leg, in metres


# ---- trousers -------------------------------------------------------------------------------------------------
def sewn_patch(a, c, h, d, on, thread, proud=.0012):
    """A flat patch sewn on where d > 0, two rows of stitches inside its edge."""
    c, h = stitched(c, h + on * proud * ramp(-.0006, .0010, d), d, a['s'] + a['t'], on, (.0028, .0085), thread)
    return c, h


def back_pocket(a, c, h, thread, col=34.5, row=14, w=.064, tall=.070):
    u, v = (a['col'] - col) * M, (a['row'] - row) * M
    d = np.minimum(np.minimum(w - np.abs(u), v + tall), tall - np.maximum(v, 0) - .35 * np.maximum(np.abs(u) - w * .55, 0) * (v > 0))
    return sewn_patch(a, c, h, d, a['leg'] * a['back'], thread)


def drawstring(a, c, h, tone, tip, long=15):
    """The two ends of a cord, hanging down the middle of the front: one lies on each leg."""
    row, t, sd = a['row'], a['t'], a['sd']
    way = .0085 + .0045 * np.sin(row * .34 + sd * .8) + .0006 * row
    d = np.abs(t - way)
    end = long + 1.6 * (sd > 0)
    on = (a['leg'] > 0) * (row > .8) * (row < end)
    k = on * ramp(.0031, .0024, d)
    shade = 1 - .35 * a['leg'] * (row < end + .6) * (row > .8) * line(d - .0045, .0022)
    braid = .92 + .12 * np.sin(row * M * TAU / .0032 + np.sign(t - way))
    c = mix(c * shade[:, None], tint(tone, braid), k)
    c = mix(c, tint(tip, 1 + 0 * t), k * (row > end - 1.5))
    return c, h + .0024 * k


HEATHER = rgb(160, 160, 163)


def sweats(a, c, h):
    s, t, sd, leg = (a[k] for k in ('s', 't', 'sd', 'leg'))
    q = np.c_[s, t, sd]
    c = c * (1 + .055 * noise(q, (.0030, .0011, 1), 2) + .03 * noise(q, (.020, .012, 1), 2))[:, None]
    c, h = back_pocket(a, c, h, HEATHER * .72)
    return drawstring(a, c, h, rgb(200, 199, 197), rgb(206, 205, 203))


SWEATS = dict(      # M34
    name='stacked-sweats', waist='elastic', plain=True, cut=dict(girths=(.71, .69, .65, .60, .56, .54), slack=.075, seed=61, rows=85, cuff=0, bag=None, hem=.099, seat=1.01), clear=.024,
    cloth=HEATHER, worn=rgb(172, 172, 175), thread=rgb(124, 124, 128), shade=(.60, .60, .63), soft=2.6, rough=.95, art=sweats)

COBALT = rgb(34, 60, 158)


def crinkle(a, c, h):
    """Thin nylon: small hard creases that catch the light."""
    q = np.c_[a['s'], a['t'], a['sd']]
    k = noise(q, (.016, .011, 1), 3)
    return c * (1 + .10 * np.clip(k, -1, 1))[:, None], h + .0007 * k * a['leg']


def track_line(row):
    """Where the piping runs: from the hip in over the thigh, and out again to the ankle. In columns from the front."""
    return np.interp(row, [3, 8, 16, 26, 36, 46, 56, 68, 84], [11.5, 12.2, 14.6, 17.0, 17.6, 16.0, 13.2, 11.0, 10.4])


def track(a, c, h):
    row, leg = a['row'], a['leg']
    c, h = crinkle(a, c, h)
    col = np.where(a['front'], a['col'], 46 - a['col'])                       # the back has the same line
    d = (col - track_line(row)) * M
    # a white wedge at the hip, between the piping and the side seam
    wedge = leg * a['front'] * ramp(-.0006, .0006, np.minimum(d, np.minimum((22.7 - col) * M, (17.5 - row) * M * .5))) * (row > 3.2)
    c = mix(c, tint(WHITE, 1 + .03 * noise(np.c_[a['s'], a['t'], a['sd']], (.016, .011, 1), 3)), wedge)
    pipe = leg * (row > 3.2) * (row < 81.6) * ramp(.0036, .0028, np.abs(d))
    c, h = mix(c * (1 - .35 * leg * line(np.abs(d) - .0046, .0014))[:, None], tint(WHITE, 1 + 0 * row), pipe), h + .0014 * pipe
    return drawstring(a, c, h, COBALT * .8, rgb(190, 190, 192), 11)


TRACKS = dict(      # M32
    name='cobalt-trackpants', waist='elastic', plain=True, cut=dict(girths=(.70, .68, .64, .60, .57, .55), slack=.10, seed=67, rows=85, cuff=3, bag=None, seat=1.01), clear=.024,
    cloth=COBALT, worn=rgb(52, 80, 180), thread=rgb(26, 46, 124), shade=(.44, .46, .56), soft=1.8, rough=.52, art=track)

DENIM_THREAD = rgb(178, 146, 104)


def faded(a, c, h):
    return rubbed(a, c, rgb(170, 182, 192), .74, 25, 38), h


BAGGY = dict(       # M30
    name='baggy-shorts', kind='jeans', cut=dict(girths=(.73, .75, .77, .78, .79, .80), slack=.065, seed=71, rows=46, cuff=0, bag=None, hem=.425, seat=1.02),
    cloth=rgb(58, 82, 114), worn=rgb(112, 134, 158), thread=DENIM_THREAD, shade=(.42, .47, .56), stud=rgb(168, 150, 118), soft=1.4, art=faded, **{'with': lambda: legs(.66)})


def carpenter(tone, thread, low=(27, 47), rivets=None, side=1):
    """A second layer over the knees, a tool pocket down the outside and a hammer loop."""
    def art(a, c, h):
        row, col, leg, sd = (a[k] for k in ('row', 'col', 'leg', 'sd'))
        x = np.where(col > 53, col - 60, col)                                # the inside of the leg runs on into its front
        d = np.minimum(np.minimum(x + 2.6, 15.6 - x), np.minimum(row - low[0], low[1] - row)) * M
        c, h = sewn_patch(a, c, h, d, leg, thread)
        if rivets is not None:
            for r in low:
                for q in (-1.6, 14.6):
                    e = np.hypot((x - q) * M, (row - r - (1 if r == low[0] else -1)) * M)
                    c, h = button(c, h, np.where(leg > 0, e, 1), rivets, .0048)
        p = np.minimum(np.minimum(col - 24.2, 33 - col), np.minimum(row - 25, 43 - row)) * M
        c, h = sewn_patch(a, c, h, p, leg, thread)
        u, v = (col - 23.5) * M, (row - 20) * M
        loop = np.minimum(.060 - np.abs(u), .0105 - np.abs(v + .010 * np.cos(u / .060 * 1.5)))
        on = leg * (sd * side > 0)
        c = c * (1 - .45 * on * line(loop + .003, .003))[:, None]
        c, h = sewn_patch(a, c, h, loop, on, thread, .0036)
        return c, h
    return art


CARPENTER_C = rgb(204, 186, 158)
_boards = carpenter(CARPENTER_C, rgb(168, 144, 110))
CARPENTERS = dict(  # W17
    name='cream-carpenters', kind='jeans', cut=dict(girths=(.64, .63, .65, .68, .72, .76), slack=.045, seed=73, rows=76, cuff=0, bag=None, hem=.098, seat=.985), clear=.024,
    cloth=CARPENTER_C, worn=rgb(222, 208, 184), thread=rgb(168, 144, 110), shade=(.66, .57, .47), stud=rgb(74, 62, 52), soft=1.6, art=_boards)

LILAC, LILAC_PIPE = rgb(146, 112, 182), rgb(238, 232, 242)


def velour(a, c, h):
    row, col, leg = a['row'], a['col'], a['leg']
    c = plush(np.c_[a['s'], a['t'], a['sd']], c, a['lift'])
    c, h = back_pocket(a, c, h, LILAC * .8)
    at = np.interp(row, [3, 8, 18, 30, 44, 60, 78], [13.6, 15.0, 15.4, 14.6, 13.0, 11.4, 10.2])
    pipe = leg * (row > 3.2) * ramp(.0034, .0027, np.abs(col - at) * M)
    c, h = mix(c, tint(LILAC_PIPE, 1 + 0 * row), pipe), h + .0014 * pipe
    c, h = drawstring(a, c, h, LILAC_PIPE, LILAC_PIPE, 9)
    # the bow
    u, v = a['t'], (row - 1.7) * M
    b = np.abs(np.hypot((u - .017) / .017, v / (.0085 * (.35 + u / .030))) - 1) * .010
    bow = leg * (u < .038) * (np.abs(v) < .016) * ramp(.0026, .0019, b)
    return mix(c, tint(LILAC_PIPE, 1 + 0 * row), bow), h + .0022 * bow


FLARES = dict(      # W18
    name='velour-flares', waist='elastic', plain=True, cut=dict(girths=(.60, .55, .50, .58, .72, .85), slack=.035, seed=29, rows=76, cuff=0, bag=None, hem=.098, seat=.97), clear=.024,
    cloth=LILAC, worn=rgb(166, 134, 200), thread=LILAC * .8, shade=(.52, .44, .60), rough=.8, soft=2.2, art=velour)

RED_THREAD = rgb(168, 40, 58)


def red_stitch(a, c, h):
    c = rubbed(a, c, rgb(66, 65, 69), .30)
    for at in (18.5, 29):                                                    # the panels a wide leg is made of
        d = (a['col'] - at - ramp(8, 40, a['row']) * (-2.5 if at < 23 else 2.5)) * M
        c, h = stitched(c, h, d, a['s'], a['leg'] * (a['row'] > 6), (.0028, .0085), RED_THREAD)
    return c, h


WIDE = dict(        # W15
    name='red-stitch-jeans', kind='jeans', cut=dict(girths=(.63, .62, .66, .72, .80, .88), slack=.04, seed=79, rows=76, cuff=0, bag=None, hem=.098, seat=.975), clear=.024,
    cloth=rgb(34, 33, 37), worn=rgb(58, 57, 61), thread=RED_THREAD, shade=(.36, .35, .38), stud=rgb(200, 196, 196), soft=1.7, art=red_stitch)


# ---- jersey (M25) ---------------------------------------------------------------------------------------------
FOREST = rgb(34, 72, 50)
jersey_hang = lambda: tee_hang('field-jersey', SWEATS, body=.038, wear=.11, end=.58, hem=.900, arms=.036, close=.014, drop=.030)


def jersey_paint(R, N, a):
    x, y, z = R.T
    t, turn, _ = arm(R)
    A = sleeve(R)
    T = ~A
    vee = T & (z > 0) & (y > 1.40)
    v = 1.497 - .60 * np.abs(x) * 0 - np.interp(np.abs(x), [0, .062], [.052, .0]) - y                 # below the V it is jersey
    collar = (a['E'] < .0145) | (vee & (v < 0) & (np.abs(x) < .066) & (y > 1.44))
    trim = np.where(vee & (np.abs(x) < .066), np.abs(v), np.abs(a['E'] - .0145))
    # mesh: rows of small holes
    u, w = np.where(A, turn * .42, np.where(np.abs(N[:, 0]) > .75, z, x)) / .0052, np.where(A, t * ARM, y) / .0052
    hole = ramp(.40, .22, np.hypot(u + .5 * (np.floor(w) % 2) - np.floor(u + .5 * (np.floor(w) % 2)) - .5, w - np.floor(w) - .5)) * ~collar
    c = tint(FOREST, 1 + .05 * noise(R, (.05, .07, .05), 2) - .34 * hole)
    c = mix(c, tint(FOREST * .82, .90 + .15 * rib(x + z, .0030)), collar * 1.)
    h = -.0005 * hole + .0008 * collar
    band = lambda d, half: ramp(half, half - .0007, np.abs(d))
    stripe = A * np.maximum(band((t - .405) * ARM, .0125), band((t - .495) * ARM, .0125))
    front, back = lay('77', (x + .118) / .236, (1.385 - y) / .200, T & (z > 0)), lay('77', .5 - x / .236, (1.385 - y) / .200, T & (z < 0))
    ink = np.clip(stripe + front[1] + back[1], 0, 1)
    c, h = mix(c, tint(CREAM, 1 + .03 * noise(R, .002, 2) - .16 * hole), ink), h + .0006 * ink
    thread = FOREST * 1.4
    c, h = stitched(c, h, trim, x + y, (collar | (a['E'] < .03) | vee) & ~A, (.0028,), thread)
    c, h = stitched(c, h, y - 1.408 - .03 * (z < 0), x, T & (y < 1.47) & (np.abs(x) < .20), (.0028,), thread)
    c, h = stitched(c, h, np.abs(x) - (.200 + .02 * np.clip((1.44 - y) / .2, -.3, 1)), y + z, (y > 1.25) & ~collar, (.0028,), thread)
    c, h = stitched(c, h, np.where(A, (.58 - t) * ARM - .018, y - .918), np.where(A, turn * .3, x + z), A | (y < 1.0), (.0028,), thread)
    return dict(color=c, height=h)


def jersey():
    p, mat = dressed('field-jersey', jersey_hang(), jersey_paint, rough=.80, shade=(.46, .52, .48))
    mat['color'] = mat['color'].resize((1536, 1536), 1)                      # its picture is busy: under 2.2 MB
    finish('field-jersey', [('Jersey', p, mat)])


# ---- track jacket (M27) ---------------------------------------------------------------------------------------
from drop01 import car_hang                                              # the tee that goes under a man's jacket

SPRINT = Cut('cobalt-trackjacket', end=.985, cuff=.045, hood=False, body=.040, arms=.032, blouse=.045, push=.095, clear=.014, tall=.060, wide=.10, cell=.0142,
             front=([.93, 1.10, 1.34, 1.44, 1.50, 1.55], [.004, .004, .006, .012, .030, .044]), under=lambda: standoff(car_hang()[2]))


def sprint_paint(R, N, a):
    x, y, z = R.T
    t, turn, _ = arm(R)
    collar = a['K'] > .5
    A = sleeve(R) & ~collar
    T = ~A & ~collar
    rb, ribs = ribbing(R, a, SPRINT)
    ax, front = np.abs(x), z > 0
    k = noise(R, (.013, .017, .013), 3)
    c = tint(COBALT, 1 + .09 * np.clip(k, -1, 1) - .24 * rb * (1 - ribs))
    h = .0008 * k * (1 - rb) + .0014 * ribs * rb
    # white: over the front of the shoulder and down the front of the sleeve; behind, a chevron that runs on into the sleeve
    slant = np.where(front, (y - (1.475 - (ax - .085) * .95)) * .72, (y - (1.300 + ax * .62)) * .85)
    on_body = np.where(front, .034 - np.abs(slant), .023 - np.abs(slant))
    on_body = np.where(ax > .062 * front, on_body, -1)
    mid = np.where(turn > 0, .185 + .045 * np.sin(t * 5.2 + .4), -.185 - .040 * np.sin(t * 5.2 + .4))
    on_arm = (.060 + .030 * np.sin(t * 6.3 + 1.0) - np.abs(turn - mid)) * TAU * .066
    d = np.where(A, on_arm, np.where(T, on_body, -1))
    d = np.where(rb > .5, -1, d)
    white = ramp(-.0006, .0006, d)
    c = mix(c, tint(WHITE, 1 + .03 * k), white)
    c, h = stitched(c, h, d, t * ARM + x + y, (A | (T & (y > 1.24))) * (np.abs(d) < .02), ())
    # a thin cord from the armhole in over the ribs and down to the hem
    way = np.interp(y, [.98, 1.08, 1.18, 1.26, 1.33], [.092, .096, .112, .142, .190])
    pipe = T * front * (y < 1.33) * (y > .988) * ramp(.0032, .0025, np.abs(ax - way) * .9)
    c, h = mix(c, tint(WHITE, 1 + 0 * x), pipe), h + .0013 * pipe
    c, h = seams(c, h, R, a, SPRINT, COBALT * .8)
    F, dz = T * front * (y < 1.55), SPRINT.zip(R)
    c, h = zipper(c, h, dz, y, F, WHITE, WHITE * .95)
    px, py = ax - (.128 + (1.115 - y) * .22), np.abs(y - 1.085)
    tab = T * front * (py < .066) * ramp(.0044, .0036, np.abs(px))
    c, h = mix(c, tint(WHITE, .82 + .2 * (np.sin(y * TAU / .0034) > 0)), tab), h + .0012 * tab
    if collar.any():
        end = np.abs(R[collar, 0]).max()
        c = mix(c, tint(WHITE, .85 + .2 * (np.sin(y * TAU / .0036) > 0)), collar * ramp(.0052, .0044, end - ax))
        c, h = stitched(c, h, np.where(collar, y - .009, 1), x, collar, (.003,), COBALT * .8)
    return dict(color=c, height=h)


def sprint():
    t = car_hang()
    p, mat = dressed('cobalt-trackjacket', SPRINT.hang(), sprint_paint, [(t[2], t[1].T)], rough=.52, shade=(.48, .50, .60))
    mat['color'] = mat['color'].resize((1536, 1536), 1)                      # its picture is busy: under 2.2 MB
    finish('cobalt-trackjacket', [('TrackJacket', p, mat)])


# ---- work jacket (M28) ----------------------------------------------------------------------------------------
YARD = Cut('sand-workjacket', end=.985, cuff=.040, hood=False, tall=None, body=.036, arms=.028, blouse=.022, push=.070, wide=.04, clear=.014, cell=.0142,
           front=([.93, 1.10, 1.36, 1.46, 1.52, 1.56], [.004, .004, .007, .018, .040, .052]), under=lambda: standoff(car_hang()[2]))
SAND, SAND_SEAM, CORD = rgb(172, 142, 104), rgb(204, 180, 144), rgb(74, 50, 38)


def yard_paint(R, N, a):
    x, y, z = R.T
    t, turn, _ = arm(R)
    collar = a['K'] > .5
    A = sleeve(R) & ~collar
    T = ~A & ~collar
    duck = noise(R, (.0016, .0036, .0016), 2)
    c = tint(SAND, 1 + .055 * duck + .06 * noise(R, (.05, .07, .05), 3))
    h = .00008 * duck + .0004 * noise(R, (.014, .012, .014), 2)
    ax, F = np.abs(x), T & (z > 0)
    c, h = stitched(c, h, ax - (.198 + .02 * np.clip((1.44 - y) / .2, -.3, 1)), y + z, (A | T) & (y > 1.27), (.0028, .0085), SAND_SEAM)
    c, h = stitched(c, h, z + .01, y, T & (ax > .12) & (y < 1.30), (.0028, .0085), SAND_SEAM)
    c, h = stitched(c, h, np.abs(np.abs(turn) - .5) * TAU * .06, t * ARM, A & (t > .1), (.0028,), SAND_SEAM)
    c, h = stitched(c, h, y - .985, x + z, T, (.0028, .0085), SAND_SEAM)
    c, h = stitched(c, h, (YARD.end - .040 - t) * ARM, turn * .3, A, (.0028, .0085), SAND_SEAM)
    c, h = stitched(c, h, 1.432 - y, x, T & (z < 0), (.0028, .0085), SAND_SEAM)            # the yoke behind
    d = YARD.zip(R)
    c, h = zipper(c, h, d, y, F & (y < 1.55), rgb(176, 160, 128), rgb(96, 74, 54))
    c, h = stitched(c, h, d - .0115, y, F & (y < 1.52), (.0025,), SAND_SEAM)
    # a hand pocket each side with a slanted mouth, and a patch on his left chest
    low = np.minimum(np.minimum(ax - .040, .176 - ax), np.minimum(y - 1.004, 1.148 - y))
    low = np.minimum(low, (1.142 - y + (.128 - ax) * .92) * .74)
    chest = np.minimum(np.minimum(x - .058, .150 - x), np.minimum(y - 1.262 - .35 * np.maximum(np.abs(x - .104) - .034, 0), 1.378 - y))
    for q, tacks in ((low, ((.128, 1.139), (.173, 1.098))), (chest, ((.064, 1.372), (.144, 1.372)))):
        k = F & (q > -.02)
        c, h = stitched(c, h + .0018 * F * ramp(-.0006, .0010, q), q, x + y, k, (.0028, .0085), SAND_SEAM)
        for px, py in tacks:
            e = np.hypot((ax if q is low else x) - px, y - py)
            c, h = button(c, h, np.where(F, e, 1), rgb(150, 126, 84), .0046)
    # waist tabs behind
    tab = np.minimum(.040 - np.abs(ax - .118), .0105 - np.abs(y - .962))
    c, h = stitched(c, h + .0022 * T * (z < 0) * ramp(-.0006, .0008, tab), tab, x, T & (z < 0), (.0026,), SAND_SEAM)
    c, h = button(c, h, np.where(T & (z < 0), np.hypot(ax - .086, y - .962), 1), rgb(150, 126, 84), .0062)
    wales = np.sin(x * TAU / .0034) * .5 + .5
    c = mix(c, tint(CORD, .62 + .55 * wales + .06 * noise(R, .004, 2)), collar * 1.)
    h = np.where(collar, .0007 * wales, h)
    # washed pale along every raised edge
    return dict(color=mix(c, tint(rgb(210, 188, 154), 1 + 0 * x), np.clip(ramp(.0009, .0022, h), 0, 1) * .16 * ~collar), height=h)


def yard():
    t = car_hang()
    hung, _ = fold_collar(YARD.hang(), stand=.028, fall=.052, point=.080, spread=.50, gap=.0055)
    p, mat = dressed('sand-workjacket', hung, yard_paint, [(t[2], t[1].T)], rough=.92, shade=(.58, .48, .38))
    finish('sand-workjacket', [('Jacket', p, mat)])


# ---- women's tops and jackets ---------------------------------------------------------------------------------
def butterfly():                                                                                     # W11
    def art(R, c, on, knit):
        x, y, z = R.T
        col, k = across(R, 'butterfly', -.118, .118, 1.392, 1.192)
        c = mix(c, col * (1 + .05 * knit)[:, None], k * on * .95)
        raglan = np.abs(np.abs(x) - np.interp(y, [1.26, 1.36, 1.44, 1.50, 1.53], [.196, .165, .125, .090, .072])) * .85
        return c * (1 - .28 * line(raglan, .0010) * on * (y > 1.27))[:, None]
    crew_tee('butterfly-tee', tee_hang('butterfly-tee', FLARES, body=.003, wear=.04, end=.25, hem=.915, arms=.002, close=.0050, drop=.010, tuck=True, wide=1.30, low=.030), rgb(228, 214, 192), art, .25, .915, (.68, .60, .52), .0125)


CROP = dict(end=.99, cuff=.060, up=.085, under=lambda: standoff(luck_hang()[2]))
DICE = Cut('dice-ziphoodie', body=.032, arms=.032, blouse=.055, push=.120, front=([1.0, 1.15, 1.32, 1.42, 1.50], [.004, .005, .009, .026, .050]), **CROP)


def dice_paint(R, N, a):
    x, y, z = R.T
    A, H = sleeve(R) & (a['K'] < .5), a['K'] > .5
    T, seam = ~A & ~H, LILAC * .78
    rb, ribs = ribbing(R, a, DICE)
    fuzz = noise(R, .0016, 2)
    c = mix(tint(LILAC, 1 + .035 * fuzz + .05 * noise(R, (.06, .09, .06), 2)), tint(LILAC, .78 + .28 * ribs), rb)
    h = .00012 * fuzz * (1 - rb) + .0011 * ribs * rb
    d, F, ax = DICE.zip(R), T * (z > .02), np.abs(x)
    pocket = np.minimum(np.minimum(np.where(y > 1.13, .098 + (1.205 - y) * .50, .135) - ax, 1.205 - y), y - 1.080)
    h = h + .0030 * F * ramp(-.001, .004, pocket)
    c, h = stitched(c, h, pocket, x + y, F * (d > .012), (.0028, .0085), seam)
    c, h = seams(c, h, R, a, DICE, seam)
    zone = T * (z > 0) * (y < 1.52)
    c, h = zipper(c, h, d, y, zone, STEEL, LILAC * .7)
    c, h = stitched(c, h, d - .0115, y, zone, (.0030,), seam)
    k = lay('dice-line', (x - .060) / .098, (1.420 - y) / .090, T & (z > 0))[1]
    return dict(color=mix(c, tint(rgb(244, 240, 246), 1 + 0 * x), k), height=h + .0008 * k)


def dice_hoodie():
    t, h = luck_hang(), DICE.hang()
    p, mat = dressed('dice-ziphoodie', h, dice_paint, [(t[2], t[1].T)], rough=.93, shade=(.54, .46, .62))
    finish('dice-ziphoodie', [('ZipHoodie', p, mat), *cords('dice', h[2], h[1].K, .055, LILAC * .86, STEEL)])


SUEDE = Cut('shearling-bomber', hood=False, tall=None, body=.038, arms=.036, blouse=.060, push=.115, cell=.0142,
            front=([1.0, 1.15, 1.34, 1.44, 1.52, 1.56], [.004, .005, .008, .022, .044, .054]), **CROP)
HIDE, WOOL = rgb(76, 48, 36), rgb(226, 208, 180)


def suede_paint(R, N, a):
    x, y, z = R.T
    t, turn, _ = arm(R)
    collar = a['K'] > .5
    A = sleeve(R) & ~collar
    T = ~A & ~collar
    rb, ribs = ribbing(R, a, SUEDE)
    nap, fine = noise(R, (.018, .028, .018), 3), noise(R, .0016, 2)
    c = mix(tint(HIDE, 1 + .13 * nap + .07 * fine), tint(HIDE * .72, .74 + .40 * ribs), rb)
    h = (.0004 * nap + .00008 * fine) * (1 - rb) + .0011 * ribs * rb
    c, h = seams(c, h, R, a, SUEDE, HIDE * 1.45)
    c, h = stitched(c, h, np.abs(x), y, T & (z < 0), (.0028,), HIDE * 1.45)
    F, d = T * (z > 0) * (y < 1.55), SUEDE.zip(R)
    c, h = zipper(c, h, d, y, F, rgb(186, 180, 170), HIDE * .6)
    c, h = stitched(c, h, d - .0115, y, F, (.0028,), HIDE * 1.45)
    u, v = np.abs(x) - (.118 + (1.190 - y) * .34), y - 1.170
    w = np.minimum(.0095 - np.abs(u) * .95, .058 - np.abs(v))
    on = T * (z > 0)
    c, h = stitched(c, h + .0022 * on * ramp(-.0006, .0010, w), w, y, on, (.0026,), HIDE * 1.45)
    c, h = button(c, h, np.where(on > 0, np.hypot(u, v - .0), 1), rgb(196, 190, 180), .0052)
    if collar.any():
        q = np.c_[x, y, z] + .0025 * np.c_[noise(R, .006, 2), noise(R + 5, .006, 2), 0 * x]
        curl = noise(q, (.0056, .0056, .02), 3)
        c = mix(c, tint(WOOL, .95 + .15 * curl + .05 * noise(R, .0016, 2)), collar * 1.)
        h = np.where(collar, .0021 * curl, h)
    return dict(color=c, height=h)


def fluffy(hung, deep=.0052):
    """The collar's wool stands off the hide in soft lumps."""
    m, fine, X = hung
    s = Mesh(fine.T, P=X, N=X * 0).smooth_normals()
    if (s.N * fine.N).sum(1).mean() < 0:
        s.a['N'] *= -1
    on = (fine.K > .5) * ramp(.018, .034, fine.R[:, 1])
    return m, fine, X + s.N * (on * (deep * (.75 + .7 * noise(X, (.017, .017, .017), 2))))[:, None]


def lies_down(hung, at):
    """What has folded over moves with the shoulders it lies on, not with the neck; at: how far along the collar that begins."""
    m, fine, X = hung
    on, cloth_ = np.nonzero(m.K > .5)[0], np.nonzero(m.K < .5)[0]
    i = cloth_[cKDTree(X[cloth_]).query(X[on])[1]]
    m.a.update({k: v for k, v in blend(dict(J=m.J, W=m.W), dict(J=_put(m.J, on, m.J[i]), W=_put(m.W, on, m.W[i])), (m.K > .5) * ramp(at, at + .035, m.R[:, 1])).items()})
    return m, fine, X


def _put(a, on, b):
    a = a.copy()
    a[on] = b
    return a


def bomber():
    t = luck_hang()
    hung, _ = fold_collar(SUEDE.hang(), stand=.016, fall=.094, point=.100, spread=1.25, flat=.42, gap=.0075, cols=80)
    hung = lies_down(hung, .022)
    p, mat = dressed('shearling-bomber', fluffy(hung), suede_paint, [(t[2], t[1].T)], rough=.95, shade=(.52, .42, .36))
    finish('shearling-bomber', [('Bomber', p, mat)])


# ---- boots ----------------------------------------------------------------------------------------------------
WHEAT = rgb(186, 126, 58)


def toe_box(u, t, a):
    return np.minimum((.205 - .10 * t - a) * .5, (.98 - t) * .07)


def side(u, t, a):
    return np.minimum((a - .190 - .06 * (1 - t)) * .5, (.70 - t) * .11)


def padded(u, t, a):
    """The soft brown collar."""
    return np.minimum((t - .70) * .11, (a - .262) * .5) * 1.4


def nubuck(P, f, t, c, h):
    k = noise(P, (.016, .012, .016), 3)
    return c * (1 + .07 * k - .20 * ramp(.10, .0, t))[:, None], h + .00006 * k


LUGS = chunky((.046, .044, .040, .039, .041, .043), (.0052, .0045, .0040, .0045, .0055, .0060), step=.020, deep=.0042, arch_=.005, tread=.0058)
BOOTS = {
    'wheat-boots': lambda n: sneakers(         # M36
        n, (WHEAT, WHEAT, rgb(172, 122, 74), rgb(214, 146, 52), rgb(150, 100, 48)), warm=(.56, .42, .30), rough=.80, over=panels(toe_box, side, padded),
        blocks=(WHEAT, WHEAT * 1.02, rgb(58, 40, 33), WHEAT, WHEAT), make=dict(proud=.0022, rows=24, nf=104, high=True, sole=LUGS), wall_art=rubber(rgb(150, 98, 56), top=.0365),
        art=nubuck, sewn=(.012, .024, .0036), holes=(.175, 7), edge=.32),
}


# ---- second half: camouflage and charcoal ---------------------------------------------------------------------
def camo(a, tones, big=.075):
    """Our own woodland print: three layers of ragged blots over the ground colour."""
    q = np.c_[a['s'] * 1.35, a['t'], a['sd'] * .3]
    rag = np.c_[noise(q + 7, (.012, .012, 1), 2), noise(q + 3, (.012, .012, 1), 2), 0 * a['s']] * .0055
    c = tint(tones[0], 1 + 0 * a['s'])
    for k, (tone, cut_, size) in enumerate(zip(tones[1:], (.18, .30, .62), (1., .85, .62))):
        c = mix(c, tint(tone, 1 + 0 * a['s']), ramp(cut_ - .03, cut_ + .03, noise(q + rag + 1.7 * (k + 1), (big * size * .62, big * size, 1), 2)))
    return c


WOODLAND = [rgb(*q) for q in ((92, 84, 56), (62, 66, 42), (128, 104, 74), (36, 32, 28))]
MOSS = [rgb(*q) for q in ((96, 92, 68), (66, 70, 50), (130, 116, 86), (44, 42, 36))]
LOW = (44, 58, 13, 29)


def camouflage(tones, thread, low=LOW, cords_=False):
    def art(a, c, h):
        worn = c / np.maximum(rgb(100, 100, 100), 1e-3)                      # the light and dark the builder worked out on plain grey
        c = np.clip(camo(a, tones) * worn, 0, 1)
        c, h, d, f = patch_pocket(a, c, h, low, thread=thread)
        if cords_:                                                          # black cord loops on the outside of the pockets
            for r0, r1 in ((21, 37), (low[0], low[1])):
                v = (a['row'] - r0) / (r1 - r0)
                e = np.abs((a['col'] - 32.5 - 2.3 * np.sin(np.clip(v, 0, 1) * np.pi)) * M)
                k = a['leg'] * (v > 0) * (v < 1) * ramp(.0024, .0017, e)
                c, h = mix(c * (1 - .3 * a['leg'] * (v > 0) * (v < 1) * line(e - .003, .002))[:, None], tint(rgb(24, 24, 24), 1 + 0 * v), k), h + .0022 * k
        return c, h
    return art


GREY = rgb(100, 100, 100)
CAMO = dict(        # M31
    name='woodland-cargos', kind='jeans', cut=dict(girths=(.70, .68, .64, .60, .57, .56), slack=.07, seed=83, rows=83, cuff=0, bag=(21, 37, 13, 30), hem=.099, seat=1.), clear=.024,
    cloth=GREY, worn=rgb(118, 118, 118), thread=rgb(70, 70, 70), shade=(.40, .37, .32), stud=rgb(188, 184, 170), soft=1.5, art=camouflage(WOODLAND, rgb(128, 116, 84)))
PARACHUTE = dict(   # W19
    name='parachute-pants', kind='jeans', cut=dict(girths=(.70, .74, .78, .76, .70, .62), slack=.10, seed=89, rows=85, cuff=3, bag=(20, 37, 13, 31), seat=.99), clear=.024,
    cloth=GREY, worn=rgb(118, 118, 118), thread=rgb(70, 70, 70), shade=(.42, .39, .34), stud=rgb(60, 58, 50), soft=1.7, art=camouflage(MOSS, rgb(56, 54, 42), cords_=True))
_knees = carpenter(rgb(52, 50, 51), rgb(150, 124, 92), rivets=rgb(172, 146, 104))


def charcoal(a, c, h):
    c, h = _knees(a, rubbed(a, c, rgb(112, 108, 106), .55, 24, 37), h)
    x = np.where(a['col'] > 53, a['col'] - 60, a['col'])
    dust = a['leg'] * line(x - 6.5, 5) * line(a['row'] - 36, 6.5) * (.55 + .4 * noise(np.c_[a['s'], a['t'], a['sd']], (.012, .010, 1), 3))
    return mix(c, tint(rgb(138, 118, 100), 1 + 0 * x), np.clip(dust, 0, .6)), h


KNEES = dict(       # M33
    name='charcoal-carpenters', kind='jeans', cut=dict(girths=(.68, .66, .62, .58, .56, .55), slack=.06, seed=97, rows=82, cuff=0, bag=None, hem=.099, seat=.995), clear=.024,
    cloth=rgb(52, 50, 51), worn=rgb(92, 89, 88), thread=rgb(150, 124, 92), shade=(.38, .36, .36), stud=rgb(172, 146, 104), soft=1.6, art=charcoal)


# ---- skull tee (M26) and moon hoodie (M29) --------------------------------------------------------------------
skull = lambda: crew_tee('skull-tee', yard_hang(), rgb(52, 51, 53), printed('skull', -.172, .172, 1.452, .996), .56, .905, (.42, .41, .42), faded=.34)
PLUM = rgb(66, 38, 74)


def moon_art(R, a, c, h, T, A):
    x, y, z = R.T
    col, k = lay('moon', x / .262 + .5, (1.420 - y) / .246, T & (z > 0))
    return mix(c, np.clip(col * 1.08, 0, 1), k), h + .0008 * k


def moon_hoodie():
    h = DUSK.hang()
    p, mat = dressed('moon-hoodie', h, fleece(DUSK, PLUM, PLUM * 1.5, moon_art), rough=.95, shade=(.44, .38, .48))
    finish('moon-hoodie', [('Pullover', p, mat), *cords('moon', h[2], h[1].K, .036, PLUM * .9, PLUM * .8)])


# ---- racing jacket (W10) --------------------------------------------------------------------------------------
RACER = Cut('racing-jacket', end=.985, cuff=.030, hood=False, body=.016, arms=.017, blouse=.014, push=.040, wide=.03, up=.075, tall=.040, clear=.010, cell=.0134,
            front=([1.0, 1.15, 1.34, 1.44, 1.50, 1.56], [.004, .004, .005, .008, .014, .020]), under=lambda: standoff(luck_hang()[2]))
CHERRY, IVORY, JET = rgb(150, 24, 36), rgb(224, 210, 184), rgb(30, 28, 29)


def badge(c, h, d, tone, look=None):
    """A leather patch with a stitched edge: d is how far inside it."""
    k = ramp(-.0003, .0003, d)
    c = mix(c * (1 - .35 * line(d + .0015, .0016) * (d < 0))[:, None], tint(tone, 1 + 0 * d), k)
    return c * (1 - .22 * line(d - .0022, .0006) * k)[:, None], h + .0015 * k


def racer_paint(R, N, a):
    x, y, z = R.T
    t, turn, _ = arm(R)
    collar = a['K'] > .5
    A = sleeve(R) & ~collar
    T = ~A & ~collar
    front, ax = z > 0, np.abs(x)
    hide, grain = noise(R, (.0045, .0045, .0045), 3), noise(R, (.022, .030, .022), 3)
    base_ = 1 + .05 * hide + .09 * grain
    c, h = tint(CHERRY, base_), .00020 * hide + .0004 * grain
    # ivory: a wedge over each shoulder, and the inner side of the sleeve below the checks
    wedge = np.where(front, y - (1.405 + .55 * np.maximum(.155 - ax, 0)), y - (1.365 + .62 * np.maximum(.190 - ax, 0)))
    wedge = np.where(T & (ax > .050), np.minimum(wedge, ax - .050), -1)
    top = np.where(A, (.195 - t) * ARM, -1)
    strip = np.where(A & (t > .20), (.085 - np.abs(np.abs(turn) - .285)) * TAU * .062, -1)
    pale = np.where(T, wedge, np.maximum(np.minimum(top, (.16 - np.abs(turn)) * .39), strip))
    c = mix(c, tint(IVORY, 1 + .04 * hide + .05 * grain), ramp(-.0004, .0004, pale))
    c, h = stitched(c, h, pale, x + y + t * ARM, (A | (T & (y > 1.30))) & (np.abs(pale) < .02), (.0028,))
    band = np.minimum(t - .215, .315 - t) * ARM
    n = np.floor(turn * 24) + np.floor((t - .215) / .0334)
    check = A * ramp(-.0003, .0003, band)
    c = mix(c, np.where((n % 2 > .5)[:, None], tint(JET, 1 + .1 * hide), tint(IVORY, 1 + .04 * hide)), check)
    c, h = stitched(c, h, band, turn * .39, A & (np.abs(band) < .01), ())
    c, h = stitched(c, h, ax - (.193 + .02 * np.clip((1.44 - y) / .2, -.3, 1)), y + z, (A | T) & (y > 1.27), (.0028,))
    c, h = stitched(c, h, ax - np.interp(y, [1.03, 1.18, 1.30, 1.40], [.092, .098, .122, .175]), y, T & (y < 1.39) & (y > 1.075), (.0028,))   # shaped panels
    c, h = stitched(c, h, y - 1.068, x + z, T, (.0028,))
    c, h = stitched(c, h, (RACER.end - .030 - t) * ARM, turn * .3, A, (.0028,))
    F, d = T & front & (y < 1.55), RACER.zip(R)
    c, h = zipper(c, h, d, y, F, STEEL, rgb(52, 18, 22))
    c, h = stitched(c, h, d - .0115, y, F, (.0025,))
    # zipped pockets, a little slanted
    u, v = ax - (.132 - (1.200 - y) * -.10), y - 1.165
    slot = T & front & (np.abs(v) < .052)
    c = mix(c, tint(rgb(60, 14, 20), 1 + 0 * x), slot * ramp(.0068, .0060, np.abs(u)))
    c = mix(c, tint(STEEL, .82 + .25 * (np.sin(y * TAU / .0034) > 0)), slot * ramp(.0032, .0026, np.abs(u)))
    # straps at the waist, his patches, and the number
    s = np.minimum(.030 - np.abs(ax - .150), .0125 - np.abs(y - 1.043))
    c, h = badge(c, h, np.where(T, s, -1), CHERRY * 1.06)
    c, h = button(c, h, np.where(T, np.hypot(ax - .134, y - 1.043), 1), STEEL, .0056)
    oval = (1 - np.hypot((x + .088) / .034, (y - 1.352) / .0155)) * .0155
    c, h = badge(c, h, np.where(T & front, oval, -1), IVORY)
    for on, cx, cy, w in ((T & front, .088, 1.352, .064), (T & ~front, 0., 1.292, .158)):
        u, v = (x - cx) * (1 if cx else -1) / w + .5, (cy - y) / (w * .79) + .5
        big = lay('08', (u - .5) / 1.13 + .5, (v - .5) / 1.17 + .5, on)[1]
        ink, k = lay('08', u, v, on)[1], None
        c = mix(c, tint(JET, 1 + .1 * hide), big)
        c, h = mix(c, tint(IVORY, 1 + .04 * hide), ink), h + .0010 * big + .0008 * ink
    if collar.any():
        end = np.abs(R[collar, 0]).max()
        c, h = stitched(c, h, np.where(collar, .036 - y, 1), x, collar, (.0028,))
        c, h = button(c, h, np.where(collar, np.hypot(end - ax - .014, y - .020), 1), STEEL, .0056)
    return dict(color=c, height=h)


def racer():
    t = luck_hang()
    p, mat = dressed('racing-jacket', RACER.hang(), racer_paint, [(t[2], t[1].T)], rough=.42, shade=(.46, .34, .34))
    finish('racing-jacket', [('Racer', p, mat)])


# ---- mockneck (W14) -------------------------------------------------------------------------------------------
def mock_hang():
    """A sleeveless top, close to the skin and tucked in, with a collar that stands up the neck."""
    room = lambda P: .0055 + .004 * ramp(1.28, 1.12, P[:, 1])
    m = sew(shell('star-mockneck', room, lambda P: np.minimum(np.minimum(P[:, 1] - .915, crew(P)), armhole(P)), .0120))
    m.a['P'] = slim_neck(m.P)
    ring = np.nonzero(m.rim() & (m.P[:, 1] > 1.46) & (np.abs(m.P[:, 0]) < .10))[0]
    even_neck(m, ring, .003)
    m.a['E'] = np.clip(armhole(m.R), 0, .05)
    cut = lambda R, K: np.c_[R[:, 0] * 1.01, R[:, 1] - .010 * ramp(1.36, .95, R[:, 1]), R[:, 2] * 1.01]
    pin = lambda R, K: (R[:, 1] > 1.40) | (R[:, 1] < .965) | (armhole(R) < .02)
    m, fine, X = hang('star-mockneck', m, cut, pin, gap=.0045, wear=.05)
    i = np.nonzero(m.rim() & (m.R[:, 1] > 1.46) & (np.abs(m.R[:, 0]) < .10) & (armhole(m.R) > .02))[0]
    a = np.arctan2(X[i, 0], -(X[i, 2] + .008))
    i, a = i[np.argsort(a)], np.sort(a)
    n = 56
    u = np.linspace(-np.pi, np.pi, n + 1)
    foot = np.stack([np.interp(u, np.r_[a[-3:] - TAU, a, a[:3] + TAU], np.r_[X[i[-3:], k], X[i, k], X[i[:3], k]]) for k in range(3)], 1)
    rows, V = [], np.r_[0, .010, .022, .034, .044, .0475, .046, .034]
    out = unit(foot * [1, 0, 1] + [0, 0, .008])
    for j, v in enumerate(V):
        q = foot * [1, 1 if j == 0 else 0, 1] + (0 if j == 0 else np.c_[0 * u, foot[:, 1] * (1 - v / .0475) + v / .0475 * (1.558 - .016 * np.cos(u + np.pi)) - 0 * u, 0 * u])
        q = slim_neck(q) if j else q - out * .002 - [0, .006, 0]
        d, nrm = outward(q, Mesh(SKIN.T, P=slim_neck(SKIN.P), N=SKIN.N))
        q = q - nrm * np.clip(d - (.0050 if 1 < j < 6 else .0028), -.02, .03)[:, None] * (j > 0)
        q[-1] = q[0]
        rows.append(q)
    P = np.concatenate(rows)
    c = Mesh(grid_faces(len(rows), n + 1), P=P, N=np.tile(out, (len(rows), 1)))
    c.face_out().smooth_normals()
    if (c.N * np.tile(out, (len(rows), 1)))[: 4 * (n + 1)].sum() < 0:
        c.T, c.a['N'] = c.T[:, ::-1], -c.N
    w = near(P, SKIN, 10)
    c.a.update({k: w[k] for k in 'JWC'})
    c.a['R'] = np.c_[np.tile(u * .075, len(rows)), np.repeat(V, n + 1), np.full(len(P), 5.)]
    m.a.pop('E', None), fine.a.pop('E', None)
    return add((m, fine, X), c)


def mock_paint(R, N, a):
    x, y, z = R.T
    collar = a['K'] > .5
    ribs = np.where(collar, rib(x, .0040), rib(np.arctan2(x, z + .01) * .165, .0044))
    c = tint(rgb(36, 35, 37), .74 + .36 * ribs + .05 * noise(R, .0015, 2))
    h = .00055 * ribs
    edge = np.where(collar, 1, np.clip(armhole(np.where(collar[:, None], 0, R)), 0, .05))
    c, h = stitched(c, h, edge - .010, y, ~collar & (y > 1.2), ())
    col, k = lay('north-star', x / .150 + .5, (1.402 - y) / .150, ~collar & (z > 0))
    return dict(color=mix(c, np.clip(col * 1.1, 0, 1), k), height=h + .0009 * k)


def mockneck():
    p, mat = dressed('star-mockneck', mock_hang(), mock_paint, rough=.9, shade=(.42, .42, .44), thick=.003)
    finish('star-mockneck', [('Mockneck', p, mat)])


# ---- charm skirt (W16) ----------------------------------------------------------------------------------------
def charm(outline_, c, n, size, thick=.0032):
    """A flat piece of steel cut to an outline, rounded toward its middle."""
    q = np.asarray(outline_, float) * size
    side_ = unit(np.cross([0, 1., 0], n)[None])[0]
    up = np.cross(n, side_)
    k = len(q)
    to3 = lambda q, lift: c + q[:, :1] * side_ + q[:, 1:] * up + n * lift
    mid = q.mean(0, keepdims=True)
    P = np.concatenate([to3(q, 0), to3(mid + (q - mid) * .82, thick), to3(mid, thick * 1.25)])
    i, j = np.arange(k), (np.arange(k) + 1) % k
    T = np.concatenate([np.c_[i, j, j + k], np.c_[i, j + k, i + k], np.c_[i + k, j + k, np.full(k, 2 * k)]])
    m = Mesh(T, P=P, N=np.tile(n, (len(P), 1))).smooth_normals()
    if (m.N @ n).sum() < 0:
        m.T, m.a['N'] = m.T[:, ::-1], -m.N
    return m


_g = np.linspace(0, TAU, 25)[:-1]
HEART = np.c_[16 * np.sin(_g) ** 3, 13 * np.cos(_g) - 5 * np.cos(2 * _g) - 2 * np.cos(3 * _g) - np.cos(4 * _g)] / 17
STAR = np.stack([np.sin(np.arange(16) * TAU / 16), np.cos(np.arange(16) * TAU / 16)], 1) * np.where(np.arange(16) % 2, .24, np.where(np.arange(16) % 4, .62, 1.12))[:, None]
MOON = np.r_[np.c_[np.cos(np.linspace(1.1, TAU - 1.1, 14)), np.sin(np.linspace(1.1, TAU - 1.1, 14))], np.c_[.34 + .84 * np.cos(np.linspace(TAU - 1.55, 1.55, 12)), .84 * np.sin(np.linspace(TAU - 1.55, 1.55, 12))]]
_r = .30 + .85 * np.abs(np.sin(_g)) ** 1.1 * (1 + .25 * np.cos(_g)) * (1 - .30 * np.cos(2 * _g + np.pi) * np.abs(np.cos(_g)))
FLY = np.c_[np.sin(_g) * _r * 1.05, np.cos(_g) * _r * 1.1]


def charms_on(cloth, front):
    """A chain slung round the hips with four charms along the front."""
    from drop01_bare import links
    from scipy.ndimage import gaussian_filter1d
    tree = cKDTree(cloth.P)
    g = np.linspace(-np.pi, np.pi, 121)
    drop = .905 - .020 * np.cos(g) - .010 * np.cos(2 * g)
    ray = np.c_[np.sin(g), 0 * g, np.cos(g)]
    path = []
    for r, y in zip(ray, drop):
        q = cloth.P[np.abs(cloth.P[:, 1] - y) < .016] - [0, 0, -.012]
        k = q[:, [0, 2]] @ r[[0, 2]]
        along_ = np.abs(q[:, 0] * r[2] - q[:, 2] * r[0]) < .016
        path.append([r[0] * k[along_].max(), y, r[2] * k[along_].max() - .012])
    path = np.array(path)
    path[:, [0, 2]] = gaussian_filter1d(path[:, [0, 2]], 2.5, axis=0, mode='wrap') + ray[:, [0, 2]] * .0062
    path[-1] = path[0]
    out = links(path, .0150, .0019)
    for x, shape, size in ((-.108, STAR, .0165), (-.050, HEART, .0135), (.030, MOON, .0135), (.092, FLY, .0145)):
        i = 60 + np.argmin(np.abs(path[31:90, 0] - x)) - 29
        n = unit(ray[i][None])[0]
        ring = np.stack([path[i], path[i] - [0, .014, 0]]) + n * .002
        out += links(ring, .0090, .0013)
        c = path[i] - [0, .016 + size, 0]
        q = cloth.P[(np.hypot(cloth.P[:, 0] - c[0], cloth.P[:, 1] - c[1]) < .022) & (cloth.P[:, 2] > 0)]
        c = c + n * max(0, ((q - c) @ n).max() + .003)
        out.append(charm(shape, c, n, size))
    return out


def denim_more(x, y, z, s, c, h):
    """Patch pockets behind, and belt loops."""
    u, v = np.abs(x) - .080, .862 - y
    d = np.where(z < 0, np.minimum(np.minimum(.046 - np.abs(u), v + .044), .046 - v - .28 * np.abs(u)), -1)
    c, h = stitched(c, h + .0010 * ramp(-.0006, .0010, d), d, u + v, z < 0, (.0028, .0080), rgb(214, 196, 164))
    a = np.arctan2(x, z + .012)
    for at in (.36, 1.15, 2.2, np.pi):
        e = np.minimum(.0062 - np.abs((np.abs(a) - at) * .17), np.minimum(y - .922, .966 - y))
        c, h = stitched(c * (1 - .4 * line(e + .0015, .0015) * (e < 0) * (y > .915))[:, None], h + .0020 * ramp(-.0004, .0008, e), e, y, e > -.01, (.0020,), rgb(214, 196, 164))
    return c, h


charm_skirt = lambda: drop01_bare.skirt('charm-skirt', rgb(106, 136, 166), rgb(176, 194, 210), rgb(214, 196, 164), .46, denim_more, charms_on)


# ---- shearling ankle boots (W22) ------------------------------------------------------------------------------
CHESTNUT, FUR = rgb(146, 86, 46), rgb(228, 208, 180)


def shearling_boots(ankle_=.105, shaft=.172, top=.212):
    from scipy.ndimage import gaussian_filter1d
    nf, RIM = 96, .034
    f = np.arange(nf) / nf
    shoe.cut_[0] = shoe.KEYS
    o = shoe.outline(f, [0, 1])
    leg = SKIN.P[(SKIN.P[:, 0] > 0) & (SKIN.P[:, 1] < .5)] - [shoe.CX, 0, 0]
    way = np.c_[np.sin(f * TAU), -np.cos(f * TAU)]

    def ring(y):
        q = leg[np.abs(leg[:, 1] - y) < .016][:, [0, 2]]
        mid = (q.max(0) + q.min(0)) / 2
        r = gaussian_filter1d(np.array([np.max((q - mid) @ w) for w in way]), 5, mode='wrap')
        return mid + way * (r + .0125)[:, None]
    ys = np.linspace(ankle_, shaft, 9)
    R = gaussian_filter1d(np.stack([ring(max(y, .118)) for y in ys]), 1.2, axis=0, mode='nearest')
    a, b = np.c_[o[:, 0], RIM + shoe.spring(o[:, 1]), o[:, 1]], np.c_[R[0][:, 0], 0 * f + ankle_, R[0][:, 1]]
    out = unit((a - b) * [1, 0, 1])
    d = np.linalg.norm(a - b, axis=1, keepdims=True)
    toe = ramp(.25, .42, f) * ramp(.75, .58, f)
    s = d * (np.array([0, 1, 0]) * (1.05 + .55 * toe)[:, None] + out * .22)
    e = d * (np.array([0, 1, 0]) * (1.0 + .10 * toe)[:, None] - out * (.10 + .75 * toe)[:, None])
    rows = []
    for t in np.linspace(0, 1, 18)[:-1]:
        h = 2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2
        rows.append(a * h[0] + s * h[1] + b * h[2] + e * h[3])
    rows += [np.c_[q[:, 0], 0 * f + y, q[:, 1]] for q, y in zip(R, ys)]
    mid = np.array([0, .08, .02])
    tile = lambda rows, part: shoe._sheet(np.concatenate(rows), len(rows), nf, True, part, f=np.tile(f, len(rows)), t=np.concatenate(rows)[:, 1])
    upper = shoe._outward(tile(rows, 0), mid)
    # the wool cuff: a fat roll, lumpy, that turns over the top and goes back down inside
    w3 = np.c_[way[:, 0], 0 * f, way[:, 1]]
    hem = np.c_[R[-1][:, 0], 0 * f, R[-1][:, 1]]
    cuff = []
    for k, (off, y) in enumerate(((-.001, .150), (.0065, .150), (.0118, .158), (.0136, .170), (.0136, .184), (.0118, .198), (.0070, .208), (-.001, top), (-.0075, .207), (-.0095, .190))):
        q = hem + w3 * off + [0, y, 0]
        fuzz = .0030 * noise(q * [1, 1, 1], (.011, .011, .011), 2) * (0 < k < 8)
        cuff.append(q + w3 * fuzz[:, None] + np.c_[0 * f, .4 * fuzz, 0 * f])
    fur = shoe._outward(tile(cuff, 3), np.array([hem[:, 0].mean(), .180, hem[:, 2].mean()]))
    tan = np.roll(o, -1, 0) - np.roll(o, 1, 0)
    nrm = unit(np.c_[-tan[:, 1], tan[:, 0]])
    nrm *= np.sign((nrm * (o - [0, .05])).sum(1).mean())
    u = np.clip((o[:, 1] + .082) / .275, 0, 1)
    sole = []
    for k, off in ((1.10, -.004), (1.08, .0030), (1.0, .0052), (.72, .0056), (.68, .0040), (.64, .0056), (.34, .0056), (.30, .0050), (0, .0046)):
        lug = .0075 * (np.sin(o[:, 1] / .0135 * np.pi) < -.45) * (k == 0)
        q = o + nrm * off
        sole.append(np.c_[q[:, 0], RIM * k + shoe.spring(o[:, 1]) + lug, q[:, 1]])
    sole.append(np.c_[o[:, 0] * .2, shoe.spring(o[:, 1]) + .004, .05 + (o[:, 1] - .05) * .6])
    base_ = shoe._outward(tile(sole, 1), np.array([0, .018, .05]))
    m = join(upper, fur, base_)
    fm = m.Q[:, 0][m.T]                                                      # where a ring closes, f runs on to 1
    low = (np.ptp(fm, axis=1) > .5)[:, None] & (fm < .5)
    first, back = np.unique(m.T[low], return_inverse=True)
    n = len(m.P)
    m.T = m.T.copy()
    m.T[low] = n + back.ravel()
    for k in m.a:
        m.a[k] = np.concatenate([m.a[k], m.a[k][first]])
    m.a['Q'][n:, 0] += 1
    m.a['P'] = m.P + [shoe.CX, 0, 0]
    m.a['A'] = openness(m.P, m.N, [(m.P, m.T)], reach=.04)

    def on(m):
        from pieces import base
        k = ramp(.085, .150, m.P[:, 1])
        shin = near(m.P, SKIN, 10)
        m.a.update(near(np.maximum(m.P, [-9, .012, -9]), base('LowTops'), 8))
        m.a.update(blend(dict(J=m.J, W=m.W), shin, k))
        m.a['C'] = shin['C'] * k[:, None]

    def paint(P, N, a):
        f, t, part = a['Q'].T
        K, y = np.round(part), P[:, 1]
        x, z = np.abs(P[:, 0]) - shoe.CX, P[:, 2]
        nap, fine = noise(P, (.013, .011, .013), 3), noise(P, .0014, 2)
        c, h = tint(CHESTNUT, 1 + .10 * nap + .06 * fine), .0003 * nap + .00008 * fine
        # the seam round the instep, up the middle and up the heel
        ab = np.abs(f - .5)
        instep = y - (.112 - .055 * ramp(.0, .30, ab) - .012 * ramp(.30, .42, ab))
        thread = CHESTNUT * .62
        for d, where in ((instep, (ab < .40) & (y < .150)), ((ab - .335) * .55, y < .150), (np.where(ab > .4, (.5 - ab) * .5, 1), y > .04)):
            braid = where * ramp(.0024, .0014, np.abs(d))
            c, h = mix(c, tint(thread, .85 + .35 * (np.sin((x + y + z) * TAU / .0052) > 0)), braid), h + .0010 * braid
        rub = tint(rgb(150, 112, 78), 1 + .04 * fine - .30 * line(t - .0233, .0012) - .15 * line(t - .0345, .0010))
        c, h = np.where((K == 1)[:, None], rub, c), np.where(K == 1, 0, h)
        curl = noise(P + .0015 * np.c_[nap, fine, nap], (.0052, .0052, .0052), 3)
        c = np.where((K == 3)[:, None], tint(FUR, .96 + .14 * curl + .05 * fine), c)
        h = np.where(K == 3, .0022 * curl, h)
        d = (ramp(1.0, .15, a['A']) ** .8)[:, None]
        return dict(color=c * (1 - d + d * np.array([.60, .48, .40])), height=h)
    on(m)
    m, mat = painted(m, paint, 2048, rough=.9)
    mat['color'] = mat['color'].resize((1024, 1024), 1)
    r = m.copy()
    r.a['P'][:, 0] *= -1
    r.a['N'][:, 0] *= -1
    r.T = r.T[:, ::-1]
    on(r)
    for q in 'QA':
        m.a.pop(q), r.a.pop(q)
    finish('shearling-boots', [('Boots', join(m, r), mat)])


# ---- the other shoes ------------------------------------------------------------------------------------------
PINE, PARCHMENT, GUM = rgb(32, 62, 52), rgb(228, 216, 196), rgb(150, 100, 56)
SILVER, ROYAL = rgb(184, 187, 192), rgb(38, 70, 152)
COCOA = rgb(74, 48, 38)
GRAPE, SLATE = rgb(76, 42, 88), rgb(52, 50, 54)
MAROON = rgb(148, 26, 38)
LILAC_MESH = rgb(176, 148, 208)
RUN = [(.22, .98, .36, .56, .006, .008), (.36, .56, .24, .06, .008, .009), (.36, .56, .58, .44, .007, .007), (.58, .44, .50, .95, .007, .005),
       (.58, .44, .68, .06, .007, .009), (.58, .44, .80, .56, .006, .005), (.80, .56, .90, .12, .005, .008), (.10, .14, .24, .06, .010, .009)]
SWEEP = [(.10, .30, .30, .62, .010, .009), (.30, .62, .46, .10, .009, .012)]


def sweep(u, t, a):
    return np.where(a > .12, web(u, t, SWEEP), -1)


def spine(u, t, a):
    return np.where(a > .07, web(u, t, RUN), -1)


def heel_clip(u, t, a):
    return np.where(a > .27, web(u, t, [(.02, .90, .10, .46, .007, .010), (.10, .46, .28, .06, .010, .010)]), -1)


def mesh_holes(tone):
    """An open knit between the overlays."""
    def art(P, f, t, c, h):
        on = np.linalg.norm(c / np.maximum(c.max(1, keepdims=True), .01) - tone / tone.max(), axis=1) < .14
        q = np.stack([P[:, 2] / .0042, P[:, 1] / .0042 + .5 * (np.floor(P[:, 2] / .0042) % 2)], 1)
        r = np.hypot(*(q - np.floor(q) - .5).T)
        k = on * ramp(.40, .22, r) * (t < .97)
        return c * (1 - .42 * k)[:, None], h - .0007 * k
    return art


def flash(P, f, t, c, h):
    """The skate shoe's pale panel: a plain slanted bar, our own."""
    u = along(P)
    d = np.minimum(np.minimum(u - .36 - .16 * (1 - t), .60 + .10 * t - u) * .275, np.minimum(t - .22, .74 - t) * .062)
    on = ramp(-.0003, .0003, d) * (np.abs(f - .5) > .16)
    c = mix(c, tint(PARCHMENT, 1 + .04 * noise(P, (.003, .003, .003), 2)), on)
    st = line(d - .0020, .0006) * (np.sin((P[:, 1] + P[:, 2]) * TAU / .0036) > -.2)
    return c * (1 - .40 * line(d + .0006, .0008) - .2 * st)[:, None], h - .0008 * on


def wave_foam(P, f, t, c, h):
    c, h = pods(rgb(226, 226, 230), rgb(200, 200, 208), step=.052)(P, f, t, c, h)
    return mix(c, tint(rgb(34, 34, 38), 1 + 0 * t), ramp(.0074, .0066, t)), h


FOAM = chunky((.052, .049, .045, .038, .036, .040), (.0040, .0060, .0040, .0070, .0085, .0055), step=.052, deep=.0045)


def tower(drop):
    """A flatform: the cupsole's straight wall carried on down past the ground, with a fluted foot."""
    def make(F, o, nrm):
        t, up = np.linspace(0, .6, 30), shoe.spring(o[:, 1])
        U = np.stack([shoe.upper(F, np.full(len(F), k)) for k in t])
        rows = []
        for a, y, hug in ((-.003, .0385, 1), (.0016, .0390, 1), (.0040, .0374, .8), (.0052, .034, .5), (.0056, .024, .1), (.0056, .0, 0), (.0056, -drop * .55, 0), (.0048, -drop + .0105, 0), (.0060, -drop + .0090, 0), (.0056, -drop + .002, 0), (.002, -drop, 0), (-.02, -drop, 0)):
            edge = np.stack([[np.interp(y + up[i], U[:, i, 1], U[:, i, d]) for d in (0, 2)] for i in range(len(F))])
            q = edge * hug + o * (1 - hug) + nrm * a
            flute = .0011 * (np.sin(F * TAU * 74) > 0) * (y < -drop + .0095)
            rows.append(np.c_[(q - nrm * flute[:, None])[:, 0], y + up, (q - nrm * flute[:, None])[:, 1]])
        rows.append(np.c_[o[:, 0] * .15, up - drop, .05 + (o[:, 1] - .05) * .55])
        return rows
    return make


FLAT = .030
CHALK = (rgb(230, 228, 224), rgb(235, 233, 229), rgb(238, 236, 232), rgb(96, 128, 164), rgb(230, 228, 224))
SHOES = {
    'forest-lows': lambda n: sneakers(         # M35
        n, (PINE, PARCHMENT, PARCHMENT, rgb(236, 228, 212), PARCHMENT), warm=(.50, .52, .46), over=panels(low_guard, stay, strap, heel), blocks=(PINE, PINE, PINE, PINE, PARCHMENT),
        make=dict(proud=.0020, rows=19), wall_art=rubber(GUM, top=.0315), sewn=SEWN, edge=.32),
    'cobalt-runners': lambda n: sneakers(      # M37
        n, (SILVER, rgb(206, 208, 212), rgb(214, 214, 216), rgb(226, 226, 228), ROYAL), warm=(.52, .52, .56), over=panels(spine, toe_cap, stay, heel_clip), rough=.42,
        blocks=(ROYAL, SILVER, SILVER, SILVER, rgb(206, 208, 212)), make=dict(nf=112, rows=20, proud=.0030, sole=FOAM), wall_art=wave_foam, art=mesh_holes(rgb(206, 208, 212)), sewn=SEWN, edge=.36),
    'cocoa-skates': lambda n: sneakers(        # M38
        n, (COCOA, COCOA, PARCHMENT, rgb(236, 228, 212), PARCHMENT), warm=(.48, .42, .38), rough=.85, over=panels(low_guard, stay, strap, heel), blocks=(COCOA,) * 5, art=flash,
        make=dict(proud=.0012, rows=19), wall_art=rubber(foxing=True, top=.0315), sewn=SEWN),
    'plum-highs': lambda n: sneakers(          # M39
        n, (GRAPE, SLATE, PARCHMENT, rgb(34, 33, 35), rgb(38, 36, 40)), warm=(.46, .40, .50), over=panels(low_guard, either(stay, strap), low_heel, ankle),
        blocks=(GRAPE, GRAPE, GRAPE, GRAPE, rgb(92, 90, 94)), make=HIGH, wall_art=rubber(rgb(34, 32, 36), top=.0315), holes=(.175, 8), sewn=SEWN),
    'cherry-racers': lambda n: sneakers(       # W20
        n, (MAROON, PARCHMENT, rgb(44, 42, 43), rgb(236, 226, 206), PARCHMENT), warm=(.52, .38, .36), over=panels(low_guard, stay, sweep, heel), blocks=(MAROON, MAROON, MAROON, MAROON, PARCHMENT),
        make=dict(proud=.0018, rows=19, sole=chunky((.034, .032, .027, .025, .026, .032), (.0025, .0030, .0020, .0030, .0040, .0040), step=.024, deep=.0022, arch_=.002, tread=.0040)),
        wall_art=rubber(top=.0240), sewn=SEWN, edge=.32),
    'lace-platforms': lambda n: sneakers(      # W21
        n, CHALK, warm=(.60, .58, .56), over=panels(low_guard, stay, strap, heel), make=dict(sole=tower(FLAT), proud=.0020, rows=19), wall_art=rubber(), sewn=SEWN, edge=.20),
    'lilac-runners': lambda n: sneakers(       # W23
        n, (SILVER, LILAC_MESH, rgb(222, 218, 230), rgb(230, 228, 232), LILAC_MESH), warm=(.54, .50, .58), over=panels(spine, toe_cap, stay, heel_clip), rough=.42,
        blocks=(SILVER, SILVER, SILVER, SILVER, LILAC_MESH), make=dict(nf=112, rows=20, proud=.0030, sole=FOAM), wall_art=wave_foam, art=mesh_holes(LILAC_MESH), sewn=SEWN, edge=.36),
    'black-combats': lambda n: sneakers(       # W24
        n, (rgb(34, 33, 35),) * 2 + (rgb(30, 29, 31), rgb(28, 27, 28), rgb(34, 33, 35)), warm=(.42, .42, .44), rough=.30, over=panels(toe_box, side, padded),
        make=dict(proud=.0016, rows=24, nf=104, high=True, sole=chunky((.052, .050, .046, .045, .047, .050), (.0085, .0080, .0070, .0080, .0090, .0095), step=.026, deep=.0060, arch_=.008, tread=.0085),
                  cords=[(np.c_[0 * np.linspace(0, np.pi, 13), .146 + .024 * np.sin(np.linspace(0, np.pi, 13)) ** .8, -.063 - .003 * (1 - np.cos(np.linspace(0, np.pi, 13)))], .0026)]),
        wall_art=rubber(top=.0400), sewn=(.012, .024, .0036), holes=(.175, 8), edge=.36),
}

PIECES = {p['name']: (lambda _, p=p: build(p)) for p in (SWEATS, TRACKS, BAGGY, CARPENTERS, FLARES, WIDE, CAMO, PARACHUTE, KNEES)}
PIECES |= {k: (lambda _, f=f: f()) for k, f in {'field-jersey': jersey, 'cobalt-trackjacket': sprint, 'sand-workjacket': yard, 'butterfly-tee': butterfly,
                                               'dice-ziphoodie': dice_hoodie, 'shearling-bomber': bomber, 'skull-tee': skull, 'moon-hoodie': moon_hoodie,
                                               'racing-jacket': racer, 'star-mockneck': mockneck, 'charm-skirt': charm_skirt, 'shearling-boots': shearling_boots}.items()} | BOOTS | SHOES
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name](name)

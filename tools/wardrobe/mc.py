"""The main character's own clothes, draped: a plain white tee, a heavy zip hoodie and washed jeans.

    python3 mc.py [mc-jeans mc-tee mc-hoodie]     (no name builds all; one or two minutes each)

Every piece can be dyed (wardrobe/rack.js). The hoodie is made in heather grey and the jeans in blue: dye takes over the
light and dark of the cloth, and black cloth has none to give. He starts in both dyed black.
"""
import sys
import numpy as np
from cloth import noise, ramp
from jackets import ARM, Cut, cords, ribbing, seams, sleeve, standoff, stitched, tee_hang, zipper
from pieces import arm, finish, line, mix, rgb, rib, tint
from tops import dressed
from trousers import build

TAU = 2 * np.pi


# ---- jeans ----------------------------------------------------------------------------------------------------
def faded(a, c, h):
    """Rubbed pale on the thighs, knees and seat, with whiskers at the hips and a honeycomb behind the knees."""
    s, t, row, col, sd, leg = (a[k] for k in ('s', 't', 'row', 'col', 'sd', 'leg'))
    front, back = a['front'] * leg, a['back'] * leg
    fleck = noise(np.c_[s, t, sd], (.0016, .0055, 1), 2)
    cloudy = noise(np.c_[s, t, sd], (.030, .055, 1), 2)
    rub = front * line(col - 11, 6.5) * (line(row - 21, 11) + .75 * line(row - 40, 6)) + .65 * back * line(col - 35, 6) * line(row - 13, 8)
    # creases worn pale where the hip bends, fanning out from the fork, and where the knee does behind
    crease = 0 * s
    for r0, tilt, w in ((4.5, .34, .75), (7.5, .25, .9), (11, .15, .8)):
        crease += front * line(row - r0 - tilt * (11 - col) - .5 * cloudy, w) * ramp(18, 13, col) * ramp(1.5, 5, col)
    for r0, tilt in ((35, .16), (38.5, -.12), (42, .14)):
        crease += .8 * back * line(row - r0 - tilt * (col - 35) - .6 * cloudy, .8) * line(col - 35, 6)
    k = np.clip(rub * (.46 + .10 * cloudy + .22 * ramp(.7, .95, a['lift'])) + .26 * crease, 0, .8) * (1 + .35 * fleck)
    c = mix(c, tint(rgb(158, 172, 186), 1 + .14 * fleck), np.clip(k, 0, .85))
    return c * (1 + .10 * fleck * leg)[:, None], h


JEANS = dict(
    name='mc-jeans', kind='jeans', cut=dict(girths=(.615, .55, .475, .44, .42, .41), slack=.06, seed=14, rows=77, cuff=0, bag=None, hem=.100, seat=.97),
    cloth=rgb(62, 82, 108), worn=rgb(112, 132, 154), thread=rgb(170, 134, 92), shade=(.40, .42, .50), stud=rgb(150, 132, 104), soft=1.8, art=faded)


# ---- tee ------------------------------------------------------------------------------------------------------
def hung_tee():
    return tee_hang('mc-tee', JEANS, body=.017, wear=.12)


def tee_paint(R, N, a):
    x, y, z = R.T
    collar = a['E'] < .0175
    knit, ribs = noise(R, (.0011, .0022, .0011), 2), rib(np.arctan2(x, z) * .078, .0030)
    hem = np.where(sleeve(R), (.44 - arm(R)[0]) * ARM, np.where(y < 1.1, y - .936, 1))
    seam = line(a['E'] - .0175, .0010)
    st = np.clip(line(hem - .020, .0007) + line(hem - .0165, .0007), 0, 1) * ~collar
    c = tint(rgb(230, 227, 224), np.where(collar, .93 + .05 * ribs, 1 + .03 * knit) - .16 * st - .25 * seam)
    h = .00008 * knit + (.0004 * ribs + .0006) * collar - .0006 * seam - .0004 * st
    c, h = stitched(c, h, np.abs(x) - (.190 + .02 * np.clip((1.44 - y) / .2, -.3, 1)), y + z, (y > 1.27) & ~collar, ())
    return dict(color=c, height=h)


def tee():
    p, mat = dressed('mc-tee', hung_tee(), tee_paint, rough=.92, shade=(.62, .60, .61))
    finish('mc-tee', [('Tee', p, mat)])


# ---- zip hoodie -----------------------------------------------------------------------------------------------
HOODIE = Cut('mc-hoodie', end=.99, cuff=.062, body=.036, arms=.020, blouse=.095, push=.120,
             front=([.93, 1.10, 1.35, 1.50], [.060, .066, .066, .056]), under=lambda: standoff(hung_tee()[2]))
HEATHER, SEAM, STEEL = rgb(126, 123, 120), rgb(150, 147, 143), rgb(196, 196, 198)


def hoodie_paint(R, N, a):
    x, y, z = R.T
    A, H = sleeve(R) & (a['K'] < .5), a['K'] > .5
    T = ~A & ~H
    rb, ribs = ribbing(R, a, HOODIE)
    fuzz = noise(R, .0012, 2)
    fleck = noise(R, (.0010, .0035, .0010), 2)                    # light and dark yarns spun together
    c = mix(tint(HEATHER, 1 + .05 * fuzz + .10 * fleck + .04 * noise(R, (.07, .10, .07), 2)), tint(HEATHER, .74 + .32 * ribs + .08 * fleck), rb)
    h = .00012 * fuzz * (1 - rb) + .0011 * ribs * rb
    F, d = T * (z > .02), HOODIE.zip(R)
    # a patch pocket each side of the zip, open along its slanted side
    ax = np.abs(x)
    pocket = np.minimum(np.minimum(np.where(y > 1.075, .108 + (1.160 - y) * .50, .150) - ax, 1.160 - y), y - .996)
    h = h + .0032 * F * ramp(-.001, .004, pocket)
    c, h = stitched(c, h, pocket, x + y, F * (d > .012), (.0028, .0085), SEAM)
    c, h = seams(c, h, R, a, HOODIE, SEAM)
    zone = T * (z > 0) * (y < 1.52)
    c, h = zipper(c, h, d, y, zone, STEEL, rgb(74, 72, 71))
    c, h = stitched(c, h, d - .0115, y, zone, (.0030,), SEAM)
    return dict(color=c, height=h)


def hoodie():
    t, h = hung_tee(), HOODIE.hang()
    p, mat = dressed('mc-hoodie', h, hoodie_paint, [(t[2], t[1].T)], rough=.94, shade=(.50, .49, .49))
    finish('mc-hoodie', [('ZipHoodie', p, mat), *cords('mc', h[2], h[1].K, .080, rgb(150, 147, 143), rgb(176, 176, 178))])


PIECES = {'mc-jeans': lambda: build(JEANS), 'mc-tee': tee, 'mc-hoodie': hoodie}
if __name__ == '__main__':
    for name in sys.argv[1:] or PIECES:
        PIECES[name]()

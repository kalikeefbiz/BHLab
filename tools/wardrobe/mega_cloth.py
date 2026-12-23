"""Mega's print and his cap: python3 tools/wardrobe/mega_cloth.py -> wardrobe/prints/mega-cap.jpg (needs numpy, scipy, pillow).
The lattice is our own (an M in a diamond), standing in for the designer pattern in the artwork. jackets.py prints it too."""
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

N = 1024
INK, WARM, TAN, GOLD, RIB = [np.array(c, np.float32) for c in ([27, 22, 21], [66, 45, 32], [178, 132, 84], [214, 160, 74], [20, 17, 17])]


def weave(h, w): return 1 + 0.035 * np.random.default_rng(3).standard_normal((h, w)).astype(np.float32)


def lattice(h, w, mmx, mmy, cell=44.0):
    """Diamond lattice with an M in every other diamond. mmx, mmy: millimetres per pixel. 0..1 ink mask."""
    S = 220; im = Image.new('L', (S, S)); d = ImageDraw.Draw(im)
    for a in (0, S):  # diamonds, drawn as pairs of thin lines, and a stud at each crossing
        for o in (-7, 7):
            d.line([(a - S / 2 + o, S / 2), (a + o, S)], fill=150, width=3); d.line([(a - S / 2 + o, S / 2), (a + o, 0)], fill=150, width=3)
            d.line([(a + S / 2 + o, S / 2), (a + o, S)], fill=150, width=3); d.line([(a + S / 2 + o, S / 2), (a + o, 0)], fill=150, width=3)
    for p in ((0, S / 2), (S, S / 2), (S / 2, 0), (S / 2, S)): d.ellipse([p[0] - 11, p[1] - 11, p[0] + 11, p[1] + 11], fill=255)
    def em(cx, cy, k):
        d.line([(cx - 24, cy + 26 * k), (cx - 24, cy - 26 * k), (cx, cy + 8 * k), (cx + 24, cy - 26 * k), (cx + 24, cy + 26 * k)], fill=255, width=10, joint='curve')
        d.line([(cx - 34, cy + 26 * k), (cx - 14, cy + 26 * k)], fill=255, width=7); d.line([(cx + 14, cy + 26 * k), (cx + 34, cy + 26 * k)], fill=255, width=7)
    em(S / 2, S / 2, 1)
    for x in (0, S):
        for y in (0, S): em(x, y, -1)
    t = gaussian_filter(np.asarray(im, np.float32) / 255, 1.2)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); u = (x * mmx / cell) % 1 * S; v = (y * mmy / cell) % 1 * S
    return map_coordinates(t, [v, u], order=1, mode='wrap')


def lay(img, mask, col): img[:] = img * (1 - mask[..., None]) + col * mask[..., None]


def band(x, a, b, s=1.5): return np.clip((x - a) / s + .5, 0, 1) * np.clip((b - x) / s + .5, 0, 1)


def cap():
    """Laid out as makers.js cap(): crown in the top 0.6 (front in the middle), brim lower left, plain lower right."""
    S = 1024; A = np.zeros((S, S, 3), np.float32); A[:] = np.array([44, 31, 24]); y, x = np.mgrid[0:S, 0:S].astype(np.float32); u, v = x / S, y / S
    lay(A, lattice(S, S, 600 / S, 260 / S, 30) * .75, np.array([112, 76, 46], np.float32))
    crown = v < .6
    for k in range(6):  # panel seams; the two beside the front panel carry the piping
        d = np.abs((u - .5 - (k + .5) / 6 + .5) % 1 - .5) * S; wide = 3.4 if k in (0, 5) else 1
        lay(A, band(d, -99, wide + 1.6) * crown, INK * .5); lay(A, band(d, -99, wide) * crown, TAN if k in (0, 5) else INK * 1.2)
    lay(A, band(np.abs(v - .012) * S, -99, 3) * 1., INK * .6)
    b = (u < .6) & (v > .6); lay(A, b * band(v * S, .945 * S, 9e9, 2), TAN)
    for q in (.70, .76, .82, .88): lay(A, b * band(np.abs(v - q) * S, -99, 1), INK * .6)
    A[(u > .62) & (v > .6)] = np.array([26, 20, 18]); A[(u > .85) & (v > .85)] = TAN
    P = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../wardrobe/prints'); os.makedirs(P, exist_ok=True)
    Image.fromarray(np.clip(A * weave(S, S)[..., None], 0, 255).astype(np.uint8)).save(P + '/mega-cap.jpg', quality=84)


if __name__ == '__main__':
    cap()

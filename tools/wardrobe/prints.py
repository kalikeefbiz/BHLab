"""Prints, patches and stones lifted off Vesper's clothing sheets as pictures with a see-through ground.

    python3 prints.py <Hood-Hero-Lab>/art/wardrobe/drop-01      -> prints/*.png  (only needed again when a sheet changes)
    python3 prints.py <Hood-Hero-Lab>/art/wardrobe/drop-02      the same for Drop 02, whose pieces are single pictures

lay(name, u, v) reads one back: u, v are 0..1 across and down the print. Returns (colour, how much it covers).
"""
import os
import sys
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import binary_closing, binary_dilation, binary_fill_holes, gaussian_filter, label, map_coordinates

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'prints')
# sheet, cell (column, row), box in the 418 px cell, how its ground is told apart, and how strongly
CUTS = {
    'dog': ('men', (1, 0), (92, 106, 316, 377), 'all', None),
    'car': ('men', (2, 0), (80, 122, 312, 318), 'far', (.05, .15)),
    'luck': ('women', (1, 0), (112, 108, 302, 314), 'pink', (.02, .12)),
    'dagger': ('men', (0, 1), (119, 94, 171, 222), 'solid', .42),
    'star': ('women', (0, 1), (146, 246, 198, 336), 'stones', (.05, .13)),
    'thorn-chest': ('women', (0, 0), (232, 92, 318, 180), 'light', (.22, .45)),
    'thorn-sleeve': ('women', (0, 0), (318, 192, 374, 352), 'light', (.22, .45)),
    'varsity-y': ('men', (2, 2), (219, 98, 286, 187), 'fill', .16),
    'dice': ('women', (2, 2), (216, 116, 276, 158), 'light', (.76, .90)),
}
# Drop 02: picture, box in it, how, how strongly. 'ink' is a black print on pale cloth: only how dark it is counts
SINGLES = {
    'yard': ('M10', (120, 78, 278, 316), 'light', (.20, .40)),
    'sun': ('M12', (86, 138, 218, 230), 'ink', (.60, .26)),
    'flame': ('M12', (253, 130, 293, 290), 'ink', (.46, .30)),
    'varsity-b': ('M13', (178, 99, 236, 176), 'solid', .42),
    'uprising': ('M14', (84, 98, 242, 300), 'light', (.20, .42)),
}
# Drop 03, the same way
THIRD = {
    'butterfly': ('W11-front', (82, 78, 212, 184), 'blue', (-.075, -.005)),
    'dice-line': ('W13-front', (174, 88, 238, 152), 'light', (.70, .84)),
    'north-star': ('W14-front', (92, 66, 188, 162), 'light', (.24, .44)),
    'skull': ('M26-front', (72, 80, 232, 292), 'all', None),
    'moon': ('M29-front', (106, 84, 238, 208), 'light', (.36, .52)),
}
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def cut(folder):
    os.makedirs(HERE, exist_ok=True)
    grid = {n: (sheet, [box[i] + 418 * cell[i % 2] for i in range(4)], how, k) for n, (sheet, cell, box, how, k) in CUTS.items()}
    if os.path.exists(f'{folder}/M25-front.png'):
        grid = THIRD
        numbers()
    elif not os.path.exists(f'{folder}/women.png'):
        lettering()
        grid = SINGLES
    for name, (sheet, box, how, k) in grid.items():
        im = Image.open(f'{folder}/{sheet}.png').convert('RGB').crop(box)
        big = im.resize((im.width * 4, im.height * 4), Image.LANCZOS).filter(ImageFilter.UnsharpMask(4, 90, 2))
        c = np.asarray(big, np.float32) / 255
        lum = c.mean(2)
        ground = np.median(np.concatenate([c[:8].reshape(-1, 3), c[:, :8].reshape(-1, 3), c[:, -8:].reshape(-1, 3)]), 0)
        far = np.linalg.norm(c - ground, axis=2)
        if how == 'all':                                             # printed edge to edge: only its sides fade out
            h, w = lum.shape
            y, x = np.mgrid[:h, :w]
            edge = np.minimum(np.minimum(x, w - 1 - x), y)
            a = ramp(0, 40, edge) * np.maximum(ramp(60, 260, edge), ramp(.06, .22, gaussian_filter(far, 2)))
        elif how in ('far', 'light', 'pink', 'blue'):
            a = ramp(*k, dict(far=far, light=lum, pink=c[..., 0] - c[..., 1], blue=c[..., 2] - c[..., 0])[how])
        elif how == 'ink':
            a = ramp(*k, lum)
            h, w = lum.shape
            y, x = np.mgrid[:h, :w]
            a = a * ~((name == 'sun') & (x < .24 * w) & (y > .70 * h))      # a scribble beside the sun
            c = np.full_like(c, .11)
        elif how == 'stones':
            a = np.clip(ramp(*k, lum - gaussian_filter(lum, 14)) * 1.2, 0, 1)
        else:                                                        # one sewn-on patch, holes and all
            m = binary_closing((lum if how == 'solid' else far) > k, iterations=5)
            m = binary_fill_holes(m) if how == 'solid' else m
            n = label(m)[0]
            a = gaussian_filter((n == np.bincount(n.ravel())[1:].argmax() + 1).astype(float), 1.5)
        n, count = label(lum > .9)                                   # not the white page beside the garment
        rim = set(np.unique(np.r_[n[0], n[-1], n[:, 0], n[:, -1]])) - {0}
        page = np.isin(n, [k for k in rim if (n == k).sum() > 900])
        if how != 'all':
            a = a * ~binary_dilation(page, iterations=14)
        Image.fromarray((np.dstack([c, a]) * 255).round().astype(np.uint8), 'RGBA').save(f'{HERE}/{name}.png')


def lettering(word='DUSK', big=8):
    """The arched college letters of M12, drawn again: on the picture the hood's cords hang across them."""
    # strokes on a 60 x 100 letter, 0 at the top; every letter is black with a thin pale line inside its edge
    L = {
        'D': [[(0, 0), (42, 0), (60, 18), (60, 82), (42, 100), (0, 100), (0, 84), (7, 84), (7, 16), (0, 16)], [(26, 17), (35, 17), (41, 24), (41, 76), (35, 83), (26, 83)]],
        'U': [[(-3, 0), (27, 0), (27, 16), (22, 16), (22, 74), (28, 82), (36, 82), (42, 74), (42, 16), (37, 16), (37, 0), (67, 0), (67, 16), (61, 16), (61, 82), (45, 100), (19, 100), (3, 82), (3, 16), (-3, 16)]],
        'S': [[(17, 0), (38, 0), (44, 6), (44, 0), (59, 0), (59, 32), (43, 32), (41, 23), (35, 17), (25, 17), (20, 22), (20, 31), (25, 37), (46, 43), (61, 57), (61, 83), (45, 100), (22, 100), (16, 94), (16, 100), (1, 100), (1, 67), (17, 67), (19, 76), (26, 83), (36, 83), (42, 78), (42, 68), (37, 62), (15, 56), (1, 43), (1, 17)]],
        'K': [[(0, 0), (31, 0), (31, 16), (26, 16), (26, 42), (42, 16), (37, 16), (37, 0), (66, 0), (66, 16), (61, 16), (43, 45), (62, 84), (68, 84), (68, 100), (39, 100), (39, 84), (42, 84), (32, 62), (26, 71), (26, 84), (31, 84), (31, 100), (0, 100), (0, 84), (7, 84), (7, 16), (0, 16)]],
    }
    W, H = 72 * len(word) * big // 2, 150 * big // 2
    im = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(im)
    for i, ch in enumerate(word):
        for k, ring in enumerate(L[ch]):
            # an arch: each point drops with its distance from the middle, the feet more than the tops
            pts = [(72 * i + 5 + x, y) for x, y in ring]
            fine = [(a[0] + (b[0] - a[0]) * t / 8, a[1] + (b[1] - a[1]) * t / 8) for a, b in zip(pts, pts[1:] + pts[:1]) for t in range(8)]
            mid = 36 * len(word)
            d.polygon([(x * big / 2, (y + 42 * ((x - mid) / mid) ** 2 + 3) * big / 2) for x, y in fine], fill=0 if k else 255)
    a = np.asarray(im) > 127
    from scipy.ndimage import distance_transform_edt
    deep = distance_transform_edt(a) / (big / 2)
    shade = .11 + .20 * np.exp(-((deep - 3.2) / .8) ** 2)
    Image.fromarray((np.dstack([shade] * 3 + [gaussian_filter(a * 1., 1.2)]) * 255).round().astype(np.uint8), 'RGBA').save(f'{HERE}/{word.lower()}.png')


def numbers(big=6):
    """The numbers of Drop 03: square block sevens for the jersey, and the racing jacket's cut-cornered 08."""
    seven = [(0, 0), (60, 0), (60, 20), (36, 82), (48, 82), (48, 100), (6, 100), (6, 82), (15, 82), (37, 22), (17, 22), (17, 33), (0, 33)]
    box = lambda x, y, w, h, c: [(x + c, y), (x + w - c, y), (x + w, y + c), (x + w, y + h - c), (x + w - c, y + h), (x + c, y + h), (x, y + h - c), (x, y + c)]
    for name, wide, rings in (('77', 132, [[(x + 3 + 66 * k, y + 3) for x, y in seven] for k in (0, 1)]),
                              ('08', 134, [box(3, 3, 60, 100, 13), box(23, 21, 20, 64, 5), box(70, 3, 60, 100, 13), box(90, 20, 20, 24, 4), box(90, 61, 20, 24, 4)])):
        im = Image.new('L', (wide * big, 106 * big), 0)
        d = ImageDraw.Draw(im)
        for r in rings:
            inside = im.getpixel((int(sum(x for x, _ in r) / len(r) * big), int(sum(y for _, y in r) / len(r) * big))) > 0
            d.polygon([(x * big, y * big) for x, y in r], fill=0 if inside and name == '08' else 255)
        a = gaussian_filter(np.asarray(im) / 255., 1.2)
        Image.fromarray((np.dstack([np.ones_like(a)] * 3 + [a]) * 255).round().astype(np.uint8), 'RGBA').save(f'{HERE}/{name}.png')


@lru_cache(None)
def _read(name):
    a = np.asarray(Image.open(f'{HERE}/{name}.png'), np.float32) / 255
    return a[..., :3], a[..., 3]


def lay(name, u, v, on=True):
    c, a = _read(name)
    h, w = a.shape
    at = [np.clip(v, 0, 1) * (h - 1), np.clip(u, 0, 1) * (w - 1)]
    pick = lambda s: map_coordinates(s, at, order=1, mode='nearest')
    inside = (u > 0) & (u < 1) & (v > 0) & (v < 1) & on
    return np.stack([pick(c[..., k]) for k in range(3)], 1), np.where(inside, pick(a), 0)


if __name__ == '__main__':
    cut(sys.argv[1])

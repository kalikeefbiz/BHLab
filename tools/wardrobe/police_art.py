"""The Stixx City Police marks, drawn in code: python3 police_art.py  -> prints/police-*.png and wardrobe/prints/patrol-cap.jpg

The department is made up, and so are its shield, its crossed emblem and its lettering (Keith's picture of 2026-12-28).
"""
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter
from prints import HERE

IVORY, OXBLOOD, GOLD, DARK = (232, 220, 196), (92, 26, 38), (206, 158, 92), (34, 26, 24)
BIG = 4                                    # drawn this much larger, then brought down

# strokes on a letter 4 wide and 6 tall, 0 at the top left
CUT = .8
LETTERS = {
    'S': [[(4, 1.1), (4, CUT), (4 - CUT, 0), (CUT, 0), (0, CUT), (0, 2.2), (CUT, 3), (4 - CUT, 3), (4, 3.8), (4, 6 - CUT), (4 - CUT, 6), (CUT, 6), (0, 6 - CUT), (0, 4.9)]],
    'T': [[(-.2, 0), (4.2, 0)], [(2, 0), (2, 6.35)]],
    'I': [[(0, -.35), (0, 6.35)]],
    'X': [[(-.05, -.3), (4.05, 6.3)], [(4.05, -.3), (-.05, 6.3)]],
    'P': [[(0, 6.35), (0, 0), (4 - CUT, 0), (4, CUT), (4, 2.7), (4 - CUT, 3.5), (0, 3.5)]],
    'O': [[(CUT, 0), (4 - CUT, 0), (4, CUT), (4, 6 - CUT), (4 - CUT, 6), (CUT, 6), (0, 6 - CUT), (0, CUT), (CUT, 0), (2, 0)]],
    'L': [[(0, -.35), (0, 6), (3.9, 6)]],
    'C': [[(4, 1.5), (4, CUT), (4 - CUT, 0), (CUT, 0), (0, CUT), (0, 6 - CUT), (CUT, 6), (4 - CUT, 6), (4, 6 - CUT), (4, 4.5)]],
    'E': [[(3.9, 0), (0, 0), (0, 6), (3.9, 6)], [(0, 3), (3.4, 3)]],
    'N': [[(0, 6.35), (0, 0), (4, 6), (4, -.35)]],
    'A': [[(0, 6.35), (0, 1.2), (1.2, 0), (2.8, 0), (4, 1.2), (4, 6.35)], [(0, 3.8), (4, 3.8)]],
    'R': [[(0, 6.35), (0, 0), (4 - CUT, 0), (4, CUT), (4, 2.6), (4 - CUT, 3.4), (0, 3.4)], [(2, 3.4), (4, 6.3)]],
    'D': [[(0, 0), (3, 0), (4, 1), (4, 5), (3, 6), (0, 6), (0, 0), (2, 0)]],
    'V': [[(-.1, -.3), (2, 6), (4.1, -.3)]],
    'M': [[(0, 6.35), (0, 0), (2.3, 3.6), (4.6, 0), (4.6, 6.35)]],
    '.': [[(0, 5.95), (0, 6.35)]],
}
WIDE = {'I': 0, 'M': 4.6, '.': 0, ' ': 1.0}


def write(d, word, x0, y0, wide, tall, colour, thick=.21):
    """A word filling the box, in the department's square lettering."""
    gap = 1.75
    total = sum(WIDE.get(c, 4) + gap for c in word) - gap + 1.2
    kx, ky = wide / total, tall / 7.2
    w = max(1, int(thick * tall))
    x = .6
    for c in word:
        for s in LETTERS.get(c, []):
            q = [(x0 + (x + u) * kx, y0 + (.6 + v) * ky) for u, v in s]
            d.line(q, fill=colour, width=w, joint='curve')
        x += WIDE.get(c, 4) + gap


def shield(x0, y0, w, h, inset=0.):
    """A shield with a flat top, straight sides and a point."""
    q = [(.06, 0), (.5, .035), (.94, 0), (1, .05), (.985, .62), (.92, .72), (.5, 1), (.08, .72), (.015, .62), (0, .05)]
    c = np.array([.5, .45])
    return [tuple(np.array([x0, y0]) + (c + (np.array(p) - c) * (1 - inset * np.array([1, w / h]))) * [w, h]) for p in q]


def emblem(d, x0, y0, w, h, field, metal=GOLD):
    """The crossed bars in their shield."""
    d.polygon(shield(x0, y0, w, h), fill=metal)
    d.polygon(shield(x0, y0, w, h, .20), fill=field)
    cx, cy = x0 + w * .5, y0 + h * .42

    def ray(dx, dy, a, b):
        n = np.array([-dy, dx]) / np.hypot(dx, dy)
        p, q = np.array([cx, cy]), np.array([cx + dx * w, cy + dy * h])
        d.polygon([tuple(v) for v in (p + n * a * w, q + n * b * w, q - n * b * w, p - n * a * w)], fill=metal)
    for dx, dy in ((-.36, -.30), (.36, -.30), (-.34, .24), (.34, .24)):
        ray(dx, dy, .040, .085)
    d.rectangle([cx - w * .052, cy + h * .13, cx + w * .052, cy + h * .47], fill=metal)
    d.polygon([(cx - w * .05, cy - h * .13), (cx + w * .05, cy - h * .13), (cx, cy - h * .06)], fill=metal)


def badge(im, d, x0, y0, w, h):
    """The badge: prints/police-badge-art.png if somebody drew one (a cut-out PNG, upright), or the emblem in code."""
    art = f'{HERE}/police-badge-art.png'
    if not os.path.exists(art):
        return emblem(d, x0, y0, w, h, DARK)
    a = Image.open(art).convert('RGBA'); a = a.crop(a.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox())
    k = min(w / a.width, h / a.height); a = a.resize((round(a.width * k), round(a.height * k)), Image.LANCZOS)
    im.alpha_composite(a, (int(x0 + (w - a.width) / 2), int(y0 + (h - a.height) / 2)))


def wheel(d, cx, cy, r, field, metal=GOLD):
    """The cap's round badge: rays out of the middle."""
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=metal)
    d.ellipse([cx - r * .84, cy - r * .84, cx + r * .84, cy + r * .84], fill=field)
    for k in range(12):
        a = k * np.pi / 6
        u, n = np.array([np.sin(a), -np.cos(a)]), np.array([np.cos(a), np.sin(a)])
        wide = .085 if k % 2 == 0 else .05
        d.polygon([tuple(np.array([cx, cy]) + v * r) for v in (n * .03, u * .88 + n * wide, u * .88 - n * wide, -n * .03)], fill=metal)
    d.ellipse([cx - r * .15, cy - r * .15, cx + r * .15, cy + r * .15], fill=metal)


def sheet(w, h):
    im = Image.new('RGBA', (w * BIG, h * BIG), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def save(name, im):
    a = np.asarray(im.resize((im.width // BIG, im.height // BIG), Image.LANCZOS), np.float32) / 255
    # carry each colour out past its edge, or the clear black round it creeps in when it is laid on
    solid = np.asarray(im.resize((im.width // BIG, im.height // BIG), Image.NEAREST))[..., 3] > 200
    at = distance_transform_edt(~solid, return_indices=True)[1]
    near = np.asarray(im.resize((im.width // BIG, im.height // BIG), Image.NEAREST), np.float32)[..., :3] / 255
    c = np.where((a[..., 3:] > .98), a[..., :3], near[at[0], at[1]])
    Image.fromarray((np.dstack([c, a[..., 3]]) * 255).round().astype(np.uint8), 'RGBA').save(f'{HERE}/police-{name}.png')


def words(name, lines, colour, bar=False):
    """Lines of lettering, each (word, height), over an oxblood bar."""
    W = 512
    H = sum(h for _, h in lines) + 14 * len(lines) + (54 if bar else 0)
    im, d = sheet(W, H)
    y = 4
    for word, h in lines:
        write(d, word, 0, y * BIG, W * BIG, h * BIG, colour, .165)
        y += h + 14
    if bar:
        d.rectangle([10 * BIG, (y + 8) * BIG, (W - 10) * BIG, (y + 44) * BIG], fill=(104, 32, 44))
        d.line([(10 * BIG, (y + 26) * BIG), ((W - 10) * BIG, (y + 26) * BIG)], fill=(66, 18, 28), width=3 * BIG)
    save(name, im)


def cap_sheet():
    """Top half: the band all round, front in the middle. Below it the crown's side, its top, and the peak."""
    W, H = 2048, 1024
    im = Image.new('RGB', (W * 2, H * 2), (222, 208, 180))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W * 2, 300 * 2], fill=OXBLOOD)                       # band
    word = Image.new('L', (2400, 290), 0)                                   # the band is squeezed sideways on the sheet, so its lettering is too
    write(ImageDraw.Draw(word), 'STIXX POLICE', 0, 0, 2400, 290, 255, .17)
    im.paste(IVORY, (int(W - 620), 76 * 2), word.resize((1240, 296), Image.LANCZOS))
    d.rectangle([0, 700 * 2, 1024 * 2, H * 2], fill=(38, 26, 22))           # peak
    d.rectangle([1024 * 2, 700 * 2, W * 2, H * 2], fill=(30, 24, 22))       # lining and edge
    wheel(d, 1200 * 2, 862 * 2, 150 * 2, DARK)
    d.rectangle([1700 * 2, 720 * 2, 2040 * 2, 1010 * 2], fill=(214, 164, 92))   # cord
    a = np.asarray(im.resize((W, H), Image.LANCZOS), np.float32)
    rng = np.random.default_rng(4)
    cloth = gaussian_filter(rng.normal(0, 1, (H, W)), .8)
    cloth /= cloth.std()
    a[:700] *= (1 + .020 * cloth[:700])[..., None]
    y = np.arange(H)
    a[:300] *= (1 - .35 * np.exp(-((y[:300] - 6) / 7.) ** 2) - .35 * np.exp(-((y[:300] - 294) / 7.) ** 2))[:, None, None]
    a[300:700] *= (1 - .22 * np.exp(-((y[300:700] - 304) / 9.) ** 2) - .16 * np.exp(-((y[300:700] - 520) / 5.) ** 2))[:, None, None]
    a[700:, :1024] *= (1 + .10 * np.exp(-((y[700:] - 1000) / 10.) ** 2))[:, None, None]
    out = os.path.join(HERE, '..', '..', '..', 'wardrobe', 'prints', 'patrol-cap.jpg')
    Image.fromarray(a.clip(0, 255).astype(np.uint8)).resize((1024, 512), Image.LANCZOS).save(out, quality=90)


if __name__ == '__main__':
    words('stixx', [('STIXX', 150), ('POLICE', 128)], IVORY)
    words('narcotics', [('STIXX', 150), ('POLICE', 128), ('NARCOTICS', 74)], IVORY, True)
    words('detective', [('STIXX', 150), ('POLICE', 128), ('DETECTIVE', 74)], IVORY, True)
    im, d = sheet(256, 320)                                       # badge
    badge(im, d, 4 * BIG, 4 * BIG, 248 * BIG, 312 * BIG)
    save('badge', im)
    im, d = sheet(320, 440)                                       # shoulder patch
    d.polygon(shield(4 * BIG, 4 * BIG, 312 * BIG, 432 * BIG), fill=GOLD)
    d.polygon(shield(4 * BIG, 4 * BIG, 312 * BIG, 432 * BIG, .085), fill=OXBLOOD)
    write(d, 'STIXX', 46 * BIG, 42 * BIG, 228 * BIG, 74 * BIG, IVORY, .17)
    write(d, 'POLICE', 46 * BIG, 122 * BIG, 228 * BIG, 66 * BIG, IVORY, .17)
    badge(im, d, 92 * BIG, 204 * BIG, 136 * BIG, 178 * BIG)
    save('patch', im)
    im, d = sheet(420, 250)                                       # the ivory plate on the patrol sash
    d.rounded_rectangle([4 * BIG, 4 * BIG, 416 * BIG, 246 * BIG], 14 * BIG, fill=IVORY)
    write(d, 'STIXX', 30 * BIG, 26 * BIG, 360 * BIG, 100 * BIG, OXBLOOD, .18)
    write(d, 'POLICE', 30 * BIG, 134 * BIG, 360 * BIG, 88 * BIG, OXBLOOD, .18)
    save('plate', im)
    im, d = sheet(420, 100)                                       # name tag: many officers share the shirt, so it says the job
    d.rounded_rectangle([3 * BIG, 3 * BIG, 417 * BIG, 97 * BIG], 6 * BIG, fill=GOLD)
    d.rounded_rectangle([10 * BIG, 10 * BIG, 410 * BIG, 90 * BIG], 4 * BIG, fill=DARK)
    write(d, 'PATROL', 34 * BIG, 24 * BIG, 352 * BIG, 54 * BIG, IVORY, .17)
    save('name', im)
    cap_sheet()

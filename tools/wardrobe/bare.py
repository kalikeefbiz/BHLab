"""Bare skin without tattoos, for anyone in a sleeveless top: python3 bare.py -> wardrobe/bare-arms.glb, bare-chest.glb

bare-chest is what shows in the opening of a jacket worn over one: no shoulders, so nothing can come through the sleeves.
"""
import numpy as np
from cloth import clip
from pieces import finish, skin_piece

# The main character's neck leans forward, so behind it the skin comes 4 cm further in (../mc-likeness/nape.py is the other half).
NECK = [0, 45, 60, 75, 90, 105, 120, 135, 150, 180], [.0545, .052, .060, .066, .0613, .0518, .045, .042, .0375, .034]
m, material = skin_piece(-1, 0, True, neck=NECK)
finish('bare-arms', [('Skin', m, material)])
finish('bare-chest', [('Skin', clip(m, lambda P: .118 - np.abs(P[:, 0])), material)])

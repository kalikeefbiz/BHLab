"""Bare skin without tattoos, for anyone in a sleeveless top: python3 bare.py -> wardrobe/bare-arms.glb, bare-chest.glb

bare-chest is what shows in the opening of a jacket worn over one: no shoulders, so nothing can come through the sleeves.
"""
import numpy as np
from cloth import clip
from pieces import finish, skin_piece

m, material = skin_piece(-1, 0, True)
finish('bare-arms', [('Skin', m, material)])
finish('bare-chest', [('Skin', clip(m, lambda P: .118 - np.abs(P[:, 0])), material)])

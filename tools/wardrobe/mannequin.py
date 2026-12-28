"""A plain figure to show clothes on before somebody's head is made: python3 mannequin.py -> gang/people/mannequin.glb"""
import json
import os
import struct
import numpy as np
from cloth import Source, clip, ramp, write
from pieces import ASTRA, ROOT, rgb, slim_neck

GREY = rgb(150, 138, 128)


def one_mesh(path, name):
    """Join the meshes of this name into one with several materials, as the characters' own files have it: the wardrobe finds
    'Base/tee' by the name of the mesh, and a second mesh of the same name would be given another."""
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    j, rest = json.loads(raw[20:20 + n]), raw[20 + n:]
    first, *more = [k for k, m in enumerate(j['meshes']) if m['name'] == name]
    for k in more:
        j['meshes'][first]['primitives'] += j['meshes'][k]['primitives']
    for node in [q for q in j['nodes'] if q.get('mesh') in more]:
        j['scenes'][0]['nodes'].remove(j['nodes'].index(node))
        del node['mesh'], node['skin']
        node['name'] = 'Unused'
    j['meshes'] = [m for k, m in enumerate(j['meshes']) if k not in more]
    for node in j['nodes']:
        if 'mesh' in node:
            node['mesh'] -= sum(k < node['mesh'] for k in more)
    text = json.dumps(j, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 20 + len(text) + len(rest)) + struct.pack('<I', len(text)) + b'JSON' + text + rest)

if __name__ == '__main__':
    body = Source(os.path.join(ROOT, 'bodies', 'base.glb'))
    head = clip(ASTRA.part('A01').weld().smooth_normals(), lambda P: np.minimum(P[:, 1] - 1.39, .034 - np.abs(P[:, 0]) + 1.1 * np.maximum(P[:, 1] - 1.41, 0)))
    in_ = head.P - head.N * (.004 * ramp(1.46, 1.42, head.P[:, 1]))[:, None]
    head.a['P'] = in_ + (slim_neck(in_) - in_) * ramp(1.575, 1.525, in_[:, 1])[:, None]     # a neck as slim as the characters'
    plain = lambda name, m, colour=GREY, rough=.6: (name, m, dict(name={'Base': 'thread', 'Arms': 'tee'}.get(name, 'skin'), factor=colour, rough=rough))
    parts = [plain('Head', head), plain('Hands', body.part('Hands', 'skin')), plain('Base', body.part('Base', 'thread'), rgb(24, 23, 25))]
    path = os.path.join(ROOT, 'gang', 'people', 'mannequin.glb')
    write(path, [*parts, ('Base', body.part('Base', 'tee'), dict(name='tee', factor=GREY, rough=.6))], body)
    one_mesh(path, 'Base')

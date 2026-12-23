"""Soft shadow for cloth: how open each point is to the sky and the room, 0 (deep in a fold) to 1. Needs `pip install embreex`."""
import numpy as np
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from cloth import unit


def openness(P, N, meshes, rays=160, reach=.16, seed=1):
    """P, N (n,3); meshes [(P, T)] that cast. Rays lean toward the normal; near hits darken more than far ones."""
    scene = rtcore_scene.EmbreeScene()
    for q, t in meshes:
        TriangleMesh(scene, q[t].astype(np.float32))
    i = np.arange(rays) + .5
    r, a = np.sqrt(i / rays), i * np.pi * (3 - 5 ** .5)
    d = np.c_[r * np.cos(a), r * np.sin(a), np.sqrt(1 - i / rays)]
    n = unit(N)
    u = unit(np.cross(n, np.where(np.abs(n[:, :1]) > .7, [[0, 1., 0]], [[1., 0, 0]])))
    v = np.cross(n, u)
    out = np.zeros(len(P))
    turn = np.random.default_rng(seed).random(len(P)) * 2 * np.pi
    c, s = np.cos(turn), np.sin(turn)
    o = (P + n * .0012).astype(np.float32)
    for k in d:
        w = u * (k[0] * c - k[1] * s)[:, None] + v * (k[0] * s + k[1] * c)[:, None] + n * k[2]
        t = scene.run(o, w.astype(np.float32), query='DISTANCE')
        out += np.clip(t / reach, 0, 1) ** .7
    return out / rays

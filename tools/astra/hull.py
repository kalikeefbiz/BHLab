"""Derive a sparse support cloud from the mobile bind. Positions are mm."""
from landmarks import bones,np
from itertools import product
import json
body=np.load('/tmp/fieldBound.npz')
v=body['v']
j,w=body['j'],body['w']
directions=np.array([d for d in product([-1,0,1],repeat=3) if any(d)])
# Denser normals at the load-bearing contact regions. Integer lattice
# directions on a cube cover sagittal, frontal and diagonal extremes.
fine=np.array([d for d in product(range(-2,3),repeat=3) if max(map(abs,d))==2])
samples=[]
for i,name in enumerate(bones):
    mask=np.where(j[:,0]==i)[0]
    if not len(mask):continue
    axes=directions if any(n in name for n in ['index','middle','ring','little','thumb']) else fine
    indices=np.unique(mask[np.argmax(v[mask]@axes.T,axis=0)])
    for k in indices:
        weights=(w[k]*255).round().astype(int)
        weights[0]+=255-weights.sum()
        samples.append([*np.round(v[k]*1000).astype(int).tolist(),*j[k].tolist(),*weights.tolist()])
print(len(samples),'contact samples')
with open('character/3/support.json','w') as out:json.dump(samples,out,separators=(',',':'))

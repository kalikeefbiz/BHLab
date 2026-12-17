# map MediaPipe landmarks found on the base-head render back onto the base mesh (triangle + barycentric)
import bpy,json,numpy as np,sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
d=np.load('/tmp/qn/base.npz');V=d['V'];F=d['F'];body=d['body'];eye=np.load('/tmp/qn/eye.npy')
tris=[]
for q in F:
  if not all(body[q]|eye[q]):continue
  a,b,c,e=q
  tris.append((a,b,c))
  if e!=a: tris.append((a,c,e))
tris=np.array(tris)
bvh=BVHTree.FromPolygons([Vector(v) for v in V],tris.tolist())
L=np.array(json.load(open('/tmp/qn/lm_base.json'))['/tmp/qn/base_front.png']['lm'])
OVAL=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
out=[]
for i,(u,v,_) in enumerate(L[:468]):
  if i in OVAL:continue
  x=(u/800-0.5)*0.30;z=1.60-(v/800-0.5)*0.30
  hit,n,fi,dist=bvh.ray_cast(Vector((x,-1.0,z)),Vector((0,1,0)))
  if hit is None:continue
  t=tris[fi];A,B,C=V[t];P=np.array(hit)
  M=np.c_[B-A,C-A];l=np.linalg.lstsq(M,P-A,rcond=None)[0];bc=np.array([1-l.sum(),l[0],l[1]])
  out.append({'lm':i,'tri':t.tolist(),'bc':bc.tolist()})
# eye contours: tie to the eyelid rim (edge of the eye hole in the skin), not to the eyeball behind it
EYE=[33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246,263,249,390,373,374,380,381,382,362,398,384,385,386,387,388,466]
rim=[]
for sgn in (1,-1):
  ev=np.where(eye&(np.sign(V[:,0])==sgn))[0];c=V[ev].mean(0);r=np.linalg.norm(V[ev]-c,axis=1).mean()
  dd=np.linalg.norm(V-c,axis=1);rim+=list(np.where(body&(np.abs(dd-r)<0.003)&(V[:,1]<c[1]-0.3*r))[0])
rim=np.array(rim)
print('rim verts',len(rim))
out=[o for o in out if o['lm'] not in EYE]
for i in EYE:
  u,v,_=L[i];x=(u/800-0.5)*0.30;z=1.60-(v/800-0.5)*0.30
  k=rim[np.argmin((V[rim,0]-x)**2+(V[rim,2]-z)**2)]
  out.append({'lm':i,'tri':[int(k),int(k),int(k)],'bc':[1.0,0.0,0.0]})
json.dump(out,open('/tmp/qn/corr.json','w'));print('correspondences',len(out))

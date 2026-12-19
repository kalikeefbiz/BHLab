import math
"""Likeness head v2 on the MC 03 body, one continuous neck (2026-12-16).
The old MC 03 neck is deleted. The new head's skin is cut level at CUT, lowered by DZ, and its
bottom edge is extended in RINGS down to the shoulders (ZB), following the old neck's surface so it
seats into the same opening in the body. Extension faces reuse the UVs of the edge above them."""
import bpy,bmesh,os,math,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
E=lambda k,d:float(os.environ.get(k,d))
CUT,DZ,ZB,G,RINGS=E("CUT",1.586),E("DZ",-0.025),E('ZB',1.462),E('G',1.10),int(E('RINGS',10))
HAIR=os.environ.get('HAIR','cards')
bpy.ops.wm.read_factory_settings(use_empty=True)
WORK=os.environ.get('WORK','/tmp/work')
bpy.ops.import_scene.gltf(filepath=os.environ.get('BASE',WORK+'/tex.glb'))
arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
H=bpy.data.objects['Head']; C=bpy.data.objects['Curls']
HEAD_BLEND=os.environ.get('HEAD_BLEND','/home/user/Hood-Hero-Lab/art/source/hood-hero/protagonist-mc/likeness-v1/mc_body_v2.blend')
HEAD_OBJECT=os.environ.get('HEAD_OBJECT','MC_Head')
with bpy.data.libraries.load(HEAD_BLEND) as (s,d): d.objects=[HEAD_OBJECT]
nh=d.objects[0]; bpy.context.scene.collection.objects.link(nh)
mw=nh.matrix_world.copy(); nh.parent=None; nh.matrix_world=mw; nh.modifiers.clear()
for g in list(nh.vertex_groups): nh.vertex_groups.remove(g)
for o in bpy.context.selected_objects: o.select_set(False)
bpy.context.view_layer.objects.active=nh; nh.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
for o in list(bpy.data.objects):
  if o.name.startswith('GameRig'): bpy.data.objects.remove(o)
def dup(o):
  c=o.copy(); c.data=o.data.copy(); c.modifiers.clear(); c.parent=None; bpy.context.scene.collection.objects.link(c); return c
Hsrc=dup(H); Csrc=dup(C)
# old neck surface (below the jaw) as the guide for the extension
HV=np.array([v.co[:] for v in H.data.vertices])
nk=HV[(HV[:,2]>1.50)&(HV[:,2]<1.56)&(np.abs(HV[:,0])<0.07)]
AXY=float((nk[:,1].min()+nk[:,1].max())/2); print('axis',AXY)
bmo=bmesh.new(); bmo.from_mesh(H.data)
bmesh.ops.delete(bmo,geom=[f for f in bmo.faces if max(v.co.z for v in f.verts)>1.585],context='FACES')
bvO=BVHTree.FromBMesh(bmo); ZTOP_OLD=1.58
def r_old(z,d):
  hit,n,i,dist=bvO.ray_cast(Vector((0,AXY,min(z,ZTOP_OLD-0.004))),d)
  return None if hit is None else Vector((hit.x,hit.y-AXY,0)).length
# 1. cut the new skin level at CUT; cards: drop the scan hair
bm=bmesh.new(); bm.from_mesh(nh.data)
if HAIR=='cards':
  bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index!=0],context='FACES')
sk=[f for f in bm.faces if f.material_index==0]
g=list({e for f in sk for e in f.edges})+sk+list({v for f in sk for v in f.verts})
bmesh.ops.bisect_plane(bm,geom=g,plane_co=(0,0,CUT),plane_no=(0,0,1))
bm.faces.ensure_lookup_table()
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index==0 and sum(v.co.z for v in f.verts)/len(f.verts)<CUT],context='FACES')
bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
if HAIR!='cards':
  NAPE=E('NAPE',1.64)
  shard=[f for f in bm.faces if f.material_index!=0 and f.calc_center_median().z<NAPE
         and f.calc_center_median().y>AXY-0.01
         and Vector((f.calc_center_median().x,f.calc_center_median().y-AXY,0)).length<(E('NAPER',0.085) if f.calc_center_median().z>E('NAPE2',1.62) else 0.12)]
  bmesh.ops.delete(bm,geom=shard,context='FACES')
  bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
  print('nape shards removed',len(shard))
if os.environ.get('PROBE'):
  hf=[f for f in bm.faces if f.material_index!=0]
  low=[f for f in hf if f.calc_center_median().z<1.68 and f.calc_center_median().y>AXY]
  zs=sorted(f.calc_center_median().z for f in low)
  print('PROBE back hair faces below 1.68:',len(low),'zmin',zs[:3] if zs else None)
  import collections
  hist=collections.Counter(round(f.calc_center_median().z,2) for f in low); print('PROBE hist',sorted(hist.items())[:12])
  rr=[Vector((f.calc_center_median().x,f.calc_center_median().y-AXY,0)).length for f in low if f.calc_center_median().z<1.62]
  print('PROBE r of those below 1.62',np.percentile(rr,[0,50,100]) if rr else None)
# 2. lower the whole new head
for v in bm.verts: v.co.z+=DZ
zc=CUT+DZ
# 3. bottom boundary loop of the skin
# drop small skin fragments (patches under the hair at the nape), keep the main skin surface
bm.faces.ensure_lookup_table(); seen=set(); comps=[]
for f in bm.faces:
  if f.material_index!=0 or f in seen: continue
  comp=[f]; st=[f]; seen.add(f)
  while st:
    g=st.pop()
    for e in g.edges:
      for h in e.link_faces:
        if h.material_index==0 and h not in seen: seen.add(h); st.append(h); comp.append(h)
  comps.append(comp)
comps.sort(key=len,reverse=True)
frag=[f for c in comps[1:] if len(c)<E('FRAG_KEEP',1e9) for f in c]   # FRAG_KEEP: keep skin pieces this big (scan heads)
bmesh.ops.delete(bm,geom=frag,context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
print('skin fragments removed',len(frag),'main',len(comps[0]))
cand=[e for e in bm.edges if e.is_boundary and all(abs(v.co.z-zc)<1e-4 for v in e.verts) and e.link_faces[0].material_index==0]
# group into loops, keep the longest
left=set(cand); loops=[]
while left:
  e=left.pop(); loop={e}; st=[e]
  while st:
    x=st.pop()
    for v in x.verts:
      for y in v.link_edges:
        if y in left: left.discard(y); loop.add(y); st.append(y)
  loops.append(loop)
loops.sort(key=lambda l:sum(e.calc_length() for e in l),reverse=True)
bnd=list(loops[0]); print('loops',[len(l) for l in loops[:5]])
print('boundary edges',len(bnd))
uvl=bm.loops.layers.uv.active
# per boundary edge: the UVs of its two verts in the face above
rings={}  # vert -> list of new verts down the column
def column(v):
  if v in rings: return rings[v]
  d=Vector((v.co.x,v.co.y-AXY,0)); r0=d.length; d.normalize(); col=[v]
  for k in range(1,RINGS+1):
    t=k/RINGS; z=zc+(ZB-zc)*t
    ro=r_old(z,d); ro=(ro if ro else r0)*(1+(G-1)*min(1,t*1.6))
    T0=E('T0',0.45); u=min(1,max(0,(t-T0)/(1-T0))); s=u*u*(3-2*u); r=r0+(ro-r0)*s   # stay on the head's own neck line until under the collar
    col.append(bm.verts.new((d.x*r,AXY+d.y*r,z)))
  rings[v]=col; return col
newf=[]
for e in bnd:
  f=e.link_faces[0]; a,b=e.verts
  la=next(l for l in f.loops if l.vert==a); lb=next(l for l in f.loops if l.vert==b)
  # keep the winding opposite to the face above
  if la.link_loop_next.vert==b: a,b,la,lb=b,a,lb,la
  ca,cb=column(a),column(b)
  for k in range(RINGS):
    nf=bm.faces.new((ca[k],cb[k],cb[k+1],ca[k+1])); nf.material_index=0; nf.smooth=True
    for l in nf.loops:
      l[uvl].uv=(la if l.vert in ca else lb)[uvl].uv
    newf.append(nf)
bm.normal_update()
# UVs: each extension point samples the real neck skin a little above the cut (depth D below the
# cut -> height SQ*D above it), one source triangle per face so no face spans two texture islands
# relax the extension around the neck so the old neck's bumps don't show as vertical ridges
ext=[v for cl in rings.values() for v in cl[1:]]
for _ in range(int(E('RELAX',12))):
  bmesh.ops.smooth_vert(bm,verts=ext,factor=0.5,use_axis_x=True,use_axis_y=True,use_axis_z=False)
bm.normal_update()
from mathutils.geometry import barycentric_transform
# Neck skin: the extension gets its own painted patch in an unused part of the skin texture.
# Each column of the patch is one direction around the neck, coloured with the real skin just above
# the cut in that direction, so the join is seamless and nothing (shadow, beard, hair) is borrowed.
tmp=bm.copy(); bmesh.ops.delete(tmp,geom=[f for f in tmp.faces if f.material_index!=0 or f.index>=len(bm.faces)-len(newf)],context='FACES')
bmesh.ops.triangulate(tmp,faces=tmp.faces); tmp.faces.ensure_lookup_table(); tuv=tmp.loops.layers.uv.active
bvK=BVHTree.FromBMesh(tmp)
mat=nh.data.materials[0]
imgs={n.image.name:n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'}
IB=next(i for k,i in imgs.items() if 'Base' in k); IN=next(i for k,i in imgs.items() if 'Normal' in k)
S=IB.size[0]
def pix(img):
  a=np.empty(S*S*4,np.float32); img.pixels.foreach_get(a); return a.reshape(S,S,4)
PB=pix(IB); PN=pix(IN)
def uvhit(o,d):
  h,n,fi,_=bvK.ray_cast(o,d)
  if h is None: return None
  tf=tmp.faces[fi]; a,b,cc=[l.vert.co for l in tf.loops]; ua,ub,uc=[l[tuv].uv.to_3d() for l in tf.loops]
  return barycentric_transform(h,a,b,cc,ua,ub,uc).to_2d()
# free rectangle: rasterize every UV triangle still in use (low res + margin)
from PIL import Image as PI,ImageDraw as PD
R=256; msk=PI.new('L',(R,R),0); dr=PD.Draw(msk)
NF=set(newf)
for f in bm.faces:   # hair faces too: they share the texture, and paint under them shows as skin flecks in the hair
  if f in NF: continue
  dr.polygon([(l[uvl].uv.x*R,l[uvl].uv.y*R) for l in f.loops],fill=255,outline=255)
M=np.array(msk)>0
from scipy.ndimage import binary_dilation
M=binary_dilation(M,iterations=2)
ii=np.pad(M.astype(np.int32).cumsum(0).cumsum(1),((1,0),(1,0)))
best=None
for PW,PH in ((48,14),(40,12),(32,10),(24,8),(20,6),(16,5),(12,4)):
  for y in range(1,R-PH-1):
    for x in range(1,R-PW-1):
      if ii[y+PH,x+PW]-ii[y,x+PW]-ii[y+PH,x]+ii[y,x]==0: best=(x,y); break
    if best: break
  if best: break
assert best,'no free texture space for the neck patch'
px0,py0=best[0]*S//R,best[1]*S//R; pw,ph=PW*S//R,PH*S//R
print('neck patch at',px0,py0,pw,ph)
# ring colour per direction (theta 0 = front, +-pi = back of the neck)
NA=pw; TH=np.linspace(-math.pi*1.15,math.pi*1.15,NA)
def dirv(t): return Vector((math.sin(t),-math.cos(t),0))
col=np.zeros((NA,3)); ok=np.zeros(NA,bool)
for j,t in enumerate(TH):
  acc=[]
  for dh in (0.003,0.006,0.009):
    for dt in (-0.03,0,0.03):
      uv=uvhit(Vector((0,AXY,zc+dh)),dirv(t+dt))
      if uv is None: continue
      x=min(S-1,max(0,int(uv.x*S))); y=min(S-1,max(0,int(uv.y*S))); acc.append(PB[y,x,:3])
  if acc: col[j]=np.median(np.array(acc),0); ok[j]=True
lum=col@np.array([.3,.59,.11]); med=np.median(lum[ok&(np.abs(TH)<2.0)])
ok&=lum>med*0.80                      # under-hair / shadowed skin is too dark: rebuild from neighbours
ok&=np.abs(np.angle(np.exp(1j*TH)))<E('BACKA',2.2)
good=np.where(ok)[0]
for j in range(NA):
  if not ok[j]:
    # periodic interpolation between the nearest good directions
    dd=np.angle(np.exp(1j*(TH[good]-TH[j]))); L=good[dd<0]; Rr=good[dd>0]
    l=L[np.argmax(dd[dd<0])] if len(L) else good[0]; r=Rr[np.argmin(dd[dd>0])] if len(Rr) else good[-1]
    dl=abs(np.angle(np.exp(1j*(TH[l]-TH[j])))); dr_=abs(np.angle(np.exp(1j*(TH[r]-TH[j]))))
    col[j]=(col[l]*dr_+col[r]*dl)/(dl+dr_+1e-9)
from scipy.ndimage import gaussian_filter1d
col=gaussian_filter1d(col,sigma=NA*0.012,axis=0,mode='wrap')
# patch: columns = direction, rows = depth below the cut; slight contact shade at the collar
rng=np.random.default_rng(3)
ZT=zc+E('NAPEH',0.08)
zrow=ZT-np.linspace(0,1,ph)*(ZT-ZB)
tt=np.clip((zc-zrow)/(zc-ZB),0,1)[:,None,None]
patch=np.repeat(col[None],ph,0)*(1-0.10*tt**2)
nz=gaussian_filter1d(gaussian_filter1d(rng.normal(0,1,(ph,pw)),1.2,0),1.2,1)
patch*=(1+0.025*nz/np.std(nz))[...,None]
PB[py0:py0+ph,px0:px0+pw,:3]=np.clip(patch,0,1)
if os.environ.get('DEBUGEXT'): PB[py0:py0+ph,px0:px0+pw,:3]=np.array([0.1,0.3,1.0])*np.linspace(1,0.4,ph)[:,None,None]
PN[py0:py0+ph,px0:px0+pw,:3]=(0.5,0.5,1.0)
IB.pixels.foreach_set(PB.ravel()); IB.update(); IN.pixels.foreach_set(PN.ravel()); IN.update()
# UVs of the extension: u from direction, v from depth (row 0 = the cut)
def theta(co): return math.atan2(co.x,-(co.y-AXY))
inv={}
for v0,cl in rings.items():
  for k,v in enumerate(cl): inv[v]=k
m=4/S  # keep inside the patch
for nf in newf:
  ts=[theta(l.vert.co) for l in nf.loops]
  if max(ts)-min(ts)>math.pi: ts=[t+2*math.pi if t<0 else t for t in ts]
  for l,t in zip(nf.loops,ts):
    u=(px0+ (t-TH[0])/(TH[-1]-TH[0])*(pw-1))/S
    v=(py0+ (ZT-l.vert.co.z)/(ZT-ZB)*(ph-1))/S
    l[uvl].uv=(min(max(u,px0/S+m),(px0+pw)/S-m),min(max(v,py0/S+m),(py0+ph)/S-m))
# nape: the sculpt's texture has hair painted onto the skin below the hairline. Faces there that
# read dark are moved onto the patch's top row (clean skin of the same direction).
def texlum(uv):
  x=min(S-1,max(0,int(uv.x*S))); y=min(S-1,max(0,int(uv.y*S))); return float(PB[y,x,:3]@np.array([.3,.59,.11]))
nape=0
for f in bm.faces:
  if f.material_index!=0 or f in NF: continue
  c=f.calc_center_median()
  if c.z>zc+E('NAPEH',0.08) or abs(theta(c))<E('NAPEA',1.5): continue
  ts=[theta(l.vert.co) for l in f.loops]
  if max(ts)-min(ts)>math.pi: ts=[t+2*math.pi if t<0 else t for t in ts]
  for l,t in zip(f.loops,ts):
    u=(px0+(t-TH[0])/(TH[-1]-TH[0])*(pw-1))/S
    v=(py0+(ZT-l.vert.co.z)/(ZT-ZB)*(ph-1))/S
    l[uvl].uv=(min(max(u,px0/S+m),(px0+pw)/S-m),min(max(v,py0/S+m),(py0+ph)/S-m))
  nape+=1
print('nape faces moved to clean skin',nape)
tmp.free()
bm.to_mesh(nh.data); bm.free()
for p in nh.data.polygons:
  if p.material_index==0: p.use_smooth=True
print('extension faces',len(newf))
# hair cards: lower with the head (fade below the jaw so neck curls stay put)
if HAIR=='cards':
  bvS=BVHTree.FromObject(nh,bpy.context.evaluated_depsgraph_get())
  DY,SX=E('DY',-0.044),E('SX',1.06)
  for v in C.data.vertices:
    z=v.co.z; w=min(1,max(0,(z-1.60)/0.06))
    co=Vector((v.co.x*(1+(SX-1)*w), v.co.y+DY*w, z+DZ))
    loc,n,i,dist=bvS.find_nearest(co)
    if loc is not None and (co-loc).dot(n)<0.002 and dist<0.03: co=loc+n*0.002
    v.co=co
  C.name='CurlsCards'
# 3b. scalp: a closed dark shell just inside the hair and skin, so no gap shows through the skull
src=bmesh.new(); src.from_mesh(nh.data)
if HAIR=='cards':
  cm=bmesh.new(); cm.from_mesh(C.data); tmpm=bpy.data.meshes.new('t'); cm.to_mesh(tmpm); cm.free()
  src.from_mesh(tmpm)
bvA=BVHTree.FromBMesh(src)
sv=np.array([v.co[:] for v in src.verts]); src.free()
CEN=Vector((0.0,float(E('SCY',-0.03)),float(1.70+DZ)))
sc=bmesh.new(); bmesh.ops.create_uvsphere(sc,u_segments=48,v_segments=32,radius=1.0)
RX,RY,RZ=E('RX',0.088),E('RY',0.108),E('RZ',0.115)
keep=[]
for v in sc.verts:
  d=v.co.normalized()
  if d.z<-0.55: continue
  e=Vector((d.x*RX,d.y*RY,d.z*RZ)); re=e.length; dn=e.normalized()
  hit,n,i,dist=bvA.ray_cast(CEN,dn)
  r=min(re,(dist-0.004) if hit else re)
  v.co=CEN+dn*max(r,0.03)
bmesh.ops.delete(sc,geom=[v for v in sc.verts if (v.co-CEN).normalized().z<-0.5],context='VERTS')
# smooth the shell a little so ray hits on curl tips don't make it spiky
for _ in range(3): bmesh.ops.smooth_vert(sc,verts=sc.verts,factor=0.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
for v in sc.verts:            # smoothing can push the shell out in hollows (ear, temples): clamp inside again
  dn=(v.co-CEN); L=dn.length; dn.normalize()
  hit,n,i,dist=bvA.ray_cast(CEN,dn)
  if hit and L>dist-0.004: v.co=CEN+dn*max(0.03,dist-0.006)
me=bpy.data.meshes.new('Scalp'); sc.to_mesh(me); sc.free()
for p in me.polygons: p.use_smooth=True
scalp=bpy.data.objects.new('Scalp',me); bpy.context.scene.collection.objects.link(scalp)
mat=bpy.data.materials.new('ScalpDark'); mat.use_nodes=True
bs=mat.node_tree.nodes['Principled BSDF']; bs.inputs['Base Color'].default_value=(0.028,0.018,0.013,1); bs.inputs['Roughness'].default_value=0.9
me.materials.append(mat)
scalp.vertex_groups.new(name='head').add(list(range(len(me.vertices))),1.0,'REPLACE')
scalp.parent=arm; mm=scalp.modifiers.new('Armature','ARMATURE'); mm.object=arm
print('scalp verts',len(me.vertices))
# 4. weights by nearest surface: skin from the old head (moved down with it), hair from the old curls
for o in (Hsrc,):
  for v in o.data.vertices: pass
def transfer(src,ids,shift=0.0):
  bvs=BVHTree.FromObject(src,bpy.context.evaluated_depsgraph_get())
  for gg in src.vertex_groups:
    if gg.name not in nh.vertex_groups: nh.vertex_groups.new(name=gg.name)
  gi={gg.index:gg.name for gg in src.vertex_groups}
  for i in ids:
    co=nh.data.vertices[i].co.copy()
    if co.z>ZTOP_OLD+DZ: co.z-=shift          # the face was lowered; look up where it was
    loc,n,fi,dist=bvs.find_nearest(co); poly=src.data.polygons[fi]; acc={}
    ws=[1/max(1e-6,(src.data.vertices[vi].co-loc).length) for vi in poly.vertices]; tot=sum(ws)
    for vi,w in zip(poly.vertices,ws):
      for ge in src.data.vertices[vi].groups: acc[gi[ge.group]]=acc.get(gi[ge.group],0)+ge.weight*w/tot
    top=sorted(acc.items(),key=lambda x:-x[1])[:4]; t=sum(x[1] for x in top) or 1
    for nm,w in top: nh.vertex_groups[nm].add([i],w/t,'REPLACE')
skinv=set()
for p in nh.data.polygons:
  if p.material_index==0: skinv.update(p.vertices)
transfer(Hsrc,skinv,DZ)
hairv=[v.index for v in nh.data.vertices if v.index not in skinv]
if hairv: transfer(Csrc,hairv,DZ)
bpy.data.objects.remove(Hsrc); bpy.data.objects.remove(Csrc); bpy.data.objects.remove(H)
# scan heads: light the skin from smoothed normals, so the scan's small lumps don't catch the light
# (the texture already carries the detail). SMOOTH_NORMALS = smoothing passes, 0 = off (the MC's sculpt).
if E('SMOOTH_NORMALS',0)>0:
  sm=bmesh.new(); sm.from_mesh(nh.data); sm.verts.ensure_lookup_table()
  skv=[v for v in sm.verts if any(f.material_index==0 for f in v.link_faces)]
  for _ in range(int(E('SMOOTH_NORMALS',0))):
    bmesh.ops.smooth_vert(sm,verts=skv,factor=0.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
  sm.normal_update(); vn=[v.normal.copy() for v in sm.verts]; sm.free()
  nh.data.normals_split_custom_set_from_vertices([n if i in skinv else nh.data.vertices[i].normal for i,n in enumerate(vn)])
  print('smoothed skin normals')
nh.name='NewHead'; nh.parent=arm
m=nh.modifiers.new('Armature','ARMATURE'); m.object=arm
for o in bpy.data.objects: o.select_set(o in (nh,arm) or o.name in ('CurlsCards','Scalp'))
bpy.ops.export_scene.gltf(filepath=WORK+'/newhead.glb',export_format='GLB',use_selection=True,export_morph=False,export_animations=False,export_image_format='JPEG',export_jpeg_quality=88)
print('done verts',len(nh.data.vertices))

"""Likeness head v2 on the MC 03 body, one continuous neck (2026-12-16).
The old MC 03 neck is deleted. The new head's skin is cut level at CUT, lowered by DZ, and its
bottom edge is extended in RINGS down to the shoulders (ZB), following the old neck's surface so it
seats into the same opening in the body. Extension faces reuse the UVs of the edge above them."""
import bpy,bmesh,os,math,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
E=lambda k,d:float(os.environ.get(k,d))
CUT,DZ,ZB,G,RINGS=E('CUT',1.575),E('DZ',-0.015),E('ZB',1.462),E('G',1.10),int(E('RINGS',10))
HAIR=os.environ.get('HAIR','cards')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.environ.get('BASE','/tmp/work/tex.glb'))
arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
H=bpy.data.objects['Head']; C=bpy.data.objects['Curls']
with bpy.data.libraries.load('/home/user/Hood-Hero-Lab/art/source/hood-hero/protagonist-mc/likeness-v1/mc_body_v2.blend') as (s,d): d.objects=['MC_Head']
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
         and Vector((f.calc_center_median().x,f.calc_center_median().y-AXY,0)).length<E('NAPER',0.085)]
  bmesh.ops.delete(bm,geom=shard,context='FACES')
  bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
  print('nape shards removed',len(shard))
# 2. lower the whole new head
for v in bm.verts: v.co.z+=DZ
zc=CUT+DZ
# 3. bottom boundary loop of the skin
bnd=[e for e in bm.edges if e.is_boundary and all(abs(v.co.z-zc)<1e-4 for v in e.verts) and e.link_faces[0].material_index==0]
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
    s=t*t*(3-2*t); r=r0+(ro-r0)*s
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
from mathutils.geometry import barycentric_transform
SQ=E('SQ',0.2)
tmp=bm.copy(); bmesh.ops.delete(tmp,geom=[f for f in tmp.faces if f.material_index!=0 or f.index>=len(bm.faces)-len(newf)],context='FACES')
bmesh.ops.triangulate(tmp,faces=tmp.faces); tmp.faces.ensure_lookup_table(); tuv=tmp.loops.layers.uv.active
bvK=BVHTree.FromBMesh(tmp)
def src(p):
  d=Vector((p.x,p.y-AXY,0)).normalized(); D=max(0,zc-p.z)
  return bvK.ray_cast(Vector((0,AXY,zc+0.002+SQ*D)),d)
for nf in newf:
  c=nf.calc_center_median(); h,n,fi,_=src(c)
  if h is None: continue
  tf=tmp.faces[fi]; a,b,cc=[l.vert.co for l in tf.loops]; ua,ub,uc=[l[tuv].uv.to_3d() for l in tf.loops]
  for l in nf.loops:
    h2,_,_,_=src(l.vert.co)
    if h2 is None: h2=h
    l[uvl].uv=barycentric_transform(h2,a,b,cc,ua,ub,uc).to_2d()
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
nh.name='NewHead'; nh.parent=arm
m=nh.modifiers.new('Armature','ARMATURE'); m.object=arm
for o in bpy.data.objects: o.select_set(o in (nh,arm) or o.name in ('CurlsCards','Scalp'))
bpy.ops.export_scene.gltf(filepath='/tmp/work/newhead.glb',export_format='GLB',use_selection=True,export_morph=False,export_animations=False,export_image_format='JPEG',export_jpeg_quality=88)
print('done verts',len(nh.data.vertices))

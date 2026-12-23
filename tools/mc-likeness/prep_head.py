"""Turn a fused scan character (skin, hair and clothes in one mesh, one texture) into a likeness
head that graft2.py accepts: skin on material 0 (images *Base* / *Normal*), hair on material 1,
clothes removed, a neck grown down below the graft cut, placed where the MC head sits.

Settings (environment, all in Blender metres, +Z up, before graft2's DZ):
  SRC_BLEND, SRC_OBJECT    source .blend and mesh (rest pose is used, modifiers dropped); a .glb also works
                           (e.g. a Meshy head): the mesh named SRC_OBJECT, or the biggest mesh in it
  OUT_BLEND, OUT_OBJECT    where to save the prepared head
  BASE                     dressed body GLB (its Head neck is the guide for the new neck)
  ALIGN_DX/DY/DZ, ALIGN_S  move/scale the source head onto the MC head (match noses/skull)
  KEEP_Z                   source height below which nothing of the scan is kept
  FRONT_Z                  source height to cut the front of the neck level (under the chin)
  NECK_Z                   aligned height the grown neck reaches (must be below graft CUT)
  SKIN_LUM, SKIN_SAT, CLOTH_SAT, CLOTH_Z   colour classes (texture values 0..1)
  DECIMATE                 cut the source to about this many faces first (Meshy heads: 30000)
  CLOTH_HUE_LO/HI          hue range (0..1) of a head piece kept with the hair, e.g. a blue bandana 0.5..0.75
"""
import bpy,bmesh,os,math,colorsys,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
E=lambda k,d:float(os.environ.get(k,d))
S_=os.environ
bpy.ops.wm.read_factory_settings(use_empty=True)
# --- guide: the old head's neck in the dressed body
bpy.ops.import_scene.gltf(filepath=S_['BASE'])
H=bpy.data.objects['Head']
HV=np.array([H.matrix_world@v.co for v in H.data.vertices])
nk=HV[(HV[:,2]>1.50)&(HV[:,2]<1.56)&(np.abs(HV[:,0])<0.07)]
AXY=float((nk[:,1].min()+nk[:,1].max())/2)
bmo=bmesh.new(); bmo.from_mesh(H.data); bmo.transform(H.matrix_world)
bmesh.ops.delete(bmo,geom=[f for f in bmo.faces if max(v.co.z for v in f.verts)>1.585],context='FACES')
bvO=BVHTree.FromBMesh(bmo)
def r_old(z,d,_turn=0):
  # the old head's neck can have openings (e.g. straight back at the collar): look a little higher,
  # then a little to either side
  zz=min(z,1.576)
  while zz<=1.5761:
    hit,n,i,dist=bvO.ray_cast(Vector((0,AXY,zz)),d)
    if hit is not None: return Vector((hit.x,hit.y-AXY,0)).length
    zz+=0.01
  if _turn<3:
    from mathutils import Matrix
    rs=[r_old(z,Matrix.Rotation(a,3,'Z')@d,_turn+1) for a in (0.25*(_turn+1),-0.25*(_turn+1))]
    rs=[r for r in rs if r]
    if rs: return sum(rs)/len(rs)
  return None
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
# --- source
if S_['SRC_BLEND'].lower().endswith(('.glb','.gltf')):   # a Meshy head (or any GLB): take the named mesh, else the biggest
  bpy.ops.import_scene.gltf(filepath=S_['SRC_BLEND'])
  ms=[x for x in bpy.data.objects if x.type=='MESH']
  o=next((x for x in ms if x.name==S_['SRC_OBJECT']),None) or max(ms,key=lambda x:len(x.data.vertices))
  for x in list(bpy.data.objects):
    if x is not o: bpy.data.objects.remove(x)
else:
  with bpy.data.libraries.load(S_['SRC_BLEND']) as (s,d): d.objects=[S_['SRC_OBJECT']]
  o=d.objects[0]; bpy.context.scene.collection.objects.link(o)
mw=o.matrix_world.copy(); o.parent=None; o.matrix_world=mw; o.modifiers.clear()
for g in list(o.vertex_groups): o.vertex_groups.remove(g)
o.shape_key_clear() if o.data.shape_keys else None
bpy.context.view_layer.objects.active=o; o.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
if E('WELD',0)>0 and E('DECIMATE',0)>0:   # weld UV-seam splits before decimation so decimate does not tear islands apart
  bm0=bmesh.new(); bm0.from_mesh(o.data)
  bmesh.ops.remove_doubles(bm0,verts=bm0.verts[:],dist=E('WELD',0))
  bm0.to_mesh(o.data); bm0.free()
if E('DECIMATE',0)>0 and len(o.data.polygons)>E('DECIMATE',0):   # Meshy heads come at 100-150k faces: cut to a working size first
  dm=o.modifiers.new('dec','DECIMATE'); dm.ratio=E('DECIMATE',0)/len(o.data.polygons)
  bpy.ops.object.modifier_apply(modifier=dm.name)
  print('decimated to',len(o.data.polygons),'faces')
img=next((n.image for n in o.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE' and any(l.to_socket.name=='Base Color' for l in n.outputs[0].links)),None) or next(n.image for n in o.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE')
S=img.size[0]; P=np.empty(S*S*4,np.float32); img.pixels.foreach_get(P); P=P.reshape(S,S,4)
bm=bmesh.new(); bm.from_mesh(o.data); uvl=bm.loops.layers.uv.active
if any(E(k,0)!=0 for k in ('PRE_DX','PRE_DY','PRE_DZ','ROT_X','ROT_Y','ROT_Z')):
  from mathutils import Matrix
  p0=Vector((E('PRE_DX',0),E('PRE_DY',0),E('PRE_DZ',0)))
  R=(Matrix.Rotation(math.radians(E('ROT_Z',0)),3,'Z')
    @Matrix.Rotation(math.radians(E('ROT_X',0)),3,'X')
    @Matrix.Rotation(math.radians(E('ROT_Y',0)),3,'Y'))
  for v in bm.verts: v.co=R@(v.co+p0)
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.calc_center_median().z<E('KEEP_Z',1.45)],context='FACES')
if E('WELD',0)>0:   # scans exported split at UV seams: weld so the head is one piece again
  bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=E('WELD',0))
bm.faces.ensure_lookup_table()
def fcol(f):
  cs=[P[min(S-1,int(l[uvl].uv.y*S)),min(S-1,int(l[uvl].uv.x*S)),:3] for l in f.loops]
  return np.median(cs,0)
def is_bandana_col(c):
  if E('BANDANA_HUE_LO',9)>1: return False
  h,sat,_=colorsys.rgb_to_hsv(*c); lum=c@[.3,.59,.11]
  return E('BANDANA_HUE_LO',9)<=h<=E('BANDANA_HUE_HI',9) and sat>E('BANDANA_SAT',0.48) and lum>0.14
# --- classes: 0 skin, 1 hair, 2 clothes
F=list(bm.faces); cls=np.ones(len(F),int); idx={f:i for i,f in enumerate(F)}
for i,f in enumerate(F):
  c=fcol(f); lum=c@[.3,.59,.11]; sat=colorsys.rgb_to_hsv(*c)[1]; fm=f.calc_center_median(); z=fm.z
  hue=colorsys.rgb_to_hsv(*c)[0]
  cz=E('CLOTH_BACK_Z',E('CLOTH_Z',1.63)) if fm.y>E('CLOTH_BACK_Y',0.05) else E('CLOTH_Z',1.63)
  if is_bandana_col(c): cls[i]=1   # face bandana: trimmed cleanly at the jaw after alignment
  elif E('CLOTH_HUE_LO',9)<=hue<=E('CLOTH_HUE_HI',9) and sat>0.3: cls[i]=1   # a coloured head piece (cap/bandana): kept with the hair
  elif lum>E('SKIN_LUM',0.22) and sat>E('SKIN_SAT',0.18): cls[i]=0
  elif sat<E('CLOTH_SAT',0.17) and z<cz: cls[i]=2
nb=[[idx[g] for e in f.edges for g in e.link_faces if g is not f] for f in F]
for it in range(3):
  new=cls.copy()
  for i,n in enumerate(nb):
    if n:
      c=np.bincount(cls[n],minlength=3)
      if c.max()>len(n)*0.6: new[i]=c.argmax()
  cls=new
for i,f in enumerate(F):                    # dark bits inside the face (brows, lashes, lips) stay skin, unless diamond studs or bandana
  c=f.calc_center_median(); col=fcol(f); lum=col@[.3,.59,.11]; sat=colorsys.rgb_to_hsv(*col)[1]
  if is_bandana_col(col): cls[i]=1
  elif cls[i]!=2 and abs(c.x)>E('STUD_X',0.20) and lum>0.48 and sat<0.22: cls[i]=1   # diamond ear studs stay untouched
  elif cls[i]==1 and (c.y<E('FACE_Y',-0.10) or c.z<E('TATTOO_Z',-9)): cls[i]=0
# SKIN_MIN_PIECE: skin-coloured flecks inside the hair (gaps between curls) are small separate pieces
# of "skin": pieces under this many faces become hair
if E('SKIN_MIN_PIECE',0)>0:
  seen=set(); nflip=0
  for i0 in range(len(F)):
    if cls[i0]!=0 or i0 in seen: continue
    comp=[i0]; st=[i0]; seen.add(i0)
    while st:
      j=st.pop()
      for k in nb[j]:
        if cls[k]==0 and k not in seen: seen.add(k); st.append(k); comp.append(k)
    if len(comp)<E('SKIN_MIN_PIECE',0):
      for j in comp: cls[j]=1
      nflip+=len(comp)
  print('kept classes: skin flecks moved to hair',nflip)
FZ=E('FRONT_Z',1.52)
print('kept classes skin/hair/cloth',np.bincount(cls,minlength=3),'faces',len(F))
dead=[f for i,f in enumerate(F) if cls[i]==2 or (cls[i]==0 and f.calc_center_median().z<FZ)]
for i,f in enumerate(F): f.material_index=0 if cls[i]==0 else 1
bmesh.ops.delete(bm,geom=dead,context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
# keep the largest connected piece (drops drawstrings, loose flecks)
bm.faces.ensure_lookup_table(); seen=set(); comps=[]
for f in bm.faces:
  if f in seen: continue
  comp=[f]; st=[f]; seen.add(f)
  while st:
    g=st.pop()
    for e in g.edges:
      for h in e.link_faces:
        if h not in seen: seen.add(h); st.append(h); comp.append(h)
  comps.append(comp)
comps.sort(key=len,reverse=True)
bmesh.ops.delete(bm,geom=[f for c in comps[1:] for f in c],context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
print('kept faces',len(bm.faces),'pieces dropped',len(comps)-1)
if os.environ.get('PROBE'):
  import collections
  lo=collections.defaultdict(lambda:9); 
  for v in bm.verts:
    a=round(math.degrees(math.atan2(v.co.x,-(v.co.y+0.03)))/15)*15; lo[a]=min(lo[a],round(v.co.z,3))
  for a in sorted(lo): print('PROBE',a,lo[a])
  raise SystemExit
# scans can have patches wound inside out (they render see-through in the game): make winding consistent
bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
HC0=sum((v.co for v in bm.verts),Vector())/len(bm.verts)
out_=sum(1 for f in bm.faces if (f.calc_center_median()-HC0).dot(f.normal)>0)
if out_<len(bm.faces)/2: bmesh.ops.reverse_faces(bm,faces=bm.faces[:])
print('normals made consistent, outward',max(out_,len(bm.faces)-out_),'of',len(bm.faces))
# --- align onto the MC head (optional anisotropic ALIGN_SX/SY/SZ)
s=E('ALIGN_S',1.0); sx,sy,sz=E('ALIGN_SX',s),E('ALIGN_SY',s),E('ALIGN_SZ',s)
off=Vector((E('ALIGN_DX',0),E('ALIGN_DY',0),E('ALIGN_DZ',0)))
for v in bm.verts: v.co=Vector((v.co.x*sx,v.co.y*sy,v.co.z*sz))+off
# optional smooth likeness shaping in aligned metres (nose width, lip fullness, jaw roundness, hair crown volume)
if any(E(k,0)!=0 for k in ('NOSE_WIDE','LIP_FULL','JAW_WIDE','HAIR_CROWN')):
  nw,lf,jw,hc=E('NOSE_WIDE',0),E('LIP_FULL',0),E('JAW_WIDE',0),E('HAIR_CROWN',0)
  nz0,ny0=E('NOSE_Z',1.655),E('NOSE_Y',-0.115)
  lz0,ly0=E('LIP_Z',1.628),E('LIP_Y',-0.108)
  hz0=E('HAIR_CROWN_Z',1.72)
  for v in bm.verts:
    x,y,z=v.co.x,v.co.y,v.co.z
    if nw:
      bn=math.exp(-(((z-nz0)/0.020)**2+((y-ny0)/0.026)**2+(abs(x)/0.028)**2))
      x+=math.copysign(nw,x)*(abs(x)/0.022)*bn
    if lf:
      bl=math.exp(-(((z-lz0)/0.017)**2+((y-ly0)/0.022)**2+(x/0.028)**2))
      y-=lf*bl; z+=(z-lz0)*0.18*(lf/0.005)*bl
    if jw:
      bj=math.exp(-(((z-(lz0-0.012))/0.055)**2+((y+0.055)/0.065)**2))
      x*=(1+jw*bj)
    if hc and any(f.material_index==1 for f in v.link_faces):
      t=min(1,max(0,(z-(hz0-0.035))/0.065)); s_=t*t*(3-2*t)
      x*=1+hc*0.75*s_; y=AXY+(y-AXY)*(1+hc*0.75*s_); z+=hc*0.11*s_
    v.co=Vector((x,y,z))
# --- face bandana mask: slice smoothly along the jawline and in front of the ears so the bandana ends
# cleanly at the jaw, removing the scan's lower bib, knot wing and hoodie collar
bandana_faces=set()
if E('BANDANA_JAW_Z',-9)>0:
  bjz,bjy,bjk=E('BANDANA_JAW_Z',1.575),E('BANDANA_JAW_Y',-0.090),E('BANDANA_JAW_K',0.34)
  bby,bez,bmx=E('BANDANA_BACK_Y',-0.004),E('BANDANA_EAR_Z',1.622),E('BANDANA_MAX_X',0.072)
  # smooth bisect along the jaw plane on the lower head
  lg=[x for x in list(bm.verts)+list(bm.edges)+list(bm.faces)
      if (x.co.z if hasattr(x,'co') else (x.calc_center_median().z if hasattr(x,'calc_center_median') else min(v.co.z for v in x.verts)))<bez+0.02]
  bmesh.ops.bisect_plane(bm,geom=lg,plane_co=(0,bjy,bjz),plane_no=(0,-bjk,1))
  lg2=[x for x in list(bm.verts)+list(bm.edges)+list(bm.faces)
       if (x.co.z if hasattr(x,'co') else (x.calc_center_median().z if hasattr(x,'calc_center_median') else min(v.co.z for v in x.verts)))<bez]
  bmesh.ops.bisect_plane(bm,geom=lg2,plane_co=(0,bby,0),plane_no=(0,1,0))
  bm.faces.ensure_lookup_table()
  def bjaw(c): return bjz+bjk*(c.y-bjy)+E('BANDANA_JAW_X2',1.8)*(c.x**2)
  drop=[]
  for f in bm.faces:
    c=f.calc_center_median(); col=fcol(f)
    in_mask=(c.y<=bby+1e-4) and (c.z>=bjaw(c)-1e-4) and (abs(c.x)<=bmx) and (c.z<bez+0.065)
    if is_bandana_col(col):
      if in_mask: f.material_index=1; bandana_faces.add(f)
      else: drop.append(f)
    elif c.z<bjaw(c)-1e-4 and c.y<=bby+0.02: drop.append(f)
    elif c.z<bez and abs(c.x)>bmx: drop.append(f)   # hoodie collar / knot wing outside the jaw
    elif c.z<bez-0.012 and c.y>bby and f.material_index==1: drop.append(f)   # dark hoodie collar behind jaw
    elif in_mask and c.z<bez-0.005 and f.material_index==1: f.material_index=1; bandana_faces.add(f)   # dark paisley ink inside bandana
  bmesh.ops.delete(bm,geom=list(set(drop)),context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
  bm.faces.ensure_lookup_table(); seen=set(); comps=[]
  for f in bm.faces:
    if f in seen: continue
    comp=[f]; st=[f]; seen.add(f)
    while st:
      g=st.pop()
      for e in g.edges:
        for h in e.link_faces:
          if h not in seen: seen.add(h); st.append(h); comp.append(h)
    comps.append(comp)
  comps.sort(key=len,reverse=True)
  bmesh.ops.delete(bm,geom=[f for c in comps[1:] for f in c],context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
  bandana_faces={f for f in bandana_faces if f.is_valid}
  print('bandana mask faces',len(bandana_faces),'collar/bib dropped',len(drop))
# --- nape: behind the ears the scan is a hood-shaped mess (hair lip over a cavity). Everything there
# below the hairline is removed; the neck columns then grow a clean nape from the hair's edge.
NZ=E('NAPE_Z',-9); NT=math.radians(E('NAPE_T',100))
if NZ>0:
  def th_(c): return abs(math.atan2(c.x,-(c.y-AXY)))
  if E('NAPE_BISECT',0)>0:
    rg=[x for x in list(bm.verts)+list(bm.edges)+list(bm.faces)
        if th_(x.co if hasattr(x,'co') else (x.calc_center_median() if hasattr(x,'calc_center_median') else (x.verts[0].co+x.verts[1].co)/2))>NT-0.05
        and (x.co.z if hasattr(x,'co') else (x.calc_center_median().z if hasattr(x,'calc_center_median') else min(v.co.z for v in x.verts)))<NZ+0.03]
    bmesh.ops.bisect_plane(bm,geom=rg,plane_co=(0,0,NZ),plane_no=(0,0,1))
    bm.faces.ensure_lookup_table()
  nramp=math.radians(E('NAPE_RAMP',0)); nzlo=E('NAPE_Z_LOW',NZ-0.045)
  def nz_at(th):
    if nramp<=0: return NZ
    u=min(1.0,max(0.0,(th-NT)/nramp))
    return nzlo+(NZ-nzlo)*(u*u*(3-2*u))
  cutn=[f for f in bm.faces if f not in bandana_faces and th_(f.calc_center_median())>NT and f.calc_center_median().z<nz_at(th_(f.calc_center_median()))]
  bmesh.ops.delete(bm,geom=cutn,context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
  # drop anything left floating
  bm.faces.ensure_lookup_table(); seen=set(); comps=[]
  for f in bm.faces:
    if f in seen: continue
    comp=[f]; st=[f]; seen.add(f)
    while st:
      g=st.pop()
      for e in g.edges:
        for h in e.link_faces:
          if h not in seen: seen.add(h); st.append(h); comp.append(h)
    comps.append(comp)
  comps.sort(key=len,reverse=True)
  bmesh.ops.delete(bm,geom=[f for c in comps[1:] for f in c],context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
  bandana_faces={f for f in bandana_faces if f.is_valid}
  print('nape cleared',len(cutn),'faces')
# --- optional clean tilted planar cut of skin (material 0) above collar/shoulders for bare-neck scans
if E('SKIN_PLANE_Z',-9)>0:
  spz,spy,spk=E('SKIN_PLANE_Z',1.59),E('SKIN_PLANE_Y',0.0),E('SKIN_PLANE_K',0.0)
  sk0=[f for f in bm.faces if f.material_index==0 and f.calc_center_median().z<spz+abs(spk)*0.15+0.05]
  sg=list({e for f in sk0 for e in f.edges})+sk0+list({v for f in sk0 for v in f.verts})
  bmesh.ops.bisect_plane(bm,geom=sg,plane_co=(0,spy,spz),plane_no=(0,-spk,1))
  bm.faces.ensure_lookup_table()
  cutp=[f for f in bm.faces if f.material_index==0 and f.calc_center_median().z<spz+spk*(f.calc_center_median().y-spy)-1e-4]
  bmesh.ops.delete(bm,geom=cutp,context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
  bm.faces.ensure_lookup_table(); seen=set(); comps=[]
  for f in bm.faces:
    if f in seen: continue
    comp=[f]; st=[f]; seen.add(f)
    while st:
      g=st.pop()
      for e in g.edges:
        for h in e.link_faces:
          if h not in seen: seen.add(h); st.append(h); comp.append(h)
    comps.append(comp)
  comps.sort(key=len,reverse=True)
  bmesh.ops.delete(bm,geom=[f for c in comps[1:] for f in c],context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
  print('skin plane cut',len(cutp),'faces')
# --- the lower edge: longest boundary loop
cand=[e for e in bm.edges if e.is_boundary]
left=set(cand); loops=[]
while left:
  e=left.pop(); loop={e}; st=[e]
  while st:
    x=st.pop()
    for v in x.verts:
      for y in v.link_edges:
        if y in left: left.discard(y); loop.add(y); st.append(y)
  loops.append(loop)
# the neck's bottom edge is the lowest open loop (others: hair's lower edge, small holes)
def mz(L): vs={v for e in L for v in e.verts}; return sum(v.co.z for v in vs)/len(vs)
loops.sort(key=mz)
if NZ>0: loops.sort(key=lambda L:-sum(e.calc_length() for e in L))   # nape cleared: neck and nape edge are one long loop
if os.environ.get('NECK_LOOP')=='skin':   # long hair hangs below the neck: the neck edge is the longest loop along skin
  loops.sort(key=lambda L:-sum(e.calc_length() for e in L if e.link_faces and e.link_faces[0].material_index==0))
bnd=list(loops[0]); bv={v for e in bnd for v in e.verts}
cx=sum(v.co.x for v in bv)/len(bv); cy=sum(v.co.y for v in bv)/len(bv)
print('boundary loops',len(loops),'neck edge',len(bnd),'centre x %.4f y %.4f (body neck axis y %.4f) z %.3f'%(cx,cy,AXY,mz(bnd)))
# --- close the other holes (the hood covered the nape: the scan has no skin there). Each fill is
# subdivided and relaxed into a curved patch; low fills become skin (neck patch), high ones dark hair.
filled=[]; hairfill=[]; FL=bm.faces.layers.int.new('fill')
for k,L in enumerate(loops[1:],1):
  L=[e for e in L if e.is_valid and e.is_boundary]
  if not L or sum(e.calc_length() for e in L)>E('FILL_MAX',0.25): continue   # the hair's own lower edge is not a hole
  r=bmesh.ops.holes_fill(bm,edges=L,sides=0); nf=r['faces']
  if not nf: continue
  r=bmesh.ops.triangulate(bm,faces=nf,quad_method='BEAUTY',ngon_method='BEAUTY'); nf=r['faces']
  for f in nf: f[FL]=k
  ie=list({e for f in nf for e in f.edges if all(g in nf for g in e.link_faces)})
  if ie: bmesh.ops.subdivide_edges(bm,edges=ie,cuts=2,use_grid_fill=True)
  nf=[f for f in bm.faces if f[FL]==k]
  iv=[v for v in {v for f in nf for v in f.verts} if not v.is_boundary and all(g in nf for g in v.link_faces)]
  for _ in range(40): bmesh.ops.smooth_vert(bm,verts=iv,factor=0.7,use_axis_x=True,use_axis_y=True,use_axis_z=True)
  HC=Vector((0,AXY-0.03,E('JAW_Z',1.62)+0.06))       # rough head centre: fills face away from it
  for f in nf:
    f.normal_update()
    if (f.calc_center_median()-HC).dot(f.normal)<0: f.normal_flip()
  c=sum((f.calc_center_median() for f in nf),Vector())/len(nf)
  front_face=(c.y<AXY-0.045 and c.z<E('FACE_FILL_Z',1.69))
  skin=front_face or (c.z<E('JAW_Z',-9)+E('JAW_K',0)*(c.y-E('JAW_Y',0))+E('FILL_SKIN',0.05))
  for f in nf: f.material_index=0 if skin else 1; f.smooth=True
  if front_face:
    ruv=[l[uvl].uv.copy() for e in L if e.is_valid for f_ in e.link_faces if f_ not in nf and f_.material_index==0 for l in f_.loops if l.vert in e.verts]
    if ruv:
      muv=sum(ruv,Vector((0,0)))/len(ruv)
      for f in nf:
        for l in f.loops: l[uvl].uv=muv
  else:
    (filled if skin else hairfill).extend(nf)
# dark hair fills take one hair texel
hf=[f for f in bm.faces if f.material_index==1 and f not in set(hairfill)]
if hairfill and hf:
  ref=min(hf,key=lambda f:float(fcol(f)@np.array([.3,.59,.11]))).loops[0][uvl].uv.copy()
  for f in hairfill:
    for l in f.loops: l[uvl].uv=ref
print('holes filled: skin',len(filled),'hair',len(hairfill))
if os.environ.get('PROBE3'):
  for k,L in enumerate(loops[:12]):
    vs={v for e in L if e.is_valid for v in e.verts}
    if not vs: continue
    th=[math.degrees(math.atan2(v.co.x,-(v.co.y-AXY))) for v in vs]
    print('PROBE3 loop',k,len(L),'z %.3f-%.3f'%(min(v.co.z for v in vs),max(v.co.z for v in vs)),'theta',round(min(th)),round(max(th)),'still open',sum(1 for e in L if e.is_valid and e.is_boundary))
  rest=[e for e in bm.edges if e.is_boundary]
  print('PROBE3 open edges now',len(rest))
  bk=[e for e in rest if abs(math.atan2(e.verts[0].co.x,-(e.verts[0].co.y-AXY)))>2.3]
  print('PROBE3 open edges at the back',len(bk),'z',sorted(round(e.verts[0].co.z,3) for e in bk)[:5],sorted(round(e.verts[0].co.z,3) for e in bk)[-5:])
bm.normal_update()
if os.environ.get('PROBE2'):
  for L in loops[:6]:
    vs={v for e in L for v in e.verts}; a=[math.degrees(math.atan2(v.co.x,-(v.co.y-0.04))) for v in vs]; z=[v.co.z for v in vs]
    import collections; hb=collections.defaultdict(list)
    for v in vs: hb[int((math.degrees(math.atan2(v.co.x,-(v.co.y-0.0)))+180)//30)].append(round(v.co.z-E('ALIGN_DZ',0),3))
    print('PROBE2 bins',{k*30-180:(min(x),max(x),len(x)) for k,x in sorted(hb.items())})
    print('PROBE2',len(L),'ang',round(min(a)),round(max(a)),'z',round(min(z),3),round(max(z),3),'len',round(sum(e.calc_length() for e in L),3))
  raise SystemExit
# --- grow the neck: each edge vertex runs straight down to NECK_Z, easing onto the old neck line
ZN=E('NECK_Z',1.555); RINGS=int(E('PREP_RINGS',8))
def theta(co): return math.atan2(co.x,-(co.y-AXY))
rings={}
# target: the scan's own neck, an ellipse fitted to the front half of its neck tube just under the jaw
fz=E('NECK_FIT_Z',1.63)
fv=[v.co for v in bm.verts if fz<v.co.z<fz+0.03 and abs(math.atan2(v.co.x,-(v.co.y-AXY)))<math.radians(80)
    and any(f.material_index==0 or f in bandana_faces for f in v.link_faces)]
if not fv:
  fv=[v.co for v in {v for e in bnd for v in e.verts} if abs(math.atan2(v.co.x,-(v.co.y-AXY)))<math.radians(85)]
NCX=sum(c.x for c in fv)/len(fv); NRX=(max(c.x for c in fv)-min(c.x for c in fv))/2*E('NECK_W',1.0)
# front of the neck from the scan (his throat), back from the body's neck (so the graft below has no step)
NFY=E('NECK_NFY',min(c.y for c in fv)+(E('BANDANA_THICK',0.004) if bandana_faces else 0.0)); NBY=AXY+(r_old(ZN,Vector((0,1,0))) or 0.07)
NCY=(NFY+NBY)/2; NRY=(NBY-NFY)/2
# optional smooth taper of scan trapezius/collar flare on pure-skin vertices below NECK_TAPER_Z
if E('NECK_TAPER_Z',-9)>0:
  ntz,nty,ntb=E('NECK_TAPER_Z',1.61),E('NECK_TAPER_Y',-0.045),E('NECK_TAPER_BOT',1.565)
  ntall=E('NECK_TAPER_ALL_Z',-9)
  for v in bm.verts:
    if not v.link_faces or (v.co.z>=ntall and any(f.material_index!=0 for f in v.link_faces)): continue
    if v.co.z>=ntz or v.co.y<=nty: continue
    tz=min(1.0,max(0.0,(ntz-v.co.z)/max(1e-3,ntz-ntb)))
    ty=min(1.0,max(0.0,(v.co.y-nty)/0.035))
    u=tz*tz*(3-2*tz)*ty
    ang=math.atan2(v.co.x-NCX,-(v.co.y-NCY))
    dx_,dy_=math.sin(ang),-math.cos(ang)
    er=1.0/math.sqrt((dx_/NRX)**2+(dy_/NRY)**2)
    cur=math.hypot(v.co.x-NCX,v.co.y-NCY)
    if cur>er:
      nr=cur+(er-cur)*u
      v.co.x=NCX+dx_*nr; v.co.y=NCY+dy_*nr
  bm.normal_update()
print('neck fit: centre x %.3f y %.3f, half width %.3f, half depth %.3f (body neck axis y %.4f)'%(NCX,NCY,NRX,NRY,AXY))
# NECK_MONO: order the closed boundary loop bnd and compute strictly monotonic angles around (NCX, NCY)
# so curl/chin double-backs on bnd can never cross or fold lower neck columns
MONO_TH={}
if E('NECK_MONO',0)>0:
  adj={}
  for e in bnd:
    a,b=e.verts
    adj.setdefault(a,[]).append(b); adj.setdefault(b,[]).append(a)
  start=next(iter(adj))
  ordv=[start]; prev=None; cur=start
  while len(ordv)<len(adj):
    nxt=[w for w in adj[cur] if w is not prev]
    if not nxt: break
    prev,cur=cur,nxt[0]
    if cur is start: break
    ordv.append(cur)
  if len(ordv)==len(adj) and len(ordv)>=12:
    raw=np.array([math.atan2(v.co.x-NCX,-(v.co.y-NCY)) for v in ordv])
    unw=np.unwrap(raw)
    span=unw[-1]-unw[0]
    sgn=1.0 if span>=0 else -1.0
    # smooth unwrapped angle and enforce strict monotonicity along loop direction
    th_m=unw.copy()
    n_=len(th_m)
    tot=sgn*2*math.pi
    for _ in range(30):
      prv=np.roll(th_m,1); prv[0]-=tot
      nxt_=np.roll(th_m,-1); nxt_[-1]+=tot
      th_m=0.5*th_m+0.25*(prv+nxt_)
    # monotonic projection (isotonic) along sgn
    s_th=th_m*sgn
    for i in range(1,n_):
      if s_th[i]<s_th[i-1]+1e-4: s_th[i]=s_th[i-1]+1e-4
    # rescale so loop spans exact 2*pi around mean
    s_th=s_th[0]+(s_th-s_th[0])*(2*math.pi*(1-1/n_)/max(1e-6,s_th[-1]-s_th[0]))
    th_m=s_th*sgn
    for v,tm in zip(ordv,th_m): MONO_TH[v]=float(tm)
    print('monotonic neck loop ordered',n_,'verts')
# NECK_SMOOTH (radians): the columns start from a smoothed copy of the edge (the hair's ragged lower
# edge at the back makes every curl tip its own ridge down the nape otherwise)
NSM=E('NECK_SMOOTH',0); SMO={}
if NSM>0:
  bvl=list({v for e in bnd if e.is_valid for v in e.verts}); bth=np.array([math.atan2(v.co.x-NCX,-(v.co.y-NCY)) for v in bvl]); bxyz=np.array([v.co[:] for v in bvl])
  for v,t in zip(bvl,bth):
    if not any(f.material_index==1 and f not in bandana_faces for f in v.link_faces): continue
    dd=np.abs(np.remainder(bth-t+math.pi,2*math.pi)-math.pi); w=np.exp(-(dd/NSM)**2)
    SMO[v]=(bxyz*w[:,None]).sum(0)/w.sum()
def column(v):
  if v in rings: return rings[v]
  col=[v]; z0=v.co.z; p0=Vector((v.co.x,v.co.y))
  if v in SMO:
    sx,sy,sz=SMO[v]; z0=sz; p0=Vector((sx,sy))
  if v in MONO_TH:
    tm=MONO_TH[v]; dx_,dy_=math.sin(tm),-math.cos(tm)
    er=1.0/math.sqrt((dx_/NRX)**2+(dy_/NRY)**2)
    pt=Vector((NCX+dx_*er,NCY+dy_*er))
  else:
    d=Vector((v.co.x-NCX,(v.co.y-NCY)*NRX/NRY)); d.normalize()
    pt=Vector((NCX+d.x*NRX,NCY+d.y*NRY))
  k0=1
  if bandana_faces and any(f in bandana_faces for f in v.link_faces):
    # tuck skin neck slightly inside the bandana hem so the cloth sits over skin, not painted on it
    q=p0+(pt-p0).normalized()*min(E('BANDANA_THICK',0.004),(pt-p0).length*0.5)
    col.append(bm.verts.new((q.x,q.y,z0-0.002))); p0=q; z0-=0.002; k0=2
  elif any(f.material_index==1 for f in v.link_faces):
    # the hair's lower edge: first step straight in, under the hair (its thickness), then the nape
    q=p0+(pt-p0).normalized()*min(E('HAIR_THICK',0.02),(pt-p0).length*0.6)
    col.append(bm.verts.new((q.x,q.y,z0-0.004))); p0=q; z0-=0.004; k0=2
    if E('HAIRUNDER_SKIN',0)<=0: underhair.add(col[-1])
  for k in range(k0,RINGS+1):
    t=(k-k0+1)/(RINGS-k0+1); z=z0+(ZN-z0)*t**E('NECK_DROP',1.0); u=1-(1-t)**E('NECK_EASE',2.5)
    if v in MONO_TH:
      # interpolate in polar (r, theta) toward monotonic angle so columns never cross
      t0_=math.atan2(p0.x-NCX,-(p0.y-NCY)); r0_=math.hypot(p0.x-NCX,p0.y-NCY)
      tm=MONO_TH[v]; dt_=math.remainder(tm-t0_,2*math.pi)
      ti=t0_+dt_*min(1.0,u*1.35)
      dx_,dy_=math.sin(ti),-math.cos(ti)
      er=1.0/math.sqrt((dx_/NRX)**2+(dy_/NRY)**2)
      ri=r0_+(er-r0_)*u
      p=Vector((NCX+dx_*ri,NCY+dy_*ri))
    else:
      p=p0+(pt-p0)*u
    col.append(bm.verts.new((p.x,p.y,z)))
  rings[v]=col; return col
underhair=set()
newf=[]; hairunder=[]
for e in bnd:
  f=e.link_faces[0]; a,b=e.verts
  la=next(l for l in f.loops if l.vert==a); lb=next(l for l in f.loops if l.vert==b)
  if la.link_loop_next.vert==b: a,b,la,lb=b,a,lb,la
  ca,cb=column(a),column(b)
  for k in range(RINGS):
    nf=bm.faces.new((ca[k],cb[k],cb[k+1],ca[k+1])); nf.smooth=True
    if k==0 and (ca[1] in underhair or cb[1] in underhair): nf.material_index=1; hairunder.append(nf)
    else: nf.material_index=0; newf.append(nf)
ext=[v for cl in rings.values() for v in cl[1:] if v not in underhair]
for _ in range(int(E('PREP_RELAX',10))):
  bmesh.ops.smooth_vert(bm,verts=ext,factor=0.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
bm.normal_update()
if NSM>0:
  # every column point is put on one smooth surface, a function of angle and height only: from the
  # smoothed edge (radius and height) down to the neck ellipse, so crossing columns make no ridges
  if E('NAPE_PROJ_ALL',0)>0:
    pt_min=NT-0.25 if (NZ>0 and E('NAPE_PROJ_ALL',0)<2) else -1.0
    hroot={v for v in bvl if abs(math.atan2(v.co.x-NCX,-(v.co.y-NCY)))>pt_min and not (bandana_faces and any(f in bandana_faces for f in v.link_faces))}
  else:
    hroot={v for v in bvl if any(f.material_index==1 and f not in bandana_faces for f in v.link_faces)}   # only the hair's edge is ragged
  if hroot:
    HR=list(hroot); bth2=np.array([math.atan2(v.co.x-NCX,-(v.co.y-NCY)) for v in HR])
    brr=np.array([math.hypot(v.co.x-NCX,v.co.y-NCY) for v in HR]); bzz=np.array([v.co.z for v in HR])
    def edge_at(t):
      dd=np.abs(np.remainder(bth2-t+math.pi,2*math.pi)-math.pi); w=np.exp(-(dd/NSM)**2); w/=w.sum()
      return float(brr@w),float(bzz@w)
    def ell_r(t):
      dx,dy=math.sin(t),-math.cos(t); return 1/math.sqrt((dx/NRX)**2+(dy/NRY)**2)
    cache={}; PROJ=set()
    for v0,cl in rings.items():
      if v0 not in hroot: continue
      for v in cl[1:]:
        t=MONO_TH[v0] if v0 in MONO_TH else math.atan2(v.co.x-NCX,-(v.co.y-NCY)); key=round(t,3)
        if key not in cache: cache[key]=edge_at(t)
        rt,zt=cache[key]
        if any(f.material_index==1 for f in v0.link_faces): rt-=E('HAIR_THICK',0.02)*0.5
        sfr=min(1,max(0,(zt-v.co.z)/max(1e-4,zt-ZN))); u=1-(1-sfr)**E('NECK_EASE',2.5)
        r=rt+(ell_r(t)-rt)*u
        v.co.x=NCX+math.sin(t)*r; v.co.y=NCY-math.cos(t)*r; PROJ.add(v)
    # columns that landed on (nearly) the same spot are welded, and the slivers between them dissolved
    pv=[v for v in PROJ if v.is_valid]
    bmesh.ops.remove_doubles(bm,verts=pv,dist=E('NECK_WELD',0.004))
    bmesh.ops.dissolve_degenerate(bm,edges=bm.edges[:],dist=1e-5)
    newf=[f for f in newf if f.is_valid]; PROJ={v for v in PROJ if v.is_valid}
    if E('NAPE_PROJ_ALL',0)>0:
      pv2=[v for v in PROJ if v.is_valid and not v.is_boundary]
      for _ in range(6):
        bmesh.ops.smooth_vert(bm,verts=pv2,factor=0.5,use_axis_x=True,use_axis_y=True,use_axis_z=False)
    bm.normal_update()
    # where the ragged edge doubles back, its columns fold over each other: those faces point into the
    # neck and darken the smoothed shading in stripes.
    fold=[f for f in newf if any(l.vert in PROJ for l in f.loops) and (Vector((f.calc_center_median().x-NCX,f.calc_center_median().y-NCY,0))).dot(f.normal)<0]
    # on the one smooth surface a folded strip lies on top of its neighbours: turn it to face out too
    bmesh.ops.reverse_faces(bm,faces=fold); bm.normal_update()
    print('neck folds turned out',len(fold))
if hairunder:
  hf0=[f for f in bm.faces if f.material_index==1 and f not in set(hairunder) and f not in bandana_faces]
  hs=sorted(hf0,key=lambda f:float(fcol(f)@np.array([.3,.59,.11])))
  ref=hs[len(hs)//4].calc_center_median() and None
  # a texel at the centre of a typical dark hair face (corners can sit on island edges)
  fr=hs[len(hs)//4]; ref=sum((l[uvl].uv for l in fr.loops),Vector((0,0)))/len(fr.loops)
  for f in hairunder:
    for l in f.loops: l[uvl].uv=ref
print('neck faces',len(newf),'under-hair faces',len(hairunder))
# --- neck skin patch: colour per direction from the skin just above each edge vertex
from PIL import Image as PI,ImageDraw as PD
R=256; msk=PI.new('L',(R,R),0); dr=PD.Draw(msk); NF=set(newf)
for f in bm.faces:
  if f not in NF: dr.polygon([(l[uvl].uv.x*R,l[uvl].uv.y*R) for l in f.loops],fill=255,outline=255)
from scipy.ndimage import binary_dilation,gaussian_filter1d
M=binary_dilation(np.array(msk)>0,iterations=2); ii=np.pad(M.astype(np.int32).cumsum(0).cumsum(1),((1,0),(1,0)))
best=None
for PW,PH in ((48,16),(40,12),(32,10),(24,8),(16,6)):
  for y in range(1,R-PH-1):
    for x in range(1,R-PW-1):
      if ii[y+PH,x+PW]-ii[y,x+PW]-ii[y+PH,x]+ii[y,x]==0: best=(x,y); break
    if best: break
  if best: break
if best is None:
  PW,PH=24,8
  occ=ii[PH+1:R-1,PW+1:R-1]-ii[1:R-PH-1,PW+1:R-1]-ii[PH+1:R-1,1:R-PW-1]+ii[1:R-PH-1,1:R-PW-1]
  by,bx=np.unravel_index(np.argmin(occ),occ.shape); best=(int(bx)+1,int(by)+1)
px0,py0=best[0]*S//R,best[1]*S//R; pw,ph=PW*S//R,PH*S//R
NA=pw; TH=np.linspace(-math.pi*1.15,math.pi*1.15,NA)
# jaw plane (aligned coords): z = JAW_Z + JAW_K*(y - JAW_Y). Skin below it is the scan's neck, which
# was under the hood and is shadowed: it is moved onto the patch too. Front of the neck can stay real.
JZ,JY,JK=E('JAW_Z',-9),E('JAW_Y',0),E('JAW_K',0)
def jaw(co): return JZ+JK*(co.y-JY)
sk=[(theta(f.calc_center_median()),f.calc_center_median().z,fcol(f),f)
    for f in bm.faces if f.material_index==0 and f not in NF and not is_bandana_col(fcol(f))]
col=np.zeros((NA,3)); ok=np.zeros(NA,bool)
bsz=E('BANDANA_SAMPLE_Z',-9); nsz=E('NECK_SAMPLE_Z',-9)
bnd_pts=[(theta(v.co),v.co.z) for v in rings if v.is_valid]
for j,t in enumerate(TH):
  if bsz>0:
    acc=[c for th,z,c,f in sk if abs(math.remainder(th-t,2*math.pi))<0.45 and bsz<z<bsz+0.065 and c@[.3,.59,.11]>0.18]
  elif nsz>0:
    acc=[c for th,z,c,f in sk if abs(math.remainder(th-t,2*math.pi))<0.55 and nsz<z<nsz+0.060 and c@[.3,.59,.11]>E('NECK_SAMPLE_LUM',0.22)]
  elif E('NECK_SAMPLE_EDGE',0)>0:
    near=[zb for tb,zb in bnd_pts if abs(math.remainder(tb-t,2*math.pi))<0.22]
    ze=float(np.median(near)) if near else JZ
    acc=[c for th,z,c,f in sk if abs(math.remainder(th-t,2*math.pi))<0.25 and 0.002<z-ze<E('JAW_BAND',0.025)]
  else:
    acc=[c for th,z,c,f in sk if abs(math.remainder(th-t,2*math.pi))<0.25 and 0.004<z-jaw(f.calc_center_median())<E('JAW_BAND',0.03)]
  if len(acc)>=3: col[j]=np.median(np.array(acc),0); ok[j]=True
lum=col@np.array([.3,.59,.11]); med=np.median(lum[ok]); ok&=lum>med*E('NECK_MIN_LUM',0.85)
ok&=np.abs(np.angle(np.exp(1j*TH)))<E('NECK_BACKA',9)   # behind this angle the scan skin is under hair/hood: fill from the sides
good=np.where(ok)[0]
for j in range(NA):
  if not ok[j]:
    dd=np.array([math.remainder(TH[g]-TH[j],2*math.pi) for g in good]); w=1/(np.abs(dd)+1e-3)**2
    col[j]=(col[good]*w[:,None]).sum(0)/w.sum()
if E('NECK_UNIFORM',0)>0:
  # blend smoothly toward a single face-matched skin tone around all 360° (eliminates front/back tone bands)
  ucol=np.median(col[good],0)
  a_=min(1.0,max(0.0,E('NECK_UNIFORM',0)))
  col=col*(1-a_)+ucol[None]*a_
lml=E('LOW_MIN_LUM',0.0); lby=E('LOW_BEARD_Y',0.02); lymin=E('LOW_Y_MIN',-9.0)
low=[f for th,z,c,f in sk if f.calc_center_median().y>=lymin and (f.calc_center_median().y>=lby or c@[.3,.59,.11]>=lml) and all(l.vert.co.z<jaw(l.vert.co)+0.004 for l in f.loops)]
def is_stud(f):
  c=f.calc_center_median(); col_=fcol(f); lum_=col_@[.3,.59,.11]; sat_=colorsys.rgb_to_hsv(*col_)[1]
  return abs(c.x)>0.055 and lum_>0.45 and sat_<0.24
# hair that hangs well below the jaw line at the back (the scan's nape flap) is cut
HT=E('HAIR_TRIM',0.01)   # -1 keeps long hair (twists, locs) that hangs below the jaw
TZ=E('TRIM_Z',1.58)
spk=[f for f in bm.faces if HT>=0 and f.material_index==1 and f not in bandana_faces and not is_stud(f)
     and (all(l.vert.co.z<jaw(l.vert.co)-HT for l in f.loops) or min(l.vert.co.z for l in f.loops)<TZ)]
bmesh.ops.delete(bm,geom=spk,context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
low+=[f for f in filled if f.is_valid]
print('nape hair spikes trimmed',len(spk))
print('neck faces retextured',len(low))
col=gaussian_filter1d(col,sigma=NA*(0.08 if nsz>0 else 0.02),axis=0,mode='wrap')
rng=np.random.default_rng(5); nz=gaussian_filter1d(gaussian_filter1d(rng.normal(0,1,(ph,pw)),1.2,0),1.2,1)
patch=np.repeat(col[None],ph,0)
ZT=max([v.co.z for v in rings if v.is_valid]+[l.vert.co.z for f in low if f.is_valid for l in f.loops]); m=4/S
# NECK_BLEND (metres): a flat neck tone leaves a line where it meets the scan. The patch instead starts, at
# every angle, from the scan's own colour just above the join and eases into the neck tone over this height
if E('NECK_BLEND',0)>0:
  patched={f for f in newf+low if f.is_valid}
  join=[((theta(e.verts[0].co)+math.remainder(theta(e.verts[1].co)-theta(e.verts[0].co),2*math.pi)/2),(e.verts[0].co.z+e.verts[1].co.z)/2)
        for e in {e for f in patched for e in f.edges} if len(e.link_faces)==2
        and sum(g in patched for g in e.link_faces)==1 and any(g not in patched and g.material_index==0 for g in e.link_faces)]
  jt=np.array([t for t,_ in join]); jz=np.array([z for _,z in join])
  sv=[(th,z,c) for th,z,c,f in sk if f.is_valid and f not in patched]
  st_=np.array([x[0] for x in sv]); sz_=np.array([x[1] for x in sv]); sc_=np.array([x[2] for x in sv]); sl_=sc_@np.array([.3,.59,.11])
  arc=lambda a,t: np.abs(np.remainder(a-t+math.pi,2*math.pi)-math.pi)
  ez=np.zeros(NA); ec=np.zeros((NA,3)); eok=np.zeros(NA,bool); floor=float(np.median(col@np.array([.3,.59,.11])))*E('NECK_BLEND_MIN_LUM',0.6)
  for j,t in enumerate(TH):
    w=np.exp(-(arc(jt,t)/0.06)**2)+1e-9; ez[j]=(jz*w).sum()/w.sum()
    near=(arc(st_,t)<0.10)&(sz_>ez[j]-0.002)&(sz_<ez[j]+E('NECK_BLEND_BAND',0.007))&(sl_>floor)   # beard and shadow are not skin tone
    if near.sum()>=3: ec[j]=np.median(sc_[near],0); eok[j]=True
  g_=np.where(eok)[0]
  for j in np.where(~eok)[0]:
    w=1/(arc(TH[g_],TH[j])+1e-3)**2; ec[j]=(ec[g_]*w[:,None]).sum(0)/w.sum()
  ec=gaussian_filter1d(ec,sigma=NA*0.012,axis=0,mode='nearest')
  zrow=ZT-np.arange(ph)/(ph-1)*(ZT-ZN)
  u_=np.clip((ez[None]-zrow[:,None])/E('NECK_BLEND',0),0,1); u_=(u_*u_*(3-2*u_))[...,None]
  patch=ec[None]*(1-u_)+col[None]*u_
  print('neck blended from the join: angles sampled',int(eok.sum()),'of',NA,'height %.3f-%.3f'%(ez.min(),ez.max()),'patch',pw,'x',ph)
patch=patch*(1+0.02*nz/np.std(nz))[...,None]
P[py0:py0+ph,px0:px0+pw,:3]=np.clip(patch,0,1)
for nf in [f for f in newf+low if f.is_valid]:
  ts=[theta(l.vert.co) for l in nf.loops]
  if max(ts)-min(ts)>math.pi: ts=[t+2*math.pi if t<0 else t for t in ts]
  for l,t in zip(nf.loops,ts):
    u=(px0+(t-TH[0])/(TH[-1]-TH[0])*(pw-1))/S; vv=(py0+(ZT-l.vert.co.z)/(ZT-ZN)*(ph-1))/S
    l[uvl].uv=(min(max(u,px0/S+m),(px0+pw)/S-m),min(max(vv,py0/S+m),(py0+ph)/S-m))
# HAIR_DARKEN: Meshy paints skin-coloured gaps between curls; texels used only by hair faces that read
# as skin are pulled to the hair's own dark colour (value = how far, 0..1), so no scalp shows through
if E('HAIR_DARKEN',0)>0:
  from PIL import Image as PI2,ImageDraw as PD2
  mh=PI2.new('L',(S,S),0); ms=PI2.new('L',(S,S),0); dh,ds=PD2.Draw(mh),PD2.Draw(ms)
  for f in bm.faces:
    pts=[(l[uvl].uv.x*S,l[uvl].uv.y*S) for l in f.loops]
    (dh if (f.material_index==1 and f not in bandana_faces and not is_stud(f)) else ds).polygon(pts,fill=255)
  # texels only hair faces use (excluding bright low-saturation ear studs)
  hm=(np.array(mh)>0)&~(np.array(ms)>0)
  rgb=P[...,:3]; lum_=rgb@np.array([.3,.59,.11],np.float32)
  mx_,mn_=rgb.max(2),rgb.min(2); sat_=(mx_-mn_)/(mx_+1e-4)
  hm&=~((lum_>0.42)&(sat_<0.22))
  dark=np.median(rgb[hm&(lum_<np.percentile(lum_[hm],40))],0)
  w=np.clip((lum_-E('HAIR_DARK_LUM',0.12))/0.10,0,1)*hm*E('HAIR_DARKEN',0)
  from scipy.ndimage import gaussian_filter
  w=gaussian_filter(w.astype(np.float32),1.0)
  P[...,:3]=rgb*(1-w[...,None])+dark*w[...,None]
  # hair faces that still sample skin (their UVs sit in the skin's texture) take one dark hair texel
  hfs=[f for f in bm.faces if f.material_index==1 and f not in bandana_faces and not is_stud(f)]
  hl=np.array([float(fcol(f)@np.array([.3,.59,.11])) for f in hfs])
  fr=hfs[int(np.argsort(hl)[len(hl)//5])]; ref=sum((l[uvl].uv for l in fr.loops),Vector((0,0)))/len(fr.loops)
  nre=0
  for f,L in zip(hfs,hl):
    if L>E('HAIR_DARK_LUM',0.12)+0.06:
      for l in f.loops: l[uvl].uv=ref
      nre+=1
  print('hair darkened texels',int((w>0.5).sum()),'faces moved to dark hair',nre)
# HAIR_SMOOTH: relax the hair surface (Meshy curls come out as sharp spikes; a few passes round them into coils)
if E('HAIR_SMOOTH',0)>0:
  hv=[v for v in bm.verts if v.link_faces and all(f.material_index==1 and f not in bandana_faces and not is_stud(f) for f in v.link_faces) and not v.is_boundary]
  for _ in range(int(E('HAIR_SMOOTH',0))):
    bmesh.ops.smooth_vert(bm,verts=hv,factor=0.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
  print('hair smoothed',len(hv),'verts')
# --- one level of smooth subdivision: the scan is coarse and reads faceted under game lights
# --- write: materials and images the way graft2 expects
bm.faces.index_update(); DBG={f.index for f in newf if f.is_valid}
me=bpy.data.meshes.new(S_.get('OUT_OBJECT','Head')); bm.to_mesh(me); bm.free()
for p in me.polygons: p.use_smooth=True
if E('SUBDIV',1)>0:
  tmpo=bpy.data.objects.new('t',me); bpy.context.scene.collection.objects.link(tmpo)
  md=tmpo.modifiers.new('s','SUBSURF'); md.levels=int(E('SUBDIV',1)); md.uv_smooth='PRESERVE_BOUNDARIES'
  dg=bpy.context.evaluated_depsgraph_get(); me2=bpy.data.meshes.new_from_object(tmpo.evaluated_get(dg))
  bpy.data.objects.remove(tmpo); me2.name=me.name; me=me2
  print('subdivided to',len(me.polygons),'faces')
base=bpy.data.images.new('Likeness_Base',S,S); base.pixels.foreach_set(P.ravel()); base.pack()
nrm=bpy.data.images.new('Likeness_Normal',S,S,is_data=True)   # data first: changing colour space later drops the pixels
nn=np.zeros((S,S,4),np.float32); nn[...]=(0.5,0.5,1,1); nrm.pixels.foreach_set(nn.ravel()); nrm.pack()
def mat(name,rough):
  m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; bs=nt.nodes['Principled BSDF']
  tb=nt.nodes.new('ShaderNodeTexImage'); tb.image=base; nt.links.new(tb.outputs['Color'],bs.inputs['Base Color'])
  tn=nt.nodes.new('ShaderNodeTexImage'); tn.image=nrm; nm=nt.nodes.new('ShaderNodeNormalMap')
  nt.links.new(tn.outputs['Color'],nm.inputs['Color']); nt.links.new(nm.outputs['Normal'],bs.inputs['Normal'])
  bs.inputs['Roughness'].default_value=rough; bs.inputs['Specular IOR Level'].default_value=E('SPEC',0.25); return m
me.materials.append(mat('Likeness_Skin',E('SKIN_ROUGH',0.72))); me.materials.append(mat('Likeness_Hair',E('HAIR_ROUGH',0.9)))
if os.environ.get('DEBUG_NECK'):
  me.materials.append(bpy.data.materials.new('dbg'))
  for p_ in me.polygons:
    if p_.index in DBG: p_.material_index=2
for x in list(bpy.data.objects): bpy.data.objects.remove(x)
out=bpy.data.objects.new(S_.get('OUT_OBJECT','Head'),me)
bpy.context.scene.collection.objects.link(out)
bpy.ops.wm.save_as_mainfile(filepath=S_['OUT_BLEND'])
print('saved',S_['OUT_BLEND'],len(me.vertices),'verts; neck axis y',round(AXY,4))

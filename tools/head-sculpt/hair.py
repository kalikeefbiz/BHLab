# Build Quanny's head .blend: textured head, bandana shell (paisley projected from the photos), locs.
import bpy,bmesh,sys,json,numpy as np,math,os
from mathutils import Vector
from mathutils.bvhtree import BVHTree
a=sys.argv[sys.argv.index('--')+1:];VF,FIT,CFG,TEX,OUT=a
cfg=json.load(open(CFG));fit=json.load(open(FIT))
bpy.ops.wm.open_mainfile(filepath='/tmp/qn/mpfb_base.blend')
b=[o for o in bpy.data.objects if o.type=='MESH'][0];b.name='QN_Head'
for m in list(b.modifiers):b.modifiers.remove(m)
if b.data.shape_keys:b.shape_key_clear()
V=np.load(VF)
for i,v in enumerate(b.data.vertices):v.co=V[i]
gi=b.vertex_groups['body'].index;keepg={gi,b.vertex_groups['helper-l-eye'].index,b.vertex_groups['helper-r-eye'].index}
bm=bmesh.new();bm.from_mesh(b.data);dl=bm.verts.layers.deform.active
bmesh.ops.delete(bm,geom=[v for v in bm.verts if not (keepg&set(v[dl].keys())) or v.co.z<1.36],context='VERTS');bm.to_mesh(b.data);bm.free()

# eyes: MakeHuman gives them their own full-square UVs; squeeze them into a free corner of the head texture
_eg={b.vertex_groups['helper-l-eye'].index,b.vertex_groups['helper-r-eye'].index}
_ev=set(i for i,v in enumerate(b.data.vertices) if any(g.group in _eg for g in v.groups))
_uv=b.data.uv_layers[0]
for _p in b.data.polygons:
  if all(i in _ev for i in _p.vertices):
    for _li in _p.loop_indices:_u=_uv.data[_li].uv;_uv.data[_li].uv=(0.02+_u[0]*0.12,0.02+_u[1]*0.12)
for p in b.data.polygons:p.use_smooth=True
for o in list(bpy.data.objects):
  if o!=b:bpy.data.objects.remove(o)
def mat(name,img=None,rough=0.7,col=(0.5,0.5,0.5,1)):
  m=bpy.data.materials.new(name);m.use_nodes=True;bs=m.node_tree.nodes['Principled BSDF'];bs.inputs['Roughness'].default_value=rough;bs.inputs['Specular IOR Level'].default_value=0.2
  if img:
    tn=m.node_tree.nodes.new('ShaderNodeTexImage');tn.image=bpy.data.images.load(img);m.node_tree.links.new(tn.outputs[0],bs.inputs['Base Color'])
  else:bs.inputs['Base Color'].default_value=col
  return m
b.data.materials.clear();b.data.materials.append(mat('Likeness_Skin',TEX,0.72))
# ---- side-plane mapping (photo px <-> model forward/up)
s=fit['side']['s'];th=fit['side']['th'];t=np.array(fit['side']['t']);R=np.array([[math.cos(th),-math.sin(th)],[math.sin(th),math.cos(th)]])
def px2m(x,y):q=s*np.array([x,-y])@R.T+t;return q  # (forward, z)
E=np.array([px2m(*p) for p in cfg['bandana_edge']])  # edge line, front to back
o_=np.argsort(E[:,0]);ef,ez=E[o_,0],E[o_,1]
def edge_z(f):
  if f<ef[0]:return ez[0]
  return np.interp(f,ef,ez)
# ---- bandana shell: skull above the edge, pushed out
hv=np.array([v.co[:] for v in b.data.vertices])
bm=bmesh.new();bm.from_mesh(b.data);bm.verts.ensure_lookup_table()
eyes=set(i for i,v in enumerate(b.data.vertices) if any(g.group!=gi for g in v.groups) and not any(g.group==gi for g in v.groups))
keep=[v for v in bm.verts if v.index not in eyes and v.co.z>edge_z(-v.co.y)-0.002]
bm2=bmesh.new()
mp={}
for v in keep:mp[v.index]=bm2.verts.new(v.co)
for f in bm.faces:
  if all(v.index in mp for v in f.verts):bm2.faces.new([mp[v.index] for v in f.verts])
bm2.normal_update()
th_top=cfg.get('bandana_puff',0.012);th_edge=cfg.get('bandana_edge_puff',0.005)
for v in bm2.verts:
  h=v.co.z-edge_z(-v.co.y);w=min(1,h/0.05);d=th_edge+(th_top-th_edge)*w
  v.co=v.co+v.normal*d
bmesh.ops.smooth_vert(bm2,verts=bm2.verts,factor=0.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
# rolled edge: extrude the boundary down/in a little for a folded hem
bnd=[e for e in bm2.edges if e.is_boundary]
ret=bmesh.ops.extrude_edge_only(bm2,edges=bnd)
for v in [x for x in ret['geom'] if isinstance(x,bmesh.types.BMVert)]:
  v.co.z-=0.004;r=Vector((v.co.x,v.co.y+0.02,0));v.co-=r.normalized()*0.004 if r.length>0 else Vector()
bme=bpy.data.meshes.new('Bandana');bm2.to_mesh(bme);bm2.free();bm.free()
band=bpy.data.objects.new('Bandana',bme);bpy.context.scene.collection.objects.link(band)
for p in bme.polygons:p.use_smooth=True
sol=band.modifiers.new('solid','SOLIDIFY');sol.thickness=0.002;sol.offset=-1
# knot at the back: two lobes and a tail, from the side photo's knot position
kn=px2m(*cfg['bandana_knot']);kz=kn[1];ky=-kn[0]
for dx,sx,sz,rot in [(-0.018,0.018,0.014,0.4),(0.018,0.018,0.014,-0.4)]:
  bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,radius=1,location=(dx,ky+0.006,kz))
  k=bpy.context.object;k.scale=(sx,0.012,sz);k.rotation_euler=(0,rot,0);k.name='Knot'
tl=px2m(*cfg['bandana_tail_end']);L_=abs(kz-tl[1])
for dx,rz in [(-0.012,0.15),(0.012,-0.12)]:
  bpy.ops.mesh.primitive_cube_add(size=1,location=(dx,ky+0.016,kz-L_/2));tail=bpy.context.object;tail.name='Tail';tail.scale=(0.035,0.003,L_);tail.rotation_euler=(0.12,0,rz)
for o in [x for x in bpy.data.objects if x.name.startswith(('Knot','Tail'))]:
  bpy.context.view_layer.objects.active=o;o.select_set(True)
bpy.ops.object.select_all(action='DESELECT')
for o in [x for x in bpy.data.objects if x.name.startswith(('Knot','Tail'))]+[band]:o.select_set(True)
bpy.context.view_layer.objects.active=band;bpy.ops.object.transform_apply(location=False,rotation=True,scale=True);bpy.ops.object.join()
band=bpy.context.object
# bandana texture: projection from the original photos (front where it faces forward, side elsewhere), baked to its own UVs
from PIL import Image
fw,fh=Image.open(cfg['front_img']).size;sw,sh=Image.open(cfg['side_img']).size
A2=np.array(fit['front']['A']);tf=np.array(fit['front']['t'])
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(island_margin=0.02);bpy.ops.object.mode_set(mode='OBJECT')
me=band.data;base=me.uv_layers[0].name;uf=me.uv_layers.new(name='front');us=me.uv_layers.new(name='side');ut=me.uv_layers.new(name='top');uw=me.uv_layers.new(name='w')
for poly in me.polygons:
  for li in poly.loop_indices:
    p=np.array(band.matrix_world@me.vertices[me.loops[li].vertex_index].co)
    u,v=A2@p+tf;inf=float(v>cfg.get('front_top',35));v=max(v,cfg.get('front_top',35));uf.data[li].uv=(u/fw,1-v/fh)
    q=(np.array([-p[1],p[2]])-t)@R/s;qy=max(-q[1],cfg.get('side_top',30));us.data[li].uv=(q[0]/sw,1-qy/sh);ut.data[li].uv=(p[0]*6,p[1]*6);ins=float(-q[1]>cfg.get('side_top',30));uw.data[li].uv=(inf,ins)
m=bpy.data.materials.new('proj');m.use_nodes=True;N=m.node_tree.nodes;Lk=m.node_tree.links
for n in list(N):N.remove(n)
outn=N.new('ShaderNodeOutputMaterial');em=N.new('ShaderNodeEmission');Lk.new(em.outputs[0],outn.inputs[0])
def tx(path,uv):
  tn=N.new('ShaderNodeTexImage');tn.image=bpy.data.images.load(path);tn.extension='EXTEND';um=N.new('ShaderNodeUVMap');um.uv_map=uv;Lk.new(um.outputs[0],tn.inputs[0]);return tn
tF=tx('/tmp/qn/front_band.png','front');tS=tx('/tmp/qn/side_band.png','side')
geo=N.new('ShaderNodeNewGeometry');sep=N.new('ShaderNodeSeparateXYZ');Lk.new(geo.outputs['Normal'],sep.inputs[0])
# front only where the surface faces the camera (-y); everything else from the side photo
neg=N.new('ShaderNodeMath');neg.operation='MULTIPLY';neg.inputs[1].default_value=-1;Lk.new(sep.outputs[1],neg.inputs[0])
mr=N.new('ShaderNodeMapRange');mr.inputs[1].default_value=0.75;mr.inputs[2].default_value=0.45;Lk.new(neg.outputs[0],mr.inputs[0])
mx=N.new('ShaderNodeMix');mx.data_type='RGBA';Lk.new(mr.outputs[0],mx.inputs[0]);Lk.new(tF.outputs[0],mx.inputs[6]);Lk.new(tS.outputs[0],mx.inputs[7])
tT=tx('/tmp/qn/band_tile.png','top');tT.extension='REPEAT'
wm=N.new('ShaderNodeUVMap');wm.uv_map='w';ws=N.new('ShaderNodeSeparateXYZ');Lk.new(wm.outputs[0],ws.inputs[0])
# outside-the-photo weight: front part uses front flag, side part uses side flag
lf=N.new('ShaderNodeMix');lf.data_type='FLOAT';Lk.new(mr.outputs[0],lf.inputs[0]);Lk.new(ws.outputs[0],lf.inputs[2]);Lk.new(ws.outputs[1],lf.inputs[3])
inv=N.new('ShaderNodeMath');inv.operation='SUBTRACT';inv.inputs[0].default_value=1.0;Lk.new(lf.outputs[0],inv.inputs[1])
upr=N.new('ShaderNodeMapRange');upr.inputs[1].default_value=0.55;upr.inputs[2].default_value=0.8;Lk.new(sep.outputs[2],upr.inputs[0])
up=N.new('ShaderNodeMath');up.operation='MAXIMUM';Lk.new(upr.outputs[0],up.inputs[0]);Lk.new(inv.outputs[0],up.inputs[1])
mx2=N.new('ShaderNodeMix');mx2.data_type='RGBA';Lk.new(up.outputs[0],mx2.inputs[0]);Lk.new(mx.outputs[2],mx2.inputs[6]);Lk.new(tT.outputs[0],mx2.inputs[7]);Lk.new(mx2.outputs[2],em.inputs[0])
img=bpy.data.images.new('bandana',1024,1024);tb=N.new('ShaderNodeTexImage');tb.image=img;N.active=tb
me.materials.clear();me.materials.append(m)
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=4;sc.cycles.device='CPU'
band.select_set(True);bpy.context.view_layer.objects.active=band
bpy.ops.object.bake(type='EMIT',margin=8,uv_layer=base)
bp=OUT.replace('.blend','_bandana.png');img.filepath_raw=bp;img.file_format='PNG';img.save()
for nm in ['front','side','top','w']:me.uv_layers.remove(me.uv_layers[nm])
me.materials.clear();me.materials.append(mat('Bandana',bp,0.85))
# ---- locs: rope strands rooted along (and just above) the bandana edge, hanging and swinging, bead ends,
# dark roots to lighter brown tips (vertex colour)
rng=np.random.default_rng(int(cfg.get('locs',{}).get('seed',3)))
bvh=BVHTree.FromObject(b,bpy.context.evaluated_depsgraph_get())
LOC=cfg.get('locs',{});n=LOC.get('count',110);r0=LOC.get('radius',0.0032);NP=14
curves=bpy.data.curves.new('Locs','CURVE');curves.dimensions='3D';curves.bevel_depth=r0;curves.bevel_resolution=2;curves.use_fill_caps=True
angs=np.linspace(-140,140,n)+rng.normal(0,1.2,n)
for k,deg in enumerate(angs):
  ang=math.radians(deg);ax=math.sin(ang);ay=math.cos(ang)
  zc=edge_z(-(ay*0.09-0.02))+rng.uniform(*LOC.get('root_up',[0.008,0.018]))   # roots start under the bandana
  hit=bvh.ray_cast(Vector((ax*0.3,-0.02+ay*0.3,zc)),Vector((-ax,-ay,0)))
  if hit[0] is None:continue
  p0=np.array(hit[0]);nrm=np.array(hit[1]);out=nrm.copy();out[2]=0;out/=np.linalg.norm(out)+1e-9
  front=abs(deg)>115            # temples: frame the face
  ln=(rng.uniform(0.085,0.12) if front else rng.uniform(0.10,0.15))+LOC.get('root_up',[0.008,0.018])[1]
  swing=rng.normal(0,0.012,2);bend=rng.uniform(0.004,0.012)
  pts=[]
  for j in range(NP):
    u=j/(NP-1)
    pt=p0+nrm*0.003+out*(bend*math.sin(min(u*2.2,1)*math.pi/2)+0.004*u)+np.array([swing[0]*u**1.5,swing[1]*u**1.5,-ln*u])
    if front:pt[1]-=0.006*u            # the temple locs lean a little forward
    pts.append(pt)
  sp=curves.splines.new('POLY');sp.points.add(len(pts)-1)
  for j,pt in enumerate(pts):
    u_=j/(NP-1);sp.points[j].co=(*pt,1);sp.points[j].radius=(1.5 if j==NP-1 else (0.95-0.08*u_)*(1+0.10*math.sin(j*2.3+k)))
locs=bpy.data.objects.new('Locs',curves);bpy.context.scene.collection.objects.link(locs)
bpy.context.view_layer.objects.active=locs;locs.select_set(True);bpy.ops.object.convert(target='MESH')
for p in locs.data.polygons:p.use_smooth=True
me=locs.data;ca=me.color_attributes.new('Col','BYTE_COLOR','POINT')
zs=np.array([v.co.z for v in me.vertices]);top=zs.max();
root=np.array([0.010,0.006,0.0035]);tip=np.array(LOC.get('tip',[0.065,0.026,0.009]))
for i,v in enumerate(me.vertices):
  u=np.clip((top-v.co.z)/0.16,0,1)**2.0;c=root+(tip-root)*u+rng.normal(0,0.002,3);ca.data[i].color=(*np.clip(c,0,1),1)
m=bpy.data.materials.new('Likeness_Hair');m.use_nodes=True;bs=m.node_tree.nodes['Principled BSDF'];bs.inputs['Roughness'].default_value=0.85;bs.inputs['Specular IOR Level'].default_value=0.15
an=m.node_tree.nodes.new('ShaderNodeVertexColor');an.layer_name='Col';m.node_tree.links.new(an.outputs[0],bs.inputs['Base Color'])
# rope twist: a little bump so it doesn't read as smooth tubes
me.materials.append(m)
bpy.ops.wm.save_as_mainfile(filepath=OUT);print('saved',OUT,len(locs.data.vertices),'loc verts')

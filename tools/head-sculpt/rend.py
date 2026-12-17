# render a head (V from npz/npy) front-on, ortho, clay; save camera mapping
import bpy,sys,numpy as np,json,os,bmesh
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:];VF,OUT=a[0],a[1];VIEW=a[2] if len(a)>2 else 'front'
bpy.ops.wm.open_mainfile(filepath='/tmp/qn/mpfb_base.blend')
b=[o for o in bpy.data.objects if o.type=='MESH'][0]
for m in list(b.modifiers):b.modifiers.remove(m)
if b.data.shape_keys: b.shape_key_clear()
V=np.load(VF)
for i,v in enumerate(b.data.vertices): v.co=V[i]
gi=b.vertex_groups['body'].index;keepg={gi,b.vertex_groups['helper-l-eye'].index,b.vertex_groups['helper-r-eye'].index}
bm=bmesh.new();bm.from_mesh(b.data);dl=bm.verts.layers.deform.active
bmesh.ops.delete(bm,geom=[v for v in bm.verts if not (keepg & set(v[dl].keys()))],context='VERTS');bm.to_mesh(b.data);bm.free()

# eyes: MakeHuman gives them their own full-square UVs; squeeze them into a free corner of the head texture
_eg={b.vertex_groups['helper-l-eye'].index,b.vertex_groups['helper-r-eye'].index}
_ev=set(i for i,v in enumerate(b.data.vertices) if any(g.group in _eg for g in v.groups))
_uv=b.data.uv_layers[0]
for _p in b.data.polygons:
  if all(i in _ev for i in _p.vertices):
    for _li in _p.loop_indices:_u=_uv.data[_li].uv;_uv.data[_li].uv=(0.02+_u[0]*0.12,0.02+_u[1]*0.12)
mod=b.modifiers.new('s','SUBSURF');mod.levels=1;mod.render_levels=2;mod.uv_smooth='PRESERVE_BOUNDARIES'
for p in b.data.polygons:p.use_smooth=True
mat=bpy.data.materials.new('clay');mat.use_nodes=True;bs=mat.node_tree.nodes['Principled BSDF'];bs.inputs['Base Color'].default_value=(0.42,0.27,0.19,1);bs.inputs['Roughness'].default_value=0.6
import os
TEX=os.environ.get('TEX')
if TEX:
  nt=mat.node_tree;tn=nt.nodes.new('ShaderNodeTexImage');tn.image=bpy.data.images.load(TEX);nt.links.new(tn.outputs[0],bs.inputs['Base Color']);bs.inputs['Roughness'].default_value=0.75;bs.inputs['Specular IOR Level'].default_value=0.2
b.data.materials.clear();b.data.materials.append(mat)
sc=bpy.context.scene;sc.render.engine='BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x=sc.render.resolution_y=800
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam'));sc.collection.objects.link(cam);sc.camera=cam
cam.data.type='ORTHO';cam.data.ortho_scale=0.30
hz=1.60
if VIEW=='front': cam.location=(0,-1.0,hz);cam.rotation_euler=(np.pi/2,0,0)
elif VIEW=='side': cam.location=(1.0,-0.06,hz);cam.rotation_euler=(np.pi/2,0,np.pi/2)
else:
  import math;ang=math.radians(35);cam.location=(math.sin(ang)*1.0,-0.06-math.cos(ang)*1.0,hz);cam.rotation_euler=(np.pi/2,0,ang)
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(0.02,0.02,0.025,1)
for loc,e in [((-0.6,-1,1.9),60),((0.7,-0.8,1.7),25),((0,0.8,1.8),20)]:
  L=bpy.data.objects.new('l',bpy.data.lights.new('l','AREA'));L.data.energy=e;L.data.size=1.0;L.location=loc;sc.collection.objects.link(L)
  d=Vector((0,0,1.6))-Vector(loc);L.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
sc.render.filepath=OUT;bpy.ops.render.render(write_still=True)
json.dump({'view':VIEW,'ortho':0.30,'hz':hz,'res':800},open(OUT+'.json','w'))

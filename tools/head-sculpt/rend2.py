import bpy,sys,math,numpy as np
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:];BL,OUT=a[0],a[1];views=a[2].split(',')
bpy.ops.wm.open_mainfile(filepath=BL)
h=bpy.data.objects['QN_Head'];m=h.modifiers.new('s','SUBSURF');m.levels=1;m.render_levels=2;m.uv_smooth='PRESERVE_BOUNDARIES'
sc=bpy.context.scene;sc.render.engine='BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
sc.render.resolution_x=sc.render.resolution_y=800
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=0.34
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(0.05,0.05,0.055,1)
for loc,e in [((-0.6,-1,1.9),60),((0.7,-0.8,1.7),25),((0,0.8,1.8),20)]:
  L=bpy.data.objects.new('l',bpy.data.lights.new('l','AREA'));L.data.energy=e;L.data.size=1.0;L.location=loc;sc.collection.objects.link(L)
  L.rotation_euler=(Vector((0,0,1.6))-Vector(loc)).to_track_quat('-Z','Y').to_euler()
for v in views:
  ang=math.radians({'front':0,'tq':35,'side':90,'back':180,'tqb':135}[v]);hz=1.60
  cam.location=(math.sin(ang),-0.04-math.cos(ang),hz);cam.rotation_euler=(math.pi/2,0,ang)
  sc.render.filepath=f'{OUT}_{v}.png';bpy.ops.render.render(write_still=True)

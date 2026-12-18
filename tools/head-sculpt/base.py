import bpy,sys,os,numpy as np
sys.argv=[sys.argv[0]]
exec(open("/home/user/Hood-Hero-Lab/art/source/hood-hero/body-male-v1/pipeline/mpfb_boot.py").read())
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
body=HumanService.create_human()
for k,v in {"gender":1.0,"age":0.35,"muscle":0.6,"weight":0.35,"height":0.6,"proportions":0.5,"african":1.0,"asian":0.0,"caucasian":0.0}.items():
  HumanObjectProperties.set_value(k,v,entity_reference=body)
TargetService.reapply_macro_details(body)
print('verts',len(body.data.vertices),'groups',len(body.vertex_groups),[g.name for g in body.vertex_groups][:40])
print('shape keys',[k.name for k in body.data.shape_keys.key_blocks][:20] if body.data.shape_keys else None)
print('mw',body.matrix_world)
bpy.ops.wm.save_as_mainfile(filepath='/tmp/qn/mpfb_base.blend')

import bpy,numpy as np
bpy.ops.wm.open_mainfile(filepath='/tmp/qn/mpfb_base.blend')
b=[o for o in bpy.data.objects if o.type=='MESH'][0]
g={b.vertex_groups['helper-l-eye'].index,b.vertex_groups['helper-r-eye'].index}
np.save('/tmp/qn/eye.npy',np.array([any(x.group in g for x in v.groups) for v in b.data.vertices]))

import bpy,numpy as np
bpy.ops.wm.open_mainfile(filepath='/tmp/qn/mpfb_base.blend')
b=[o for o in bpy.data.objects if o.type=='MESH'][0]
[setattr(m,'show_viewport',False) for m in b.modifiers]; print([m.type for m in b.modifiers]); dg=bpy.context.evaluated_depsgraph_get(); ev=b.evaluated_get(dg)
V=np.array([v.co[:] for v in ev.data.vertices]); mw=np.array(b.matrix_world)
V=(np.c_[V,np.ones(len(V))]@mw.T)[:,:3]
gi=b.vertex_groups['body'].index
body=np.array([any(g.group==gi for g in v.groups) for v in b.data.vertices])
F=np.array([list(p.vertices) for p in b.data.polygons if len(p.vertices)==4]+[[*p.vertices,p.vertices[0]] for p in b.data.polygons if len(p.vertices)==3])
np.savez('/tmp/qn/base.npz',V=V,body=body,F=F,mw=mw)
print(V.shape,body.sum(),V[:,2].min(),V[:,2].max(),V[:,1].min(),V[:,1].max())

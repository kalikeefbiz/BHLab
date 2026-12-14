"""Run on the saved .blend in a second process. Check native action parity."""
import bpy,numpy as np, math, json, os
from pathlib import Path
from mathutils import Vector,Matrix,Quaternion
from itertools import product
sc=bpy.context.scene
arm=bpy.data.objects['Astra Rig']
assert len(arm.data.bones)==68
assert len(bpy.data.actions)==19
root=Path(__file__).resolve().parents[2]
rig=json.loads((root/'character/3/rig.json').read_text())
lib=json.load(open('/tmp/astra-clips.json'))
C=Matrix.Rotation(math.pi/2,3,'X')
expected=0
max_distance=0
max_weight=0
result={}
for mesh in ('A01 | Study','A01 | Field'):
    o=bpy.data.objects[mesh]
    assert o.modifiers[0].object==arm and o.modifiers[0].use_deform_preserve_volume
    assert len(o.data.shape_keys.key_blocks)==14
    assert len(o.vertex_groups)==68
    assert len(o.data.vertices)*2==len(o.data.polygons)+4
    max_weight=max(max_weight,max(abs(1-sum(g.weight for g in v.groups)) for v in o.data.vertices))
    assert max_weight<.00001
    result[mesh]=[len(o.data.vertices),len(o.data.polygons)]
study=bpy.data.objects['A01 | Study']
max_driven=0.
for clip in lib['clips']:
    action=bpy.data.actions[clip['label']]
    arm.animation_data.action=action
    frames=clip['frames']
    for i in (0,len(frames)//3,len(frames)//2,2*len(frames)//3,len(frames)-1):
        frame=frames[i]
        sc.frame_set(i+1)
        poses={}
        for j,name in enumerate(lib['names']):
            parent,pos=rig[name]
            if parent:p,q=poses[parent]
            else:p,q=Vector(frame['p']),Quaternion()
            offset=Vector(pos)-Vector(rig[parent][1] if parent else [0,0,0])
            target=p+q@offset
            x,y,z,w=frame['q'][j]
            poses[name]=(target,q @ Quaternion((w,x,y,z)))
            dist=(C@target-arm.pose.bones[name].head).length
            max_distance=max(max_distance,dist)
            expected+=1
        for k,weight in enumerate(frame['shape']):
            actual=study.data.shape_keys.key_blocks[k+1].value
            max_driven=max(max_driven,abs(actual-weight))
        dg=bpy.context.evaluated_depsgraph_get()
        evalMesh=study.evaluated_get(dg).data
        verts=np.empty(3*len(evalMesh.vertices),'f')
        evalMesh.vertices.foreach_get('co',verts)
        assert np.isfinite(verts).all()
result.update(blender=bpy.app.version_string,actions=len(bpy.data.actions),bones=len(rig),joint_checks=expected,max_error_m=max_distance,max_weight_error=max_weight,max_morph_error=max_driven)
print(result)
assert max_distance<.00003
assert max_driven<.0001
(root/'tools/astra/native-validation.json').write_text(json.dumps(result,indent=2)+'\n')

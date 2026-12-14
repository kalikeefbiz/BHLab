"""Build editable Astra source in Blender 4.3. Run after field, skin and bake.
No external add-ons, linked scenes, fonts, or images are needed."""
import bpy, numpy as np, json, math, sys, os
from mathutils import Vector, Matrix, Quaternion
from pathlib import Path
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(Path(__file__).parent))
from landmarks import bones
C=Matrix.Rotation(math.pi*.5,3,'X')
def coord(p):
    return C @ Vector(p)
def convert(arr):
    return arr[:,[0,2,1]]*np.array([1,-1,1],dtype='f')
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.name='Black House | The Human Standard'
sc.unit_settings.system='METRIC'
sc.render.fps=30
sc.render.engine='BLENDER_WORKBENCH'
sc.display.shading.light='STUDIO'
sc.display.shading.color_type='MATERIAL'
sc.display.shading.show_cavity=True
sc.display.shading.cavity_type='WORLD'
sc.display.shading.show_specular_highlight=True
sc.display.shading.show_shadows=True
sc.world=bpy.data.worlds.new('Graphite')
sc.world.color=(.03,.04,.05)
def collection(name):
    block=bpy.data.collections.new(name)
    sc.collection.children.link(block)
    return block
geo,controls,field=[collection(s) for s in ('01 | Studio mesh','02 | Deform rig','03 | Mobile alternative')]
rig=bpy.data.armatures.new('A01 Human')
arm=bpy.data.objects.new('Astra Rig',rig)
controls.objects.link(arm)
bpy.context.view_layer.objects.active=arm
arm.select_set(True)
arm.show_in_front=True
rig.display_type='STICK'
rig.show_names=False
rig.show_axes=False
rig.show_bone_custom_shapes=False
categories=['Spine','Arms','Legs','Fingers','Sockets']
layers=[rig.collections.new(name) for name in categories]
bpy.ops.object.mode_set(mode='EDIT')
names=list(bones)
for name,(parent,position) in bones.items():
    joint=rig.edit_bones.new(name)
    joint.head=coord(np.asarray(position)*.001)
    children=[k for k,(p,_) in bones.items() if p==name]
    child={'root':None,'pelvis':'lumbar','chest':'neck','head':None}.get(name,children[0] if children else None)
    if name.startswith('hand'):child='middle1'+name[-2:]
    if child:joint.tail=coord(np.asarray(bones[child][1])*.001)
    elif name=='head':joint.tail=joint.head+Vector((0,0,.195))
    elif name=='jaw':joint.tail=joint.head+Vector((0,-.07,-.035))
    elif name=='root':joint.tail=Vector((0,-.19,0))
    else:joint.tail=joint.head+(joint.head-rig.edit_bones[parent].head).normalized()*.013
    if parent:joint.parent=rig.edit_bones[parent]
    joint.use_connect=False
bpy.ops.object.mode_set(mode='OBJECT')
krot={}
for b in rig.bones:
    name=b.name
    cat=0
    if '.' in name:cat=1
    if name.startswith(('thigh','shin','foot','toe')):cat=2
    if name[-3:-2].isdigit():cat=3
    if name.startswith('tip') or name[-3:-2]=='4' or name=='jaw':cat=4
    layers[cat].assign(b)
    b.color.palette=['THEME04','THEME09','THEME03','THEME06','THEME13'][cat]
    if cat==4:b.use_deform=False
    b['bind_Y_up']=list(map(float,np.asarray(bones[name][1])*.001))
    krot[name]=b.matrix_local.to_quaternion().inverted() @ C.to_quaternion()
    arm.pose.bones[name].rotation_mode='QUATERNION'
def material(name,rgb,metal):
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(*rgb,1)
    mat.metallic=metal
    mat.roughness=.44
    mat.use_nodes=True
    bsdf=mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value=mat.diffuse_color
    bsdf.inputs['Metallic'].default_value=metal
    bsdf.inputs['Roughness'].default_value=.44
    return mat
materials=[material('Ceramic',(.62,.666,.69),.15),material('Graphite',(.027,.038,.052),.1),material('Calibration',(.87,.392,.069),.2)]
shape_names=[]
for level,coll in [('study',geo),('field',field)]:
    a=np.load('/tmp/'+level+'Bound.npz')
    v,f,j,w=[a[k] for k in ('v','f','j','w')]
    name='A01 | '+level.title()
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(convert(v),[],f)
    mesh.update()
    assert not mesh.validate(clean_customdata=False)
    mesh.polygons.foreach_set('use_smooth',np.ones(len(f),dtype=bool))
    ob=bpy.data.objects.new(name,mesh)
    coll.objects.link(ob)
    ob.parent=arm
    for mat in materials:mesh.materials.append(mat)
    x,y,z=v[f].mean(1).T
    t=.5*(np.abs(x)-.201)-.866025*(y-1.44)
    mask=((np.abs(x)<.192)&(y<1.027+.7*x*x)&(y>.749+.19*np.abs(x)))|(y<.103-.27*z)|((np.abs(x)>.196)&(abs(t-.553)<.008))|(abs(y-1.528-.095*z)<.009)
    idx=np.where((x<-.193)&(abs(t-.132+.11*z)<.015),2,np.where(mask,1,0))
    mesh.polygons.foreach_set('material_index',idx.astype(np.int32))
    groups=[ob.vertex_groups.new(name=k) for k in names]
    for i in range(len(v)):
        for bone,weight in zip(j[i],w[i]):
            if weight>0:groups[bone].add([i],float(weight),'REPLACE')
    ob.shape_key_add(name='Basis',from_mix=False)
    shape_names=[k for k in a.files if k not in ('v','f','j','w')]
    for k in shape_names:
        sk=ob.shape_key_add(name=k,from_mix=False)
        sk.data.foreach_set('co',convert(v+a[k]).astype(np.float32).ravel())
        sk.slider_min=-.1;sk.slider_max=1.2
        arm[k]=0.
        arm.id_properties_ui(k).update(min=-.1,max=1.2,soft_min=0,soft_max=1)
        dr=sk.driver_add('value').driver
        dr.type='AVERAGE'
        var=dr.variables.new()
        var.name='drive';var.type='SINGLE_PROP'
        var.targets[0].id=arm;var.targets[0].data_path='["'+k+'"]'
    mod=ob.modifiers.new('A01 · Preserve volume','ARMATURE')
    mod.object=arm
    mod.use_deform_preserve_volume=True
    mod.use_vertex_groups=True
    ob['source']='Astra anatomical field | millimetre stations under tools/astra'
    if level=='field':ob.hide_set(True);ob.hide_render=True
library=json.load(open('/tmp/astra-clips.json'))
assert names==library['names']
arm.animation_data_create()
def curve(action,path,slot,values,group):
    fc=action.fcurves.new(path,index=slot,action_group=group)
    fc.keyframe_points.add(len(values))
    co=np.column_stack((np.arange(1,len(values)+1),values))
    fc.keyframe_points.foreach_set('co',co.astype('f').ravel())
    for p in fc.keyframe_points:p.interpolation='LINEAR'
    fc.update()
for clip in library['clips']:
    action=bpy.data.actions.new(clip['label'])
    action.use_fake_user=True
    action['loop']=clip['loop']
    action['source_fps']=clip['hz']
    frames=clip['frames']
    for j,name in enumerate(names):
        vals=[]
        K=krot[name]
        for frame in frames:
            x,y,z,w=frame['q'][j]
            q=K @ Quaternion((w,x,y,z)) @ K.inverted()
            vals.append(list(q))
        arr=np.asarray(vals)
        for k in range(4):
            curve(action,'pose.bones["'+name+'"].rotation_quaternion',k,arr[:,k],name)
    locations=np.array([list(krot['root']@Vector(f['p'])) for f in frames])
    for k in range(3):curve(action,'pose.bones["root"].location',k,locations[:,k],'root')
    for i,k in enumerate(shape_names):
        curve(action,'["'+k+'"]',0,[f['shape'][i] for f in frames],'Correctives')
arm.animation_data.action=bpy.data.actions['Idle']
arm.show_in_front=False
sc.frame_start=1;sc.frame_end=121
sc.frame_set(1)
arm.select_set(False)
bpy.context.view_layer.objects.active=arm
text=bpy.data.texts.new('Start here')
text.write("""BLACK HOUSE LAB  /  MOTION LAB III
Astra A01  •  editable source
Metres, 30 fps. Select Astra Rig and open the Action Editor.
The 19 actions are kept with fake users. Change End to match the selected action.
Studio is visible. Hide the Studio mesh before showing the mobile alternative.
Use Rest Position to inspect or edit the base. Properties on Astra Rig drive
the matched shape keys on both meshes. Sleeve and shoe edges in this file
are face selections. The showroom uses continuous bind-space markings.
No game or provider content is linked. See the kit for the procedural source.
""")
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.region_3d.view_distance=2.76
            view.region_3d.view_location=Vector((0,0,.91))
            view.region_3d.view_rotation=Quaternion((1,0,0),1.45)
            view.region_3d.view_perspective='ORTHO'
            view.overlay.show_floor=False;view.overlay.show_axis_x=False;view.overlay.show_axis_y=False
            view.overlay.show_relationship_lines=False
            view.shading.color_type='MATERIAL'
            view.shading.show_cavity=True
            view.clip_start=.005
            view.clip_end=200
        if area.type=='DOPESHEET_EDITOR':
            area.spaces.active.mode='ACTION'
            area.spaces.active.dopesheet.show_only_selected=False
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'public/astra/Astra.blend'),compress=True)
print(len(rig.bones),'bones',len(bpy.data.actions),'actions',len(shape_names),'shapes')

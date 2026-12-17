# Put Quanny's code-built head where the graft expects it: one object (skin 0, locs 1, bandana 2),
# scaled and placed to the MC's likeness head (mc_body_v2.blend MC_Head) (chin and crown heights, neck over the body's neck axis)
import bpy,bmesh,numpy as np,sys,os
a=sys.argv[sys.argv.index('--')+1:];BL,BASE,OUT=a
bpy.ops.wm.read_factory_settings(use_empty=True)
# reference = the MC's likeness head in its own file (the frame graft2 expects: CUT/DZ are set for it)
with bpy.data.libraries.load(BASE) as (s,d0):d0.objects=['MC_Head']
H=d0.objects[0];HV=np.array([(H.matrix_world@v.co)[:] for v in H.data.vertices])
def chin_of(A):
  m=A[np.abs(A[:,0])<0.006];yf=m[:,1].min();f=m[m[:,1]<yf+0.045];return f[:,2].min()
chin=chin_of(HV);top=HV[:,2].max()
nk=HV[(HV[:,2]>chin-0.04)&(HV[:,2]<chin-0.01)&(np.abs(HV[:,0])<0.07)];AXY=(nk[:,1].min()+nk[:,1].max())/2
print('MC head: chin %.3f top %.3f neck axis y %.4f'%(chin,top,AXY))
for o in list(bpy.data.objects):bpy.data.objects.remove(o)
with bpy.data.libraries.load(BL) as (s,d):d.objects=['QN_Head','Bandana','Locs']
for o in d.objects:bpy.context.scene.collection.objects.link(o)
h=bpy.data.objects['QN_Head'];V=np.array([v.co[:] for v in h.data.vertices])
qchin=chin_of(V);qtop=V[:,2].max()
n2=V[(V[:,2]>qchin-0.04)&(V[:,2]<qchin-0.01)&(np.abs(V[:,0])<0.07)];qax=(n2[:,1].min()+n2[:,1].max())/2
bw=lambda A,c:(lambda B:B[:,0].max()-B[:,0].min())(A[(A[:,2]>c+0.035)&(A[:,2]<c+0.05)&(A[:,1]<A[:,1].min()+0.12)])
S=bw(HV,chin)/bw(V,qchin);print('widths',bw(HV,chin),bw(V,qchin));print('Quanny head: chin %.3f top %.3f neck y %.4f scale %.3f'%(qchin,qtop,qax,S))
for o in d.objects:
  if o.name=='Locs':
    while len(o.data.materials)<1:o.data.materials.append(None)
  for v in o.data.vertices:
    p=np.array(v.co[:]);p=(p-[0,qax,qchin])*S+[0,AXY,chin];v.co=p
# eyes: own material and texture; undo the corner squeeze the head bake used
import math
h=bpy.data.objects['QN_Head'];uvl=h.data.uv_layers[0]
inb=lambda u:0.0195<=u[0]<=0.1405 and 0.0195<=u[1]<=0.1405
eyef=[p for p in h.data.polygons if all(inb(uvl.data[li].uv) for li in p.loop_indices)]
for p in eyef:
  for li in p.loop_indices:u=uvl.data[li].uv;uvl.data[li].uv=((u[0]-0.02)/0.12,(u[1]-0.02)/0.12)
# eyes get a front planar UV per eyeball (iris in the middle), since MakeHuman's helper-eye UVs sit in the body atlas
ev=set(v for p in eyef for v in p.vertices);EV=np.array([h.data.vertices[i].co[:] for i in ev])
info={}
for sd in (True,False):
  P=EV[(EV[:,0]>0)==sd];c=P.mean(0);info[sd]=(c,np.linalg.norm(P-c,axis=1).max())
print('eyeballs',{k:(v[0].round(4),round(v[1],4)) for k,v in info.items()})
for p in eyef:
  for li,vi in zip(p.loop_indices,p.vertices):
    co=np.array(h.data.vertices[vi].co[:]);c,Rr=info[co[0]>0];uvl.data[li].uv=(0.5+(co[0]-c[0])/(2*Rr),0.5+(co[2]-c[2])/(2*Rr))
Rmm=np.mean([v[1] for v in info.values()]);cu=cv=0.5
ES=512;yy,xx=np.mgrid[0:ES,0:ES];X=(xx+0.5)/ES-cu;Y=(yy+0.5)/ES-cv
du=np.abs(np.array(list(best.values()))[:,1]) if False else None
R=np.hypot(X,Y);IR=0.5*0.0068/Rmm
img=np.zeros((ES,ES,4),np.float32);img[...,3]=1
scl=np.array([0.48,0.42,0.37]);iris=np.array([0.075,0.035,0.016]);ring=np.array([0.02,0.012,0.008])
ang=np.arctan2(Y,X);fib=1+0.18*np.sin(ang*40)*(R/IR)
c=np.where((R<IR)[...,None],iris*fib[...,None],scl)
c=np.where(((R>IR*0.86)&(R<IR*1.06))[...,None],ring,c)
c=np.where((R<IR*0.42)[...,None],np.array([0.004,0.003,0.003]),c)
c=np.where((R>0.36)[...,None],scl*0.8,c)
img[...,:3]=c
ei=bpy.data.images.new('Eyes_Base',ES,ES);ei.pixels.foreach_set(img.ravel());ei.pack()
em=bpy.data.materials.new('Eyes');em.use_nodes=True;bs=em.node_tree.nodes['Principled BSDF'];bs.inputs['Roughness'].default_value=0.25
tn=em.node_tree.nodes.new('ShaderNodeTexImage');tn.image=ei;em.node_tree.links.new(tn.outputs[0],bs.inputs['Base Color'])
h.data.materials.append(em)
for p in eyef:p.material_index=len(h.data.materials)-1
for nm in ['QN_Head','Bandana']:
  o=bpy.data.objects[nm];bpy.context.view_layer.objects.active=o;md=o.modifiers.new('s','SUBSURF');md.levels=1;md.uv_smooth='PRESERVE_BOUNDARIES'
  bpy.ops.object.modifier_apply(modifier='s')
# one object, materials: skin 0, locs 1, bandana 2 (set on each part before joining)
MS=[bpy.data.objects['QN_Head'].data.materials[0],bpy.data.objects['Locs'].data.materials[0],bpy.data.objects['Bandana'].data.materials[0],em]
for k,nm in enumerate(['QN_Head','Locs','Bandana']):
  o=bpy.data.objects[nm];ise=[p.material_index==1 for p in o.data.polygons] if nm=='QN_Head' else None;o.data.materials.clear()
  for m_ in MS:o.data.materials.append(m_)
  for i,p in enumerate(o.data.polygons):p.material_index=3 if (ise and ise[i]) else k
bpy.ops.object.select_all(action='DESELECT')
for nm in ['QN_Head','Locs','Bandana']:bpy.data.objects[nm].select_set(True)
bpy.context.view_layer.objects.active=bpy.data.objects['QN_Head'];bpy.ops.object.join()
h=bpy.context.object;print('materials',[m.name for m in h.data.materials],np.bincount([p.material_index for p in h.data.polygons]))
m=h.data.materials[0];nt=m.node_tree
for n in nt.nodes:
  if n.type=='TEX_IMAGE':n.image.name='Likeness_Base';n.image.pack();S_=n.image.size[0]
nimg=bpy.data.images.new('Likeness_Normal',S_,S_);nimg.colorspace_settings.is_data=True
nimg.pixels.foreach_set(np.tile(np.array([0.5,0.5,1.0,1.0],np.float32),S_*S_));nimg.pack()
tn=nt.nodes.new('ShaderNodeTexImage');tn.image=nimg;nm=nt.nodes.new('ShaderNodeNormalMap');nt.links.new(tn.outputs[0],nm.inputs[1]);nt.links.new(nm.outputs[0],nt.nodes['Principled BSDF'].inputs['Normal'])
for mm in h.data.materials[1:]:
  for n in mm.node_tree.nodes:
    if n.type=='TEX_IMAGE' and n.image.packed_file is None:n.image.pack()
bpy.ops.wm.save_as_mainfile(filepath=OUT);print('saved',OUT)

# Project Keith's front and side photos onto the head and bake them into the head's own UV texture
import bpy,bmesh,sys,json,numpy as np
a=sys.argv[sys.argv.index('--')+1:];VF,FIT,CFG,OUT=a[0],a[1],a[2],a[3]
cfg=json.load(open(CFG));fit=json.load(open(FIT))
bpy.ops.wm.open_mainfile(filepath='/tmp/qn/mpfb_base.blend')
b=[o for o in bpy.data.objects if o.type=='MESH'][0]
for m in list(b.modifiers):b.modifiers.remove(m)
if b.data.shape_keys:b.shape_key_clear()
V=np.load(VF)
for i,v in enumerate(b.data.vertices):v.co=V[i]
gi=b.vertex_groups['body'].index;keepg={gi,b.vertex_groups['helper-l-eye'].index,b.vertex_groups['helper-r-eye'].index}
bm=bmesh.new();bm.from_mesh(b.data);dl=bm.verts.layers.deform.active
bmesh.ops.delete(bm,geom=[v for v in bm.verts if not (keepg&set(v[dl].keys())) or v.co.z<1.38],context='VERTS');bm.to_mesh(b.data);bm.free()

# eyes: MakeHuman gives them their own full-square UVs; squeeze them into a free corner of the head texture
_eg={b.vertex_groups['helper-l-eye'].index,b.vertex_groups['helper-r-eye'].index}
_ev=set(i for i,v in enumerate(b.data.vertices) if any(g.group in _eg for g in v.groups))
_uv=b.data.uv_layers[0]
for _p in b.data.polygons:
  if all(i in _ev for i in _p.vertices):
    for _li in _p.loop_indices:_u=_uv.data[_li].uv;_uv.data[_li].uv=(0.02+_u[0]*0.12,0.02+_u[1]*0.12)
me=b.data;base_uv=me.uv_layers[0].name
A2=np.array(fit['front']['A']);tf=np.array(fit['front']['t']);s=fit['side']['s'];th=fit['side']['th'];t=np.array(fit['side']['t'])
R=np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]])
from PIL import Image
fw,fh=Image.open(cfg['front_img']).size;sw,sh=Image.open(cfg['side_img']).size
# landmark-corrected front projection: the photo's own landmarks land exactly on the model's landmark points
from scipy.interpolate import RBFInterpolator
corr=json.load(open('/tmp/qn/corr.json'));FL=np.array(json.load(open(cfg['front_lm']))[cfg['front_img']]['lm'])
Vfull=np.load(VF);CT=np.array([c['tri'] for c in corr]);CB=np.array([c['bc'] for c in corr])
LP=(Vfull[CT]*CB[:,:,None]).sum(1);pred=LP@A2.T+tf;obs=FL[[c['lm'] for c in corr],:2]
mid=np.where((np.abs(Vfull[:,0])<1e-4)&(Vfull[:,2]>1.40)&(Vfull[:,2]<1.60))[0]
ml=FL[14,:2] if False else None
mouthz=LP[[k for k,c in enumerate(corr) if c['lm'] in (14,17)]][:,2].mean()
below=mid[Vfull[mid,2]<mouthz-0.015];pog=below[np.argmin(Vfull[below,1])]
cand=below[Vfull[below,1]<Vfull[pog,1]+0.015];men=cand[np.argmin(Vfull[cand,2])]
print('pogonion',Vfull[pog],'menton',Vfull[men])
pm=Vfull[men]@A2.T+tf;pred=np.r_[pred,[pm]];obs=np.r_[obs,[FL[152,:2]]]
rb=RBFInterpolator(pred,obs-pred,kernel='thin_plate_spline',smoothing=cfg.get('tex_smooth',5.0))
cx,cy=pred.mean(0);rad=np.max(np.linalg.norm(pred-[cx,cy],axis=1))
def corrf(uv):
  d=rb(uv[None])[0];r=np.linalg.norm(uv-[cx,cy]);fade=np.clip(1-(r-rad)/(0.5*rad),0,1);return uv+d*fade
ufr=me.uv_layers.new(name='front');usd=me.uv_layers.new(name='side')
for poly in me.polygons:
  for li in poly.loop_indices:
    p=np.array(me.vertices[me.loops[li].vertex_index].co)
    u,v=corrf(A2@p+tf);ufr.data[li].uv=(u/fw,1-v/fh)
    q=(np.array([-p[1],p[2]])-t)@R/s;usd.data[li].uv=(q[0]/sw,1-(-q[1])/sh)
mat=bpy.data.materials.new('proj');mat.use_nodes=True;nt=mat.node_tree;N=nt.nodes;Lk=nt.links
for n in list(N):N.remove(n)
out=N.new('ShaderNodeOutputMaterial');em=N.new('ShaderNodeEmission');Lk.new(em.outputs[0],out.inputs[0])
def tex(path,uv):
  im=bpy.data.images.load(path);tn=N.new('ShaderNodeTexImage');tn.image=im;tn.extension='EXTEND'
  um=N.new('ShaderNodeUVMap');um.uv_map=uv;Lk.new(um.outputs[0],tn.inputs[0]);return tn
tF=tex(cfg.get('front_tex',cfg['front_img']),'front');tS=tex(cfg.get('side_tex',cfg['side_img']),'side')
geo=N.new('ShaderNodeNewGeometry');sep=N.new('ShaderNodeSeparateXYZ');Lk.new(geo.outputs['Normal'],sep.inputs[0])
ab=N.new('ShaderNodeMath');ab.operation='ABSOLUTE';Lk.new(sep.outputs[0],ab.inputs[0])
mr=N.new('ShaderNodeMapRange');mr.inputs[1].default_value=cfg.get('side_from',0.55);mr.inputs[2].default_value=cfg.get('side_to',0.8);Lk.new(ab.outputs[0],mr.inputs[0])
bk=N.new('ShaderNodeMapRange');bk.inputs[1].default_value=-0.1;bk.inputs[2].default_value=0.15;Lk.new(sep.outputs[1],bk.inputs[0])
mxf=N.new('ShaderNodeMath');mxf.operation='MAXIMUM';Lk.new(mr.outputs[0],mxf.inputs[0]);Lk.new(bk.outputs[0],mxf.inputs[1])
mx=N.new('ShaderNodeMix');mx.data_type='RGBA';Lk.new(mxf.outputs[0],mx.inputs[0]);Lk.new(tF.outputs[0],mx.inputs[6]);Lk.new(tS.outputs[0],mx.inputs[7]);Lk.new(mx.outputs[2],em.inputs[0])
# under the jaw the photos only hold the shadow cast on the neck: fill down-facing skin with plain cheek colour
_fi=np.asarray(Image.open(cfg.get('front_tex',cfg['front_img'])).convert('RGB')).astype(float)
_ck=np.median(_fi[400:450,290:340].reshape(-1,3),0)*cfg.get('underjaw_dim',0.9);print('under-jaw colour',_ck)
rgb=N.new('ShaderNodeRGB');rgb.outputs[0].default_value=(*((_ck/255)**2.2),1)
dn=N.new('ShaderNodeMapRange');dn.inputs[1].default_value=-0.2;dn.inputs[2].default_value=-0.55;Lk.new(sep.outputs[2],dn.inputs[0])
mx2=N.new('ShaderNodeMix');mx2.data_type='RGBA';Lk.new(dn.outputs[0],mx2.inputs[0]);Lk.new(mx.outputs[2],mx2.inputs[6]);Lk.new(rgb.outputs[0],mx2.inputs[7]);Lk.new(mx2.outputs[2],em.inputs[0])
img=bpy.data.images.new('bake',2048,2048);tb=N.new('ShaderNodeTexImage');tb.image=img;N.active=tb
me.materials.clear();me.materials.append(mat)
me.uv_layers.active=me.uv_layers[base_uv]
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=4;sc.cycles.device='CPU'
bpy.context.view_layer.objects.active=b;b.select_set(True)
bpy.ops.object.bake(type='EMIT',margin=8,uv_layer=base_uv)
img.filepath_raw=OUT;img.file_format='PNG';img.save()
print('baked',OUT)

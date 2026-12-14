"""Bind and prepare density variants for Blender and real-time motion."""
from landmarks import bones, digits, thumb, local, C, np
from scipy.sparse import coo_matrix
import json,struct

def ramp(d,r):
    t=np.clip(.5+d/(2*r),0,1)
    return t*t*(3-2*t)
def bell(d,r):return np.exp(-(d/r)**2)
def adjacency(v,f):
    a,b=f.flatten(),np.roll(f,1,axis=1).flatten()
    mat=coo_matrix((np.ones(len(a)),(a,b)),(len(v),)*2).tocsr()
    assert (mat!=mat.T).nnz==0 and mat.max()==1 and len(v)*2-len(f)==4
    return mat.multiply(1/np.maximum(1,mat.sum(axis=1))).tocsr()

def bind(v,mat):
    X,y,z=v.T
    x=abs(X)
    t,r,_=local(x,y,z)
    w=np.zeros((len(v),len(bones)))
    def put(name,val):
        w[:,list(bones).index(name)]=val
    # Shoulders feather into the distal clavicle. The lower axilla is separated
    # topologically so a raised arm doesn't carry the flank.
    arm=ramp(x-184+.21*(np.minimum(y,1450)-1330),np.clip((y-1290)*.23,4,42))
    arm=np.where(y<1280,ramp(x-200,9),arm)
    leg=ramp(944-y-17*bell(x,49)+.09*z,94)*(1-arm)
    torso=1-arm-leg
    collar=ramp(x-91,63)*ramp(y-1385,70)
    for joint,h,width in [('head',1580,58),('neck',1505,62),('chest',1310,99),('spine',1182,86),('lumbar',1050,99),('pelvis',0,1)]:
        part=ramp(y-h,width)*torso
        put(joint,part*(1-collar))
        torso-=part
    for side,s in [('.L',1),('.R',-1)]:
        def setlimb(name,p):put(name+side,np.where(X*s>0,p,0))
        setlimb('clavicle',collar*(1-arm-leg))
        toe=ramp(z-124,35)*ramp(69-y,24)
        foot=ramp(87-y+.32*z,42)
        shin=ramp(493-y,62)
        setlimb('toe',leg*toe*foot)
        setlimb('foot',leg*(1-toe)*foot)
        setlimb('shin',leg*(1-foot)*shin)
        setlimb('thigh',leg*(1-shin))
        elbow=ramp(t-309,49)
        wrist=ramp(t-578,29)
        roll=ramp(t-461,115)
        setlimb('upperArm',arm*(1-elbow))
        setlimb('forearm',arm*elbow*(1-roll))
        setlimb('twist',arm*elbow*roll*(1-wrist))
        hand=wrist*arm
        u=t-578
        opposition=ramp(-r+z*.47-30,9)*ramp(u-12,24)
        opposition*=1-ramp(u-66,14)*(1-ramp(-r+z*.37-41,6))
        for i,h in reversed(list(enumerate([11,46,68]))):
            q=hand*opposition*ramp(u-h,10 if i else 15)
            setlimb('thumb'+str(i+1),q)
            hand=hand-q
        for j,(name,start,h,L,spread) in enumerate(digits):
            band=((z>=[20.5,-.5,-21,-500][j])&(z<[500,20.5,-.5,-21][j]))
            for k,q in [(3,.77),(2,.47),(1,0)]:
                mask=ramp(u-h-q*L,8 if k!=1 else 14)*band*hand
                setlimb(name+str(k),mask)
                hand=hand-mask
        setlimb('hand',hand)
    # Diffusion over skin edges only, reduced support past the wrist
    alpha=np.where(t>547,.18,.52)[:,None]
    for _ in range(4):w+=alpha*(mat@w-w)
    idx=w.argsort(axis=1)[:,-1:-5:-1]
    values=np.take_along_axis(w,idx,axis=1)
    assert values.sum(1).min()>.80 and np.max(np.abs(w.sum(1)-1))<.002
    values[values<1e-5]=0
    idx[values==0]=0
    values/=values.sum(axis=1,keepdims=True)
    return idx.astype('u1'),values.astype('f')

def shapes(v,n):
    X,y,z=v.T
    x=abs(X)
    t,r,_=local(x,y,z)
    arm=ramp(x-193,23)
    # Distension of the thorax and abdomen is kept separate from the
    # contractile channels. Lift the belly of each muscle while drawing
    # in its margins and the opposing surface. Avoid uniform radial growth.
    curves={'Breath':(2.8*bell(y-1330,154)+1.15*bell(y-1160,92))*(1-arm)}
    for s,side in [(1,'L'),(-1,'R')]:
        limb=(s*X>0)*arm
        leg=(s*X>0)*(1-arm)
        curves['Flex'+side]=limb*(
            10*bell(t-186,61)*ramp(z-12,48)
            -4.5*bell(t-189,91)*ramp(-z-7,32)
            -2.5*(bell(t-260,38)+bell(t-105,34))
            +3.1*bell(t-377,54)*ramp(z,37)
            -1.8*bell(t-421,72)*ramp(-z+4,36))
        curves['Elbow'+side]=limb*bell(t-309,39)*(4.25-13.5*ramp(z-3,24))
        curves['Knee'+side]=leg*bell(y-496,53)*(4.4-14.5*ramp(-z+10,42))
        curves['Load'+side]=leg*(
            5.8*bell(y-645,115)*ramp(z-10,55)
            -3.9*bell(y-666,143)*ramp(-z-5,47)
            -1.8*bell(y-775,82)*ramp(z+5,31)
            +4*bell(y-325,74)*ramp(-z,41)
            -2.5*bell(y-305,87)*ramp(z+7,48))
        curves['Raise'+side]=(s*X>0)*bell(x-199,74)*bell(y-1428,77)*(7-15*ramp(y-1464,35))
        curves['Hip'+side]=leg*bell(y-918,67)*bell(x-96,77)*(4.3-16*ramp(z-8,40))
    return {k:(d[:,None]*n*.001).astype('f') for k,d in curves.items()}

def export(level):
    a=np.load('/tmp/'+level+'.npz')
    v,f=a['v'],a['f']
    mat=adjacency(v,f)
    for _ in range(3): # Taubin fairing
        for factor in (.44,-.45):v+=factor*(mat@v-v)
    v[:,1]=np.maximum(v[:,1]-1,0)
    j,w=bind(v,mat)
    n=np.zeros_like(v)
    A,B,D=v[f.T]
    N=np.cross(B-A,D-A)
    N/=np.linalg.norm(N,axis=1,keepdims=True)
    for k in range(3):np.add.at(n,f[:,k],N)
    n/=np.linalg.norm(n,axis=1,keepdims=True)
    keys=shapes(v,n)
    v=(v*.001).astype('f')
    names=list(bones)
    coords=np.array([p for _,p in bones.values()])*.001
    buf=bytearray()
    access=[]
    views=[]
    def store(a):
        views.append(dict(buffer=0,byteOffset=len(buf),byteLength=a.nbytes))
        buf.extend(a.tobytes())
        while len(buf)%4:buf.append(0)
        return len(views)-1
    def sparse(d):
        # Omit displacements below one hundredth of a millimetre.
        idx=np.flatnonzero(np.linalg.norm(d,axis=1)>.00001).astype('uint16')
        data=d[idx]
        d[:]=0
        d[idx]=data
        access.append(dict(componentType=5126,type='VEC3',count=len(v),
            min=d.min(0).tolist(),max=d.max(0).tolist(),sparse=dict(count=len(idx),
            indices=dict(componentType=5123,bufferView=store(idx)),
            values=dict(bufferView=store(data)))))
        return len(access)-1
    def chunk(a,kind=''):
        a=np.asarray(a)
        size=1 if a.ndim==1 else a.shape[1]
        acc=dict(bufferView=len(views),componentType={'uint8':5121,'uint16':5123,'float32':5126}[str(a.dtype)],count=len(a),type=kind or {1:'SCALAR',3:'VEC3',4:'VEC4'}[size])
        if size==3:acc.update(min=a.min(0).tolist(),max=a.max(0).tolist())
        access.append(acc)
        store(a)
        return len(access)-1
    nodes=[]
    inv=[]
    for i,(name,(parent,p)) in enumerate(bones.items()):
        delta=coords[i].copy()
        if parent:
            idx=names.index(parent)
            nodes[idx].setdefault('children',[]).append(i)
            delta-=coords[idx]
        nodes.append(dict(name=name,translation=delta.round(7).tolist()))
        matrix=np.eye(4)
        matrix[3,:3]=-coords[i]
        inv.append(matrix.flatten())
    nodes.append(dict(name='Astra',mesh=0,skin=0))
    skin=dict(joints=list(range(len(names))),skeleton=0,inverseBindMatrices=chunk(np.array(inv,'f'),'MAT4'))
    attrs=dict(POSITION=chunk(v),NORMAL=chunk(n.astype('f')),JOINTS_0=chunk(j),WEIGHTS_0=chunk(w))
    prim=dict(attributes=attrs,indices=chunk(f.flatten().astype('uint16')),material=0,targets=[{'POSITION':sparse(d)} for d in keys.values()])
    for i in attrs.values():views[access[i]["bufferView"]]["target"]=34962
    views[access[prim["indices"]]["bufferView"]]["target"]=34963
    mesh=dict(name='A01',primitives=[prim],weights=[0]*len(keys),extras=dict(targetNames=list(keys)))
    material=dict(name='Porcelain',pbrMetallicRoughness=dict(baseColorFactor=[.62,.63,.64,1],metallicFactor=.16,roughnessFactor=.4))
    doc=dict(asset=dict(version='2.0',generator='Black House / Astra'),scene=0,scenes=[dict(nodes=[0,len(names)])],
        nodes=nodes,skins=[skin],meshes=[mesh],materials=[material],buffers=[dict(byteLength=len(buf))],bufferViews=views,accessors=access)
    js=json.dumps(doc,separators=(',',':')).encode()
    js+=b' '*(-len(js)%4)
    raw=struct.pack('<4sIIII',b'glTF',2,28+len(js)+len(buf),len(js),0x4e4f534a)+js+struct.pack('<II',len(buf),0x004e4942)+buf
    open('public/astra/'+level+'.glb','wb').write(raw)
    np.savez('/tmp/'+level+'Bound',v=v,f=f,j=j,w=w,**keys)
    print(level,len(v),len(f),len(raw),len(bones),len(keys))

def skeleton_table():
    """Emit both absolute and parent-relative rest landmarks in GLB node order."""
    import csv
    from pathlib import Path
    with Path(__file__).with_name('skeleton.csv').open('w',newline='') as table:
        rows=csv.writer(table,lineterminator='\n')
        rows.writerow(['index','name','parent','x_m','y_m','z_m','local_x_m','local_y_m','local_z_m'])
        for i,(name,(parent,pos)) in enumerate(bones.items()):
            point=np.asarray(pos)/1000
            origin=np.asarray(bones[parent][1])/1000 if parent else np.zeros(3)
            rows.writerow([i,name,parent,*[f'{n:.8f}' for n in [*point,*(point-origin)]]])

if __name__=='__main__':
    skeleton_table()
    for level in ['field','study']:export(level)
    json.dump({k:[p,(np.asarray(a)/1000).tolist()] for k,(p,a) in bones.items()},open('character/3/rig.json','w'),indent=1)

# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "shapely==2.2.0", "scipy==1.18.1", "Pillow==13.0.0", "networkx==3.7", "embreex==4.4.0.post1"]
# ///
"""Read back published town triangles, including their real rotation and scale.

Privacy rays deliberately ignore accessories, foliage and glazing. An opaque
partition or the closed room panel must do the screening on its own.
"""
from collections import Counter,defaultdict
from pathlib import Path
from functools import lru_cache
from math import cos,sin,dist
import json
import sys

from kit import VERT, GLASS, CRYSTAL, PRINT, LITPRINT, SCREEN, np, rnd, json_dump
from envelopes import blocks,conflicts
from packing import clean
from edition import digest


def rotation(a):
    return np.array([[cos(a),sin(a),0.],[-sin(a),cos(a),0.],[0.,0.,1.]])


def three(p):
    return np.array([p[0],-p[2],p[1]])


def hits(t,start,end):
    # Möller–Trumbore, finite segment, no back-face culling.
    line=end-start
    a=t[:,0]
    u=t[:,1]-a
    v=t[:,2]-a
    s=start-a
    h=np.cross(line,v)
    det=np.sum(h*u,axis=1)
    valid=np.abs(det)>1e-9
    det=np.where(valid,det,1.)
    x=np.sum(s*h,axis=1)/det
    q=np.cross(s,u)
    y=(q@line)/det
    k=np.sum(v*q,axis=1)/det
    return bool((valid&(x>=-1e-7)&(y>=-1e-7)&(x+y<=1.0000001)&(k>.001)&(k<.999)).any())


def closures(h,records,tris,test):
    """Test the material at each opening, including glazing and the jambs.

    Unlike a privacy ray, a ray through a glazed leaf should hit something.
    Limit rays to the reveal so that furniture across the room cannot pass
    for a door. Resolve the actual packed instances in the house frame.
    """
    from embreex.rtcore_scene import EmbreeScene
    from embreex.mesh_construction import TriangleMesh
    visible=('shell','trim','doors','furniture')
    triangles=np.concatenate([tris(r,h,False) for r in records if r[8] in visible])
    scene=EmbreeScene()
    mesh=TriangleMesh(scene,np.ascontiguousarray(triangles.reshape(-1,3),'f4'),
                      np.arange(triangles.size//3,dtype='i4').reshape(-1,3))
    lot=h['id']
    seen=set()
    sx,sy=h['dims'][0]/8.64,h['dims'][1]/9.36
    for r in records:
        if not r[10].startswith(('slide','partition')):continue
        angle=r[4]-h['yaw']
        floor=r[3]-h['origin'][2]
        if r[10].startswith('slide'):
            kind='entrance'
            anchor=np.array([0.,-h['dims'][1]/2,0.])
            half,low,high,near,far=.785*sx,.028 if h['use']=='home' else .12,2.418,-.187*sy,.485*sy
        elif r[0]=='panel/veranda':
            if floor in seen:continue
            seen.add(floor)
            kind='veranda'
            anchor=np.array([0.,-h['dims'][1]/2,floor])
            half,low,high,near,far=.762*sx,0.,2.26,-.151*sy,.415*sy
        else:
            kind='internal'
            offset=-.109 if h.get('staffWC') else (.109 if h['use']=='home' else .126)*r[6]
            anchor=(np.array(r[1:4])-h['origin'])@rotation(-h['yaw'])+np.array([0.,offset,0.])@rotation(angle)
            half,low,high,near,far=.45*r[5],0.,2.112,-.243*r[6],.243*r[6]
        edge=half-np.array([.005,.02,.042,.078,.125,.174])
        x=np.r_[-edge,half*np.array([-.55,-.33,-.12,0.,.12,.33,.55]),edge]
        z=np.r_[low+.014,low+.035,low+.067,.36,.82,1.26,1.61,1.88,
                high-.113,high-.065,high-.036,high-.018,high-.005]
        u,v,k=(a.ravel() for a in np.meshgrid(x,z,[-.84,0.,.84]))
        def end(y):
            return np.stack([u+y*k,np.full_like(u,y),v],axis=1)@rotation(angle)+anchor
        start=end(near)
        rays=end(far)-start
        d=np.linalg.norm(rays,axis=1)
        t=scene.run(np.ascontiguousarray(start,'f4'),np.ascontiguousarray(rays/d[:,None],'f4'),query='DISTANCE')
        missed=np.flatnonzero((t<0)|(t>d+.00001))
        test('A01/seal-'+kind,[lot,r[0],round(floor,3)],not len(missed),
             [[round(float(a[i]),5) for a in (u,v,k)] for i in missed[:4]])


def audit(root,fast=False):
    load=lambda name:json.loads((root/(name+'.json')).read_text())
    w=load('world')
    sheet=load('map')
    assert digest(root)==sheet['revision']
    meshes=w['meshes']
    zones=defaultdict(list)
    for r in w['instances']:zones[r[9]].append(r)
    out={'revision':sheet['revision'],'counts':{},'failures':[]}
    def test(k,id,pass_,extra=None):
        count=out['counts'].setdefault(k,[0,0])
        count[1]+=1
        if pass_:count[0]+=1
        else:out['failures'].append([k,id,extra])
    @lru_cache(maxsize=96)
    def geometry(key):
        group,start,n,nt,_=meshes[key]
        with (root/(group+'.kz')).open('rb') as f:
            f.seek(start)
            v=np.fromfile(f,VERT,n)
            ix=np.fromfile(f,'<u4',3*nt).reshape(-1,3)
        return v,ix
    def tris(r,h,solid=True):
        v,ix=geometry(r[0])
        if solid:ix=ix[~np.isin(v['c'][ix[:,0],3],[GLASS,CRYSTAL,PRINT,LITPRINT])]
        return ((v['p']*r[5:8])@rotation(r[4]-h['yaw'])+
                (np.array(r[1:4])-h['origin'])@rotation(-h['yaw']))[ix]
    parts=blocks(w)
    pairs=list(conflicts(w,parts))
    out['roofPairs']=pairs
    def crossing_edges(a,b):
        from embreex.rtcore_scene import EmbreeScene
        from embreex.mesh_construction import TriangleMesh
        world=EmbreeScene()
        mesh=TriangleMesh(world,np.ascontiguousarray(b.reshape(-1,3),'f4'),
                          np.arange(b.size//3,dtype='i4').reshape(-1,3))
        start=a.reshape(-1,3)
        d=np.roll(a,-1,axis=1).reshape(-1,3)-start
        lengths=np.linalg.norm(d,axis=1)
        use=lengths>.0001
        distance=world.run(np.ascontiguousarray(start[use],'f4'),
                           np.ascontiguousarray(d[use]/lengths[use,None],'f4'),query='DISTANCE')
        return int(((distance>1e-5)&(distance<lengths[use]-.00001)).sum())
    origins={h['id']:h for h in w['houses']}
    def roof(k,h):
        return np.concatenate([tris(r,h,False) for r in parts[k] if r[8]!='far'])
    out['cutEdges']=[]
    for first,second in pairs:
        a=roof(first,origins[first])
        b=roof(second,origins[first])
        count=crossing_edges(a,b)+crossing_edges(b,a)
        if count:out['cutEdges'].append([first,second,count])
    out['adjusted']=w.get('eaves',{})
    group=Counter()
    schemes=Counter()
    neighbours=[]
    lots=[]
    bedlength=[]
    rails=[]
    for h in w['houses']:
        id=h['id']
        a,b=np.array(h['dims'])/2
        records=zones[id]
        def xyz(p):return (p-h['origin'])@rotation(-h['yaw'])
        def point(p):return xyz(three(p))
        def metric(x,y,z):return np.array([x*a/4.32,y*b/4.68,z])
        entry=next(r for r in records if r[8]=='doors')
        shell=next(r for r in records if r[8]=='shell')
        if not fast:closures(h,records,tris,test)
        test('A02/roof',id,id in parts and not any(id in q for q in pairs))
        # The swept prism is conservative and continuous, including pulls.
        t=tris(entry,h,False)
        t[:,:,1]+=b
        gap=float(t[:,:,1].min())
        rails.append(gap)
        window=tris(shell,h,False)
        window[:,:,1]+=b
        win=window[(np.abs(window[:,:,1]).max(axis=1)<.002)&(window[:,:,2].max(axis=1)<2.41)]
        travel=(-1 if entry[10]=='slide' else 1)*entry[5]*1.54
        swept=[t[:,:,0].min()+min(0,travel),t[:,:,0].max()+max(0,travel)]
        crossing=t[(t[:,:,1].min(axis=1)<=0)&(t[:,:,1].max(axis=1)>=0)]
        test('A01/rail',id,(gap>.10*h['dims'][1]/9.36 or not len(crossing)) or not any(
            q[:,0].max()>swept[0] and q[:,0].min()<swept[1] for q in win),round(gap,5))
        if h['use']=='hotel':
            room=np.concatenate([tris(r,h) for r in records if r[0]=='tenant/'+id or r[0]=='panel/bed'])
            for f in (1,2):
                z=3.04*f+.12
                goal=metric(-3.336 if f==1 else -3.558,-.822 if f==1 else -1.29,z+.47)
                test('C01/privacy',[id,f],all(hits(room,metric(x,3.018,z+1.61),goal) for x in (0,1.4,3.35)))
        if h['use'] in ('vet','clinic','dental','care'):
            wall=np.concatenate([tris(r,h) for r in records if r[0]=='tenant/'+id or r[0]=='panel/wash'])
            goals=[metric(-2.28,-1.65,4.024)]
            if h['use']!='care':goals.append(metric(-2.49,-1.53,1.338))
            for f,g in enumerate(goals):
                level=1-f
                v=[metric(x,y,level*3.04+1.73) for x,y in ((0,-4.41),(1.274,-1.61),(0,2.81),(.609,.122))]
                test('C02/privacy',[id,level],all(hits(wall,u,g) for u in v))
        if h['use']!='home':continue
        if 'plans' not in w:continue
        # The street-side posts finish 87 mm above the doma. Check for a
        # load-bearing return at both outer arrises, outside the door rays.
        tracks=[tris(r,h,False) for r in records if r[0]=='joinery/track-doma']
        for sign in (-1,1):
            post=bool(tracks) and all(
                hits(tracks[0],metric(sign*x,-4.89,z),metric(sign*x,-4.81,z))
                for x in (.754,.79,.829) for z in (.029,.071,.096,.114))
            test('A01/jamb-foot',id,post,sign)
        plan=w['plans'][id]
        group[plan['family']]+=1
        schemes[plan['topology']]+=1
        lots.append((h,plan))
        interior=next(r for r in records if r[0].startswith('dwelling/'))
        fixed=tris(interior,h)
        closed=np.concatenate([fixed]+[tris(r,h) for r in records if r[0] in ('panel/wc','panel/wash')])
        src=[np.array([0.,0.,1.73])]
        for r in records:
            if r[0].startswith('life/kitchen/') and abs(r[3]-h['origin'][2])<.3:
                for y in (-.622,.622):src.append(xyz((np.array([0,y,1.214])@rotation(r[4]))+r[1:4]))
            if r[0].startswith('fitting/rest'):
                v,idx=geometry(r[0])
                span=float(np.ptp(v['p'][:,1]))*r[6]
                bedlength.append(span)
                test('H03/bed',id,1.90<=span<=2.24 and r[5:8]==[1,1,1],round(span,4))
            if r[0].startswith(('rooms/','life/kitchen/','water/','fitting/')):
                test('H03/rigid',id,r[5:8]==[1,1,1])
            if r[0]=='rooms/'+h['work'] and h['levels']>1:
                clearance=2.497*a/4.32-(tris(r,h,False)[:,:,0]*h['flight'][0]).max()
                test('H05/desk',id,clearance>.02,float(clearance))
        # Reserve the swept rectangle, including pulls, for each panel.
        # Test against the full, rigid envelope of the other fittings.
        occupied=[]
        for r in records:
            if not r[0].startswith(('life/door','life/kitchen','fitting/','water/','rooms/','panel/','joinery/panel')):continue
            lo,hi=np.array(meshes[r[0]][-1]).reshape(2,3)
            rot=rotation(r[4]-h['yaw'])
            pad=((hi-lo)*r[5:8]*.5)@np.abs(rot)
            centre=((lo+hi)*.5*r[5:8])@rot+xyz(np.array(r[1:4]))
            s=(float(r[10].split('#')[1]) if r[10].startswith('partition') else
               (-1.54*r[5] if r[10]=='slide' else 0))*rot[0]
            occupied.append((r[0],centre-pad+np.minimum(s,0),centre+pad+np.maximum(s,0)))
        for j,(name,low,high) in enumerate(occupied):
            for peer,other,top in occupied[:j]:
                margin=np.minimum(high,top)-np.maximum(low,other)
                test('home/fittings',id,min(margin)<.009,[name,peer,rnd(margin,3)] if min(margin)>=.009 else None)
        floor,pan=plan['pans'][0]
        for k,i,p in plan['uses']:
            if k in ('cook','sink','cold') and i==0:src.append(point(p)+[0,0,1.61])
        for j,q in enumerate(src):
            test('H01/sight' if not j else 'H01/dining',id,
                 all(hits(closed,q,point(pan)+[d,0,height]) for d in (-.162,.162) for height in (0.,.201)),j)
            if not j:test('H01/open',id,hits(fixed,q,point(pan)))
        if h['levels']==1:
            for level,p in plan['pillows']:
                for j,dx in enumerate((0,-.504,.504)):
                    test('H02/pillow',id,hits(fixed,metric(dx,-5.32,1.61),point(p)),j)
        test('H04/floors',id,len(plan['pans'])==h['levels'])
    for i,(a,p) in enumerate(lots):
        for b,q in lots[:i]:
            if dist(a['origin'],b['origin'])<20.:
                neighbours.append([a['id'],b['id'],p['topology']==q['topology']])
    out.update(typologies=group,topologies=schemes,neighbours=neighbours,
               doorGap=[min(rails),max(rails)],bedFrame=[min(bedlength),max(bedlength)] if bedlength else [])
    if not fast:
        small=duplicate=tiny=total=0
        for key,meta in meshes.items():
            v,t=geometry(key)
            assert t.max()<len(v) and np.isfinite(v['p']).all() and np.isfinite(v['uv']).all(),key
            assert np.abs(np.r_[v['p'].min(axis=0),v['p'].max(axis=0)]-meta[4]).max()<.002,key
            _,deg,dup=clean(v,t)
            a,b,c=v['p'][t].astype('f8').transpose((1,0,2))
            area=.5*np.linalg.norm(np.cross(b-a,c-a),axis=1)
            tiny+=int(((area>1e-10)&(area<1e-8)).sum())
            small+=deg
            duplicate+=dup
            total+=len(t)
            test('M01/part',key,not deg and not dup,[deg,dup])
        out.update(faces=total,degenerate=small,duplicates=duplicate,tiny=tiny)
    return out


if __name__=='__main__':
    report=audit(Path(sys.argv[1]),'--fast' in sys.argv)
    json_dump(Path(sys.argv[2]),report)
    print(report['counts'])
    print('Door margin',report['doorGap'],'bed frames',report['bedFrame'])
    print('Failures',len(report['failures']),report['failures'][:4])
    if '--strict' in sys.argv and report['failures']:sys.exit(1)

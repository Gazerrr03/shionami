"""Camera-space tests against shared kit bounds. Blender and the offline
composition check use the same frames. Per-shot sets stay fixed through a cut.
"""
from kit import *
from motion import Action


def sphere(rec,box):
    _,x,y,z,a,sx,sy,sz,*_=rec
    q,r,s,w,h,d=box
    center=rotpt(((q+w)*.5,(r+h)*.5,(s+d)*.5),a,(x,y,z),(sx,sy,sz))
    radius=.5*sqrt(((w-q)*sx)**2+((h-r)*sy)**2+((d-s)*sz)**2)
    return (*center,radius)


def axes(p,q):
    forward=unit(vsub(q,p))
    right=unit(cross(forward,(0,0,1)))
    up=cross(right,forward)
    return np.array([right,up,forward])


def dots(p,q,mm,uv):
    ray=np.array([[(x-.5)*36./mm,(.5-y)*20.25/mm,1] for x,y in uv])@axes(p,q)
    return ray/np.linalg.norm(ray,axis=1)[:,None]


def read():
    return json.loads((DATA/'world.json').read_text())


class Stage:
    def __init__(self,world):
        self.world=world
        self.spec=world['meshes']
        self.recs=world['instances']
        self.size=np.asarray([sphere(rec,self.spec[rec[0]][4]) for rec in self.recs])
        self.action=Action(world)
        self.mem={}
        self.data={}

    def mesh(self,k):
        if k not in self.mem:
            name,start,n,t,_=self.spec[k]
            if name not in self.data:self.data[name]=np.memmap(DATA/(name+'.kz'),mode='r',dtype='u1')
            buf=self.data[name]
            vert=np.frombuffer(buf,dtype=VERT,count=n,offset=start)
            tri=np.frombuffer(buf,dtype='<u4',count=t*3,offset=start+n*VERT.itemsize)
            self.mem[k]=(vert,tri.reshape(-1,3))
        return self.mem[k]

    def probe(self,pos,target,mm,uv,at=0.,ignore=()):
        """Nearest geometry hit, in metres. UV starts at the upper left."""
        from scipy.spatial.transform import Rotation
        rays=dots(pos,target,mm,uv)
        res=np.full(len(rays),1.e8)
        index=[None]*len(rays)
        d=self.size[:,:3]-pos
        sq=((d*d).sum(axis=1)-self.size[:,3]**2)
        scores=d@rays.T
        possible=(scores+self.size[:,3:]>0)&(scores**2>=sq[:,None])
        moving=np.array([bool(r[10] and r[10]!='slide') for r in self.recs])
        for i in np.argsort(sq):
            rec=self.recs[i]
            key,x,y,z,a,sx,sy,sz,layer,zone,tag=rec
            if layer in ('far','treeFar','medium','proxy','nav',*ignore):continue
            mat=(0,0,a)
            if moving[i]:
                pose=self.action.bind(rec)
                if pose:(x,y,z),mat=pose(at)
                hits=range(len(rays))
                if not any(np.dot(vsub((x,y,z),pos),ray)+self.size[i,3]>0 for ray in rays):continue
                center=rotpt((0,0,0),a,(x,y,z))
                hits=[j for j,ray in enumerate(rays)
                      if np.linalg.norm(np.cross(vsub(center,pos),ray))<self.size[i,3]+3]
                if not hits:continue
            else:
                if not possible[i].any():continue
                hits=np.flatnonzero(possible[i] & (scores[i]-self.size[i,3]<res))
                if not len(hits):continue
            points,indices=self.mesh(key)
            rot=Rotation.from_euler('xyz',mat).as_matrix() / np.array((sx,sy,sz))[None,:]
            start=(np.array(pos)-(x,y,z))@rot
            dirs=rays@rot
            va,vb,vc=points['p'][indices].transpose(1,0,2)
            a1=vb-va
            a2=vc-va
            origin=start-va
            normal=np.cross(a1,a2)
            for j in hits:
                ray=dirs[j]
                denom=normal@ray
                heights=np.einsum('ij,ij->i',-origin,normal)/np.where(abs(denom)>1e-9,denom,1)
                good=(abs(denom)>1e-9)&(heights>.046)&(heights<res[j])
                if not good.any():continue
                crossp=np.cross(ray,origin[good])
                b1=np.einsum('ij,ij->i',crossp,a2[good])/denom[good]
                b2=-np.einsum('ij,ij->i',crossp,a1[good])/denom[good]
                inside=(b1>=0)&(b2>=0)&(b1+b2<=1)
                if not inside.any():continue
                ids=np.flatnonzero(good)[inside]
                hit=ids[np.argmin(heights[ids])]
                res[j]=heights[hit]
                index[j]=(i,key,zone,hit,int(points['c'][indices[hit,0],3]))
        return [(index[j],round(dist,4),rnd(pos+rays[j]*dist,3)) for j,dist in enumerate(res)]


    def cast(self,shots,reach=0.):
        """Return one stable set for a whole moving shot, including offscreen
        occluders near the street, distant skyline, and water reflections.
        shots is a nonempty list of (pos,aim,mm,seconds)."""
        parent=defaultdict(list)
        for i,rec in enumerate(self.recs):
            if rec[10] and rec[10]!='slide':parent[rec[10].partition('#')[0]].append(i)
        centres=self.size[:,:3].copy()
        radius=self.size[:,3].copy()
        # Keep a family of related parts together through the entire shot.
        for name,indices in parent.items():
            mid=centres[indices].mean(axis=0)
            radius[indices]=np.max(np.linalg.norm(centres[indices]-mid,axis=1)+radius[indices])+2
            centres[indices]=mid
        mobile=[]
        for name,indices in parent.items():
            if name in self.action.actors:
                actor=self.action.actors[name]
                mobile.append((indices,actor))
        dists=np.full(len(self.recs),np.inf)
        onscreen=np.full(len(self.recs),np.inf)
        from motion import sample
        for eye,aim,mm,t in shots:
            for indices,actor in mobile:
                centres[indices]=sample(self.world['routes'][actor['path']],actor['offset']+t)[:3]
            diff=centres-eye
            d=np.sqrt(np.einsum('ij,ij->i',diff,diff))-radius
            dists=np.minimum(dists,d)
            q=diff@axes(eye,aim).T
            x,y,z=q.T
            pad=1.64*radius+11.+.123*d
            show=(np.abs(x)<z*(18/mm)+pad)&(np.abs(y)<z*(10.125/mm)+pad)&(z+pad>0)
            onscreen=np.where(show,np.minimum(d,onscreen),onscreen)
        limit={'furniture':43.,'petals':86.,'props':136.,'craft':194.,'trim':212.,'ridge':151.,'sign':225.,'people':236.,'walkers':262.,
                'transport':375.,'transit':688.,'garden':215.,'street':290.,'flags':302.,'birds':711.,'detail':346.}
        arc={'backdrop','water','landmark','boats','terrain','roads','tram'}
        def selected(i,layer):
            d,v=dists[i],onscreen[i]
            if layer in ('treeFar','medium','proxy','nav','far'):return False
            # Closeups against a building can use a very short working set.
            # Keep nearby ground and street tiles in reflection and retain a
            # continuous background behind the set throughout the dolly.
            if reach and d>reach:
                if layer not in ('backdrop','water','terrain','roads'):return False
                if layer in ('terrain','roads') and d>reach+46:return False
            if layer in arc:return True
            if d>limit.get(layer,1e6):return False
            return d<53. or v<np.inf or (d<124. and layer in ('trees','shell','covers','woods','street'))
        working,idx=[],[]
        for i,r in enumerate(self.recs):
            key,_,_,_,_,_,_,_,layer,zone,actor=r
            if not selected(i,layer):continue
            # Still real 3D foliage. Change detail only once per cut. In particular
            # preserve the fine leaf-shadow silhouettes near the whole camera path.
            if layer=='trees' and dists[i]>126 and onscreen[i]>max(258,shots[0][2]*5.41):
                r=[key+'/mid',*r[1:]]
            working.append(r)
            idx.append(i)
        return working

"""Sapling silhouettes, petal clusters, seasonal freestanding planters and gardens."""
from kit import *

# Every species uses a trunk and samples from an actual Sapling Tree Gen canopy.
BARK=['59423f','735548','67514a','72564e','59473f']
SPECIES={
 'sakura':('hill_cherry','ac5776 f68ea6 f8a4bb fdc0c8 ffdad8 fff0dd',6.85),
 'somei':('hill_cherry','b9768b f7b1bf fbc4c9 ffd8d3 ffe6de fff1dd',7.8),
 'keyaki':('small_maple','2a554c 426f47 588548 7ca34d a9c55d c4d773',7.1),
 'aoba':('japanese_maple','214d46 2d6948 448747 75a947 9cc957 b4da74',5.5),
 'lemon':('apple','2a614f 427d51 649554 84ae55 b0c561 d5d876',3.72),
 'pine':('small_pine','163a36 24534b 2f6b52 427751 55874f 8eae61',6.6),
 'cypress':('monterey_pine','1c4746 265747 346b52 598658 7b9d52 acc273',10.2),
 'willow':('weeping_willow','376449 547d4d 6a9840 8fb348 b5cf5c dce281',6.8),
 'maple':('japanese_maple','663845 974141 ca5441 e97848 f19851 f7c770',5.2),
}
BLOSSOMS=('fdb9c6','f4a2b2','f08f9f','faccd3','fff0d6')
GREEN=('2c6449','3e794c','598945','92b64b','a5c555')
HYDRANGEA=('6690e6','ab96df','a1c1ff','e3b5ef','759fd9','e2b1c8')
FLOWERS=('ffec88','f67853','fff5ed','ffa3ae','ffb03b','db616c')


def petal(m,p,length,width,angle,tilt,c,fold=.25,bend=0.):
    x,y,z=p
    a,b=cos(angle),sin(angle)
    mid=(x+length*.45*a,y+length*.45*b,z+length*tilt*.45+width*fold)
    end=(x+length*a,y+length*b,z+tilt*length+bend)
    l=(mid[0]-b*width*.5,mid[1]+a*width*.5,mid[2])
    r=(mid[0]+b*width*.5,mid[1]-a*width*.5,mid[2])
    m.face([p,r,end,l],ink(c,LEAF))


def bloom(m,p,scale,mat,r,n=5):
    a=r.uniform(0,.6)
    for j in range(n):
        petal(m,p,scale,scale*.82,a+j*tau/n,r.uniform(.05,.36),shade(mat,r.uniform(.91,1.10)),.032)
    m.ell((p[0],p[1],p[2]+.13*scale),(scale*.29,scale*.29,scale*.24),('ffbf47',LEAF),0)


def bush(m,p,width,height,r,palette=GREEN,flowers=False,density=76):
    x,y,z=p
    for j in range(7):
        t=r.uniform(0,tau)
        cr=r.uniform(0,.36)*width
        rad=r.uniform(.19,.32)*width
        mat=shade(palette[r.randrange(1,min(4,len(palette)))],r.uniform(.82,.98))
        center=(x+cr*cos(t),y+cr*sin(t),z+height*r.uniform(.34,.65))
        rise=height*r.uniform(.285,.43)
        m.ell(center,(rad,rad*.86,rise),ink(mat,LEAF),1,.211,r)
        # Fine pointed leaves break up the faceted heart of each tuft. Local
        # variation leaves the flowers and neighbourhood seeds unchanged.
        brush=rng('spray',p,j)
        for i in range(30 if width>.637 else 21):
            a=2.399*i
            v=brush.uniform(-.77,.98)
            cosa=sqrt(1-v*v)
            pt=(center[0]+cos(a)*cosa*rad*.936,center[1]+sin(a)*cosa*rad*.821,center[2]+v*rise*.934)
            leaf=shade(mat,brush.uniform(.77,1.24)+v*.228)
            petal(m,pt,rad*brush.uniform(.27,.64),rad*brush.uniform(.194,.438),a,v*.686+brush.uniform(-.594,.644),leaf)
        if j%2==0:
            m.rod((x,y,z-.022),center,width*.013,'505134',5,width*.008)
    for _ in range(density):
        a=r.uniform(0,tau)
        cr=width*.47*sqrt(r.random())
        q=(x+cr*cos(a),y+cr*sin(a),z+height*r.uniform(.61,.95)*(1-.72*(cr/width)**2))
        petal(m,q,r.uniform(.09,.22)*width,width*.11,a,r.uniform(-.52,.65),r.choice(palette))
    if flowers:
        for k in range(max(3,int(width*8))):
            a=k*2.399
            rad=width*r.uniform(.2,.43)
            q=(x+rad*cos(a),y+rad*sin(a),z+height*r.uniform(.76,.98))
            if flowers=='ajisai':
                mat=r.choice(HYDRANGEA)
                m.ell(q,(.102,.105,.098),ink(mat,LEAF),1,.125,r)
                for k1 in range(8):
                    f=k1*2.399
                    pt=(q[0]+.086*cos(f),q[1]+.076*sin(f),q[2]+r.uniform(-.031,.082))
                    hue=shade(mat,r.uniform(.95,1.25))
                    petal(m,pt,.049,.054,f,.3,hue)
                    for t in (1.571,3.142,4.712):
                        petal(m,pt,.046,.043,f+t,.26,hue,.034)
                    petal(m,vadd(pt,(0,0,.006)),.019,.023,f,.586,'fff5ba')
            else:
                bloom(m,q,.066,r.choice(FLOWERS),r)


def planter(m,p,r,size=1.,flowers=True):
    x,y,z=p
    base=r.choice(('ad573b','c56843','d68855','7f9a8d','cebaa1','6286a0','e7dec3'))
    rad=r.uniform(.14,.233)*size
    h=rad*r.uniform(1.24,1.8)
    m.post(x,y,z,h,rad*.66,(base,LIME),9,rad)
    m.post(x,y,z+h*.834,h*.178,rad*1.064,shade(base,1.126),9)
    m.post(x,y,z+h*1.01,.01,rad*.916,'58413a',9)
    q=(x,y,z+h)
    if r.random()<.34:
        for j in range(23):
            t=j*2.399
            petal(m,q,r.uniform(.076,.318)*size,r.uniform(.036,.09)*size,t,r.uniform(.73,2.94),r.choice(GREEN),.31,-.096)
        if flowers:
            bloom(m,(x,y,z+h+.32*size),.092*size,r.choice(FLOWERS),r)
    else:
        bush(m,q,rad*2.35,rad*r.uniform(1.67,2.83),r,flowers=flowers,density=25)


def tree_source(kind):
    name,colors,height=SPECIES[kind]
    src=np.load(WORK/'dev'/(name+'.npz'))
    r=rng('crown',kind)
    palette=colors.split()
    canopy=src['canopy'].copy()
    scale=height/canopy[:,2].max()
    canopy*=scale
    # Reserve clearance over a footway. Sapling's small trees start close to the ground.
    clear=1.9 if kind in ('sakura','somei','keyaki','aoba','cypress','maple') else .39
    offset=max(0.,clear-canopy[:,2].min())
    canopy[:,2]+=offset
    branch=src['branch']*scale
    branch[:,2]+=offset
    m=Mesh()
    mid=Mesh()
    far=Mesh()
    bark=r.choice(BARK)
    if offset>.003:
        m.post(0,0,-.11,offset+.15,height*.023,bark,9,height*.019)
    for out in (mid,far):
        out.post(0,0,-.15,height*.79+offset,height*.021,bark,6,height*.009)
    # Keep the original bark silhouette behind the clusters. A small area filter
    # drops invisible micro-branches that would otherwise inflate every instance.
    tris=branch[src['tris']]
    norms=np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0])
    area=np.linalg.norm(norms,axis=1)
    threshold=max(.000083,np.percentile(area,max(0.,100.-560000./len(area))))
    for points in tris[area>=threshold]:
        m.face(points.tolist(),shade(bark,r.uniform(.967,1.03)))
    # A density-dependent clustering pass follows the growth of each species.
    from scipy.cluster.vq import kmeans2
    n=138 if kind not in ('somei','sakura','willow') else 218
    strokes=rng('middle canopy',kind)
    sample=canopy[::4]
    centroids,labels=kmeans2(sample,n,6,minit='++',rng=np.random.default_rng(seed(kind)))
    for k,center in enumerate(centroids):
        group=sample[labels==k]
        if not len(group):continue
        x,y,z=center=tuple(float(v) for v in center)
        xyz=np.percentile(np.abs(group-center),79,axis=0)
        size=np.clip(xyz*1.71,height*.019,height*.092).tolist()
        if kind=='willow':size[2]*=1.06
        t=clamp((z-offset)/height+r.uniform(-.172,.164))
        tone=min(4,max(1,round(t*4.22)))
        core=shade(palette[tone],.94)
        # Paint each crown as small, irregular sprays; leave air at the edge.
        shape,faces=sphere_shape(1)
        samples=[]
        for i,j,l in shape:
            f=r.uniform(.72,1.12)
            samples.append((x+i*size[0]*f,y+j*size[1]*f,z+l*size[2]*f*.92))
        for i,j,l in faces:
            tint=shade(core,clamp(.96+.18*shape[i][2]+r.uniform(-.126,.108),.66,1.22))
            m.face((samples[i],samples[j],samples[l]),ink(tint,LEAF))
        if k%3==0 and kind not in ('pine','lemon','willow'):
            root=(.066*x,.066*y,offset+height*.295)
            midpt=(.496*x,.558*y,lerp(root[2],z,.484)-.232)
            m.rod(root,midpt,height*.0061,bark,5,height*.0049,False)
            m.rod(midpt,center,height*.0049,bark,5,.007,False)
        if k%2==0:
            mid.ell(center,tuple(c*1.3 for c in size),ink(core,LEAF),0,.31,r)
            # Carry the branches into the middle distance. Loose cherry
            # clusters need a stem even when individual flowers disappear.
            tip=(x*.57,y*.57,.69*z+.31*(height*.278+offset))
            mid.rod((0,0,height*.32+offset),tip,.035,bark,4,.026,False)
            mid.rod(tip,center,.026,bark,4,.012,False)
            for h in range(8):
                phi=strokes.random()*tau
                eta=strokes.uniform(-.91,.91)
                p=(x+size[0]*cos(phi),y+size[1]*sin(phi),z+size[2]*eta)
                color=palette[min(5,tone+strokes.randint(0,2))]
                petal(mid,p,height*.067,height*.052,phi,strokes.uniform(-.75,.64),color)
        for j in range(83 if kind in ('somei','sakura') else 48):
            phi,alt=r.random()*tau,r.uniform(-.94,1)
            x1=x+size[0]*cos(phi)*sqrt(1-alt**2)
            y1=y+size[1]*sin(phi)*sqrt(1-alt**2)
            z1=z+size[2]*alt
            c=shade(palette[int(clamp(tone+(1 if alt>-.16 else 0)+r.choice((-1,0,0,0,1)),0,5))],r.uniform(.93,1.08))
            scale=height*r.uniform(.013,.039)
            petal(m,(x1,y1,z1),scale,scale*r.uniform(.68,1.19),phi,r.uniform(-.66,.81),c)
            if j%5==0:
                # Broken lighter edges under sidelight, angled away from the crown.
                x2=x1+cos(phi)*scale*.61
                y2=y1+sin(phi)*scale*.61
                for t1 in range(3):
                    p=(x2+r.uniform(-.086,.086),y2+r.uniform(-.077,.077),z1+r.uniform(-.068,.089))
                    petal(m,p,scale*.538,scale*.523,phi+t1*2.035,r.uniform(-.7,1.25),shade(c,r.uniform(.96,1.23)))
            if j%3!=0 and kind in ('sakura','somei'):
                petal(m,(x1,y1,z1),scale*.72,scale*.86,phi+1.58,r.uniform(-.47,.83),shade(c,1.135))
            if kind=='lemon' and r.random()<.024:
                m.ell((x1,y1,z1),(.087,.082,.08),('ffb62e',LEAF),0)
            if kind=='willow' and j<12:
                m.face([(x1-.032,y1,z1),(x1+.032,y1,z1),(x1+.048,y1+.043,z1-r.uniform(.53,1.41))],ink(c,LEAF))
    cen,ids=kmeans2(sample,14,4,minit='++',rng=np.random.default_rng(83))
    for k,p in enumerate(cen):
        pts=sample[ids==k]
        if not len(pts):continue
        sz=np.clip(np.percentile(np.abs(pts-p),86,axis=0)*1.49,.16*height*.33,None)
        tone=ink(palette[r.choice((1,2,2,3,4))],LEAF)
        far.ell(tuple(p),tuple(sz*1.17),tone,0,.25,r)
        mid.ell(tuple(p),tuple(sz*1.12),tone,1,.17,strokes)
        if k%2==0:mid.rod((0,0,height*.38+offset),tuple(p),height*.008,bark,5,.028)
    for mesh in (m,mid,far):
        mesh.block((0,0,1.24),(height*.038,height*.038,2.48))
    # Runtime silhouette for treelines beyond the residential blocks.
    outline=Mesh()
    outline.post(0,0,0,height*.67+offset,height*.025,bark,4)
    clusters,ids=kmeans2(sample,2,6,minit='++',rng=np.random.default_rng(83))
    for k,p in enumerate(clusters):
        size=np.maximum(np.percentile(np.abs(sample[ids==k]-p),93,axis=0)*1.34,.186*height)
        outline.ell(tuple(p),tuple(size),ink(palette[2+k],LEAF),0,.14,r)
    return m,mid,far,outline


def prepare_trees(world):
    for species in SPECIES:
        for suffix,mesh,group in zip(('','/mid','/far','/outline'),tree_source(species),('groves','garden','distant','distant')):
            world.add('tree/'+species+suffix,mesh,group)
    for i in range(16):
        r=rng('terracotta',i)
        m=Mesh()
        planter(m,(0,0,0),r,r.uniform(.84,1.45),i%4!=0)
        world.add('pot/'+str(i),m,'garden')
        m=Mesh()
        bush(m,(0,0,0),1.16,r.uniform(.52,1.036),r,flowers='ajisai' if i%3==0 else i%3==1)
        world.add('bush/'+str(i),m,'garden')
        m=Mesh()
        for j in range(125):
            x,y=r.uniform(-.97,.97),r.uniform(-.68,.68)
            a=r.uniform(0,tau)
            petal(m,(x,y,.018+r.random()*.007),r.uniform(.038,.072),r.uniform(.023,.058),a,r.uniform(-.13,.21),r.choice(BLOSSOMS),.08)
        world.add('fall/'+str(i),m,'garden')


def tree(w,kind,p,r,scale=1.,zone='',fall=False,light=False,clearance=1e6):
    key='tree/'+kind
    a=r.uniform(0,tau)
    # Keep every LOD in the same envelope. Tall narrow trees read better
    # above the retaining wall than a row of garden shrubs.
    left,back,_,right,front,_=w.meshes[key][-1]
    radius=max(-left,-back,right,front)
    span=min(scale,clearance/radius)
    s=(span,span,min(scale,span*1.78)*r.uniform(.91,1.07))
    w.place(key,p,a,s,'trees',zone)
    w.place(key+'/mid',p,a,s,'medium',zone)
    w.place(key+'/far',p,a,s,'treeFar',zone)
    if fall and kind in ('sakura','somei'):
        for j in range(4):
            angle=j*pi/2+r.uniform(-.58,.58)
            q=vadd(p,(cos(angle)*1.28,sin(angle)*1.28,.011))
            w.place('fall/'+str(r.randrange(16)),q,a,r.uniform(.96,1.5),'petals',zone)
    if light:
        w.light(vadd(p,(.62,.42,.25)),'ffa361',94,.4)

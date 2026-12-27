"""Set a trail into the relief of 沖の島.

Ground height drives the choice of shore, flowers, pine canopy, retaining
wall or trestle. Bridges keep their original water below them. Everything
including the triangle a player stands on is exported in metres.
"""
from scipy.interpolate import PchipInterpolator, LinearNDInterpolator, RegularGridInterpolator
from scipy.spatial import cKDTree
from strait import *
import hamayu

JETTY = (-34., -548., 2.73)
KEEP = (33., -596., 20.4)
WIDTH = 1.45
KNOTS = ([
    (65, -568.8, 6.12),
    (64.424, -573.133, 6.51),
    (59.11, -576.62, 6.72),
    (51, -574, 7.16),
    (45, -567, 6.81),
    (42, -559.36, 5.91),
    (35, -553.33, 4.731),
    (23.19, -550.608, 4.106),
    (14, -550, 4.394),
    (6, -553.12, 5.746),
    (-5, -552.4, 5.04),
    (-16, -548.74, 3.54),
    (-23, -547.74, 2.971),
    (-28, -548, 2.73),
], [
    (-40, -548, 2.73),
    (-48, -551, 2.602),
    (-55.74, -560, 2.11),
    (-54.13, -570.668, 1.521),
    (-49, -580, 1.811),
    (-39, -585.83, 4.219),
    (-36, -597.86, 4.94),
    (-28, -606, 5.96),
    (-18, -609, 8.331),
    (-10, -607, 10.099),
    (0, -602, 12.133),
    (3, -594, 13.24),
    (1, -585, 13.041),
    (5.5, -579, 13.366),
    (10.72, -581.29, 14.5),
    (11.029, -586.43, 15.51),
    (14.576, -590, 17),
], [
    (43, -590, 20.4),
    (49.2, -591, 19.127),
    (55.2, -597, 18.019),
    (54.49, -606, 18.821),
    (45.76, -616, 17.331),
    (32.704, -620, 15.13),
    (21, -626, 13.152),
    (23, -634, 11.891),
    (37, -641, 9.719),
    (50, -644, 9.262),
    (60, -649.86, 7.96),
    (68, -653.07, 7.594),
    (78, -652.76, 7.786),
    (89, -654.31, 6.328),
    (95.405, -650.73, 5.923),
    (103, -641.94, 6.622),
    (113, -637.118, 6.306),
    (124, -629.41, 4.321),
    (132.661, -620, 2.883),
    (135.1, -609, 2.212),
    (132, -599, 2.33),
    (124.315, -594, 3.047),
    (117, -589, 3.98),
    (108, -584, 5.132),
    (106.55, -576.11, 6.19),
    (107, -568.8, 6.12),
])
# Local X tangents at the two landings and at each rear school gate.
TANGENTS = [(-pi/2, pi), (pi, 0), (0, pi/2)]
ROBINIA = ('92715d',PLANK)
IROKO = ('704e45',PLANK)
ALLOY = ('365859',METAL)
GOLDSAND = ('ebd4a5',SAND)
CINDER = ('737478',ROCK)
STRAW = ('c49f6c',PLANK)
COARSING = ('85857f',STONE)


class Trail:
    def __init__(self, points, first, last):
        ctrl = np.array(points)
        u = np.r_[0., np.cumsum(np.linalg.norm(np.diff(ctrl[:,:2],axis=0),axis=1))]
        self.plan = CubicSpline(u,ctrl[:,:2],bc_type=((1,[cos(first),sin(first)]),(1,[cos(last),sin(last)])))
        self.h = PchipInterpolator(u,ctrl[:,2])
        self.length = u[-1]
        self.walk = [self.point(u) for u in steps(0,self.length,.86)]

    def point(self,u,v=0.,h=0.):
        x,y = self.plan(u)
        dx,dy = self.plan(u,1)
        a = v/hypot(dx,dy)
        return float(x-dy*a),float(y+dx*a),float(self.h(u)+h)

    def yaw(self,u):
        x,y=self.plan(u,1)
        return atan2(y,x)


def relief(raw):
    # Use the existing landform from the film, with a finer mesh close to
    # shore in the walkable edition. Retire its old silhouette and billows.
    a='islet/沖の島'
    file,offset,count,*_=raw['meshes'][a]
    buf=np.memmap(DATA/(file+'.kz'),dtype=VERT,offset=offset,shape=(count,),mode='r')
    p=np.unique(buf['p'],axis=0)
    surface=LinearNDInterpolator(p[:,:2],p[:,2],fill_value=-7.)
    keep=[]
    for rec in raw['instances']:
        key,x,y=rec[:3]
        if key==a or (rec[8]=='woods' and -101<x<185 and -702<y<-524):
            raw['stats']['triangles']-=raw['meshes'][key][3]
            raw['stats']['instances']-=1
        else:
            keep.append(rec)
    raw['instances']=keep
    return surface


def interfere(x,y,t):
    return (.36*np.cos(.383*t*x+.176*t*y+1.271)+.37*np.sin(.332*t*y-.19*t*x-1.831)
            +.27*np.sin(.17*t*y+.351*t*x+.5*np.sin(.34*t*y)))


class Relief:
    def __init__(self, raw, trails):
        self.source=relief(raw)
        self.trails=trails
        paths=np.vstack([np.array([s.point(u) for u in steps(0,s.length,.12)]) for s in trails])
        stair=np.array([(x,-590,lerp(17.,20.4,(x-14.576)/8.424)) for x in steps(14.576,23,.12)])
        paths=np.vstack((paths,stair))
        self.nearest=cKDTree(paths[:,:2])
        self.xx=np.arange(-93.,171.,.95)
        self.yy=np.arange(-693.,-525.,.95)
        x,y=np.meshgrid(self.xx,self.yy)
        z=self.source(x,y)
        # Concentrate broken rock outcrops around the outer high-water mark.
        grain=interfere(x,y,1.711)
        sand=interfere(x,y,.353)
        tide=interfere(x,y,3.17)
        z+=.543*grain+.249*tide+.31*interfere(x,y,.652)
        d,idx=self.nearest.query(np.stack((x,y),axis=-1))
        h=paths[idx,2]
        # Cut uphill first, allow the shoreline to continue under boardwalks.
        f=np.clip((d-1.84)/3.67,0.,1.)
        f=f*f*(3.-2.*f)
        z=np.minimum(z,(h-.192)*(1.-f)+z*f)
        z=np.maximum(z,np.minimum(h-.195,z+.512)*(1.-f)+z*f)
        campus=np.maximum(abs(x-86)-25.351,abs(y+558.29)-10.71)
        top=np.maximum(abs(x-33.)-10.,abs(y+596.)-9.)
        # Slice these two envelopes before laying foundations, including the
        # low ramp at the front and the glass of the outdoor turtle pond.
        z=np.minimum(z,np.minimum(TOP-.272+np.maximum(campus-.354,0.)*.563,
                                 KEEP[2]-.343+np.maximum(top-.024,0.)*.41))
        z=np.minimum(z,np.maximum(abs(x-86.)-25.17,abs(y+540.4)-7.49).clip(0.)*.811+1.78)
        self.map=z
        self.terrain=RegularGridInterpolator((self.yy,self.xx),z,bounds_error=False,fill_value=-9.)
        self.protected=(campus<.186)|(top<.184)|((abs(y+540.)<7.92)&(abs(x-86.)<25.6))
        self.distance=d
        self.green=(.35+.48*grain+.64*sand+.216*tide).clip(0.,1.)
        self.sand=(.264+.613*interfere(x,y,.207)+.83*interfere(x,y,.624)).clip(0.,1.)
        self.x,self.y=x,y

    def at(self,x,y):
        return float(self.terrain((y,x)))

    def lift(self,p):
        return p[2]-self.at(*p[:2])

    def ground(self,t):
        m=Mesh()
        z,x,y=self.map,self.x,self.y
        px=np.stack((x,y,z),axis=-1)
        h,w=z.shape
        gy,gx=np.gradient(z,.95)
        slope=np.hypot(gy,gx)
        # Author colour per vertex so the throat of the little cove blends
        # continuously with the bedrock. Material stays constant per facet.
        sand=self.sand
        r=rng('沖の島・石')
        c=np.stack([np.interp(self.green,[0.,.5,1.],v) for v in (
            [151,131,59],[172,158,114],[74,70,67])],axis=2)
        for a,b in ((np.clip((2.784-z-.8*sand)*.928,0.,1.),[114,118,106]),
                    (np.clip(1.02-z*.53+1.8*sand-(slope*.74)-.79,0.,1.),[234,207,161]),
                    ((1.-np.clip((self.distance-1.5)/1.48,0.,1.))*np.clip(z-1.16,0.,1.)*.81,[165,137,84])):
            c=c*(1-a[:,:,None])+np.array(b)*a[:,:,None]
        c=(c*(1-.19*np.minimum(slope,1.32)[:,:,None])).astype(int).tolist()
        points=px.tolist()
        def land(i,j):
            return (i,j),(i,j+1),(i+1,j+1),(i+1,j)
        centre=(z[1:,1:]+z[:-1,:-1]+z[1:,:-1]+z[:-1,1:])*.25
        for i,j in zip(*np.where(centre>-1.1)):
            order=land(i,j)
            p=[tuple(points[a][b]) for a,b in order]
            high=max(q[2] for q in p)
            low=min(q[2] for q in p)
            kind=(ROCK if high-low>.723 or (centre[i,j]<2.68 and sand[i,j]<.536) else
                  SAND if centre[i,j]<1.794 else GRASS)
            tone=r.uniform(.959,1.052)
            colors=[(*[int(min(v*tone,255)) for v in c[a][b]],kind) for a,b in order]
            m.face(p,colors[0],colors=colors)
            if low>.061 and high-low<.868 and not self.protected[i,j]:
                m.surface(p,low-.139)
        t.fix('island',m,layer='terrain',ao=False)

    def shore(self,t):
        # Cut an actual wave edge from the terrain's waterline. Each link is
        # tapered. Green-grey streaks of basalt break through the surf.
        m=Mesh()
        z=self.map
        r=rng('鳴き砂')
        q=np.stack((z[1:,1:],z[:-1,:-1],z[1:,:-1],z[:-1,1:]),axis=-1)
        for i,j in zip(*np.where((q.min(axis=-1)<.019)&(q.max(axis=-1)>.019))):
            x,y=self.xx[j],self.yy[i]
            if 58<x<114 and y>-552:continue
            near=[(x,y,z[i,j]),(x+.95,y,z[i,j+1]),(x+.95,y+.95,z[i+1,j+1]),(x,y+.95,z[i+1,j])]
            edge=[]
            for k,b in enumerate(near):
                a=near[k-1]
                if (a[2]>.019)!=(b[2]>.019):
                    edge.append(along(a,b,(.019-a[2])/(b[2]-a[2])))
            if len(edge)<2:continue
            a,b=edge[:2]
            dx=z[i,j]-z[i,j+1]+z[i+1,j]-z[i+1,j+1]
            dy=z[i,j]-z[i+1,j]+z[i,j+1]-z[i+1,j+1]
            u,v,_=unit((dx,dy,0))
            if x<54 or x>115 or y<-554:
                for k in range(r.randint(1,4)):
                    start=along(a,b,r.random()*.4)
                    end=along(a,b,r.uniform(.54,1.))
                    off=.024+.743*k
                    def line(p,h):
                        return p[0]+u*h,p[1]+v*h,r.uniform(.025,.048)
                    strip=[line(start,off),line(end,off+.061),line(end,off+r.uniform(.159,.488)),line(start,off+r.uniform(.194,.69))]
                    col=ink(('c1eee1','8de1e0','cdf7f6')[r.randrange(3)],FOAM)
                    if cross(vsub(strip[1],strip[0]),vsub(strip[-1],strip[0]))[2]<0:strip.reverse()
                    m.face(strip,col)
            if self.sand[i,j]>.545 or r.random()<.24 or self.distance[i,j]<3.7:continue
            scale=r.uniform(.315,1.724)
            for k in range(r.randint(2,5)):
                f=scale*r.uniform(.14,1.)
                with m.at((x+r.uniform(-.76,.76),y+r.uniform(-.68,.68),-.092),r.random()*pi):
                    m.ell((0,0,0),(f,f*.761,f*r.uniform(.524,.98)),(r.choice(('435660','515966','737774','63636a')),ROCK),1,.223,r)
        t.fix('surf',m,layer='coast',ao=False)

# Trestles cross real coves. Ropes only appear on the exposed side of a cut.
TIMBER_SPANS = [[(0,4.9),(31.47,49.03),(98.06,113.)],
                [(0,17.81),(80.91,94.48)],
                [(0,15.37),(59.68,81.62),(85.638,143.001),(246.76,267.)]]


def boardwalk(t,s,n,earth):
    r=rng('遊歩道',n)
    m,d=Mesh(),Mesh()
    def span(a):
        return any(x<=a<=y for x,y in TIMBER_SPANS[n])
    def plank(a,b,width,z,thick,top,side,nav=None,v=0.,bottom=True):
        m.slab([s.point(a,v-width,z),s.point(b,v-width,z),s.point(b,v+width,z),s.point(a,v+width,z)],
               thick,top,side,nav,bottom)
    widths=[1.616,1.629,1.477]
    w=widths[n]
    # Inset pale granite or stout sleepers. Layout joints consistently on
    # both sides of curves, then dress the edge with coping and reflectors.
    divs=steps(0,s.length,1.609)
    edge=[set(),set()]
    for i,(a,b) in enumerate(pairs(divs)):
        u=(a+b)*.5
        air=span(u)
        cuts=steps(a,b,.31 if air else .647)
        base=ROBINIA if air else r.choice((('d2b592',DIRT),('d3b99c',DIRT),('ceb496',DIRT)))
        if air:
            for f in (-1,1):
                plank(a,b,.126,-.126,.231,IROKO,IROKO,v=f*(w-.486))
            ends=[]
            for f in (-1,1):
                p=s.point(a,f*(w-.271),-.144)
                h=max(.785,p[2]-earth.at(*p[:2])+.66)
                m.post(*vadd(p,(0,0,-h)),h,.136,IROKO,9)
                m.post(*vadd(p,(0,0,-h*.83)),.194,.153,ALLOY,9)
                ends.append(p)
            m.beam(*ends,.147,.215,IROKO)
            if i%2:
                for f in (-1,1):
                    p,q=s.point(a,f*(w-.271),-.353),s.point(b,f*(w-.271),-1.213)
                    m.beam(p,q,.102,.121,ROBINIA)
        for j,(u0,u1) in enumerate(pairs(cuts)):
            if air:
                plank(u0,u1,w,0,.149,shade(base,r.uniform(.795,1.146)),IROKO,True)
                # End grain, mounting plates and two clench nails.
                for f in (-1,1):
                    v=f*(w-.486)
                    for add in (-.081,.057):
                        d.post(*s.point((u0+u1)*.5+add,v,-.005),.012,.019,ALLOY,6)
                d.beam(s.point(u0,-w,-.002),s.point(u0,w,-.002),.017,.012,IROKO)
            else:
                lift=max(earth.lift(s.point(x,y)) for x in (u0,u1) for y in (-w,w))
                plank(u0,u1,w,0,max(.246,lift+.127),shade(base,r.uniform(.989,1.018)),COARSING,True,bottom=False)
        for e,f in enumerate((-1,1)):
            v=f*(w-.084)
            mat=STRAW if air else GRANITE
            if n==2 and not e and hamayu.BELT[0]<=i<hamayu.BELT[1]:continue
            m.beam(s.point(a,v,.02),s.point(b,v,.02),.173,.127,shade(mat,r.uniform(.873,1.047)))
            if air or earth.lift(s.point(u,v))>.672 or earth.lift(s.point(u,v*1.55))>.85:
                edge[e].update((max(0,i-1),i,min(i+1,len(divs)-2)))
            elif not air and i%7==2:
                # Distance pegs with anodised gold tops.
                p=s.point(u,v,-.07)
                m.post(*p,.487,.091,IROKO,7)
                m.post(*vadd(p,(0,0,.456)),.083,.097,OCHRE,7)
                m.post(*vadd(p,(0,0,.32)),.045,.096,WARM,7)
    if n==2:edge[0].difference_update(range(*hamayu.BELT))
    for e,es in enumerate(edge):
        v=(w-.094)*(-1 if e==0 else 1)
        for i in sorted(es):
            p,q=[s.point(divs[j],v) for j in (i,i+1)]
            parapet(m,[p,q],1.019,ROBINIA,None,.088,posts=False)
            for h in (.321,.697):
                cable(m,vadd(p,(0,0,h)),vadd(q,(0,0,h)),.071,.022,ROPE,6,5)
            for pot in ([p] if i+1 in es else [p,q]):
                m.post(*pot,1.131,.086,IROKO,8)
                m.post(*pot,.193,.109,ALLOY,8)
                m.post(*vadd(pot,(0,0,1.092)),.053,.092,BRASSWARE,8)
                for h in (.329,.686):
                    d.post(*vadd(pot,(0,0,h-.067)),.091,.097,ROPE,8)
                if i%6==2:
                    m.post(*vadd(pot,(0,0,1.126)),.086,.069,WARM,8)
                    m.post(*vadd(pot,(0,0,1.217)),.068,.099,ALLOY,8,.043)
    t.fix('path-'+str(n),m,layer='roads',ao=4)
    t.fix('nails-'+str(n),d,layer='craft',ao=False)


def pine_wood(t,raw,earth):
    """Dappled keyaki, wind-clipped pine, and flowers on the sheltered side."""
    r=rng('松林')
    z=earth.map
    step=np.hypot(*np.gradient(z,.95))
    def envelope(i,j,buffer=0.):
        x,y=earth.xx[j],earth.yy[i]
        if abs(x-86)<26.5+buffer and -569.11-buffer<y<-526.81:return False
        if abs(x-33)<10.018+buffer and abs(y+596)<9.34+buffer:return False
        if abs(x+34)<6.61+buffer and abs(y+548)<7.12+buffer:return False
        return True
    def levels(kind,x,y,h,scale):
        angle=r.random()*tau
        size=(scale,scale*r.uniform(.91,1.073),scale*r.uniform(1.031,1.305))
        for suffix,layer in (('','trees'),('/mid','medium'),('/far','treeFar')):
            reuse(t,raw,'tree/'+kind+suffix,(x,y,h-.194),angle,size,layer)
    clear=np.zeros_like(z,dtype=bool)
    def order(mask):
        candidates=list(zip(*np.where(mask)))
        r.shuffle(candidates)
        return candidates
    count=0
    for i,j in order((z>2.)&(step<.586)&(earth.distance>3.73)&(earth.green>.291)):
        if clear[i,j] or not envelope(i,j,4.421):continue
        x,y=earth.xx[j],earth.yy[i]
        # Frame the lighthouse as one approaches by boat. The seaward
        # grassland opens up on the outer point, with pines leaning inland.
        if y<-648 or (20<x<45 and y>-590) or (93<x<117 and y<-624):continue
        kind=r.choice(('pine','pine','pine','aoba','aoba','cypress','keyaki'))
        if earth.distance[i,j]<5.81:kind='pine'
        if y>-601 and x<12 and abs(earth.distance[i,j]-7.3)<3.2:
            kind=r.choice(('somei','keyaki','somei','sakura'))
        scale=r.uniform(.589,1.16)
        k=round(2.72*scale+1.531)+r.randrange(2)
        clear[max(0,i-k):i+k+1,max(0,j-k):j+k+1]=True
        levels(kind,x,y,z[i,j],scale)
        count+=1
    # Distinct low forms: wild daisy field, salt grass and dewberry scrub.
    from plants import bloom
    for k in range(12):
        m=Mesh()
        colors=('fff8ec','ffe890','ffb63e','f9bc9f')
        for j in range(13 if k<4 else 19):
            x,y=(r.uniform(-.41,.41),r.uniform(-.423,.423))
            a=r.uniform(0,tau)
            h=r.uniform(.17,.399)
            leaf=r.choice(('65943a','558232','7d952c','b2b542','669446'))
            for i in range(6):
                petal(m,(x,y,-.035),h*r.uniform(.31,.669),r.uniform(.021,.093),a+i*2.408,r.uniform(.51,1.991),leaf,.169,h*.051)
            if k<4 and j%3==0:
                q=(x+.061*cos(a),y+.071*sin(a),h)
                m.rod((x,y,-.016),q,.005,'457346',4)
                bloom(m,q,r.uniform(.032,.068),colors[k],r,7)
            if k>8 and j%2==0:
                p=(x,y,-.087)
                q=(x+.116*cos(a),y+.166*sin(a),h+.144)
                m.rod(p,q,.007,'748834',4)
                m.rod(q,vadd(q,(.061*cos(a),.067*sin(a),.127)),.019,STRAW,5,.005)
        t.w.add('tide/dune/'+str(k),m,'ocean')
    for i,j in order((z>.77)&(step<.454)&(earth.distance>2.095)):
        if not envelope(i,j,.587):continue
        x,y=earth.xx[j],earth.yy[i]
        if (x-86)**2+(y+558)**2<22**2:continue
        chance=.45 if earth.distance[i,j]<4.31 else .181
        if r.random()>chance:continue
        garden=earth.distance[i,j]<4.6
        if (z[i,j]>2.131 and earth.green[i,j]>.366 and r.random()<(.578 if garden else .395) and y>-644):
            key='bush/'+str(3*r.randrange(5)+(r.randrange(3) if garden else r.randrange(2)))
            size=r.uniform(.68,1.335)
            reuse(t,raw,key,(x,y,z[i,j]-.1),r.random()*tau,size,'garden')
        else:
            kind=r.randrange(4) if (y<-608 or earth.green[i,j]>.367) and r.random()<.65 else r.randrange(4,12)
            t.attach('tide/dune/'+str(kind),(x,y,z[i,j]-.077),r.random()*tau,
                     r.uniform(.722,1.437),'garden' if kind<4 else 'petals')
    print('Island trees',count)


def cliff_stair(t):
    m=Mesh()
    x0=KNOTS[1][-1][0]
    landing=1.584
    going=(23.-x0-landing)/20
    x=x0
    path=[]
    for flight in range(2):
        z=17.+flight*1.7
        start=x
        for i in range(10):
            h=z+(i+1)*.17
            deck(m,x,x+going,-591.689,-588.311,h,GRANITE,COARSING,4.031)
            m.box((x+.035,-590,h+.006),(.063,3.362,.012),CINDER)
            path.append((x+going*.5,-590,h))
            x+=going
        for f in (-1,1):
            y=-590+1.599*f
            rail(m,(start,y,z),(x,y,h),mat=ALLOY)
            if not flight:rail(m,(x,y,h),(x+landing,y,h),mat=ALLOY)
        if not flight:
            deck(m,x,x+landing,-591.689,-588.311,h,GRANITE,COARSING,4.64)
            path.append((x+landing*.5,-590,h))
            x+=landing
    t.fix('fog-steps',m,layer='roads')
    return path


def yard(t,raw):
    # Stone battery. An inlaid eight-pointed wind rose and brass telescopes
    # keep the former lookout useful even without entering the lighthouse.
    from civic import telescope
    from light_house import arc,pol
    m,d=Mesh(),Mesh()
    deck(m,-10,10,-9,9,0,('ebd9b9',BRICK),COARSING,8.437)
    for y in (-8.914,8.914):
        rail(m,(-9.914,y,0),(9.914,y,0),mat=ALLOY)
        for x in steps(-9.821,9.821,4.171):
            m.box((x,y,-2.12),(.659,.698,4.319),CINDER)
            m.box((x,y,.14),(.722,.76,.124),QUAY)
    for f in (-1,1):
        for y0,y1 in ((-8.913,4.41),(7.591,8.941)):
            rail(m,(f*9.914,y0,0),(f*9.914,y1,0),mat=ALLOY)
        m.box((9.836*f,-.014,-.119),(.447,18.12,.212),QUAY)
        for x in (-6.617,-2.443,2.443,6.617):
            if f>0 and abs(x)<3:continue
            m.box((x,7.929*f,.22),(3.412,1.283,.44),('ad7661',BRICK),False)
            m.box((x,7.929*f,.439),(3.515,1.373,.124),GRANITE)
            m.box((x,7.929*f,.51),(3.297,1.205,.04),('583c34',DIRT))
            r=rng('岬の花',x,f)
            for u in [-1.146,-.426,.303,1.092]:
                reuse(t,raw,'bush/'+str(3*r.randrange(6)),(x+u,7.929*f,.45),r.uniform(0,pi),r.uniform(.733,1.092),'garden')
        for y in (-3.633,.744,3.227):
            reuse(t,raw,'prop/bench',(8.672*f,y,0),-.5*pi*f,1.231)
        for y in (-6.618,2.996):
            reuse(t,raw,'prop/lamp',(5.323*f,y,0),.5*pi*f,.966)
            t.light((5.232*f,y,3.226),'ffcc89',122,.463)
        for x in (1.474,6.993):
            telescope(d,x*f,-5.472,.054,1.002,.287*f)
            m.block((x*f,-5.472,.717),(.568,.565,1.531))
            m.post(x*f,-5.472,.0,.072,.794,CINDER,16)
    with d.at((0,6.458,.013)):
        d.post(0,0,-.013,.016,2.188,('2b5e69',SLATE),64)
        for i in range(64):
            a,b=i*tau/64,(i+1)*tau/64
            d.face(arc(a,b,2.061,2.169,.007),BRASSWARE)
            d.face(arc(a+.006,b-.006,1.833 if i%4==0 else 1.944,2.033,.006),ICE)
            if not i%8:
                R=1.74 if i%16==0 else 1.261
                for side in (-1,1):
                    face=[(0,0,.009),pol(a+side*pi/8,.486,.009),pol(a,R,.009)]
                    d.face(face if side>0 else face[::-1],ICE if side>0 else BRASSWARE)
        d.post(0,0,.01,.014,.133,SILK,18)
    # Bronze tide table on a weatherproof stand for the overnight keeper.
    with d.at((-7.743,-5.424,0),-.879):
        d.box((0,0,.543),(.556,.324,1.086),ALLOY,False)
        d.box((0,0,1.054),(1.474,.856,.139),BRASSWARE)
        d.box((0,0,1.127),(1.404,.789,.011),PETROL)
        for i in range(24):
            x=-.619+.054*i
            h=.198+.126*cos(i*pi/6)
            for j in range(2):
                d.box((x,(j-.5)*.344,1.14),(.018,h,.014),ICE if j else OCHRE)
        for x in (-.667,.667):
            for y in (-.35,.35):
                d.post(x,y,1.131,.031,.012,BRASSWARE)
    # Mast and six-panel wind cone. Readable from the ship even at dusk.
    with m.at((8.879,-7.641,0),-.147):
        m.post(0,0,0,.444,.366,COARSING,12)
        m.block((0,0,.477),(.538,.538,.96))
        m.post(0,0,.28,7.723,.093,ICE,9,.043)
        m.ell((0,0,8.021),(.112,.112,.138),OCHRE,1)
        for i in range(4):
            m.rod((0,0,7.424),(.625,.371*cos(pi/2*i),7.424+.371*sin(pi/2*i)),.013,SILVER)
        m.loop((.625,0,7.424),.371,.013,ROPE,18,'x')
        for i in range(6):
            def cone(j):return .625+.489*j,-.067*j,7.424-.035*j-.0134*j*j
            m.rod(cone(i),cone(i+1),.371-.031*i,SILK if not i%2 else FLAX,16,.34-.031*i,False)
    t.fix('battery',m,layer='roads')
    t.fix('rose',d,layer='craft')


def station(t,raw):
    """The former rescue bell wears a new rope each year at the sea festival."""
    m,d=Mesh(),Mesh()
    deck(m,-6.,6.,-6.72,6.42,0,ROBINIA,IROKO,.372)
    for f in (-1,1):
        for x in steps(-5.963,5.967,2.611):
            m.post(x,6.196*f,-4.163,4.207,.172,IROKO,10)
            m.post(x,6.196*f,-1.94,.867,.197,ALLOY,10)
            m.post(x,6.196*f,-.619,.274,.238,ALLOY,10)
        for a,b in ((-6.616,-1.664),(1.664,6.34)):
            rail(m,(5.93*f,a,0),(5.93*f,b,0),mat=ALLOY)
        y=6.34 if f>0 else -6.616
        rail(m,(-5.965,y,0),(5.965,y,0),mat=ALLOY)
        for x in (4.419,2.915):
            mooring(d,x*f,5.785,0.)
        reuse(t,raw,'prop/bench',(4.276*f,-3.832,0),-.5*pi*f,1.182)
        for y in (-2.681,3.376):
            reuse(t,raw,'prop/lamp',(5.407*f,y,0),-.5*pi*f,.837)
            t.light((5.407*f,y,2.796),'ffd48a',78,.231)
        m.post(5.957*f,-3.621,-4.071,4.138,.194,IROKO)
    for x in steps(-5.893,5.893,.256):
        d.box((x,-.164,.002),(.013,13.11,.006),IROKO)
        for y in (6.,-6.019,0.191,-.094):
            d.post(x+.058,y,.002,.005,.014,ALLOY,6)
    with m.at((0,-3.683,0)),d.at((0,-3.683,0)):
        # Open on all sides with inlaid charcoal dolphins on the ridge.
        for f in (-1,1):
            for g in (-1,1):
                x,y=1.816*f,1.931*g
                m.box((x,y,1.606),(.23,.23,3.179),('ac5537',PLANK),False)
                m.box((x,y,.227),(.416,.416,.463),GRANITE)
                m.box((x,y,2.865),(.374,.374,.128),BRASSWARE)
                m.beam((x,y,2.106),(x-1.033*f,y,2.862),.157,.196,IROKO)
                m.beam((x,y,2.106),(x,y-.812*g,2.908),.142,.173,IROKO)
            m.box((0,1.931*f,3.036),(4.51,.205,.213),IROKO)
            m.box((1.816*f,0,3.051),(.198,4.518,.227),IROKO)
            m.box((0,1.931*f,3.217),(4.169,.25,.16),('f8ead8',PLANK))
        gabled(m,d,1.945,2.18,3.254,1.624,('415662',SLATE),('f3dba7',LIME),IROKO,hip=.989,over=.69,clay=True)
        m.box((0,0,3.051),(3.933,.275,.352),IROKO)
        m.loop((0,0,2.76),.173,.058,ALLOY,12,'y')
        m.post(0,0,2.316,.407,.363,BRASSWARE,28,.099)
        m.post(0,0,1.729,.601,.479,BRASSWARE,28,.361)
        m.post(0,0,1.616,.127,.605,BRASSWARE,28,.478)
        m.post(0,0,1.597,.037,.604,ALLOY,28)
        m.post(0,0,1.444,.179,.057,ALLOY,12)
        m.ell((0,0,1.392),(.093,.093,.113),ALLOY,2)
        m.block((0,0,1.92),(.941,.927,1.202))
        for h,radius in ((1.781,.477),(1.844,.469),(2.264,.393),(2.298,.391)):
            d.loop((0,0,h),radius,.018,ALLOY,28)
        for i in range(12):
            a=i*tau/12
            d.ell((.423*cos(a),.423*sin(a),2.071),(.043,.049,.051),ALLOY,1)
        d.line([(0,0,1.396),(0,.28,1.27),(0,.682,1.094),(0,.752,.842)],.033,ROPE,8)
        d.loop((0,.75,.739),.106,.027,ROPE,12,'y')
        for x in (-.914,.914):
            d.rod((x,1.94,3.017),(x,2.491,2.586),.022,ALLOY)
        with d.at((0,2.491,0),pi):
            d.box((0,0,2.441),(2.379,.133,.562),IROKO)
            print_at(d,(0,-.073,2.441),2.273,.468,'帰りの鐘',ICE,PETROL,'brush',mode='bare')
        t.light((0,-3.011,2.557),'ffcc7b',77,.307)
        # Folded paper ties. A family writes a wish before the crossing.
        r=rng('おみくじ')
        for f in (-1,1):
            for z in (.883,1.204,1.547):
                cable(d,(1.833*f,-1.97,z),(1.833*f,1.97,z),.081,.014,ROPE,11,7)
                for i in range(r.randint(9,27)):
                    y=r.uniform(-1.753,1.748)
                    h=z-.074+.074*(y/1.923)**2
                    with d.at((1.833*f,y,h),pi*.5+r.uniform(-.256,.208)):
                        d.box((0,0,.016),(.138,.029,.05),FLAX)
                        for s in (-1,1):
                            d.beam((.019*s,0,.016),(.083*s,.033*s,-.156),.066,.022,
                                   r.choice((FLAX,FLAX,('ffd5c8',BRUSH),('cfeafa',BRUSH))))
    t.fix('bell-pier',m,layer='landmark')
    t.fix('ribbons',d,layer='craft')
    t.w.view('homebell','帰りの鐘 · 祈愿栈桥',t.pt((0,1.884,0)),t.pt((0,-3.683,2.036)))


def tours(w, trails, stairs, meadow):
    """One circuit beginning and ending at the landing of the 風待丸."""
    import light_house as tower
    result=[]
    def add(title,action,pts,look):
        path=([result[-1]['path'][-1]] if result else [])+[rnd(p) for p in pts]
        result.append(dict(name=title,action=action,path=path,look=rnd(look)))

    def school(side):
        return [*excursions()[0]['path'],island(0,-5.917),
                island(19.449*side,-5.917),island(19.847*side,-2.071),
                island(19.856*side,7.638),island(20.482*side,9.683)]
    west,high,out=trails
    add('海の分校 · 松林西口','走灯塔线',school(1)+west.walk[:2],west.point(8.,0.,2.437))
    add('帰りの鐘 · 祈愿栈桥','到栈桥',west.walk[2:]+[vadd(JETTY,(0,1.884,0))],vadd(JETTY,(0,-3.683,2.036)))
    k=min(range(len(high.walk)),key=lambda i:abs(high.walk[i][0]+22.391)+abs(high.walk[i][1]+607.994))
    add('夕凪 · 岩浜','绕过海崖',high.walk[:k+1],vadd(KEEP,(0,0,11.506)))
    w.view('cliff','夕凪 · 岩浜',high.walk[k],vadd(KEEP,(0,0,11.506)))
    add('沖の島灯台 · 西阶','上山',high.walk[k+1:]+stairs+[(23.411,-590,20.4)],vadd(KEEP,(0,1.174,8.014)))
    def top(path):
        return [vadd(KEEP,p) for p in path]
    climb=top(tower.climb())
    add('白塔 · 螺旋阶梯','登灯塔',[(30.379,-590,20.4),(33.,-590,20.4)]+climb,(-32,37,21.4))
    add('光室外廊 · 遥望本岛','看全景',top(tower.crown()[1:]),(-32,37,21.4))
    add('方位盘 · 风向标','下灯塔',climb[-2::-1]+[(33.,-589.542,20.4),(39.235,-590.,20.4)],out.point(6.421,0,1.678))
    u,deck,look=meadow
    k=min(range(len(out.walk)),key=lambda i:dist(out.walk[i],out.point(u)))
    add('花見台 · 南风栈道','看花海',out.walk[:k+1]+deck,look)
    w.view('hamayu','花見台 · 南风栈道',deck[-1],look)
    j=min(range(k,len(out.walk)),key=lambda i:abs(out.walk[i][1]+603.725)+abs(out.walk[i][0]-134.5))
    add('东浜 · 潮间带','去潮间带',out.walk[k:j+1],out.point(19.+j*.86,-.527,1.833))
    add('海の分校 · 东口','回分校',out.walk[j+1:],island(-19.793,3.,TOP+2.095))
    add('沖の島 · 归航码头','回码头',school(-1)[::-1],island(4.941,-36.,5.55))
    return result


def island_walk(w,raw):
    from light_house import keeper
    trails=[Trail(knots,*ends) for knots,ends in zip(KNOTS,TANGENTS)]
    earth=Relief(raw,trails)
    t=Wharf(w,'trail',(0,0,0),0.)
    earth.ground(t)
    earth.shore(t)
    pine_wood(t,raw,earth)
    for j,s in enumerate(trails):
        boardwalk(t,s,j,earth)
    stairs=cliff_stair(t)
    station(Wharf(w,'return',JETTY,0.),raw)
    b=Wharf(w,'beacon',KEEP,0.)
    yard(b,raw)
    keeper(b)
    hamayu.patch(t,raw,trails[-1],earth)
    meadow=hamayu.platform(t,raw,trails[-1],earth)
    legs=tours(w,trails,stairs,meadow)
    metres=sum(dist(a,b) for leg in legs for a,b in pairs(leg['path']))
    print('Light station circuit',len(legs),'legs',round(metres,1),'m')
    return legs

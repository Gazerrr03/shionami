"""せせらぎ町 ・ the mill cut below 本の小径.

Two cuts open the fourth pair of river steps. The low summer crossing is a
longer path than the high bridge. The water follows the original stationing
at each end, dropping over a diversion weir and a stone fish ladder.
"""
from cliff import *
from shiomi import plant, tree_in, walk_nodes, precinct

BAND=4
WEST,EAST=BANKS
FALL=V[BAND]+HALF[BAND]
END=V[BAND+1]-HALF[BAND+1]
WALK=Z[BAND]
POOL=WALK-2.394
SHALLOWS=8.826
YARD=9.533
STAGE=9.666
HEEL=(36.818,207.981,STAGE)
WHEEL=(40.632,208.021,10.543)
GATE=201.373
PORT=202.943
SAND='site-brook-ford'
MILL='site-brook-usugoya'
FLOE=('aedfdf',FOAM)
CEDAR_PLANK=('945534',PLANK)
WET=('504747',ROCK)


def remove(world,nav):
    """Retain both original stair surfaces, light racks and the ten bridges."""
    keys={f'rail/{BAND}/{u}' for u in BANKS}|{'canal/4'}
    stats=world['stats']
    def affect(p):
        k,x,y,z=p[:4]
        if k in keys:return True
        if not k.startswith(('jetty/rock','bush/','tree/','copse/','ivy/')) or p[9]:return False
        if not (198.73<y<233. and z<14.6):return False
        return 33.0-.094*(y-198)<x<55.7-.054*(y-198.)
    affected=[p for p in world['instances'] if affect(p)]
    world['instances'][:]=[p for p in world['instances'] if not affect(p)]
    stats['instances']-=len(affected)
    stats['triangles']-=sum(world['meshes'][rec[0]][3] for rec in affected)
    for key in keys:
        assert sum(1 for p in affected if p[0]==key)==1,key
        stats['parts']-=1
        stats['unique_triangles']-=world['meshes'].pop(key)[3]
        nav.pop(key,None)


def plane(x,y):
    """The flume draws water above the falls, never below its outlet."""
    t=clamp((y-207.931+.23*sin(x*.57)+.29*cos(x*1.38))/19.83)
    def ramp(y,h):
        return clamp((t-y)/h)
    drop=(.156*ramp(.022,.08)+.17*ramp(.132,.099)+.13*ramp(.254,.077)+
          .193*ramp(.39,.104)+.134*ramp(.538,.103)+.11*ramp(.685,.124)+.107*ramp(.857,.11))
    return POOL+drop*(Z[5]-Z[4])*max(clamp((x-39.676)/1.337),clamp((y-211.372)/3.49))


def shore_height(x,y,side):
    # Keep a narrow fast race clear at the back of the working waterwheel.
    dx=(x-39.5 if side>0 else 61.5-x)
    spread=clamp((y-FALL)/4.6)*clamp((END-y)/4.13)
    w=(3.81+.961*sin(.745*y+side)+1.546*sin(.343*y+2.*side))*spread+.072
    if side>0 and y<201.2:w=min(w,3.32)
    return .579*clamp(1.-(max(0.,dx)/w)**2)


def water(w,raw):
    m=Mesh()
    r=rng('蛍川','初夏')
    for f,g in pairs(steps(V[4]-HALF[4],END,.331)):
        for u,v in pairs(steps(39.34,61.66,.868)):
            def node(a,b):
                x,y=warp(a,b)
                return (x,y,plane(x,y))
            p,q,a,b=node(u,f),node(v,f),node(v,g),node(u,g)
            delta=b[2]-p[2]
            edge=min(u-39.5,61.5-u)
            jade=blend('134348','28716b',clamp((edge-.95)/4.4+.09*cos(f*.719)))
            silver=blend(jade,'348880',clamp(delta*3.61))
            m.face((p,q,a,b),ink(silver,WATER))
            if delta>.123 and r.random()<.49:
                y=r.uniform(p[1],b[1])
                x=r.uniform(p[0],q[0])
                h=plane(x,y)
                length=r.uniform(.4,.96)
                rise=plane(x,y+length)
                m.face([(x-.06,y,h+.029),(x+.066,y,h+.051),
                        (x+.025,y+length,rise+.054)],FLOE)
        for s,x0 in ((1,39.5),(-1,61.5)):
            def margin(x,y):
                a,b=warp(x,y)
                return (a,b,plane(a,b)+shore_height(x,y,s)-.174)
            ring=[]
            def elevation(v):
                prof=link_profile(BAND,WEST)
                for (a,z),(b,h) in pairs(prof):
                    if a<=v<=b:return lerp(z,h,(v-a)/max(.001,b-a))-.106
                return WALK-.105 if v<FALL else Z[5]-.153
            for b in (f,g):
                x,y=warp(x0,b)
                ring.extend([(x,y,plane(x,y)-.461),(x,y,elevation(b))])
            m.face([ring[i] for i in (0,2,3,1)],STONEWALL)
            for x,y in pairs((0.,.56,1.212,1.832,2.436,3.182,3.936,4.556,5.219,5.88,6.62)):
                x0s=x0+s*x
                x1s=x0+s*y
                points=[margin(x0s,f),margin(x1s,f),margin(x1s,g),margin(x0s,g)]
                if max(shore_height(i,j,s) for i,j in [(x0s,f),(x0s,g)])<.082:continue
                if s<0:points.reverse()
                m.face(points,('8caa5b',GRASS) if x<3.12 else ('827867',ROCK))
    w.put('seseragi/stream',m,'water',bundle='seseragi')


def mouth(m,u,c,h,half):
    """Split the low baluster run, landing exactly on an existing paved chord."""
    s=1 if u==WEST else -1
    profile=link_profile(BAND,u)
    for side in (-1,1):
        x=u+side*(half_link(u)-.172)
        line=[pt(x,v,z) for j,(v,z) in enumerate(profile)
               if j in (0,len(profile)-1) or j%6==1 or (j>0 and v-profile[j-1][0]>1.)]
        if side!=s:
            parapet(m,line,.944,IRON,.496,.046)
            continue
        def on(y):
            a,b=line[:2]
            return along(a,b,(y-a[1])/(b[1]-a[1]))
        left,right=on(c-half),on(c+half)
        a,b=(h,c-half,WALK),(h,c+half,WALK)
        parapet(m,[line[0],left,a],.944,IRON,.496,.046)
        parapet(m,[b,right,*line[1:]],.944,IRON,.496,.046)
        points=[offset(left,z=.023),offset(a,z=.023),offset(b,z=.023),offset(right,z=.023)]
        m.slab(points[::s],3.29,COPING,STONEWALL,True,bottom=False)
        for end in (left,right):eaves_light(m,offset(end,z=.944),.418)
        landing=rnd(along(left,right,.5))
    return landing


def fan(m):
    """The mill entrance fans out below the narrow street into a small court."""
    top=9.533
    platform(m,37.021,39.787,200.288,204.771,top,('b4ab9d',DIRT),1.46)
    platform(m,34.14,37.021,202.482,204.771,top,('b4ab9d',DIRT),1.46)
    p=(39.794,202.312,top)
    edge=(41.064,202.312,SHALLOWS)
    q=flight(m,edge,p,4,1.66,'水切り')
    platform(m,41.004,42.392,201.47,203.187,SHALLOWS,SLAB,1.051)
    return list(reversed(q))


def stones(m):
    """Paired, interlocking laid stones with narrow recessed joints on top."""
    r=rng('飛び石')
    axis=[(42.347,202.31),(43.263,202.177),(44.22,202.194),(45.15,202.373),
          (46.041,202.786),(47.083,203.125),(48.085,203.293),(49.02,203.2)]
    centers=[]
    for k,((x,y),(u,v)) in enumerate(pairs(axis)):
        y0=SHALLOWS+.024*sin(k*1.504)
        width=r.uniform(1.313,1.566)
        span=dist((x,y),(u,v))
        pos=((x+u)*.5,(y+v)*.5,y0)
        centers.append(rnd(pos))
        with m.at(pos,frame((x,y),(u,v))):
            a=span*.482
            b=width*.5
            pigment=ink(r.choice(('998c7c','8f8181','877b73','786f6e','978e7c','91877f')),ROCK)
            corners=[(-a,-b+.11),(-a+.19,-b),(a-.123,-b-.035),(a,-b+.086),
                     (a,b-.091),(a-.197,b),(-a+.151,b+.002),(-a,b-.126)]
            cap=[(i,j,0.) for i,j in corners]
            base=[(i*1.114,j*1.12,-.114) for i,j in corners]
            m.face(cap,pigment)
            for i,t in enumerate(cap):
                j=(i+1)%len(cap)
                m.face([base[i],base[j],cap[j],t],shade(pigment,.824))
                m.face([offset(base[i],z=-.55),offset(base[j],z=-.55),base[j],base[i]],WET)
            m.block((0.,0.,-.31),(span+.151,width-.162,.62),True)
    # Chinks below the walking line, visible through each narrow joint.
    for p,q in pairs(centers):
        mid=along(p,q,.5)
        m.ell(offset(mid,z=-.235),(.256,.561,.093),WET,1,.079,r)
    return centers


def landing(m):
    platform(m,48.91,50.586,202.015,204.112,SHALLOWS,SLAB,.882)
    platform(m,47.912,52.427,204.111,207.717,SHALLOWS,DECK,1.106)
    for a,b in pairs(steps(47.912,52.427,.161)):
        m.box(((a+b)/2,205.914,SHALLOWS-.012),(b-a-.007,3.606,.05),DECK)
    for p,q in [((47.978,204.171),(48.967,204.171)),((50.568,204.171),(52.351,204.171)),
                ((52.351,204.171),(52.351,207.647)),((52.351,207.647),(47.978,207.647))]:
        rail(m,(*p,SHALLOWS),(*q,SHALLOWS),thin=True)


def banks(w,raw,streets):
    m=Mesh()
    # The walking end points of each stair precede the first riser.
    gate=mouth(m,WEST,GATE,34.46,1.001)
    west=flight(m,(37.021,GATE,YARD),(34.46,GATE,WALK),8,2.002,'杵の音')
    foot=fan(m)
    path=stones(m)
    landing(m)
    quay=mouth(m,EAST,PORT,54.317,.894)
    east=flight(m,(50.582,PORT,SHALLOWS),(54.317,PORT,WALK),12,1.789,'蛍坂')
    w.put('seseragi/walk',m,'roads',bundle='seseragi',ao=5)
    plant(raw,'prop/bench',(35.184,203.819,YARD),0.,.899,'street',MILL)
    plant(raw,'prop/bench',(51.815,205.871,SHALLOWS+.014),-pi/2,.946,'street',SAND)
    # A named detour from either side. Route costs use the same stair penalty
    # as the two existing bank walks and include the rise of every tread.
    a,b=(min(range(len(streets['nodes'])),key=lambda i:dist(streets['nodes'][i],
          pt(u,FALL,WALK))) for u in BANKS)
    first=[streets['nodes'][a],(30.632,200.454,WALK),gate,(34.326,GATE,WALK+.023),*west[::-1],
           (37.732,GATE,YARD),(38.248,202.312,YARD)]
    second=[*foot,*path,(49.666,PORT,SHALLOWS),*east,(54.561,PORT,WALK+.023),quay,
            (58.343,202.259,WALK),streets['nodes'][b]]
    end=walk_nodes(streets,first+second,first=a,last=b)
    cross=len(first)+len(foot)+len(path)
    raw['seseragi']=dict(crossing=end,reach=[44.567,203.68,POOL],wheel=WHEEL)
    precinct(raw,streets,MILL,'mill','杵の音 水車小屋',HEEL,0,end[len(first)-1],5.3,
             ['看水车','水轮与二连杵',[[.549,-4.383,-.133],[.594,-3.496,-.133],
                [.585,-2.949,0],[.644,-2.313,0],[.739,-1.736,0]]],[.381,1.,.016])
    sand=(50.117,205.94,SHALLOWS+.014)
    precinct(raw,streets,SAND,'ford','蛍の河原',sand,0,end[cross],3.441,
             ['渡溪','飞石与萤火',[[-.458,-1.947,0],[-.506,-1.225,0],[-.979,-.24,0],
              [-1.343,.134,0]]],[-.997,.295,.024])
    w.view('tobiishi','蛍の河原 · 飞石',path[4],(39.037,207.545,10.883))
    w.view('hotaru','蛍の河原 · 纳凉台',(48.781,206.07,SHALLOWS+.018),(39.084,208.902,11.184))
    w.view('usu','杵の音 · 水车小屋',(36.111,205.583,STAGE+.003),(37.374,207.963,10.798))


def build(w,world,folder,streets,navigation):
    remove(world,navigation)
    water(w,world)
    banks(w,world,streets)
    from suisha import workshop
    workshop(w,world)
    from kawara import planting
    planting(w,world)

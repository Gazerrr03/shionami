"""潮見庭 • the upper glass quarter on the old windbell road.

Two lanes pass through the bank on either side of Nagi. One starts by the bus,
the other by the tearoom. They meet twice. The upper circuit reaches a communal
foot bath, the lower circuit stays level between the furnace and the garden.
"""
from headland import cape
from cliff import *

MIDDLE=30.52
UPPER=33.08
POND=('466766',GRASS)
SOUTH=304.51
NORTH=327.45
LOWER=-594.65
TOP=-584.61
YS=14.89
STAIR=23.375
DECK=('b98f61',PLANK)
LIMESTONE=('d4c3a9',ROCK)
FLOOR=('c0b4a2',DIRT)


def plant(world,key,p,yaw=0,scale=1.,layer='garden',zone='',actor=''):
    """Use the tree and street libraries without copying any existing mesh."""
    s=(scale,)*3 if isinstance(scale,(int,float)) else scale
    world['instances'].append([key,*rnd(p),round(yaw,6),*rnd(s),layer,zone,actor])
    world['stats']['instances']+=1
    world['stats']['triangles']+=world['meshes'][key][3]


def tree_in(world,kind,p,size=1.,angle=0.,stretch=1.,zone=''):
    for suffix,layer in (('','trees'),('/mid','medium'),('/far','treeFar')):
        plant(world,'tree/'+kind+suffix,p,angle,(size,size,size*stretch),layer,zone)


def road_stations():
    c=cape()
    limits=[]
    for l,s,d,h in c.sites:limits.extend((s-l.width*.5-1.24,s+l.width*.5+1.24))
    return exact_steps(0,c.L,1.135,limits)


def cut(world,folder,navigation):
    """Match the as-built kerb by coordinates, then open the planted bank only.

    The road, outside cliff, edge paint, bus lane and shop crossings keep their
    exact triangles and heights. No rebuild of the filming pass is required.
    """
    curve=cape()
    axis=road_stations()
    start=lambda station:min(range(len(axis)),key=lambda i:abs(axis[i]-station))
    openings=[axis[start(SOUTH)-3:start(SOUTH)+4],axis[start(NORTH)-3:start(NORTH)+5]]
    key='windroad/paving'
    name,off,total,count,box=world['meshes'][key]
    file=folder/(name+'.kz')
    v=np.memmap(file,mode='r',dtype=VERT,shape=(total,),offset=off)
    ix=np.memmap(file,mode='r+',dtype='<u4',shape=(count,3),offset=off+VERT.itemsize*total)
    first=v['p'][ix[:,0]]
    keep=np.ones(count,dtype=bool)
    nav=navigation[key]
    def match(s):
        high=.664+1.404*(.5+.5*sin(s/15.14))**.573
        return curve.pos(s,-4.197,high)
    for aperture in openings:
        for a,b in pairs(aperture):
            edge=curve.pos(a,-4.197,-.149)
            hits=np.flatnonzero(np.linalg.norm(first-edge,axis=1)<.0003)
            # Face, six coping faces, two slopes down to the soil and a skirt.
            assert len(hits)==2 and hits[1]==hits[0]+1,(a,hits)
            i=hits[0]
            assert dist(v['p'][ix[i,1]],match(a))<.0003 and dist(v['p'][ix[i,2]],match(b))<.0003
            assert dist(first[i+18],curve.pos(a,-19.,-.733))<.0003
            keep[i:i+20]=False
            wall,=[q for q in nav if q[0]==0 and dist(q[2:5],match(a))<.0004]
            nav.remove(wall)
    ix[:keep.sum()]=ix[keep]
    ix.flush()
    removed=count-int(keep.sum())
    world['meshes'][key][3]-=removed
    world['stats']['triangles']-=removed
    world['stats']['unique_triangles']-=removed
    # Remove the original shrubs, including LODs. Keep the planted stone
    # corners and the trees flanking the short passage on its seaward end.
    target=[]
    for rec in world['instances']:
        k,x,y,z,theta,sx,sy,sz,kind,zone,actor=rec
        in_park=(-587.<x<-563. and 3.<y<40.) or (-595.<x<-586. and 23.<y<39.)
        south=rotpt(vsub((x,y,z),curve.pos(SOUTH,-4.112)),pi/2-curve.angle(SOUTH))
        in_bank=(-.6<south[0]<16.91 and -3.69<south[1]<3.545) or (-609.06<x<-595 and 18.13<y<24.301)
        is_plant=not zone and k.startswith(('tree/','bush/','ivy/','copse/'))
        if is_plant and (in_bank or in_park):
            world['stats']['instances']-=1
            world['stats']['triangles']-=world['meshes'][k][3]
        else:target.append(rec)
    # Open a small sea window between the two old cedars from sitting height.
    for rec in target:
        if rec[0].startswith('tree/cypress') and -601.<rec[1]<-596 and 24.<rec[2]<38.:
            rec[5:8]=[min(q,u) for q,u in zip(rec[5:8],(.342,.342,.491))]
    world['instances']=target
    return openings


def threshold(m,aperture,src,yaw,x,left,right,z):
    """Fan the cut between the individual kerb chords and one level sill."""
    edge=[rotpt(vsub(cape().pos(q,-4.106,.004),src),-yaw) for q in aperture]
    # The ends of the apron die into walls at both sides of the upper flight.
    def end(t):return x,lerp(left,right,t),z-src[2]
    for i,(p,q) in enumerate(pairs(edge)):
        u,v=i/(len(edge)-1),(i+1)/(len(edge)-1)
        m.slab([p,end(u),end(v),q],1.03,('bdb6a7',TILE),BASALT,True,bottom=False)
    for j,e in enumerate([edge[0],edge[-1]]):
        g=end(j)
        m.beam(e,g,.042,.044,CINDER)
        # Return the bank along the cut, right to the soil under the hillside.
        s=aperture[0 if not j else -1]
        def local(d,h):return rotpt(vsub(cape().pos(s,d,h),src),-yaw)
        high=.664+1.404*(.5+.5*sin(s/15.14))**.573
        bank=[local(-4.197,high),local(-6.061,high-.141),local(-19.,-.733)]
        for a,b in pairs(bank):
            m.face([a,b,offset(b,z=-4.8),offset(a,z=-4.8)],STONEWALL)


def wing(m,a,b,low,other,h,side,stone=True):
    """Garden bed beside one of the landings. a and b follow the steps."""
    length=dist(a[:2],b[:2])
    assert length>.12
    with m.at(a,frame(a,b)):
        dz=b[2]-a[2]
        edge=[(0,0,0),(length,0,dz)]
        outer=[(length,side*other,dz),(0,side*low,0)]
        ring=edge+outer
        m.slab(ring if side>0 else ring[::-1],h,POND,STONEWALL,False,bottom=False)
        if stone:
            p,q=edge[::side]
            laid_stone(m,p,q,h,(a,b),tilt=.007,scale=.871)
        m.beam(*edge,.171,.107,COPING)


def south(w,world,aperture):
    c=cape()
    s=aperture[3]
    src=c.pos(s,-4.112,.003)
    yaw=c.angle(s)-pi/2
    level=src[2]+.028
    run=Mesh();pave=Mesh()
    def p(x,y,z):return x,y,z-src[2]
    def at(x,y,z):return rotpt(p(x,y,z),yaw,src)
    path=[rnd(c.pos(s,0,.001)),rnd(src),rnd(at(.865,0,level))]
    with run.at(src,yaw):
        threshold(run,aperture,src,yaw,1.,-1.245,1.245,level)
        # Flight 1 passes the old corner of the tearoom.
        path+=flight(run,p(1.,0,level),p(5.48,0,26.296),14,2.49,'南一')
        platform(run,5.48,7.1,-1.245,1.245,26.296-src[2])
        path.append(rnd(at(6.29,0,26.296)))
        path+=flight(run,p(7.1,0,26.296),p(11.3,0,28.494),13,2.49,'南二')
        platform(run,11.3,12.9,-1.245,1.245,28.494-src[2])
        path.append(rnd(at(12.1,0,28.494)))
        path+=flight(run,p(12.9,0,28.494),p(16.74,0,MIDDLE),12,2.49,'南三')
    with pave.at(src,yaw):
        for j in (-1,1):
            # Each cheek climbs in stages. Stone retaining faces rest against
            # the inner kerb. Their rough sides face the pedestrian.
            for k,(a,b,h0,h1) in enumerate(((.23,3.693,25.622,25.776),(3.693,7.1,26.866,26.866),
                    (7.1,10.,27.933,27.933),(10.,13.94,29.214,29.391),(13.94,16.74,30.624,30.696))):
                y=j*1.407
                u=p(a,y,h0)
                v=p(b,y,h1)
                wide=(1.86 if k<2 else 1.47) if j>0 else 2.68
                wing(pave,u,v,wide,wide,3.894,j)
                left=offset(u,y=wide*j)
                laid_stone(pave,*([left,u] if j>0 else [u,left]),2.74,('front',j,k),tilt=.02)
                if k in (0,1,3):
                    eaves_light(pave,offset(u,.353,.178*j,.051),.64 if k else .834)
                    w.light(at(a+.353,y+.178*j,h0+.661),'ffac56',54,.28)
                for i in range(3):
                    x=lerp(a+.663,b-.277,i*.5)
                    z=lerp(h0,h1,(x-a)/(b-a))
                    plant(world,'bush/%d'%((k*7+j*4+i)%16),at(x,y+j*.581,z-.11),x,.84+i*.19)
        tree_in(world,'somei',at(5.717,2.55,26.783),.674,1.278)
        tree_in(world,'aoba',at(7.914,-2.965,27.811),.83,.71)
        tree_in(world,'pine',at(12.176,2.51,29.166),.672,3.68)
        tree_in(world,'maple',at(14.91,-2.64,30.26),.588,1.71)
    w.put('shiomi/south',run,'roads',bundle='arcades',ao=5)
    w.put('shiomi/south-beds',pave,'craft',bundle='arcades',ao=6)
    join=[at(16.74,j*1.245,MIDDLE) for j in (-1,1)]
    return path,join


def north(w,world,aperture):
    c=cape()
    s=aperture[4]
    y=21.612
    src=c.pos(s,-4.112,.003)
    sill=-606.065
    grade=src[2]+.015
    middle=27.851
    run=Mesh();pave=Mesh()
    path=[rnd(c.pos(s,0,.001)),rnd(src),rnd((sill-.162,y,grade))]
    left,right=y-1.086,y+1.086
    with run.at(src):
        threshold(run,aperture,src,0,sill-src[0],left-src[1],right-src[1],grade)
    path+=flight(run,(sill,y,grade),(-601.97,y,middle),13,2.172,'北一')
    platform(run,-601.97,-599.93,left,STAIR+.872,middle)
    path+=[[-600.975,y,middle],[-600.975,STAIR,middle]]
    path+=flight(run,(-599.93,STAIR,middle),(LOWER,STAIR,MIDDLE),16,1.744,'北二')
    rail(run,(-601.87,right+.126,middle),(-601.87,STAIR+.821,middle),thin=True)
    for j in (-1,1):
        sign=y+j*1.261
        a=(sill-.067,sign,27.363)
        b=(-601.945,sign,28.153)
        wing(pave,a,b,1.825,1.253,4.73,j)
        hidden=offset(a,y=j*1.824)
        laid_stone(pave,*([hidden,a] if j>0 else [a,hidden]),2.718,('north',j),tilt=.046)
        for k in range(4):
            p=along(a,b,(k+.442)*.25)
            plant(world,'bush/%s'%((j*2+k*3)%16),offset(p,y=.56*j,z=-.163),k*2.4,1.317)
        eaves_light(pave,offset(a,x=.245,y=j*.153,z=.077),.672)
        w.light(offset(a,x=.245,y=j*.153,z=.758),'ffb054',59,.271)
        eaves_light(pave,offset(b,x=-.317,y=j*.153,z=.01),.717)
    tree_in(world,'somei',(-604.57,19.361,27.491),.846,1.722)
    tree_in(world,'lemon',(-604.395,23.695,27.594),.821,2.885)
    rail(run,(-601.976,left+.081,middle),(-600.038,left+.081,middle))
    rail(run,(-601.876,STAIR+.776,middle),(-599.945,STAIR+.776,middle))
    rail(run,(-600.025,left+.08,middle),(-600.025,STAIR-.935,middle),thin=True)
    # Seat beside, never through, the existing bus stop utility pole.
    original=c.pos(321.256,-3.617,.072)
    chair,=[r for r in world['instances'] if r[0]=='prop/bench' and dist(original,r[1:4])<.01]
    bench_leg=c.pos(325.327,-3.955,.131)
    chair[1:4]=rnd(bench_leg)
    chair[4]=round(c.angle(325.327)+pi,6)
    chair[5]=.827
    with run.at(bench_leg,chair[4]):
        run.box((0,0,-.146),(1.553,.544,.256),BASALT,top=COPING)
    w.put('shiomi/north',run,'roads',bundle='arcades',ao=5)
    w.put('shiomi/north-beds',pave,'craft',bundle='arcades',ao=6)
    return path

def terrace(w,world,join):
    low=Mesh()
    wall=Mesh()
    step=Mesh()
    z=MIDDLE
    a,b=join
    # Four level flagstone courts. The trapezium fits the *actual* rotated
    # last nosing. No easement projects onto the flight below.
    side=-579.421
    low.slab([a,(side,a[1],z),(side,b[1],z),b],9.55,FLOOR,STONEWALL,True,bottom=False)
    platform(low,b[0],side,b[1],YS,z,FLOOR)
    platform(low,-588.88,b[0],13.077,YS,z,FLOOR)
    platform(low,-592.476,-588.88,20.133,STAIR-.872,z,FLOOR)
    platform(low,side,-565.146,4.38,YS,z,FLOOR)
    platform(low,-588.88,-565.146,YS,STAIR-.872,z,FLOOR)
    platform(low,LOWER,-565.146,STAIR-.872,STAIR+.872,z,SLAB)
    platform(low,-593.434,-565.146,STAIR+.872,37.51,z,FLOOR)
    platform(low,TOP,-566.144,YS,36.31,UPPER,LIMESTONE,3.45)
    def parapet(x,y,u,v,h=z,style=BRANCH):
        rail(low,(x,y,h),(u,v,h),style)
    def cliff(x,y,u,v,h=z,fall=4.62):
        laid_stone(wall,(x,y,h),(u,v,h),fall,(x,y,h),tilt=.038)
        wall.beam((x,y,h-.091),(u,v,h-.091),.262,.17,COPING)
    # Each line follows the boundary counterclockwise as seen from above.
    cliff(side,4.38,-565.146,4.38,fall=4.087)
    cliff(side,a[1],side,4.38)
    cliff(b[0],13.077,b[0],b[1])
    cliff(-588.88,13.077,b[0],13.077)
    cliff(-588.88,20.133,-588.88,13.077)
    cliff(-592.476,20.133,-588.88,20.133)
    cliff(-592.476,STAIR-.872,-592.476,20.133)
    cliff(-593.434,37.51,-593.434,STAIR+.872)
    cliff(TOP,YS,-566.144,YS,UPPER,2.539)
    cliff(TOP,36.31,TOP,YS,UPPER,2.539)
    # The two passages lead to different gates of the same spring.
    west=flight(step,(-589.746,STAIR,z),(TOP,STAIR,UPPER),16,1.896,'西の湯')
    south=flight(step,(-577.,9.89,z),(-577.,YS,UPPER),16,2.124,'南の湯')
    for x,y,u,v in (
        (side+.09,4.488,-565.26,4.488),(side+.09,4.48,side+.09,a[1]),
        (side+.055,a[1]+.086,a[0]+.026,a[1]+.086),
        (b[0]+.104,b[1]+.054,b[0]+.104,13.169),
        (-588.778,13.169,b[0]+.104,13.169),
        (-588.778,13.169,-588.778,20.227),
        (-588.778,20.227,-592.374,20.227),
        (-592.374,20.227,-592.374,STAIR-.763),
        (-592.374,STAIR-.763,LOWER,STAIR-.763),
        (LOWER,STAIR+.764,-593.328,STAIR+.764),
        (-593.328,STAIR+.764,-593.328,37.412),
        (-593.328,37.412,-565.257,37.412),
        (-565.257,37.412,-565.257,4.483)):
        parapet(x,y,u,v)
    for x,y,u,v in (
        (TOP+.119,YS+.119,TOP+.119,STAIR-1.066),(TOP+.119,STAIR+1.066,TOP+.119,36.2),
        (TOP+.119,YS+.118,-578.145,YS+.118),(-575.841,YS+.118,-566.26,YS+.118),
        (TOP+.119,36.2,-566.26,36.2),(-566.26,36.2,-566.26,YS+.118)):
        parapet(x,y,u,v,UPPER,BLACKWOOD)
    for x,y,h in ((-592.85,24.782,z),(-591.935,20.628,z),(-588.271,13.644,z),(-593.862,23.962,z),
                  (-584.04,15.47,UPPER),(-584.04,21.802,UPPER),(-584.04,24.933,UPPER),(-584.04,35.593,UPPER),
                  (-578.822,15.376,UPPER),(-575.29,15.571,UPPER),(-578.884,5.029,z),(-578.511,9.732,z)):
        eaves_light(wall,(x,y,h),.82,pi/2)
        w.light((x,y,h+.708),'ffc772',64,.31)
    w.put('shiomi/terrace',low,'roads',bundle='arcades',ao=7)
    w.put('shiomi/courses',wall,'detail',bundle='arcades',ao=5)
    w.put('shiomi/spring-steps',step,'roads',bundle='arcades',ao=6)
    return south,west


def walk_nodes(streets,points,first=None,last=None):
    """Append to the pedestrian survey. Connect a loop at a pre-existing node."""
    nodes=streets['nodes']
    result=[]
    for j,p in enumerate(points):
        k=last if j==len(points)-1 else first if j==0 else None
        if k is None:
            k=len(nodes)
            nodes.append(rnd(p))
        elif dist(nodes[k],p)>.004:raise ValueError(('Open circuit',nodes[k],p))
        if result:
            prev=result[-1]
            a=nodes[prev]
            d=dist(a,p)
            assert d>.01,(a,p)
            streets['links'].append([prev,k,round(d,4),round(d/1.19+abs(p[2]-a[2])*2.75,4)])
        result.append(k)
    return result


def survey(w,world,streets,from_south,from_north,high_south,high_west):
    def mouth(path):
        idx=min(range(len(streets['nodes'])),key=lambda i:dist(streets['nodes'][i],path[0]))
        assert dist(streets['nodes'][idx],path[0])<1.94
        path.insert(0,streets['nodes'][idx])
        return idx
    z=MIDDLE
    h=UPPER
    # New links are slower than the parallel coastal path. The low-level ring
    # joins both streets and allows route-finding from the side of each building.
    i=mouth(from_south)
    j=mouth(from_north)
    s=from_south+[[-579.94,10.644,z],[-578.825,9.374,z],[-577.,8.655,z]]
    n=from_north+[[-593.215,STAIR,z],[-590.911,STAIR,z]]
    sa=walk_nodes(streets,s,first=i)
    na=walk_nodes(streets,n,first=j)
    lower=[s[-2],[-579.93,12.2,z],[-581.32,13.933,z],[-583.867,14.014,z],
           [-585.725,14.387,z],[-586.63,17.177,z],[-587.416,20.66,z],
           [-588.889,21.554,z],[-590.839,21.907,z],n[-1]]
    upper=[s[-1],*high_south,[-577.,16.26,h],[-580.72,16.331,h],[-582.764,16.467,h],
           [-582.682,20.42,h],[-582.798,STAIR,h],*high_west[::-1],n[-1]]
    ua=walk_nodes(streets,upper,first=sa[-1],last=na[-1])
    la=walk_nodes(streets,lower,first=sa[-2],last=na[-1])
    north_garden=[n[-1],[-591.284,25.64,z],[-591.278,28.854,z],[-591.247,32.356,z]]
    ga=walk_nodes(streets,north_garden,first=na[-1])
    world['shiomi']=dict(loop=[*sa,*ua[1:],*na[::-1][1:]],lower=la)
    return_index=dict(north=ga[2],south=sa[-1],upper=ua[-len(high_west)-2])
    assert streets['nodes'][return_index['upper']]==[-582.798,STAIR,h]
    w.view('harizaka','玻璃坂 · 南面的石阶',(-579.94,10.644,z+.011),(-597.801,.589,24.626))
    w.view('suzumidai','潮見庭 · 夕凉台',(-583.52,15.917,h+.023),(-601.965,-11.886,21.313))
    w.view('shionoyu','硝子の湯 · 山上的足汤',(-582.798,STAIR,h+.014),(-577.,24.534,h+1.411))

    return return_index


def precinct(world,streets,key,kind,name,p,yaw,idx,radius,walk_in,look):
    """The position, route and sightline are expressed in the same local frame."""
    assert key not in streets['sites']
    streets['sites'][key]=[idx,kind,name]
    world['precincts'].append(dict(id=key,kind=kind,name=name,center=rnd(p),
        front=streets['nodes'][idx],yaw=round(yaw,7),radius=radius,
        walkIn=walk_in,look=look))


def build(w,world,folder,streets,navigation):
    a,b=cut(world,folder,navigation)
    s,join=south(w,world,a)
    n=north(w,world,b)
    S,W=terrace(w,world,join)
    index=survey(w,world,streets,s,n,S,W)
    import yunoya
    yunoya.build(w,world)
    precinct(world,streets,yunoya.ID,'ashiyu','硝子の湯',yunoya.CENTER,yunoya.ANGLE,index['upper'],10.8,
        ['进门','临海足汤',[[1.82,-5.462,.016],[1.82,-4.448,.162],[1.82,-2.163,.162],[.921,-1.99,.162],
                            [-1.664,-1.965,.162],[-3.398,-1.97,.162]]],[-.239,-1.,-.327])
    w.view('akari','硝子の湯 · 彩玻璃',yunoya.at(1.516,-2.19,.182),yunoya.at(1.82,3.222,1.368))
    import nagi
    nagi.build(w,world)
    import hiyori
    hiyori.build(w,world)
    precinct(world,streets,hiyori.ID,'kobo','日和硝子工房',hiyori.CENTER,hiyori.ANGLE,index['south'],6.3,
        ['看吹制','吹竿与熔炉',[[.038,-4.183,.008],[.013,-3.332,.126],[-.018,-2.502,.126],
                        [.277,-1.753,.126],[.229,-1.393,.126]]],[-1.711,2.494,-.193])
    w.view('kobo','日和硝子 · 吹制工房',hiyori.at(.229,-1.393,.141),hiyori.at(-1.482,1.101,1.161))
    import suikin
    walk=suikin.build(w,world)
    precinct(world,streets,suikin.ID,'suikinkutsu','潮見庭・水琴窟',suikin.CENTER,0,index['north'],8.1,
        ['过桥','竹筒下的琴声',walk],[-.286,.998,-.593])
    from shakkei import build as patio
    patio(w,world)

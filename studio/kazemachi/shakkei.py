"""The route between the three public rooms and the planted edges below them.

All small things have repeatable signatures. A garden seen across the bay
retains its major contours. Pods, pollen, ivy and inscribed stones appear
only as the visitor gets close to a terrace.
"""
from nokiba import *
from shiomi import MIDDLE as Z, UPPER as H, YS, STAIR, TOP, plant, tree_in
from plants import GREEN,HYDRANGEA,FLOWERS,bloom
from headland import cape

# Winding walks have a low, scored lintel of stone at every change of grade.
PAVERS='c9bba5 b8ad9d cdc8bd b1afb1 978c85 9e998e b0a794 b2a88f c6b89e'.split()
STONEGREY=('807871',ROCK)
BLOSSOM='f9cad1 f9ecde f49ca8 ffe3d9'.split()
ORANGE='bf4c2b'
TARNISH=('78a38c',METAL)
EARTH=('76523d',DIRT)
OUTSIDE='site-shiomi-ashiyu'


def walk(m,anchors,level,width=1.13,rows=2,seed_id=0):
    """Chord-length fillets. Insets stop the masonry flaring at inside corners."""
    spine=LineString(anchors)
    r=rng('小径',seed_id)
    L=spine.length
    h=level+.017+.0011*seed_id
    def frame(s,d):
        p=spine.interpolate(clamp(s,0,L))
        a=spine.interpolate(clamp(s-.278,0,L))
        b=spine.interpolate(clamp(s+.278,0,L))
        theta=atan2(b.y-a.y,b.x-a.x)
        return (p.x-sin(theta)*d,p.y+cos(theta)*d,h)
    cuts=steps(-width*.5,width*.5,width/rows+.0001)
    for j,(a,b) in enumerate(pairs(cuts)):
        stones=steps(0.,L,.663)
        if not j%2 and len(stones)>2:
            stones=[0.,*[(i+k)*.5 for i,k in pairs(stones)],L]
        for i,(u,v) in enumerate(pairs(stones)):
            t=.025 if rows==1 else .012
            u+=t;v-=t
            left=a+.013;right=b-.014
            bevel=r.uniform(.024,.101)
            P=[frame(u,left+bevel),frame(u+bevel,left),frame(v-.044,left),frame(v,left+.032),
               frame(v,right-.039),frame(v-.041,right),frame(u+bevel*.76,right),frame(u,right-bevel)]
            tone=ink(r.choice(PAVERS),ROCK)
            # Mild colour variance within each worn surface. Do not write an
            # entire overlapping sidewalk where a spandrel flares out.
            if not Polygon([p[:2] for p in P]).is_valid:continue
            m.slab(P,.044,tone,shade(tone,.775),bottom=False)
            if rows==1 and i%4==0:
                x,y,z=frame((u+v)*.5,0)
                m.loop((x,y,z+.004),.089,.0052,GILT,14)
                for k in range(3):
                    a0=(k*2-2)*.022
                    m.line([(x+l*.012-.041,y+a0+.017*sin(l*.79),z+.007) for l in range(8)],.0036,GILT,4)
    for i in range(int(L*4.53)):
        x,y,z=frame(r.uniform(.0,L),width*.5*r.uniform(.686,1.047)*r.choice((-1,1)))
        petal(m,(x,y,z+.009),r.uniform(.017,.046),r.uniform(.018,.037),r.random()*tau,.043,r.choice(BLOSSOM),.12)


def gravel(m):
    # Spacing changes at the entrances. Wide, regular slabs by the baths,
    # singles in the lane, paired stones through the pouring garden.
    for i,(level,width,rows,path) in enumerate((
      (H,1.04,2,[(-582.693,15.348),(-582.738,20.669),(-582.701,29.553),(-582.714,33.446),
                 (-582.345,34.294),(-581.307,34.78),(-578.32,34.714),(-574.426,34.566),
                 (-570.738,34.633),(-569.2,34.714),(-568.182,34.213),(-567.72,33.104),
                 (-567.875,29.334),(-567.714,24.773),(-567.776,18.204),(-568.031,16.938),
                 (-569.536,16.391),(-576.479,16.233),(-580.104,16.274),(-582.556,16.243)]),
      (H,1.734,3,[(-577.,14.918),(-577.,17.431)]),
      (H,2.42,4,[(TOP+.014,STAIR),(-581.089,STAIR)]),
      (Z,.946,2,[(-590.66,23.893),(-591.169,25.05),(-591.245,28.91),(-590.915,30.18),(-591.038,32.182),
                 (-590.53,33.646),(-589.504,34.526),(-588.934,34.812)]),
      (Z,.95,2,[(-591.125,30.071),(-590.042,30.096)]),
      (Z,.866,1,[(-585.817,30.077),(-585.466,31.256),(-585.476,32.734),(-585.932,34.017),
                 (-586.81,34.841),(-588.074,35.056)]),
      (Z,1.28,2,[(LOWEST,STAIR),(-589.792,STAIR)]),
      (Z,1.081,2,[(-590.814,22.914),(-590.785,21.847),(-589.766,21.417),(-587.811,21.53),
                  (-586.674,20.147),(-586.49,17.186),(-586.285,15.758),(-585.398,14.279),
                  (-583.618,13.991),(-581.411,13.927),(-580.161,12.586),(-579.84,10.641),
                  (-579.078,9.466),(-578.268,8.745),(-577.061,8.623)]),
      (Z,1.57,3,[(-577.941,8.655),(-574.168,8.655)]),
      (Z,1.449,2,[(-577.,8.912),(-577.,9.849)]),
      (Z,.927,1,[(-575.436,8.461),(-575.026,6.992),(-574.999,5.841),(-574.477,5.234),
                 (-572.81,5.075),(-567.372,5.069),(-566.37,5.634),(-566.249,10.629),
                 (-566.472,12.587),(-567.797,13.48),(-572.13,13.437),(-574.883,13.598),
                 (-575.112,10.178),(-575.298,8.974)]),
    )):
        walk(m,path,level,width,rows,i)


LOWEST=-594.622


def boulder(m,plants,world,r,x,y,z,rx,ry,h,species=None,light=False):
    """Layer a moss seat, dry stone kerb, shrub canopy and smaller blooms."""
    m.ell((x,y,z-.029),(rx,ry,h),('598047',GRASS),2,.114,r)
    n=int(8+6*(rx+ry))
    for j in range(n):
        t=tau*j/n
        u=x+rx*.914*cos(t);v=y+ry*.899*sin(t)
        k=r.uniform(.086,.153)
        height=r.uniform(.061,h*.481)
        m.ell((u,v,z+.031),(k*1.462,k*1.193,height),ink(r.choice(LAVA),ROCK),0,.213,r)
    if species:
        key,size,stretch=species
        tree_in(world,key,(x,y,z+h-.135),size,r.random()*tau,stretch)
        m.block((x,y,z+h*.25),(.34,.34,.52))
    for j in range(int(1.87*(rx+ry))):
        t=tau*r.random()
        p=(x+.587*rx*cos(t),y+.594*ry*sin(t),z+h*.579)
        plant(world,'bush/'+str(r.randrange(16)),p,r.random()*tau,r.uniform(.716,1.175))
    for j in range(n*3):
        t=r.random()*tau
        v=r.uniform(.43,.879)
        p=(x+v*rx*cos(t),y+v*ry*sin(t),z+h*sqrt(1.-v*v)-.071)
        for k in range(4):
            a=r.uniform(0.,tau)
            petal(plants,p,r.uniform(.131,.276),.081,a,r.uniform(.406,.987),r.choice(GREEN))
        if j%3==0:
            q=offset(p,z=r.uniform(.166,.357))
            plants.rod(p,q,.0039,'82b85c',4)
            bloom(plants,q,r.uniform(.042,.073),r.choice(HYDRANGEA if light else FLOWERS),r)


def boundary(w,world,m,d):
    r=rng('みどり')
    # The very front remains low when seen over the steam of a foot bath.
    # Several independent pockets return along the timber walls.
    for i,(x,y,z,rx,ry,h,planting) in enumerate((
        (-583.899,18.842,H,.48,1.944,.263,None),
        (-583.932,27.177,H,.401,1.519,.223,None),
        (-583.93,30.777,H,.397,1.81,.279,None),
        (-583.664,34.145,H,.647,.893,.321,('maple',.648,1.526)),
        (-580.824,35.563,H,1.534,.393,.261,None),
        (-577.548,35.617,H,1.281,.388,.241,None),
        (-573.354,35.564,H,1.703,.493,.24,None),
        (-569.569,35.485,H,1.135,.518,.334,('lemon',.687,1.26)),
        (-566.856,33.632,H,.453,1.292,.279,None),
        (-566.948,29.432,H,.473,1.852,.392,('somei',.741,1.497)),
        (-566.843,25.159,H,.46,1.719,.316,None),
        (-566.872,20.746,H,.479,2.11,.311,('aoba',.846,1.178)),
        (-566.96,16.4,H,.587,.986,.281,None),
        (-570.331,15.496,H,1.621,.381,.31,None),
        (-573.822,15.573,H,1.255,.431,.271,None),
        (-581.271,15.501,H,1.468,.411,.26,None),
        (-585.395,18.332,Z,.553,2.039,.399,None),
        (-588.227,17.189,Z,.426,1.492,.264,('lemon',.622,1.383)),
        (-585.977,21.829,Z,1.111,.47,.302,None),
        (-571.314,14.285,Z,1.766,.411,.289,None),
        (-575.566,11.472,Z,.351,1.322,.248,None),
        (-578.559,6.223,Z,.587,.681,.311,('lemon',.833,1.024)),
        (-576.735,5.789,Z,.814,.683,.216,None),
        (-574.19,4.904,Z,.547,.246,.173,None),
        (-565.764,8.521,Z,.302,1.939,.287,None),
    )):
        boulder(m,d,world,r,x,y,z,rx,ry,h,planting,i%3!=1)
    for x,y,z,az in ((-583.926,32.978,H,pi/2),(-579.364,35.489,H,0),
                     (-583.752,20.983,H,pi/2),(-588.185,18.96,Z,pi/2)):
        plant(world,'prop/bench',(x,y,z+.018),az,.737,'street',OUTSIDE)
    # Two long abutments soften the downhill side of the retaining plinth.
    for j in range(17):
        x=-581.083+j*.922
        y=2.903-.504*sin(.661*j)
        z=26.311+.404*cos(j*.615)
        m.ell((x,y,z-2.652),(2.452,2.014,3.194),('698143',GRASS),1,.16,r)
        if j%4!=1:tree_in(world,r.choice(('cypress','pine','aoba')),(x,y,z-.194),r.uniform(.64,1.001),r.random()*tau)
        plant(world,'bush/'+str(r.randrange(16)),(x,y-.242,z+.06),r.random()*tau,2.612)
    for i in range(22):
        x=-564.215+.392*cos(i*1.172)
        y=4.716+i*1.644
        z=26.551+4.17*i/22
        m.ell((x,y,z-3.866),(2.647,2.782,4.416),('557341',GRASS),1,.187,r)
        if not i%2:tree_in(world,r.choice(('cypress','aoba','maple','keyaki')),(x,y,z-.141),r.uniform(.933,1.577),i)
        plant(world,'bush/'+str(r.randrange(16)),(x,y,z),r.random()*tau,2.743)
    for i in range(18):
        x=-592.368+i*1.56
        y=39.032+.86*cos(i*2.168)
        z=29.886+.3*sin(i*.76)
        m.ell((x,y,z-1.821),(2.693,2.766,2.218),('537835',GRASS),1,.176,r)
        if i%3!=1:tree_in(world,r.choice(('keyaki','aoba','pine','somei')),(x,y,z-.157),r.uniform(.622,1.18),i)
        plant(world,'bush/'+str(r.randrange(16)),(x,y,z),r.random()*tau,1.934)

def pergola(w,world,m,p,yaw,run,depth=1.291,shade='8e7360'):
    r=rng('小藤棚',p)
    with m.at(p,yaw):
        tint=ink(shade,PLANK)
        for f in (-1.,1.):
            for x in steps(-run*.5,run*.5,3.66):
                y=f*depth*.5
                post(m,(x,y,0),2.675,.105,tint)
                m.beam((x-.202*(1 if x>0 else -1),y,2.58),(x,y,2.141),.071,.093,TEAK)
            m.box((0,f*depth*.5,2.586),(run+.456,.156,.172),OLD)
        for i,u in enumerate(steps(-run*.5-.053,run*.5+.058,.364)):
            m.box((u,0,2.732),(.087,depth+.647,.107),tint)
        for j in (-1,0,1):
            m.box((0,j*.416,2.801),(run+.632,.054,.077),TEAK)
        for k,x in enumerate(steps(-run*.5,run*.5,1.072)):
            for j in (-1.,1.):
                plant(world,'flowers/fuji'+str(r.randrange(5)),m.pt((x,j*.618,2.863+r.uniform(-.025,.091))),
                      yaw+r.uniform(-.166,.166),(.961,.832,.718+(k%3)*.09),'garden')
        for x in (-run*.373,run*.373):
            lantern(m,(x,0,2.393),.154,('ffc873',LIGHT))
            m.post(x,0,2.572,.214,.012,COAL)
            w.light(m.pt((x,0,2.259)),'ffbc76',61,.4)


def path_sign(m,position,angle,destination,jobs,*,bg='205766',height=2.16):
    with m.at(position,angle):
        post(m,(0,0,0),height,.092,OLD)
        m.box((0,0,height),(.481,.327,.114),SUGI)
        m.box((0,0,height+.076),(.534,.373,.044),COPPER_ROOF)
        for j in (0.,pi):
            with m.at((0,0,0),j):
                m.box((0,-.103,height-.628),(.369,.11,1.205),OLD)
                m.box((0,-.168,height-.628),(.34,.033,1.168),GILT)
                print_at(m,(0,-.188,height-.628),.316,1.144,destination,HANA,bg,'brush',vert=True,lit=True)
                m.box((0,-.059,height-1.613),(.276,.084,.544),TEAK)
                print_at(m,(0,-.106,height-1.613),.254,.526,jobs,NAVY,'fae4bb','sign',vert=True,mode='bare')


def apron(w,world,m,d):
    for x,u,v,a,title,mark,ink0 in (
        (-607.964,23.863,26.004,-1.189,'硝子の湯','足湯','214263'),
        (-595.143,.351,23.769,-1.040,'玻璃坂','潮見庭','8e4224'),
        (-576.033,7.592,Z,-1.75,'日和硝子','工房','30496b'),
        (-592.797,27.808,Z,pi*.375,'水琴窟','静かに','246660'),
        (-583.908,25.778,H,-1.271,'硝子の湯','入場自由','a0372f'),
    ):
        path_sign(m,(x,u,v),a,title,mark,bg=ink0)
        w.light((x+.498*sin(a),u-.498*cos(a),v+1.846),'ffbf71',56,.43)
    # A low cradle above the drinking water tap and a towel basket.
    with d.at((-578.023,7.958,Z),pi):
        d.box((.0,.59,.266),(1.048,.432,.532),SUGI)
        d.box((.0,.59,.538),(1.141,.524,.084),HINOKI)
        d.box((.0,.378,.279),(1.138,.057,.301),TEAK)
        print_at(d,(.0,.344,.279),1.06,.268,'海まで五分',HANA,'734826','brush')
        for j in range(6):
            x=(j%3)*.129-.404
            d.rod((x,.442,.642+.106*(j//3)),(x,.731,.642+.106*(j//3)),.052,IVORY,10)
        for j in range(4):
            x=.156+(j%2)*.176
            u=.503+(j//2)*.173
            d.post(x,u,.582,.112,.066,('6696b2',LIME),12,.073)
            d.post(x,u,.692,.003,.059,'4d7594',12)
        d.block((0,.59,.287),(1.12,.496,.591))
    pergola(w,world,m,(-567.775,25.188,H),pi/2,8.012,1.282)
    pergola(w,world,m,(-586.795,18.627,Z),pi/2,3.717,2.172,'735047')
    # Trailing ivy is anchored in stone and carries well beyond the upper frame.
    r=rng('崖')
    for j in range(27):
        y=YS+j*.797
        if abs(y-STAIR)<1.329:continue
        plant(world,'ivy/'+str(j%6),(TOP-.146,y,H-.022),-pi/2,r.uniform(.716,1.239),'petals')
    for j in range(13):
        x=-584.01+1.38*j
        if abs(x+577.)<1.521:continue
        plant(world,'ivy/'+str(j%6),(x,YS-.149,H-.059),0,r.uniform(.971,1.518),'petals')
    for j in range(20):
        x=-579.31+.694*j
        plant(world,'ivy/'+str(j%6),(x,4.237,Z-.005),0,r.uniform(1.149,2.282),'garden')
    for j in range(17):
        y=13.44+j*.78
        if y>19.86:break
        plant(world,'ivy/'+str(j%6),(-588.993,y,Z-.031),-pi/2,r.uniform(1.03,1.988),'garden')
    # Broad, square stone casings at the ends of two steep walls.
    for x,y,h in ((-575.472,9.872,Z),(-578.689,13.599,Z)):
        plant(world,'pot/'+str(r.randrange(16)),(x,y,h+.006),r.random()*tau,1.085,'props')


def build(w,world):
    m=Mesh();d=Mesh();p=Mesh()
    gravel(p)
    boundary(w,world,m,d)
    apron(w,world,m,d)
    w.put('shiomi/rill',p,'detail',bundle='arcades')
    w.put('shiomi/edge',m,'craft',bundle='arcades',ao=6)
    w.put('shiomi/near',d,'detail',bundle='arcades')

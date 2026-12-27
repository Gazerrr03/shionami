"""Orchard-facing gate, pond, shrine-free stroll garden and service court."""
from tachibana_house import *
from math import dist, floor

ROCKS=['686870','727779','646871','83817c','88888e','7a7779']
MOSSY=['56733e','80a147','5c8548','8eae5b','67934a','517a42']
BORDER=('a5a098',STONE)
NIGHT=('38455a',SLATE)
RUST=('ac4730',PLANK)


def fence(t,a,b):
    m,d=t.edge,t.ornament
    length=dist(a,b);angle=frame(a,b)
    with m.at((*a,0),angle),d.at((*a,0),angle):
        n=ceil(length/2.086)
        w=length/n
        m.box((length/2,0,.909),(length,.241,1.864),M,False)
        m.box((length/2,0,.218),(length,.348,.499),('848181',BRICK))
        for z,l,h,mat in [(.497,.324,.087,C),(1.724,.32,.135,C),(1.864,.46,.094,D),(2.014,.162,.126,NIGHT)]:
            m.box((length/2,0,z),(length,l,h),mat)
        for s in [-1,1]:
            m.beam((0,s*.241,1.883),(length,s*.241,1.883),.093,.1,NIGHT)
            m.slab([(0,0,2.025),(0,.299*s,1.909),(length,.299*s,1.909),(length,0,2.025)][::(-s)],.073,TILECAP)
        for i in range(n+1):
            m.box((w*i,0,1.141),(.103,.288,1.444),C)
            if i==n:continue
            for j in range(9):
                x=i*w+(j+.5)*w/9
                for s in [-1,1]:
                    d.rod((x,0,2.034),(x,.302*s,1.911),.031,('51607a',SLATE),5,.047,False)
        for j in range(n*3):
            d.box((length*(j+.5)/(n*3),0,.237),(w/3-.011,.357,.406),shade(BORDER,1.-(j%4)*.07))


def gate(t):
    m=t.edge; d=t.ornament
    for a,b in [((-27,-15.31),(-10.71,-15.31)),((-7.49,-15.31),(27,-15.31)),
                ((-27,-15.31),(-27,15.89)),((27,-15.31),(27,15.89)),((-27,15.89),(27,15.89))]:
        fence(t,a,b)
    # Tile-capped gate with open double leaves and a split indigo valance.
    x=-9.1
    y=-15.31
    with m.at((x,y,0)),d.at((x,y,0)):
        irimoya(m,d,8.823,4.593,3.197,1.565,1.163,TILECAP,C,.202)
        for s in (-1,1):
            for u,v in [(1.631,0),(1.631,1.221),(3.441,0)]:
                m.box((s*u,v,1.476),(.276,.27,2.952),C,False)
                m.box((s*u,v,.241),(.442,.454,.51),STONEBASE)
                for z in [.513,.672,2.453]:d.box((s*u,v,z),(.312,.312,.097),BLACK)
                bracket(d,(s*u,v,2.812),.156)
            m.box((s*1.631,.528,2.612),(.267,4.13,.279),C)
            m.box((s*2.538,0,2.277),(1.615,.267,1.107),TEAK)
            lattice(d,s*2.53,-.175,1.859,1.569,.68,pane=D,kick=0,cols=12,rows=2)
            # Historic heavy gate leaves latch against the interior cheeks.
            with m.at((1.467*s,.142,0),-s*.114):
                m.box((0,.731,1.288),(.124,1.433,2.347),TEAK,False)
                for j in range(9):
                    m.box((-.074*s,.083+j*.16,1.288),(.042,.14,2.324),shade(TEAK,.81+.044*(j%4)))
                for z in (.261,.774,1.878,2.304):
                    m.box((-.099*s,.731,z),(.086,1.421,.136),C)
                    for i in range(6):m.ell((-.146*s,.143+i*.232,z),(.021,.027,.027),GOLD,0)
                m.loop((-.146*s,1.283,1.148),.128,.017,BLACK,14,'x',5)
            d.post(s*2.389,-.995,2.834,.372,.016,BLACK)
            andon(d,(s*2.389,-.995,2.531),1.425)
            t.light((x+s*2.389,y-1.295,2.44),44)
        m.box((0,0,2.684),(7.62,.372,.323),D)
        m.box((0,-.12,2.948),(7.655,.312,.161),RED)
        m.box((0,-.238,2.478),(3.54,.18,.112),TEAK)
        m.box((0,-.34,2.853),(1.018,.086,.784),C)
        m.box((0,-.384,2.853),(.864,.036,.682),BLUE)
        crest(d,(0,-.407,2.853),.261)
        for i in range(4):
            u=(i-1.5)*.694
            d.box((u,-.245,2.263),(.676,.026,.449),BLUE)
            d.box((u,-.26,2.077),(.664,.007,.013),GOLD)
            crest(d,(u,-.263,2.277),.129,BONE)
        for j in range(20):
            u=(j-9.5)*.36
            d.box((u,0,3.12),(.074,4.091,.119),C)
    # A letter box and brass flower on a cedar street post.
    for x,y0 in [(-11.473,-16.011),(-6.785,-16.019)]:
        m.box((x,y0,.697),(.23,.23,1.397),C,False)
        m.box((x,y0,.149),(.421,.39,.336),STONEBASE)
        d.box((x,y0,1.455),(.327,.35,.091),NIGHT)
    d.box((-11.473,-16.198,1.12),(.672,.305,.426),('8b3c30',METAL))
    d.box((-11.473,-16.213,1.37),(.717,.42,.052),D)
    d.box((-11.473,-16.352,1.211),(.508,.026,.043),BLACK)
    d.box((-11.473,-16.352,1.041),(.218,.028,.071),GOLD)
    d.box((-6.785,-16.185,1.086),(.344,.06,.511),BLUE)
    crest(d,(-6.785,-16.218,1.086),.121)


def path(t,pts,width=1.46):
    # Bisect each bend. A common cut through pavers and coping keeps the
    # stone joints continuous even where the approach swings into the porch.
    from math import tan
    m=t.path
    turns=[frame(a,b) for a,b in pairs(pts)]
    miters=[0]+[tan((b-a)/2) for a,b in pairs(turns)]+[0]
    for n,(a,b) in enumerate(pairs(pts)):
        w=dist(a,b)
        with m.at((*a,0),turns[n]):
            def strip(u,v,left,right,z,thick,mat,nav=None):
                def point(k,y):
                    return (lerp(miters[n]*y,w-miters[n+1]*y,k),y,z)
                ring=[point(u,left),point(v,left),point(v,right),point(u,right)]
                m.slab(ring,thick,mat,nav=nav)
            strip(0,1,-width/2-.073,width/2+.073,.025,.084,('948d81',DIRT),True)
            count=ceil(w/.762)
            for k in range(count):
                for j in range(3):
                    y=(j-1)*width/3
                    strip((k+.009)/count,(k+.991)/count,y-width/6+.006,y+width/6-.006,
                          .045+t.r.uniform(-.002,.002),.034,
                          (t.r.choice(['b6b2a3','c5bfae','c9c2b5','cfc9bc','beb9ab','c6c2bb']),STONE))
            for s in [-1,1]:
                y=(width*.5+.061)*s
                strip(0,1,y-.053,y+.053,.039,.056,BORDER)


def flat(m,x,y,z,w,h,c,r):
    ring=[(x+u*.5*w*r.uniform(.926,1.073),y+v*.5*h*r.uniform(.941,1.054),z) for u,v in circle(8,.183)]
    m.slab(ring,.106,(c,STONE),STONEBASE)


def roji(t,pts,wd=.858):
    m=t.path
    r=t.r
    for a,b in pairs(pts):
        length=dist(a,b)
        for n in range(ceil(length/.758)):
            x,y=along(a,b,n/ceil(length/.758))
            with m.at((x,y,0),frame(a,b)):
                flat(m,0,r.uniform(-.084,.084),r.uniform(.029,.056),r.uniform(.588,.705),wd*r.uniform(.82,1.166),
                     r.choice(['b5b4a6','a5a4a1','878685','c6bbb0']),r)


def boulder(t,x,y,r,h=None,moss=True,solid=True,z=.015):
    m=t.rocks
    g=t.r
    h=r*.71 if h is None else h
    c=g.choice(ROCKS)
    with m.at((x,y,z),g.random()*tau):
        m.ell((0,0,h*.228),(r,r*.719,h*.729),(c,ROCK),1,.144,g)
        if moss:
            m.ell((-.123*r,.112*r,h*.814),(r*.583,r*.544,h*.223),(g.choice(MOSSY),GRASS),1,.157,g)
        if solid:m.block((0,0,h*.431),(r*1.533,r*1.071,h*1.14))


def lantern(t,x,y,s=1,yaw=0):
    m=t.rocks
    with m.at((x,y,0),yaw):
        m.post(0,0,-.03,.183*s,.479*s,STONEBASE,8,.388*s)
        m.post(0,0,.138*s,.156*s,.281*s,BORDER,8,.157*s)
        m.post(0,0,.287*s,.633*s,.133*s,STONEBASE,8,.153*s)
        m.post(0,0,.914*s,.116*s,.19*s,BORDER,7,.36*s)
        m.box((0,0,1.065*s),(.654*s,.653*s,.106*s),STONEBASE)
        m.box((0,0,1.337*s),(.423*s,.421*s,.48*s),LIGHTP)
        for u in (-1,1):
            for v in (-1,1):m.box((.208*s*u,.207*s*v,1.336*s),(.085*s,.088*s,.477*s),STONEBASE)
            for k in (-1,0,1):
                m.box((k*.078*s,.222*u*s,1.334*s),(.015,.014,.42*s),D)
        m.post(0,0,1.569*s,.074*s,.556*s,STONEBASE,6,.58*s)
        m.post(0,0,1.641*s,.216*s,.578*s,BORDER,6,.147*s)
        m.post(0,0,1.852*s,.076*s,.149*s,STONEBASE,8)
        m.ell((0,0,2.03*s),(.112*s,.112*s,.141*s),BORDER,1)
        m.block((0,0,.815*s),(.563*s,.563*s,1.86*s))
    t.light((x,y-.337*s,1.298*s),25*s)


def yatsuhashi(t):
    """A shallow cambered cedar crossing. Deck and nav use the same profile."""
    m=t.bridge
    x=10.9
    def level(y):return .116+.611*(1-((y+6.2)/5.46)**2)
    def v(u,y,z=0):return x+u,y,level(y)+z
    pts=steps(-11.66,-.74,.235)
    for i,(a,b) in enumerate(pairs(pts)):
        m.slab([v(-1.036,a),v(1.036,a),v(1.036,b),v(-1.036,b)],.139,shade(TEAK,1.0-.036*(i%3)),C,True)
        m.beam(v(-1,a+.003,.003),v(1,a+.003,.003),.008,.008,C)
        for sign in [-1,1]:
            m.beam(v(1.001*sign,a,-.127),v(1.001*sign,b,-.127),.123,.219,RUST)
    for sign in [-1,1]:
        pts=steps(-11.66,-.74,1.42)
        for i,u in enumerate(pts):
            m.box(v(.931*sign,u,.394),(.115,.121,1.022),RUST)
            m.box(v(.931*sign,u,.912),(.151,.157,.077),BLACK)
            if i in [0,len(pts)-1]:
                m.ell(v(.931*sign,u,1.059),(.097,.101,.149),GOLD,1)
                m.post(x+.931*sign,u,level(u)+1.162,.136,.054,BLACK,7,.016)
        for a,b in pairs(pts):
            for k in [.177,.61,.818]:
                m.beam(v(.931*sign,a,k),v(.931*sign,b,k),.108 if k>.8 else .062,.083,BLACK if k>.8 else RUST)
            m.block((x+.961*sign,(a+b)/2,.742),(.11,b-a,1.841))
            for f in [.25,.5,.75]:
                u=lerp(a,b,f)
                m.box(v(.93*sign,u,.39),(.048,.053,.441),RUST)


def pond(t):
    m=t.part('water','water')
    d=t.ornament
    r=t.r
    def shore(x,s):
        k=(x-6.557)/8.95
        return -6.204+.512*sin(.478*x)+s*(4.713+.371*sin(k*6.41+s*.624)+.397*cos(1.54*x))*sqrt(max(0,1-k*k))
    # Bridge opening has no invisible barrier under the deck.
    cuts=sorted(set(steps(-2.393,15.507,.37)+[9.984,11.816]))
    for a,b in pairs(cuts):
        ring=[(x,shore(x,s),.112) for x,s in [(a,-1),(b,-1),(b,1),(a,1)]]
        tone=('276d66',WATER)
        m.slab(ring,.14,tone,STONEBASE)
        if a>=11.815 or b<=9.985:m.surface(ring,-.08,0)
    for side in (-1,1):
        for x in steps(-2.387,15.505,.476):
            if abs(x-10.9)<1.221:continue
            y=shore(x,side)
            z=r.uniform(.234,.55)
            boulder(t,x,y,z,r.uniform(.161,.398),r.random()<.49,True,.047)
            if r.random()>.57:
                boulder(t,x+.155,y+side*.351,z*r.uniform(.551,.881),r.uniform(.106,.318),True)
    for x,y,radius,H in [(.141,-4.07,.834,.726),(.753,-4.452,.614,.391),(13.734,-7.85,1.07,1.01),(13.3,-7.218,.697,.61),
                          (4.794,-10.22,1.074,.867),(5.836,-10.329,.76,.664),(-1.032,-7.385,.926,1.093)]:
        boulder(t,x,y,radius,H)
    for x,y in [(.913,-4.956),(2.863,-8.893),(12.831,-5.631),(5.346,-3.17),(7.453,-8.834)]:
        for i in range(11):
            a,b=x+r.uniform(-.596,.68),y+r.uniform(-.462,.536)
            d.post(a,b,.114+i*.00052,.008,r.uniform(.093,.191),r.choice(['4c905d','78a94b','93b858']),10)
            if i%6==2:
                for u,v in circle(7):d.ell((a+u*.037,b+v*.037,.156),(.034,.034,.069),('ffcfdf',BRUSH),0)
                d.ell((a,b,.207),(.028,.028,.058),'fac55a',0)
    swimming(t)
    yatsuhashi(t)

def garden_tree(t,x,y,kind,scale=1,angle=0):
    for suffix,layer in [('', 'trees'),('/mid','medium'),('/far','treeFar')]:
        t.place('tree/'+kind+suffix,(x,y,-.014),angle,scale,layer)
    # As on the street, the linked trunk carries its own collision ring.


def niwaki(t,x,y,s,angle):
    """A trained pine in uneven tiers; pull long lower branches over water."""
    m=t.rocks;d=t.ornament
    r=t.r
    with m.at((x,y,0),angle),d.at((x,y,0),angle):
        # Lift the trained layers and their branch sockets together above
        # the garden walk. The first section grows straight from the roots.
        lift=max(0.,2.585-1.043*s)
        def p(x,y,z):return (x*s,y*s,z*s+(lift if z>0 else 0))
        spine=[p(*pt) for pt in [(0,0,-.116),(-.065,0,.693),(.209,-.1,1.357),(.59,0,1.79),(.365,.106,2.63),(.767,.068,3.446),(.51,.11,4.371)]]
        for i,(a,b) in enumerate(pairs(spine)):
            m.rod(a,b,(.206-.022*i)*s,('5e4436',BOARD),9,(.185-.022*i)*s)
        for i,(h,u,v,z,w) in enumerate([(1,-1.25,.22,1.459,.786),(2,2.44,.059,1.819,1.02),(3,1.253,-1.072,2.334,.788),
                (4,-.858,-.339,2.61,1.062),(4,.265,.923,2.893,.701),(5,1.65,.173,3.402,.899),(5,-.418,.116,3.701,.864),(6,.552,.07,4.404,.973)]):
            tip=p(u,v,z)
            mid=along(spine[h],tip,.681)
            mid=mid[0],mid[1],mid[2]-.189*s
            m.rod(spine[h],mid,.082*s,('624333',BOARD),7,.061*s)
            m.rod(mid,tip,.064*s,('624333',BOARD),6,.035*s)
            for j in range(10):
                a,b,c=r.uniform(-.57,.57)*w,r.uniform(-.583,.583)*w,r.uniform(.023,.327)
                center=p(u+a,v+b,z+c-(a*a+b*b)*.26)
                tone=ink(r.choice(['225541','276047','35754a','386c49','457c48']),LEAF)
                m.ell(center,(w*s*.56,w*s*.49,s*.284),tone,1,.186,r)
                for k in range(7):
                    delta=(r.uniform(-.49,.507)*w*s,r.uniform(-.47,.469)*w*s,r.uniform(.136,.237)*s)
                    d.ell(vadd(center,delta),(.19*s,.166*s,.096*s),ink(r.choice(['4a854c','709549','548a4d','376744']),LEAF),0,.151,r)
        m.block((0,0,s*.734),(.512*s,.434*s,1.511*s))


def cluster(t,x,y,w,h,n=6):
    r=t.r
    for i in range(n):
        theta=i*2.4
        radius=sqrt(i/n)
        a,b=w*cos(theta)*radius,h*sin(theta)*radius
        scale=r.uniform(.544,1.035)
        t.place('bush/'+str(r.choice([3,6,8,10,12,14])),(x+a,y+b,-.021),r.random()*tau,scale)
        if i%3==0:boulder(t,x+a+.249,y+b+.048,r.uniform(.292,.62),r.uniform(.188,.444),True,False)


def trellis(t):
    m=t.rocks
    # Lavender is kept to one shaded walk east of the bridge.
    for y in [-9.99,-7.607,-5.225,-2.842,-.46]:
        for x in [18.632,21.40]:
            m.box((x,y,1.57),(.181,.181,3.17),C,False)
            m.box((x,y,.136),(.273,.273,.294),BORDER)
            m.box((x,y,3),(.425,.331,.157),TEAK)
        m.box((20.02,y,3.12),(3.993,.129,.151),C)
    for x in steps(18.256,21.804,.576):
        m.box((x,-5.224,3.253),(.071,10.356,.123),TEAK)
    for j,y in enumerate(steps(-9.739,-.566,1.118)):
        for i,x in enumerate([18.867,20.02,21.203]):
            if i==1 and j%2:continue
            t.place('flowers/fuji'+str((i+2*j)%5),(x,y,3.341),t.r.uniform(-.31,.31),t.r.uniform(.798,1.01))
    for y in [-7.6,-2.84]:
        andon(m,(21.409,y,1.299))
        t.light((21.024,y,1.512),18)
    t.place('prop/bench',(22.815,-5.856,0),-pi/2,1.297,'street')
    # Stone basin beneath an angled kakei, off the gallery.
    x,y=14.012,4.247
    with m.at((x,y,0)):
        m.post(0,0,-.016,.633,.491,('797a74',ROCK),12,.62)
        m.post(0,0,.623,.018,.461,('669aa1',WATER),14)
        m.loop((0,0,.639),.521,.057,BORDER,15)
        m.block((0,0,.342),(1,1,.762))
        m.post(0,.792,0,1.161,.075,('92884b',PLANK))
        m.rod((0,1,1.105),(0,.192,.935),.069,('b89c58',PLANK))
        m.post(0,.2,.636,.283,.009,'c0edff',6)
        m.beam((-.522,-.316,.724),(.516,-.316,.724),.079,.021,PINE)
        m.beam((-.522,-.154,.724),(.516,-.154,.724),.079,.021,PINE)
        m.rod((-.22,.118,.736),(.405,-.666,.736),.021,TEAK)
        m.post(-.22,.118,.731,.118,.078,PINE,10)


GARDEN_PATHS = (
    (path, [(-9.1,-19.08),(-9.1,-10.4),(-8.19,-7.36),(-8.19,-1.887)], 2.316),
    (path, [(-15.532,-1.812),(-12.618,-1.812),(-10.357,-4.671),(-9.28,-4.671)], 1.381),
    (path, [(20.024,-11.54),(20.024,2.854)], 1.44),
    (roji, [(-8.19,-10.544),(-5.719,-11.876),(-1.446,-12.109),(3.24,-12.543),(7.463,-13.139),(10.9,-12.346),(10.9,-11.57)], 1.216),
    (roji, [(10.9,-12.433),(14.32,-12.891),(17.5,-12.077),(19.907,-11.367)], 1.021),
    (roji, [(-4.55,.952),(-4.402,-3.471),(-5.434,-5.814),(-4.779,-9.145),(-4.316,-12.1)], .858),
    (roji, [(-4.513,.291),(-1.244,-.394),(1.416,.208),(4.542,.617),(7.151,-.122),(10.815,.227),(11.93,.736),(13.28,.097),(17.74,.922),(20.02,2.311)], .858),
    (roji, [(-13.957,-1.907),(-14.824,1.311),(-14.45,4.334),(-16.987,6.173),(-20.874,6.797)], .858),
    (roji, [(-14.52,-4.117),(-14.306,-8.672),(-17.897,-10.121),(-22.517,-10.499)], .858),
)


def landscape(t):
    t.ornament=t.part('details')
    t.path=t.part('roji','landmark')
    t.bridge=t.part('bridge','landmark')
    t.rocks=t.part('stones','craft')
    gate(t)
    pond(t)
    trellis(t)
    m=t.path
    # Packed granite forecourt with a jointed path up to the threshold.
    m.box((-9.166,-7.113,-.048),(12.316,11.168,.117),('cabb9e',DIRT),True)
    for lay, points, width in GARDEN_PATHS:
        lay(t,points,width)
    # Japanese pines and a little citrus orchard around the kitchen garden.
    for a in [(-2.41,-8.636,1.06,.326),(13.772,-6.118,.884,pi*1.21),(-13.679,-8.113,.872,-.319),
              (24.421,1.043,.81,2.574),(7.41,-11.713,.657,1.147)]:
        niwaki(t,*a)
    for x,y,kind,s in [
        (-15.11,-12.525,'somei',1.026),(-1.70,-13.759,'pine',.964),(3.971,-13.574,'maple',1.124),
        (14.944,-10.892,'sakura',1.252),(23.229,-12.844,'pine',1.088),(-21.61,-12.822,'maple',.916),
        (-24.467,-10.351,'aoba',.926),(-25.215,6,'sakura',.94),(-15.78,10.953,'lemon',.909),
        (-15.715,13.757,'lemon',.838),(-18.3,14.723,'lemon',.772),(25.537,-7.334,'aoba',.877),
        (24.506,11.845,'pine',.957),(15.38,12.75,'maple',.783),(14.957,2.876,'maple',.822),
        (-2.941,-2.921,'maple',.815),(-4.183,-17.468,'sakura',.926),(-14.003,-17.532,'pine',.797),
        (6.683,-17.809,'somei',.953),(18.335,-17.941,'keyaki',.945)]:
        garden_tree(t,x,y,kind,s,t.r.random()*tau)
    for i in range(9):
        garden_tree(t,-12.16+i*2.983,14.73,'cypress' if i%3 else 'aoba',.528 if i%3 else .601,i*.778)
    for item in [(-2.34,-9.062,1.927,1.072,11),(-1.13,-3.73,1.941,1.567,9),(4.05,-10.861,2.607,.624,10),
                 (8.373,-11.14,1.04,.816,6),(14.66,-9.493,2.462,1.715,16),(16.227,-4.876,1.206,2.758,12),
                 (8.247,-1.845,1.426,.472,6),(1.106,-2.104,1.333,.632,6),(-13.286,-7.797,1.436,1.961,13),
                 (-14.442,-12.215,2.736,1.304,11),(-4.821,-13.946,1.663,.764,8),(-12.797,-16.673,1.931,.558,9),
                 (-4.365,-16.747,1.618,.715,8),(23.648,-9.402,1.426,1.473,8),(23.816,-2.925,1.131,1.715,8),
                 (15.572,4.379,.727,1.484,6),(-16.267,6.513,1.144,1.557,9),(-23.78,-12.22,2.08,.942,7),
                 (-13.332,-.667,1.451,.691,6),(24.79,7.929,.59,2.658,6),(16.041,-14.343,7.387,.587,12)]:
        cluster(t,*item)
    for i in range(49):
        x=-26.02+i*1.071
        if abs(x+9.1)<2.79:continue
        t.place('bush/'+str(i%16),(x,-16.009+t.r.uniform(-.213,.18),-.02),i*.91,t.r.uniform(.692,.985))
    for x,y,s in [(-3.246,-3.555,.971),(-11.49,-10.451,.892),(1.162,-9.685,.846),(6.985,-2.097,.743),
                  (12.56,-10.433,.965),(17.693,-1.378,1.01),(-13.11,5.414,.865),(4.562,-14.011,1.04)]:
        lantern(t,x,y,s,t.r.uniform(-.577,.566))
    for a in [(-11.343,-1.512),(-10.995,-2.112),(-5.176,-2.637),(-4.72,-2.229),
              (16.986,2.947),(17.777,2.987),(-15.694,-4.985),(-15.725,-5.719),(-23.673,7.372)]:
        t.place('pot/'+str(t.r.randrange(16)),(*a,.017),t.r.random()*tau,t.r.uniform(.876,1.066))
    shade_and_scent(t)
    t.rocks.block((-13.829,-14.1,.495),(1.63,.417,1.025))
    t.place('prop/bike1',(-13.829,-14.1,0),.111,1,'street')
    t.view('mon','猫之细道 · 院门',(-6.111,-22.163,0),(-9.1,-15.31,2.009))
    t.view('omote','前庭',(-7.375,-12.94,.012),(-6.288,.671,2.521))
    t.view('nishiki','回望母屋',(3.214,-12.48,.014),(1.33,5.113,2.414))
    t.view('taiko','朱桥',(10.9,-6.213,.727),(1.241,2.244,2.38))
    t.view('fujiya','东园藤廊',(20.395,-8.971,.03),(19.533,2.581,2.154))
    t.view('marumado','月窗',(17.515,6.674,F),(17.281,4.876,1.61))
    t.view('roji','玄关外的飞石',(-4.716,-9.889,.012),(-9.287,-.926,2.195))

def swimming(t):
    from aquatic import orbit
    from motion import timeline, mount
    # Follow the swim paths used by the town aquarium, scaled to the
    # shallow ornamental pond. The wake sits at the opaque water surface.
    for i,(body,patch) in enumerate([('f69543','f7dfa3'),('ffe9cf','ce4f30'),('c65137','262736')]):
        d=Mesh()
        d.ell((0,0,0),(.245,.075,.031),body,2)
        for s in (-1,1):
            d.ell((.112,s*.016,.025),(.066,.043,.012),patch,1)
            d.ell((-.044,-.01,.026),(.055,.044,.012),patch,1)
            d.face([(-.142,0,.009),(-.332,s*.093,.011),(-.304,0,.013)],body)
            d.ell((.031,s*.071,.003),(.065,.034,.009),body,0)
            d.ell((.187,s*.035,.016),(.011,.011,.008),BLACK,0)
            d.rod((.187,.061*s,.002),(-.1,.131*s,.003),.003,'9cc7b9',4,.001)
        t.w.add('tachibana/nishiki'+str(i),d,'craft')
    for i,(x,y,dx,dy,rate,hand) in enumerate(((4.27,-6.162,2.681,1.247,.353,1),
                                                (6.361,-6.37,2.787,2.348,.302,-1),
                                                (8.12,-5.799,1.444,1.85,.431,1))):
        route='tachibana-koi'+str(i)
        period=orbit(t,route,(x,y,.114),dx,dy,.003,rate,i*.764,hand)
        for j in range(2):
            who=route+'-'+str(j)
            actor=timeline(t.w,who,route,(i*.21+j*.416)*period,'swim')
            mount(t.w,actor,'tachibana/nishiki'+str((j+i)%3),s=.932+.167*j,layer='detail',zone=t.site['id'])


def shade_and_scent(t):
    from glasswork import furin
    m=t.ornament
    r=t.r
    # Wind bells hang off the beam, with separate swinging tanzaku.
    for i,(x,y) in enumerate([(-3.133,1.572),(.961,1.564),(7.998,1.561),(10.416,1.561),
                              (19.421,3.476),(22.187,3.476)]):
        z=2.783-.041*(i%3)
        furin(m,(x,y,z),i+1,.104)
        m.post(x,y,z,.595,.004,BLACK,5)
        t.place('wish/'+str(i+1),(x,y,z-.119),.248+i*.208,.636,'props','chime-tachibana-'+str(i))
    # A drying rail and garden shears in the sheltered strip behind the house.
    for x in [-10.677,-7.912]:
        m.post(x,14.09,0,1.937,.041,BLACK,7)
        m.box((x,14.09,.076),(.351,.432,.161),BORDER,False)
    m.rod((-10.963,14.09,1.877),(-7.694,14.09,1.877),.025,PINE)
    for j,col in enumerate([RIBBON,BONE,BLUE,('d6976c',BRUSH)]):
        x=-10.421+.689*j
        m.box((x,14.109,1.49),(.562,.038,.841),col)
        m.box((x,14.08,1.197),(.558,.014,.034),BONE)
        for u in [-.197,.197]:m.box((x+u,14.08,1.873),(.035,.073,.092),PINE)
    m.block((-9.305,14.09,.955),(2.749,.086,1.897))
    # Scatter only around the two flowering crowns so the gravel stays clear.
    for i in range(96):
        x,y=[(-15,-12),(14.918,-10.777),(-4.18,-17.446)][i%3]
        x+=r.uniform(-2.233,2.153)
        y+=r.uniform(-1.844,1.914)
        t.place('petal/'+str(i%5),(x,y,.141 if x>0 else .054),r.random()*tau,r.uniform(.81,1.196),
                'petals','sakura-'+str(i+7501))
    # Ferns along the pond bank. A free strip remains by the bridge steps.
    for x,y in [(-.327,-3.742),(1.848,-2.167),(5.883,-10.807),(7.7,-1.955),
                (11.908,-10.742),(14.108,-8.111),(14.079,-4.446),(4.919,-2.429)]:
        for i in range(36):
            a=r.uniform(0,tau)
            p=(x+r.uniform(-.349,.325),y+r.uniform(-.343,.311),.044)
            top=r.uniform(.166,.5)
            w=r.uniform(.031,.085)
            dx,dy=cos(a),sin(a)
            q=vadd(p,(dx*.138,dy*.138,top))
            c=ink(r.choice(MOSSY),LEAF)
            for s in (-1,1):
                middle=vadd(along(p,q,.626),(-.046*dx-s*w*dy,-.046*dy+s*w*dx,.057))
                m.face([p,middle,q][::s],c)
    t.view('tobi','石灯笼与朱桥',(4.507,.638,.008),(11.855,-6.563,1.201))
    t.view('tsubo','手水钵旁',(14.918,-.548,.016),(4.632,-1.78,2.089))

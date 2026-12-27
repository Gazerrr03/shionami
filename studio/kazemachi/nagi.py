"""Nagi at tangential distance, ages and seasons of the shop.

A side branch was trained over the awnings to shade the glass in the afternoon.
The alley drains to the sea beneath the guardrail. The same small parts can be
set into other shops without the west-cape survey.
"""
from tsubaki import *
from shiomi import cape, laid_stone, offset, road_stations, plant
from atelier import print_at

DYE=('1e3760',BRUSH)
COPPER=('547678',METAL)
PATINA=('4f554d',METAL)
SAFFRON=('ffd685',LIGHT)
JOIN=('4f3433',PLANK)
FIBER=('ba965c',BRUSH)
PLATE=('e9dabe',LIME)
TEA=('412b28',PLANK)
RED=('bd3e2d',BRUSH)
AMBER=('d99a46',METAL)
CHALK='fff2cd'
MOKKO=('b7d750',LEAF)


def colors(w):
    for name,make,count in (('may',may_bells,4),('cherry',spray,5),('camellia',tsubaki,2)):
        for k in range(count):
            w.add('bloom/'+name+str(k),make(k),'arcades',4)


def mount(w,key,p,angle,size,zone='',lod='garden'):
    w.place('bloom/'+key,p,angle,size,lod,zone)


def train(w,world,l):
    """Two lateral arms off actual trunks growing at the crest of each wall."""
    r=rng('凪','花')
    m=Mesh()
    def at(p):return rotpt(p,l.yaw,l.front)
    for j,path in enumerate((
        [(6.911,-1.453,1.496),(6.914,-1.45,2.37),(6.659,-1.623,2.913),
          (6.086,-2.355,3.25),(5.249,-2.742,3.473),(4.718,-3.042,3.496),
          (3.644,-3.353,3.593),(2.701,-3.667,3.781),(1.92,-3.803,3.773)],
        [(-8.738,-1.048,2.32),(-8.712,-1.062,3.413),(-7.593,-1.577,4.229),
          (-6.366,-1.804,4.369),(-5.037,-2.033,4.531),(-4.271,-2.787,4.282),
          (-3.03,-3.071,4.166),(-2.517,-3.412,4.231),(-2.136,-3.741,4.332)],
    )):
        limb(m,path,.168,.028,CHESTNUT,j)
        for k,q in enumerate(path[3:]):
            direct=2*j-1
            half=1 if k%2==0 else -1
            p0=offset(q,direct*r.uniform(.574,1.248),-.832*half,r.uniform(-.208,.302))
            # Keep the pedestrian and carriage clearance, including low sprays.
            u=max(p0[1],-3.369)
            p=(p0[0],u,max(3.374,p0[2]))
            path2=[q,offset(along(q,p,.374),.03,.076,-.113),p]
            limb(m,path2,.063-.004*k,.016,BARK,(j,k))
            for a in (-1,1):
                tip=offset(p,a*.371,r.uniform(-.392,.211),r.uniform(-.21,.336))
                cone=offset(along(p,tip,.36),-.067,.013,.063)
                m.rod(p,cone,.024,BARK,6,.016)
                m.rod(cone,tip,.018,CHESTNUT,5,.0091)
                for t in (0,.5,.996):
                    u=along(cone,tip,t)
                    v=offset(u,r.uniform(-.22,.206),r.uniform(-.156,.144),r.uniform(-.28,.274))
                    m.rod(u,v,.008,CHESTNUT,4,.0054)
                    mount(w,'cherry'+str(r.randrange(5)),at(v),r.random()*tau,r.uniform(.783,1.404),l.id)
            for _ in range(3):
                p=offset(q,.37*r.uniform(-1.,1.),r.uniform(-.343,.377),r.uniform(-.319,.216))
                m.rod(q,p,.014,BARK,5,.0061)
                mount(w,'cherry'+str(r.randrange(5)),at(p),r.random()*tau,r.uniform(.883,1.209),l.id)
    # The limbed bough above the blue curtain has a forked prop, tied in straw.
    m.rod((5.62,-1.892,.081),(5.895,-2.112,2.796),.061,JOIN,8,.049)
    for x in (-.234,.287):
        m.rod((5.895,-2.112,2.796),(5.904+x,-2.446,3.342),.044,JOIN,7,.041)
    for j in range(4):
        m.loop((5.899,-2.104,2.744+j*.021),.055,.0091,FIBER,14)
    w.put('nagi/limbs',m,'garden',l.id,'arcades',5,l.front,l.yaw)
    # Pots were moved to the shade and the southern camellia is coming into bloom.
    for x,y,z,k,size in [(4.762,-1.58,.293,1,.856),(5.451,-1.717,.026,0,1.45),
                         (5.438,-.861,.114,1,1.52),(6.398,-1.964,1.486,1,.938),
                         (-5.151,-1.498,.317,1,1.105),(-5.912,-1.737,2.324,0,1.211),
                         (-6.781,-1.349,2.366,1,1.41)]:
        mount(w,'camellia'+str(k),at((x,y,z)),r.uniform(0,tau),size,l.id)
    for j in (-1,1):
        x=5.924 if j==1 else -5.624
        head=1.594 if j==1 else 2.365
        for h in range(5):
            p=(x+j*(.23+h*.474),-2.369 if j>0 else -2.235+.017*h*h,head+.065-j*.042*h)
            mount(w,'may'+str(h%2+2),at(p),l.yaw,r.uniform(.746,1.27),l.id)
        for h in range(4):
            p=(x-j*.037,-1.967+h*.526,head+.067)
            mount(w,'may'+str((h+j)%4),at(p),l.yaw-pi*.5*j,r.uniform(.764,1.163),l.id)
        p=(j*4.323,-1.397,2.883)
        mount(w,'may'+str(1 if j==1 else 2),at(p),l.yaw,.612,l.id)


def cloth(m,x,L):
    """A navy cotton cover, seigaiha in off-white, hand tied edges."""
    H=.218
    def xy(u,v,d=0):
        return (x+L*u,-1.222-d-.019*cos(u*35.)*v*v,.906-v*H+.006*sin(27*u))
    for a,b in pairs(steps(-.5,.5,.029)):
        for u,v in pairs(steps(0.,1.,.249)):
            m.face([xy(a,u),xy(a,v),xy(b,v),xy(b,u)],DYE)
        for u in (.045,.899):
            m.face([xy(a,u,.002),xy(a,u+.024,.002),xy(b,u+.024,.002),xy(b,u,.002)],CHALK)
        p=xy(a,.96)
        for i in (-1,0,1):
            m.rod(p,offset(p,.012*i,-.008,-.044),.0021,CHALK,4,.0016,False)
    count=round(L/.178)
    for j in range(2):
        for k in range(count-j):
            for d in (.74,.545,.366):
                cx=(.5+k+.5*j)/count-.5
                cy=.842-.257*j
                def fp(t,h):
                    return xy(cx+h*.5*cos(t)/count,cy-.462*h*sin(t),.005)
                for u,v in pairs(steps(0,pi,.382)):
                    m.face([fp(u,d),fp(v,d),fp(v,d+.044),fp(u,d+.044)],'fff9df')


def rain(m,x,y):
    """Kusari-doi. Water descends through the copper bells to a granite bowl."""
    m.post(x,y,.006,.053,.136,('746966',ROCK),12,.16)
    m.post(x,y,.059,.094,.16,('9d948a',ROCK),12,.135)
    m.post(x,y,.154,.006,.113,('5e858b',CRYSTAL),12)
    m.loop((x,y,.159),.125,.012,('a6978d',ROCK),14)
    m.post(x,y,.156,2.693,.0031,PATINA,5)
    for j in range(22):
        z=.194+.121*j
        m.post(x,y,z,.047,.017,COPPER,9,.029)
        m.loop((x,y,z+.046),.031,.0039,PATINA,9)
        m.loop((x,y,z+.083),.023,.0031,AMBER,9,'x' if j%2 else 'y',4)


def lantern(m,p):
    with m.at(p):
        m.post(0,0,.094,.176,.0052,PATINA,6)
        m.post(0,0,.117,.016,.042,PATINA)
        m.post(0,0,-.119,.239,.055,SAFFRON,12,.059)
        m.post(0,0,-.137,.016,.046,PATINA)
        for j in range(9):
            m.loop((0,0,.096-.024*j),.058,.0013,'b9783c',9)


def display(w,l):
    """A lacquer tray, the unpacked delivery and wrapping papers for two guests."""
    m=Mesh()
    for x in (-2.96,3.225):
        k=-1 if x<0 else 1
        cloth(m,x,1.445 if k<0 else 1.197)
        # Shelf behind the display, fine drawers with individual wooden pulls.
        m.box((x,-.474,1.103),(1.722,.178,.367),JOIN)
        for j in range(7):
            a=x+(j-3)*.232
            for h in range(2):
                b=.991+h*.166
                m.box((a,-.576,b),(.219,.022,.146),shade(JOIN,1.193+.151*((h+j)%2)))
                m.rod((a,-.591,b),(a,-.619,b),.0153,AMBER,8,.02)
            if j!=2:continue
            m.box((a,-.56,1.365),(.256,.168,.152),('e2cca3',BRUSH))
            m.box((a,-.56,1.44),(.261,.174,.023),CHALK)
            for y in (-.503,-.622): m.box((a,y,1.452),(.263,.011,.007),RED)
            print_at(m,(a,-.645,1.365),.176,.096,'夏の音','693731','eddfbd','brush',mode='bare')
        for t in (-1,1):
            a=k*2.96+t*1.534
            for b in (.22,1.269,2.208,2.626):
                m.rod((a,-1.244,b),(a,-1.284,b),.013,AMBER,9,.021)
            m.box((a,-1.215,.116),(.124,.111,.233),PATINA)
            m.box((a,-1.215,.258),(.125,.112,.026),AMBER)
        # Lanterns are lit from behind the curtain.
        for dx in (-1.206,1.1):
            lantern(m,(x+dx,-.844,2.303))
        m.box((k*2.96,-1.424,2.777),(3.371,.06,.055),COPPER)
        rain(m,k*4.598,-1.386)
        # The outer wood on the frame has silvered in salt air.
        for a in (-1,1):m.box((k*2.95+a*1.482,-.221,1.611),(.043,.055,2.532),JOIN)
        for a in range(7):
            m.box((k*2.95,-.221,1.258+.258*a),(2.979,.043,.021),('9a7150',PLANK))
    # Glass stirrers stand beside the old catalogue, with their cost on a card.
    x=-4.102
    m.post(x,-1.033,.914,.147,.062,('395871',LIME),12,.08)
    for i in range(7):
        a=tau*i/7
        p=(x+.094*cos(a),-1.013+.108*sin(a),1.296-.028*(i%4))
        m.rod((x,-1.033,.932),p,.0056,('61e3ce',CRYSTAL),6)
        m.ell(p,(.015,)*3,('ff5638','a9c4e7','f3e251')[i%3],1)
    for x,s,price in ((-3.852,'金魚','¥ 1,800'),(-2.242,'夜桜','¥ 2,200'),(3.826,'海風','¥ 1,800')):
        m.box((x,-1.127,.932),(.134,.067,.031),TEA)
        m.box((x,-1.127,.986),(.119,.007,.084),PLATE)
        print_at(m,(x,-1.133,1.003),.101,.043,s,'344970','fff3d8','brush',mode='bare')
        print_at(m,(x,-1.133,.967),.103,.026,price,'783a31','fff3d8','sign',mode='bare')
    w.put('nagi/natsumachi',m,'props',l.id,'arcades',7,l.front,l.yaw)


def sill(w,l):
    """Masonry returns run from the shop edge to the two flights of steps."""
    m=Mesh()
    r=rng('路地')
    c=cape()
    ss=road_stations()
    def front(s,dy=.0):
        h=.664+1.404*(.5+.5*sin(s/15.14))**.573
        return c.pos(s,-4.149-dy,h-.086-.069*dy)
    for a,b in ((307.815,310.068),(321.923,324.419)):
        pos=[u for u in ss if a<u<b]
        first=pos[-1] if b<316 else pos[0]
        for j,(t,u) in enumerate(pairs(pos)):
            laid_stone(m,front(u),front(t),2.31,t,tilt=.017,scale=.719)
        side=1 if first<316 else -1
        ends=[front(first,dy) for dy in (.0,2.088,4.798)]
        for p,q in pairs(ends[::side]):
            laid_stone(m,p,q,2.194,('f',p),tilt=.011,scale=.785)
    # A few drifts in the lee of the doorway. The centre and threshold are left clear.
    g=Mesh()
    for x,y,n in ((-4.046,-1.42,51),(4.171,-1.544,86),(1.333,-1.318,31),(-.822,-.601,27),
                    (-3.483,-1.517,19),(2.136,-1.404,42),(3.,-.241,42)):
        for i in range(n):
            a=r.random()*tau
            d=r.random()**1.65
            u=x+d*.593*cos(a)
            v=y+d*.431*sin(a)
            if abs(u)>5 or v>-.12:continue
            # The shopfront is level up to y=-1.391. The apron beyond this
            # edge slopes into the bend. Project the petal down the same chord.
            station=316-u
            for _ in range(3):
                q=rotpt(vsub(c.pos(station,-4.08),l.front),-l.yaw)
                station-=u-q[0]
            h=.008+clamp((-1.391-v)/(-1.391-q[1]))*(q[2]+.005)
            h+=.006*r.random()
            turn=tau*r.random()
            ln=r.uniform(.016,.041)
            def at(t,o):
                return (u+ln*(t*cos(turn)-o*sin(turn)),v+ln*(t*sin(turn)+o*cos(turn)),h+.007*o)
            g.face([at(i,j) for i,j in ((0.,0.),(.61,-.408),(.982,-.132),(.874,0.),(.98,.14),(.59,.413))],r.choice(BLOOM))
    w.put('nagi/masonry',m,'detail',l.id,'arcades',5)
    w.put('nagi/petals',g,'petals',l.id,'arcades',False,l.front,l.yaw)


def roadwork(w,c,world):
    """Porcelain reflectors and black aluminium joints beside the cliff."""
    m=Mesh()
    for j,s in enumerate(steps(282,341,2.05)):
        P=c.pos(s,3.981)
        with m.at(P,c.angle(s)):
            m.post(0,0,.004,.19,.071,('bbb5ae',ROCK),8)
            m.post(0,0,.086,.834,.041,('f4ead7',METAL),8)
            m.post(0,0,.894,.023,.055,PLATE,10)
            m.post(0,0,.75,.032,.046,('929792',METAL),9)
            for h in (.429,.847):
                m.box((0,-.026,h),(.12,.051,.088),PLATE)
                for k in (-.035,.035):
                    m.rod((k,-.037,h),(k,-.061,h),.0118,PATINA,6)
            if j%3:continue
            m.post(0,0,.91,.154,.018,AMBER,6)
            m.rod((-.029,0,1.071),(.026,0,1.071),.088,PATINA,14)
            for k in (-1,1):
                m.rod((k*.026,0,1.071),(k*.04,0,1.071),.078,('ff9a21' if k==1 else 'ffd89a',GLINT),14)
    # Every mirror is fastened with through-bolts. Mount the clamp to the
    # original frame so orientation stays in sync with the reflection probe.
    k=Mesh()
    for h in (.294,.978,1.434,1.853,2.387,2.668):
        k.post(0,0,h,.032,.059,('e88229',METAL),11)
        k.rod((-.008,-.056,h+.017),(-.008,-.071,h+.017),.0098,AMBER,6)
    for h in (.461,.711,2.178):
        k.post(0,0,h,.05,.0546,('fce0ac',BRUSH),12)
    k.post(0,0,-.085,.28,.121,('9e9689',ROCK),11)
    k.post(0,0,.16,.051,.089,PATINA,11)
    for i in range(12):
        a=tau*(i+.5)/12
        x=.321+.393*cos(a)
        z=2.689+.393*sin(a)
        k.rod((x,-.063,z),(x,-.074,z),.0074,'fbca7c',6)
    w.add('nagi/stud',k,'arcades')
    for k,x,y,z,a,u,v,h,layer,zone,actor in world['instances']:
        if k=='prop/mirror':w.place('nagi/stud',(x,y,z),a,(u,v,h),'props')
    # Individual traffic counters on the last downhill bend. Leave the road
    # crown unchanged and recess the markings below the tops of the grates.
    for s in (297.,303.7,311.4,321.7,330.,338.):
        for d in (-2.907,2.881):
            p=c.pos(s,d,.021)
            with m.at(p,c.angle(s)):
                m.box((0,0,0),(.107,.113,.022),PATINA)
                m.box((0,0,.016),(.088,.095,.019),PLATE)
                for j in (-1,1):
                    m.box((.047*j,0,.012),(.014,.072,.014),AMBER)
    w.put('nagi/rail',m,'detail',bundle='arcades',ao=4)


def build(w,world):
    c=cape()
    l=next(l for l,s,d,_ in c.sites if s==316)
    def at(p):return rotpt(p,l.yaw,l.front)
    colors(w)
    train(w,world,l)
    sill(w,l)
    display(w,l)
    roadwork(w,c,world)
    w.view('madobe','凪 · 风铃檐下',at((-3.941,-1.699,.108)),at((2.,-4.016,1.697)))
    w.view('mirror','西岬 · 弯道镜',c.pos(308.42,3.11,.011),(-604.281,-.108,26.799))


def glazing(folder,meshes):
    """Encode longitudes and normalized heights of the blown glass in two UVs.

    Work on the local exhibition edition only. The opaque flecks of powdered
    glass fused into each bell keep their exact position. Using a sphere fit
    also works when the hanging angle or diameter of a bell has been edited.
    """
    for key,n in (('windhall/porch',20),('ashiyu/chimes',9),('hiyori/bench',4)):
        name,off,count,_,_=meshes[key]
        v=np.memmap(folder/(name+'.kz'),mode='r+',dtype=VERT,shape=(count,),offset=off)
        crystal=v['c'][:,3]==CRYSTAL
        ids=np.flatnonzero(np.diff(np.r_[False,crystal,False])).reshape(-1,2)
        bells=0
        for start,end in ids:
            if end-start<800: continue
            p=v['p'][start:end].astype('d')
            origin=p.mean(axis=0)
            centered=p-origin
            system=np.column_stack([centered*2.,np.ones(len(p))])
            x,y,z,r2=np.linalg.lstsq(system,(centered**2).sum(axis=1),rcond=None)[0]
            normal=centered-[x,y,z]
            R=sqrt(r2+x*x+y*y+z*z)
            if not (.044<R<.176) or abs(np.linalg.norm(normal,axis=1)-R).max()>.00012: continue
            v['uv'][start:end,0]=np.arctan2(normal[:,1],normal[:,0])+2*tau
            v['uv'][start:end,1]=normal[:,2]/R
            bells+=1
        v.flush()
        assert bells==n,(key,bells,n)

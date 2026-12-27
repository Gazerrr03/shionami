"""Wind, tides, a moon over the cherry walk and the birds above the harbour."""
from saka_yard import *


def binoculars():
    """A salt-stained coin-op. The sloping eyecups look down the axis of the hill."""
    m=Mesh()
    blue=('4a879c',METAL)
    brass=GOLD_LEAF
    turner(m,0,0,[(.002,.333,GRANITE),(.041,.336,ASH),(.059,.318,blue),
                  (.061,.231,blue),(.129,.191,VERDIGRIS),(.211,.134,brass),
                  (.242,.106,blue),(1.031,.077,brass),(1.057,.098,blue),
                  (1.172,.098,blue),(1.196,.151,VERDIGRIS),(1.312,.151,VERDIGRIS),
                  (1.318,.015,brass)],28)
    for j in range(6):
        a=tau*j/6
        x,y=.269*sin(a),.269*cos(a)
        m.post(x,y,.058,.018,.026,IRONWORK,6)
        m.post(x,y,.073,.011,.013,brass,7)
    # Slotted coin return, brass controls and dual eyepieces.
    m.box((0,-.116,.891),(.216,.133,.334),blue)
    m.box((0,-.184,.926),(.148,.018,.097),GOLD_LEAF)
    m.box((0,-.194,.939),(.083,.006,.011),DARK)
    m.box((0,-.184,.791),(.104,.019,.064),IRONWORK)
    m.box((0,-.211,.777),(.112,.065,.038),brass)
    m.rod((-.215,0,1.454),(.215,0,1.454),.048,IRONWORK,14)
    with m.at(yaw=pi/2-.118):
        for s in (-1,1):
            m.beam((s*.104,0,1.244),(s*.191,0,1.477),.054,.089,blue)
            m.rod((s*.153,0,1.466),(s*.241,0,1.466),.079,blue,16)
            m.rod((s*.234,0,1.466),(s*.255,0,1.466),.045,brass,16)
            m.rod((s*.197,-.066,1.418),(s*.286,-.134,1.196),.021,IRONWORK,10)
            m.ell((s*.286,-.134,1.196),(.036,.042,.053),BRASS,1)
            def p(v):return (s*(.069-v*.124),v,1.493+v*.19)
            for l,r,d,e,c in [(-.341,-.325,.089,.089,'5ecbcd'),(-.35,-.321,.113,.114,brass),
                             (-.354,-.35,.094,.093,DARK),(-.357,-.354,.081,.077,'4ea2bd'),
                             (-.324,.108,.108,.073,BISQUE),(-.288,-.182,.114,.109,blue),
                             (.067,.152,.089,.074,VERDIGRIS),(.151,.279,.047,.047,DARK_BEAM),
                             (.217,.227,.051,.054,GOLD_LEAF),(.255,.269,.061,.057,IRONWORK),
                             (.272,.284,.041,.041,'2e4858'),(.284,.286,.031,.03,'79dfdf')]:
                m.rod(p(l),p(r),d,c,24,e)
            m.ell(vadd(p(.284),(.013,.004,.012)),(.01,.005,.013),'f0faf2',1)
    m.block((0,0,.794),(.526,.546,1.57))
    return m


def wheel(k):
    """Curved paper blades, with the folded corner pinned to the axle."""
    m=Mesh()
    palette=('ee5f51','5d99d4','f8b62c','3db6ac','ec7088','b78bc3')
    for blade in range(4):
        angle=blade*pi/2+k*.538
        tone=palette[(k+2*blade)%6]
        dye=ink(tone if blade%2 else 'fff1d0',BRUSH)
        def q(x,y,z):
            return x*cos(angle)+z*sin(angle),y,z*cos(angle)-x*sin(angle)
        # A boundary rolls forward and down into the hub. Reverse side
        # made of the same sheet, with a print visible at the fold.
        root=q(.012,-.021,.007)
        edge=[]
        for i in range(12):
            a=i/11
            edge.append(q(.154*(1-a),-.035-.059*sin(a*pi)-.037*a,
                          -.06*(1-a)+.147*sin(a*pi)))
        for i,(p1,p2) in enumerate(pairs(edge)):
            m.face([root,p1,p2],shade(dye,1.+.093*cos(i*.43)))
            m.face([root,p2,p1],ink(palette[(k+blade+1)%6],BRUSH))
        m.face([root,q(0.,-.015,.117),edge[0]],ink(tone,BRUSH))
    m.rod((0,.014,0),(0,-.086,0),.01,HONEY,8)
    m.ell((0,-.09,0),(.025,.016,.025),BISQUE,1)
    return m


def paper_screen(w,key,p,a):
    """A temporary display. The six repeated models do not share an angle."""
    m=Mesh()
    for x in (-1.246,1.246):
        m.post(x,0,.008,2.269,.048,VERDIGRIS,8)
        m.post(x,0,0,.163,.107,GRANITE,8)
        m.post(x,0,2.231,.049,.077,GOLD_LEAF,8)
        m.beam((x,0,1.967),(x*.821,0,2.195),.053,.044,HONEY)
        m.block((x,0,1.025),(.149,.281,2.05))
    for z in (.576,2.224):
        m.box((0,0,z),(2.73,.144,.082),('385f67',PLANK))
        m.box((0,0,z+.033),(2.873,.171,.023),('488a90',PLANK))
    for i in range(6):
        w.add('stair/kumo/wheel'+str(i),wheel(i),'arcades')
    for j in range(4):
        z=.804+j*.386
        m.rod((-1.251,0,z),(1.251,0,z),.026,BAMBOO,8)
        for i in range(6):
            x=.399*(i-2.5)
            m.rod((x,.012,z),(x,-.055,z),.011,BRASS,6)
            w.place('stair/kumo/wheel'+str((i+j*5)%6),
                    rotpt((x,-.042,z),a,p),a,1.,'props',key,'kazaguruma-'+str(i+j*6))
    for x in (-1.134,0,1.134):
        m.post(x,.029,.581,1.65,.022,HONEY)
    kiku(m,1.026,-.086,.013,rng('くも'))
    m.block((0,0,1.013),(2.624,.299,2.022))
    w.put('stair/kumo/display',m,'craft',key,'arcades',6,p,a)


def gull(m,c,a,s,scarf,alert):
    """Glazed ceramic miniature, two different poses on mooring posts."""
    with m.at(c,a):
        for f in (1,-1):
            m.post(.041*f,-.016,.014,.112*s,.012,('e4ab39',BRUSH))
            m.ell((.041*f,-.036,.013),(.034,.047,.014),('f7b648',BRUSH))
        m.ell((0,.006,.176*s),(.114*s,.166*s,.099*s),PEARL,2,axis=(0,.271,1))
        for f in (-1,1):
            for k in range(3):
                m.ell((.088*s*f,.071*s+k*.038,.189*s+.016*k),
                      (.031*s,.067*s,.145*s),'76909d' if k<2 else IRONWORK,1,axis=(0,1.,.14))
        m.loop((0,-.089*s,.218*s),.084*s,.018,scarf,13)
        m.face([(.073*s,-.078*s,.236*s),(.138*s,.079*s,.153*s),(.047*s,-.099*s,.206*s)],scarf)
        with m.at((0,-.109*s,.297*s),alert):
            m.ell((0,0,0),(.099*s,.101*s,.093*s),BISQUE,2)
            for f in (-1,1):
                m.ell((f*.053*s,-.083*s,.012*s),(.01,.012,.015),'2f3539',1)
                m.ell((f*.055*s,-.093*s,.016*s),(.003,.003,.003),'ffffed',1)
                m.ell((f*.066*s,-.073*s,-.016*s),(.016,.012,.007),'f19c8a')
            m.rod((0,-.087*s,-.008*s),(0,-.164*s,-.009*s),.028*s,'f1b424',9,.001)
            m.ell((0,-.153*s,-.007*s),(.013,.008,.012),BURNT)


def quay():
    m=Mesh()
    rope=('d8b178',BRUSH)
    for index,(x,h) in enumerate(((-.588,1.08),(.024,.814),(.631,1.237))):
        m.post(x,0,.009,h,.112,ZELKOVA,14,.12)
        m.post(x,0,0,.103,.145,IRONWORK,12)
        m.post(x,0,h-.071,.056,.133,VERDIGRIS,14)
        for k in range(4):m.loop((x,0,h-.176-k*.026),.119,.014,rope,20)
        m.block((x,0,h*.537),(.262,.271,h*1.08))
        if index!=1:
            gull(m,(x,0,h+.011),.611 if index==0 else -.648,1.284-.11*index,DAWN if not index else BURNT,
                 .454 if index==0 else -.53)
    for i,(x,z,h) in enumerate(((-.588,1.08,.814),(.024,.814,1.237))):
        cable(m,(x,-.12,z-.192),(x+.607,-.12,h-.193),.144,.022,rope,10)
    # A striped rescue ring with whipping on the heaving line.
    center=(.024,-.133,.507)
    m.loop(center,.272,.065,BISQUE,40,'y',10)
    m.loop(center,.351,.01,HONEY,40,'y')
    for k in range(4):
        def q(a,r):return vadd(center,(r*cos(a),0.,r*sin(a)))
        a=k*pi*.5
        m.line([q(a+u,.272) for u in steps(-.29,.29,.061)],.069,BURNT,12)
        m.rod(q(a,.307),q(a,.352),.016,HONEY)
    m.block(center,(.639,.141,.704))
    return m


def usagi(m,p,a,s):
    porcelain=('fff1d2',TILE)
    glaze=('f29678',BRUSH)
    with m.at(p,a):
        m.ell((0,.046,.19*s),(.142*s,.133*s,.199*s),porcelain,2,axis=(0,-.326,1))
        m.ell((0,.201,.132*s),(.073,.069,.06),porcelain)
        m.ell((0,-.056,.365*s),(.144*s,.141*s,.124*s),porcelain,2)
        m.ell((0,-.194*s,.352*s),(.022*s,.014*s,.012*s),glaze)
        for f in (-1.,1.):
            m.ell((f*.084*s,-.049,.063*s),(.056*s,.135*s,.056*s),porcelain)
            m.ell((f*.089*s,-.058,.213*s),(.052*s,.056*s,.113*s),porcelain,2,axis=(f*.11,.731,1.))
            m.ell((f*.082*s,-.178*s,.384*s),(.019*s,.013*s,.024*s),BURNT,1)
            axis=(.391*f,.167,1.)
            m.ell((f*.078*s,-.017,.569*s),(.053*s,.044*s,.167*s),porcelain,2,axis=axis)
            m.ell((f*.093*s,-.058,.579*s),(.029*s,.019*s,.121*s),glaze,2,axis=axis)
        m.loop((0,-.039,.269*s),.126*s,.021,BURNT,18)
        m.ell((0,-.178,.246*s),(.036*s,.035*s,.041*s),GOLD_LEAF,1)


def moon_garden():
    """A crescent cut through with a second, displaced arc. No alpha cutout."""
    m=Mesh()
    # A dark tiled dais. One ceramic rabbit faces the stairs.
    m.box((0,0,.179),(2.281,.815,.346),('374557',SLATE),False)
    m.box((0,0,.348),(2.397,.848,.044),ZELKOVA)
    m.box((0,0,.365),(2.428,.856,.034),DARK_BEAM)
    for i in range(22):
        x=(i-10.5)*.103
        for j in range(3):
            z=.082+j*.092
            m.face([(x-.048,-.41,z),(x,-.41,z-.043),(x+.048,-.41,z),(x,-.41,z+.043)],
                   ink(('628da4','618da4','9badbd')[(i+j*2)%3],TILE))
    m.block((.054,.067,1.39),(2.017,.292,2.01))
    offset=-.383
    cap=2.098
    r=.936
    rad=sqrt(r*r+offset*offset-2*r*offset*cos(cap))
    stop=atan2(r*sin(cap),r*cos(cap)-offset)
    def arc(a,radius,d,y):
        v=a-.79
        return (radius*cos(v)+d*cos(-.79),y,1.294+radius*sin(v)+d*sin(-.79))
    def ring(t,y):
        return arc(t*cap,r,0.,y),arc(t*stop,rad,offset,y)
    for i,(a,b) in enumerate(pairs(steps(-1.,1.,1/46))):
        p,q=ring(a,-.014)
        u,v=ring(b,-.014)
        x,y=ring(a,.142)
        j,k=ring(b,.142)
        m.face([p,x,j,u],GOLD_LEAF)
        m.face([q,v,k,y],GOLD_LEAF)
        m.face([p,u,v] if a<=-1. else [p,u,q] if b>=1. else [p,u,v,q],('ffdc82',LIGHT))
        m.face([k,j,x] if a<=-1. else [y,j,x] if b>=1. else [y,k,j,x],('e9b351',LIGHT))
        m.rod(p,u,.016,GOLD_LEAF,7)
        m.rod(q,v,.012,GOLD_LEAF,7)
    m.loop((0,.057,1.294),r,.019,GOLD_LEAF,88,'y')
    for x,z,s in ((-.384,1.618,.107),(.195,1.226,.067),(-.071,1.785,.034),(-.906,1.191,.041)):
        star(m,(x,.057,z),s,HALO)
        upper=1.294+sqrt(max(.001,r*r-x*x))
        m.post(x,.057,z,upper-z,.003,BRASS,5)
    usagi(m,(-.533,-.145,.383),.714,1.026)
    usagi(m,(.621,-.16,.383),-.846,.764)
    # A little tray of fifteen tsukimi dango.
    m.box((.017,-.226,.478),(.213,.202,.196),HONEY)
    m.box((.017,-.235,.581),(.333,.281,.045),ZELKOVA)
    m.box((.017,-.236,.607),(.313,.264,.009),BISQUE)
    for j,size in enumerate([3,2,1]):
        for u in range(size):
            for v in range(size):
                m.ell((.017+.079*(u-(size-1)/2),-.236+.079*(v-(size-1)/2),.651+j*.061),
                      (.041,.042,.04),PEARL if j<2 else 'edbd39',2)
    m.ell((.062,-.228,.836),(.04,.04,.039),PEARL)
    r=rng('十五夜')
    for x in (-1.057,.975):
        kiku(m,x,-.011,.388,r)
    return m


def outlook(w,key,lane,land,slot):
    tag=STAIRS[lane][0]
    # Capture the geometry and the feet/aim together so a new landing length
    # also moves the end of the guided walk.
    if tag=='misaki':
        p,a=slot(3,1,.32,.547)
        w.put('stair/misaki/scope',binoculars(),'craft',key,'arcades',8,p,a)
        return p,a,(-1.226,-.994,.008),(0.,.064,1.255)
    if tag=='kumo':
        p,a=slot(3,1,.463,.366)
        paper_screen(w,key,p,a)
        return p,a,(-1.312,-1.738,.013),(.11,0.,1.357)
    if tag=='kamome':
        p,a=slot(3,1,.511,.446)
        w.put('stair/kamome/gulls',quay(),'craft',key,'arcades',8,p,a)
        return p,a,(-.812,-1.52,.011),(.054,0.,1.157)
    if tag=='tsuki':
        p,a=slot(3,1,.341,1.727)
        a-=.753
        w.put('stair/tsuki/usagi',moon_garden(),'craft',key,'arcades',10,p,a)
        w.light(rotpt((.187,-.364,1.134),a,p),'ffce85',72,.491)
        return p,a,(-.157,-2.635,.017),(.019,0,1.187)

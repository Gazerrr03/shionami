"""The wind shrine, the pagoda behind it, tea room and public hot spring."""
from precinct import *

LACQUER=('bb3c29',PLANK)
CEDAR_RED=('7a362b',PLANK)
GILT='dfb861'
OLD_TILE=('303f54',SLATE)
COPPER_TILE=('47867c',METAL)
SHOJI=('f5deb1',SCREEN)


def karahafu(m,d,x,y,z,span,depth,rise,cover=KAWARA,trim=LACQUER):
    def section(a,v):
        u=abs(a)
        v2=(1-u*u)**4+.184*u**6
        return (a*span+x,y+v,z+rise*v2+.178*v)
    ps=steps(-1,1,.0626)
    for a,b in pairs(ps):
        f,g=section(a,0),section(b,0)
        m.slab([f,g,section(b,depth),section(a,depth)],.121,cover,trim)
        m.beam(f,g,.179,.24,trim)
        m.beam(vadd(f,(0,-.101,-.091)),vadd(g,(0,-.101,-.091)),.083,.106,GILT)
        d.beam(vadd(f,(0,0,.104)),vadd(g,(0,0,.104)),.163,.116,cover)
        d.rod(vadd(f,(0,.014,.069)),vadd(section(a,depth),(0,0,.063)),.066,cover,7)
        m.face([(f[0],y+.094,z-.132),(g[0],y+.094,z-.132),vadd(g,(0,.094,-.038)),vadd(f,(0,.094,-.038))],PLASTER)
    for c in (-.76,-.521,-.284,0,.284,.521,.76):
        p=section(c,0)
        d.box((p[0],y+.035,(p[2]+z)*.5-.123),(.115,.174,p[2]-z+.105),trim)
    m.box((x,y+.023,z-.18),(span*2+.12,.239,.227),trim)
    for s in (-1,1):
        m.ell((x+span*s,y,z+.152*rise),(.177,.233,.156),GILT,1)


def irimoya(m,d,x,y,z,a,b,rise,cover=OLD_TILE,trim=CEDAR_RED,flare=.889,dense=True):
    # One parametric eave describes all four faces. The hip line is shared,
    # with a shallow catenary kicked up at each corner and a tapered ridge.
    assert a>=b
    ridge=a-b
    def surf(u,v,side):
        # u spans the eave; v rises from fascia to ridge.
        L=(a if side%2==0 else b)
        X=L-v*b
        Y=(b if side%2==0 else a)-v*b
        H=z+rise*(.586*v+.414*v*v)+flare*(abs(u)**4)*(1-v)**2
        return (u*X,-Y,H)
    for i in range(4):
        with m.at((x,y,0),i*pi/2),d.at((x,y,0),i*pi/2):
            L=a if i%2==0 else b
            seg=steps(-1,1,.094 if dense else .144)
            for u,t in pairs(seg):
                for v,k in pairs((0,.255,.582,.838,1.)):
                    p,q,r,s=surf(u,v,i),surf(t,v,i),surf(t,k,i),surf(u,k,i)
                    ring=[p,q,r] if k==1. and (i%2==1 or not ridge) else [p,q,r,s]
                    m.face(ring,cover)
                    m.face([vadd(h,(0,0,-.172)) for h in ring[::-1]],trim)
                f,g=surf(u,0,i),surf(t,0,i)
                m.beam(vadd(f,(0,0,-.111)),vadd(g,(0,0,-.111)),.158,.274,trim)
                m.beam(vadd(f,(0,0,.039)),vadd(g,(0,0,.039)),.216,.115,shade(cover,1.24))
                d.beam(vadd(f,(0,-.085,-.173)),vadd(g,(0,-.085,-.173)),.068,.043,ENAMEL)
            for u in steps(-1,1,.31/L if dense else .46/L):
                p=surf(u,0,i)
                q=surf(u,.346,i)
                d.beam(vadd(p,(0,.103,-.247)),vadd(q,(0,0,-.267)),.091,.122,trim)
                d.box(vadd(p,(0,.03,-.244)),(.092,.091,.124),CREAM)
                if dense:
                    d.rod(vadd(p,(0,-.109,.023)),vadd(surf(u,.416,i),(0,0,.025)),.066,cover,6)
                    d.rod(vadd(p,(0,-.113,.022)),vadd(p,(0,-.128,.022)),.046,shade(cover,1.45),7)
            hipl=[vadd(surf(1.,v,i),(0,0,.127)) for v in steps(0,1,.117)]
            m.line(hipl,.151,shade(cover,1.2),8)
            m.beam(vadd(hipl[0],(.281,-.282,.109)),hipl[1],.27,.271,cover)
            d.ell(vadd(hipl[0],(.23,-.22,.094)),(.179,.184,.177),GILT,1)
            if dense:
                X,Y,H=surf(1,0,i)
                d.post(X-.24,Y+.256,H-1.086,.876,.018,GILT)
                d.post(X-.24,Y+.256,H-1.106,.295,.142,TEAL,8,.076)
                d.post(X-.24,Y+.256,H-1.22,.127,.042,GILT)
    if ridge>.01:
        for k in (0,1,2):
            m.box((x,y,z+rise+.091+k*.115),(2*ridge+.455+k*.191,.387-k*.067,.124),cover)
        for s in (-1,1):
            m.post(x+s*(ridge+.339),y,z+rise,.613,.172,cover,8,.12)
            m.ell((x+s*(ridge+.339),y,z+rise+.617),(.142,.151,.156),GILT,1)


def bracket_kit(w):
    m=Mesh()
    for level in range(3):
        z=.104+level*.238
        y=-.279*level
        m.box((0,y,z),(.49+.126*level,.682,.203),LACQUER)
        m.box((0,y,z+.11),(1.047+.306*level,.237,.117),CEDAR_RED)
        m.box((0,y-.36,z),(.383,.117,.164),ENAMEL)
        for s in (-1,1):
            m.box((s*(.373+.164*level),y,z+.209),(.264,.318,.153),LACQUER)
            m.box((s*(.373+.164*level),y-.213,z+.209),(.134,.123,.133),GILT)
    m.beam((0,0,-.28),(0,-1.394,.659),.186,.194,TEAL)
    w.add('sando/tokyo',m,'public',6)
    m=Mesh()
    for z,r,h,r2 in ((0,.528,.14,.528),(.14,.418,.24,.263),(.38,.233,.116,.184),(.496,.147,.735,.133),
                       (1.23,.197,.12,.297),(1.35,.427,.094,.462),(1.444,.354,.082,.284)):
        m.post(0,0,z,h,r,GRANITE,8,r2)
    m.box((0,0,1.769),(.422,.422,.516),('ffe4a6',LIGHT))
    for a,b in ((1,1),(1,-1),(-1,1),(-1,-1)):
        m.box((a*.222,b*.222,1.779),(.094,.094,.527),GRANITE)
        m.post(a*.443,b*.443,2.013,.143,.061,GRANITE)
    m.post(0,0,2.008,.09,.68,GRANITE,4,.651)
    m.post(0,0,2.098,.336,.652,GRANITE,4,.177)
    m.post(0,0,2.434,.098,.146,GRANITE,8,.111)
    m.ell((0,0,2.638),(.118,.118,.168),GRANITE,1)
    m.block((0,0,1.124),(.532,.532,2.25))
    w.add('sando/toro',m,'public',8)
    # Paired fox messengers with raised tails and vermilion bibs.
    m=Mesh()
    for z,a,b,h,c in ((0,.991,1.299,.182,GRANITE),(.18,.773,1.141,.602,STONEWALL),(.781,.947,1.262,.142,GRANITE)):
        m.box((0,0,z+h/2),(a,b,h),c,False)
    stone=('999794',ROCK)
    m.ell((0,.061,1.623),(.274,.295,.763),stone,2,axis=(0,-.356,1))
    for s in (-1,1):
        m.ell((s*.209,.189,1.182),(.214,.319,.318),stone,1)
        m.ell((s*.104,-.263,.998),(.081,.147,.077),stone,1)
        m.rod((s*.103,-.25,1),(s*.119,-.126,1.752),.067,stone,8,.103)
        m.rod((s*.129,-.177,2.32),(s*.165,-.106,2.651),.101,stone,8,.009)
        m.face([(s*.194,-.224,2.363),(s*.165,-.115,2.617),(s*.105,-.239,2.34)],'744038')
        m.ell((s*.111,-.373,2.265),(.033,.023,.024),GILT,1)
    m.ell((0,-.207,2.232),(.219,.235,.254),stone,2)
    m.rod((0,-.289,2.229),(0,-.547,2.142),.154,stone,9,.056)
    m.ell((0,-.559,2.158),(.047,.041,.039),DARK,1)
    m.ell((0,-.187,1.937),(.279,.308,.185),('d43324',BRUSH),1)
    m.face([(-.233,-.389,1.936),(.217,-.383,1.959),(.006,-.455,1.551)],RED)
    m.ell((0,-.463,1.79),(.044,.046,.051),GILT)
    m.ell((.277,.463,1.628),(.192,.197,.556),stone,2,axis=(.146,-.4,1.1))
    m.rod((.307,.343,1.975),(.229,.321,2.337),.139,stone,9,0.)
    w.add('sando/fox',m,'public',9)


def offering(d,p,z=0):
    x,y=p
    d.box((x,y,z+.439),(2.052,1.096,.878),CEDAR,False,top=BLACKWOOD)
    for s in (-1,1):
        d.box((x+s*.953,y,z+.457),(.177,1.14,.937),TIMBER)
        d.box((x,y+s*.536,z+.892),(2.195,.114,.136),TIMBER)
        d.box((x,y+s*.536,z+.127),(2.114,.126,.158),TIMBER)
    for i in range(8):
        d.box((x,y-.398+i*.112,z+.922),(2.099,.039,.139),RATTAN)
    print_at(d,(x,y-.556,z+.48),.948,.415,'奉　納',GILT,'70452c','brush',mode='bare')
    d.ell((x,y,z+3.826),(.324,.324,.298),GILT,2)
    d.loop((x,y,z+3.817),.303,.027,DARK)
    for k in range(3):
        path=[(x+.057*cos(k*2.094+j*.553),y+.057*sin(k*2.094+j*.553),z+1.109+j*.072) for j in range(36)]
        d.line(path,.044,('e5c685',RED,ENAMEL)[k],5)
    d.post(x,y,z+1.059,.311,.161,'d9b26b',14,.099)
    d.loop((x,y,z+1.365),.098,.028,RED)


def worship(t,x,y,w,b,z,h,sanctuary=False):
    m,d=t.m,t.d
    for j in range(4):
        length=(w,b)[j%2]
        depth=(b,w)[j%2]
        n=5 if length>7 else 3
        L=length*2/n
        with m.at((x,y,z),j*pi/2),d.at((x,y,z),j*pi/2):
            for i in range(n+1):
                u=-length+i*L
                m.post(u,-depth,0,h,.219,LACQUER,12)
                for v,rad,hh,tint in ((0,.29,.246,DARK),(.243,.23,.054,GILT),(h-.941,.277,.118,GILT)):
                    d.post(u,-depth,v,hh,rad,tint,12)
                p=m.pt((u,-depth,h-.79))
                t.place('sando/tokyo',*p,a=j*pi/2,layer='craft')
                if i==n:continue
                cx=u+L*.5
                if not sanctuary or j!=0 or i!=n//2:
                    m.box((cx,-depth+.063,.312),(L,.139,.635),LACQUER,False)
                    m.box((cx,-depth+.076,h*.5),(L,.131,h-.657),SHOJI,False)
                    for q in steps(u+.189,u+L-.188,.173):
                        d.box((q,-depth-.01,h*.461),(.036,.067,h*.789),DARK)
                    for q in steps(.663,h-.692,.37):
                        d.box((cx,-depth-.073,q),(L,.084,.033),CEDAR_RED)
                if j==0 and sanctuary and i in (1,3):
                    lantern(d,(cx,-depth-.649,h-1.151),.341,('ff794e',LIGHT),'奉')
                    d.post(cx,-depth-.649,h-.66,.749,.021,GILT)
                    t.light(*(m.pt((cx,-depth-.889,h-1.524))),'ff9c33',151)
            for v,hh,thick,tint in ((h-.79,.162,.294,LACQUER),(h-.595,.215,.237,PLASTER),(h-.36,.143,.344,LACQUER),
                                     (h-.202,.152,.414,TEAL),(h-.089,.113,.439,LACQUER)):
                m.box((0,-depth,v),(length*2+.866,thick,hh),tint)
    m.box((x,y,z+h-.037),(w*2+.56,b*2+.56,.224),BLACKWOOD)
    for k in (-1,1):
        for j in range(3):
            d.box((x+k*(w+.668),y,z+.253+j*.29),(.079,b*2+1.26,.074),LACQUER)


def ema(t,x,y,a=0):
    with t.d.at((x,y,0),a):
        d=t.d
        for s in (-1,1):d.box((s*1.962,0,1.124),(.148,.161,2.247),TIMBER,False)
        d.box((0,0,1.212),(3.867,.109,1.366),BLACKWOOD,False)
        for row in range(5):
            z=1.738-row*.256
            d.rod((-1.996,-.121,z+.094),(2.006,-.121,z+.094),.023,RATTAN,6)
            for j in range(17):
                if t.r.random()<.196:continue
                x1=-1.776+.221*j+t.r.uniform(-.029,.013)
                y1=-.158-t.r.random()*.03
                for s in (-1,1):d.rod((x1+s*.044,-.111,z+.101),(x1,y1,z),.005,RED,4)
                d.face([(x1-.094,y1,z-.126),(x1+.094,y1,z-.139),(x1+.094,y1,z-.012),(x1,y1,z+.032),(x1-.094,y1,z-.01)],RATTAN)
                if (row+j)%3==0:
                    print_at(d,(x1,y1-.003,z-.066),.148,.089,('家内安全','合格','良縁','大漁')[j%4],DARK,'e4be8d','brush',mode='bare')
                else:
                    d.ell((x1,y1-.006,z-.07),(.056,.004,.041),t.r.choice(('bb463c','d98549','b25535')),0)
        for s in (-1,1):
            d.slab([(-2.308,0,2.523),(2.308,0,2.523),(2.308,s*.416,2.213),(-2.308,s*.416,2.213)],.117,KAWARA,CEDAR)


def gravel(t,x1,x2,y1,y2,w):
    a=(x1,y1); b=(x2,y2)
    with t.m.at((x1,y1,.021),frame(a,b)):
        L=dist(a,b)
        t.m.box((L/2,0,-.025),(L,w,.048),('d7cbb1',DIRT))
        for s in (-1,1):
            t.d.box((L/2,s*(w*.5-.05),.028),(L,.096,.084),GRANITE)
        for i,(l,h) in enumerate(pairs(steps(0,L,1.274))):
            t.d.box(((l+h)/2,0,.01),(h-l-.025,w*.613,.05),('bfb9ad',ROCK))


def shrine(t):
    m,d=t.m,t.d
    if t.b.a==-100:
        return garden_shrine(t)
    t.keep(0,8.06,21.411,15.68)
    gravel(t,.71,0,-16.74,1.923,5.14)
    gravel(t,-19.6,19.67,-6.71,-6.71,2.935)
    for k in range(6):
        h=(k+1)*.163
        m.box((0,-2.227+k*.388,h*.5),(6.609,.395,h),GRANITE,True)
    m.box((0,8.06,.485),(21.436,16.316,.977),STONEWALL,True,top=BOARDWALK)
    worship(t,0,8.116,8.098,5.75,.981,4.925,True)
    irimoya(m,d,0,8.116,5.967,11.467,8.105,5.631,COPPER_TILE,LACQUER,1.066)
    # Forward worship canopy with a curved karahafu and a braided bell pull.
    for s in (-1,1):
        m.post(s*3.186,.746,.984,4.388,.221,LACQUER,12)
        t.place('sando/tokyo',s*3.186,.746,4.641,layer='craft')
        m.box((s*3.186,1.862,5.477),(.349,3.416,.297),CEDAR_RED)
        m.box((s*3.186,.74,1.204),(.567,.551,.459),DARK)
        t.place('sando/fox',s*4.134,-2.968,0,-s*.377,1.19,'landmark')
        with d.at((s*6.894,.632,.983)):
            railing(d,-3.334,3.334,0,0,1.06,LACQUER)
    karahafu(m,d,0,-.855,5.656,4.46,4.796,1.793,COPPER_TILE)
    print_at(d,(0,-1.011,6.167),.997,1.204,'風守',GILT,DARK,'brush',vert=True)
    offering(d,(0,1.23),.978)
    torii(m,(.405,-13.682,0),1.353)
    for s in (-1,1):
        for y in (-11.88,-8.426,-4.926):
            t.place('sando/toro',s*3.527,y,.002,.735,1.,'landmark')
            t.light(s*3.527,y,1.792,'ffb261',86,.243)
        for y in (-13,-9,-4,1.3,7.84,13.379):
            t.plant(s*t.r.uniform(13.654,18.497),y,t.r.choice(['cypress','somei','pine','maple']),t.r.uniform(.952,1.71),True)
        for y in (-9.489,-5.513):
            t.plant(s*9.439,y,'sakura' if y<-8 else 'pine',1.574,True)
        for j in range(19):
            t.bush(s*t.r.uniform(11.019,18.817),t.r.choice([t.r.uniform(-14,-8.24),t.r.uniform(-4.81,13.926)]),t.r.uniform(1.,2.02))
    ema(t,8.708,-1.053,-.195)
    ema(t,-8.737,-1.329,.197)
    t.border(('cypress','cypress','somei','pine'),3.85,True)
    t.person(-.793,.34,3.049,'artist',.991)
    t.person(8.614,-2.287,2.856,'traveller')
    t.view('wind-shrine','風守神社 · 参道',(-.739,-15.238,.047),(.21,.462,4.262))


def garden_shrine(t):
    m,d=t.m,t.d
    gravel(t,-7.803,-6.09,-16.473,15.05,3.507)
    gravel(t,-24.641,19.953,-3.088,-3.088,3.498)
    # A tunnel of small votive gates opens onto the festival courtyard.
    for j in range(8):
        torii(m,(-22.92+j*1.816,-3.088,.027),.702,pi/2)
    t.keep(8.01,5.143,15.998,13.65)
    m.box((8.01,5.143,.217),(14.117,11.637,.453),GRANITE,top=BOARDWALK)
    for k in range(3):
        m.box((8.01,-1.47+k*.338,.08*(k+1)),(4.67,.347,.158*(k+1)),GRANITE,True)
    m.block((8.01,5.143,.217),(14.117,11.637,.453),True)
    for s in (-1,1):
        for i in (-1,0,1):
            x=8.01+i*5.521
            y=5.143+s*4.826
            if not (s<0 and i==0):
                m.box((x,y,2.162),(.373,.373,4.15),LACQUER,False)
                t.place('sando/tokyo',x,y,3.511,0 if s<0 else pi,layer='craft')
    irimoya(m,d,8.01,5.143,4.368,8.413,7.284,3.719,COPPER_TILE,LACQUER)
    m.box((8.01,9.824,2.35),(11.25,.15,3.919),('f4dab2',BOARD),False)
    for s in (-1,1):
        d.post(8.012+s*3.921,7.085,.439,1.26,.219,BLACKWOOD)
        d.rod((8.012+s*3.921,6.511,1.839),(8.012+s*3.921,7.686,1.839),.753,RED,21)
        d.rod((8.012+s*3.921,6.49,1.839),(8.012+s*3.921,6.525,1.839),.734,ENAMEL,21)
    for x in (-16.53,-11.82):ema(t,x,1.381)
    for s in (-1,1):
        for v in (-12.51,-6.937,.073,6.63,10.825):
            t.place('sando/toro',-6.94+s*2.396,v,.014,.77,.851,'landmark')
            if v<-.8 or v>1.75:t.plant(-6.94+s*4.47,v,'keyaki' if v<0 else 'somei',1.113,True)
    for x in (1.541,8.01,14.479):
        for y in (-10.714,-6.39):m.post(x,y,0,3.81,.069,BLACKWOOD)
        lanterns(t,(x,-10.714,3.71),(x,-6.39,3.71),7,.349)
    for y in (-10.714,-6.39):
        lanterns(t,(1.541,y,3.712),(14.479,y,3.712),19,.479)
    for i in range(5):
        t.plant(22.481,1.413+i*4.115,'cypress',1.371)
    t.border(('keyaki','cypress','somei','maple'),4.593,True)


def pagoda(t):
    m,d=t.m,t.d
    t.keep(0,3,20.872,20.872)
    gravel(t,-.71,0,-16.385,-4.43,4.497)
    m.box((0,3,.439),(16.68,16.68,.895),STONEWALL,True,top=BOARDWALK)
    for i in range(6):m.box((0,-7.428+i*.385,.076*(i+1)),(5.44,.396,.15*(i+1)),GRANITE,True)
    for k in range(3):
        R=5.52-.723*k
        z=.889+k*6.137
        if k:
            m.box((0,3,z-.373),(2*R+2.214,2*R+2.214,.634),BLACKWOOD,top=LACQUER)
            for j in range(4):
                with d.at((0,3,z),j*pi/2):railing(d,-R-.978,R+.978,-R-.932,0,.854,LACQUER)
        worship(t,0,3,R,R,z,4.604)
        irimoya(m,d,0,3,z+4.629,R+3.473,R+3.473,3.032 if k!=2 else 5.173,OLD_TILE,LACQUER,1.149)
    m.post(0,3,22.834,9.948,.209,DARK,10,.112)
    for i in range(9):
        z=24.636+.623*i
        r=1.47-i*.092
        m.post(0,3,z,.144,r,BRASS,21,r*.681)
        m.loop((0,3,z),r,.059,DARK,24)
        m.post(0,3,z+.13,.148,r*.456,DARK,16)
    m.ell((0,3,31.566),(.436,.436,.884),GILT,2)
    m.post(0,3,32.187,1.381,.181,GILT,11,.014)
    for a,b in circle(4,pi/4):
        cable(d,(a*9.934,3+b*9.934,19.291),(0,3,30.741),2.648,.027,BRONZE,24)
        for j in range(3):
            t.plant(a*(18.972+j*2.058),3+b*(15.326+j*2.15),'cypress' if j!=1 else 'somei',1.58,True)
    for s in (-1,1):
        for y in (-12.67,-8.71,-4.31):
            if y< -7:t.place('sando/toro',s*3.25,y,0,.77,1.024,'landmark')
            t.plant(9.775*s,y,'somei' if y<-11 else 'pine',1.113,True)
    t.border(('cypress','somei','cypress','pine'),3.612,True)
    t.view('pagoda','光明寺 · 三重塔',(-9.46,-11.155,.021),(0,3,13.24))


def spring(t):
    # Onsen public forecourt includes a shared footbath, shoe lockers and tea room.
    m,d=t.m,t.d
    H=pavilion(t,-1.52,6.72,32.273,17.716,1,5.817,('ffe2bd',BOARD),CEDAR_RED,OLD_TILE,False,sills=1.387,bay=3.41,rise=4.436)
    y=-2.146
    gallery(m,-1.52,y,.035,33.15,2.376,3.632,BLACKWOOD,KAWARA,3.43)
    with m.at((-1.52,y,0)),d.at((-1.52,y,0)):
        karahafu(m,d,0,-3.226,4.076,5.016,4.24,2.039,KAWARA,BLACKWOOD)
        for s in (-1,1):
            m.box((s*3.708,-2.423,2.143),(.344,.343,4.283),BLACKWOOD,False)
            print_at(d,(s*2.747,-2.537,2.284),.63,1.552,'温泉' if s<0 else '営業中',BLACKWOOD[0],CREAM,'brush',vert=True,lit=True)
            d.post(s*2.747,-2.514,2.967,1.237,.036,BRASS)
        print_at(d,(0,-3.384,4.59),2.683,.971,'山吹温泉',CREAM,BLACKWOOD[0],'brush',lit=True)
        noren(d,(0,-2.637,2.597),INDIGO,' ゆ ',t.r)
        for i in range(6):
            x=(-1 if i<3 else 1)*(5.191+(i%3)*3.747)
            d.box((x,.765,1.27),(3.241,.636,2.31),CEDAR,False)
            for j in range(8):
                for k in range(5):
                    xx=x+(j-3.5)*.389
                    d.box((xx,1.114,.37+.449*k),(.371,.104,.411),RATTAN)
                    d.box((xx+.117,1.177,.387+.449*k),(.043,.041,.095),BRONZE)
        for s in (-1,1):
            table(d,(s*4.893,4.547,.12),5.334,.733,1.076,TIMBER)
            lamp(d,(s*3.696,4.673,3.97),1)
            for xx in (3.432,6.384,9.336,12.288):
                # The walkway, a tiled step and a shallow footrest lead down
                # into each bath. No solid volume under the surface of the water.
                u=s*xx
                d.box((u,11.219,.147),(2.688,5.398,.084),('c1b49f',TILE),True)
                d.box((u,11.219,.479),(2.449,5.106,.02),('6fbdbe',CRYSTAL))
                for edge in (-1,1):
                    d.box((u+edge*1.283,11.219,.358),(.12,5.398,.467),GRANITE,False)
                    d.box((u,11.219+edge*2.625,.356),(2.456,.14,.46),GRANITE,edge<0)
                for v,z in [(8.003,.287),(8.363,.437),(8.833,.432),(9.193,.308)]:
                    d.box((u,v,(z+.12)/2),(1.614,.364,z-.12),RATTAN,True)
                d.post(u+.822,8.349,.42,.896,.026,BRASS,10)
                d.rod((u+.822,7.833,1.166),(u+.822,9.23,1.036),.034,BRASS)
                d.post(s*xx,14.729,.13,.868,.043,BRONZE)
                d.rod((s*xx,14.728,.97),(s*xx,13.774,.97),.049,BRASS)
            # Two offset jambs per side shield the baths from the ticket desk.
            # The full corridor behind the wall is 1.15 m deep before the steps.
            for l,r in [(0,1.56),(3.34,15.83)]:
                d.box((s*(l+r)/2,6.821,1.471),(r-l,.143,2.696),('f2dcc0',BOARD),False)
            d.box((s*2.235,5.193,1.45),(2.732,.126,2.655),INDIGO,False)
            print_at(d,(s*2.28,5.115,1.588),.645,.784,'ゆ',CREAM,INDIGO,'brush')
            for k in range(4):
                u=s*(6.223+k*1.625)
                d.box((u,6.5,.503),(.933,.391,.722),GRANITE,False)
                d.ell((u,6.49,.847),(.345,.166,.073),ENAMEL,1)
                d.rod((u,6.661,.862),(u,6.661,1.851),.024,SILVER,7)
                d.rod((u,6.661,1.851),(u,6.257,1.726),.056,SILVER,7,.094)
            for j in range(4):
                u=s*(8.737+j*1.75)
                d.box((u,2.584,1.294),(1.713,.596,2.348),CEDAR,False)
                for k in range(3):
                    d.box((u,2.89,.55+.741*k),(1.664,.046,.702),RATTAN)
                    d.box((u+.61,2.934,.55+.741*k),(.111,.033,.044),BRASS)
            d.box((s*11.569,4.453,.338),(4.142,.481,.421),CEDAR,False)
    x,y=-21.913,11.07
    m.post(x,y,0,26.06,1.595,CLINKER,28,.693)
    m.block((x,y,8.687),(2.113,2.113,17.401))
    for h in (.353,3.406,9.802,17.893,22.785,25.731,26.09):
        m.post(x,y,h,.234,1.69-.901*h/26,IRON,24)
    for a in (-.241,.241):
        d.post(x+a,y-1.81,0,26.524,.037,IRON)
    for h in steps(.272,26.409,.363):
        d.rod((x-.241,y-1.81,h),(x+.241,y-1.81,h),.022,IRON,5)
        if h%2<.388:
            d.rod((x,y-1.81,h),(x,y-.734,h),.023,IRON,5)
    with d.at((x,y,0),pi/2):
        print_at(d,(0,-1.412,16.535),1.366,6.345,'山吹温泉',BLACKWOOD[0],CREAM,'brush',vert=True)
    for s in (-1,1):
        for j in range(3):
            x=8.921*s-1.566+(j-1)*2.506
            t.place('prop/bench',x,-4.083,0,0,1.058)
    for x in (-11.895,12.252):
        for i in (-1,1):
            d.box((x+i*2.56,-11.593,.372),(.492,7.143,.653),BOARDWALK,False)
        m.box((x,-11.593,.093),(4.692,7.214,.236),GRANITE,top=('7cc7c1',WATER),nav=True)
        for s in (-1,1):
            d.box((x,-11.593+s*3.435,.255),(4.816,.396,.511),GRANITE,False)
            for j in (-1,1):
                m.box((x+s*2.931,-11.593+j*3.59,1.762),(.226,.219,3.523),TIMBER,False)
        irimoya(m,d,x,-11.593,3.523,4.312,4.205,1.983,KAWARA,BLACKWOOD,.363,False)
        lanterns(t,(x-2.841,-15.21,3.468),(x+2.841,-15.21,3.468),9,.329,('fa7d43','ffeeb7'))
        t.person(x-2.596,-10.166,pi/2,'daily',.701,'seated')
    for x,y in ((-20.739,-11.304),(19.893,-6.012),(1.302,-14.937),(-2.743,-17.076)):
        t.plant(x,y,'maple' if y<-15 else 'somei',1.487,True)
    bicycle_row(t,17.9,-13.294,6,-pi/2)
    t.place('prop/drink0',-17.146,-2.843)
    t.place('prop/drink2',-15.821,-2.843)
    t.border(('cypress','maple','pine','somei'),4.26,True)
    t.view('onsen','山吹温泉 · 足湯',(5.81,-18.16,.032),(-1.51,-2.17,3.741))


def tea_lodge(t):
    m,d=t.m,t.d
    pavilion(t,-4.068,7.137,20.464,10.317,1,3.937,PLASTER,BLACKWOOD,KAWARA,True,floor=('d7c98c',TATAMI),sills=.34)
    m.box((-4.068,.577,.133),(21.809,3.662,.293),BOARDWALK,True)
    gallery(m,-4.068,1.99,.249,21.953,3.339,2.764,BLACKWOOD,KAWARA,3.785)
    noren(d,(-4.068,1.576,2.813),TEAL,'空見茶寮',t.r)
    for y in (4.337,8.192):
        for x in (-11.321,-7.786,-.134,3.721):
            table(d,(x,y,.131),1.573,.854,.35,BLACKWOOD)
            for s in (-1,1):
                d.box((x,y+s*.981,.184),(.64,.662,.09),('ab594a',BRUSH))
                cup(d,x+s*.499,y,.481,TEAL)
    for x in (-12.54,-8.136,.404,4.28):
        bench(d,x,.74,.282,2.219,False)
        d.box((x,.738,.744),(2.216,.489,.044),('c24230',BRUSH))
        t.place('sando/toro',x,-2.799,0,.76,.716,'landmark')
    for j in range(5):
        x=-15.31+j*3.173
        for k in range(7):
            y=-16.481+k*1.799
            if not t.valid(x,y,.9):continue
            d.box((x,y,.192),(1.432,1.879,.362),('947548',DIRT),True)
            for u in (-.513,.513):
                t.bush(x+u*.676,y,1.103,.26)
    gravel(t,5.191,-4.04,-17.991,-1.61,3.337)
    t.plant(3.174,-6.018,'somei',1.252,True)
    for x in (8,11.47,14.94):
        for y in steps(-12.641,12.66,4.231):t.plant(x,y,'lemon',1.12)
    t.person(.017,.665,.12,'reader',.767,'seated')
    t.border(('cypress','keyaki','somei','pine'),4.799,True)

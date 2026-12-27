"""Seaside FM 76.3. A live street studio replaces the ordinary shop counter."""
from service_frame import *

NAVY_PAINT='243d59'
HONEY='f6bd57'
LICORICE='282739'
RUBY='cf3f39'
STUDIO=('6d8292',BRUSH)
FOAM_BLUE=('3e5065',BRUSH)
ALUMINIUM='abb7c3'
ORANGE='e67c39'
SIGNAL=('fc4e3c',LIGHT)
LINE='fff4cb'


def mast(b):
    # Triangular mast straddling the roof beams. Alternating red/white bands
    # keep it legible beside the darker timber of the school on the next hill.
    m,d=b.roof,b.ridge
    with m.at((-2.274,-1.937,b.top)),d.at((-2.274,-1.937,b.top)):
        m.box((0,0,.319),(2.769,2.74,.614),GRANITE)
        def ring(t):
            r=1.512-1.145*t/9.
            return [(r*cos(a),r*sin(a),t+.513) for a in (-pi/2,pi/6,5*pi/6)]
        for i in range(6):
            col=RUBY if i%2==0 else ENAMEL
            a,c=ring(i*1.5),ring(i*1.5+1.5)
            for j in range(3):
                m.rod(a[j],c[j],.061,col,7)
                m.rod(a[j],a[j-1],.053,col,6)
                m.rod(a[j-1],c[j],.036,col,6)
                m.rod(a[j],c[j-1],.036,col,6)
                d.ell(c[j],(.086,.083,.112),col,1)
                if not i:
                    x,y,_=a[j]
                    m.post(x,y,.251,.468,.168,ALUMINIUM,9)
        m.post(0,0,9.497,.132,.696,RUBY,12)
        m.post(0,0,9.621,2.774,.061,ENAMEL,9)
        m.ell((0,0,12.429),(.101,.108,.134),SIGNAL,2)
        for j in range(3):
            z=9.979+.791*j
            for u,v in circle(3):
                m.rod((0,0,z),(u*.657,v*.657,z),.037,ENAMEL,7)
                m.post(.657*u,.657*v,z-.288,.593,.041,RUBY,8)
        for x in (-.212,.212):d.post(x,.123,.493,9.004,.024,ALUMINIUM)
        for z in steps(.598,9.44,.25):d.rod((-.211,.123,z),(.213,.123,z),.021,ALUMINIUM)
    # Roof relay dish, feed and three stays.
    with m.at((2.467,-2.586,b.top)):
        m.post(0,0,0,1.646,.109,ALUMINIUM)
        for u,v in circle(4):
            m.rod((u*.721,v*.721,.139),(0,0,1.037),.062,STEEL)
        p=(0,0,1.742)
        m.rod(p,(0,-.322,2.101),.027,ENAMEL,32,1.228)
        m.rod((0,-.363,2.137),(0,-.411,2.182),1.214,ALUMINIUM,32,1.208)
        for i in (0,1,2):
            x,y=cos(i*tau/3),sin(i*tau/3)
            m.rod((x*1.203,-.415+y*.889,2.178+y*.799),(0,-1.201,2.893),.022,GUN)
        m.rod((0,-1.102,2.791),(0,-1.286,3.012),.103,NAVY_PAINT,12)


STEEL='6a7b89'


def turntable(m,p):
    with m.at(p):
        m.box((0,0,.034),(.531,.43,.068),LICORICE)
        m.post(-.027,0,.068,.036,.189,ALUMINIUM,36)
        m.post(-.027,0,.104,.009,.178,'20212b',36)
        for k in range(4):m.loop((-.027,0,.113),.074+.03*k,.0016,HUB,36)
        m.post(-.027,0,.11,.008,.061,RUBY,18)
        m.post(-.027,0,.11,.021,.009,ENAMEL,9)
        m.post(.212,.122,.067,.069,.038,ALUMINIUM,9)
        m.line([(.212,.122,.119),(.19,.106,.151),(.108,-.062,.132)],.006,ALUMINIUM)
        m.box((.109,-.06,.135),(.023,.043,.023),HONEY)
        m.post(-.231,-.161,.069,.014,.023,SIGNAL)


HUB='404454'


def mixer(m,x,y,z):
    with m.at((x,y,z)):
        m.box((0,0,.068),(1.231,.719,.136),FOAM_BLUE)
        for s in (-1,1):m.box((s*.627,0,.074),(.063,.756,.148),OAK)
        for j in range(12):
            x=.09*(j-5.5)
            m.box((x,-.131,.139),(.014,.31,.009),LICORICE)
            m.box((x,.298,.139),(.061,.085,.01),('6be3cb',LIGHT) if j<10 else SUN)
            for i in range(4):
                m.post(x,.049+i*.054,.14,.037,.018,(HONEY,ENAMEL,TEAL,RUBY)[i],8)
            m.box((x,-.132+.082*cos(j*2.79),.152),(.053,.052,.022),CREAM if j%4 else ORANGE)
            m.box((x,-.309,.139),(.043,.026,.011),SIGNAL if j in (2,4,8) else ENAMEL)


SUN=('ffc33e',LIGHT)


def headphones(m,p):
    x,y,z=p
    curve(m,(x,y,z),.138,.178,GUN,width=.026,depth=.069)
    curve(m,(x,y,z-.009),.124,.175,HONEY,width=.016,depth=.059)
    for s in (-1,1):
        m.rod((x+.093*s,y,z),(x+.147*s,y,z),.079,LICORICE,14)
        m.rod((x+.146*s,y,z),(x+.159*s,y,z),.061,ALUMINIUM,14)


def mic(m,p,s):
    x,y,z=p
    a=(x,y,z+.15)
    b=(x+s*.089,y-.033,z+.529)
    c=(x+s*.483,y+.007,z+.378)
    m.post(x,y,z,.088,.071,LICORICE,12,.038)
    m.rod((x,y,z),a,.021,ALUMINIUM,7)
    for f in (-.021,.021):
        m.line([vadd(k,(0,0,f)) for k in (a,b,c)],.008,GUN)
    for j in (a,b,c):m.ell(j,(.021,.034,.038),GUN,1)
    m.post(c[0],c[1],c[2]-.136,.141,.031,ALUMINIUM,10)
    m.ell((c[0],c[1],c[2]-.135),(.067,.073,.087),RUBY if s>0 else SUN,2)
    m.loop((c[0],c[1],c[2]-.117),.068,.009,GUN,14)
    m.line([c,b,(x+.114,y+.074,z+.314),(x-.02,y+.117,z+.013),(x-.162,y+.108,z+.007)],.007,LICORICE)


def speaker(m,p,a=0):
    with m.at(p,a):
        m.box((0,0,.243),(.334,.26,.486),LICORICE)
        m.rod((0,-.131,.164),(0,-.155,.164),.118,GUN,18,.116)
        m.loop((0,-.157,.164),.101,.012,ALUMINIUM,22,'y')
        m.ell((0,-.147,.164),(.054,.027,.054),LICORICE,1)
        m.rod((0,-.131,.375),(0,-.153,.375),.052,ALUMINIUM,14)
        m.rod((0,-.137,.375),(0,-.156,.375),.036,GUN,14)
        m.box((.117,-.133,.403),(.017,.01,.016),SUN)


def foam(m,n):
    for i in range(n):
        x=(i-(n-1)/2)*.51
        m.box((x,0,1.544),(.49,.077,1.912),FOAM_BLUE)
        for j in range(4):
            for k in range(6):
                t=.817+j*.471
                mat=shade(FOAM_BLUE,.91+.158*((i+j)%2))
                if (i+j)%2:
                    m.box((x+(k-2.5)*.081,-.054,t),(.065,.077,.451),mat)
                else:
                    m.box((x,-.054,t+(k-2.5)*.077),(.469,.077,.059),mat)


def studio(b):
    m=b.room
    r=b.random
    with m.at((0,0,SILL)):
        with m.at((-3.759,.08,0),pi*.5):
            shelves(m,(0,0,0),4.339,r,'book',5)
        with m.at((2.37,.037,0),-pi/2):
            foam(m,9)
        with m.at((-2.194,3.965,0)):
            foam(m,6)
        # The programme desk faces the glass and the street. Guest controls
        # sit on the short return, the operator faces the corner speakers.
        m.box((-2.125,-2.799,.748),(3.006,1.113,.111),OAK,top=HINOKI)
        m.box((-1.287,-1.737,.748),(1.107,1.331,.111),OAK,top=HINOKI)
        for x,y,w,d in ((-2.125,-2.799,3.003,1.113),(-1.287,-1.737,1.107,1.331)):
            for s in (-1,1):m.box((x+s*(w*.5-.121),y,.351),(.121,d-.101,.693),BLACKWOOD)
            m.block((x,y,.389),(w,d,.779))
        chair(m,(-2.499,-1.831,0),.23,c=FOAM_BLUE)
        chair(m,(-1.258,-.602,0),-.219,c=STUDIO)
        with m.at((-2.479,-2.712,.805),pi):mixer(m,0,0,0)
        turntable(m,(-1.319,-2.761,.805))
        mic(m,(-3.18,-2.237,.809),1)
        mic(m,(-.872,-1.092,.806),-1)
        speaker(m,(-3.39,-3.194,.809),pi+.417)
        speaker(m,(-.821,-3.021,.809),pi-.392)
        paper(m,(-1.311,-1.611,.806),a=.117)
        cup(m,-1.011,-1.646,.809,JADE)
        m.post(-3.371,-2.428,.81,.419,.022,GUN)
        headphones(m,(-3.372,-2.427,1.081))
        m.box((-2.643,-2.672,.522),(2.04,.128,.459),FOAM_BLUE)
        plate(m,(-2.235,-3.379,.514),1.497,.272,'FM  76.3',HONEY,NAVY_PAINT,lit=True)
        # Backlit soundproof partition to the small production library.
        m.box((-2.486,2.689,.519),(3.266,.157,1.038),OAK,False)
        m.box((-2.486,2.689,2.423),(3.266,.157,.787),STUDIO,False)
        for x in (-4.083,-3.147,-1.837,-.904):m.box((x,2.672,1.641),(.094,.18,1.669),OAK)
        m.box((-2.49,2.716,1.516),(3.222,.012,1.026),AQUA)
        table(m,(-2.092,1.214,0),2.418,.778,.763,OAK)
        for x in (-2.916,-2.354):
            turntable(m,(x,1.208,.766))
        mic(m,(-1.321,1.193,.768),-1)
        headphones(m,(-1.282,1.246,.857))
        plate(m,(-2.438,2.581,2.256),1.532,.276,'ON   AIR',PARCHMENT,RUBY,lit=True)
        lounge(m,('b8664e',BRUSH))
    office(b,1,NAVY_PAINT)
    b.visit('进直播间','海岸电台调音台',[(0,-1.024),(-.253,-.588)],(-2.256,-2.527,1.157))
    b.view('onair','風待放送局 · FM 76.3',(-.295,-.251,SILL),(-1.995,-2.881,1.327))


def build(b):
    tile=('739597',TILE)
    plaster=('fee2a4',LIME)
    b.skeleton(tile,plaster,NAVY_PAINT,tile=('ca985d',PLANK))
    b.door(NAVY_PAINT,bars=1,stained=False,panel=.289)
    b.front(0,tile,NAVY_PAINT,[(-2.531,2.961,.303,2.343,2),(2.623,2.638,.454,2.338,3)],skirt=ALABASTER)
    b.front(1,plaster,NAVY_PAINT,[(-2.623,2.333,.671,2.028,3),(.677,3.52,.671,2.028,5)],skirt=HONEY)
    b.flat(plaster,NAVY_PAINT)
    m=b.trim
    m.box((0,-D-.366,2.912),(8.982,.834,.31),NAVY_PAINT)
    m.box((0,-D-.413,3.132),(9.024,.894,.13),HONEY)
    m.box((0,-D-.374,2.688),(9.011,.837,.07),ORANGE)
    plate(b.sign,(-2.615,-D-.841,2.905),3.381,.322,b.name,NAVY_PAINT,HONEY,style='heavy',edge=HONEY)
    plate(b.sign,(2.517,-D-.824,2.919),2.717,.315,'FM 76.3',HONEY,NAVY_PAINT,lit=True,edge=HONEY)
    m.box((3.35,-D-.237,4.821),(1.518,.359,3.768),NAVY_PAINT)
    for j in range(9):
        m.box((2.789+.141*j,-D-.445,4.872),(.087,.044,.396+2.173*abs(cos(j*1.099))),SIGNAL if j%4==0 else SUN)
    m.box((-.729,-D-.398,5.432),(7.271,.647,.167),NAVY_PAINT)
    for j in range(13):
        x=-4.038+j*.528
        z=6.134+.144*sin(j*.894)
        m.post(x,-D-.176,z-.321,.64,.031,STEEL)
        m.post(x,-D-.186,z-.024,.125,.047,HONEY)
    for j in range(4):
        x=-2.41-.637+j*.453
        m.post(x,-D-.351,2.967,.278,.02,ALUMINIUM)
        m.rod((x,-D-.378,3.189),(x,-D-.735,3.462),.026,GUN)
    m.box((-2.393,-D-.743,3.515),(2.452,.169,.628),GUN)
    plate(b.sign,(-2.393,-D-.871,3.505),2.279,.479,'ON   AIR',PARCHMENT,RUBY,edge=HONEY,lit=True)
    m.rod((1.067,-D-.179,2.383),(1.067,-D-.445,2.383),.136,SIGNAL,16)
    b.light((-2.437,-D-.526,2.295),72)
    b.light((1.497,-D-.394,2.314),38)
    mast(b)
    studio(b)

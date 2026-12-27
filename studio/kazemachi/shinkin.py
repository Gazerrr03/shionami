"""Wind savings bank • fluted loggia, tide crest and neighbourhood archive."""
from service_frame import *

PORPHYRY=('dbc6a2',LIME)
BLONDE=('ece0c6',LIME)
PEAT='2f4a4a'
SOLID='738187'
METAL_COPING=('466d6c',METAL)
KNOT='8e6441'


def portico(b):
    m,d=b.trim,b.ridge
    h=b.top
    for x in (-3.902,-1.291,1.291,3.902):
        y=-D-.615
        m.box((x,y,.474),(.753,.741,.921),PORPHYRY,False)
        m.box((x,y,.132),(.862,.852,.253),GRANITE,False)
        m.box((x,y,.933),(.837,.81,.161),BLONDE)
        m.post(x,y,.949,.216,.399,PORPHYRY,18,.329)
        m.post(x,y,1.065,4.411,.281,BLONDE,24,.223)
        for u,v in circle(18):
            m.rod((x+u*.272,y+v*.272,1.168),(x+u*.213,y+v*.213,5.445),.029,IVORY,6)
        for z,r,a,c in ((1.159,.344,.063,BLONDE),(1.242,.301,.067,IVORY),
                        (5.282,.301,.055,KNOT),(5.33,.307,.182,PORPHYRY),
                        (5.521,.367,.112,BLONDE)):
            m.post(x,y,z,a,r,c,24)
        m.box((x,y,5.628),(.736,.719,.173),BLONDE)
        for s in (-1,1):
            m.loop((x+.214*s,y-.307,5.447),.092,.027,IVORY,18,'y')
    m.box((0,-D-.516,h-.271),(8.994,1.168,.633),PORPHYRY)
    cornice(m,0,-D-1.068,h+.151,8.923,BLONDE,PORPHYRY,.87)
    m.box((0,-D-.557,h+.214),(9.099,1.251,.207),IVORY)
    plate(b.sign,(0,-D-1.159,h-.286),5.776,.484,'風 待 信 用 金 庫',PEAT,'eadab9',edge=PORPHYRY,style='brush')
    plate(b.sign,(0,-D-.334,2.827),2.275,.338,'K A Z E    B A N K',CREAM,PEAT,edge=BRASS)
    for x in (-2.641,2.641):
        m.box((x,-D-.36,3.206),(2.223,.495,.115),PORPHYRY)
        for dx in steps(-.91,.91,.171):m.post(x+dx,-D-.531,3.269,.488,.026,GUN,6)
        m.box((x,-D-.53,3.783),(2.049,.083,.074),BRASS)
    # Raised tympanum and shallow roof.
    y=-D-1.185
    front=[(-4.291,y,h+.277),(4.291,y,h+.277),(0,y,h+1.587)]
    b.roof.face(front,PORPHYRY)
    for s in (-1,1):
        a,u=(s*4.409,y,h+.322),(0,y,h+1.712)
        b.roof.slab([a,u,vadd(u,(0,2.326,0)),vadd(a,(0,2.326,0))],.141,METAL_COPING)
        m.beam(a,u,.248,.111,IVORY)
        m.beam(vadd(a,(0,-.047,-.138)),vadd(u,(0,-.047,-.138)),.159,.128,BLONDE)
        # Two branching wheat ears.
        for j in range(8):
            x=s*(.622+j*.195)
            t=h+.71-.022*j
            m.rod((x,y-.072,t),(x+s*.196,y-.072,t-.024),.011,KNOT,6)
            m.rod((x,y-.078,t),(x+s*.195,y-.078,t+.105),.061,BRASS,7,.021)
            m.rod((x,y-.078,t),(x+s*.162,y-.078,t-.15),.059,BRASS,7,.019)
    m.rod((0,y,h+.883),(0,y-.148,h+.883),.462,PEAT,30)
    m.loop((0,y-.161,h+.883),.431,.035,BRASS,32,'y')
    for k in range(3):
        pts=[(.354*j/10,y-.172,h+.788+k*.116+.079*sin(j*.459)) for j in range(-10,11)]
        m.line(pts,.028,BRASS)
    with b.roof.at(yaw=pi/2),d.at(yaw=pi/2):
        gabled(b.roof,d,D,A,h+.213,1.396,METAL_COPING,PORPHYRY,PEAT,hip=3.28,over=.196,clay=False)
    for x in (-1.289,1.289):
        brass_lamp(m,x,-D-.923,1.963,.15)
        b.light((x,-D-1.137,1.877),38)


def teller(m,p):
    with m.at(p):
        m.box((0,0,.76),(.833,.624,1.529),ENAMEL,False)
        m.box((0,-.321,.683),(.767,.113,1.227),SOLID)
        m.box((0,-.386,.381),(.622,.024,.433),GUN)
        m.box((0,-.376,1.209),(.703,.088,.422),GUN)
        m.box((0,-.431,1.222),(.551,.033,.31),('c6e7db',LIGHT))
        for j in range(3):
            m.box((0,-.457,1.295-.068*j),(.419,.011,.031),('5aa9a0',LIGHT))
        m.box((0,-.487,.956),(.746,.397,.119),ENAMEL,False)
        m.box((.166,-.517,1.019),(.228,.174,.034),GUN)
        for i in range(3):
            for j in range(3):
                m.box((.089+.064*i,-.579+.054*j,1.043),(.042,.036,.022),HANA)
        m.box((-.102,-.492,1.019),(.237,.063,.017),PEAT)
        m.box((0,-.434,.776),(.509,.099,.076),JADE)
        plate(m,(0,-.359,1.599),.793,.203,'ATM',CREAM,TEAL,lit=True)
        for s in (-1,1):m.box((s*.43,-.172,1.007),(.033,1.012,2.004),IVORY,False)


def vault(m):
    # The old safe deposit vault is on display behind the tellers.
    with m.at((-2.425,4.054,0)):
        m.box((0,.171,1.401),(3.392,.512,2.812),PORPHYRY,False)
        m.box((0,-.116,1.308),(2.457,.221,2.57),GUN,False)
        m.box((0,-.246,1.303),(2.32,.087,2.419),SILVER)
        m.rod((0,-.281,1.303),(0,-.384,1.303),1.091,GUN,48)
        m.rod((0,-.385,1.303),(0,-.454,1.303),1.008,SOLID,48)
        for r in (.346,.831,.983):
            m.loop((0,-.467,1.303),r,.019,BRASS if r<.9 else SILVER,48,'y')
        for u,v in circle(18):
            m.rod((u*.913,-.443,1.303+v*.913),(u*.913,-.484,1.303+v*.913),.044,ENAMEL,6)
        for k in (-1,1):
            for j in (-1,1):m.post(k*1.111,-.351,1.2+j*.704,.308,.078,GUN,10)
        m.rod((0,-.417,1.303),(0,-.687,1.303),.128,BRASS,14)
        m.loop((0,-.686,1.303),.513,.039,GUN,42,'y')
        for u,v in circle(6):
            m.rod((0,-.676,1.303),(u*.531,-.681,1.303+v*.531),.023,BRASS)
            m.ell((u*.511,-.691,1.303+v*.511),(.048,.071,.044),BRASS,1)
        plate(m,(0,-.127,2.633),1.464,.149,'旧 金 庫 室',GOLD,PEAT)
    for x in (-3.562,-2.461,-1.241):
        m.post(x,2.64,0,.117,.117,GUN,14,.061)
        m.post(x,2.64,.07,.756,.024,SOLID,8)
        m.ell((x,2.64,.828),(.051,.053,.053),BRASS,2)
    for x in (-3.562,-2.461):
        m.line([(x+j*.111,2.639,.817-.193*sin(pi*j/10)) for j in range(11)],.017,CORD)
    m.block((-2.408,2.755,1.183),(2.612,1.579,2.366))


CORD='a44133'


def build(b):
    b.skeleton(PORPHYRY,BLONDE,PEAT,tile=('e1ded1',TILE))
    b.door(PEAT,stained=False,bars=3)
    b.front(0,PORPHYRY,PEAT,[(s*2.566,1.842,.494,2.576,3) for s in (-1,1)],
            panels=True,skirt=GRANITE,arch=.559)
    b.front(1,BLONDE,PEAT,[(s*2.574,1.929,.588,2.427,3)for s in (-1,0,1)],arch=.468,panels=True)
    portico(b)
    counter(b,'預 金　・　ご 送 金',PEAT,wood=ROSEWOOD,glass=True)
    m=b.room
    with m.at((0,0,SILL)):
        lounge(m,('617e64',BRUSH))
        with m.at((-3.696,-1.979,0),pi/2):
            for x in (-.942,0,.942):teller(m,(x,0,0))
        table(m,(-1.271,-1.992,0),.634,2.445,.886,OAK)
        for y in (-2.871,-2.091,-1.398):
            paper(m,(-1.269,y,.886),a=1.542,ink=JADE)
            pen(m,-1.473,y+.296,.889,PEAT)
        with m.at((2.419,-.599,1.572),-pi/2):
            m.box((0,0,0),(2.931,.068,1.017),PEAT)
            for j in range(3):
                print_at(m,((j-1)*.888,-.043,0),.602,.876,('町の貯金','夏の便り','旧金庫室')[j],
                         PEAT,('f5dfa6','ffe9da','eef3d2')[j],mode='poster')
        cabinets(m,2.652,-2.292,4.153,mat=PEAT)
    with m.at((0,0,SILL+LEVEL)):
        vault(m)
        with m.at((-3.91,-.612,0),pi/2):
            cabinets(m,3.53,0,0,mat=SOLID,rows=7,cols=8)
        with m.at((2.133,-.397,0),-pi/2):
            cabinets(m,3.494,0,0,mat=SOLID,rows=7,cols=8)
        for j in range(2):
            table(m,(-2.061,-.575-1.616*j,0),1.884,1.096,.91,ROSEWOOD)
            for x in range(5):
                for y in range(3):
                    u,v=-2.751+.344*x,-.931+.357*y-1.616*j
                    m.box((u,v,.921),(.283,.287,.032),PEAT)
                    m.post(u,v,.937,.029,.084,BRASS if (y+x+j)%2 else SILVER,10+4*j)
                    m.loop((u,v,.963),.055,.006,KNOT,14)
            for x in (-2.971,-1.156):m.box((x,-.575-1.616*j,1.101),(.026,1.096,.392),BRASS)
            for y in (-1.109,-.041):
                m.box((-2.061,y-1.616*j,1.289),(1.843,.021,.023),BRASS)
            m.face([(x,y-1.616*j,1.289) for x,y in ((-2.971,-1.109),(-1.156,-1.109),
                                                     (-1.156,-.041),(-2.971,-.041))],('b3d4d9',CRYSTAL))
    b.visit('看老金库','二楼钱币展与老金库',[(3.35,-3.39),(3.35,3.018,1),(0,3.018,1),
            (0,1.165,1),(-1.715,1.165,1)],(-2.398,3.661,4.37),deck=1)

"""The station police box. Its ward map is redrawn from the town plan."""
from service_frame import *

BLUE='253951'
MIST=('cae0dc',TILE)
BLUE_TILE=('404d63',TILE)
STEEL=('3f5b6b',METAL)
BEACON=('ff412e',LIGHT)
HAT='293552'


def mapboard(m,b,width,height,inside):
    from plan import warp,V,MAIN
    backing=('bcdfce',BRUSH)
    m.box((0,0,0),(width+.093,.104,height+.107),BLUE)
    m.box((0,-.053,0),(width,.017,height),'70a3cb')
    for x in (-1,1):m.box(((width*.5+.014)*x,-.084,0),(.036,.042,height+.078),BRASS)
    w,h=width*.49,height*.46
    def draw(x,y,offset):return (x*w/465,-.067-offset,(y-212)*h/292)
    def street(a,tone,thick):
        for l,r in pairs([draw(*p,.009) for p in a]):
            m.beam(l,r,.004,thick,tone)
    for u,t in pairs(steps(-435,435,31.)):
        corners=[draw(*warp(x,y),.002) for x,y in [(u,-19),(t,-19),(t,435),(u,435)]]
        m.face(corners,backing)
    for i,y in enumerate(V):
        street([warp(u,y) for u in steps(-423,423,32)],ENAMEL if i%3 else GOLD,width*.0091)
    for u in MAIN:street([warp(u,y) for y in steps(-4,425,46)],PARCHMENT,width*.008)
    for p in b.raw['precincts']:
        x,y,_=p['center']
        if abs(x)>420 or not -36<y<461:continue
        m.box(draw(x,y,.026),(width*.022,.004,.017*height),JADE)
    x,y,z=draw(*b.origin[:2],.035)
    m.rod((x,y,z),(x,y-.008,z),width*.019,'d13d29',14)
    m.loop((x,y,z),width*.041,.005,RUST,24,'y')
    m.box((0,-.115,-height*.486),(width,.026,.073),BLUE)
    print_at(m,(0,-.131,-height*.484),.794,.059,'風 待 町　案 内 図',CREAM,BLUE,mode='bare')
    if not inside:m.block((0,0,0),(width,.151,height))


def red_lamp(b,p,r):
    m=b.trim
    with m.at(p):
        m.post(0,0,-r*1.49,.19,r*.787,BLUE,14)
        m.post(0,0,-r*1.094,.073,r*.914,CHROME,14)
        m.ell((0,0,0),(r,r,r*1.191),BEACON,3)
        m.loop((0,0,0),r,.011,SEAL,20)
        m.post(0,0,r*1.126,.029,r*.366,RUST)
    b.light(p,31,'ff5945',.312)


CHROME='c3d2d3'


def street(b):
    m,d=b.trim,b.ridge
    # Dark tiled apron, big white wall, and a stepped double gable.
    b.skeleton(MIST,IVORY,BLUE,tile=('c7ccc7',TILE))
    b.door(BLUE,bars=2,stained=False)
    b.front(0,MIST,BLUE,[(-2.45,2.391,.692,2.3,4),(2.965,1.857,.707,2.3,3)],
            panels=False,skirt=BLUE_TILE)
    b.front(1,IVORY,BLUE,[(-2.763,1.496,.826,2.341,2),(-.12,2.509,.826,2.341,4),
                        (2.667,1.51,.826,2.341,2)],panels=True,skirt=BLUE)
    with b.roof.at(yaw=pi/2),d.at(yaw=pi/2):
        gabled(b.roof,d,D,A,b.top+.169,2.157,STEEL,IVORY,BLUE,hip=3.011,over=.427,clay=False)
    with b.roof.at((-.187,-3.144,b.top)),d.at((-.187,-3.144,b.top)):
        b.roof.box((0,0,.289),(3.149,3.485,.641),IVORY)
        gabled(b.roof,d,1.59,1.792,.521,1.435,STEEL,IVORY,BLUE,over=.254,clay=False)
        for j in range(5):
            d.box((0,-1.926,.74+j*.12),(1.318-.18*j,.066,.057),HAT)
        for x in (-1.379,1.379):
            d.box((x,-1.739,.067),(.118,.197,.843),BLUE)
    for s in (-1,1):
        # Dark charcoal return piers and a distinct blue coping under the eave.
        for x in (1.642,3.972):
            m.box((x*s,-D-.141,4.721),(.106,.197,2.984),BLUE)
        m.box((3.974*s,-D-.159,1.537),(.401,.277,2.936),BLUE_TILE)
        m.box((s*2.55,-D-.254,.347),(3.211,.15,.524),BLUE_TILE)
        m.box((s*2.538,-D-.251,.574),(3.193,.195,.046),CHROME)
        x=2.702*s
        m.box((x,-D-.225,3.93),(1.922,.38,.064),SILVER)
        for j in range(9):
            m.box((x+(j-4)*.209,-D-.377,4.306),(.029,.054,.764),BLUE)
        m.box((x,-D-.381,4.723),(1.924,.071,.065),BLUE)
    for y,z,width,h,col in ((.29,6.207,8.916,.226,BLUE),(.509,2.867,8.926,.623,BLUE),(.558,3.231,9.012,.104,CHROME)):
        m.box((0,-D-y,z),(width,y*2,h),col)
    for i in range(4):
        x=(i-1.5)*.542
        print_at(b.sign,(x,-D-1.024,2.932),.428,.411,b.name[i],PARCHMENT,BLUE,'heavy',mode='bare',lit=True)
    print_at(b.sign,(0,-D-1.027,2.647),1.4,.112,'K  O  B  A  N',PARCHMENT,BLUE,mode='bare',lit=True)
    red_lamp(b,(0,-D-.923,3.692),.222)
    b.light((0,-D-.618,2.414),49)
    for f in (-1,1):
        b.light((f*2.468,-D-.613,2.465),46,'ffeec5')
        m.box((f*2.419,-D-.63,2.556),(1.831,.228,.049),BULB)
    for z in (3.428,4.814):m.box((-3.975,-D-.718,z),(.048,1.342,.059),BLUE)
    m.box((-3.98,-D-.984,4.128),(.217,.737,1.759),BLUE)
    for side in (-1,1):
        with m.at((-3.977,-D-.992,4.116),side*pi/2):
            print_at(m,(0,-.124,0),.681,1.677,'交番',BLUE,CREAM,'heavy',vert=True,lit=True)
    red_lamp(b,(-3.975,-D-.983,5.305),.187)
    with b.sign.at((-2.513,-D-.471,1.681)):
        mapboard(b.sign,b,1.831,1.257,False)
    # Police bicycle, luggage pad and books of lost property.
    with m.at((2.813,-D-.615,.023),-.061):
        bike(m,'eeeae1')
        m.box((-.55,0,.723),(.442,.254,.064),BLUE)
        m.box((-.552,0,.866),(.324,.137,.237),IVORY)
        m.box((-.552,0,.969),(.339,.149,.053),BLUE)
        m.rod((.703,-.041,.724),(.77,-.041,.724),.062,BULB)
    for x in (-2.99,-2.032):m.post(x,-D-.429,.057,.962,.034,BLUE,7)
    # Residential-scale mast, away from the power line at the street.
    m=b.roof
    m.post(2.041,.856,b.top,4.562,.048,SILVER)
    for z in (b.top+3.574,b.top+3.912,b.top+4.212):
        m.rod((1.361,.856,z),(2.722,.856,z),.022,SILVER,6)


def property_room(b):
    m=b.room
    counter(b,'道 案 内　・　ご 相 談',BLUE,wood=('a3704b',PLANK))
    with m.at((0,0,SILL)):
        lounge(m,('587685',BRUSH))
        with m.at((-3.938,-1.787,1.669),pi/2):mapboard(m,b,2.666,1.422,True)
        with m.at((-3.511,-1.86,0),pi/2):
            table(m,(0,0,0),2.82,.612,.783,CEDAR)
            for x in (-.746,.173,.76):
                paper(m,(x,.01,.785),a=x*.177)
            pen(m,-.119,.162,.786,BLUE)
            for i in range(4):
                m.box((.964,.092,.804+i*.038),(.237,.311,.041),SPINES[i])
        with m.at((-2.467,-4.011,0)):
            # A stand for umbrellas recovered from the station.
            m.box((0,0,.257),(1.716,.494,.514),BLUE_TILE,False)
            m.box((0,0,.523),(1.764,.513,.061),GUN)
            for i in range(6):
                x=-.691+i*.271
                a=.243 if i%2 else -.104
                m.post(x,.017,.47,.468,.089,b.random.choice(FABRICS),12,.026)
                m.post(x,0,.652,.416,.014,CHROME)
                curve(m,(x+.053,0,1.065),.054,.071,OAK,.02,.022,steps=8)
                m.post(x+.106,0,1.009,.068,.011,OAK)
            plate(m,(0,-.262,.283),1.351,.168,'お と し も の',CREAM,BLUE)
        cabinets(m,2.994,-2.395,4.222,mat='728492',rows=5)
        with m.at((2.411,.63,0),-pi/2):
            m.box((0,0,1.574),(2.326,.041,1.053),BLUE)
            for i in range(3):
                print_at(m,((i-1)*.734,-.027,1.576),.657,.928,('交 通 安 全','迷 い 猫','夏 祭 り')[i],
                         BLUE,('ffd995','f0e7ce','c7dfea')[i],mode='poster')
    office(b,1,'647a91')
    b.visit('问路','交番管内图与失物招领',[(0,-1.61),(-1.729,-1.61)],(-3.911,-1.808,1.619))


def build(b):
    street(b)
    property_room(b)

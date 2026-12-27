"""The watchtower, bell, hose bay, speed dial and ready room of Higashi."""
from service_frame import *
from pumper import carrier,chrysanthemum,redlight,CHERRY,CARMINE,CHROME,BEACON

BAY=('9c4f39',BRICK)
SAFETY='efc148'
PILLAR=('f6edd9',LIME)
ZINC=('657681',METAL)
PIPE='92382b'
SUNSET=('ff9645',LIGHT)


def watch(b):
    # A tapered iron watchtower on the reinforced core. The ladder passes
    # two platforms and continues through the opening into the lookout.
    m,d=b.roof,b.ridge
    with m.at((2.378,-2.921,b.top)),d.at((2.378,-2.921,b.top)):
        z0=.159
        def pt(side,j,t):
            x=1.103-.076*t
            y=1.248-.071*t
            return (x*(-1 if j==0 else 1),y*side,t+z0)
        for s in (-1,1):
            for j in range(2):
                x,y,z=pt(s,j,0)
                m.box((x,y,.234),(.34,.37,.451),GRANITE)
                m.box((x,y,.469),(.319,.345,.076),PIPE)
                m.beam(pt(s,j,0),pt(s,j,7.911),.108,.112,CHERRY)
            for k,t in enumerate(steps(.38,7.813,1.583)):
                if k==0:continue
                f=(t-.38)/k
                for j in range(2):
                    a,c=(pt(s,0,t-f),pt(s,1,t-f)) if not j else (
                        pt(-1,0 if s<0 else 1,t-f),pt(1,0 if s<0 else 1,t-f))
                    e,g=(pt(s,0,t),pt(s,1,t)) if not j else (
                        pt(-1,0 if s<0 else 1,t),pt(1,0 if s<0 else 1,t))
                    color=PIPE if k%2==0 else CHERRY
                    m.beam(a,c,.081,.073,PIPE)
                    m.beam(a,g,.051,.067,color)
                    m.beam(c,e,.049,.047,color)
                    d.ell(along(a,g,.502),(.047,.048,.058),ENAMEL,1)
                    d.ell(c,(.094,.11,.137),CHERRY,1)
        for x in (-.337,.161):
            m.post(x,.424,.077,8.727,.026,ENAMEL,7)
        for z in steps(.236,8.541,.281):d.rod((-.341,.424,z),(.17,.424,z),.023,ENAMEL,7)
        for z in (2.784,5.435,7.253):
            m.box((0,-.339,z),(1.42,.832,.115),ZINC)
            for i in (-1,1):d.rod((-.549,.383,z),(i*.568,-.62,z),.038,ZINC)
        for z in (5.005,5.824):
            for k in range(8):
                a=tau*k/8
                d.rod((-.091+.452*cos(a),.422+.433*sin(a),z),
                      (-.091+.452*cos(a+.78),.422+.433*sin(a+.78),z),.014,ENAMEL)
        m.box((0,0,7.97),(2.138,2.389,.164),PIPE)
        for s in (-1,1):
            for j in (-1,1):
                m.post(s*.687,j*.794,8.,1.938,.066,CHERRY)
                d.beam((s*.684,j*.786,9.327),(s*1.084,j*.786,9.746),.069,.069,PIPE)
                d.beam((s*.684,j*.786,9.327),(s*.684,j*1.185,9.746),.071,.069,PIPE)
        for i in range(4):
            with d.at(yaw=i*pi/2):
                a,v=(.998,-1.108) if not i%2 else (1.108,-.998)
                for t in steps(-a,a,.186):d.post(t,v,8.042,.871,.019,CHERRY,6)
                for z in (8.16,8.555,8.921):d.rod((-a,v,z),(a,v,z),.034,PIPE)
            p=[(-1.176,-1.337,9.824),(1.176,-1.337,9.824),(1.176,1.337,9.824),(-1.176,1.337,9.824)]
            m.slab([p[i-1],p[i],(0,0,10.58)],.088,CARMINE)
            d.rod(p[i],(0,0,10.58),.043,CHERRY,6)
            d.beam(p[i-1],p[i],.086,.145,CHERRY)
        m.post(0,0,10.475,.452,.039,PIPE)
        redlight(d,0,0,10.906)
        # A real bell hung by a yoke, with a flared lip and projecting tongue.
        m.box((0,0,9.746),(1.837,.151,.129),OLD)
        m.post(0,0,9.266,.467,.031,GUN)
        m.post(0,0,8.909,.459,.273,BRASS,20,.172)
        m.post(0,0,8.831,.098,.373,BRASS,20,.27)
        d.loop((0,0,8.826),.364,.024,BRASS,24)
        for z in (9.162,9.231):d.loop((0,0,z),.228,.018,GUN,20)
        d.post(0,0,8.657,.241,.031,GUN)
        d.ell((0,0,8.649),(.069,.069,.078),CARMINE,2)
        d.line([(.371,0,8.847),(.615,0,8.801),(.613,.047,5.056),(.849,.033,1.107)],.013,LINEN)


def service_bay(b,title,main,trim=GUN):
    m=b.trim
    b.front(0,main,trim,[(-2.597,2.97,0,2.621,0),(2.504,2.133,.821,2.266,3)],skirt=GRANITE)
    for x in (-4.058,-1.154):
        m.box((x,-D-.102,1.417),(.139,.211,2.656),CHROME)
        m.box((x,-D-.226,.737),(.147,.075,1.356),SAFETY)
        for z in steps(.179,1.255,.224):
            m.beam((x-.079,-D-.269,z-.066),(x+.079,-D-.269,z+.066),.016,.081,GUN)
    m.box((-2.578,-D-.104,2.936),(3.273,.357,.347),ZINC)
    for j in range(3):m.box((-2.59,-D-.294,2.861+.083*j),(3.188,.039,.06),SILVER)
    m.box((-2.56,-D-.102,2.713),(2.869,.167,.061),trim)
    plate(b.sign,(-2.571,-D-.349,2.953),1.666,.195,title,PARCHMENT,trim)
    b.wall.slab([(-4.06,-D-.775,.01),(-1.119,-D-.775,.01),(-1.119,-D,.12),(-4.06,-D,.12)],.05,
                ('b8bbc0',LIME),nav=True)
    for x in (-3.633,-1.494):
        b.room.box((x,-1.912,SILL+.004),(.058,5.316,.008),ENAMEL)
    for s in (-1,1):
        y=-2.341+s*1.354
        m.box((-2.531,y,2.867),(2.53,.152,.075),GUN)
        m.box((-2.531,y,2.834),(2.372,.112,.041),BULB)
    for x in (-3.72,-1.191):m.post(x,-3.914,2.869,.166,.017,trim)


def lockers(m):
    for i in range(4):
        with m.at((0,.763*i,0)):
            m.box((0,.344,1.01),(.584,.733,2.017),GUN,False)
            m.box((-.298,.342,1.014),(.076,.598,1.937),HUBBLE)
            for z in (.036,.456,1.604,2.006):
                m.box((-.433,.341,z),(.361,.712,.047),SILVER)
            for s in (-1,1):
                m.box((-.436,.338+s*.333,1.019),(.408,.05,2.02),HUBBLE)
                m.box((-.463,.343+s*.114,.157),(.17,.174,.297),GUN)
                m.box((-.55,.343+s*.114,.073),(.215,.162,.145),GUN)
                m.box((-.566,.343+s*.114,.274),(.042,.178,.048),SAFETY)
                m.rod((-.481,.338+s*.194,1.259),(-.576,.345+s*.212,.68),.085,INDIGO,9,.06)
            m.box((-.403,.343,.973),(.281,.391,.772),INDIGO)
            for z in (.765,1.231):m.box((-.561,.343,z),(.038,.581,.073),SAFETY)
            m.box((-.562,.339,.989),(.039,.028,.769),GUN)
            m.ell((-.442,.34,1.736),(.198,.215,.147),ENAMEL,2)
            m.post(-.436,.34,1.673,.032,.227,ENAMEL,14)
            m.loop((-.451,.348,1.739),.198,.014,CHERRY,16)
            m.block((-.472,.34,1.),(.336,.676,2.))
    m.box((-.37,1.491,2.025),(.608,3.121,.233),CHERRY)


HUBBLE='70818f'


def dispatch(b):
    m=b.room
    with m.at((0,0,SILL)):
        # Turnout gear, drying area and a stack of rolled canvas.
        with m.at((2.619,-2.392,0)):lockers(m)
        with m.at((1.891,-.875,1.987),-pi/2):
            plate(m,(0,0,0),1.468,.217,'出 動 準 備',PARCHMENT,CARMINE)
        with m.at((-3.992,-1.297,0),pi/2):
            for j in range(3):
                z=.567+j*.459
                m.box((0,0,z-.213),(3.051,.383,.042),GUN)
                for i in range(7):
                    x=(i-3)*.418
                    m.rod((x,-.102,z),(x,.095,z),.181,LINEN,16)
                    for k in range(4):
                        m.loop((x,-.119,z),.052+.037*k,.013,ENAMEL,20,'y')
                    m.rod((x,-.165,z),(x,-.113,z),.04,BRASS)
            m.block((0,0,.849),(3.051,.384,1.69))
        m.box((-2.637,1.232,.505),(2.869,.684,1.01),('764534',BOARD),False,top=HINOKI)
        m.box((-2.65,1.195,1.058),(1.101,.413,.094),GUN)
        for j in range(2):
            m.box((-3.083+j*.741,1.213,1.394),(.643,.134,.416),PANEL)
            m.box((-3.083+j*.741,1.145,1.394),(.53,.032,.312),GUN)
        pen(m,-1.571,1.341,1.011,CARMINE)
        paper(m,(-1.863,1.146,1.015))
        m.box((-2.519,2.776,1.413),(3.36,.169,2.824),PILLAR,False)
        plate(m,(-2.323,2.659,2.223),2.379,.398,'東 消 防 署    119',PARCHMENT,CARMINE,lit=True)
        cabinets(m,2.441,-2.431,4.218,0,HUBBLE)
        print_at(m,(-.938,2.676,1.433),.357,.636,'火の用心',PARCHMENT,CARMINE,'brush',vert=True)
        # Continuous muster notice, including a board of station keys.
        m.box((1.559,4.437,.748),(1.467,.203,1.469),HUBBLE,False)
        for j in range(3):
            for i in range(5):
                x=.984+i*.283
                z=.356+.356*j
                m.box((x,4.307,z),(.2,.097,.312),GUN)
                m.post(x,4.134,z-.123,.194,.077,CARMINE,12)
                m.post(x,4.134,z+.071,.031,.054,SILVER,7)
                m.post(x,4.134,z+.093,.043,.011,GUN)
        plate(m,(1.566,4.297,1.681),1.467,.279,'風待町消防団',CREAM,CARMINE)
        # Rescue ring visible through the right-hand window.
        m.box((2.76,-4.247,.677),(1.445,.296,1.354),CARMINE,False)
        m.box((2.76,-4.42,.709),(1.295,.068,1.134),CHERRY)
        print_at(m,(2.76,-4.456,1.175),.779,.123,'消防団',PARCHMENT,CHERRY)
        for j in range(2):
            x=2.466+j*.623
            m.post(x,-4.165,1.328,.529,.139,CHERRY,10)
            m.ell((x,-4.167,1.86),(.134,.133,.089),CHERRY,2)
            m.post(x,-4.167,1.574,.147,.143,ENAMEL,12)
            m.box((x,-4.171,1.942),(.163,.123,.061),GUN)
        m.loop((1.736,-4.163,1.552),.354,.089,'f45c35',28,'y')
        for u,v in circle(4):
            m.ell((1.736+.354*u,-4.163,1.552+.354*v),(.1,.098,.1),CREAM,1)
        m.post(1.744,-4.092,0,1.91,.044,HUBBLE)


def build(b):
    b.skeleton(BAY,PILLAR,ENAMEL,tile=('b8baba',LIME),shades=False)
    b.door(CARMINE,bars=2,stained=False)
    b.front(1,PILLAR,GUN,[(-2.46,2.66,.832,2.311,4),(0,1.292,.832,2.311,2),
                          (2.47,2.702,.832,2.311,4)],skirt=CHERRY)
    b.flat(PILLAR,CHERRY)
    service_bay(b,'東  一  号  車',BAY,CARMINE)
    m=b.trim
    for x in (-4.089,4.089):
        m.box((x,-D-.149,4.845),(.304,.19,3.591),BAY)
    for x in (-1.004,1.001):
        m.box((x,-D-.128,4.895),(.294,.158,3.521),BAY)
        m.box((x,-D-.136,1.258),(.207,.147,2.494),PILLAR)
    for x,wid in ((-2.508,2.882),(0,1.514),(2.452,2.909)):
        m.box((x,-D-.262,5.656),(wid,.467,.124),CHERRY)
    stripe=6.123
    m.box((0,-D-.129,stripe),(8.652,.174,.105),CARMINE)
    m.box((0,-D-.204,6.736),(8.831,.265,.121),PILLAR)
    m.box((0,-D-.218,6.386),(8.081,.081,.477),PILLAR)
    for j in range(4):
        x=-2.199+1.466*j
        print_at(b.sign,(x,-D-.266,6.385),.62,.445,b.name[j],CARMINE,'f6edd9','heavy',mode='bare')
    m.box((1.647,-D-.436,2.772),(4.851,.917,.198),CHERRY)
    m.box((1.647,-D-.437,2.657),(4.966,.923,.055),ENAMEL)
    m.box((1.671,-D-.436,2.903),(4.779,.851,.171),CARMINE)
    for x in (-.814,.792,4.023):redlight(m,x,-D-.464,2.991)
    chrysanthemum(m,(0,-D-.951,2.871),.201)
    plate(b.sign,(2.409,-D-.918,2.779),2.704,.247,b.name,PARCHMENT,CARMINE,lit=True)
    for x in (-1.011,.989):brass_lamp(m,x,-D-.195,1.969,.118,CARMINE)
    for i in range(3):
        b.light((1.7*i-.511,-D-.43,2.541),35)
    watch(b)
    carrier(b)
    dispatch(b)
    office(b,1,HUBBLE)
    b.visit('看消防车','泵车与执勤装具',[(0,-1.151),(.983,-.772)],(-2.611,-1.813,1.289))
    b.view('hinomi','東消防署 · 火の見櫓',(1.591,-15.812,.027),(1.131,-D,6.992))

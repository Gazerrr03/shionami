"""Laundry at the bend • front-loading machines in real metres, a repair atelier above."""
from karada import *

HONEY='f1b446'
SURF='217c93'
DEEP='243648'
MOSS='418363'
MIST='dae8de'
BLUE='498da2'


def washer(paint):
    m=Mesh()
    m.box((0,.446,1.123),(.923,.827,2.218),CERAMIC)
    m.box((0,.413,.058),(.866,.78,.116),DEEP)
    m.block((0,.414,1.116),(.923,.854,2.23))
    for i in range(2):
        z=.56+1.077*i
        m.box((0,.025,z),(.896,.067,1.064),DOVE)
        m.box((0,.003,z),(.857,.046,1.027),CERAMIC)
        m.box((0,-.021,z+.411),(.851,.021,.172),paint)
        m.box((-.128,-.032,z+.411),(.277,.013,.11),GUN)
        m.box((-.302,-.033,z+.411),(.064,.032,.022),SILVER)
        for j in range(3):
            x=.093+.098*j
            m.rod((x,-.019,z+.41),(x,-.042,z+.41),.033,(APPLE,HONEY,RUST)[j],9)
        for j in range(4):
            m.box((-.217+.06*j,-.042,z+.411),(.023,.014,.057),('a6eec0',LIGHT))
        for r,d,c in [(.348,-.043,SILVER),(.312,-.071,GUN),(.277,-.082,DEEP)]:
            m.rod((0,.021,z-.066),(0,d,z-.066),r,c,32)
        m.loop((0,-.082,z-.066),.326,.028,CERAMIC,32,'y',8)
        m.loop((0,-.079,z-.066),.278,.014,SILVER,32,'y',6)
        m.box((.313,-.095,z-.068),(.042,.056,.155),SILVER)
        for j in range(4):m.box((-.276+.182*j,-.03,z-.454),(.139,.021,.024),DOVE)
        curve(m,(0,-.134,z-.066),.243,.243,('cadae6',SCREEN),.019,.008,.551,1.681,12)
    return m


def load(k):
    m=Mesh()
    r=rng('load',k)
    base=tilt=.491+k*.73
    for j in range(4):
        # Each individual piece stays within the lip of the window.
        col=r.choice([[BLUE,'237184'],['bc6751','deb28b'],['c6be98','d8dddc'],['6a799c','9fd7cd']][(j+k)%4])
        for i in range(4):
            a=base+j*pi*.5+i*.32
            t=.129+.014*sin(i*2.062+j)
            b=tilt+.594
            m.ell((t*cos(a),-.009+.011*i,t*sin(a)),(.023,.047+.025*r.random(),.105),
                  ink(shade(col,.73+.14*i),BRUSH),2,.059,r,axis=(cos(b),0,sin(b)))
        base+=.133
    for i in range(4):
        a=tilt+.133*i
        x,z=(i-1)*.031*cos(a),(i-1)*.03*sin(a)
        m.ell((x,-.021-i*.003,z),(.021,.043,.13),ink(shade('d9e3cf',.76+.075*i),BRUSH),1,.075,r,
              (sin(a),0,-cos(a)))
    return m


def row(b,x,y,count,paint):
    # Orient the drum and the door rim in the same unscaled coordinates.
    w=b.w
    key='sentaku/'+paint
    if not w.has(key):w.add(key,washer(paint),'civic',6)
    for i in range(count):
        a=b.yaw+pi/2
        p=b.point(x,y+.951*(i-(count-1)*.5)/b.scale[1],SILL)
        w.place(key,p,a,1,'furniture',b.zone)
        for j in range(2):
            k=2*i+j
            if k%4==2:continue
            hub=rotpt((0,-.086,.494+j*1.077),a,p)
            cloth='sentaku/washing-'+str(k%5)
            if not w.has(cloth):w.add(cloth,load(k%5),'civic',5)
            w.place(cloth,hub,a,1,'furniture',b.zone,'drum-'+str(k))


def basket(m,x,y,z,paint):
    for u in (-.224,.224):
        for v in (-.151,.151):
            m.rod((x+u-.012,y+v,z+.061),(x+u+.012,y+v,z+.061),.057,GUN,9)
            m.rod((x+u,y+v,z+.054),(x+u*1.194,y+v*1.21,z+.734),.014,SILVER)
    m.box((x,y,z+.359),(.535,.351,.032),SILVER)
    for h in range(5):
        s=.948+h*.034
        c=[(x+u*.264*s,y+v*.181*s,z+.381+.084*h) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))]
        m.line(c+[c[0]],.011,paint,6)
    for s in (-1,1):
        for j in range(9):
            u=(j-4)*.062
            m.rod((x+u,y+s*.172,z+.361),(x+u*1.115,y+s*.196,z+.71),.006,paint)
        for j in range(5):
            v=(j-2)*.077
            m.rod((x+.252*s,y+v,z+.361),(x+.286*s,y+v*1.114,z+.71),.006,paint)
    m.block((x,y,z+.363),(.562,.409,.726))


def towels(m,x,y,z,r):
    for j in range(r.randint(3,6)):
        c=ink(r.choice((BLUE,WHITE,MIST,'efc6a1','c5d9b5')),BRUSH)
        with m.at((x,y,z+.034+.069*j),r.uniform(-.09,.114)):
            m.box((0,0,0),(.405,.357,.068),c)
            m.rod((-.202,-.179,0),(.202,-.179,0),.034,c,9)
            m.box((-.132,-.214,0),(.044,.009,.048),WASHI)


def sewing_machine(m,x,y,z,c):
    # Presser foot, spool, tension knob, balance wheel and the thread guide.
    with m.at((x,y,z)):
        m.box((0,0,.016),(.58,.281,.031),c)
        m.box((.17,0,.193),(.123,.178,.345),c)
        m.box((0,0,.341),(.487,.141,.118),c)
        m.box((-.184,0,.267),(.105,.149,.198),c)
        m.post(-.188,0,.061,.187,.007,GUN,8)
        m.box((-.189,-.009,.052),(.024,.08,.012),GUN)
        m.rod((.237,0,.297),(.275,0,.297),.073,DEEP,14)
        m.rod((-.184,-.072,.287),(-.184,-.097,.287),.03,HONEY)
        m.post(.128,0,.401,.108,.015,OLD)
        m.post(.128,0,.409,.083,.046,RUST)
        m.line([(.095,0,.466),(-.154,-.014,.42),(-.184,-.09,.308),(-.189,-.007,.06)],.002,RUST,4)
        m.box((-.138,0,.045),(.296,.381,.014),('ea8d78',BRUSH))


def workshop(b,paint):
    m=b.room
    r=b.random
    with m.at((0,0,SILL+LEVEL)):
        for i in range(2):
            y=-2.496+3.131*i
            table(m,(-2.607,y,0),2.159,.914,.734,HINOKI)
            sewing_machine(m,-2.754,y,.741,DEEP if i else CERAMIC)
            chair(m,(-2.754,y-.744,0),pi,c=paint)
            for j in range(7):
                x=-1.902+.121*(j%3)
                k=y-.241+(j//3)*.169
                m.post(x,k,.738,.156,.056,r.choice(FABRICS),10)
                m.post(x,k,.891,.014,.061,CREAM,10)
        with m.at((2.101,.243,0),-pi/2):
            cabinets(m,3.361,0,0,0,paint,5,6)
        table(m,(-2.284,3.718,0),2.928,.958,.731,OAK)
        for j in range(5):towels(m,-3.371+.544*j,3.589,.738,r)
        m.rod((-3.629,3.911,2.333),(-1.046,3.911,2.333),.022,OLD)
        for s in (-1,1):m.post(-2.347+s*1.219,3.911,2.323,.543,.018,OLD)
        for j in range(6):
            x=-3.408+j*.429
            m.rod((x,3.911,2.322),(x,3.911,1.361),.176,ink(r.choice(SPINES),BRUSH),10,.171)
            m.post(x,3.911,1.347,.042,.187,IVORY,9)
    if b.count>2:office(b,2,paint)


def build(b):
    aoba=b.count==3
    paint=MOSS if aoba else SURF
    accent=HONEY if aoba else 'ea7a50'
    main=('e3e1d4',TILE)
    b.skeleton(main,('ebe6d4',BOARD),paint,tile=WHITE_TILE,shades=False)
    b.front(0,main,paint,[(s*2.487,2.928,.404,2.315,3) for s in (-1,1)],skirt=BLUESTONE)
    b.door(paint,bars=1,panel=.297,stained=False)
    for i in range(1,b.count):
        b.front(i,b.wall_tone,paint,[(x*2.64,2.189,.901,2.259,2) for x in (-1,0,1)])
        for j in range(3):
            flower_box(b.trim,(j-1)*2.64,-D-.277,SILL+.738+i*LEVEL,1.928,paint,j)
    b.flat(main,paint)
    m=b.sign
    m.box((0,-D-.372,2.876),(8.678,.866,.829),paint)
    m.box((0,-D-.826,2.597),(8.679,.045,.067),accent)
    plate(m,(0,-D-.834,2.951),5.57,.527,b.name,PARCHMENT,paint,lit=True,edge=paint)
    for x in (-3.436,3.436):
        plate(m,(x,-D-.832,2.94),1.132,.341,'7 — 23',paint,ENAMEL,edge=paint)
        for k in range(3):
            zz=2.157-.358*k
            m.rod((x,-D-.02,zz),(x,-D-.051,zz),.134,paint,16)
            m.loop((x,-D-.064,zz),.119,.016,ENAMEL,16,'y')
    m=b.room
    row(b,-3.058,-.124,6 if aoba else 5,paint)
    with m.at((0,0,SILL)):
        for x in (-1.713,1.156):
            for y in (-2.084,1.661):
                m.box((x,y,2.809),(.243,1.948,.091),DOVE)
                m.box((x,y,2.747),(.187,1.879,.035),('effcf2',LIGHT))
        table(m,(-2.183,3.612,0),3.457,.936,.902,HINOKI)
        for j in range(3):towels(m,-3.583+.561*j,3.519,.909,b.random)
        cabinets(m,2.562,1.711,4.208,0,paint)
        for j in range(3):basket(m,-1.397,.006+.489*j,.012,paint)
        with m.at((2.209,-.282,0),-pi/2):
            for j in range(3):
                chair(m,((j-1)*.612,0,0),0,c=paint)
            plate(m,(0,.089,1.684),2.679,.451,'両替・洗濯・乾燥',paint,ENAMEL,edge=SILVER)
            table(m,(-1.609,0,0),.754,.655,.497,HINOKI)
            books(m,-1.792,-.079,.502,.36,7,b.random)
        b.clock((1.237,4.346,2.377),.274,paint)
        for i in range(4):
            with m.at((-.961+.251*i,3.612,.907)):
                m.post(0,0,0,.259,.093,(HONEY,BLUE,IVORY,MIST)[i],9,.072)
                m.post(0,0,.251,.063,.032,DEEP,8)
                m.loop((0,.089,.173),.082,.015,CERAMIC,9,'x')
    workshop(b,paint)
    b.visit('看洗衣房','投币洗衣房',[(0,-1.014),(-1.637,-1.014)],(-3.052,.102,1.289))
    if not aoba:b.view('sentaku','さざなみ · コインランドリー',(-1.143,-2.858,SILL),(-3.041,.093,1.309))

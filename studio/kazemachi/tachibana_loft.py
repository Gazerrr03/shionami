"""A timber upper storey, a dry store and interaction anchors for the hill house.
Coordinates are local metres, +Y towards the hill, Z up. Each flight is made
from the very same tread list used by the town walking graph.
"""
from tachibana_house import *
from math import dist


UP=3.76
RIDGE=6.655
STAIR_END=-1.52
STAIR_TURN=-4.08
STAIR_RUN=(STAIR_END-STAIR_TURN)/8
RISER=(UP-F)/18


def flights():
    for i in range(8):
        yield i,STAIR_END-(i+.5)*STAIR_RUN,10.01,F+(i+1)*RISER
    for i in range(8):
        yield i,STAIR_TURN+(i+.5)*STAIR_RUN,11.83,F+(i+10)*RISER


def stair(m,d):
    for i,x,y,z in flights():
        m.box((x,y,(F+z)/2),(STAIR_RUN,1.82,z-F),C,True,TEAK)
        lip=x+(1 if y<11 else -1)*STAIR_RUN/2
        d.box((lip,y,z-.014),(.037,1.792,.038),PINE)
        for sign in (-1,1):
            d.box((x,y+sign*.851,z+.028),(STAIR_RUN,.045,.052),D)
    half=(F+UP)/2
    m.box((-4.77,10.92,(F+half)/2),(1.38,3.64,half-F),C,True,TEAK)
    # A continuous centre newel prevents moving sideways across the well.
    m.box((-2.80,10.92,2.323),(2.56,.117,3.698),C,False)
    for x in [STAIR_TURN,STAIR_END]:
        m.box((x,10.92,2.421),(.167,.167,3.89),RED,False)
        d.box((x,10.92,4.37),(.195,.189,.063),GOLD)
    for j,y in enumerate([9.281,12.561]):
        bottom,top=(STAIR_END,STAIR_TURN) if not j else (STAIR_TURN,STAIR_END)
        ht=F+1.021+j*RISER*9
        d.rod((bottom,y,ht),(top,y,ht+8*RISER),.046,TEAK,10)
        for k in [1,4,7]:
            u=lerp(bottom,top,k/8)
            z=ht+RISER*k
            d.rod((u,y,z),(u,y+(-.127 if not j else .127),z-.067),.017,GOLD)
    # Upper floor is cut around the opening. Keep a barrier only at the void.
    for a,b in [((-5.445,9.158),(-1.524,9.158)),((-1.524,9.158),(-1.524,10.927))]:
        L=dist(a,b)
        with m.at((*a,UP),frame(a,b)):
            m.block((L*.5,0,.541),(L,.117,1.058))
            for k,x in enumerate(steps(.032,L-.038,.169)):
                m.box((x,0,.479),(.039,.051,.979),TEAK)
            for z in [.126,.914,1.014]:
                m.box((L/2,0,z),(L,.116,.064),C)
            m.box((0,0,.54),(.112,.129,1.098),C)
    d.box((-2.74,12.634,3.664),(2.513,.098,.102),TEAK)


def under_roof(m,d):
    # Side roofs terminate on the upper wall. No triangles cross the rooms.
    def eave(a,b,c,v):
        ring=[a,b,c,v]
        if cross(vsub(b,a),vsub(v,a))[2]<0:ring.reverse()
        m.slab(ring,.151,TILECAP,C)
        m.beam(a,b,.129,.145,D)
        m.rod(a,b,.078,('485065',METAL),7)
        for f in steps(.01,.99,.24/dist(a,b)):
            q=along(a,b,f)
            r=along(v,c,f)
            d.rod(q,r,.031,('526581',SLATE),5,.026,False)
            d.beam(vadd(q,(0,0,-.172)),vadd(r,(0,0,-.172)),.048,.086,TEAK)
    for side,inside in [(-1,-3.64),(1,7.28)]:
        # Hips close the lower floor up to the foot of the upper walls.
        a=(side*14.021,.732,3.553)
        b=(side*14.021,13.914,3.553)
        c=(side*9.10,12.72,4.665)
        v=(side*9.10,3.64,4.665)
        eave(a,b,c,v)
        eave(a,(inside,.732,3.553),(inside,3.64,4.665),v)
        eave(b,(0,13.914,3.553),(0,12.68,4.665),c)
        for q,k in [(a,v),(b,c)]:m.rod(q,k,.089,TILECAP,9)
        # Solid cheeks flank the balcony.
        m.face([(inside,.732,3.553),(inside,3.64,3.553),(inside,3.64,4.643)],M)
        m.beam((inside,.732,3.553),(inside,3.64,4.676),.106,.092,C)
    eave((-3.64,.732,3.553),(7.28,.732,3.553),(7.28,1.834,3.743),(-3.64,1.834,3.743))
    # Close the soffit around the outer floor beam, including both corners.
    for s in [-1,1]:
        m.box((s*12.744,7.28,3.575),(.132,10.986,.668),C)
        m.box((0,7.28+s*5.46,3.47),(25.591,.162,.487),C)
        m.box((s*12.744,7.28,3.59),(.178,10.993,.095),TEAK)


def upper(t,m,d,f):
    u=t.part('upper','landmark')
    trim=t.part('upper-details','craft')
    props=t.part('second-life','detail')
    under_roof(m,d)
    # First floor ceiling and upper floor boards are split at the stairwell.
    for a,b,start,end in [(-12.74,12.74,1.82,9.10),(-12.74,-5.46,9.1,12.74),(STAIR_END,12.74,9.10,12.74)]:
        ceiling(t,m,(a+b)/2,(start+end)/2,3.356,b-a,end-start)
    for a,b,start,end in [(-9.1,9.1,3.64,9.1),(-9.1,-5.46,9.1,12.74),
                          (STAIR_END,9.1,9.1,12.74),(-3.64,7.28,1.82,3.64)]:
        u.box(((a+b)*.5,(start+end)*.5,UP-.182),(b-a,end-start,.364),C,True,TEAK)
        for y in steps(start+.045,end-.045,.235):
            trim.box(((a+b)*.5,y,UP+.002),(b-a,.007,.005),C)
    stair(u,trim)
    with u.at((0,7.756,0)),trim.at((0,7.756,0)):
        irimoya(u,trim,20.921,12.99,6.893,2.729,2.248,TILECAP,C,.167)
    ceiling(t,u,0,8.19,6.784,18.31,9.19)
    for s in (-1,1):
        u.box((0,8.19+s*4.55,6.837),(18.32,.147,.561),C)
        u.box((9.1*s,8.19,6.91),(.145,9.297,.69),C)
    def line(a,b,code):joinery(t,u,trim,a,b,code,UP,RIDGE)
    line((-9.1,3.64),(9.1,3.64),'ppwsagssgw')
    line((-9.1,12.74),(9.1,12.74),'wppswpwwpp')
    for x in [-9.1,9.1]:line((x,3.64),(x,12.74),'pwwpp')
    for x in [-3.64,3.64]:line((x,3.64),(x,7.28),'pp')
    line((-9.1,7.28),(9.1,7.28),'pfpppgpfpp')
    line((-9.1,9.1),(9.1,9.1),'pfppgpgppf')
    for x in [-5.46,0,5.46]:line((x,9.1),(x,12.74),'pp')
    # Continuous full-height wall above the lower landing and the private hall.
    u.box((-1.675,9.103,UP+1.346),(.307,.149,2.711),C,False)
    for k in range(7):
        x=-3.64+1.82*k
        u.box((x,1.82,UP+1.487),(.139,.154,2.974),C,False)
        bracket(trim,(x,1.82,UP+2.842),.124)
        if k in [1,4]:
            andon(trim,(x+.238,1.761,UP+2.274))
            t.light((x+.238,1.72,UP+2.18),29)
    for a,b in [((-3.64,1.82),(7.28,1.82)),((-3.64,1.82),(-3.64,3.64)),((7.28,1.82),(7.28,3.64))]:
        L=dist(a,b)
        with u.at((*a,UP),frame(a,b)):
            u.block((L/2,0,.536),(L,.117,1.082))
            for x in steps(.018,L-.018,.146):
                u.box((x,0,.52),(.039,.052,.847),C)
            for z,w,mat in [(.122,.111,C),(.812,.069,RED),(1.021,.127,D)]:
                u.box((L/2,0,z),(L,w,.076),mat)
    for x,y in [(-6.28,5.55),(-.34,5.19),(6.275,5.326),(-7.29,10.83),(-3.51,8.19),
                (1.65,8.19),(2.606,10.645),(7.23,10.75),(-4.493,10.971)]:
        trim.post(x,y,6.212,.532,.012,C)
        andon(trim,(x,y,6.087),1.145)
        t.light((x,y,5.933),49)
    # Furniture helpers use the ground-floor datum. A local transform lifts
    # them into the second-storey frame without baking offsets into each kit.
    with props.at((0,0,UP-F)):
        studio(t,props)
        piano(t,props)
        games(t,props)
        private(t,props)

def studio(t,m):
    # North-east-facing easel, pigments, paper rack and a drying watercolour.
    r=t.r
    table(m,(-6.995,4.35,F),3.329,.834,.815,PINE)
    with m.at((-5.18,5.592,F),-1.897):
        for s in (-1,1):m.beam((s*.495,0,0),(s*.047,.203,1.978),.067,.058,TEAK)
        m.beam((0,.833,0),(0,.214,1.682),.06,.066,C)
        m.box((0,0,.691),(1.328,.221,.072),TEAK)
        m.block((0,.206,.519),(1.246,.699,1.062))
        m.box((0,.077,1.186),(1.196,.055,.882),BONE)
        m.box((0,.045,1.198),(1.094,.018,.78),('bcd0c3',BRUSH))
        m.rod((.213,.031,1.377),(.213,.018,1.377),.119,'ee8251',19)
        for j,col in enumerate(['91afa5','5b8482','355561']):
            for k,(a,b) in enumerate(pairs(steps(-.542,.542,.042))):
                def hill(v):return 1.127-.087*j+.076*sin(7*v+2*j)
                y=.013-j*.005
                m.face([(a,y,.816),(b,y,.816),(b,y,hill(b)),(a,y,hill(a))],col)
    for i in range(10):
        x=-8.311+.144*i
        m.post(x,4.321,1.296,.14,.059,WHITE,12)
        m.post(x,4.321,1.431,.028,.068,['a53a32','d77e42','928745','236171','4c3a63'][i%5],12)
    for i in range(3):
        x=-5.786-i*.228
        m.post(x,4.236,1.297,.164,.089,BLUE,12)
        for k in range(7):
            a=x+r.uniform(-.054,.054)
            m.rod((x,4.23,1.399),(a,4.226+r.uniform(-.085,.088),1.618+.031*(k%3)),.009,PINE,6)
    for k in range(7):
        m.box((-7.372,4.539,1.304+k*.021),(.691,.362,.017),BONE)
    with m.at((-8.708,5.827,F),pi*.5):
        casework(m,0,0,2.131,1.31,0,r,3)
    andon(m,(-8.717,6.582,2.109))


def piano(t,m):
    # Upright piano, open score, listening deck, upright vinyl and speakers.
    with m.at((-2.961,5.505,F),pi*.5):
        m.box((0,.184,.602),(1.617,.406,1.194),D,False)
        m.box((0,.153,1.206),(1.704,.486,.071),C)
        m.box((0,-.125,.673),(1.591,.387,.089),D)
        for side in (-1,1):
            m.box((.76*side,-.153,.36),(.074,.117,.73),D)
            m.box((.76*side,-.11,.722),(.068,.451,.128),C)
            m.box((side*.138,-.004,.97),(.264,.042,.269),BONE)
            for j in range(12):
                m.box((side*.138,-.026,.885+j*.016),(.216,.004,.003),C)
        for i in range(52):
            x=(i-25.5)*.0276
            m.box((x,-.144,.732),(.026,.244,.043),WHITE)
            if i%7 not in (1,4) and i<51:
                m.box((x+.0138,-.109,.77),(.014,.143,.037),BLACK)
        for i in [-1,0,1]:m.box((i*.059,-.059,.104),(.027,.156,.021),GOLD)
        table(m,(0,-.794,0),.768,.368,.486,RED)
        m.box((0,-.794,.507),(.776,.394,.062),BLUE)
    casework(m,-1.379,6.957,2.387,.666,n=2)
    for x in [-2.282,-.558]:
        m.box((x,6.832,1.393),(.336,.288,.484),C)
        for z,rr in [(1.333,.116),(1.528,.051)]:
            m.rod((x,6.681,z),(x,6.66,z),rr,BLACK,18)
            m.rod((x,6.657,z),(x,6.645,z),rr*.426,GOLD,14)
    m.box((-1.423,6.867,1.218),(.694,.433,.119),TEAK)
    m.post(-1.43,6.868,1.286,.012,.196,BLACK,32)
    m.post(-1.43,6.868,1.301,.013,.059,'ab4333',20)
    m.rod((-1.174,6.965,1.381),(-1.369,6.831,1.326),.01,GOLD)
    with m.at((3.184,5.44,F),-pi*.5):
        casework(m,0,0,2.89,.983,0,t.r,2)
    # Framed paintings over the turntable.
    for j in range(3):scroll(m,-2.118+.706*j,7.196,2.272,.501,.871,j)
    for j in range(3):
        m.box((2.889,4.702+.708*j,1.613),(.349,.463,.316),[BLUE,MOSS,RED][j])


def games(t,m):
    # Two low desks. Leave the western bay and door to the balcony clear.
    with m.at((3.64,3.64,0)):
        tatami(m,0,0,2)
    x,y,z=6.362,5.462,.907
    table(m,(x,y,F+.044),1.042,1.007,.331,RED)
    m.box((x,y,z-.024),(.814,.814,.069),PINE)
    for i in range(19):
        o=(i-9)*.042
        m.box((x,y+o,z+.012),(.764,.003,.004),C)
        m.box((x+o,y,z+.012),(.003,.764,.004),C)
    for i,(u,v) in enumerate([(3,3),(15,3),(3,15),(14,15),(11,3),(4,5),(5,5),(5,6),(4,6),(6,4),(5,3),(5,4),(11,13),(6,5),(4,7),(5,8)]):
        m.ell((x+(u-9)*.042,y+(v-9)*.042,z+.028),(.021,.021,.011),BLACK if not i%2 else WHITE,1)
    for i in [-1,1]:
        m.post(x+.448*i,y-.438*i,z-.051,.092,.078,C,12,.089)
        m.post(x+.448*i,y-.438*i,z+.044,.015,.074,WHITE if i>0 else BLACK,14)
        m.box((x,y+.998*i,F+.108),(.688,.613,.13),RIBBON if i<0 else RED)
    casework(m,7.087,6.899,2.951,.735,n=3)
    scroll(m,7.124,7.148,2.144,.891,1.518,2)
    vase(m,(7.976,6.832,1.254),WHITE,t.r)
    for k in range(4):m.box((6.252,6.864,1.281+k*.108),(.482,.314,.107),[PINE,C,BLUE,RED][k])


def private(t,m):
    bedding(m,-8.006,10.817,0,('896270',BRUSH))
    casework(m,-7.323,12.296,2.992,.837,n=3)
    vase(m,(-7.752,12.239,1.343),WHITE,t.r)
    andon(m,(-6.367,12.228,1.643))
    # Editing and expedition planning.
    table(m,(2.628,11.935,F),3.587,.933,.742,TEAK)
    chair(m,(2.619,11.096,F))
    for i in [-1,1]:
        x=2.655+.603*i
        m.box((x,12.116,1.466),(.129,.106,.421),BLACK)
        m.box((x,12.035,1.843),(1.146,.084,.651),BLACK)
        m.box((x,11.987,1.843),(1.087,.021,.599),('33596f',BRUSH))
        for j in range(9):
            w=.155+.61*t.r.random()
            m.box((x-.481+w/2,11.972,2.083-j*.057),(w,.021,.012),[PINE,BONE,'77a392'][j%3])
    m.box((2.631,11.716,1.235),(.69,.222,.035),BLACK)
    for i in range(12):
        for j in range(4):m.box((2.329+i*.054,11.649+j*.044,1.258),(.042,.036,.011),STONEBASE)
    cup(m,3.656,11.751,1.225,WHITE)
    with m.at((.418,10.84,F),pi/2):casework(m,0,0,2.24,1.84,0,t.r,4)
    # Wardrobe and kimono rail.
    casework(m,7.348,12.316,2.77,.798,n=3)
    m.box((8.973,11.028,1.646),(.076,.973,1.889),D)
    m.box((8.928,11.028,1.677),(.011,.825,1.721),('b2cac3',GLASS))
    andon(m,(8.163,12.257,1.631))
    m.rod((5.998,9.419,2.547),(5.998,11.76,2.547),.025,TEAK)
    m.block((5.959,10.61,1.346),(.728,2.217,1.67))
    for j,c in enumerate([BLUE,MOSS,RIBBON,('814e59',BRUSH),RED,('e4b883',BRUSH)]):
        y=9.667+j*.361
        m.box((5.996,y,1.55),(.496,.196,1.553),c)
        m.box((5.996,y,2.198),(.871,.211,.293),c)
        m.box((5.996,y,1.765),(.53,.219,.193),PINE)
        m.rod((5.996,y,2.266),(5.996,y,2.566),.011,GOLD)

def kura(t,m,d,f):
    # The old footprint and the original eaves of the storehouse stay put.
    x,y=-20.82,10.57
    deck(m,x-3.327,x+3.327,y-2.586,y+2.586)
    stepset(m,x,y-2.586,2.227)
    with m.at((x,y,0)),d.at((x,y,0)):
        irimoya(m,d,8.13,6.517,4.147,1.636,.584,('3e475c',SLATE),C,.067)
        ceiling(t,m,0,0,4.073,6.803,5.358)
        for sign in [-1,1]:
            m.box((sign*3.327,0,2.23),(.291,5.346,3.69),M,False)
            m.box((sign*3.327,0,.85),(.324,5.349,.859),D)
            m.box((sign*3.34,0,.235),(.383,5.411,.49),STONEBASE)
            m.box((0,sign*2.581,3.852),(6.846,.357,.561),M)
            m.box((0,sign*2.591,2.712),(6.816,.339,.379),M)
            m.box((sign*2.193,-2.585,1.519),(2.298,.291,2.181),M,False)
            m.box((sign*2.193,-2.585,.872),(2.344,.339,.854),D)
            m.box((sign*2.193,-2.585,.227),(2.417,.333,.472),STONEBASE)
            m.box((sign*1.069,-2.585,1.563),(.16,.373,2.246),C,False)
            for s in (-1,1):
                lattice(d,sign*1.691,s*2.586,2.925,1.131,.633,pane=('b5cdc8',GLASS),rows=2,kick=0,trim=True)
            m.box((0,sign*2.588,3.237),(2.262,.292,.711),M)
            for q in [-1,1]:
                m.box((2.811*q,sign*2.588,3.237),(1.132,.292,.711),M)
        m.box((0,2.598,1.536),(6.803,.279,2.232),M,False)
        m.box((0,2.598,.835),(6.823,.331,.846),D)
        m.box((0,-2.883,2.797),(3.484,1.288,.169),TILECAP)
        m.box((0,-2.586,.486),(2.153,.279,.034),TEAK)
        for xx in [-2.56,0,2.56]:
            m.box((xx,0,3.645),(.212,5.273,.246),C)
            for s in [-1,1]:m.beam((xx,1.582*s,3.644),(xx,2.458*s,2.854),.111,.151,C)
        for yy in [-1.44,1.44]:
            m.box((0,yy,3.829),(6.689,.169,.228),C)
        for xx in [-1.508,1.508]:
            d.post(xx,0,3.176,.862,.014,C)
            andon(d,(xx,0,2.982),1.184)
            t.light((x+xx,y,2.848),61)
        andon(d,(1.835,-2.993,2.293))
        t.light((x+1.835,y-3.187,2.135),29)
        # Restoration bench and a pegboard of tools.
        table(d,(0,1.834,F),3.494,.961,.844,PINE)
        d.box((0,2.337,2.046),(3.561,.109,1.225),C)
        for j in range(10):
            xx=-1.485+j*.329
            d.box((xx,2.216,2.491),(.069,.097,.083),GOLD)
            d.rod((xx,2.201,1.746+.146*(j%3)),(xx,2.201,2.474),.039,TEAK)
            d.box((xx,2.201,1.729+.146*(j%3)),(.193 if j%2 else .061,.081,.096),BLACK)
        for i in range(4):
            d.box((.536,1.725,1.368+i*.067),(1.547,.269,.062),TEAK if i%2 else PINE)
        d.box((-1.036,1.793,1.452),(.714,.409,.264),RIBBON)
        d.loop((-1.036,1.793,1.559),.127,.017,BLACK,14,'y')
        # Independent shelf bays leave the centre aisle and return turn clear.
        for s in (-1,1):
            with d.at((s*2.724,0,F),-s*pi*.5):
                d.block((0,0,1.24),(4.185,.826,2.511))
                for xx in [-2.08,-.696,.696,2.08]:
                    for yy in [-.333,.333]:d.box((xx,yy,1.238),(.096,.087,2.485),C)
                for j in range(5):
                    z=.117+j*.581
                    d.box((0,0,z),(4.278,.837,.076),TEAK)
                    if j==4:continue
                    for k in range(3):
                        xx=(k-1)*1.393
                        if (k+j+(s==1))%3:
                            col=[PINE,RED,RIBBON,MOSS,C][(k*2+j+s)%5]
                            d.box((xx,0,z+.227),(1.131,.617,.371),col)
                            d.box((xx,0,z+.413),(1.176,.66,.057),shade(col,.824))
                            for dx in [-.387,.387]:
                                d.box((xx+dx,-.314,z+.237),(.046,.014,.373),GOLD)
                            d.box((xx,-.322,z+.194),(.261,.018,.109),BONE)
                            d.box((xx,-.339,z+.287),(.177,.022,.039),BLACK)
                        else:
                            for a in [-.412,0,.412]:
                                d.ell((xx+a,0,z+.229),(.172,.168,.207),WHITE if s>0 else ('5c8991',TILE),1)
                                d.post(xx+a,0,z+.372,.087,.095,TEAK,11,.103)
        for j in range(3):
            d.ell((-1.697,-1.533,F+.194+j*.305),(.531,.313,.192),('cab484',BRUSH),2)
        d.block((-1.697,-1.533,.946),(1.023,.595,.915))
        for z in [1.238,1.539]:
            d.loop((1.718,-1.808,z),.373,.044,BLACK,24,'x')
    # Hang a full-width door in front of the masonry, with a side pocket.
    t.place('tachibana/kura-door',(x,y-2.832,F),0,(2.077/1.54,1,1.014),'doors','slide')
    t.doors.append(dict(style='kura-door',local=[x,y-2.832,F],angle=0,width=2.077))
    t.view('kuramae','藏屋门前',(-19.967,5.227,0),(-20.859,8.81,2.195))
    t.view('kurauchi','藏屋收纳与修理台',(-20.484,9.184,F),(-21.105,12.71,1.815))


def add_rooms(t,s):
    for key,label,eye,focus in [
        ('kaidan','桧木折梯',(-.832,10.094,F),(-4.626,10.026,2.615)),
        ('gallery2','二楼长廊',(4.774,8.196,UP),(-4.632,8.167,UP+1.489)),
        ('atelier2','画室',(-7.796,6.529,UP),(-5.607,5.212,UP+1.046)),
        ('ongakudo','音乐室',(1.886,4.463,UP),(-2.079,5.947,UP+1.137)),
        ('igo','棋室',(4.531,4.436,UP),(6.67,5.816,UP+.861)),
        ('yado','客卧',(-6.356,9.918,UP),(-7.855,11.74,UP+.837)),
        ('kiroku','影像工作间',(1.211,9.829,UP),(2.791,11.858,UP+1.163)),
        ('koromo','更衣间',(8.192,9.989,UP),(6.286,10.855,UP+1.342)),
        ('tsukidai','望海露台',(2.239,2.647,UP),(5.88,-8.431,4.096)),
        ('sagyo','一楼手作间',(8.123,10.143,F),(10.822,11.836,1.428)),
        ('sentakujo','洗面脱衣室',(-7.842,10.24,F),(-8.354,12.155,1.648))]:
        t.view(key,label,eye,focus)
    # Each function has a stable ID and a tested approach. Future interactions
    # can bind to the activity and object target independently of the camera.
    markers={v['id']:v for v in t.w.views}
    for key,level,activity,focus in [
        ('doma',1,'shoes',(-10.168,.678,.942)),
        ('engawa',1,'return',(6.56,-5.129,.1)),
        ('mikan',1,'dinner',(-2.792,5.373,.923)),
        ('shoin',1,'host',(2.728,5.425,.923)),
        ('asahi',1,'sleep',(7.103,5.491,.739)),
        ('kuri',1,'cook',(-8.743,6.76,1.597)),
        ('oke',1,'bathe',(-11.4,11.715,1.013)),
        ('sentakujo',1,'laundry',(-7.91,11.883,1.025)),
        ('hon',1,'read',(3.11,10.881,1.219)),
        ('sagyo',1,'craft',(10.22,11.344,1.527)),
        ('keiko',1,'practice',(-20.02,.184,F)),
        ('saryo',1,'tea',(20.145,7.218,.974)),
        ('kurauchi',1,'repair',(-20.82,12.51,1.38)),
        ('atelier2',2,'paint',(-5.18,5.592,UP+1.127)),
        ('ongakudo',2,'music',(-2.961,5.505,UP+.826)),
        ('igo',2,'board-games',(6.362,5.462,UP+.424)),
        ('yado',2,'guest',(-8.006,10.817,UP+.17)),
        ('kiroku',2,'edit',(2.655,12.035,UP+1.253)),
        ('koromo',2,'dress',(5.998,10.71,UP+1.5)),
        ('tsukidai',2,'observe',(7.18,-9.2,.133))]:
        v=markers[key]
        x,y,z=t.pt(focus)
        t.rooms.append(dict(id='tachibana-'+activity,floor=level,action=activity,view=key,
                            label=v['label'].split(' · ')[1],stand=v['position'],target=rnd([x,z,-y])))
    # The private spur is a dead end. It can never shorten a public trip.
    def spur(last,points):
        for pt in points:
            q=rnd(t.pt(pt))
            n=len(s['nodes'])
            a=s['nodes'][last]
            length=dist(q,a)
            s['links'].append([last,n,round(length,5),round(length/1.19+abs(a[2]-q[2])*2.75,5)])
            s['nodes'].append(q)
            last=n
        return last
    gate=s['sites'][t.site['id']][0]
    approach=spur(gate,[(-9.1,-14,.055),(-9.1,-10.407,.055),(-8.19,-7.36,.055),(-8.19,-4.71,.055)])
    spur(approach,[(-10.399,-4.671,.043),(-12.61,-1.826,.036),(-14.613,-1.82,.026),(-14.656,1.384,0),
                   (-14.548,4.621,0),(-16.461,5.556,0),(-20.82,5.946,0),(-20.82,7.391,.158),(-20.82,8.282,F),(-20.82,10.301,F)])
    steps_in=[(-8.19,-1.187,.155),(-8.19,1.165,.315),(-8.19,2.647,F),(-6.379,2.647,F),
              (-6.379,5.443,F),(-6.379,8.197,F),(-.829,8.197,F),(-.829,10.01,F)]
    arc=[(x,y,z) for _,x,y,z in flights()]
    arc[8:8]=[(-4.786,10.01,(F+UP)/2),(-4.786,11.83,(F+UP)/2)]
    floor=spur(approach,steps_in+arc+[(-.871,11.83,UP),(-.871,8.186,UP)])
    spur(floor,[(-6.424,8.186,UP)])
    spur(floor,[(.931,8.186,UP),(4.563,8.186,UP),(8.163,8.186,UP)])

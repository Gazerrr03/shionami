"""Year-round civic life. Cinema with auditorium, library, clinic and observatory."""
from seaside import tower, cupola
from precinct import *

FLEUR='be3b4c'
CELADON=('96b8ae',LIME)
IVORY=('fbefd1',LIME)
MARBLE=('dcd6cb',TILE)
ROSY=('bb5e4b',BRICK)


def poster(m,x,y,z,w,h,title,sub,color=INDIGO,paper=ENAMEL,lit=False):
    m.box((x,y,z),(w+.124,.148,h+.126),BLACKWOOD)
    print_at(m,(x,y-.079,z),w,h,title,color,paper,'brush',sub=sub,mode='poster',lit=lit)


def star(m,x,y,z,r,mat):
    pts=[(x+u*r*(.432 if i%2 else 1.),y,z+v*r*(.432 if i%2 else 1.)) for i,(u,v) in enumerate(circle(10,pi/2))]
    for a,b in pairs([pts[-1],*pts]):
        m.face([(x,y,z),a,b],mat)
        m.face([a,b,vadd(b,(0,.139,0)),vadd(a,(0,.139,0))],BRASS)


def cinema(t):
    m,d=t.m,t.d
    t.rebase(0,-2.17)
    t.keep(1,5.445,31.71,29.523)
    # Restored picture house: stepped parapet, narrow vertical blade and
    # warm incandescent chase bulbs around a broad double marquee.
    m.box((1,5.445,.034),(31.869,29.691,.173),MARBLE,True)
    m.box((1,9.445,11.172),(31.196,21.667,.374),IVORY,top=('778787',METAL))
    m.box((1,-5.348,6.665),(31.379,8.613,.474),('253955',LIME),top=JASPER)
    m.box((1,20.162,5.61),(31.621,.377,11.258),CLINKER,False)
    for s in (-1,1):
        x=1+s*15.551
        m.box((x,9.435,5.61),(.374,21.504,11.24),CLINKER,False)
        m.box((x,-5.442,3.461),(.329,8.073,6.876),IVORY,False)
        for y in steps(-1.278,20.156,4.39):
            m.box((x,y,5.697),(.672,.524,11.442),CLINKER)
            m.box((x,y,10.841),(.804,.631,.201),PLASTER)
        for q in (1,10.77):m.box((x,9.442,q),(.729,21.815,.331),IVORY)
        a=1+8.45*s
        m.box((a,-9.229,3.59),(13.644,.444,7.173),IVORY,False)
        for k in range(4):
            x=1+s*(4.373+2.948*k)
            m.box((x,-9.566,3.352),(.433,.597,6.723),('f6d4a4',LIME))
            for f in (-1,1):d.box((x+f*.179,-9.887,3.342),(.064,.066,6.672),BRASS)
        for k in range(3):
            title,sub,c=(('波待ち','月曜ロードショー','4d756a'),('水星の手紙','春の特別上映','a83f32'),('白い桟橋','風待映画祭','1b4e75'))[k if s<0 else 2-k]
            poster(d,1+s*(5.865+2.963*k),-9.602,1.923,1.474,2.177,title,sub,c,'ffe9c6',True)
        m.box((a,-9.554,.436),(13.87,.532,.598),('24646c',TILE))
        m.box((a,-9.551,5.89),(13.613,.355,.494),FLEUR)
        m.box((a,-9.947,6.311),(13.673,.336,.117),JASPER)
        for i in range(12):
            d.post(1+s*(3.948+i*.959),-9.844,5.436,.816,.048,BRASS,6)
        m.post(1+s*2.513,-9.474,.124,4.993,.283,'eec899',18)
        for h in (.12,3.417,3.738):d.post(1+s*2.513,-9.474,h,.144,.343,BRASS,18)
        for k in range(4):
            x=1+s*(1.716+4.011*k)
            lightwell(d,x,-1.522,.133,2.966,2.915,BRASS,4,pane=('9ac8bc',GLASS)) if k!=2 else None
            if k!=2:
                m.block((x,-1.524,1.561),(4.019,.151,3.121))
                for a1 in (-1,1):m.box((x+a1*1.724,-1.594,1.627),(.557,.264,3.257),CLINKER)
        m.box((1+s*7.788,-1.588,7.051),(15.594,.412,7.927),('734c4a',BRICK),False)
        print_at(d,(1+s*9.764,-1.804,3.456),1.41,.316,'１　上映ホール',CREAM,TEAL,'sign',lit=True)
        table(d,(1+s*9.735,-6.904,.131),6.716,.772,1.021,TIMBER)
        d.box((1+s*9.735,-6.536,1.636),(6.382,.076,.978),('9dced2',GLASS))
        for j in range(10):
            x=1+s*(7.338+j*.538)
            d.post(x,-6.951,1.153,.201,.116,RED if j%2 else GOLD,9,.14)
            d.ell((x,-6.951,1.361),(.131,.13,.061),CREAM)
        for y in (1.498,6.49,12.008,17.659):
            d.box((1+s*15.104,y,5.899),(.654,.238,9.989),('ddc3a2',BRUSH))
            d.box((1+s*14.68,y,3.663),(.239,.135,1.317),LANTERN)
        for xx in (7.07,11.883):
            lamp(d,(1+s*xx,-5.666,6.343))
    for y,z,w,h in ((-11.74,3.723,19.951,.299),(-11.577,5.538,19.81,.229),(-11.634,3.966,19.46,.093)):
        m.box((1,y,z),(w,5.543,h),FLEUR)
        for j in range(59):
            d.ell((1+(j-29)*(w-.48)/58,y-2.797,z),(.061,.07,.061),('ffd176',GLINT),0)
    m.box((1,-11.819,4.682),(19.617,4.977,1.669),BRASS)
    print_at(m,(1,-14.316,4.682),19.238,1.443,'水 星 の 手 紙　　　＊　　　月 の 満 ち 欠 け',INDIGO,'ffefc2','brush',
             sub='1 0 : 3 0        1 4 : 0 0        1 7 : 2 0         •         L A T E   S H O W     2 0 : 1 0',lit=True)
    for s in (-1,1):
        with m.at((1+s*9.817,-11.81,4.68),s*pi/2):
            print_at(m,(0,0,0),4.805,1.442,'星 の 座',FLEUR,'fff2c1','heavy',sub='H O S H I N O Z A',lit=True)
    for k in range(3):
        a=13.617-k*3.322
        m.box((1,-9.273,7.363+k*.974),(a,.925,1.059),IVORY)
        m.box((1,-9.273,7.888+k*.974),(a+.15,1.013,.124),JASPER)
    print_at(m,(1,-9.761,7.469),8.199,1.892,'星 の 座','b03b47','fff3d2','heavy',sub='C I N E M A    •    1 9 5 4',lit=True)
    for x in (-4,6): star(m,x,-9.846,7.4,.866,('ed9a48',LIGHT))
    # Projecting three-sided sign atop the corner, readable along the main street.
    m.box((-11.912,-10.106,10.431),(2.151,2.322,10.581),FLEUR)
    for a in (-pi/2,0,pi/2):
        with m.at((-11.912,-10.106,10.431),a):
            print_at(m,(0,-1.18,0),1.931,9.909,'キネマ星の座',CREAM,'ae3538','heavy',vert=True,lit=True)
            for s in (-1,1):m.box((s*1.024,-1.18,0),(.068,.107,10.216),('ffc974',LIGHT))
    star(m,-11.912,-10.259,16.633,1.642,('ffa935',LIGHT))
    for x in (-13,-5,2,9):t.light(x,-12.39,3.294,'ffcf86',188,1.164)
    # Raked seating, level centre aisle and separate lateral aisles.
    if not t.w.has('cinema/seat'):
        k=Mesh()
        for s in (-1,1):
            k.box((s*.286,0,.246),(.056,.414,.495),DARK)
            k.box((s*.286,0,.558),(.074,.467,.112),TIMBER)
        k.box((0,.049,.404),(.53,.511,.147),('913539',BRUSH))
        k.box((0,-.211,.621),(.54,.124,.774),('ab4038',BRUSH))
        k.block((0,0,.442),(.621,.556,.888))
        t.w.add('cinema/seat',k,'craft',6)
    for j in range(10):
        z=.128+.147*(9-j)
        y=3.371+j*1.199
        m.box((1,y,z*.5),(17.254,1.2,z),('8d4c40',BRUSH),True)
        for s in (-1,1):
            for i in range(11):
                t.place('cinema/seat',1+s*(1.306+i*.666),y,z,0,1.,'craft')
            yy=2.774+j*1.199
            for k in range(2):
                d.box((1+s*8.596,yy+.306+k*.566,z+.021),(.044,.339,.025),('ffbe52',LIGHT))
        # The outer stairs are a continuation of each row. Use exactly
        # the same datum, going and riser. A flat bypass remains beyond.
        for sign in (-1,1):
            m.box((1+sign*9.32,y,z*.5),(1.405,1.20,z),('8c4a40',BRUSH),True)
            d.box((1+sign*9.32,y+.581,z+.002),(1.369,.027,.004),BRASS)
            if j<8:
                xx=1+sign*9.985
                d.post(xx,y,z,.811,.027,BRASS)
                d.rod((xx,y-.602,z+.886),(xx,y+.602,z+.739),.035,BRASS)
    m.box((1,18.838,.317),(29.906,2.306,.626),TIMBER,False)
    m.box((1,19.045,5.521),(22.613,.33,9.314),DARK,False)
    print_at(d,(1,18.856,5.554),21.417,8.714,'星 の 座',ENAMEL,'2a364c','brush',sub='上 映 ま で   し ば ら く   お 待 ち く だ さ い',lit=True)
    for s in (-1,1):
        for i in range(12):
            d.post(1+(11.279+.29*i)*s,18.884+.179*sin(i*1.323),.606,10.276,.297,('963533',BRUSH),9)
    for x in (-21.,22.498):
        for y in (-10.643,-5.977,-1.311,3.355):
            park_table(t,x,y,t.r.choice(('9b4242','dab36a','29726b')),.547)
        t.plant(x-4.131,-9.012,'somei',1.571,True)
        t.plant(x,11.776,'keyaki',1.391)
    t.person(-4.696,-11.074,2.809,'daily')
    t.person(-5.513,-11.191,-2.775,'artist')
    t.person(9.734,-6.038,0,'station',.123)
    t.person(7.341,-8.154,2.889,'traveller',.121)
    bicycle_row(t,28.64,-3.668,9,pi/2)
    t.border(spread=4.837)
    t.view('film','星の座 · 电影街',(-18.437,-14.902,.019),(1,-10,6.895))


def library(t):
    m,d=t.m,t.d
    # Long former red-brick customs hall with a cast iron, day-lit central lantern.
    H=pavilion(t,1.8,5.46,41.418,19.907,2,4.988,CLINKER,CREAM,JASPER,False,True,'hip',BOARDWALK,4.94,1.426,.834,4.271)
    y=-4.511; x=1.8
    gallery(m,x,y,.066,18.084,3.932,4.176,CREAM,JASPER,3.733)
    with m.at((x,y,0)),d.at((x,y,0)):
        m.box((0,-.31,7.815),(10.794,.728,5.621),CLINKER)
        lightwell(m,0,-.678,5.89,7.161,2.489,ENAMEL,7,('b7d4ce',GLASS))
        arch(m,0,-.728,8.412,3.564,2.821,ENAMEL,('94bed0',GLASS))
        for s in (-1,1):
            for k in (4.571,9.182,13.816,18.401):
                m.box((s*k,-.306,5.226),(.626,.736,10.546),CLINKER,False)
                for v in (1.,4.8,9.997):
                    m.box((s*k,-.36,v),(.884,.812,.293),CREAM)
            m.beam((0,-.671,12.933),(s*6.459,-.671,10.165),.467,.451,CREAM)
            m.face([(0,-.513,12.699),(s*6.045,-.513,10.099),(0,-.513,10.099)],CLINKER)
        m.box((0,-3.983,4.637),(9.349,.273,1.061),('3a6053',METAL))
        print_at(d,(0,-4.126,4.637),9.184,.933,'市 立 風 待 図 書 館',ENAMEL,TEAL,'brush',sub='K A Z E M A C H I    C I T Y    L I B R A R Y',lit=True)
        m.box((0,10,13.77),(19.642,4.274,2.415),TEAL)
        for i in (-1,1):
            with m.at((0,10,0),pi if i==-1 else 0):
                lightwell(m,0,-2.18,13.309,19.257,1.431,CREAM,19)
            m.slab([(-10.468,10,16.254),(10.468,10,16.254),(10.468,10+i*2.731,14.955),(-10.468,10+i*2.731,14.955)],.215,JASPER,ENAMEL)
    if not t.w.has('library/stack0'):
        for i in range(4):
            k=Mesh()
            for a in (0,pi):
                with k.at((0,0,0),a):shelves(k,(0,-.196,0),1.89,t.r,n=6)
            t.w.add('library/stack'+str(i),k,'craft',6)
    for k in range(2):
        z=.128+4.988*k
        for s in (-1,1):
            for i in range(5):
                for j in range(3):
                    t.place('library/stack'+str(t.r.randrange(4)),x+s*(6.126+i*2.946),6.377+j*1.911,z,pi/2,1,'craft')
            for j in range(4):
                for i in range(2):reading_desk(d,x+s*(5.971+j*3.66),-2.887+i*3.059,z,t.r,2.87)
        if k:
            reading_desk(d,x,4.775,z,t.r,3.034)
        else:
            table(d,(x,5.281,z),5.811,.967,1.026,BLACKWOOD)
            for i in (-1,1):books(d,x+i*1.482,5.217,z+1.027,1.263,13,t.r)
            print_at(d,(x,4.778,.789),1.986,.43,'貸 出 ・ 返 却',ENAMEL,TEAL,'sign')
            t.person(x+.829,6.379,0,'reader',z)
            t.person(x-1.261,4.173,2.843,'daily',z)
    for s in (-1,1):
        for j in range(3):
            x1=x+s*(10.939+4.345*j)
            park_table(t,x1,-8.337,'456d63',j*.721)
            t.plant(x1,-13.734,'somei' if j!=1 else 'keyaki',1.095,True)
            t.place('prop/bench',x1,-14.975,0,0,1.258)
        t.place('goods/book',x+s*4.196,-6.092,0,.118*s,1.12,'props')
    bicycle_row(t,-24,-6.148,8,-pi/2)
    t.person(-4.58,-2.119,0,'reader',.552,'seated')
    t.border(('keyaki','cypress','somei','aoba'),5.57)
    t.view('library','風待図書館 · 阅览室',(-1.163,2.424,.145),(11.42,-.13,2.274))


def clinic(t):
    m,d=t.m,t.d
    cx=-3.418; cy=6.036
    H=pavilion(t,cx,cy,34.118,14.967,3,3.816,WHITE,'679a94',('75928b',METAL),shape='flat',sills=1.027,service=True)
    y=cy-7.474
    # Distinct outpatient desk, waiting area and wards connected by the rear staircase.
    gallery(m,cx,y,0,14.654,6.128,3.209,TEAL,JASPER,3.934)
    m.box((cx,y-6.174,3.492),(9.927,.468,.921),TEAL)
    print_at(m,(cx,y-6.416,3.492),9.786,.814,'風 待 総 合 診 療 所',ENAMEL,TEAL,'sign',sub='K A Z E M A C H I    M E D I C A L    C E N T R E',lit=True)
    m.box((cx+12,y-.184,8.695),(3.685,.329,6.524),CELADON)
    for a in (0,1):
        m.box((cx+12,y-.42,9.241),((2.467,.842)[a],.138,(.841,2.461)[a]),('157b69',LIGHT))
    for i in range(3):
        z=.122+3.816*i
        for s in (-1,1):
            for k in range(2):
                x=cx+s*(6.079+k*6.711)
                if i==0:
                    for a in range(3):
                        with d.at((x,1.404+1.639*a,z),pi):bench(d,length=4.161)
                    table(d,(x,8.153,z),3.72 if s==1 and k else 4.883,1.018,1.051,IVORY)
                    vase(d,(x+1.597,8.153,z+1.053),'85b4b9',t.r)
                    d.box((x-.773,8.147,z+1.335),(.774,.136,.49),PANEL)
                    print_at(d,(x,7.635,z+.621),2.843,.462,('受 付','会 計','小児科','薬 局')[k+(2 if s==1 else 0)],TEAL,ENAMEL,'sign')
                else:
                    for x1 in (-1.34,1.34):
                        bed(d,(x+x1,2.281,z),t.r)
                        d.post(x+x1+.917,2.966,z,2.174,.019,SILVER)
                        d.box((x+x1+.917,2.966,z+1.79),(.23,.09,.383),GLAZED)
                    d.box((x+s*3.271,3.391,z+1.427),(.109,8.164,2.86),WHITE,False)
                    d.box((x,7.416,z+1.347),(3.55,.146,2.728),('a6d0c4',BRUSH),False)
                    # Retractable privacy curtains between beds, clear of the foot aisle.
                    d.box((x,2.19,z+1.58),(.075,2.79,2.67),('f1e7d9',BRUSH),False)
                    d.rod((x,.7,z+2.951),(x,3.68,z+2.951),.033,SILVER)
                    chair(d,(x-1.287,5.412,z))
    from circulation import emergency
    emergency(t)
    print_at(d,(17.831,-.147,4.233),4.338,.651,'救 急 搬 送 口',CREAM,RED,'sign',lit=True)
    for j in range(5):
        x=9.912+j*3.517
        d.box((x,-7.416,.031),(.134,7.342,.041),ENAMEL)
    t.person(cx+5.721,8.993,0,'care',.124)
    t.person(cx-7.341,1.499,pi,'daily',.563,'seated')
    bicycle_row(t,-15.173,-4.092,8)
    for x in (-21.763,-15.863,-9.963,4.711):
        t.plant(x,-13.881,'keyaki' if x<-12 else 'somei',1.065,True)
        t.place('prop/bench',x,-11.753,0,pi)
        t.bush(x-1.818,-13.482,1.431)
    t.border(('keyaki','somei','lemon'),6.711)


def telescope(m,x,y,z,s=1.,a=0):
    with m.at((x,y,z),a):
        for ux,uy in circle(3):
            m.rod((ux*s*.639,uy*s*.639,0),(0,0,1.297*s),.029*s,BLACKWOOD,6,.059*s)
        m.post(0,0,1.173*s,.289*s,.117*s,IRON,10)
        for v,v2,radius,c in ((-.683,.673,.195,ENAMEL),(.672,.797,.223,TEAL),(-.866,-.633,.134,TEAL),(-.993,-.821,.077,DARK)):
            m.rod((0,-v*s,(1.433+v*.446)*s),(0,-v2*s,(1.433+v2*.446)*s),radius*s,c,14)
        m.rod((0,-.796*s,1.79*s),(0,-.804*s,1.794*s),.192*s,GLAZED,14)


def observatory(t):
    m,d=t.m,t.d
    H=pavilion(t,-1.926,4.958,29.837,16.651,2,4.096,('e5e1d5',LIME),'315d78',('b6ccc6',METAL),shape='flat',sills=1.043)
    x,y=2.449,5.143; z=H+1.216
    # Ribbed meridian slit in an aluminium dome. The main telescope passes through it.
    with m.at((x,y,z),.537),d.at((x,y,z),.537):
        m.post(0,0,-1.24,3.376,7.778,IVORY,44)
        m.post(0,0,-.416,1.021,7.834,INDIGO,44)
        for i in (-1,1):
            m.post(0,0,1.411+i*.493,.218,8.034,TEAL,44)
        for a in range(36):
            with d.at((0,0,0),a*pi/18):
                d.box((0,-7.767,.132),(.883,.126,.572),GLAZED)
        def dome(theta,phi,r=7.729):
            return (r*sin(phi),-r*cos(theta)*cos(phi),1.983+r*sin(theta)*cos(phi))
        for side in (-1,1):
            for a,b in pairs(steps(-.015,pi+.015,.105)):
                for i,(f,g) in enumerate(pairs(steps(.247,pi/2,.106))):
                    face=[dome(a,f*side),dome(b,f*side),dome(b,g*side),dome(a,g*side)]
                    if side<0:face.reverse()
                    m.face(face,('cfdbdd',METAL) if i%3 else ('efefdf',METAL))
                    if i%3==0:d.rod(dome(a,f*side),dome(b,f*side),.047,PALE,6)
                m.beam(dome(a,.247*side),dome(b,.247*side),.466,.293,ENAMEL)
                if a>=1.23:
                    m.face([dome(a,.244*side),dome(b,.244*side),dome(b,0),dome(a,0)],('9dadb8',METAL))
            m.post(side*1.492,0,1.839,3.566,.329,IRON,10)
        m.rod((-1.643,0,5.237),(1.643,0,5.237),.391,BLACKWOOD,14)
        for v,q,R,c in ((-2.91,5.76,1.243,'849fa6'),(5.71,7.276,1.403,ENAMEL),(7.276,7.755,1.452,TEAL)):
            m.rod((0,-v,5.236+.533*v),(0,-q,5.236+.533*q),R,c,27)
        m.rod((0,-7.754,9.369),(0,-7.782,9.383),1.26,('36749a',GLASS),26)
    gallery(m,-1.926,-3.403,.012,14.367,2.845,3.174,TEAL,('6a96a1',METAL),3.792)
    print_at(m,(-1.926,-6.289,3.416),8.104,.876,'海 の 星 天 文 台',ENAMEL,INDIGO,'brush',sub='U M I N O H O S H I   •   O B S E R V A T O R Y',lit=True)
    m.box((-1.926,-6.138,3.416),(8.331,.273,.952),INDIGO)
    # Orrery and astronomical displays.
    for k in range(2):
        z=.123+k*4.096
        for s in (-1,1):
            x=-1.926+s*8.511
            d.post(x,3.62,z,.627,2.688,INDIGO,30)
            d.post(x,3.62,z+.627,.081,2.671,('447881',METAL),30)
            d.ell((x,3.62,z+1.237),(.358,)*3,('ffb458',LIGHT),2)
            for j in range(6):
                r=.633+j*.347
                d.loop((x,3.62,z+.73),r,.017,BRASS,34,'z',4)
                X,Y=x+sin(j*2.44)*r,3.62+cos(j*2.44)*r
                d.post(X,Y,z+.73,.444,.019,BRASS,6)
                d.ell((X,Y,z+1.173),(.084+j*.02,)*3,('cead6f','ce5647','4383a0','cc6745','9ea38e','c8a9a1')[j],1)
            d.block((x,3.62,z+.332),(4.954,4.955,.654))
            reading_desk(d,x,9.11,z,t.r)
    for i in range(6):
        x=-15.84+6.217*i
        telescope(d,x,-11.103,.026,1.129+.244*(i%2),.157*(i-2))
        t.place('prop/bench',x,-8.995,0,0,.994)
    t.person(-3.52,-10.161,.013,'reader')
    t.person(9.87,-9.544,.216,'artist')
    t.marker(-5.268,-14.511,.094,INDIGO,'O B S E R V A T O R Y')
    t.border(('cypress','keyaki','pine','somei'),4.29,True)
    t.view('stars','海の星天文台 · 观星坪',(-.76,-12.999,.121),(1.277,2.53,12.8))

"""Two little nurseries. Child-scale joinery, cot room and teaching garden."""
from service_frame import *
from karada import access

TANGERINE='ea8348'
MELON='8ebb70'
SUN='ffca53'
BERRY='c54f4a'
SORA='63abb8'
APPLE='3c8479'
CLOVER='46996f'
YARN=('fff0cb',BRUSH)
COLOURS=(TANGERINE,MELON,SUN,BERRY,SORA,APPLE)


def toy(m,r):
    for x in range(3):
        u=(x-1)*.106
        for y in range(3-x):
            v=.047+.094*y
            m.box((u,0,v),(.096,.101,.092),r.choice(COLOURS))
    m.post(.126,-.112,0,.142,.055,SORA,10)
    m.post(.126,-.112,.142,.112,.085,BERRY,12,.002)
    m.ell((-.156,-.172,.051),(.05,.051,.051),SUN,2)


def lockers(m,n,colour,r):
    for j in range(n):
        x=.359*(j-(n-1)/2)
        m.box((x,0,.571),(.36,.419,1.128),HINOKI)
        for i in range(4):
            z=.174+i*.259
            m.box((x,-.219,z),(.312,.034,.221),shade(OAK,.721))
            for s in (-1,1):
                m.ell((x+s*.061,-.244,z-.057),(.047,.099,.038),r.choice(COLOURS),1)
                m.ell((x+s*.061,-.274,z-.018),(.037,.034,.036),YARN,1)
            m.box((x,-.294,z+.116),(.358,.217,.026),HINOKI)
            m.box((x,-.407,z+.116),(.099,.026,.024),colour)
        m.box((x,0,1.156),(.359,.472,.054),OAK)
    m.block((0,-.067,.578),(n*.361,.656,1.156))


def little_chair(m,x,y,a,c):
    with m.at((x,y,0),a):
        table(m,(0,0,0),.333,.326,.282,c,.045)
        for j in (-1,1):
            m.box((j*.113,.135,.371),(.031,.029,.192),OAK)
        m.box((0,.134,.481),(.311,.047,.107),c)
        m.ell((0,.133,.531),(.154,.023,.053),c,2)


def floor_clock(m,p,colour):
    x,y,z=p
    m.rod((x,y,z),(x,y-.053,z),.267,colour,22)
    m.rod((x,y-.056,z),(x,y-.094,z),.227,ENAMEL,22)
    for u,v in circle(12):
        m.ell((x+.182*u,y-.107,z+.182*v),(.016,.007,.017),colour,1)
    for a in (-.879,1.299):
        m.rod((x,y-.124,z),(x+.132*sin(a),y-.124,z+.132*cos(a)),.017,INK,7)


INK='324761'


def mural(m,x,y,z,r,sky):
    m.box((x,y,z),(2.967,.091,1.186),HINOKI)
    m.box((x,y-.05,z),(2.853,.049,1.065),'daecda')
    for i in range(5):
        xx=x+(i-2)*.548
        m.box((xx,y-.082,z),(.479,.017,.667),PARCHMENT)
        m.ell((xx-.089,y-.099,z+.133),(.064,.007,.064),r.choice((SUN,TANGERINE)),2)
        m.face([(xx-.223,y-.108,z-.218),(xx+.197,y-.108,z-.209),(xx+.062,y-.108,z+.093)],r.choice((MELON,SORA,APPLE)))
        m.box((xx-.064,y-.116,z-.133),(.126,.01,.105),r.choice(COLOURS))
        m.face([(xx-.159,y-.122,z-.083),(xx+.04,y-.121,z-.083),(xx-.062,y-.122,z+.015)],r.choice(COLOURS))
        m.ell((xx,y-.098,z+.303),(.019,.021,.019),BERRY,1)


def courtyard(b,tone,cap,sky):
    m=b.trim
    b.skeleton(IVORY,('ffdfad',BOARD),OAK,tile=HINOKI)
    b.front(0,IVORY,OAK,[(s*2.689,2.404,.419,2.254,4)for s in (-1,1)],arch=.352,skirt=GRANITE)
    b.front(1,('ffdfad',BOARD),tone,[(i*1.976,1.46,.672,2.315,2)for i in (-1.5,-.5,.5,1.5)],
            arch=.491,panels=True,skirt=IVORY)
    b.door(tone,bars=2,panel=.424)
    access(b)
    if sky:
        gabled(b.roof,b.ridge,A,D,b.top,2.236,cap,IVORY,tone,over=.421,clay=False)
        emblem(b,(0,-D-.303,b.top+.992),True)
    else:
        with b.roof.at(yaw=pi/2),b.ridge.at(yaw=pi/2):
            gabled(b.roof,b.ridge,D,A,b.top+.237,2.674,cap,IVORY,tone,hip=2.96,over=.378)
        with b.roof.at((0,-3.674,b.top+.271)),b.ridge.at((0,-3.674,b.top+.271)):
            b.roof.box((0,0,.36),(2.41,2.401,.891),IVORY)
            gabled(b.roof,b.ridge,1.208,1.221,.817,1.137,cap,IVORY,tone,over=.172,clay=False)
        emblem(b,(0,-D-.326,b.top+.991),False)
    for s in (-1,1):
        m.box((s*2.664,-D-.341,3.414),(3.239,.522,.166),OAK)
        for i in range(18):
            x=(1.247+.165*i)*s
            m.box((x,-D-.549,3.866),(.098,.073,.859),COLOURS[i%6])
        m.box((s*2.664,-D-.548,4.321),(3.243,.089,.097),tone)
        flower_box(m,s*2.704,-D-.365,.308,2.246,tone)
        for x in (1.124,4.034):
            m.box((x*s,-D-.46,1.451),(.15,.131,2.889),tone)
        brass_lamp(m,s*1.125,-D-.539,1.798,.103,tone)
    for i in range(26):
        x=(i-12.5)*.336
        c=COLOURS[(i+1)%len(COLOURS)]
        m.slab([(x-.168,-D-.971,2.816),(x+.168,-D-.971,2.816),
                (x+.168,-D-.086,3.157),(x-.168,-D-.086,3.157)],.095,c)
        m.ell((x,-D-.959,2.728),(.171,.047,.148),c,2)
    plate(b.sign,(0,-D-1.044,2.901),3.341,.487,b.name,tone,PARCHMENT,style='round',edge=OAK,lit=True)
    b.light((0,-D-.701,2.172),61)


def emblem(b,p,sky):
    m=b.trim
    with m.at(p):
        if sky:
            # A tiny airship.
            m.ell((0,0,0),(.711,.146,.33),SORA,2)
            m.ell((0,-.093,.023),(.623,.085,.132),IVORY,2)
            m.box((.014,0,-.387),(.373,.151,.133),OAK)
            m.face([(.411,-.016,0),(.783,-.016,.332),(.821,-.016,-.311)],BERRY)
            for k in range(3):m.ell((.184*(k-1),-.182,.023),(.042,.038,.04),INK,2)
        else:
            for u,v in circle(12):
                m.rod((u*.184,0,v*.184),(u*.441,0,v*.441),.122,SUN,10,.057)
            m.rod((0,-.072,0),(0,-.134,0),.251,OAK,18)
        m.rod((0,.311,0),(0,.01,0),.248,HINOKI,12)


def build(b):
    sky=b.zone=='08S616-4'
    tone=SORA if sky else TANGERINE
    cap=('397a8b' if sky else 'c35637',SLATE)
    courtyard(b,tone,cap,sky)
    m=b.room
    r=b.random
    # Teachers can supervise the play table from the reception desk.
    with m.at((0,0,SILL)):
        table(m,(-2.289,1.147,0),2.26,.747,.72,OAK)
        paper(m,(-2.077,1.061,.724))
        books(m,-3.013,1.328,.721,.567,6,r)
        cup(m,-1.467,1.142,.724,tone)
        m.box((-2.621,2.856,1.396),(2.994,.093,2.792),('e2d3b9',LIME),False)
        with m.at((-2.629,2.776,0)):mural(m,0,0,1.684,r,sky)
        with m.at((-2.391,4.017,0)):lockers(m,9,tone,r)
        with m.at((2.094,-.593,0),-pi/2):
            lockers(m,9,tone,r)
            plate(m,(0,-.033,1.476),1.32,.245,'う わ ば き',PARCHMENT,tone)
            for j in range(4):
                x=(j-1.5)*.605
                m.post(x,.044,1.973,.412,.012,CORD,8)
                m.ell((x,.034,1.972),(.146,.149,.081),r.choice(COLOURS),2)
        with m.at((-3.099,-4.075,0),pi):lockers(m,5,tone,r)
        for j in range(5):
            for k in range(5):
                m.box((-3.733+j*.59,-2.992+k*.595,.009),(.591,.596,.018),ink(
                    ('f7dcac','b2d9d3','d6deab','fcbbb0')[int(j+3*k)%4],BRUSH))
        table(m,(-2.627,-1.838,.019),1.491,.802,.463,HINOKI,.057)
        for i in range(4):
            little_chair(m,-2.618+(i%2-.5)*.786,-1.835+(-.734 if i<2 else .734),pi if i<2 else 0,COLOURS[i])
        with m.at((-2.926,-1.766,.483),-.185):toy(m,r)
        with m.at((-2.154,-1.935,.483),.197):toy(m,r)
        with m.at((-4.144,-1.834,0),pi/2):
            mural(m,0,0,1.268,r,sky)
            floor_clock(m,(0,0,2.263),tone)
        for x in (-2.766,-1.611):m.post(x,.869,1.937,.895,.011,OAK,6)
        plate(m,(-2.188,.793,1.938),1.822,.269,'そらぐみ' if sky else 'ひまわりぐみ',PARCHMENT,tone,edge=OAK)
    with m.at((0,0,SILL+LEVEL)):
        with m.at((-3.886,-1.367,0),pi/2):
            shelves(m,(0,0,0),3.497,r,'book',3)
        for col in range(2):
            for j in range(4):
                x=-3.023+col*1.26
                y=-2.982+j*1.776
                m.box((x,y,.119),(.823,1.347,.182),HINOKI,False)
                m.box((x,y,.235),(.793,1.346,.118),YARN)
                m.ell((x,y+.464,.311),(.246,.141,.053),CREAM,2)
                m.box((x,y-.152,.314),(.789,.873,.051),ink(COLOURS[(col+j)%6],BRUSH))
        with m.at((2.08,-.041,0),-pi/2):lockers(m,9,SORA,r)
    b.visit('看积木','幼儿园的积木课桌',[(0,-2.497),(-1.117,-2.497)],(-2.664,-1.817,.744))


CORD='6d5043'

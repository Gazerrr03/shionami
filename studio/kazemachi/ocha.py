"""The view from the cushion: serve a different tea on each side of the cape."""
from service_frame import *
from sentaku import towels
from keepsakes import STORIES, bonsai

INDI='263b64'
MATCHA='92a642'
MINT='90c7b5'
YAMABUKI='eaad3e'
ICHIGO='dc5346'
WINE='853f39'
SNOW='fff5df'
HOMESPUN=('ece9cc',BRUSH)
KURUMI=('8a583b',PLANK)
LACQUER='512632'
STEEL='657481'


def yunomi(m,p,paint,tea):
    x,y,z=p
    m.post(x,y,z,.014,.036,paint,18)
    m.post(x,y,z+.013,.062,.044,paint,21,.051)
    m.post(x,y,z+.074,.004,.046,tea,20)
    m.loop((x,y,z+.077),.05,.004,SNOW,21)
    for h in (.043,.054):m.loop((x,y,z+h),.048,.002,YAMABUKI,18)
    m.ell((x+.013,y+.015,z+.078),(.019,.004,.001),SNOW,1)


def kyusu(m,p,c):
    x,y,z=p
    m.post(x,y,z,.021,.069,c,22,.074)
    m.ell((x,y,z+.092),(.121,.121,.094),c,3)
    m.post(x,y,z+.157,.034,.091,c,20,.061)
    m.loop((x,y,z+.157),.091,.004,YAMABUKI,22)
    m.ell((x,y,z+.203),(.024,.024,.018),c,2)
    m.rod((x-.062,y,z+.062),(x-.188,y,z+.179),.045,c,12,.023)
    m.rod((x-.188,y,z+.179),(x-.189,y,z+.18),.018,LACQUER,12)
    m.rod((x+.015,y-.079,z+.113),(x+.031,y-.229,z+.156),.032,c,14,.037)
    m.rod((x+.031,y-.229,z+.156),(x+.034,y-.233,z+.157),.033,LACQUER,14)


def okashi(m,p,k):
    x,y,z=p
    m.post(x,y,z,.012,.079,SNOW,18,.09)
    m.loop((x,y,z+.013),.089,.006,INDI,18)
    if not k:
        for u,v in circle(5):
            m.ell((x+.023*u,y+.023*v,z+.043),(.029,.029,.026),'f6a99e',2)
        m.ell((x,y,z+.069),(.014,.014,.011),YAMABUKI,1)
    elif k==1:
        m.post(x,y,z+.011,.052,.041,SNOW,22)
        m.post(x,y,z+.031,.012,.042,ICHIGO,22)
        m.ell((x,y,z+.079),(.021,.019,.028),ICHIGO,2)
        for u,v in circle(4):m.ell((x+.013*u,y+.013*v,z+.066),(.009,.012,.008),MATCHA,1)
    else:
        m.box((x,y,z+.041),(.133,.072,.064),'cea85b')
        for i,c in enumerate(('8b472a','90762f','b06540')):
            m.box((x+(i-1)*.044,y,z+.045),(.039,.076,.065),c)
        for j in range(9):m.box((x+.046*sin(j*3.718),y+.024*cos(j*2.91),z+.078),(.007,.008,.004),YAMABUKI)


def serve(m,p,k,deck,c):
    # Face the occupant. Scene point Y is north, front windows are south.
    with m.at(p,pi):
        m.box((0,0,.018),(.987,.553,.035),LACQUER)
        m.box((0,0,.038),(.953,.518,.009),('cc955c',PLANK))
        for s in (-1,1):
            m.box((s*.488,0,.044),(.031,.549,.039),WINE)
            m.box((0,s*.265,.044),(.967,.019,.039),WINE)
            m.box((s*.478,0,.066),(.009,.436,.004),YAMABUKI)
        with m.at((.271,.064,.046),-.421):
            kyusu(m,(0,0,0),c)
        for i in range(2):
            x=.016-i*.273
            y=-.113
            m.post(x,y,.046,.013,.081,WINE,16)
            yunomi(m,(x,y,.059),INDI if i else c,'a1a742' if deck==1 else '916239')
            okashi(m,(x,.119,.046),(k+i+deck)%3)
        for j in range(2):
            m.rod((-.442+j*.022,-.181,.058),(-.413+j*.022,.179,.058),.004,GUN,5,.006)
        m.box((-.431,-.141,.043),(.064,.018,.016),SNOW)


def zabuton(m,c):
    # Low legless zaisu. Lean back slightly against the bentwood frame.
    for s in (-1,1):
        x=s*.244
        m.box((x,0,.054),(.057,.578,.082),KURUMI)
        m.beam((x,.216,.058),(x,.316,.568),.051,.046,KURUMI)
        m.box((x,.062,.178),(.041,.361,.046),KURUMI)
    m.box((0,0,.107),(.555,.484,.076),ink(c,BRUSH))
    m.ell((0,0,.129),(.317,.266,.057),ink(c,BRUSH),2)
    m.box((0,.269,.434),(.501,.088,.201),OAK)
    m.box((0,.247,.443),(.447,.077,.177),ink(c,BRUSH))
    for s in (-1,1):
        for k in range(3):
            m.box((s*(.162+.019*k),-.231,.124),(.009,.022,.056),HOMESPUN)
    m.block((0,.024,.269),(.585,.564,.531))


def hotel_seat(b,level,c,western):
    m=Mesh()
    if western:chair(m,(0,0,0),c=c)
    else:zabuton(m,c)
    p=b.point(-2.34,-2.173,SILL+LEVEL*level+.039)
    key='ocha/'+('chair-' if western else 'zaisu-')+b.zone
    if not b.w.has(key):b.w.add(key,m,'civic',6)
    b.w.place(key,p,b.yaw,1,'furniture',b.zone)


def suites(b,k,c):
    m=b.room
    r=b.random
    west=k==1
    for level in (1,2):
        z=SILL+LEVEL*level
        with m.at((0,0,z)):
            # Tatami, sliding partition and wet-room. Leave a short passage
            # to the stair even with the furo occupied.
            wetroom(m)
            fusuma(m,-4.19,-.843,.148,0,2.89,'e4ddc3' if k==0 else 'ebddcf')
            if not west:
                for j in range(3):
                    for i in range(2):
                        mat_area(m,-3.252+i*1.908,-3.788+j*1.514,1.894,1.488,
                                 'd6c58e' if (j+i)%2 else 'dcdc98')
            if level==1:
                with m.at((-3.336,-1.579,.042)):bed(m,(0,0,0),r,not west)
                # The folded yukata and obi lie at the pillow end of the futon.
                h=.731 if west else .452
                m.box((-3.461,-1.694,h),(.514,.518,.063),ink(c,BRUSH))
                m.box((-3.461,-1.715,h+.046),(.536,.108,.027),YAMABUKI)
                for s in (-1,1):
                    m.beam((-3.461+s*.162,-1.516,h+.04),(-3.461-s*.024,-1.687,h+.04),.033,.018,HOMESPUN)
            else:
                # Tokonoma in the reception suite: alcove, scroll and seasonal arrangement.
                m.box((-3.396,-.309,.147),(1.387,.838,.234),OAK,False,top=HINOKI)
                m.box((-3.396,-.331,2.583),(1.525,.908,.432),SUGI)
                m.post(-2.719,-.641,.166,2.405,.068,OLD,12)
                with m.at((-3.529,-.36,.271)):bonsai(m,True)
                vase(m,(-2.938,-.236,.272),c,r)
                art=('boat','beacon','bough')[k]
                plate(m,(-3.46,-.026,1.56),.717,1.312,STORIES[art][0],INDIGO,'ffedcd',
                      style='brush',mode='woodcut/'+art,edge=KURUMI)
                for h in (.873,2.245):
                    m.rod((-3.851,-.084,h),(-3.065,-.084,h),.023,KURUMI)
                cabinets(m,1.239,-1.579,-.227,.043,TEAK,4,2)
                # Folded bedding beside the tokonoma in the evening salon.
                with m.at((-3.558,-1.526,.026)):
                    for j in range(3):
                        m.box((0,0,.11+j*.176),(1.014,1.097,.171),HOMESPUN if j!=1 else ink(c,BRUSH),False)
                    m.ell((0,.232,.594),(.413,.219,.109),CREAM,2)
            table_z=.721 if west else .386
            table(m,(-2.056,-3.249,.034),1.342,.936,table_z,TEAK)
            serve(m,(-2.056,-3.249,table_z+.038),k,level,c)
            hotel_seat(b,level,c,west)
            with m.at((-1.024,-3.257,.039),pi/2):
                if west:chair(m,(0,0,0),c=c)
                else:zabuton(m,c)
            # A separate stand for the kettle, cups, overnight bag and local map.
            with m.at((1.796,-.924,0),-pi/2):
                cabinets(m,1.492,0,0,0,TEAK,3,2)
                table(m,(1.309,0,0),.927,.757,.754,TEAK)
                towels(m,1.231,-.048,.761,r)
                paper(m,(1.641,-.143,.761))
                m.box((-1.538,0,.293),(.732,.314,.574),COGNAC,False)
                for s in (-1,1):
                    m.box((-1.538+s*.218,0,.294),(.046,.327,.584),KURUMI)
                    m.box((-1.538+s*.094,0,.612),(.026,.045,.093),BRASS)
                m.box((-1.538,0,.656),(.231,.04,.037),KURUMI)
            m.box((-1.794,2.356,1.117),(.118,.081,2.234),STEEL)
            m.rod((-1.819,2.352,2.245),(-1.819,3.964,2.245),.023,STEEL)
            for j in range(12):
                m.box((-1.834,2.451+.133*j,1.188),(.08,.128,2.062),HOMESPUN if j%2 else ink(c,BRUSH))
            m.box((-1.277,4.239,.769),(1.242,.581,.072),HINOKI)
            m.ell((-1.219,4.104,.825),(.364,.222,.163),HOMESPUN,2)
            m.line([(-1.214,4.37,.733),(-1.214,4.37,1.161),(-1.214,4.193,1.149)],.022,SILVER)
            # Bell cord and a warm reading lantern frame each table.
            m.post(-3.858,-3.411,.048,.584,.026,TEAK)
            m.post(-3.858,-3.411,.047,.072,.154,KURUMI,12)
            lantern(m,(-3.858,-3.411,.749),.209,BULB)
        b.light((-3.842,-3.407,z+.749),29,'ffd792',.421)
    z=SILL+2*LEVEL
    b.visit('楼上喝茶',('凪的和室','月之客室','夕映的和室')[k],
            [(3.35,-3.39),(3.35,3.018,1),(0,3.018,1),(0,-3.39,1),
             (3.35,-3.39,1),(3.35,3.018,2),(0,3.018,2),(0,-1.824,2),(-1.146,-1.829,2)],
            (-2.237,-3.241,z+.871),deck=2)
    b.view(('naginoma','tsuki','yubae')[k],b.name+' · お茶の時間',(-1.198,-1.872,z),
           (-2.206,-3.238,z+.829))


COGNAC=('b77c47',BRUSH)
TEAK=('8a5a39',PLANK)

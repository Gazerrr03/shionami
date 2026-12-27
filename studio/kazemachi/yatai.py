"""白砂の夜店 ・ the same carpenter's demountable booth, six family trades."""
from ennichi import *

from yatai_menu import STANDS, XSTALL, GAPS, SHELF

FRAME=1.763
# The chochin kit has a bottom cap at -.272 and its hanging loop at +.352.
# Reserve the counter depth behind the curtain for the complete lantern.
CHOCHIN_SCALE=.87
CHOCHIN_CENTRE=(1.486,-.703,2.084+.272*CHOCHIN_SCALE)
CHIP=('ffddac',BRUSH)
PAPER=('fff6dc',BRUSH)
STEEL=('a2b2b5',METAL)
WICKER=('c18b4d',BRUSH)


def lattice():
    m=Mesh()
    for s in (-1,1):
        x=s*FRAME
        for side in (-1,1):
            y=side*1.053
            m.box((x,y,1.322),(.084,.084,2.644),OIL,False)
            m.box((x,y,.098),(.123,.128,.196),TAR)
            for z in (.233,.874,1.812,2.469):
                m.box((x,y,z),(.089,.094,.041),BRASS)
            m.beam((x,0,3.063),(x,y*1.216,2.557),.062,.086,PALE_WOOD)
            m.beam((x,y,1.782),(x,y*.33,2.457),.062,.083,OIL)
            m.beam((x,y,2.044),(x*.746,y,2.448),.058,.078,OIL)
            if s>0:m.box((0,y,2.477),(3.7,.083,.084),PALE_WOOD)
        m.box((x,0,2.431),(.082,2.623,.072),OIL)
        m.box((x,0,2.729),(.077,.071,.533),OIL)
        m.box((x,0,.643),(.072,2.121,.081),TAR)
        for n in range(6):
            m.post(x,.986,.753+n*.284,.094,.089,WICKER,13)
    m.box((0,0.,3.078),(3.969,.079,.077),TAR)
    for j in range(16):
        x=(j-7.5)*.211
        m.box((x,-.684,.453),(.208,.151,.802),shade(OIL,1.+.09*sin(j*17)))
        m.box((x,.977,.412),(.207,.09,.763),PALE_WOOD)
    for y in (-.775,.555):
        m.box((0,y,.817),(3.422,.579,.072),OIL)
        m.box((0,y,.878),(3.461,.667,.073),PALE_WOOD)
        m.box((0,y,.922),(3.497,.692,.01),CHIP)
        m.block((0.,y,.447),(3.431,.639,.893))
        for s in (-1,1):
            m.box((s*1.518,y,.447),(.086,.394,.894),OIL)
    m.box((0,-1.078,.084),(3.516,.055,.107),TAR)
    m.box((0,-.896,2.404),(2.852,.081,.059),IRON)
    m.box((0,-.896,2.369),(2.59,.049,.016),WHITE_LIGHT)
    m.box((0,1.139,1.358),(3.491,.035,2.152),EGG)
    # The service wall faces the beach path. A ladder frame is jointed
    # behind the canvas, with two shallow crates for empties and ice.
    for s in (-1,1):
        m.beam((1.713*s,1.184,.16),(.068*s,1.184,2.41),.069,.051,PALE_WOOD)
    for x in (-1.026,.124,1.192):
        m.box((x,1.204,.837),(.042,.078,1.667),OIL)
    for z in (.073,.832,2.413):
        m.box((0.,1.164,z),(3.655,.056,.107),OIL)
    for dx in (-1.123,-.374):
        with m.at((dx,1.478,.0)):
            m.box((0,0,.044),(.626,.416,.067),TAR)
            for n in range(3):
                for s in (-1,1):
                    m.box((.307*s,0.,.131+n*.121),(.026,.416,.099),PALE_WOOD)
                    m.box((0.,.201*s,.131+n*.121),(.622,.025,.099),CEDAR)
            m.block((0,0,.197),(.622,.421,.396))
            for x in (-.177,0.,.177):
                for y in (-.093,.093):
                    m.post(x,y,.068,.276,.077,'1d6158',10)
                    m.post(x,y,.344,.141,.075,'287071',10,.036)
                    m.post(x,y,.482,.024,.043,BRASS,10)
    return m


def noren(index):
    code,label,shop,price,base,fg,owner=STANDS[index]
    m=Mesh()
    # Fitted canvas roof, stripes and scalloped edges. There is an open
    # side on each end so the merchant has a real way in.
    for j in range(18):
        x=(j-9)*.221
        c=ink(base if j%2==0 else fg,BRUSH)
        k=x+.221
        for s in (1,-1):
            edge=1.441*s
            m.face([(x,0,3.161),(k,0,3.161),(k,edge,2.576),(x,edge,2.576)],c)
            m.face([(x,edge,2.579),(x,edge,2.389),(x+.065,edge,2.333),
                    (k-.065,edge,2.333),(k,edge,2.389),(k,edge,2.579)],c)
    for j in (0,1):
        with m.at(yaw=j*pi):
            m.box((0.,-1.475,2.548),(3.134,.044,.558),OIL)
            print_at(m,(0.,-1.505,2.54),3.112,.544,label,fg,base,'brush',lit=True)
            for x in (-1.548,1.548):
                m.box((x,-1.509,2.548),(.027,.02,.576),GOLD)
            m.box((0.,-1.495,2.842),(3.156,.037,.032),PALE_WOOD)
        # Indigo split curtains, dye bleeds and an embroidered wave hem.
        for i in range(4):
            x=1.709-j*2.332-i*.286
            y=-1.249
            t=.271
            a=2.482
            b=1.999+.032*sin(7*i+j)
            c=ink(base,BRUSH)
            m.face([(x,y,b),(x-t,y,b+.022),(x-t,y+.036,a),(x,y+.036,a)],c)
            wave(m,(x-t*.525,y-.003,b+.042),.251,.073,fg)
    # Split front apron. The bamboo slat counter casts onto the dye.
    for j in range(8):
        x=(j-3.5)*.422
        with m.at((x,-1.117,.069)):
            m.face([(-.204,-.026,.01),(.21,-.021,.044),(.211,.038,.781),(-.21,.038,.781)],
                   ink(base,BRUSH))
            for z in (.093,.153):
                m.box((0,-.028,z),(.393,.014,.014),fg)
            with m.at((0,-.022,.224)):wave(m,(0.,0.,0.),.411,.278,fg)
    for s in (-1,1):
        x,y,z=CHOCHIN_CENTRE
        m.rod((x*s,-1.053,2.477),(x*s,y,z+.352*CHOCHIN_SCALE),.012,IRON,6)
        m.box((1.69*s,-.252,.615),(.024,.421,.464),ink(base,BRUSH))
    # Tall price card and maker's seal on the back wall.
    if code!='kamen':
        print_at(m,(.974,1.112,1.703),1.377,.432,shop,base,EGG,'brush')
        print_at(m,(-1.289,1.109,1.596),.376,1.308,price,AI,fg,'brush',vert=True)
    m.box((1.376,-1.044,1.067),(.491,.064,.281),OIL)
    m.box((1.376,-1.081,1.068),(.469,.014,.264),EGG)
    print_at(m,(1.376,-1.092,1.066),.442,.256,price,SEAL,EGG,'brush',mode='bare')
    with m.at((0.,1.257,1.599),pi):
        m.box((0.,.019,0.),(1.53,.031,.479),OIL)
        print_at(m,(0.,-.003,0.),1.466,.429,shop,fg,base,'brush')
    for s in (-1,1):
        m.beam((s*1.552,-1.029,2.704),(s*1.55,-1.482,2.504),.053,.065,TAR)
        m.beam((s*1.552,1.029,2.704),(s*1.55,1.482,2.504),.053,.065,TAR)
    return m


def setdown(w,world,hang):
    from natsukashi import loads
    from festival_people import staff, evening_out
    w.add('yatai/trestle',lattice(),'matsuri',9)
    for i,(code,label,shop,price,base,fg,address) in enumerate(STANDS):
        side=1 if i%2 else -1
        theta=-side*pi/2
        p=at(XSTALL*side,GAPS[i//2])
        zone='stall-'+code
        def place(v):return rotpt(v,theta,p)
        w.place('yatai/trestle',p,theta,1.,'street',zone)
        w.put('yatai/'+code,noren(i),'street',zone,'matsuri',7,p,theta)
        frame,goods=loads(code)
        w.put('yatai/wares-'+code,frame,'craft',zone,'matsuri',8,p,theta)
        w.put('yatai/finish-'+code,goods,'props',zone,'matsuri',7,p,theta)
        for s in (-1,1):
            x,y,z=CHOCHIN_CENTRE
            hang(place((x*s,y,z)),[1,0,3,2,4,0][i],CHOCHIN_SCALE,theta,zone)
        w.light(place((-.028,-1.041,2.04)),'ffdb9b',88,.525)
        staff(w,world,i,address,place((-.374+.17*(i%3),-.148,.006)),theta,base)
    evening_out(w,world)

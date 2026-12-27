"""Yuki Veterinary Clinic • an open examination table and a very calm visitor."""
from karada import *

FOX='cb7233'
APRICOT='eba153'
BLUEBERRY='213445'
CHIN='fff2d9'
SNOUT='383037'
STRAP='bd4331'
SUNFLOWER='fac231'
BEAN='442b25'


def paw(m,p,s,c):
    x,y,z=p
    m.ell((x,y,z-.111*s),(.207*s,.019,.146*s),c,2)
    for sign in (-1,1):
        m.ell((x+.145*s*sign,y,z-.161*s),(.116*s,.03,.118*s),c,2)
        m.ell((x+.115*s*sign,y-.014,z+.179*s),(.081*s,.027,.124*s),c,2)
        m.ell((x+.278*s*sign,y-.014,z+.061*s),(.073*s,.028,.108*s),c,2)


def shiba():
    m=Mesh()
    # Haunches, hock, lower leg, dewclaw and front toes.
    m.ell((0,.041,.208),(.139,.163,.183),FOX,3)
    m.ell((0,-.033,.317),(.143,.151,.205),APRICOT,3,axis=(0,-.367,1))
    m.ell((0,-.154,.328),(.113,.069,.154),CHIN,2,axis=(0,-.272,1))
    for s in (-1,1):
        m.ell((s*.106,.042,.146),(.089,.126,.117),APRICOT,2)
        m.ell((s*.127,-.001,.078),(.058,.103,.063),FOX,2)
        m.ell((s*.134,-.062,.041),(.047,.085,.039),CHIN,2)
        m.rod((s*.077,-.114,.286),(s*.081,-.159,.046),.043,CHIN,12,.024)
        m.ell((s*.087,-.112,.253),(.047,.041,.094),APRICOT,2)
        m.ell((s*.078,-.179,.038),(.038,.064,.036),CHIN,2)
        for x in (-.019,0,.019):
            m.ell((s*.078+x,-.224,.021),(.012,.025,.017),CHIN,1)
            m.ell((s*.078+x,-.242,.018),(.005,.007,.007),BEAN,1)
    m.post(0,-.087,.391,.048,.144,STRAP,20)
    m.ell((0,-.229,.386),(.023,.017,.023),BRASS,2)
    body=m
    m=Mesh()
    # Two-tone curl raised off the flank.
    tail=[(0,.152,.193),(.077,.216,.222),(.161,.181,.322),(.197,.094,.328),(.214,.065,.291),
          (.211,.067,.233),(.195,.113,.233)]
    for k,(a,c) in enumerate(pairs(tail)):
        r=.047+.009*sin(k*.87)
        m.rod(a,c,r,APRICOT if k<4 else CHIN,12,r*.974)
        m.ell(c,(r,r,r),APRICOT if k<4 else CHIN,2)
    curl=Mesh()
    curl.embed(m,(0,-.152,-.193))
    m=Mesh()
    # Broad wedge, two cream patches, prick ears and brows.
    with m.at((0,-.02,.101),-.107):
        m.ell((0,0,0),(.177,.158,.143),FOX,3)
        m.ell((0,-.017,.022),(.163,.143,.133),APRICOT,3)
        m.ell((0,-.072,-.048),(.168,.112,.082),CHIN,3)
        for s in (-1,1):
            u=s*.105
            root=(u,-.013,.09)
            tip=(.137*s,-.009,.219)
            m.rod(root,tip,.069,FOX,10,.016)
            m.ell(tip,(.017,.014,.02),FOX,2)
            a=(s*.058,-.08,.104)
            b=(s*.146,-.075,.105)
            c=(s*.134,-.038,.203)
            m.face([a,b,c] if s>0 else [b,a,c],'94513d')
            m.ell((s*.076,-.146,.013),(.026,.016,.021),BEAN,2)
            m.ell((s*.075,-.155,.014),(.017,.011,.016),SNOUT,2)
            m.ell((s*.074-.006,-.166,.021),(.005,.004,.006),CERAMIC,2)
            m.ell((s*.078,-.13,.054),(.027,.012,.011),CHIN,2)
            m.ell((s*.034,-.148,-.026),(.037,.034,.031),APRICOT,2)
            m.ell((s*.033,-.168,-.05),(.048,.041,.04),CHIN,3)
            m.line([(0,-.189,-.077),(s*.041,-.183,-.09),(s*.079,-.161,-.071)],.004,BEAN,6)
        m.ell((0,-.192,-.034),(.037,.023,.022),SNOUT,3)
        m.ell((-.009,-.215,-.026),(.014,.004,.004),'938482',1)
        m.ell((0,-.162,-.103),(.024,.018,.021),'db7466',2)
    return [('shiba',body,(0,0,0),''), ('curl',curl,(0,.152,.193),'yuki#tail'),
            ('ears',m,(0,-.099,.425),'yuki#head')]


def carriage(m,p):
    x,y,z=p
    m.box((x,y,z+.106),(.511,.675,.218),AQUA_GREEN)
    m.box((x,y,z+.229),(.543,.727,.045),DOVE)
    m.box((x,y,z+.337),(.482,.661,.192),CERAMIC)
    for i in range(8):
        m.box((x,y+(i-3.5)*.075,z+.337),(.494,.019,.121),PEAT)
    m.box((x,y-.34,z+.229),(.386,.041,.334),PEAT)
    for j in range(6):m.box((x+(j-2.5)*.061,y-.364,z+.228),(.008,.015,.331),DOVE)
    for j in range(4):m.box((x,y-.374,z+.136+j*.071),(.384,.009,.008),DOVE)
    m.box((x,y,z+.474),(.225,.039,.035),GUN)
    for s in (-1,1):m.post(x+s*.11,y,z+.415,.063,.014,GUN)
    m.block((x,y,z+.244),(.522,.69,.488))


def build(b):
    front(b,'bd623d',2)
    counter(b,'ゆ き　動 物 病 院',AQUA_GREEN,wood=OAK,top=CERAMIC)
    m=b.room
    r=b.random
    with m.at((0,0,SILL)):
        lounge(m,('96b6ab',BRUSH))
        with m.at((-3.94,-1.436,0),pi/2):
            sink(m,(0,0,0))
            for s in (-1,1):
                displays(m,s*1.464,0,5,r,OAK,4)
        # Small scale, calibrated mat, a jar of treats and a parked carrier.
        m.post(-2.487,-1.644,0,.117,.428,DOVE,18)
        m.post(-2.487,-1.644,.114,.603,.144,ALUMINIUM,12)
        m.box((-2.487,-1.644,.744),(1.218,.931,.139),CERAMIC,False)
        m.box((-2.487,-1.644,.822),(1.081,.816,.027),('a8d5bf',BRUSH))
        m.box((-1.878,-1.704,.796),(.045,.37,.117),GUN)
        m.box((-1.848,-1.706,.809),(.019,.267,.054),('95cdaf',LIGHT))
        m.block((-2.487,-1.644,.381),(1.128,.833,.758))
        m.post(-2.883,-1.39,.839,.212,.076,'bd8b53',12)
        m.post(-2.883,-1.39,1.043,.033,.081,CERAMIC,12)
        m.post(-2.886,-1.389,.912,.064,.077,CREAM,12)
        carriage(m,(-2.895,-3.393,0))
        carriage(m,(-1.866,-3.624,0))
        cabinets(m,2.931,-2.653,4.137,mat='90b3a7')
        with m.at((2.421,-.91,1.653),-pi/2):
            for i in range(5):
                paw(m,((i-2)*.622,-.02,.184*cos(i*3.04)),.606,r.choice([APRICOT,FOX,APPLE]))
            m.box((0,.024,0),(3.42,.042,.974),IVORY)
    feet=b.point(-2.4,-1.619,SILL+.839)
    angle=b.yaw+1.526
    for key,part,pivot,actor in shiba():
        b.w.put('yuki/'+key,part,'furniture',b.zone,'civic',6,rotpt(pivot,angle,feet,(1,1,1)),angle,1,actor)
    with m.at((0,0,SILL+LEVEL)):
        examination(m,(-2.356,-1.392,0),AQUA_GREEN)
        cabinets(m,2.847,-2.448,4.103,mat='b7836a')
        with m.at((2.076,-1.029,0),-pi/2):sink(m,(0,0,0))
        for i in range(3):carriage(m,(-3.664,-2.354+.878*i,0))
    b.visit('看柴犬','动物医院的柴犬',[(0,-1.514),(-1.334,-1.528)],(-2.391,-1.643,1.372))
    b.view('yuki','ゆき動物病院 · 診察台',(-1.528,-1.758,SILL),(-2.399,-1.621,1.363))


ALUMINIUM='b8c2c8'

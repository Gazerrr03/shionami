"""縁日 ・ reusable physical paper lanterns, torii-like festival gate and yagura.

The stall frame, fabric, lacquered lettering and merchandise are independent
objects. Roll each storefront to either side of a lane without reversing print.
"""
from hama import *


def pleated(m,z0,z1,radius,rag,colour,n=20):
    """A coiled cane former under a translucent paper skin."""
    last=None
    for j in range(17):
        s=j/16.
        r=radius*(.543+.457*(1.-(s*2.-1.)**2)**.51)*(1.+(j%2)*rag)
        z=lerp(z0,z1,s)
        ring=[(x*r,y*r,z) for x,y in circle(n,pi/n)]
        if last:
            c=shade(colour,(.779+.221*sin(pi*s))*(1.-.076*(j%2)))
            for k in range(n):m.face([last[k-1],last[k],ring[k],ring[k-1]],c)
        last=ring


def chochin(k):
    m=Mesh()
    r=.16
    c=(WHITE_LIGHT,RED_LIGHT,('eb9746',LIGHT),('f47969',LIGHT),('6bc6bd',LIGHT))[k]
    pleated(m,-.236,.236,r,.035,c,16)
    for j in (-1,1):
        m.post(0,0,.247*j-.025,.05,.104,TAR,12)
        m.post(0,0,.236*j-.004,.01,.106,BRASS,12)
        m.post(0,0,.198*j-.003,.006,.132,shade(c,.51),16)
        m.post(0,0,.166*j-.003,.006,.147,shade(c,.63),16)
    m.loop((0.,0.,.279),.073,.008,IRON,14,'y')
    if k in (0,1,2):
        # Printed on both faces, even when viewed from the back of the booth.
        for j in (0,1):
            with m.at(yaw=j*pi):
                print_at(m,(0.,-.166,.002),.18,.184,('風','祭','波')[k],
                         AI if k==0 else 'ffe5ad',('ffe39b','dd4428','e48f41')[k],'brush',mode='bare',lit=True)
    return m


def lamps(w):
    for i in range(5):w.add('matsuri/chochin'+str(i),chochin(i),'matsuri')
    def hang(p,kind=0,scale=1.,a=0.,zone=FRONT):
        w.place('matsuri/chochin'+str(kind),p,a,scale,'flags',zone)
    return hang


def wave(m,p,width,height,mat):
    # Small foaming waves and flying spray, in the vertical XZ plane.
    x,y,z=p
    for n in range(3):
        rad=.485-.113*n
        for i in range(12):
            a,b=i*pi/12,(i+1)*pi/12
            def v(t,s):return x+cos(t)*width*s,y,z+sin(t)*height*s*2.
            m.face([v(a,rad-.022),v(a,rad),v(b,rad),v(b,rad-.022)],mat)


def frame(w,hang):
    # The gateway is a temporary shipwright's frame with square cedar feet,
    # pegged knee braces, a ridge cover and two banks of red paper lights.
    m=Mesh()
    sign=Mesh()
    for side in (-1,1):
        x=2.09*side
        m.box((x,0,2.069),(.159,.161,4.139),OIL)
        m.box((x,0,.367),(.314,.376,.734),TAR,False)
        for j in range(4):
            m.box((x,0,.864+.081*j),(.168,.168,.044),GOLD)
        for k in (-1,1):
            m.beam((x,.503*k,.047),(x,.008,1.579),.086,.098,PALE_WOOD)
            m.box((x,.354*k,.046),(.257,.792,.092),TAR,False)
        m.beam((x,.04,2.48),(x-.669*side,.04,3.317),.119,.141,PALE_WOOD)
        for z in (.717,3.182,4.004):
            m.box((x,0,z),(.17,.19,.062),BRASS)
        for j in range(2):
            with sign.at((x,0,1.578),j*pi):
                sign.box((0.,-.114,0.),(.335,.076,1.352),OIL)
                print_at(sign,(0.,-.155,0.),.307,1.321,'風待町' if j==0 else '交通安全',SEAL,EGG,'brush',vert=True,lit=True)
        for j in range(2):
            xx=x+side*(.379+.466*j)
            z=2.629+.272*j
            m.post(xx,0,z+.369,3.293-z-.369,.014,TAR,5)
            hang(at(xx,-5.042,z),1-j,1.149,0.)
    for z,k,h in ((3.216,3.262,.152),(3.345,3.047,.091),(3.934,2.915,.127)):
        m.box((0.,0.,z),(k*2,.273,h),OIL)
        m.box((0.,-.152,z),(2*k+.068,.045,h*.44),BRASS)
    for side in (-1,1):
        m.beam((0,0,4.197),(0,side*.361,3.995),5.971,.075,AI)
        m.beam((0,side*.365,4.011),(0,side*.357,3.958),6.047,.076,GOLD)
    m.box((0,0,4.22),(6.072,.159,.132),LACQUER)
    sign.box((0,0.,3.614),(4.086,.224,.754),OIL)
    for j in range(2):
        with sign.at(yaw=j*pi):
            print_at(sign,(0,-.121,3.606),4.047,.744,'白砂 海まつり' if j else 'また来年　白砂浜',EGG,
                     '224962','brush','S H I R A S U N A      ・      風 待 町',lit=True)
            for side in (-1,1):
                for k in range(3):
                    wave(sign,(side*(2.237+.265*k),-.22,3.491),.274,.261,EGG)
            sign.box((0,-.167,3.166),(4.711,.065,.011),WHITE_LIGHT)
    w.put('matsuri/entry',m,'street',FRONT,'matsuri',7,p=at(0.,-5.042))
    w.put('matsuri/kangaku',sign,'detail',FRONT,'matsuri',p=at(0.,-5.042))
    w.light(at(0.,-5.06,3.021),'ffcc85',224,.904)


def alley(w,hang):
    m=Mesh()
    ends=[-6.478,-11.026,-15.781,-20.324]
    for j,y in enumerate(ends):
        h=4.877+(-.209,.061,.236,.063)[j]
        for s in (-1,1):
            x=2.796*s
            m.post(x,y,0.,h+.171,.062,PALE_WOOD,10,.048)
            m.box((x,y,.303),(.283,.281,.606),TAR,False)
            for k in (0,1,2):
                m.post(x,y,h-.107+k*.041,.026,.067,shade(OIL,.711),10)
            if j:cable(m,(x,ends[j-1],last),(x,y,h),.24,.015,TAR,14,5)
        cable(m,(-2.796,y,h),(2.796,y,h),.612,.016,TAR,20,5)
        for k in range(9):
            v=(k+.5)/9
            z=h-v*(1.-v)*4*.612
            x=lerp(-2.796,2.796,v)
            m.post(x,y,z-.16,.161,.012,IRON,6)
            hang(at(x,y,z-.463),(k+j)%2 if j!=1 else (0,2,3)[k%3],1.045,.06*sin(k*2))
        last=h
        w.light(at(0.,y,h-1.191),'ff9f55',155,.741)
    w.put('matsuri/aisle',m,'street',FRONT,'matsuri',p=P)


def tomoe(m,p,side,r):
    x,y,z=p
    # A circle enclosing three comma-shaped clouds on a rawhide head.
    for k in range(3):
        a=k*tau/3.
        def pt(u,t,d=0.):return x+r*u*cos(t+a),y+side*d,z+r*u*sin(t+a)
        c=pt(.464,.389)
        col='482f29'
        m.rod(c,vadd(c,(0,.003*side,0)),r*.278,col,19)
        for j in range(14):
            t=j/14
            q=(j+1)/14
            m.face([pt(.213+t*.57,.389+1.646*t,.0005),
                    pt(.735+t*.052,.389+1.646*t,.0005),
                    pt(.735+q*.052,.389+1.646*q,.0005),
                    pt(.213+q*.57,.389+1.646*q,.0005)],col)
    m.loop(p,r*.895,.008,'633534',35,'y',5)


def taiko():
    m=Mesh()
    for x in (-.445,.445):
        for y in (-.307,.307):
            m.box((x,y,.307),(.156,.167,.602),LACQUER)
            m.box((x,y,.113),(.172,.184,.047),BRASS)
        m.box((x,.0,.538),(.165,1.156,.143),LACQUER)
    for y in (-.327,.327):
        m.box((0.,y,.265),(1.069,.115,.169),LACQUER)
        m.beam((-.49,y,.677),(-.162,y,.438),.156,.172,OIL)
        m.beam((.49,y,.677),(.162,y,.438),.156,.172,OIL)
    z=1.136
    lacquer=('8c3423',BRUSH)
    for s in (-1,1):
        for j in range(7):
            f,g=j/7,(j+1)/7
            def radius(t):return .599+.075*cos(t*pi*.5)
            m.rod((0,.499*f*s,z),(0,.499*g*s,z),radius(f),shade(lacquer,1.-.116*g),40,radius(g),False)
        m.rod((0,.497*s,z),(0,.541*s,z),.605,EGG,44)
        for j,(y,r) in enumerate(((.462,.605),(.421,.618),(.388,.627))):
            m.loop((0.,y*s,z),r,.021,('d6ae6c',AI,'ebcfa4')[j],44,'y',6)
        for j in range(48):
            a=j*tau/48.
            m.ell((cos(a)*.616,.438*s,z+sin(a)*.616),(.023,.017,.023),'2f261e',0)
        m.loop((0.,.541*s,z),.542,.006,'b99562',44,'y',5)
        tomoe(m,(0.,.544*s,z),s,.317)
        m.loop((.671*s,0,z),.103,.017,BRASS,16,'x',6)
    for j in (-1,1):
        m.rod((j*.404,-.537,1.783),(j*.146,-.062,1.846),.028,PALE_WOOD,9,.023)
    m.block((0,0,.872),(1.43,1.18,1.751))
    return m


def tower(w,hang):
    m,d=Mesh(),Mesh()
    h=1.76
    r=2.42
    center=at(*STAGE)
    m.box((0.,0.,h-.112),(2*r,2*r,.224),TAR,True)
    # The skirt masks a braced frame. The stair apron remains open.
    for j in range(4):
        with m.at(yaw=j*pi/2):
            for k in range(12):
                a=4.76*(k/12.-.5)
                b=a+4.76/12
                red=CINNABAR if k%2 else EGG
                for n in range(4):
                    u,v=lerp(a,b,n/4),lerp(a,b,(n+1)/4)
                    def point(x,z):return x,-2.3195-.031*sin(x*14-.327*z),z
                    m.face([point(u,.059),point(v,.059),point(v,h-.171),point(u,h-.171)],ink(red,BRUSH))
                if j==0 and .31<a<1.892:continue
                for y,z in [(-2.26,.465),(-2.26,.953)]:
                    m.box(((a+b)/2,y,z+h),(b-a+.004,.082,.074),LACQUER)
                m.box(((a+b)/2,-2.26,h+1.017),(b-a+.004,.134,.065),OIL)
            for x in (-1.968,-.802,.316,1.944):
                m.box((x,-2.264,h+.531),(.082,.082,1.053),LACQUER)
                m.box((x,-2.26,h+1.081),(.099,.1,.079),BRASS)
            sections=[(-2.261,.349),(1.98,2.265)] if j==0 else [(-2.26,2.26)]
            for a,b in sections:m.block(((a+b)/2,-2.263,h+.537),(b-a,.086,1.072))
            m.box((-2.228,-2.228,(h+2.884)/2),(.172,.172,h+2.884),OIL,False)
            # Four sloping roof panes with a curved hem and a brass crest.
            for n in range(4):
                a=n/4
                b=(n+1)/4
                def eave(t):return 5.613*(t-.5),-2.807,5.152+.141*(t*2.-1.)**4
                m.face([eave(a),eave(b),(0.,0.,6.362)],ink(CINNABAR if (j+n)%2 else EGG,BRUSH))
                m.beam(eave(a),eave(b),.07,.103,OIL)
                m.beam(eave(a),(0.,0.,6.353),.082,.066,PALE_WOOD)
            m.box((0.,-2.241,4.857),(4.59,.194,.205),OIL)
            for k in range(7):
                x=(k-3)*.618
                m.post(x,-2.246,4.727,.124,.012,TAR)
                hang(vadd(center,rotpt((x,-2.247,4.298),j*pi/2)),(k+j)%2,1.17,j*pi/2,STEPS)
            if j:
                with d.at((0.,-2.406,1.046)):
                    d.box((0.,0.,0.),(3.829,.054,.761),AI)
                    print_at(d,(0.,-.03,0.),3.789,.72,'浜太鼓保存会',EGG,'1d4554','brush',lit=True)
    m.box((0,0,.873),(4.631,4.631,1.741),OIL,False)
    m.post(0.,0.,6.314,1.295,.049,PALE_WOOD,9)
    m.ell((0,0,7.654),(.096,.096,.124),BRASS,2)
    for j in range(10):
        x=1.142
        y=-5.54+(j+.5)*.312
        z=.176*(j+1)
        m.box((x,y,z-.086), (1.52,.312,.172), OIL,True,top=PALE_WOOD)
        m.box((x,y-.154,z-.012),(1.52,.026,.027),BRASS)
    for s in (-1,1):
        x=1.142+s*.812
        m.beam((x,-5.48,1.125),(x,-2.283,h+1.019),.086,.082,LACQUER)
        for j in range(0,11,2):
            z=.157+j*.157
            y=-5.467+j*.313
            m.box((x,y,(z+.967)/2),(.08,.08,z+.967),LACQUER,False)
            m.box((x,y,z+.931),(.102,.102,.06),BRASS)
    for u in steps(-2.303,2.303,.123):
        d.box((u,0,h+.003),(.011,4.751,.007),OIL)
    w.put('matsuri/yagura',m,'landmark',STEPS,'matsuri',7,p=center)
    w.put('matsuri/sponsors',d,'detail',STEPS,'matsuri',p=center)
    w.put('matsuri/taiko',taiko(),'detail',STEPS,'matsuri',8,p=vadd(center,(0,0,h+.004)),yaw=-.454)
    w.light(vadd(center,(0.,-.31,h+2.337)),'ffae61',273,.786)


def shore_lamps(w,hang):
    m=Mesh()
    # Boat-builder's footlights far below the line of sight. Clear the last
    # 1.3 m along the front step for people crossing from seat to seat.
    for x,y in ((-8.628,-21.09),(-8.628,-25.456),(-8.628,-28.662),(-8.628,-32.127),
                (-5.792,-32.127),(-.022,-32.127),(3.699,-32.127),(8.548,-32.127)):
        m.box((x,y,.289),(.188,.188,.578),TAR,False)
        for k in (0.,.1,.372,.473):
            m.box((x,y,k+.017),(.194,.194,.034),OIL)
        m.box((x,y,.491),(.181,.196,.049),BRASS)
        m.box((x,y,.617),(.191,.191,.151),('ffc069',LIGHT))
        m.box((x,y,.705),(.234,.232,.036),AI)
        for a in (-.086,.086):
            for b in (-.086,.086):m.post(x+a,y+b,.531,.164,.016,TAR,6)
        w.light(at(x,y,.703),'ffa84c',24,.606)
    # Beach office leaflet stand and tie rail behind the chamber players.
    x,y=-5.562,-22.201
    with m.at((x,y,0),.969):
        for s in (-1,1):
            m.box((s*.709,0.,.946),(.088,.109,1.882),OIL,False)
            m.beam((s*.709,-.323,.093),(s*.709,0.,.738),.073,.073,OIL)
            m.box((s*.709,0.,.076),(.166,.776,.149),TAR,False)
            m.beam((0,s*.356,1.926),(0,0,2.062),2.192,.089,TEAL)
        m.box((0,0,1.176),(1.547,.116,1.366),OIL,False)
        print_at(m,(0.,-.06,1.173),1.48,1.268,'納涼花火',EGG,NAVY,'brush','白砂海岸  •  風待町',mode='poster',lit=True)
        print_at(m,(0.,-.071,.412),1.372,.3,'観覧席   こちら',NAVY,EGG,'sign',mode='bare')
        for s in (-1,1):
            m.post(s*.882,-.114,1.954,.678,.024,IRON)
            m.rod((s*.882,-.114,2.624),(s*.882,-.395,2.624),.025,IRON)
            m.post(s*.882,-.395,2.526,.119,.012,IRON)
            hang(at(x+s*.882*cos(.969)+.395*sin(.969),y+s*.882*sin(.969)-.395*cos(.969),2.304),
                 2,.747,.969,WAVE)
    # A straw mat and a blue cloth are left by the lanterns at dusk.
    for x,y,c in [(-5.059,-26.176,'944959'),(-4.889,-28.474,'365575')]:
        with m.at((x,y,.01),.068):
            m.box((0.,0.,0.),(2.102,1.727,.016),('b98c52',TATAMI))
            for s in (-1,1):
                m.box((1.021*s,0.,.009),(.059,1.743,.008),c)
                for j in range(6):
                    wave0=(1.021*s,-.56+.239*j,.016)
                    m.post(*wave0,.002,.016,EGG,6)
            for s in (-1,1):
                m.box((s*.457,.133,.054),(.67,.592,.089),ink(c,BRUSH))
                m.box((s*.457,.133,.109),(.614,.534,.026),ink(shade(c,1.109),BRUSH))
                m.ell((s*.457,.133,.12),(.018,.018,.008),EGG,1)
                m.post(.911*s,.698,.014,.163,.057,'70aea2',12)
                m.post(.911*s,.698,.174,.077,.048,'4a8994',12,.022)
                m.post(.911*s,.698,.23,.017,.028,'2c5d88',12)
    w.put('matsuri/picnic',m,'detail',WAVE,'matsuri',7,p=P)


def evening(w,world):
    hang=lamps(w)
    frame(w,hang)
    alley(w,hang)
    shore_lamps(w,hang)
    tower(w,hang)
    from yatai import setdown
    setdown(w,world,hang)

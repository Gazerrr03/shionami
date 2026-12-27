"""杵の音 ・ chest-fed wheel, a cedar mill and two falling pestles.

The flow on the upper (+Y) side gives the wheel a negative X rotation. A
quarter turn lifts each pestle once. Both cam packs sit on the wheel shaft.
No backstage motor or detached rotating sprite. The same phase drives the
audible knock and the two sliding followers in city-motion.mjs.
"""
from brook import *

HUB=('674132',PLANK)
BAR=('92603e',PLANK)
BLADE=('b77a42',PLANK)
RING=('78482c',PLANK)
SILL=('4c362f',PLANK)
STRAW=('e3b46a',BRUSH)
PARCH=('efdebc',LIME)
BEAM=('483139',PLANK)
HEMP=('dcb467',BRUSH)
ASH=('756863',ROCK)
KNEE=WHEEL[2]-HEEL[2]
CAM=(36.516,37.467)
PITCH=1.684


def wheel():
    """Two dowelled shrouds, twelve spokes per side and 36 angled cells."""
    r=rng('水輪')
    m=Mesh()
    def polar(x,a,r):
        return (x,r*cos(a),r*sin(a))
    for sign in (-1,1):
        side=sign*.396
        for j in range(12):
            a=j*tau/12
            m.beam(polar(side,a,.212),polar(side,a,1.614),.099,.129,shade(BAR,r.uniform(.94,1.132)))
            x=side+.077*sign
            for t in (1.459,1.556,.323):
                m.rod(polar(x,a,t),polar(x+.06*sign,a,t),.027,STEEL,7)
            m.rod(polar(x,a,1.537),polar(x-.163*sign,a,1.537),.048,GILT,7)
            m.beam(polar(side,a,.564),polar(side,a+tau/12,.564),.097,.069,BLADE)
        for j in range(36):
            a,b=tau*j/36,tau*(j+1)/36
            x=side+.035*sign
            c=shade(RING,r.uniform(.876,1.124))
            m.beam(polar(x,a,1.561),polar(x,b,1.561),.082,.247,c)
            # Thin capping strips on the outside of each board.
            for t,p in ((1.456,HUB),(1.653,BLADE)):
                u=x+sign*.063
                m.beam(polar(u,a,t),polar(u,b,t),.021,.039,p)
        for h,b,depth,c in ((.41,.362,.162,RING),(.53,.299,.049,STEEL),
                            (.584,.28,.105,HUB),(.667,.23,.086,CINDER)):
            m.rod((sign*h,0.,0.),(sign*(h+depth),0.,0.),b,c,18)
    # Closed inner barrel: each bucket takes water around a shallow elbow.
    for j in range(36):
        a,b=j*tau/36,(j+1)*tau/36
        c=shade(BLADE,r.uniform(.88,1.11))
        m.beam(polar(0.,a,1.357),polar(0.,b,1.357),.842,.054,RING)
        elbow=polar(0.,a+.087,1.514)
        m.beam(polar(0.,a,1.353),elbow,.817,.05,c)
        m.beam(elbow,polar(0.,a+.043,PITCH),.819,.045,shade(c,1.087))
    # The shaft is octagonal, bound where it passes the bearings.
    m.rod((-6.272,0.,0.),(1.413,0.,0.),.158,HUB,12)
    for x in (-6.08,-5.802,-1.738,-1.488,-.72,.915,1.242):
        m.rod((x-.069,0.,0.),(x+.062,0.,0.),.172,STEEL,18)
    for k,u in enumerate(CAM):
        x=u-WHEEL[0]
        for j in range(4):
            a=pi+.5*pi*j-.25*pi*k
            center=polar(x,a,.299)
            m.beam((x,0.,0.),center,.079,.044,BLADE)
            m.rod(offset(center,x=-.064),offset(center,x=.064),.022,HEMP,9)
        for sign in (-1,1):
            m.loop((x+.095*sign,0,0),.17,.023,GILT,18,'x')
    return m


def pestle():
    m=Mesh()
    m.box((0,0,1.57),(.157,.147,2.541),shade(BLADE,1.18))
    m.post(0,0,.254,.072,.093,shade(BAR,1.16),11,.092)
    m.post(0,0,.286,.037,.106,STEEL,12)
    m.box((0,.132,KNEE+.052),(.169,.228,.06),RING)
    m.box((0,.136,KNEE+.093),(.141,.195,.023),BLADE)
    for h in (KNEE+.132,KNEE-.023,2.684):
        m.box((0,0,h),(.176,.175,.041),STEEL)
        for j in (-1,1):m.post(.049*j,-.088,h-.011,.024,.013,GILT,7)
    m.box((0,-.081,1.54),(.074,.008,.169),('b24828',BOARD))
    m.post(0,-.086,1.52,.031,.014,STRAW,8)
    return m


def millworks(w):
    m=Mesh()
    d=Mesh()
    x0,y0,h0=WHEEL
    # The power reaches the board on the downstream face of the axle.
    w.put('suisha/mizuwa',wheel(),'street',MILL,'seseragi',6,p=WHEEL,actor='suisha')
    w.add('suisha/kine',pestle(),'seseragi',7)
    py=y0-.462
    for j,x in enumerate(CAM):
        w.place('suisha/kine',(x,py,STAGE),layer='detail',zone=MILL,actor='usu-'+str(j))
        with d.at((x,py,STAGE)):
            d.post(0.,0.,0.,.118,.362,BASALT,14,.33)
            d.post(0.,0.,.116,.161,.305,CINDER,14,.324)
            d.loop((0,0,.259),.279,.061,ASH,22,'z',7)
            d.post(0.,0.,.251,.02,.242,'383344',24)
            d.post(0.,0.,.264,.021,.221,STRAW,21)
            r=rng('玄米',j)
            for i in range(121):
                a=r.random()*tau
                radius=.226*sqrt(r.random())
                d.ell((radius*cos(a),radius*sin(a),.284+r.uniform(-.007,.006)),
                    (.008,.009,.013),shade(STRAW,r.uniform(.783,1.276)),0)
            for z in (.52,2.286):
                for side in (-1,1):
                    d.box((0,.129*side,z),(.842,.062,.105),HUB)
                    d.box((side*.127,0,z),(.062,.226,.137),BAR)
                    d.box((side*.116,0,z),(.076,.163,.074),GILT)
        print_at(d,(x,206.931,STAGE+.474),.341,.127,
            ('玄米','大麦')[j],'473025','f4dfac','brush',mode='bare')
    for x in (35.953,37.003,38.041):
        m.box((x,py,STAGE+1.641),(.146,.238,3.29),BAR,False)
        for h in (.071,.221,.516,2.289,2.643):
            d.box((x,py,STAGE+h),(.164,.266,.063),BEAM)
        for h in (.523,2.286):
            d.rod((x,py-.193,STAGE+h),(x,py+.157,STAGE+h),.034,GILT,8)
    for y in (py+.144,py-.144):
        for h in (.516,2.286):
            d.box((37.013,y,STAGE+h),(2.232,.079,.068),RING)
    # Safety rail on the flour-room side, beyond the sweep of the cams.
    m.block((36.81,208.09,STAGE+.921),(4.944,2.306,1.842))
    for x in (34.491,35.953,37.003,38.041,39.06):
        m.box((x,206.997,STAGE+.374),(.076,.086,.747),HUB)
        d.box((x,206.997,STAGE+.73),(.089,.105,.052),GILT)
    for z in (.489,.787):
        m.box((36.793,206.997,STAGE+z),(4.783,.114,.107),BAR)
    for x,z in [(34.695,STAGE),(38.949,STAGE),(x0+1.121,8.421)]:
        m.box((x,y0,lerp(z,h0-.183,.5)),(.343,.459,h0-.183-z),SILL)
        for sign in (-1,1):
            m.box((x,y0+sign*.302,h0-.005),(.324,.211,.536),BAR)
            d.box((x,y0+sign*.286,h0-.151),(.366,.279,.086),STEEL)
        m.box((x,y0,h0+.249),(.357,.872,.128),SILL)
        for v in (-1,1):
            d.post(x,y0+v*.31,h0+.314,.048,.049,GILT,7)
    w.put('suisha/stanchions',m,'street',MILL,'seseragi',7)
    w.put('suisha/grain',d,'detail',MILL,'seseragi',9)


def race(w):
    """A narrowing intake delivers a free jet to the ascending lip of the chute."""
    m=Mesh()
    d=Mesh()
    x,y,h=WHEEL
    lo=y+1.763
    hi=219.47
    z0=h+.738
    z1=11.704
    def level(y):return lerp(z0,z1,(y-lo)/(hi-lo))
    for i,v in enumerate(steps(lo+.455,hi,2.081)):
        z=level(v)
        for a in (-1,1):
            X=x+a*.451
            m.post(X,v,8.057,z-8.104,.086,RING,9)
            m.post(X,v,z-.317,.063,.095,STEEL,8)
            m.beam((X,v,z-.828),(x-a*.237,v+.041*a,z-.179),.08,.086,BAR)
            if i<3:m.beam((X,v,z-.823),(X,v+1.181,z-.117),.081,.106,SILL)
        m.box((x,v,z-.19),(1.151,.128,.14),HUB)
    for a in (-1,1):
        m.beam((x+a*.342,lo,z0+.092),(x+a*.342,hi,z1+.092),.081,.338,BAR)
        m.beam((x+a*.378,lo,z0+.018),(x+a*.378,hi,z1+.018),.031,.039,RING)
    m.beam((x,lo,z0-.074),(x,hi,z1-.074),.677,.108,HUB)
    m.beam((x,lo,z0+.026),(x,hi,z1+.026),.61,.106,('7cc5bd',WATER))
    for i in range(8):
        X=x-.25+.071*i
        def point(t):return (X,lo-1.818*t,z0+.083-4.905*t*t)
        for a,b in pairs(steps(0.,.244,.031)):
            d.beam(point(a),point(b),.074,.064,('a0e1de',WATER if i%4 else FOAM))
    w.put('suisha/sluice',m,'street',MILL,'seseragi',5)
    w.put('suisha/overflow',d,'detail',MILL,'seseragi')

W=2.674
D=3.247
EAVES=3.216
RISE=1.862


def gable(m,d):
    """Stone-weighted cypress shingles and a vent above the two pestles."""
    r=rng('杉皮葺')
    a,b=W+.588,D+.672
    def height(x):return EAVES+RISE*(1.-abs(x)/W)
    for s in (-1,1):
        # Board-and-batten ends with an open triangular gable.
        y=D*s
        m.face([(-W,y,2.36),(W,y,2.36),(W,y,EAVES),(0.,y,height(0)),(-W,y,EAVES)],PARCH)
        m.box((0.,y,2.43),(W*2+.228,.216,.162),BEAM)
        m.box((0.,y,EAVES-.149),(W*2+.387,.172,.197),RING)
        for x in (0.,-W*.5,W*.5,-W,W):
            h=height(x)-2.36
            m.box((x,y,2.36+h*.5),(.141,.168,h),SILL)
        m.box((0,y+s*.05,3.715),(2.156,.106,1.117),BEAM)
        for i in range(27):
            x=(i-13)*.077
            d.box((x,y+s*.157,3.719),(.037,.11,1.079),BAR)
        for t in (-1,1):
            d.box((0.,y+s*.2,3.72+.551*t),(2.076,.091,.091),RING)
            m.beam((t*(W+.56),y+s*.11,height(W+.56)),(.0,y+s*.11,height(0.)),.147,.19,BEAM)
            m.beam((t*W,y,EAVES-.404),(t*1.59,y,EAVES+.347),.177,.133,SILL)
        for x in (-.813,0,.813):
            m.box((x,y+s*.257,3.721),(.083,.167,1.244),HUB)
        for x in (0.,1.638,-1.638,2.696,-2.696):
            m.box((x,y+s*.124,height(x)-.247),(.211,1.09,.227),HUB)
            d.box((x,y+s*.682,height(x)-.247),(.12,.021,.104),HEMP)
        for t in (-1,1):
            m.beam((0.,s*b,height(0.)-.064),(t*(a+.049),s*b,height(a)-.064),.165,.252,RING)
            d.beam((0.,s*b+s*.086,height(0.)-.104),(t*(a+.049),s*b+s*.086,height(a)-.104),.02,.035,BLADE)
        # The underside is a continuous structural skin. Hand-cut shakes
        # overlap in irregular courses; the last row hangs below the fascia.
        m.slab([(a*s,-b,height(a)),(a*s,b,height(a)),(0.,b,height(0.)),(0.,-b,height(0.))][::s],
               .105,SILL,BEAM)
        for y in steps(-b+.089,b-.089,.397):
            d.beam((0.,y,height(0.)-.149),(s*a,y,height(a)-.149),.074,.115,BAR)
        for i,(x,u) in enumerate(pairs(steps(0.,a,.227))):
            edges=steps(-b,b,.416)
            for j in range(1,len(edges)-1):edges[j]+=r.uniform(-.114,.114)
            for v,t in pairs(edges):
                end=u+r.uniform(.051,.104)
                panel=[(s*x,v+.001,height(x)+.025),(s*end,v+.001,height(end)+.052),
                       (s*end,t-.001,height(end)+.052),(s*x,t-.001,height(x)+.025)]
                color=ink(r.choice(('595052','625458','574948','605152','664f45','6b554c')),PLANK)
                d.slab(panel[::s],.043,color,shade(color,.716),bottom=False)
        for i,x in enumerate((.321,1.243,2.154,3.074)):
            m.box((s*x,0,height(x)+.1),(.119,2*b+.135,.087),BAR)
            for y in steps(-b+.337,b-.337,.91):
                color=shade(ASH,r.uniform(.697,1.179))
                m.ell((s*x,y+r.uniform(-.22,.22),height(x)+.205),
                      (.162,r.uniform(.132,.238),.097),color,1,.189,r)
        for y in (-3.328,-1.634,.0,1.638,3.329):
            for t in (-1,1):
                d.beam((s*.216,y,height(0.)+.112),(s*.841,y+.02,height(.841)+.161),.069,.085,HUB)
    m.box((0,0,height(0.)+.067),(.265,8.274,.25),BAR)
    for y in (-4.14,4.14):
        for side in (-1,1):
            m.beam((side*.412,y,height(.412)),(-side*.173,y,height(0.)+.414),.129,.097,HUB)


def frame_house(m,d):
    m.box((0,0,-.932),(2*W+.062,2*D+.052,1.864),STONEWALL,True,top=DECK)
    r=rng('栗の木')
    for a,b in pairs(steps(-W,W,.229)):
        d.box(((a+b)/2,0,-.056),(b-a-.005,2*D,.141),shade(CEDAR,r.uniform(.912,1.076)))
    for y in (-D,D):
        for x in (-W,-W*.5,W*.5,W):
            m.box((x,y,1.244),(.166,.164,2.491),HUB,False)
            m.box((x,y,.147),(.187,.188,.146),SILL)
        m.box((0.,y,.0),(2*W+.119,.177,.125),BAR)
    m.box((0.,D,1.191),(2*W,.132,2.406),PARCH,False)
    for s in (-1,1):
        x=s*W
        m.box((x,0.,2.871),(.152,2*D+.374,.21),BEAM)
        for y in (-1.625,1.625):
            m.box((x,y,1.468),(.155,.175,2.936),BAR,False)
        for z in (.286,.692,2.126,2.359):
            m.box((x,0.,z),(.143,2*D,.124),BEAM)
        m.box((x,0.,.349),(.11,2*D,.703),RING,False)
        m.box((x,0.,2.495),(.138,2*D,.722),PARCH)
        # A wheel opening lets visitors see the axle turn from the room.
        for j,(v,t) in enumerate(pairs(steps(-D,D,.198))):
            y=(v+t)*.5
            d.box((x+s*.075,y,.363),(.057,t-v-.007,.661),shade(BAR,r.uniform(.7,1.)))
            if s<0 or y>1.67:
                m.box((x,y,1.48),(.101,t-v-.006,1.562),shade(RING,r.uniform(.811,1.16)))
                d.box((x+s*.082,t,1.488),(.055,.041,1.572),SILL)
            elif abs(y)>.164:
                d.box((x+.017,y,1.387),(.075,.068,1.352),HUB)
        for y in (-.932,1.121):
            m.block((x,y,1.007),(.124,1.937,1.888))
        for h in (.733,2.332):
            d.box((x+s*.064,0,h),(.174,2*D+.199,.137),BAR)
        # The front bay is open. The adjacent slats frame the entrance.
        if s<0:
            m.box((s*1.349,-D,1.187),(2.628,.145,2.32),RING,False)
        for i in range(12 if s<0 else 6):
            x=s*(W-.132-.216*i)
            d.box((x,-D-.079,1.21),(.206,.044,2.346),shade(BAR,r.uniform(.813,1.103)))
            d.box((x+.094,-D-.105,1.21),(.031,.045,2.346),HUB)
        if s>0:
            m.box((1.988,-D,1.175),(1.321,.137,2.379),PARCH,False)
        for y in (-1.941,0.,1.941):
            m.box((s*W,y,2.255),(.517,.183,.163),RING)
        m.box((s*.996,0,3.418),(.164,2*D+.226,.214),HUB)
    for y in (-1.362,1.251):
        m.box((0,y,3.209),(5.71,.197,.264),BEAM)
    for y in (-1.751,1.121):
        d.post(.136,y,2.726,1.246,.016,STEEL)
        d.post(.136,y,2.684,.069,.146,HUB,12)
        d.post(.136,y,2.572,.114,.28,('ffc457',METAL),18,.125)
        d.ell((.136,y,2.565),(.092,.092,.119),('ffde8b',LIGHT),1)
    # Engraved vertical board, crest, and small explanation plaque.
    d.box((-.661,-D-.183,1.519),(.484,.101,1.623),BEAM)
    print_at(d,(-.661,-D-.243,1.519),.411,1.539,'杵の音','fff3ce','704822','brush',mode='bare',vert=True)
    print_at(d,(1.986,-D-.157,1.562),.958,.602,'水車小屋','f0e6ce','244948','heavy',sub='臼と水輪')
    d.box((1.991,-D-.124,1.562),(1.031,.059,.671),STRAW)
    for s in (-1,1):
        d.box((s*1.824,-D-.216,.544),(.802,.287,.063),HUB)
    for j in (0,1):
        d.box((-.111+j*1.538,-D-.046,2.367),(.102,.436,.083),BAR)
    d.rod((-.217,-D-.23,2.389),(1.526,-D-.23,2.389),.024,STRAW)
    for j,t in enumerate('精米所'):
        x=.123+j*.452
        d.box((x,-D-.244,2.171),(.44,.024,.414),('28516a',LIME))
        print_at(d,(x,-D-.261,2.172),.26,.269,t,'fff3de','28516a','brush',mode='bare')


def workshop(w,raw):
    m=Mesh()
    d=Mesh()
    frame_house(m,d)
    gable(m,d)
    w.put('suisha/mill',m,'landmark',MILL,'seseragi',7,p=HEEL)
    w.put('suisha/shingle',d,'detail',MILL,'seseragi',6,p=HEEL)
    w.light((37.256,206.598,12.119),'ffbf74',118,.48)
    w.light((35.433,204.083,11.432),'ffbd63',98,.54)
    millworks(w)
    race(w)
    miller(w,raw)

def tawara():
    """Faceted straw bales with paired end ropes and six transverse lashings."""
    m=Mesh()
    r=rng('俵')
    # Long axis is X, origin at base.
    c=.201
    for x1,x2,a,b in [(-.344,-.269,.161,.194),(-.269,.267,.194,.194),(.267,.346,.194,.161)]:
        m.rod((x1,0,c),(x2,0,c),a,STRAW,21,b)
        for u,v in circle(29):
            m.rod((x1,u*a,c+v*a),(x2,u*b,c+v*b),.006,shade(STRAW,r.uniform(.623,1.186)),4,caps=False)
    for s in (-1,1):
        for x in (.071,.183,.244):
            m.loop((s*x,0,c),.201,.011,HUB,22,'x',5)
            m.loop((s*(x+.016),0,c),.205,.012,HEMP,22,'x',5)
        for i in range(6):
            m.loop((s*.353,0,c),.026+i*.028,.012,shade(STRAW,r.uniform(.69,1.084)),14,'x',4)
        for u,v in circle(5):
            m.rod((s*.369,u*.182,c+v*.182),(s*.369,0,c),.011,BAR,5)
    return m


def tray(rice=True):
    m=Mesh()
    r=rng('穀',rice)
    m.post(0,0,.011,.077,.231,HUB,18,.273)
    for i in range(8):
        m.loop((0.,0.,i*.013),.227+.005*i,.008,shade(HEMP,.744+.183*(i%2)),18)
    m.post(0,0,.074,.024,.258,HEMP,20)
    color=('fff7dc',LIME) if rice else ('e2a847',LIME)
    for j in range(431):
        x=r.uniform(.025,.241)
        a=r.random()*tau
        z=.112+.068*(1.-x/.24)+r.uniform(.0,.015)
        m.ell((x*cos(a),x*sin(a),z),(.014,.009,.011),shade(color,r.uniform(.796,1.108)),0)
    return m


def miller(w,raw):
    m=Mesh();d=Mesh()
    w.add('suisha/bale',tawara(),'seseragi')
    w.add('suisha/rice',tray(),'seseragi')
    w.add('suisha/wheat',tray(False),'seseragi')
    for x,y,k,n in [(-1.891,2.424,0.,3),(.7,2.41,.217,3),(-1.222,1.741,.843,2),
                    (-1.675,-1.782,-.18,3),(-2.166,-2.627,pi/2,1)]:
        for j in range(n):
            for u in range(n-j):
                at=rotpt((0.,(u-.5*(n-j-1))*.421,j*.361),k,vadd(HEEL,(x,y,.018)))
                w.place('suisha/bale',at,k-.031*(u%3),1.,'props',MILL)
    m.block((-1.748,-2.029,.491),(1.218,1.666,.99))
    # Behind the axle, a measure, repair tools and the visible intake lever.
    for j in range(4):
        y=3.071
        x=.311+.414*j
        d.box((x,y,1.509),(.109,.08,1.59),BAR)
        with d.at((x,y-.05,1.242)):
            d.box((0.,0.,0.),(.034,.041,1.184),LIGHTWOOD)
            d.box((0.,0.,.457),(.239,.163,.166),BAR)
            d.box((.087,0.,.463),(.045,.172,.181),STEEL)
    d.box((.912,2.976,1.121),(2.026,.137,.109),HUB)
    for x in (-1.868,-.771):
        m.box((x,3.101,1.598),(.918,.15,1.433),RING)
        print_at(d,(x,3.013,1.596),.793,1.358,'風待米' if x< -1 else '麦の市',
                 '234451','f0deab','brush',vert=True,mode='bare')
    # Samples at the open side wall. The deck leading to the door stays clear.
    for i,x in enumerate((1.697,2.321)):
        w.place('suisha/wheat' if i else 'suisha/rice',vadd(HEEL,(x,-1.655,.794)),layer='props',zone=MILL)
        print_at(d,(x,-2.021,.664),.434,.131,'白 米' if not i else '大 麦','522f1f','eed198','heavy',mode='bare')
    m.box((1.995,-1.648,.724),(1.311,.729,.129),BAR,False)
    for s in (-1,1):
        for t in (-1,1):m.box((1.996+s*.559,-1.67+t*.263,.354),(.092,.086,.703),HUB)
    m.block((2.026,-1.648,.379),(1.372,.728,.758))
    # Oiled-paper work lights. Warm even at the bottom of the lane.
    for x,y,z in [(-1.744,-1.935,1.756),(1.894,-1.837,1.711),(-1.293,1.454,1.661)]:
        hanger=z+1.713
        z=max(z,2.134)
        d.post(x,y,z+.542,hanger-z-.542,.014,RING,6)
        d.post(x,y,z,.573,.132,('ffc884',LIGHT),17)
        for i in range(11):d.loop((x,y,z+.041+i*.048),.132,.008,BAR,15)
        for h in (0.,.563):d.post(x,y,z+h,.06,.137,HUB,14)
        w.light(vadd(HEEL,(x,y,z+.241)),'ffbe77',54,.634)
    w.put('suisha/workshop',m,'detail',MILL,'seseragi',7,p=HEEL)
    w.put('suisha/tools',d,'detail',MILL,'seseragi',7,p=HEEL)
    # Gate sign at both ends of the river. One side leads to the pounding
    # room, the other catches the summer fireflies from the bench.
    for j,(x,y,a) in enumerate([(34.217,200.239,-pi/2),(54.612,204.021,pi/2)]):
        m=Mesh()
        for dx in (-.323,.323):
            m.box((dx,0,.591),(.093,.143,1.693),SILL)
            m.box((dx,0,.069),(.126,.199,.237),BASALT)
        m.box((0.,0.,1.113),(.833,.148,.619),BAR)
        m.box((0.,0.,1.449),(.924,.287,.075),HUB)
        print_at(m,(0.,-.083,1.111),.757,.544,('水車小屋','蛍の河原')[j],'fff0c8','1e4d59','brush',sub='せせらぎ町')
        w.put('suisha/sign'+str(j),m,'detail',MILL if not j else SAND,'seseragi',6,p=(x,y,WALK),yaw=a)
    for i,(x,y,z,s) in enumerate(((39.08,204.236,YARD,.84),(35.982,204.271,YARD,.931),
               (35.989,203.237,YARD,.629),(52.172,207.177,SHALLOWS,.877),
               (52.125,204.571,SHALLOWS,.618))):
        plant(raw,'pot/'+str((i*5+2)%16),(x,y,z),i*.625,s,'props',MILL if i<3 else SAND)

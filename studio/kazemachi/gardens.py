"""Civic gardens, bandstand, picnics and the citrus stairway."""
from campus import *
from sacred import gravel, irimoya


def gazebo(t,x,y,r=4.1):
    m,d=t.m,t.d
    m.post(x,y,0,.163,r+.461,GRANITE,10)
    m.post(x,y,.163,.178,r+.216,GRANITE,10)
    m.post(x,y,.341,.153,r,TEAL,10)
    m.post(x,y,.494,.04,r,BOARDWALK,10)
    for i,(u,v) in enumerate(circle(10)):
        a,b=circle(10)[i-1]
        for h,k in ((.163,r+.461),(.341,r+.216),(.534,r)):
            m.surface([(x,y,h),(x+k*a,y+k*b,h),(x+k*u,y+k*v,h)],h-.176)
        px=x+u*(r-.287); py=y+v*(r-.287)
        qx=x+a*(r-.287); qy=y+b*(r-.287)
        m.post(px,py,.537,3.429,.098,TEAL,10)
        m.block((px,py,1.984),(.194,.197,2.871))
        for z,h,R,c in ((.534,.391,.201,TEAL),(.921,.201,.155,CREAM),(3.483,.224,.188,CREAM),(3.713,.241,.219,TEAL)):
            d.post(px,py,z,h,R,c,9)
        if (i-1)%5!=2:
            with d.at((px,py,0),frame((px,py),(qx,qy))):
                railing(d,0,hypot(qy-py,qx-px),0,.53,.866,CREAM)
        d.beam((px,py,3.964),(qx,qy,3.964),.134,.264,TEAL)
        d.beam((px,py,3.133),(lerp(px,qx,.266),lerp(py,qy,.266),3.944),.118,.138,CREAM)
        d.beam((qx,qy,3.133),(lerp(qx,px,.266),lerp(qy,py,.266),3.944),.118,.138,CREAM)
        m.beam((px,py,3.961),(x,y,5.728),.164,.121,TEAL)
    m.post(x,y,4.034,.233,r+.651,JASPER,10,r+.527)
    m.post(x,y,4.267,1.783,r+.527,JASPER,10,1.169)
    for a,b in circle(10):
        d.rod((x+1.139*a,y+1.139*b,6.127),(x+a*(r+.534),y+b*(r+.534),4.252),.062,TEAL,7)
    m.post(x,y,6.05,.831,1.137,ENAMEL,10)
    for a,b in circle(10):
        with m.at((x,y,0),frame((0,0),(a,b))+pi*.4):
            m.box((0,-1.09,6.486),(.481,.145,.656),TEAL)
    cupola(m,x,y,6.813,1.23,JASPER)
    d.post(x,y,3.67,.592,.028,BRONZE)
    d.ell((x,y,3.53),(.297,.294,.35),LANTERN)
    t.light(x,y,3.4,'ffe1ac',212,.94)


def fair(t,x,y,a,logo,c,goods='market'):
    with t.d.at((x,y,0),a):
        m=t.d
        for s in (-1,1):
            for b in (-1,1):
                m.post(s*1.667,b*1.086,0,2.536,.041,IRON,6)
        for j in range(9):
            x1=3.66*j/9-1.83
            x2=3.66*(j+1)/9-1.83
            for s in (-1,1):
                mat=(c if j%2==0 else 'ffeeca',BRUSH)
                m.face([(x1,0,3.442),(x2,0,3.442),(x2,s*1.291,2.431),(x1,s*1.291,2.431)],mat)
                m.face([(x1,s*1.291,2.431),(x2,s*1.291,2.431),(x2,s*1.291,2.168),(x1,s*1.291,2.168)],mat)
        m.box((0,1.079,1.189),(3.335,.044,2.372),(c,BRUSH))
        print_at(m,(0,-1.327,2.491),2.45,.511,logo,CREAM,c,'brush')
        if goods=='wind':
            # Keep the whole lantern over the counter. Hang its top ferrule
            # from the actual slope of the striped canvas.
            r=.166
            y_lamp=-.704
            z_lamp=2.084+1.47*r
            roof=3.442-(3.442-2.431)*abs(y_lamp)/1.291
            for s in (-1,1):
                x_lamp=1.348*s
                ferrule=z_lamp+1.42*r
                m.post(x_lamp,y_lamp,ferrule,roof-ferrule,.012,IRON,6)
                lantern(m,(x_lamp,y_lamp,z_lamp),r,('ff7133',LIGHT))
        table(m,(0,-.63,0),3.241,.841,.894,BOARDWALK)
        m.box((0,-1.037,.422),(3.149,.033,.839),(c,BRUSH))
        for k in range(5):
            u=(k-2)*.604
            tint=t.r.choice(('e98a35','8da144','c65332','fed257','fbba61'))
            m.box((u,-.611,.976),(.561,.649,.155),RATTAN,top=BLACKWOOD)
            for j in range(9):
                if goods=='book':
                    m.box((u+(j%3-1)*.165,-.619,1.092+.033*(j//3)),(.164,.315,.052),t.r.choice((ENAMEL,TEAL,RED,GOLD)))
                else:
                    m.ell((u+(j%3-1)*.151,-.623+(j//3-1)*.154,1.13),(.083,.087,.089),shade(tint,t.r.uniform(.76,1.11)),1)
        t.person(*m.pt((.349,.286,0))[:2],a,'market')


def square(t):
    m,d=t.m,t.d
    x,y=-.628,-.435
    m.post(x,y,0,.049,9.74,('e1cda8',BRICK),48)
    for r in (4.771,5.819,9.611):
        d.loop((x,y,.069),r,.073,('b17c5b',TILE),56)
    for u,v in circle(16):
        d.rod((x+u*5.86,y+v*5.86,.069),(x+u*9.55,y+v*9.55,.069),.033,CREAM,5)
    fountain(t,x,y,1.153)
    gazebo(t,-16.588,3.763,4.613)
    t.person(-15.953,2.971,0,'musician',.54,'guitar')
    t.person(-18.141,3.346,.301,'musician',.54)
    for j,(title,tint,goods) in enumerate((('風の古本市',TEAL,'book'),('果物屋','c65a41','market'),('蜜柑堂','cd8a2f','market'),('夏祭り','44789d','wind'))):
        fair(t,14.996,-6.622+4.591*j,-pi/2,title,tint,goods)
    for y1 in (-10.782,10.724):
        for x1 in (-19.182,-6.281,6.44,19.976):
            m.post(x1,y1,0,5.449,.082,TEAL)
            m.post(x1,y1,0,.442,.231,GRANITE)
        for x1,x2 in pairs((-19.182,-6.281,6.44,19.976)):
            lanterns(t,(x1,y1,4.968),(x2,y1,4.968),16,.73)
            pennants(d,(x1,y1,5.38),(x2,y1,5.38),19,.474)
    for x1 in (-6.281,6.44):
        pennants(d,(x1,-10.782,5.38),(x1,10.724,5.38),26,1.155)
    for angle in (.466,1.067,1.924,2.465,3.884,5.67):
        x1=x+8.709*cos(angle); y1=y+8.709*sin(angle)
        t.place('prop/bench',x1,y1,.059,angle-pi/2,1.386)
        t.bush(x1+cos(angle)*1.163,y1+sin(angle)*1.163,1.684)
        if angle<2:t.person(x1,y1,angle-pi/2,'reader',.522,'seated')
    for i in range(4):park_table(t,-19.785+i*3.837,-6.614,'c47144' if i%2 else '468887')
    bicycle_row(t,23.954,-.133,9,pi/2)
    for j,x1 in enumerate((-22.49,-13.25,-6.31,3.094,10.93,18.955,25.741)):
        t.plant(x1,12.719,'somei' if j%2 else 'keyaki',1.322,True)
    t.border(('lemon','pine','somei','keyaki'),5.72)
    t.person(6.377,-2.337,1.139,'daily')
    t.person(7.599,-2.55,-1.467,'artist')
    t.view('plaza','海鳥広場 · 周末市集',(6.616,-13.515,.087),(-4,.197,2.691))


def terrace(t):
    """Four return flights allow a real 13 m climb above the opposite roof line."""
    m,d=t.m,t.d
    top=13.44
    x0=-1.87
    m.box((x0,6.742,.031),(17.721,9.733,.162),QUAY,True)
    gravel(t,-3.386,-.737,-14.919,2.13,3.528)
    # Seaward stage, covered ground-floor seating and four intermediate lookouts.
    for xx in (-9.657,-2.016,5.673):
        for y in (-10.546,-4.456,1.575,6.589,11.136):
            m.box((xx,y,.51),(1.006,.989,1.062),GRANITE,False)
            m.box((xx,y,top/2),(.461,.461,top),('905b47',PLANK),False)
            for z in (3.177,6.537,9.897,13.257):
                for s in (-1,1):
                    if y!= -10.546 or s>0:
                        if y<11.11 or s<0:
                            m.beam((xx,y,z-1.367),(xx,y+s*1.478,z),.164,.207,TIMBER)
                m.box((xx,y,z-.163),(.631,.631,.181),TEAL)
        for i in (1,2,3,4):
            if xx==-2.016: m.box((xx,-4.887,i*3.36-.297),(.327,11.819,.445),BLACKWOOD)
            else:m.box((xx,.299,i*3.36-.297),(.327,22.167,.445),BLACKWOOD)
    for y in (-10.546,-4.456,1.575,6.589,11.136):
        for i in (1,2,3,4):
            m.box((x0,y,i*3.36-.23),(16.392,.313,.329),BLACKWOOD)
            for x in (-8.03,4.141):
                m.beam((x,y,i*3.36-.35),(x+(-1.481 if x<0 else 1.481),y,i*3.36-1.775),.161,.195,BLACKWOOD)
    # No overhead beam crosses the rising run. Opposite sides have alternating
    # intermediate levels and a full-width turnaround at each end of the stair.
    for i in range(4):
        go=1 if i%2==0 else -1
        y=3.137 if go>0 else 7.991
        z=i*3.36
        for j in range(20):
            q=x0+go*(j-9.5)*.435
            h=z+(j+1)*.168
            m.box((q,y,h-.095),(.438,2.351,.187),BOARDWALK,True)
            for s in (-1,1):
                d.post(q,y+s*1.106,h,.993,.034,TEAL,6)
        for s in (-1,1):
            a=(x0-go*4.35,y+s*1.11,z+1.063)
            b=(x0+go*4.35,y+s*1.11,z+4.423)
            d.rod(a,b,.055,CREAM)
            d.rod(vadd(a,(0,0,-.366)),vadd(b,(0,0,-.366)),.029,TEAL)
        xx=x0+go*6.272
        m.box((xx,5.937,z+3.268),(3.831,9.963,.191),RATTAN,True)
        with d.at((xx+go*1.774,5.969,z+3.36),pi/2):
            railing(d,-4.867,4.867,0)
        for yy in (1.138,10.743):
            if i==3 and yy<3:continue
            railing(d,xx-1.877,xx+1.882,yy,z+3.36,1.035,TEAL)
        if i<3:
            t.place('prop/bench',xx,9.721,z+3.372,0,.852)
            t.light(xx,6.32,z+5.441,'ffe499',76)
    m.box((x0,-5.034,top-.097),(16.551,12.247,.202),BOARDWALK,True)
    m.box((x0+1.898,1.526,top-.096),(12.725,1.026,.194),BOARDWALK,True)
    railing(m,x0-8.164,x0+8.159,-11.044,top,.978,ENAMEL)
    railing(m,x0-4.299,x0+8.195,1.968,top,1.093,TEAL)
    for s in (-1,1):
        with m.at((x0+s*8.163,-4.996,top),pi/2):railing(m,-6.016,5.998,0,0,1.054,ENAMEL)
        for i in range(2):
            x=x0+s*(2.411+3.814*i)
            telescope(d,x,-9.862,top+.009,1.192,-s*.167)
            t.place('prop/bench',x,-5.463,top+.011,0,1.193)
            t.place('prop/bench',x,-5.463,.012,0,1.193)
    for j in range(4):
        x=x0-7.33+j*4.852
        for y in (-6.643,-1.919):
            m.box((x,y,top+1.488),(.178,.174,2.974),TIMBER,False)
    irimoya(m,d,x0,-4.329,top+3.064,8.456,3.259,1.859,('558577',METAL),TIMBER,.413,False)
    t.person(-4.296,-9.106,-.17,'traveller',top+.011)
    t.plant(-11.831,.375,'somei',1.416,True)
    t.plant(9.417,2.078,'somei',1.271,True)
    t.border(('keyaki','somei','maple','pine'),5.166)
    t.marker(-5.341,-13.637)
    t.view('moon','月見台 · 海景',(-1.731,-9.592,top+.051),(-4.137,-26.64,top-.911))


def canalpark(t):
    m,d=t.m,t.d
    gravel(t,-6.187,1.165,-13.469,10.474,3.634)
    m.post(5.681,2.812,0,.152,5.657,QUAY,34)
    m.post(5.681,2.812,.152,.152,5.136,('74ccc6',WATER),34)
    for i in range(13):
        a=i*tau/13
        x,y=5.681+4.274*cos(a),2.812+4.274*sin(a)
        m.ell((x,y,.317),(.466,.479,.215),GRANITE,1,.13,t.r)
    swings(t,-9.317,-2.751,1.269)
    slides(t,-14.438,-6.318,.106)
    t.plant(-7.982,6.339,'somei',1.331,True)
    t.plant(3.573,-5.343,'willow',1.248)
    for x in (-8.817,4.747):
        t.place('prop/bench',x,-7.482,0,pi)
        t.bush(x+1.862,-7.651,1.27)
    t.marker(-10.341,-11.847)
    t.person(-7.036,-1.773,-1.976,'daily')
    t.border(('willow','aoba','somei','lemon'),5.76)



def wisteria(t,x,y,L,a=0):
    # Twin catenaries carry randomized racemes under the cedar trellis.
    d=t.d
    if not t.w.has('flowers/fuji0'):
        for seed1 in range(5):
            f=Mesh(); r=rng('fuji',seed1)
            for i in range(72):
                xx=r.uniform(-.694,.694); yy=r.uniform(-.573,.573); zz=r.uniform(-.112,.161)
                f.ell((xx,yy,zz),(.213,.133,.112),ink(r.choice(('306751','58844a','70a744','91b957')),LEAF),0)
                if i%3:continue
                h=r.uniform(.24,.937)
                f.post(xx,yy,zz-h,h,.007,TEAL,4)
                for j in range(8):
                    u=j/8
                    radius=.072*(1-u*.798)
                    f.ell((xx+r.uniform(-.03,.031),yy+.023*sin(j),zz-h*u-.113),(radius,radius,radius*1.52),
                          ink(r.choice(('b294ec','7c64b7','947acf','dfc9f2','9a8fe8')),LEAF),0)
            t.w.add('flowers/fuji'+str(seed1),f,'craft')
    with d.at((x,y,0),a):
        for s in (-1,1):
            for xx in steps(-L*.5,L*.5,3.217):
                d.box((xx,s*1.652,1.608),(.196,.196,3.225),TIMBER,False)
                d.box((xx,s*1.652,.294),(.317,.304,.609),GRANITE)
                d.beam((xx,s*1.652,2.388),(xx,s*.846,3.158),.137,.147,CEDAR)
            d.box((0,s*1.652,3.136),(L+.647,.216,.181),TIMBER)
        for xx in steps(-L*.5-.141,L*.5+.141,.478):
            d.box((xx,0,3.225),(.112,4.206,.138),CEDAR)
        for xx in steps(-L*.5,L*.5,1.44):
            for yy in (-1.531,-.333,.952,1.841):
                p=d.pt((xx,yy,3.391+t.r.uniform(-.089,.146)))
                t.place('flowers/fuji'+str(t.r.randrange(5)),*p,a+t.r.uniform(-.17,.17),t.r.uniform(.943,1.224),'garden')


def flower_garden(t):
    m,d=t.m,t.d
    gravel(t,2.492,-.265,-12.888,11.134,3.524)
    gravel(t,-21.356,19.397,-1.02,-1.02,3.411)
    wisteria(t,-9.273,-.994,16.723)
    wisteria(t,11.173,-.993,14.719)
    gazebo(t,-16.51,8.103,3.749)
    for s in (-1,1):
        for j in range(5):
            x=s*(5.718+j*3.626)
            for y in (-7.153,6.896):
                if y>0 and s<0 and j>1:continue
                m.box((x,y,.163),(2.947,6.658,.343),CLINKER,False,top=('855f3d',DIRT))
                for yy in steps(y-2.441,y+2.444,1.656):
                    for u in (-1,1):
                        t.place('bush/'+str(((j+1)*3+int(u>0))%15),x+u*.654,yy,.327,t.r.uniform(-2,2),1.24,'garden')
    for x in (-17.15,-9.422,8.391,16.396):
        t.place('prop/bench',x,-2.229,.046,pi,.96)
    t.plant(2.834,11.813,'somei',1.274,True)
    t.plant(-22.224,-1.334,'willow',1.357)
    t.person(-8.951,-2.188,pi,'reader',.487,'seated')
    t.marker(6.413,-11.559)
    t.border(('lemon','keyaki','aoba','somei'),4.677)
    t.view('fuji','しおさい花園 · 藤棚',(-16.771,-.983,.043),(1.195,-.883,1.991))


def picnic(w):
    for k in range(3):
        m=Mesh()
        color=('4e8cb0','d77768','dec085')[k]
        m.box((0,0,.015),(2.739,2.21,.024),(color,BRUSH))
        for s in (-1,1):
            for j in range(3):
                m.box((0,s*(.943+j*.053),.029),(2.711,.019,.004),ENAMEL)
                m.box((s*(1.167+j*.057),0,.029),(.023,2.194,.006),ENAMEL)
        m.box((-.861,.601,.238),(.582,.345,.389),RATTAN)
        for s in (-1,1):
            m.loop((-.863,.61+.151*s,.404),.172,.026,BLACKWOOD,13,'y')
        for i in range(4):
            x=(i%2-.5)*.55; y=(i//2-.5)*.529
            m.box((x,y,.084),(.432,.328,.113),BLACKWOOD,top=RED)
            m.box((x-.094,y,.152),(.18,.303,.049),CREAM)
            for j in range(5):
                m.ell((x+.097+.038*sin(j*9.31),y-.103+.059*j,.173),(.047,.032,.046),
                      (TEAL,'efa234','ce5847','e89c35','689f3c')[j],1)
            cup(m,x*2.4,y,.035,ENAMEL)
        m.post(.791,.069,.028,.397,.079,TEAL,9)
        m.post(.791,.069,.425,.123,.081,IRON,9)
        w.add('park/hanami'+str(k),m,'craft',6)


def grove(t):
    m,d=t.m,t.d
    picnic(t.w)
    gravel(t,-3.91,-.042,-17.31,12.786,4.463)
    gravel(t,-22.56,19.377,3.393,3.393,3.993)
    for side in (-1,1):
        for j in range(6):
            y=-13.14+j*5.134
            x=side*5.354-3+.64*j
            if j!=3:
                t.plant(x,y,'somei' if j%2==0 else 'sakura',t.r.uniform(1.016,1.362),True)
            m.post(x-2.275*side,y,.023,3.788,.064,BLACKWOOD)
            if j:
                lanterns(t,(x-2.275*side-.64,y-5.134,3.624),(x-2.275*side,y,3.624),6,.573,('fff0c3','ed654e','fcbdc4'))
            for i in (0,1):
                if j==3: continue
                x1=side*(10.147+i*7.487)-1.926
                t.plant(x1,y,'somei' if i else 'sakura',t.r.uniform(1.013,1.564),True)
                if j%2==0:
                    t.place('park/hanami'+str(t.r.randrange(3)),x1+2.127*side,y+1.542,.006,.237*side,1,'props')
        t.place('prop/bench',side*7.648,5.217,.03,0,1.36)
    for x in (-19,13,17.844):
        fair(t,x,-7.5,pi*.5 if x<0 else 0.,'桜もち','b75151','wind')
    t.person(-4.492,-7.841,.586,'traveller')
    t.person(-5.442,-9.01,2.638,'artist')
    t.border(('keyaki','somei','sakura','pine'),5.683)
    t.view('hanami','花見の森 · 樱花路',(-3.987,-16.617,.044),(-1,3.76,2.439))


def orchard(t):
    m,d=t.m,t.d
    isfarm=t.kind=='farm'
    width=(t.b.u2-t.b.u1)/2-2.31
    gravel(t,t.root[0],.792,t.root[1]+.43,13.926,2.923)
    cx=-10.267 if width<28 else -16.296
    pavilion(t,cx,7.943,10.368,7.272,1,3.273,('c69a6d',BOARD),BLACKWOOD,('776454',METAL),sills=.758,rise=2.04)
    gallery(m,cx,4.392,.031,10.278,1.974,2.517,BLACKWOOD,('9d6248',METAL),3.716)
    noren(d,(cx,4.076,2.452),TEAL,'野菜市' if isfarm else 'みかん',t.r)
    t.place('goods/market',cx+3.588,3.677,0,0,1.025,'props')
    t.place('goods/market',cx-3.187,3.562,0,.176,1.078,'props')
    t.person(cx-1.274,2.118,-.946,'craft')
    t.footprints.append((cx-1.274,2.118,.65,.65))
    for j,x in enumerate(steps(-width,width,4.768 if not isfarm else 3.147)):
        for y in steps(-12.531,12.186,5.164):
            xx=x+t.r.uniform(-.33,.32)
            if not t.valid(xx,y,1.778) or abs(xx-2.89+y*.106)<2.932:continue
            if isfarm:
                d.box((x,y,.176),(2.254,3.866,.386),('906341',DIRT),True)
                for s in (-1,1):
                    for yy in steps(y-1.523,y+1.527,.916):
                        t.place('bush/'+str((j*3+2)%15),x+s*.53,yy,.365,.639,1.137,'garden')
                    for sign1 in (-1,1):
                        d.post(x+s*1.06,y+sign1*1.78,0,1.25,.044,RATTAN)
            else:
                t.plant(xx,y,'lemon',t.r.uniform(1.,1.336))
                if j%2:t.bush(xx+1.18,y+1.237,.985)
    t.border(('lemon','pine','lemon','somei'),5.161)
    t.marker(-.631,-12.35,0,TEAL)
    if not isfarm and t.b.u<0:
        t.view('citrus','みかん園 · 山间果园',(4.798,-12.941,.039),(-5.233,3.254,1.624))


def wood(t):
    b=t.b
    m,d=t.m,t.d
    gravel(t,t.root[0],2.138,t.root[1]+.644,12.73,2.192)
    for _ in range(90):
        x=t.r.uniform((b.u1-b.u2)*.5,(b.u2-b.u1)*.5)
        y=t.r.uniform(-18,18)
        if not t.valid(x,y,.833) or abs(x-1)<3.056:continue
        kind=t.r.choice(['pine','cypress','keyaki','cypress','somei','aoba'])
        t.plant(x,y,kind,t.r.uniform(.613,1.754))
        t.bush(x+.615,y-.483,t.r.uniform(1.33,2.129))
    t.border(('cypress','keyaki','pine'),3.123,True)
    for i in (-1,1):
        t.place('prop/bench',i*2.821+1,7.637,0,-i*pi*.5,1.135)

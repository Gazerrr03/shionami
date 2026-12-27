"""Working fishing harbour, island ferry, stone lantern pier and a long public beach."""
from math import sqrt
from ribbons import *
from plants import tree, bush, petal

BOATS=('4a8f99','25678d','e5753f','31635f','6f999a','3e6282')
DEEP='172f47'
RUST='a64932'
MOORING='574439'
FENDER='283544'
NAVLIGHT=('fff4ba',GLINT)


def deck_hull(m,nose,paint,white,deck,freeboard=1.12):
    # Half-sections run aft -> fore; weak rocker at the transom, rising bow.
    stations=((-5.352,1.17,.015),(-5.031,1.587,.0),(-4.176,1.727,.012),(-2.16,1.79,0.),
              (.174,1.827,0.),(2.48,1.762,.045),(3.61,1.521,.13),(4.656,1.011,.26),(5.732,.076,.513))
    def atlas(t,s):
        x,w,r=t
        return [(x*.941,s*w*.34,-.478),(x*.978,s*w*.783,.034+r*.21),(x*.996,s*w*.934,freeboard-.344+r*.664),
                (x,s*w,freeboard-.216+r*.83),(x,s*w,freeboard+r),(x,s*(w-.126),freeboard+r-.037),
                (x,s*(w-.127),freeboard-.323+r*.462)]
    for side in (-1,1):
        for t,u in pairs(stations):
            a,b=atlas(t,side),atlas(u,side)
            for k,mat in enumerate((RUST,paint,white,paint,white,white)):
                face=[a[k],b[k],b[k+1],a[k+1]]
                m.face(face if side<0 else face[::-1],mat)
            m.rod(a[3],b[3],.045,DEEP,6,caps=False)
    for t,u in pairs(stations):
        left,right=atlas(t,-1),atlas(t,1)
        m.face([left[-1],atlas(u,-1)[-1],atlas(u,1)[-1],right[-1]],deck)
    for t in (stations[0],stations[-1]):
        l,r=atlas(t,-1),atlas(t,1)
        for j in range(len(l)-1):m.face((l[j],r[j],r[j+1],l[j+1]),paint)
    return stations


def ring_buoy(m,x,y,z,r=.324):
    m.loop((x,y,z),r,.062,'ea612e',17,'y',6)
    for k in range(4):
        a=pi*k/2
        m.rod((x+cos(a-.174)*r,y,z+sin(a-.174)*r),(x+cos(a+.174)*r,y,z+sin(a+.174)*r),.068,CREAM,7)


def shroud(m,x,y,z,w,d,h,trim):
    m.box((x,y,z+h*.5),(w,d,h),('f8f6e8',LIME),bottom=False)
    m.box((x,y,z+h-.17),(w+.02,d+.024,.097),trim,bottom=False)
    m.box((x,y,z+h+.068),(w+.325,d+.23,.143),trim)
    for s in (-1,1):
        for i in range(3):
            m.box((x+(i-1)*w*.296,y+s*(d*.5+.027),z+h*.604),(w*.255,.034,h*.421),('5099b4',GLASS))
        for i in (-1,1):
            m.box((x+s*(w*.5+.021),y+i*d*.223,z+.604*h),(.044,d*.377,h*.431),('6cb4ce',GLASS))


def boat(m,kind):
    r=rng('port',kind)
    paint=BOATS[kind%len(BOATS)]
    stations=deck_hull(m,0,paint,CREAM,('baa380',PLANK))
    shroud(m,.589,0,.815,2.458,2.154,1.941,paint)
    for s in (-1,1):
        for j in range(4):
            x=-4.119+j*2.166
            m.rod((x,s*1.772,1.123),(x+.146,s*1.857,.378),.134,'e7ded0',9,.159)
            m.loop((x+.242,s*1.784,.644),.238,.081,FENDER,11,'y',6)
        ring_buoy(m,-.781,s*1.167,1.83,.274)
        m.line([(2.369,s*1.592,1.231),(3.632,s*1.319,1.797),(4.371,s*.953,1.829),(5.17,s*.274,1.73)],.032,SILVER)
        for j in range(2):m.post(3.632+.739*j,(1.319-.366*j)*s,1.152,.663,.026,SILVER)
        for x in (-4.66,-1.986,2.629):
            m.post(x,s*1.554,.826,.437,.056,SILVER,7)
        if kind%2==0:
            m.post(-4.158,s*1.417,.70,2.083,.049,CREAM,6)
            m.post(-1.152,s*1.417,.70,2.083,.049,CREAM,6)
    m.post(.612,0,2.82,2.723,.067,CREAM,7,.033)
    m.post(.612,0,5.491,.154,.095,('fd6941',LIGHT),8)
    m.box((.612,0,4.648),(.082,2.941,.101),WHITE)
    m.rod((.917,0,2.825),(.608,0,4.266),.041,SILVER,6)
    for s in (-1,1):
        m.rod((.612,0,5.337),(.612,s*1.346,4.64),.011,IRON,4)
        m.post(.612,s*1.338,4.673,.129,.088,('ff6c39' if s>0 else '9fe67f',LIGHT),7)
        m.rod((.64,s*1.144,2.85),(-.604,s*2.985,5.513),.028,WHITE,6)
        cable(m,(.612,0,5.235),(-4.6,s*1.54,1.212),.29,.012,MOORING)
    m.face([(.593,0,5.401),(-.47,.203,5.699),(-.445,.193,5.009),(.571,0,4.938)],r.choice((RED,'e6bb43','eee4d7')))
    m.post(.273,.644,2.815,.473,.135,IRON,8)
    m.post(.273,.644,3.285,.077,.162,DARK,8)
    m.post(1.447,-.38,2.828,.227,.173,WHITE,10)
    m.box((1.447,-.38,3.084),(1.002,.121,.122),WHITE)
    if kind%2==0:
        m.box((-2.64,0,2.817),(3.623,3.14,.078),('54909a',BRUSH))
        for k in range(5):m.box((-4.099+k*.735,0,2.861),(.048,3.033,.066),CREAM)
    else:
        m.post(-2.74,.522,.8,1.673,.128,paint,8)
        m.rod((-2.74,.522,2.47),(-3.034,2.131,3.062),.102,paint,7)
        m.rod((-3.034,2.131,3.062),(-3.034,2.131,1.215),.018,IRON,5)
        m.rod((-2.819,-1.28,1.22),(-2.819,-.046,1.22),.417,('618c78',BRUSH),10)
        for i in range(6):m.loop((-2.819,-1.241+i*.21,1.22),.415,.035,COPPER,13,'y')
    for i in range(5):
        m.box((-4.364+.613*(i//2),-.709+1.118*(i%2),.997),(.582,.818,.361),r.choice(['659fab','efc44b','e79746']),top=DEEP)
    for x in (3.054,3.706):
        m.post(x,0,1.051,.428,.133,SILVER,8)
        m.post(x,0,1.432,.082,.183,IRON,8)
    for i in range(3):
        m.loop((2.746,.856,1.074+i*.048),.261,.028,'d0b884',12,'z',4)


def ferry(m):
    # Native dimensions 34.6 x 8.6 m. Dual wheelhouse with two enclosed salons.
    teal='22787d'
    stations=[(-17.3,1.963),(-16.61,3.663),(-13.38,4.32),(12.78,4.32),(15.723,3.571),(17.52,.412)]
    for (x,a),(xx,b) in pairs(stations):
        m.face([(x,-a,2.44),(xx,-b,2.44),(xx,b,2.44),(x,a,2.44)],QUAY)
        for s in (-1,1):
            for lo,hi,mat in ((-.42,.38,RUST),(.38,1.49,teal),(1.49,2.07,CREAM),(2.07,2.45,DEEP)):
                m.face([(x,s*a,lo),(xx,s*b,lo),(xx,s*b,hi),(x,s*a,hi)],mat)
            m.rod((x,s*a,2.449),(xx,s*b,2.449),.123,IRON,7)
    for x,a in (stations[0],stations[-1]):
        m.box((x,0,.963),(.092,a*2,2.962),teal)
    m.box((-.89,0,3.837),(23.15,6.834,2.801),WHITE)
    m.box((-.89,0,5.258),(24.22,7.854,.259),teal)
    m.box((-.812,0,6.513),(15.45,6.541,2.334),CREAM)
    m.box((-.838,0,7.719),(16.14,6.99,.167),TEAL)
    shroud(m,7.416,0,5.334,4.842,6.583,2.424,CREAM)
    for s in (-1,1):
        for count,z,y,x0 in ((14,4.093,3.445,-11.744),(8,6.633,3.29,-7.981)):
            for j in range(count):
                x=x0+j*1.655
                m.box((x,s*y,z),(1.378,.063,1.012),('4c89a0',GLASS))
        for j in range(6):ring_buoy(m,-11.687+j*4.379,s*4.167,3.011,.338)
        parapet(m,[(x,s*4.148,2.481) for x in steps(-13.27,12.344,1.493)],.928,CREAM,.469,.053,False)
        parapet(m,[(x,s*3.616,5.44) for x in steps(-12.556,10.51,1.482)],.872,CREAM,.406,.056,False)
        for j in (0,1):
            m.post(14.145+j*1.037,s*1.256,2.47,.534,.17,IRON,8)
        with m.at((-.74,s*3.469,3.016),pi if s==1 else 0):
            print_at(m,(0,0,0),5.754,.846,'風待連絡船',TEAL,CREAM,'sign',sub='K A Z E M A C H I   L I N E',mode='bare')
        m.ell((-.083,s*2.54,8.081),(1.42,.46,.458),RED,1)
        m.post(7.39,s*2.076,7.853,1.916,.073,SILVER,8)
        m.box((7.39,s*2.076,9.719),(1.763,.131,.151),CREAM)
    m.post(-5.36,0,7.79,3.811,1.057,teal,12,.91)
    m.post(-5.36,0,10.822,.573,.973,'e9864b',12)
    m.post(-5.36,0,11.438,.331,.952,DEEP,12)
    m.post(5.23,0,7.79,5.683,.128,CREAM,8)
    m.post(5.23,0,13.461,.148,.155,NAVLIGHT,8)
    for j in range(2):
        m.box((5.23,0,11.913+j*.86),(.123,4.06-j*1.41,.122),CREAM)
    cable(m,(5.21,0,13.181),(-11.665,0,6.63),.416,.019,IRON)
    m.post(-11.665,0,5.4,1.331,.066,CREAM,7)
    for j in range(14):
        a=along((5.21,0,13.181),(-11.665,0,6.63),.067*j+.044)
        a=vadd(a,(0,0,-.41*sin((j*.067+.044)*pi)))
        m.face([a,vadd(a,(-.541,.048,-.221)),vadd(a,(-.47,.204,-.887))],[RED,PALE,MINT,GOLD][j%4])


def wake(m,length=52,radius=5.43):
    r=rng('wake',length)
    for s in (-1,1):
        for j in range(7):
            pts=[]
            for x in steps(0,length,1.384):
                perc=x/length
                y=s*(radius+.255*x+r.uniform(-.551,.61)+j*.41)
                z=.052+r.random()*.055
                p=(-x,y,z)
                pts.append(p)
            for i,(a,b) in enumerate(pairs(pts)):
                if r.random()<.19+j*.055+i/len(pts)*.39:continue
                c=blend('ccffff','7bcbca',i/len(pts))
                m.face([a,b,vadd(b,(0,s*.262,0)),vadd(a,(0,s*r.uniform(.089,.542),0))],ink(c,FOAM))
        for j in range(58):
            x=r.uniform(0,length*.76)
            y=s*r.uniform(.02,radius*1.1)
            p=(-x,y,.052+r.uniform(0,.078))
            m.face([p,vadd(p,(-r.uniform(1.04,5.43),.146,.021)),vadd(p,(-.949,.586,.007))],('b3e8e3',FOAM))


def beacon(m,small=False):
    white=('fff8ea',LIME)
    m.post(0,0,0,.643,3.589,QUAY,24,3.24)
    m.post(0,0,.617,.694,2.94,GRANITE,24,2.761)
    for j in range(5):
        mat=white if j%2==0 else ('ce4633',LIME)
        m.post(0,0,1.291+j*2.741,2.747,2.521-j*.179,mat,24,2.521-(j+1)*.179)
    for i in range(3):
        z=4.968+4.054*i
        for a in (0,pi/2,pi,3*pi/2):
            with m.at(yaw=a):
                y=-(2.552-.065*(z-1.3))
                m.box((0,y,z),(.696,.15,1.331),white)
                m.box((0,y-.083,z),(.469,.093,1.098),('446e85',GLASS))
                m.box((0,y-.137,z),(.468,.036,.068),CREAM)
    m.box((0,-2.419,2.003),(1.57,.381,2.753),WHITE,False)
    m.box((0,-2.629,1.959),(1.242,.058,2.594),TEAL,False)
    m.post(0,0,14.81,.61,1.692,white,24,2.553)
    m.post(0,0,15.42,.284,2.711,IRON,24)
    for i in (0,1):m.loop((0,0,16.217+i*.472),2.553,.033,IRON,28)
    for a,b in circle(20):m.post(a*2.552,b*2.552,15.66,1.066,.036,IRON,6)
    m.post(0,0,15.691,.782,1.461,white,18)
    m.post(0,0,16.46,2.436,1.268,('ffd17c',LIGHT),16)
    for x,y in circle(12):
        m.post(x*1.304,y*1.304,16.472,2.427,.068,IRON,6)
    m.post(0,0,17.602,.091,1.356,IRON,16)
    m.post(0,0,18.835,.224,1.746,IRON,20)
    m.post(0,0,19.059,1.23,1.711,('424e56',METAL),20,.204)
    m.post(0,0,20.21,1.314,.063,IRON)
    m.ell((0,0,21.57),(.119,.119,.119),BRASS,1)
    m.block((0,0,7.49),(4.725,4.725,14.98))


def pile(m,x,y,z,r=.15):
    m.post(x,y,-.672,z+.863,r,MOORING,8)
    for h in (z-.121,z+.164):
        m.post(x,y,h,.129,r*1.04,IRON,8)


def pier(m,width,length,deck=2.4,pile_gap=5.17,mat=DECK):
    # +Y edge meets the waterfront wall, -Y end at the mooring.
    m.box((0,-length/2,deck-.211),(width,length+.16,.422),mat,True)
    for s in (-1,1):
        for j,y in enumerate(steps(-length+.308,-.249,pile_gap)):
            pile(m,s*(width*.5-.245),y,deck,.201)
            if j%3==0:
                m.post(s*(width*.5-.45),y,deck,.36,.124,IRON)
                m.post(s*(width*.5-.45),y,deck+.281,.109,.216,IRON)
            if j%2==0:
                with m.at((s*width*.5,y,deck-1.025),s*pi/2):
                    m.loop((0,0,0),.387,.104,FENDER,13,'y')
                    m.rod((0,0,.37),(0,0,1.074),.026,IRON)
    for y in steps(-length+.526,-.261,.859):
        m.box((0,y,deck+.012),(width-.036,.022,.017),shade(mat,.78),bottom=False)
    for s in (-1,1):
        m.box((s*(width*.5-.101),-length*.5,deck+.053),(.176,length,.106),shade(mat,1.27))
    m.box((0,-length,deck+.064),(width,.164,.119),QUAY)


def breakwater(m,coords,width=5.072,z=2.4):
    for a,b in pairs(coords):
        length=dist(a,b)
        p=along(a,b,.5)
        with m.at((p[0],p[1],0),frame(a,b)):
            m.box((0,0,(z-.72)/2),(length+.091,width,z+.72),STONEWALL,True,top=QUAY)
            for s in (-1,1):
                m.box((0,s*(width*.5-.086),z+.061),(length+.08,.19,.127),CREAM)
            for j,x in enumerate(steps(-length*.5,length*.5,5.104)):
                m.box((x,0,z+.009),(.052,width-.36,.014),PANEL)
                if j%2==0:
                    m.box((x,width*.42,z+.162),(.438,.474,.328),IRON,False)
                    m.box((x,width*.42,z+.347),(.382,.409,.056),('ffd083',LIGHT))
    for p in coords[1:]:
        m.post(p[0],p[1],-.861,z+.852,width*.939,QUAY,16)
        # Round head with separate walk triangles.
        pts=[(p[0]+x*width*.939,p[1]+y*width*.939,z-.009) for x,y in circle(16)]
        for j in range(16):
            m.surface([(p[0],p[1],z-.009),pts[j-1],pts[j]],-.85)


def harbour(w):
    r=rng('kaze','boats')
    for i in range(6):
        m=Mesh()
        boat(m,i)
        w.add('boat/'+str(i),m,'marine',8)
    for name,maker in (('ferry',ferry),('wake',wake),('beacon',beacon)):
        m=Mesh()
        maker(m)
        w.add('boat/'+name,m,'marine',False if name=='wake' else 8)
    m=Mesh()
    a,b=pt(-325,SHORE+.338,0)[:2],pt(-74.16,SHORE+.338,0)[:2]
    west=[a,(a[0]-18.41,-133.),(-294.,-177.2),(-198.,-173.7)]
    east=[b,(-69.81,-147.),(-100.8,-179.25)]
    breakwater(m,west,4.86)
    breakwater(m,east,6.47)
    # Navigable west light and full lighthouse at the end of the main walk.
    w.place('boat/beacon',(*east[-1],2.393),pi,1.,'landmark','灯台')
    w.place('boat/beacon',(*west[-1],2.393),pi,.572,'landmark','西防波堤')
    for p in (east[-1],west[-1]):
        w.light((*p,18.714),'ffd080',422,1.634)
    for j,(u,length,width) in enumerate([(-254,81.4,5.21),(-177,59.3,5.837),(-27,69.72,9.43),(108,52.21,4.244)]):
        point=pt(u,SHORE+.34,0)
        a=yaw_at(u,SHORE)*.429
        with m.at(point,a):
            pier(m,width,length)
            for f in range(3):
                y=-(f+.63)*length/3
                m.post(-width*.412,y,2.4,1.24,.096,IRON,7)
                m.post(-width*.412,y,3.638,.255,.121,('ffcc7b',LIGHT),8)
            if j<2:
                for side in (-1,1):
                    for k in range(4 if j==0 else 3):
                        y=-12.2-k*14.422
                        x=(width*.5+3.04)*side
                        scale=r.uniform(.855,1.07)
                        w.place('boat/'+str(r.randrange(6)),rotpt((x,y,.05),a,point),a-pi/2+r.uniform(-.085,.088),scale,'boats','',f'bob-{j}-{side}-{k}')
                        cable(m,(side*(width*.5-.279),y+3.04,2.6),(x-side*1.502,y+2.318,1.107),.246,.029,MOORING)
                        cable(m,(side*(width*.5-.279),y-3.46,2.6),(x-side*1.419,y-3.13,1.141),.28,.028,MOORING)
            if j==2:
                with m.at((0,-length+.346,0),pi/2):pier(m,5.2,29.76)
                m.box((.394,-25.14,5.79),(8.483,36.624,.19),('6e9ca2',METAL))
                for side in (-1,1):
                    for y in steps(-42,-8,6.831):
                        m.post(.395+side*3.62,y,2.416,3.428,.097,WHITE,7)
                        m.block((.395+side*3.62,y,3.79),(.193,.193,2.8))
                for t in range(5):bench(m,-2.956,-11.57-t*5.628,2.416,1.946)
                with m.at((.36,-7.06,5.481),pi):
                    m.box((0,0,0),(7.464,.185,1.022),TEAL)
                    print_at(m,(0,-.101,0),7.096,.936,'風待港　旅客船のりば',HANA,TEAL,sub='KAZEMACHI    ／    FERRY  TERMINAL',lit=True)
    for i in range(8):
        p=(-295+r.uniform(0,167),r.uniform(-150,-118),.046)
        # Ordered mooring line, independent of the ferry channel.
        p=(-291+22.223*i,-116.48-r.uniform(0,12),.021)
        w.place('boat/'+str(i%6),p,r.uniform(-1.91,-1.04),r.uniform(.841,1.21),'boats','',f'bob-moor-{i}')
    w.place('boat/ferry',(166,-253,.034),.137,1.,'boats','', 'liner')
    w.place('boat/wake',(152,-255,.004),.137,1.,'boats','', 'liner#wake')
    for i in range(5):
        x,y=r.uniform(-493,475),r.uniform(-398,-313)
        w.place('boat/'+str(i%6),(x,y,.023),r.uniform(0,tau),r.uniform(1.12,1.57),'boats','',f'bob-sea-{i}')
    for j in range(11):
        x,y=-173+j*41,-205-15.238*sin(j*.281)
        m.post(x,y,-.126,.574,.379,r.choice([RED,GOLD]),9,.261)
        m.post(x,y,.437,.816,.064,IRON,5)
        m.post(x,y,1.246,.203,.134,('eb6529',LIGHT),7)
    w.put('harbor/port',m,'roads',bundle='marine')
    print('Shipyard and moorings complete',flush=True)


def parasol(m,col):
    m.post(0,0,-.132,2.664,.041,CREAM,8)
    m.post(0,0,2.476,.116,.073,BRASS,7)
    for j in range(12):
        a=j*pi/6
        b=a+pi/6
        x=1.482
        p=(x*cos(a),x*sin(a),1.913)
        q=(x*cos(b),x*sin(b),1.913)
        c=(0,0,2.508)
        mat=col if j%2 else CREAM
        m.face([c,p,q],(mat,BRUSH))
        m.face([p,vadd(p,(0,0,-.161)),vadd(q,(0,0,-.161)),q],mat)
        m.rod(c,p,.018,CREAM,4,caps=False)
    m.block((0,0,1.1),(.141,.141,2.2))


def sandbed(u,v):
    edge=31+9.18*sin((u-264)/58)+5.618*cos(u/24)
    f=clamp(min((u-141)/56,(405-u)/48))**.65
    x,y,z=pt(u,SHORE,-1)
    d=lerp(3.5,edge,f)
    # A gentle upper beach, steeper intertidal strip. The anchors next to the
    # promenade are stable, with a foreshore deposited by a low tide.
    height=1.162-v**1.94*1.169+.044*sin(u*.536)*v
    return (x,y-v*d,height)


def torii(m,p,s=1.,angle=0.):
    with m.at(p,angle):
        for k in (-1,1):
            x=2.173*k*s
            m.rod((x,0,0),(x*.91,0,5.448*s),.237*s,VERMILION,12,.19*s)
            m.post(x,0,0,.852*s,.26*s,DEEP,12)
            m.post(x,0,.843*s,.08*s,.284*s,BRASS,12)
        for j in range(2):
            z=(5.43+j*.191)*s
            for k in (-1,1):
                m.beam((0,0,z),(k*2.472*s,0,z+.049*s),.477*s,(.216 if j==0 else .164)*s,VERMILION if not j else DEEP)
                m.beam((k*2.461*s,0,z+.049*s),(k*3.425*s,0,z+.222*s),.477*s,(.216 if j==0 else .164)*s,VERMILION if not j else DEEP)
        m.box((0,0,4.306*s),(5.692*s,.282*s,.326*s),VERMILION)
        m.box((0,0,4.872*s),(.443*s,.326*s,.896*s),VERMILION)
        for j in (-1,1):
            with m.at((0,j*.172*s,4.88*s),pi if j==1 else 0):
                print_at(m,(0,0,0),.428*s,.911*s,'風守',GOLD,DARK,'brush',vert=True)
        cable(m,(-2*s,0,4.34*s),(2*s,0,4.34*s),.369*s,.052*s,'dcb976',13,7)
        for x in (-1.301,-.41,.41,1.301):
            h=4.34-(1-(x/2)**2)*.37
            for k in range(3):
                xx=(x+.054*(k%2))*s
                m.box((xx,0,(h-.04-.096*k)*s),(.113*s,.022*s,.15*s),CREAM)
        for k in (-1,1):
            m.block((k*2.173*s,0,1.74*s),(.449*s,.44*s,3.48*s))


def sea_rocks(w):
    r=rng('granite')
    for n in range(8):
        m=Mesh()
        color=r.choice(['7c7473','666c73','8b8477','8a8079','968f81','777986','919892'])
        m.ell((0,0,0),(1.052,.796,.736),(color,ROCK),1,.37,r)
        w.add('jetty/rock'+str(n),m,'marine')
    m=Mesh()
    # The cape's tidal gate catches the evening sun between the island silhouettes.
    p=pt(108,SHORE+.34,0)
    a=yaw_at(108,SHORE)*.429
    o=rotpt((0,-71.315,-.678),a,p)
    torii(m,o,1.538,a)
    for j in range(23):
        angle=r.random()*tau
        v=r.uniform(5.071,12.876)
        q=vadd(o,(cos(angle)*v,sin(angle)*v*.43,.638))
        w.place('jetty/rock'+str(j%8),q,r.random()*tau,(r.uniform(.65,1.798),r.uniform(.58,1.651),r.uniform(.551,1.489)),'coast')
    for j in range(5):
        color=('fff4b7',LIGHT)
        m.post(o[0]-4.134+j*2.148,o[1]+2.461,0,.894,.151,STONEWALL,7)
        m.post(o[0]-4.134+j*2.148,o[1]+2.461,.864,.27,.151,color,7)
    for a,b,length in ((-409,-346,1.8),(-144,-107,2.7),(75,92,2.85),(127,179,3.8),(390,421,3.98)):
        for x in steps(a,b,1.227):
            p=pt(x,SHORE-r.uniform(.21,3.02)*length,r.uniform(-.301,.41))
            w.place('jetty/rock'+str(r.randrange(8)),p,r.uniform(0,tau),r.uniform(.71,1.)*length,'coast')
            if r.random()<.64:
                q=vadd(p,(0,-2.74,0))
                w.place('jetty/rock'+str(r.randrange(8)),q,r.uniform(0,tau),r.uniform(.32,.57)*length,'coast')
    # Interlocking tetrapods on the weather side of both harbour arms.
    tet=Mesh()
    for x,y,z in ((1,1,1),(1,-1,-1),(-1,-1,1),(-1,1,-1)):
        tet.rod((0,0,0),(x*.712,y*.712,z*.712),.612,('a8a396',LIME),6,.329)
    w.add('jetty/tetrapod',tet,'marine')
    for x in steps(-294,-199,1.251):
        q=(x,-180.211+(x+294)*.04,r.uniform(.12,.641))
        w.place('jetty/tetrapod',q,r.uniform(0,tau),r.uniform(.796,1.283),'coast')
    for j in range(52):
        p=(-100.8,-179.25,.12)
        angle=r.random()*tau
        q=vadd(p,(8.1*cos(angle),8.19*sin(angle),.0))
        w.place('jetty/rock'+str(j%8),q,r.uniform(0,pi),(1.83,1.737,r.uniform(.761,2.011)),'coast')
    w.put('pavilion/tide-gate',m,'landmark',bundle='marine')


def sunbeds(d,p,col,yaw):
    with d.at(p,yaw):
        for s in (-1,1):
            x=1.044*s
            d.box((x,0,.26),(.642,1.951,.062),CREAM)
            d.box((x,0,.299),(.571,1.841,.036),[RED,MINT,'fbaf3f','4a7fa9'][col])
            d.beam((x,.499,.278),(x,1.156,.595),.66,.066,CREAM)
            for y in (-.732,.714):
                d.box((x,y,.132),(.524,.061,.258),TIMBER)
            d.block((x,0,.23),(.627,1.89,.491))


def beach_details(d,r):
    for j in range(64):
        u=r.uniform(160,400)
        p=sandbed(u,r.uniform(.46,.88))
        with d.at(p,r.uniform(0,tau)):
            d.ell((0,0,.028),(.117,.076,.038),r.choice([CREAM,'e6bca3',GRANITE]),0,.131,r)
    # Foot shower, rescue stand with ladder, and a swimming boundary.
    p=sandbed(277,.36)
    with d.at(p):
        for x in (-.831,.831):
            for y in (-.829,.829):d.post(x,y,-.057,4.047,.072,CREAM)
        d.box((0,0,2.057),(2.165,2.11,.134),CEDAR)
        d.box((0,0,4.058),(2.846,2.656,.153),RED)
        for k in (-1,1):
            d.box((0,k*.829,2.414),(1.865,.06,.601),RED)
            d.box((k*.829,0,2.414),(.06,1.851,.601),RED)
        print_at(d,(0,-.869,2.406),1.68,.517,'海の家 救護所',CREAM,RED,mode='bare')
        for j in range(7):d.box((0,.995,.286*(j+1)),(.737,.14,.047),CREAM)
        d.post(-.93,0,4.076,1.798,.035,IRON,5)
        d.face([(-.932,0,5.865),(-.93,0,5.294),(.087,.174,5.508)],'f7da45')
    for a,b in pairs(steps(208,374,5.765)):
        p=sandbed(a,1.652)
        q=sandbed(b,1.652)
        x,y=p[:2]
        d.ell((x,y,.137),(.217,.217,.201),RED,0)
        d.rod((x,y,.109),(*q[:2],.109),.026,'ffaf51',4,caps=False)


def beach(w):
    r=rng('suna')
    m,d=Mesh(),Mesh()
    for i,c in enumerate((RED,MINT,'fbaf3f','4a7fa9')):
        shade_m=Mesh()
        parasol(shade_m,c)
        w.add('parasol/'+str(i),shade_m,'marine')
    # Continuous sloping geometry with matching support triangles.
    for u,t in pairs(steps(141,405,1.444)):
        for v,v2 in pairs([*steps(0,.812,.18),.88,.94,.973,1.,1.05,1.18]):
            ps=[sandbed(u,v2),sandbed(t,v2),sandbed(t,v),sandbed(u,v)]
            mat=blend('f7db9e','a59171',clamp((v-.671)*2.71))
            m.face(ps,(mat,SAND),colors=[(blend('f7db9e','a59171',clamp((f-.671)*2.71)),SAND) for f in (v2,v2,v,v)])
            if v2<=1.08:m.surface(ps)
    # A continuous curl with tapered foam fingers exactly at the zero crossing.
    def foam_edge(u,layer,outer):
        t=(1.158+.044*sin(u*.536))/1.169
        est=t**(1/1.94)
        wave=.005*sin(u*3.97)+.0017*cos(u*4.338)
        v=est+(.009+wave+.012*sin(.76*u) if not outer else .04+.022*cos(1.18*u)+wave*3)
        if layer==1:v+=.046+.016*sin(u*.533)
        x,y,z=sandbed(u,v)
        return x,y,max(z,.014)+.009
    for j in range(2):
        for a,b in pairs(steps(142,404,.52)):
            if j==1 and (sin(a*.715)+sin(a*.24)+.18*r.random())<.91:continue
            p,q,rr,t=foam_edge(a,j,1),foam_edge(b,j,1),foam_edge(b,j,0),foam_edge(a,j,0)
            c=ink('64c7ca' if j else '85d6d1',FOAM)
            hi=ink('d6faf0' if not j else 'affaef',FOAM)
            m.face([p,q,rr,t],c,colors=[c,c,hi,hi])
            for _ in range(r.randrange(4)):
                x,y,z=along(p,q,r.random())
                rad=r.uniform(.027,.155)
                y-=r.uniform(.024,.96)
                m.face([(x-rad,y,.028),(x+rad,y+.021,.032),(x-.031,y+rad*.497,.036)],hi)
    for u in range(192,381,21):
        if 303<u<336 or u in (192,381):continue
        for j in range(r.choice((1,2,3))):
            p=sandbed(u+r.uniform(-3.05,3.19)+j*4.916,r.uniform(.352,.52))
            col=r.randrange(4)
            w.place('parasol/'+str(col),p,r.uniform(0,pi),r.uniform(.92,1.18),'street')
            sunbeds(d,p,col,r.uniform(-.42,.49))
    for u in (196,322,379):
        x,y,z=sandbed(u,0)
        h=Z[0]-z+.052
        count=9
        with m.at((x,y+.08,z)):
            for k in range(count):
                high=h*(1-k/count)
                m.box((0,-.203-k*.389,high*.5-.09),(4.73,.391,high+.18),('c4b8a6',ROCK),True)
            for s in (-1,1):
                m.rod((s*2.27,.031,h+.95),(s*2.27,-3.5,.94),.044,PALE,6)
                for j in range(4):m.post(s*2.27,-j*1.07,h*(1-j*.31),.912,.046,PALE,6)
    beach_details(d,r)
    w.put('shore/suna',m,'terrain',bundle='marine')
    w.put('shore/parasol',d,'props',bundle='marine')

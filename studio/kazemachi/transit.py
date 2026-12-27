"""An original single-car electric railway and the neighbourhood bus fleet.

+X is forward. Vehicle pivots are at rail/road level between the axles. The coast
line uses one bidirectional car; there is no invisible passing through another train.
"""
from precinct import *
from motion import timeline, mount, road_route, nearest_time, norm_route

RAIL_GREEN=('1a6250',LIME)
MUSTARD='edb645'
BONE=('ffedc3',LIME)
RUBBER='28283a'
COACH_GLASS=('52869a',GLASS)
HEADLAMP=('fff0ac',GLINT)
SIGNAL_RED=('dd3029',LIGHT)
BUS_BLUE=('23838a',LIME)


def tire(w,key,r,b,rail=False):
    m=Mesh()
    for side in (-1,1):
        with m.at((0,side*b,0),pi if side==1 else 0):
            m.rod((0,-.105,0),(0,.105,0),r,IRON if rail else RUBBER,18)
            m.rod((0,-.122,0),(0,-.105,0),r*.696,PANEL,16,r*.748)
            m.rod((0,-.139,0),(0,-.121,0),r*.354,SILVER,12)
            m.loop((0,-.121,0),r*.636,r*.029,CREAM,18,'y',4)
            for u,v in circle(6):
                m.rod((u*r*.473,-.129,v*r*.473),(u*r*.473,-.124,v*r*.473),.023,DARK,6)
            if rail:m.rod((0,.082,0),(0,.112,0),r+.031,BRONZE,18)
    m.rod((0,-b,0),(0,b,0),.086,IRON,8)
    w.add(key,m,'motion',5)


def loft(m,sections,cap=True):
    # z / half-length / half-width / corner radius / albedo to next band
    last=None
    for z,x,y,r,mat in sections:
        ring=[]
        for j,(s,t) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
            for k in range(4):
                a=(j+k/3)*pi/2
                ring.append(((x-r)*s+r*cos(a),(y-r)*t+r*sin(a),z))
        if not last:m.face(ring[::-1],mat)
        else:
            for j,p in enumerate(ring):
                m.face([last[j-1],last[j],p,ring[j-1]],dye)
        last=ring
        dye=mat
    if cap:m.face(ring,mat)


def coach_window(m,x,w,z,h,trim=RAIL_GREEN,lite=COACH_GLASS,lightbar=False,split=True):
    a,b=x-.5*w,x+.5*w
    m.face([(a,0,z),(b,0,z),(b,0,z+h),(a,0,z+h)],lite)
    for xx in (a,b):
        m.box((xx,0,z+h*.5),(.061,.112,h+.056),trim)
    for zz in (z,z+h):
        m.box((x,0,zz),(w+.044,.099,.064),trim)
    m.box((x,-.047,z-.008),(w+.047,.061,.032),PANEL)
    if split:
        m.box((x,0,z+h*.717),(w,.088,.026),SILVER)
    if lightbar:
        m.box((x,.135,z+h-.037),(w*.773,.116,.049),LANTERN)


def electric(w):
    m=Mesh()
    # Gently sprung waist and folded clerestory roof, in a green and warm cream livery.
    m.box((0,0,.539),(10.424,1.603,.393),IRON)
    for x in (-1.743,-.377,1.241):
        m.box((x,0,.443),(1.277,1.951,.514),PANEL)
        for i in range(7):m.box((x-.598+i*.197,0,.397),(.061,1.973,.358),IRON)
    loft(m,[(.69,5.984,1.016,.213,DARK),(.77,6.031,1.058,.223,RAIL_GREEN),
            (.986,6.083,1.118,.241,RAIL_GREEN),(1.493,6.083,1.118,.241,MUSTARD),
            (1.531,6.087,1.121,.243,RAIL_GREEN),(1.692,6.081,1.119,.243,BONE),(1.769,6.073,1.113,.24,BOARDWALK)],False)
    # Interior floor replaces the lid of the lower casting between the windows.
    # The curved waist is a hollow skin, leaving benches and hand straps visible.
    m.box((0,0,.986),(11.972,2.074,.118),RATTAN)
    loft(m,[(2.902,6.072,1.109,.242,BONE),(3.183,6.061,1.094,.226,RAIL_GREEN),
            (3.247,6.118,1.142,.226,IRON),(3.319,6.114,1.136,.269,PANEL),
            (3.437,5.971,1.021,.362,SILVER),(3.491,5.774,.774,.436,('abb3ad',METAL))])
    for side in (-1,1):
        with m.at((0,-1.091*side,0),0 if side==1 else pi):
            for k in range(7):
                x=(k-3)*1.003
                coach_window(m,x,.964,1.775,1.132,BONE,COACH_GLASS,lightbar=k%2==0)
                if k%2==0:
                    m.post(x,.596,2.513,.39,.012,PANEL)
                    m.loop((x,.596,2.428),.079,.016,CREAM,11,'y')
            m.box((0,.258,1.358),(6.945,.477,.201),('447161',BRUSH))
            m.box((0,.094,1.626),(6.972,.178,.34),('649375',BRUSH))
            m.rod((-3.424,.593,2.77),(3.424,.593,2.77),.022,BRASS,7)
            for s in (-1,1):
                x=s*4.251
                m.box((x,.036,1.859),(1.387,.124,2.27),RAIL_GREEN)
                m.box((x,-.026,1.349),(1.323,.137,.618),RAIL_GREEN)
                for a in (-1,1):
                    xx=x+a*.336
                    m.box((xx,-.066,2.238),(.649,.061,1.334),BONE)
                    with m.at((xx,-.113,0)):coach_window(m,0,.474,1.812,.868,RAIL_GREEN,('438091',GLASS),False,False)
                    m.box((x+a*.083,-.137,1.57),(.043,.051,.383),BRASS)
                m.box((x,-.091,1.783),(.029,.134,2.016),IRON)
                m.box((x,-.06,1.027),(1.512,.189,.076),SILVER)
                m.box((x,-.024,.853),(1.48,.188,.062),IRON)
                m.box((s*3.518,.017,2.323),(.163,.154,1.227),BONE)
                m.box((s*5.014,.014,2.326),(.169,.173,1.211),BONE)
                coach_window(m,s*5.484,.761,1.775,1.146,BONE,COACH_GLASS,False,False)
                m.box((s*5.927,.046,2.348),(.191,.134,1.274),BONE)
                m.box((s*5.972,.146,2.347),(.136,.187,1.293),BONE)
                m.post(s*3.407,.438,1.044,1.881,.027,BRASS,8)
                for k in range(2):
                    xx=s*(3.47+1.306*k)
                    m.box((xx,.131,.487),(.679,.292,.363),IRON)
                    for i in range(5):
                        m.rod((xx-.223,-.083,.382+.044*i),(xx+.223,-.083,.382+.044*i),.017,PANEL,6)
                m.post(s*4.134,.125,.211,.462,.078,IRON)
                m.box((s*4.118,.062,.365),(2.117,.246,.139),PANEL)
            print_at(m,(0,-.036,1.237),1.981,.287,'風　待　電　鉄',ENAMEL,RAIL_GREEN[0],'brush',mode='bare')
            print_at(m,(2.866,-.039,1.257),.464,.203,'１０６',ENAMEL,RAIL_GREEN[0],'sign',mode='bare')
            print_at(m,(-2.402,-.029,3.035),1.451,.236,'白砂  •  風待町',CREAM,INDIGO,'sign',lit=True)
        # Cab ends with destination light box, brass bell, buffers, wipers and lamp pair.
        with m.at((side*6.051,0,0),side*pi/2):
            for j in (-1,0,1):
                coach_window(m,j*.643,.616,1.771,1.148,BONE,COACH_GLASS,False,False)
                if j:
                    m.beam((j*.712,-.089,1.768),(j*.479,-.093,2.409),.021,.023,IRON)
                    m.rod((.544*j,-.089,2.127),(.417*j,-.104,2.737),.017,IRON)
                    m.rod((j*.741,-.061,1.389),(j*.741,-.133,1.389),.134,BRASS,14)
                    m.rod((j*.741,-.135,1.389),(j*.741,-.144,1.389),.099,HEADLAMP if side>0 else SIGNAL_RED,14)
                else:
                    for s in (-1,1):m.box((.342*s,-.047,1.839),(.042,.08,1.834),TEAL)
            m.box((0,-.051,3.047),(1.252,.152,.326),IRON)
            print_at(m,(0,-.131,3.052),1.188,.27,'白 砂  行' if side==1 else '朝 市 前',ENAMEL,DEEP,'sign',lit=True)
            m.rod((0,-.053,1.28),(0,-.155,1.28),.331,BRASS,24)
            m.rod((0,-.155,1.28),(0,-.168,1.28),.308,TEAL,24)
            print_at(m,(0,-.169,1.276),.449,.371,'風',CREAM,TEAL,'brush',mode='waves',lit=True)
            m.box((0,.088,.672),(2.051,.344,.128),RAIL_GREEN)
            m.box((0,-.024,.421),(.227,.639,.193),DARK)
            m.box((0,-.338,.431),(.463,.128,.196),IRON)
            for s in (-1,1):
                m.rod((s*.897,.157,.092),(s*.897,.414,.728),.043,IRON)
                m.rod((s*.897,.157,.092),(0,.157,.092),.049,PANEL)
                m.rod((s*.456,-.096,1.027),(s*.456,-.096,1.484),.021,BRASS)
            m.box((0,.51,1.787),(1.93,.374,.162),PANEL)
            m.box((0,.756,1.698),(1.794,.091,.292),TEAL)
            m.rod((0,.081,3.432),(0,-.193,3.432),.173,RAIL_GREEN,16)
            m.rod((0,-.196,3.432),(0,-.204,3.432),.124,HEADLAMP,16)
    for x in (-4.384,-2.616,-.847):
        m.box((x,0,3.66),(1.263,1.533,.35),('d2dbd8',METAL))
        m.post(x,0,3.824,.104,.476,PANEL,14)
        for j in range(10):m.box((x+(j-4.5)*.08,0,3.942),(.027,.802,.043),SILVER)
    m.box((3.198,0,3.541),(3.255,1.42,.108),PANEL)
    for b in (-1,1):
        y=b*.448
        for x in (2.424,3.419):
            m.post(x,y,3.59,.25,.127,ENAMEL)
            for j in range(3):m.post(x,y,3.605+.079*j,.043,.153,IRON,8)
        for s in (-1,1):
            m.rod((2.936+s*.421,y,3.814),(2.936+s*1.137,y,4.42),.046,IRON)
            m.rod((2.936+s*1.137,y,4.42),(2.936+s*.113,y,5.088),.038,IRON)
            m.rod((2.936+s*.114,-.819,5.103),(2.936+s*.114,.819,5.103),.033,IRON)
        m.rod((2.424,y,3.817),(3.419,y,3.817),.043,IRON)
        m.rod((2.936,y*.858,5.114),(2.936,y*1.795,5.114),.033,SILVER)
        m.rod((2.936,y*1.795,5.114),(2.936,y*2.121,5.026),.03,SILVER)
    w.add('tram/106',m,'motion',9)
    tire(w,'tram/axle',.321,.572,True)
    knots=[(-406.,0),(-251,8.1),(-66,9.432),(129,7.663),(330,7.824),(405,4.3),
           (330,8.6),(129,8.4),(-66,10.4),(-251,8.7),(-406.,4.5)]
    path=road_route(w,'shiosai',lambda u:track_point(u,0,.081),knots,7.64,1.23,legacy_heading=True)
    # Curvature, measured in metres, lets each wheelset follow the curve while
    # the passenger body bridges the two bogie pivots along a rigid chord.
    for i,p in enumerate(path):
        left,right=path[max(0,i-2)],path[min(len(path)-1,i+2)]
        if abs(right[5]-left[5])<.35:left=path[max(0,i-1)]
        if abs(right[5]-left[5])<.35:left=p
        if abs(right[5]-left[5])<.35:right=p;left=path[max(0,i-3)]
        d=(right[5]-left[5])
        p.append(round((right[4]-left[4])/d if abs(d)>.01 else 0.,7))
    at=nearest_time(path,track_point(-103,0,.081))
    a=timeline(w,'shiosai-106','shiosai',at,'rail',.321)
    mount(w,a,'tram/106',layer='tram')
    for x in (-4.781,-3.47,3.47,4.781):mount(w,a,'tram/axle',(x,0,.321),joint='wheel',layer='tram')



def coach(w,k,body,band,title):
    m=Mesh()
    # Short-wheelbase Japanese community bus. Steering on the right; doors on the left.
    loft(m,[(.302,3.994,.931,.267,body),(.488,4.052,1.048,.228,body),(.959,4.062,1.071,.184,band),
            (1.022,4.064,1.073,.188,BONE),(1.257,4.064,1.077,.186,band),
            (1.296,4.064,1.077,.186,body),(1.425,4.063,1.064,.186,BONE),(1.522,4.039,1.048,.186,BONE)],False)
    m.box((0,0,.561),(7.95,2.053,.187),('67645a',ROAD))
    loft(m,[(2.556,4.028,1.047,.197,BONE),(2.803,4.026,1.05,.201,body),
            (2.904,3.976,1.019,.224,BONE),(2.986,3.869,.892,.319,CREAM)])
    for s in (-1,1):
        with m.at((0,1.026*s,0),pi if s>0 else 0):
            for j in range(8):
                x=(j-3.5)*.959
                door=s==1 and j in (0,4)
                if not door:
                    coach_window(m,x,.927,1.517,1.064,IRON,COACH_GLASS,j%2==1)
                    if j<7:
                        m.box((x,.335,.947),(.698,.445,.239),('6c7373',BRUSH))
                        m.box((x,.124,1.297),(.659,.146,.547),('327788',BRUSH))
                        m.box((x,.124,1.497),(.606,.149,.108),('e3dac6',BRUSH))
                        m.post(x+.331,.469,.629,1.926,.023,MUSTARD)
                        m.post(x,.555,2.195,.314,.011,IRON)
                        m.loop((x,.555,2.167),.077,.016,CREAM,9,'y')
                else:
                    m.box((x,-.059,1.492),(.946,.06,2.142),IRON)
                    for sign in (-1,1):
                        with m.at((x+sign*.233,-.093,0)):
                            coach_window(m,0,.384,1.153,1.295,body,COACH_GLASS,False,False)
                            coach_window(m,0,.369,.611,.47,body,COACH_GLASS,False,False)
                    m.box((x,-.141,.442),(.937,.096,.063),SILVER)
                if j in (1,2) and s==1:
                    if j==1:
                        m.box((x-.018,-.049,2.351),(1.727,.063,.362),DEEP)
                        print_at(m,(x,-.085,2.355),1.683,.341,title,'ffb244','1a2732','heavy',lit=True)
            for s1 in (-1,1):
                m.box((s1*3.872,.026,2.016),(.162,.143,1.224),BONE)
                m.box((s1*3.955,.109,2.033),(.149,.158,1.206),BONE)
                for x in (2.047,-2.538):
                    m.loop((x,-.026,.392),.454,.046,IRON,24,'y')
                m.box((s1*3.714,-.082,.781),(.121,.044,.063),('ffae57',LIGHT))
            xx=1.953 if s==1 else 0.
            print_at(m,(xx,-.057,1.14),2.468,.197,'風 待 町 営 バ ス',TEAL,BONE[0],'sign',mode='bare')
            for j in range(7):
                m.box((3.192,-.065,.396+j*.066),(1.128,.045,.022),PANEL)
        with m.at((s*4.016,0,0),s*pi/2):
            coach_window(m,0,1.773,1.505,1.064,IRON,COACH_GLASS,False,False)
            m.box((0,-.06,2.684),(1.644,.131,.28),INDIGO)
            print_at(m,(0,-.132,2.684),1.626,.263,title,'ffbf54','142339','heavy',lit=True,mode='bare')
            m.box((0,-.078,.438),(2.086,.164,.188),IRON)
            m.box((0,-.164,.519),(.573,.031,.236),TEAL)
            print_at(m,(0,-.184,.519),.487,.193,'•  4  72','f7efdb',TEAL,'sign')
            for i in range(5):
                m.box((0,-.071,.696+i*.071),(1.134,.048,.039),PANEL)
            for side in (-1,1):
                m.box((side*.782,-.057,.794),(.344,.101,.263),SILVER)
                m.box((side*.782,-.115,.818),(.299,.027,.157),HEADLAMP if s>0 else SIGNAL_RED)
                m.box((side*.782,-.117,.688),(.302,.031,.069),('fea542',LIGHT))
                if s>0:
                    m.rod((side*.886,0,2.424),(side*1.183,-.312,2.449),.026,IRON)
                    m.box((side*1.174,-.338,2.181),(.166,.099,.368),IRON)
                    m.rod((side*.513,-.087,1.391),(side*.283,-.076,1.944),.016,IRON)
                    m.rod((side*.383,-.078,1.626),(side*.183,-.112,2.221),.018,IRON)
            if s>0:
                m.box((0,.516,1.411),(1.891,.414,.175),PANEL)
                m.loop((.503,.752,1.564),.202,.024,RUBBER,16,'z')
                m.post(.503,.747,.934,.633,.026,IRON)
                print_at(m,(0,-.074,1.167),.749,.18,'ワンマン',TEAL,CREAM,'sign')
    m.box((-.712,0,3.106),(2.716,1.673,.239),WHITE)
    for x in (-1.382,-.062):
        m.post(x,0,3.229,.047,.488,PANEL,13)
        m.loop((x,0,3.286),.435,.021,SILVER,16)
        for i in range(7):m.box((x+(i-3)*.105,0,3.289),(.034,.721,.034),SILVER)
    w.add('bus/'+str(k),m,'motion',8)


def car(w,k):
    m=Mesh()
    van=k in (4,5,6)
    flat=k in (2,3)
    color=('de6b4d','f1debe','f4ebd4','74a8a3','6d917e','e5e8e0','efebd9','416980','eac96c','b1ccd1')[k]
    body=ink(color,LIME)
    h=1.808 if van or flat else 1.589
    front=1.695
    boxRear=1.679 if van else 1.59
    narrow=1.219 if flat else 1.071 if not van else 1.414
    back=.261 if flat else -1.432 if not van else -1.558
    fw=.82
    loft(m,[(.199,1.656,.727,.172,PANEL),(.321,1.698,.804,.19,body),
            (.747,1.697,.821,.179,body),(.89,1.621,.814,.181,body),(.962,1.482,.801,.203,body)])
    if flat:
        m.box((-.779,0,.984),(1.727,1.391,.069),('797666',METAL))
        for s in (-1,1):
            m.box((-.79,.767*s,1.037),(1.71,.062,.273),body)
            m.box((-.79,.777*s,1.204),(1.748,.081,.057),body)
        m.box((-1.619,0,1.049),(.073,1.529,.312),body)
        for j in range(2):
            for i in range(2):
                m.box((-1.181+.779*i,(j-.5)*.694,1.238),(.716,.612,.437),TEAL if k==2 else 'd68c40')
                for q in range(3):m.box((-1.171+.779*i,(j-.5)*.694,1.059+q*.187),(.74,.638,.023),GOLD)
    for s in (-1,1):
        x1,x2=(1.542 if van else 1.359 if flat else 1.398),(-1.61 if not flat else .199)
        positions=[(x1,s*.721,.949),(narrow,s*.676,h-.056),(back,s*.681,h-.056),(x2,s*.747,.939)]
        m.face(positions if s>0 else positions[::-1],COACH_GLASS)
        for a,b in ((positions[0],positions[1]),(positions[2],positions[3])):
            m.beam(a,b,.087,.092,body)
        m.beam(positions[0],positions[3],.058,.069,body)
        if not flat:
            m.beam((.304,s*.727,.942),(.177,s*.683,h-.062),.086,.091,IRON)
            if van:m.beam((-.721,s*.735,.948),(-.709,s*.691,h-.062),.056,.083,body)
        for a in ((-.727,.469) if not flat else (.563,)):
            m.box((a,s*.827,.751),(.19,.033,.045),PANEL)
        m.beam((.998,s*.74,1.02),(1.044,s*.923,1.092),.059,.042,body)
        m.box((1.039,s*.924,1.102),(.167,.117,.113),body)
        m.box((1.678,s*.521,.659),(.076,.361,.196),HEADLAMP)
        m.box((-1.653,s*.609,.592),(.09,.211,.207),SIGNAL_RED)
        m.box((1.676,s*.53,.483),(.091,.311,.081),('ffae42',LIGHT))
        for x in (-1.117,1.127):
            m.loop((x,s*.822,.248),.323,.03,PANEL,18,'y')
        if k==6:
            m.box((.011,s*.832,.768),(3.169,.029,.119),RED)
            with m.at((-.616,s*.761,1.324),pi if s==1 else 0):
                print_at(m,(0,0,0),1.334,.264,'風待消防',RED,CREAM,'sign')
    for z,xx in ((1.,x1),(-1.,x2)):
        xt=narrow if z>0 else back
        m.face([(xx,-.733,.947),(xx,.733,.947),(xt,.68,h-.038),(xt,-.68,h-.038)],COACH_GLASS)
        m.box((z*1.662,0,.332),(.127,1.491,.118),SILVER)
        m.box((z*1.719,0,.397),(.042,.367,.175),'ffc448' if k<6 else ENAMEL)
        if z>0:
            for i in range(4):m.box((1.694,0,.521+i*.061),(.041,.617,.036),PANEL)
    with m.at(((narrow+back)/2,0,0)):
        L=(narrow-back)/2
        loft(m,[(h-.104,L+.057,.734,.126,body),(h-.019,L,.719,.146,body),(h+.037,L-.104,.637,.168,body)])
    m.box((.412,.439,1.125),(.177,.423,.508),IRON)
    m.ell((.656,-.417,1.249),(.114,.099,.139),'594040')
    if not flat:m.box((-.442,0,.995),(.763,1.173,.066),PANEL)
    if k==6:
        m.box((.396,0,1.967),(.417,1.277,.189),SIGNAL_RED)
        m.box((.396,0,1.975),(.471,.411,.214),ENAMEL)
    w.add('kei/'+str(k),m,'motion',7)


def turnaround(w,i,s,last):
    v=V[i]+(1.456 if i==0 else 0)
    az=yaw_at(s*413,v)+(pi if s<0 else 0)
    p=pt(s*413,v,Z[i])
    m=Mesh()
    R=4.289
    # Move the bulb clear of the last steep cross street on the east side.
    extra=4. if s>0 and i>=7 else 0.
    if extra:
        m.box((extra*.5,0,-.559),(extra+.01,5.731,1.158),ASPHALT,True)
        m.origin=(extra,0,0)
        m.local=True
    m.post(9.171,0,-1.47,1.492,8.367,ASPHALT,36)
    m.box((4.341,0,-.559),(8.813,5.731,1.158),ASPHALT,True)
    m.post(9.171,0,.019,.159,1.621,GRANITE,24)
    m.post(9.171,0,.173,.069,1.437,MOSS,24)
    m.block((9.17,0,.11),(2.369,2.35,.231))
    for j,(dx,dy) in enumerate(circle(36)):
        x,y=circle(36)[j-1]
        m.surface([(9.171,0,.022),(9.171+8.367*x,8.367*y,.022),(9.171+8.367*dx,8.367*dy,.022)],-1.47)
        if dx>-.77:
            m.beam((9.171+8.21*x,8.21*y,.094),(9.171+8.21*dx,8.21*dy,.094),.221,.167,GRANITE)
        if j%9==0 and dx>-.33:
            m.post(9.171+7.951*dx,7.951*dy,0,4.714,.081,TEAL)
            m.ell((9.171+7.951*dx,7.951*dy,4.792),(.212,.212,.278),LANTERN)
    tree(w,'somei',rotpt((9.171+extra,0,.218),az,p),rng(i,s),.813)
    w.put(f'terminal/{i}-{s}',m,'roads',bundle='paths',p=p,yaw=az)
    def widen(x):return lerp(1.365,R,.5-.5*cos(pi*x/9.171))
    points=([(x,widen(x)) for x in steps(0,9.171,.317)[:-1]]+
            [(9.171+R*cos(a),R*sin(a)) for a in steps(pi/2,-pi/2,.063)[:-1]]+
            [(x,-widen(x)) for x in steps(9.171,0,.317)])
    if extra:
        run=steps(0,extra,.317)[:-1]
        points=[(x,1.365) for x in run]+[(x+extra,y) for x,y in points]+[(x,-1.365) for x in reversed(run)]
    t,l=last[0],last[-1]
    for k in range(1,len(points)):
        d=dist(points[k],points[k-1])
        speed=2.734*clamp(sqrt(min(k,len(points)-k)*.072),.19,1.)
        t+=d/speed
        l+=d
        a=frame(points[k-1],points[min(len(points)-1,k+1)])
        yield [t,*rotpt((*points[k],.03),az,p),az+a,l]


def departures(w,town):
    electric(w)
    m=Mesh()
    m.box((0,0,1.957),(.678,.793,.206),TEAL)
    for s in (-1,1):
        with m.at((0,.401*s,1.958),pi if s>0 else 0):
            print_at(m,(0,0,0),.619,.192,'まちバス',ENAMEL,TEAL,'heavy',lit=True,mode='bare')
    w.add('bus/shuttle',m,'motion')
    tire(w,'bus/wheel',.386,.954)
    tire(w,'kei/wheel',.284,.76)
    for i in range(10):car(w,i)
    for j,(c,b,sign) in enumerate(((BUS_BLUE,'ca8a42','海 ０１  白砂海岸'),(('d8583e',LIME),MUSTARD,'丘 ０３  風待駅前'),
                                   (('357263',LIME),'d49b42','山 ０７  風守神社'))):
        coach(w,j,c,b,sign)
    for j,i in enumerate((0,3,7,5,9)):
        stops=sorted(u for row,u in town.stops if row==i and -390<u<390)
        v=1.456 if i==0 else 0
        # Measured signed lateral offset keeps opposing lanes clear at tight bends.
        def lane(u,s=1):
            return local(u,V[i]+v,0,s*1.365,Z[i]+.03)
        name='service-'+str(i)
        route=road_route(w,name,lane,[(-413,0)]+[(u,6.12) for u in stops]+[(413,0)],7.18 if i==0 else 5.71,1.08)
        way_back=road_route(w,'reverse',lambda u:lane(u,-1),[(413,0)]+[(u,3.17) for u in reversed(stops)]+[(-413,0)],6.183,1.247)
        w.routes.pop('reverse')
        for direction in (1,-1):
            for x in turnaround(w,i,direction,route[-1]):
                route.append(x)
            if direction>0:
                now=route[-1][0]
                last=route[-1][-1]
                for t,x,y,z,yaw,l in way_back[1:]:
                    route.append([t+now,x,y,z,yaw,last-l])
        w.routes[name]=norm_route(route)
        first=nearest_time(route,lane((-57,112,-43,-161,74)[j]))
        a=timeline(w,name,name,first,'road',.386 if j<3 else .284)
        if j<3:
            mount(w,a,'bus/'+str(j),layer='transit')
            for x in (-2.482,2.164):mount(w,a,'bus/wheel',(x,0,.386),joint='wheel',layer='transit')
        else:
            mount(w,a,'kei/4',layer='transit')
            for x in (-1.117,1.127):mount(w,a,'kei/wheel',(x,0,.284),joint='wheel',layer='transit')
            mount(w,a,'bus/shuttle',layer='transit')
        # The entire circuit (including both roundabouts) closes without a jump.
        # Equal departure spacing also prevents overtaking at bus stops.
        N=15 if i==0 else 11 if j<3 else 5
        for n in range(1,N):
            kind=(j*7+n*3)%10
            if kind==6:kind=0
            delta=a['offset']+route[-1][0]*n/N
            f=timeline(w,f'car-{i}-1-{n}',name,delta,'road',.284)
            mount(w,f,'kei/'+str(kind),layer='transit')
            for x in (-1.117,1.127):mount(w,f,'kei/wheel',(x,0,.284),joint='wheel',layer='transit')
    print('Coastal transport',len(w.actors),'scheduled vehicles',flush=True)


def parked(w,key,p,a):
    w.place('kei/'+str(key),p,a,1,'transport')
    for x in (-1.117,1.127):
        w.place('kei/wheel',rotpt((x,0,.284),a,p),a,1,'transport')


def garages(w,town):
    for field in w.precincts:
        kind=field['kind']
        turn=field['yaw']
        spots=dict(clinic=[(6,17.09,-5.28,-pi/2),(0,11.422,-5.29,pi/2),(8,21.982,-5.331,pi/2)],
                   fish=[(2,-20.111,-9.341,-.034),(3,23.611,-11.143,2.976)],
                   station=[(7,21.022,3.115,pi/2),(4,23.74,3.116,-pi/2)],
                   boatworks=[(2,-6,-13.34,.14)],nursery=[(5,18.701,-3.231,pi/2)],
                   onsen=[(9,20.232,-13.848,.043),(5,20.457,-11.396,.011)])
        for k,x,y,a in spots.get(kind,[]):
            parked(w,k,rotpt((x,y,.029),turn,field['center']),turn+a)
    for l in town.lots:
        if l.use=='home' and l.setback>=3.097 and l.width>10.817 and seed(l.id)%4==1:
            k=seed(l.id,'auto')%10
            if k==6:k=7
            parked(w,k,rotpt((l.width*.298,-l.setback+.931,.02),l.yaw,l.front),l.yaw+pi)

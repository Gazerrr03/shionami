"""The Kumoji aerial tramway, from the sea pier to the summit.

The stations share a platform kit. Each car has its own track rope. A common
haul line couples their travel, so exactly one is present at each end during a
dwell. The lower station is connected to the promenade by a public boardwalk.
"""
from math import dist
from functools import lru_cache

from plan import *
from motion import norm_route, mount, timeline

PIER=(400.,-80.,10.04)
RIDGE=(173.65,517.51,108.812)
ANGLE=frame(PIER,RIDGE)-pi/2
RUN=dist(PIER[:2],RIDGE[:2])
FALL=12.715
HAUL=4.432
TRACK=3.618
LOBBY=7.341
DWELL=9.833
SPEED=5.72
RAMP=5.87
TIME=RUN/SPEED+RAMP


def summit(x,y):
    return rotpt((x-RIDGE[0],y-RIDGE[1],0),-ANGLE-pi)[:2]


def clearing(x,y):
    # An open apron around the upper terminal and a trimmed strip for the
    # cable. Tree trunks and canopies are excluded independently.
    if y<387:return False
    x,y=summit(x,y)
    return -44<x<42 and -42<y<32 or abs(x)<16 and 0<y<112


def mount_height(x,y,z):
    if y<435:return z
    x,y=summit(x,y)
    outside=max(0,abs(x)-28,abs(y+9)-22)
    u=clamp(1.-outside/16.411)
    h=RIDGE[2]-1.756-.372*max(0.,y-4)
    return lerp(z,min(z,h),u*u*(3-2*u))


def lane(f,side):
    x,y,z=along(PIER,RIDGE,f)
    z-=4*FALL*f*(1-f)
    return rotpt((side*TRACK,0,0),ANGLE,(x,y,z))


def cable_height(f):
    return PIER[2]+(RIDGE[2]-PIER[2])*f-4*FALL*f*(1-f)+HAUL


def access():
    from port import sandbed
    start=(*sandbed(390,0)[:2],Z[0]+.013)
    end=rotpt((10.687,8.432,.008),ANGLE,PIER)
    # Spaced landings allow a person on the long pier to stop and look out.
    def height(f):
        return sum(clamp((f-a)/(b-a)) for a,b in ((.046,.305),(.35,.61),(.672,.934)))/3
    return [tuple(along(start,end,f)[:2])+(lerp(start[2],end[2],height(f)),)
            for f in (0.,.046,.305,.35,.61,.672,.934,1.)]


def survey(town):
    # The ropeway is deliberately absent from the five/ten minute service
    # calculation. Do not use an instantaneous transfer between its platforms.
    first=town.sites['sea-390'][0]
    for p in [*access(),rotpt((10.687,-5.382,0.),ANGLE,PIER),rotpt((.0,-5.382,0.),ANGLE,PIER)]:
        next_id=town.node(p)
        town.edge(first,next_id)
        first=next_id
    town.sites['shirasuna-ropeway']=[first,'cable','白砂桟橋駅']


def railings(m,p,q,colour,high=1.081):
    for f in steps(0,1,1.933/dist(p,q)):
        x,y,z=along(p,q,f)
        m.post(x,y,z,high,.038,colour,7)
        m.post(x,y,z,.074,.064,colour,7)
    for i in range(4):
        h=.272+i*(high-.272)/3
        m.rod(vadd(p,(0,0,h)),vadd(q,(0,0,h)),.041 if i==3 else .016,colour,7)
    width=dist(p,q)
    with m.at(along(p,q,.5),frame(p,q)):
        # A sequence of short collision panes rather than one tall box on ramps.
        for a,b in pairs(steps(-width*.5,width*.5,1.941)):
            h=(a+b)*.5*(q[2]-p[2])/width
            m.block(((a+b)*.5,0,h+.527),(b-a,.094,1.213))


def pier_walk(w):
    from port import ring_buoy, DECK, QUAY, TEAL, IRON, CREAM, GRANITE
    from atelier import print_at
    m=Mesh();d=Mesh()
    line=access()
    angle=frame(line[0],line[-1])
    def edge(p,k):return rotpt((0,k,0),angle,p)
    for i,(a,b) in enumerate(pairs(line)):
        m.slab([edge(a,-2.41),edge(b,-2.41),edge(b,2.41),edge(a,2.41)],.517,DECK,QUAY,True)
        n=ceil(dist(a,b)/.276)
        for j in range(n):
            p=along(a,b,(j+.5)/n)
            d.beam(edge(p,-2.249),edge(p,2.249),.018,.014,'8f7863')
        for side in (-1,1):
            railings(m,edge(a,2.352*side),edge(b,2.352*side),CREAM)
            m.beam(edge(a,2.35*side),edge(b,2.35*side),.132,.166,TEAL)
            parts=ceil(dist(a,b)/4.978)
            for j in range(parts):
                x,y,z=edge(along(a,b,j/parts),1.934*side)
                m.post(x,y,-1,z+.799,.266,GRANITE,10)
                m.post(x,y,.178,.317,.291,IRON,10)
        if i in (2,4,6):
            for side in (-1,1):
                x,y,z=edge(along(a,b,.49),2.172*side)
                m.post(x,y,z,3.688,.068,TEAL)
                m.post(x,y,z+3.398,.53,.212,('ffd797',LIGHT),9)
                m.post(x,y,z+3.933,.096,.26,TEAL,9,.059)
                w.light((x,y,z+3.722),'ffad69',166,.513)
                if side==1:
                    with d.at((x,y,z),angle):ring_buoy(d,0,-.146,.881,.358)
    with m.at(line[1],angle+pi/2):
        for s in (-1,1):
            m.post(2.01*s,0,0,3.91,.112,TEAL)
        m.box((0,0,3.606),(4.105,.248,1.042),TEAL)
        print_at(m,(0,-.139,3.606),4.017,.96,'雲路ロープウェイ',CREAM,TEAL,'sign','K U M O J I    R O P E W A Y',lit=True)
    w.put('lift/pier',m,'landmark','海上桟橋','summit',5)
    w.put('lift/pierwork',d,'craft','海上桟橋','summit')
    w.view('pier','白砂桟橋 · 海上长廊',along(line[2],line[3],.59),vadd(line[7],(0.,0.,3.656)))


def cabin(w,side,paint):
    from precinct import CREAM, TEAL, IRON, SILVER, BRASS, GLASS, LIGHT, ENAMEL, CEDAR, INDIGO, print_at
    m=Mesh()
    light=('ffda95',LIGHT)
    glass=('89cfe2',GLASS)
    m.box((0,0,-.129),(2.44,4.471,.238),IRON)
    m.box((0,0,.026),(2.471,4.425,.085),('927059',PLANK))
    m.box((0,0,2.371),(2.508,4.57,.151),CREAM)
    m.box((0,0,2.47),(2.573,4.599,.115),paint)
    for s in (-1,1):
        # Four tapered corners and a laminated waist rail.
        for e in (-1,1):
            m.post(1.205*e,2.194*s,.001,2.416,.082,paint,12)
            m.post(1.205*e,2.194*s,.638,.099,.088,ENAMEL,12)
            m.post(1.205*e,2.194*s,1.969,.256,.086,CREAM,12)
            m.rod((.866*e,1.128*s,2.508),(.0,.583*s,3.585),.085,IRON)
        with m.at((0,-2.211*s,0),0 if s==1 else pi):
            m.box((0,0,.338),(2.416,.102,.811),paint)
            m.box((0,0,.696),(2.422,.12,.093),ENAMEL)
            m.box((0,0,2.16),(2.413,.121,.315),CREAM)
            m.box((0,.178,.49),(2.219,.354,.117),CEDAR)
            m.box((0,.138,.422),(2.218,.206,.084),TEAL)
            for i in (-1,1):
                m.rod((1.079*i,.073,.158),(1.079*i,.073,2.293),.023,SILVER)
                m.ell((.991*i,-.071,.37),(.082,.056,.082),light,1)
            m.face([(-1.216,-.044,.741),(1.216,-.044,.741),(1.216,-.044,2.026),(-1.216,-.044,2.026)],glass)
            m.box((0,-.052,2.166),(1.202,.081,.248),INDIGO)
            print_at(m,(0,-.096,2.163),1.169,.214,'海  と  空' if side==1 else '風  と  花',CREAM,INDIGO,mode='bare',lit=True)
            m.loop((0,-.063,.366),.216,.022,CREAM,24,'y')
            print_at(m,(0,-.07,.363),.266,.256,'壱' if side==1 else '弐',CREAM,paint,'brush',mode='bare')
        with m.at((s*1.232,0,0),s*pi/2):
            m.box((0,0,.335),(4.379,.097,.834),paint)
            m.box((0,0,.697),(4.379,.121,.09),CREAM)
            m.box((0,0,2.163),(4.379,.099,.283),CREAM)
            for a,b in pairs([-2.206,-1.027,-.478,.478,1.027,2.206]):
                m.face([(a,-.03,.741),(b,-.03,.741),(b,-.03,2.039),(a,-.03,2.039)],glass)
                for x in (a,b):m.post(x,0,.044,2.311,.032,paint,7)
            for s1 in (-1,1):
                m.box((s1*1.443,.198,.438),(1.316,.388,.116),CEDAR)
                m.box((s1*1.443,.116,.177),(1.258,.211,.383),TEAL)
                m.rod((s1*.979,.101,.65),(s1*.979,.101,2.187),.024,BRASS)
                m.box((s1*1.397,-.061,.421),(1.47,.037,.249),paint)
                print_at(m,(s1*1.397,-.084,.42),1.441,.223,'風 待 索 道',CREAM,paint,mode='bare')
            m.rod((-2.21,.098,.917),(2.21,.098,.917),.026,CREAM)
        m.box((.56*s,0,2.281),(.147,3.113,.051),light)
    # Cable saddle and four bearing rollers on the C hanger.
    m.box((0,0,3.747),(.164,1.313,.99),IRON)
    pitch=.154
    for n in range(4):
        y=(n-1.5)*.421
        z=HAUL+pitch*y
        m.rod((-.167,y,z),(.167,y,z),.158,SILVER,12)
        for e in (-1,1):
            m.rod((.167*e,y,z),(.291*e,y,z),.081,paint,10)
    m.beam((0,-.915,4.061),(0,.915,4.34),.318,.258,IRON)
    key='lift/cabin-'+str(side)
    w.add(key,m,'summit',8)
    return key



def terminal(w,summit_station):
    from precinct import (clockface, ENAMEL, CREAM, TEAL, QUAY, DECK, RED, DARK,
                           IRON, BLACKWOOD, CEDAR, GRANITE, BRASS, STONEWALL, print_at)
    from civic import telescope
    from residents import civilian
    from plants import tree
    from seaside import park_table_local
    tag='summit' if summit_station else 'pier'
    name='風守山上駅' if summit_station else '白砂桟橋駅'
    subtitle='K A Z A M O R I    ・    S U M M I T' if summit_station else 'S H I R A S U N A    ・    P I E R'
    r=rng('terminal',tag)
    m=Mesh(); d=Mesh()
    o=RIDGE if summit_station else PIER
    angle=ANGLE+pi if summit_station else ANGLE
    def pos(x,y,z=0):return rotpt((x,y,z),angle,o)
    def guard(x,y,u,v,c=TEAL):
        railings(m,(x,y,.006),(u,v,.006),c)
    def platform(a,b,y,t,mat,thick=.582):
        m.box(((a+b)/2,(y+t)/2,-thick/2),(b-a,t-y,thick),QUAY,True,top=mat)
    half=23.1 if summit_station else 14.126
    rear=-23.697 if summit_station else -13.745
    fore=11.553 if summit_station else 8.531
    floor=('d7cbbd',TILE)
    platform(-half,half,rear,-2.787,floor)
    platform(-2.21,2.21,-2.787,fore,DECK)
    for s in (-1,1):
        platform(5.04 if s>0 else -half,half if s>0 else -5.04,-2.787,fore,DECK)
        guard(s*half,fore,s*half,rear)
        for x in (2.151,5.156):
            guard(s*x,-2.716,s*x,-.849)
            guard(s*x,.849,s*x,fore)
            m.box((s*x,.0,.027),(.097,1.722,.049),'efa82f')
        guard(s*2.22,-2.788,s*5.033,-2.788)
        for y in (-2.247,2.394,4.365):
            for x in (1.978,5.341):
                m.box((s*x,y,.377),(.266,.43,.738),IRON)
                for g in range(3):
                    m.box((s*x,y,.214+.169*g),(.273,.434,.063),'f2a63b')
        guard(s*5.041,fore,s*(7.968 if not summit_station and s>0 else half),fore)
        for y in (rear+.717,-4.753,3.767,fore-.601):
            for x in (half-.548,7.848):
                if summit_station:
                    m.post(x*s,y,-52.,51.64,.618,GRANITE,9)
                else:
                    m.post(x*s,y,-10.972,10.487,.536,GRANITE,10)
                    m.post(x*s,y,-1.847,1.373,.713,GRANITE,10)
            if abs(y-3.767)<.01:continue
            m.post(1.53*s,y,-52 if summit_station else -11,51.64 if summit_station else 10.58,.594,GRANITE)
            m.box((s*(half+5.352)/2,y,-.785),(half-5.138,.493,.755),TEAL)
    if not summit_station:guard(13.329,fore,half,fore)
    guard(-2.21,fore,2.21,fore)
    guard(-half,rear,half,rear)
    if summit_station:
        # Brace the long seaward bents. There is no fictitious solid island
        # inside the deck, and the skids do not intrude into either cabin bay.
        for side in (-1,1):
            xs=[side*value for value in (7.848,15.151,half-.548)]
            for front in (3.767,fore-.601):
                m.post(xs[1],front,-52.,51.64,.615,GRANITE,9)
                for x1,x2 in pairs(xs):
                    for h in (-2.02,-10.227,-18.421,-26.624,-34.827):
                        m.beam((x1,front,h),(x2,front,h),.377,.575,TEAL)
                        m.beam((x1,front,h-8.209),(x2,front,h),.278,.381,TEAL)
                        m.beam((x1,front,h),(x2,front,h-8.209),.278,.381,TEAL)
        # A belvedere built out on piles, with coin binoculars, a spring grove,
        # a tiny hilltop tea stand, and two ways to reach the panorama.
        for x in (-19.849,-16.614,-13.127,12.929,18.374):
            telescope(d,x,10.857,.01,1.085,pi+x*.032)
        for j in range(9):
            x=-18.43+j*4.635
            y=rear+2.341+sin(j)*.628
            m.post(x,y,0,.51,1.666,STONEWALL,14)
            m.post(x,y,.513,.037,1.59,('946446',DIRT),14)
            m.block((x,y,.25),(2.815,2.739,.543))
            tree(w,('pine','somei','sakura','lemon')[j%4],pos(x,y,.532),r,r.uniform(.772,1.231),tag)
            for i in range(5):
                dx=cos(i*tau/5)*1.177
                dy=sin(i*tau/5)*1.177
                w.place('bush/'+str(r.randrange(16)),pos(x+dx,y+dy,.559),angle,r.uniform(.817,1.189),'garden',tag)
        for side in (-1,1):
            for i in range(4):
                x=side*(10.477+i*3.365)
                w.place('prop/bench',pos(x,5.869,.012),angle+pi,1.291,'street',tag)
                if i%2:
                    w.place(civilian(w,'reader',i,'seated'),pos(x,5.866,.595),angle+pi,1.,'people',tag)
            for x in (10.68,14.939,19.608):
                with d.at((side*x,-7.793,.02)):
                    park_table_local(d,RED if x>12 else TEAL)
                m.block((side*x,-7.793,.52),(1.39,1.39,1.132))
        for i in (-1,1):
            w.place('prop/drink'+str(1+i),pos(i*6.939,-12.931),angle+pi,1,'street',tag)
        # A quiet tea counter, opening to the tables and the view.
        m.box((0,-15.731,1.738),(12.88,.219,3.466),('fff1cf',LIME),False)
        m.box((0,-14.331,3.394),(14.108,5.606,.222),('397b74',METAL))
        m.box((0,-12.913,.513),(12.677,.827,1.021),CEDAR,False)
        m.box((0,-12.893,1.046),(12.881,.963,.106),('d7b881',PLANK))
        for x in (-6.312,-3.148,0,3.148,6.312):
            m.post(x,-12.817,1.064,2.331,.076,BLACKWOOD)
            for j in range(3):
                k=x+.446*j
                d.post(k,-12.847,1.099,.142,.068,CREAM,12,.08)
                d.post(k,-12.847,1.236,.011,.069,'7c992e',12)
        with d.at((0,-11.693,2.763),pi):
            d.box((0,0,0),(5.417,.133,.942),TEAL)
            print_at(d,(0,-.074,0),5.372,.896,'雲の上の茶屋',CREAM,TEAL,'brush',sub='M A T C H A  ・  K A Z A M O R I')
        for i in (-1,1):
            w.place(civilian(w,'market',int(1+i)),pos(.983*i,-14.259,.021),angle+pi,1.,'people',tag)
            w.light(pos(3.39*i,-12.834,2.53),'ffbe72',97)
            for j in range(3):
                a=3.48*i+j*.922*i
                m.post(a,-11.362,.019,.557,.059,TEAL)
                m.post(a,-11.362,.545,.077,.216,CEDAR,14)
                m.block((a,-11.362,.241),(.386,.386,.575))
        w.view('ridge','風守山 · 海湾全景',pos(16.99,9.716,.067),pos(62,92.,-19.62))
        w.view('tea-deck','空中庭園 · 山顶茶歇',pos(-14.231,-13.177,.071),pos(7.66,8.876,3.497))
    else:
        for x in (-9.453,9.543):
            with d.at((x,-8.944,.032)):
                park_table_local(d,TEAL)
            m.block((x,-8.944,.427),(1.586,1.586,.918))
        w.view('deck','白砂桟橋 · 候车台',pos(-3.047,-8.927,.045),pos(1.011,1.734,2.788))
    for s in (-1,1):
        for y in (-6.61,-2.158,2.341,5.785):
            x=6.649*s
            m.post(x,y,0,5.978,.167,TEAL,10)
            m.post(x,y,0,.647,.337,GRANITE,10)
            m.post(x,y,.65,.075,.23,BRASS)
            m.block((x,y,1.21),(.428,.428,2.554))
            for g in (-1,1):
                m.beam((x,y,4.739),(x,y+g*1.154,5.923),.131,.106,ENAMEL)
            if y>5 or y<-6:
                d.post(x-s*.331,y,3.116,.427,.192,('ffab59',LIGHT))
                d.rod((x,y,3.551),(x-s*.331,y,3.551),.034,BRASS)
                w.light(pos(x-s*.421,y,3.211),'ffbc78',171,.46)
        m.box((6.649*s,-.527,5.926),(.294,13.543,.383),TEAL)
        m.slab([(0,-7.77,7.931),(0,6.587,7.931),(7.68*s,6.587,5.925),(7.68*s,-7.77,5.925)],.223,('368077',METAL),ENAMEL)
        for i in range(27):
            y=-7.706+i*.549
            d.beam((.0,y,7.914),(7.68*s,y,5.921),.061,.104,TEAL)
    for y in (-7.41,-2.037,2.288,6.207):
        m.box((0,y,5.806),(14.31,.221,.353),TEAL)
        for side in (-1,1):
            m.beam((.0,y,7.753),(6.926*side,y,5.811),.236,.299,TEAL)
            m.beam((.0,y,5.891),(3.524*side,y,6.758),.144,.132,CREAM)
    for side in (-1,1):
        with d.at((0,-7.638 if side==1 else 6.393,0),0 if side==1 else pi):
            d.box((0,0,5.727),(5.91,.278,1.249),TEAL)
            print_at(d,(0,-.15,5.727),5.869,1.196,name,ENAMEL,TEAL,'sign',subtitle,lit=True)
            clockface(d,0,-.057,6.957,.559,clock=(w,o,angle,tag))
        # Traction room on the rear, with two sheave housings and ticket windows.
        x=side*TRACK
        m.box((x,-3.531,2.976),(3.098,1.091,5.816),('e7ddc8',LIME),False)
        m.box((x,-3.561,4.299),(3.291,1.425,1.397),TEAL)
        m.box((x,-4.131,1.793),(2.423,.12,1.348),TEAL)
        d.box((x,-4.208,1.799),(2.238,.12,1.172),('f9dfa6',SCREEN))
        for k in range(5):d.box((x+.436*(k-2),-4.271,1.763),(.035,.047,1.254),TEAL)
        m.box((x,-4.195,1.149),(2.556,.448,.091),CEDAR,False)
        print_at(d,(x,-4.126,2.823),2.473,.476,'きっぷ 売 場' if side<0 else '案 内 所',CREAM,TEAL,lit=True)
        print_at(d,(x,-2.872,3.953),2.619,.546,'上 り' if not summit_station else '下 り',CREAM,TEAL,lit=True)
        w.place(civilian(w,'station',int(side+1)),pos(side*1.319,-1.896,.021),angle+.46*side,1.,'people',tag)
        for j in range(2):
            a=angle+r.uniform(-.73,.571)+pi
            w.place(civilian(w,'traveller',int((side+1)*2+j)),pos(side*(8.162+j*.766),r.uniform(-.918,1.317),.018),a,1,'people',tag)
        for y in (-9.197,fore-1.651):
            x=(half-.747)*side
            m.post(x,y,0,3.47,.077,TEAL)
            m.ell((x,y,3.522),(.258,.258,.336),('ffd297',LIGHT),1)
            w.light(pos(x,y,3.513),'ffb968',188)
    station='lift/'+tag+'/station'
    w.put(station,m,'landmark',tag,'summit',6,o,angle)
    w.put(station+'/trim',d,'craft',tag,'summit',5,o,angle)
    exit=pos(0,-.023,.008)
    w.precincts.append(dict(id='kazamori-ropeway' if summit_station else 'shirasuna-ropeway',
        kind='cable',name=name,center=rnd(o),front=rnd(pos(0,-5.352)),yaw=round(angle,6)))
    return dict(name=name,exit=rnd(exit),look=rnd(pos(0,-4.739,1.913)),yard=rnd(pos(0,-6.1,.021)))



def departures(w):
    from residents import civilian
    from streetlife import IRON, SILVER

    pier_walk(w)
    stops=[terminal(w,i) for i in (False,True)]
    m=Mesh()
    def rel(t):
        v=SPEED/RAMP
        if t<=RAMP:
            return max(0.,t)**2*v*.5/RUN
        if t>=TIME-RAMP:
            return 1-max(0.,TIME-t)**2*v*.5/RUN
        return (t-RAMP*.5)*SPEED/RUN
    cars=[]
    for side,tint in ((-1,'c04832'),(1,'318291')):
        name='ropeway-'+('sea' if side<0 else 'sky')
        def node(f):
            return lane(f if side==-1 else 1-f,side)
        for u,v in pairs(steps(-3.391/RUN,1+3.391/RUN,.012)):
            for x,z,d in ((0.,HAUL,.051),(.0,HAUL-.332,.028)):
                m.rod(vadd(lane(u,side),(x,0,z)),vadd(lane(v,side),(x,0,z)),d,IRON,6,caps=False)
        path=[]
        for j in (0,1):
            start=j*(DWELL+TIME)
            if j==0:path.append([0.,*node(0),ANGLE,.0])
            for t in steps(0.,TIME,.318):
                f=rel(t)
                path.append([start+DWELL+t,*node(1.-f if j else f),ANGLE,(j+f)*RUN])
        w.routes[name]=norm_route(path)
        car=timeline(w,name,name,0.,'cable')
        mount(w,car,cabin(w,side,tint),layer='tram')
        for j in range(3):
            a=(-1 if j%2 else 1)
            mount(w,car,civilian(w,'traveller',j+int(side+1),'seated'),
                  (-a*.989,(-1.676,-1.235,-.959)[j],.516),a*pi/2,.976,'','transit')
        cars.append(dict(id=name,fromIndex=int(side==1),colour=tint))
    w.put('lift/bearers',m,'backdrop','雲路','summit')
    w.rides.append(dict(id='kumoji',label='雲路ロープウェイ',length=round(RUN,3),
        duration=round(TIME,5),dwell=DWELL,stops=stops,cars=cars))
    print('Kumoji',round(RUN,1),'m',round(TIME,2),'s, vertical gain',round(RIDGE[2]-PIER[2],1),flush=True)

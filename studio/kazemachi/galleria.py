"""銀座・潮風アーケード. The five pitches of a covered shopping street.

The columns sleeve the district's original flag posts. The skew of each
elliptic hoop and the spacing between them follow the warped centreline.
No footings in the lane. End vents, ridge glass, rain channels, brackets and
store fascias are separate from the bolt-together frame.
"""
from ribbons import *
from cliff import offset
from math import dist

BENTS=(-139.611,-130.21,-120.437,-110.724,-101.138)
WEST=-142.786
EAST=-96.277
W=3.782
SILL=5.731
RISE=2.643
MID=-119.616
ORIGIN=road(1,MID)
PETROL=('24625f',METAL)
SHADOW=('163e46',METAL)
MINT=('90c3b4',METAL)
PORCELAIN=('ebddbc',LIME)
SHELL=('fff3d5',BRUSH)
POLISHED=('deae5e',METAL)
FIRE=('b6452f',BRUSH)
NIGHT=('244263',BRUSH)
STRIP=('fff0af',LIGHT)
MOSS_GLASS=('92d3c9',CRYSTAL)
MILK=('e3f3f5',CRYSTAL)
HONEY=('ffc473',CRYSTAL)
SKY=('80c9dc',CRYSTAL)
GLAZE=('438786','396b7e','274969','72a5a4','72bbba','92c2b1')
RIBS=(-1.,-.918,-.804,-.649,-.496,-.324,-.184,0.,.184,.324,.496,.649,.804,.918,1.)


def p(u,x,z=0.):
    return vsub(road(1,u,-x,z),ORIGIN)


def camber(u,t,bias=0.):
    a=t*pi*.5
    return p(u,sin(a)*W,SILL+cos(a)*RISE+bias)


def bearing(u):
    center=p(u,0)
    south=p(u,W)
    return frame(center,south),dist(center,south)/W


def brass(m,pivot,r=.052):
    m.ell(pivot,(r,r,r),POLISHED,1)


def glass(m,ring,c):
    m.face(ring,c)


def border(m,u,right,c):
    """Riveted iron haunch following the measured offset of the column."""
    base=p(u,W*right,0)
    ang,k=bearing(u)
    with m.at(base,ang+(pi if right>0 else 0)):
        # Positive local x always points into the hall.
        for h,d,L in ((3.147,.371,.069),(3.24,.239,.123),(4.217,.361,.073),
                      (4.412,.319,.335),(4.602,.382,.074),(5.49,.331,.379),(5.72,.433,.157)):
            m.box((0,0,h),(d,d,L),POLISHED if d>.35 else c)
        a=(0.,0.,4.54)
        curve=[(x*k,0.,4.54+z) for x,z in ((0.,0.),(.223,.475),(.614,.928),
                (1.167,1.223),(1.735,1.468),(2.273,1.84))]
        for x,y in pairs(curve):
            m.beam(x,y,.111,.112,c)
        m.beam((0,0,5.524),(2.138*k,0,6.271),.144,.117,SHADOW)
        for q in (0.,pi):
            with m.at((0,0,0),q):
                sign=1 if not q else -1
                m.rod((.373*k*sign,-.089,5.333),(.373*k*sign,-.089,5.662),.041,POLISHED,6)
                for j in range(4):
                    m.rod((j*.072,-.208,4.597),(j*.072,-.232,4.597),.019,POLISHED,6)
                for x,z,a in ((.361,5.383,.19),(.647,5.628,.119),(.948,5.758,.091)):
                    m.loop((k*x*sign,-.068,z),a,.021,POLISHED,16,'y')
                for x,z in ((.372,5.373),(.643,5.627),(.948,5.746)):
                    brass(m,(x*k*sign,-.067,z),.035)
                # One traditional droplet on each face of the bracket.
                m.rod((.831*k*sign,-.102,5.481),(.831*k*sign,-.102,5.141),.009,POLISHED,5)
                m.ell((.831*k*sign,-.102,5.108),(.048,.048,.109),STRIP,1)
        # Rain leader with bronze clips, kept on the outside of the post.
        m.post(-.154,.082,.065,5.61,.044,SHADOW,8)
        for z in (.27,1.82,3.65,5.156):
            m.post(-.154,.082,z,.055,.053,POLISHED,8)
            m.beam((-.154,.082,z+.026),(0,.082,z+.026),.035,.069,c)


def hoop(m,f,u,principal):
    for t,s in pairs(RIBS):
        a,b=camber(u,t),camber(u,s)
        m.beam(a,b,.144 if principal else .061,.187 if principal else .08,PETROL if principal else MINT)
        if principal:
            m.beam(camber(u,t,-.267),camber(u,s,-.267),.083,.069,SHADOW)
            m.rod(camber(u,t,-.254),camber(u,s,-.071),.023,POLISHED,5)
            m.beam(camber(u,t,-.054),camber(u,t,-.279),.049,.064,PETROL)
            brass(f,camber(u,t,-.28),.064)
    if not principal:return
    for side in (-1,1):
        m.beam(p(u,side*W,5.449),p(u,side*.145,6.454),.092,.094,PETROL)
        m.rod(p(u,side*2.164,5.854),p(u,side*.085,8.237),.024,MINT,5)
        m.rod(p(u,side*2.67,5.762),p(u,side*1.662,7.869),.02,MINT,5)
    m.post(*p(u,0,6.203),2.095,.087,PETROL,10)
    for side in (-.146,.146):
        m.post(*p(u,side,6.32),1.88,.023,POLISHED,6)
    m.ell(p(u,0,6.133),(.226,.226,.273),POLISHED,1)
    m.ell(p(u,0,5.872),(.13,.13,.211),STRIP,1)


def pavilion(w,world):
    m=Mesh(); roof=Mesh();d=Mesh()
    limits=[WEST,*BENTS,EAST]
    joints=[]
    # Slip lap, then a narrow yellow pane at every principal transom.
    for k,(start,end) in enumerate(pairs(limits)):
        stations=steps(start,end,1.96)
        joints.extend(stations[:-1])
        for j,(u,v) in enumerate(pairs(stations)):
            for i,(s,t) in enumerate(pairs(RIBS)):
                color=SKY if i in (2,11) else MOSS_GLASS if i in (3,10) else MILK
                if j==0 and i in (2,3,10,11):color=HONEY
                if i not in (0,13):
                    # Lower open ventilator runs on either side of the roof.
                    glass(roof,[camber(u,s),camber(u,t),camber(v,t),camber(v,s)],color)
            for s in RIBS:
                m.beam(camber(u,s),camber(v,s),.057,.11,PETROL if abs(s)>.8 else PORCELAIN)
            for sign in (-1,1):
                m.beam(p(u,sign*W,5.457),p(v,sign*W,5.457),.177,.289,PETROL)
                m.beam(p(u,sign*W,5.713),p(v,sign*W,5.713),.253,.161,SHADOW)
                m.beam(p(u,sign*(W-.073),5.299),p(v,sign*(W-.073),5.299),.101,.061,POLISHED)
                m.beam(p(u,sign*(W+.071),6.344),p(v,sign*(W+.071),6.344),.247,.146,SHADOW)
                for side in (-1,1):
                    m.beam(p(u,sign*(W+.075+.107*side),6.42),p(v,sign*(W+.075+.107*side),6.42),.036,.125,PETROL)
                if j%2==0:
                    m.rod(p(u,sign*W,5.514),p(v,sign*W,6.347),.026,MINT,5)
                else:
                    m.rod(p(v,sign*W,5.514),p(u,sign*W,6.347),.026,MINT,5)
                a,b=lerp(u,v,.106),lerp(u,v,.883)
                m.beam(p(a,sign*(W-.158),5.408),p(b,sign*(W-.158),5.408),.061,.053,STRIP)
    for u in joints+[EAST]:
        hoop(m,d,u,u in limits)
    for n,u in enumerate(BENTS):
        for side in (-1,1):
            base=p(u,W*side,.049)
            m.post(*base,5.64,.133,PETROL,10)
            m.post(*base,.477,.184,SHADOW,10)
            m.post(*offset(base,z=.456),.033,.184,POLISHED,10)
            border(m,u,side,PETROL)
            # Pair of shades on a slim vertical strip. A warm edge is visible
            # through the shop curtains when all the shutters are up.
            q=p(u,(W-.186)*side,2.619)
            m.post(*q,.456,.077,STRIP,9)
            for h in (-.012,.482):
                m.post(*offset(q,z=h),.024,.087,POLISHED,9)
            if n%2==0:
                w.light(road(1,u,-side*(W-.8),3.647),'ffb764',81,.47)
    for u in (WEST,EAST):
        fan(m,d,roof,u,world)
    w.put('shioji/frame',m,'covers',bundle='arcades',ao=6,p=ORIGIN)
    w.put('shioji/rivets',d,'covers',bundle='arcades',p=ORIGIN)
    w.put('shioji/roof',roof,'covers',bundle='arcades',p=ORIGIN)


def fan(m,d,g,u,world):
    """Stained sunrise fanlight facing each end of the street."""
    from shiomi import plant
    ang,k=bearing(u)
    with m.at(p(u,0,SILL),ang),d.at(p(u,0,SILL),ang),g.at(p(u,0,SILL),ang):
        m.box((0,0,0),(2*k*W,.17,.167),PETROL)
        m.box((0,0,-.137),(2*k*W,.095,.091),POLISHED)
        def loc(t,r,bias=0):
            a=t*pi/2
            return W*k*sin(a)*r,bias,RISE*cos(a)*r
        for t,s in pairs(steps(-1.,1.,.07145)):
            middle=loc(t,.677)
            ring=(.0,.282,.394,.663,.719,.895,1.)
            for i,(a,b) in enumerate(pairs(ring)):
                color=(HONEY,MILK,SKY if round(14*t)%2==0 else MOSS_GLASS,
                       HONEY,MILK,MOSS_GLASS)[i]
                if i==0:
                    glass(g,[loc(0.,0.),loc(s,b),loc(t,b)],color)
                else:
                    glass(g,[loc(t,a),loc(s,a),loc(s,b),loc(t,b)],color)
                m.rod(loc(t,b),loc(s,b),.024 if i!=3 else .044,PETROL,6)
            d.rod(loc(t,.294),loc(t,.997),.021,PETROL,6)
            brass(d,loc(t,.69,.03),.034)
        # The clock is readable from the entry and inside, on both faces.
        m.rod((0,-.147,.076),(0,.147,.076),.687,PETROL,32)
        for side in (1,-1):
            with d.at((0,-.146*side,.076),pi if side<0 else 0):
                d.rod((0,0,0),(0,-.018,0),.603,('fff8de',LIGHT),36)
                d.loop((0,-.014,0),.649,.038,POLISHED,42,'y')
                for i in range(60):
                    a=tau*i/60
                    j=(i%5)==0
                    r=.448 if j else .527
                    d.rod((r*sin(a),-.024,r*cos(a)),(.568*sin(a),-.024,.568*cos(a)),.022 if j else .009,SHADOW,5)
                brass(d,(0,-.172,0),.047)
                d.rod((0.,-.026,0.),(0.,-.17,0.),.022,POLISHED,9)
                for j in range(3):
                    key='clock-'+str(j)
                    place=vadd(ORIGIN,d.pt((0.,-.058-j*.048,0.)))
                    plant(world,key,place,d.yaw,.598,'covers',actor=key)


def build(w,world,streets,navigation):
    from tanzaku import matsuri
    from shotengai import rent
    from machipiano import install
    rent(w,world)
    install(w,world)
    pavilion(w,world)
    matsuri(w)
    tilework(w)
    w.view('tanabata','風待銀座 · 七夕通り',road(1,-143.106,-.077,.011),road(1,-128.501,.073,2.88))
    w.view('tokei','風待銀座 · 东口时计',road(1,-92.181,-.52,.017),road(1,-99.016,0.,3.766))


def tilework(w):
    m=Mesh()
    r=rng('青い波')
    # Wave mosaic on either side of the car-free pavement. Stone joints
    # follow the same curve as the roadside drains and the shop foundations.
    for side in (-1,1):
        for a,b in pairs(steps(-143.115,-96.132,.307)):
            for u,v,c in ((1.897,1.964,PETROL),(1.967,2.091,PORCELAIN),
                          (2.094,2.186,ink(r.choice(GLAZE),TILE)),(2.189,2.22,SHADOW),
                          (2.231,2.294,PORCELAIN),(2.296,2.586,ink(r.choice(GLAZE),ROCK)),
                          (2.596,2.688,PORCELAIN),(2.692,2.726,SHADOW),(2.738,2.824,POLISHED)):
                m.face([p(x,side*y,.009) for x,y in ((a,u),(b-.004,u),(b-.004,v),(a,v))],c)
        for i,(a,b) in enumerate(pairs(steps(-143.073,-96.273,.539))):
            with m.at(p((a+b)/2,side*2.436,.011),yaw_at(a,V[1])):
                for x in (-.051,.09):
                    for rad in (.049,.082,.112):
                        for j in range(6):
                            t0,t1=pi*j/6,pi*(j+1)/6
                            mat=PORCELAIN if i%2 else ('d8ede4',ROCK)
                            m.face([(x+L*cos(t),side*(L*sin(t)-.081),.006) for t,L in (
                                (t0,rad),(t1,rad),(t1,rad+.014),(t0,rad+.014))],mat)
    for j,u in enumerate(BENTS):
        with m.at(p(u,0,.012),yaw_at(u,V[1])):
            color=ink(GLAZE[j%len(GLAZE)],ROCK)
            # Round inlay, gilt swell, white plover and numerals of a compass.
            m.post(0,0,-.009,.009,1.017,SHADOW,48)
            for i in range(32):
                a=tau*i/32
                b=tau*(i+.978)/32
                mat=ink(r.choice(GLAZE),ROCK)
                m.face([(radius*cos(t),radius*sin(t),.003) for t,radius in
                        ((a,.702),(a,.997),(b,.997),(b,.702))],mat if i%4 else PORCELAIN)
                with m.at((0,0,.009),a):
                    if i%4:
                        m.face([(.811,-.026,0.),(.91,0.,0.),(.811,.026,0.)],PORCELAIN)
                    else:
                        m.face([(.596,0.,0.),(.878,-.067,0.),(.967,0.,0.),(.878,.067,0.)],SHADOW)
            m.post(0,0,-.005,.01,.686,color,32)
            for d in (.995,.691,.558):m.loop((0,0,.004),d,.013,POLISHED,40)
            for k in range(3):
                path=[(x,.07+.064*k+.028*sin(21*x),.012) for x in steps(-.324,.324,.029)]
                m.line(path,.018,MINT,4)
            for sign in (-1,1):
                curve=[(.0,-.04,.014),(.092,-.184,.014),(.274,-.273,.014),(.412,-.284,.014),(.269,-.23,.014),(.123,-.146,.014)]
                for z in ((0,1,5),(1,4,5),(4,1,2),(2,3,4)):
                    m.face([(curve[i][0]*sign,curve[i][1],.014) for i in z],SHELL)
    w.put('shioji/paving',m,'detail',bundle='arcades',p=ORIGIN)

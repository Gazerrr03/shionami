"""At the foot of the small arched bridge, a resonant bowl made from a clay jar."""
from shiomi import MIDDLE,plant,tree_in
from nokiba import *
from motion import timeline,mount
from strait import Wharf
from aquatic import orbit
from plants import bloom,FLOWERS,HYDRANGEA,GREEN
from saka_yard import fish_coat

ID='site-shiomi-suikin'
CENTER=(-588.431,30.933,MIDDLE)
ARCH=-.831
CX=.514
STONE_GRAY=('8b867e',ROCK)
PEBBLE='517e72 587887 668873 7c9884 907c70 7c7571 5c7d72 598678 786b6c'.split()
REDLACQUER=('b44232',PLANK)


def pt(x,y,z=0.):return vadd(CENTER,(x,y,z))


def toroi(m,p,s=1.):
    with m.at(p):
        m.post(0.,0.,-.112,.311*s,.312*s,STONE_GRAY,8,.236*s)
        m.post(0.,0.,.142*s,.612*s,.141*s,STONE_GRAY,8,.113*s)
        m.post(0.,0.,.723*s,.148*s,.211*s,STONE_GRAY,8,.386*s)
        m.post(0.,0.,.861*s,.067*s,.398*s,INK,8,.375*s)
        m.post(0.,0.,.922*s,.393*s,.215*s,('ffb463',LIGHT),8)
        for x,y in circle(6,pi/6):m.post(x*.211*s,y*.211*s,.914*s,.444*s,.036*s,STONE_GRAY,6)
        m.post(0.,0.,1.321*s,.086*s,.265*s,STONE_GRAY,8,.416*s)
        m.post(0.,0.,1.397*s,.218*s,.48*s,BASALT,8,.163*s)
        m.post(0.,0.,1.611*s,.073*s,.147*s,STONE_GRAY,8,.079*s)
        m.ell((0,0,1.742*s),(.067*s,.067*s,.132*s),GILT,1)
        m.block((0.,0.,.621*s),(.477*s,.477*s,1.313*s))


def bridge(m):
    nodes=[]
    with m.at((CX,ARCH,0)):
        def level(x):return .107+.589*(1.-(x/2.084)**2)
        spans=steps(-2.084,2.084,.163)
        for i,(u,v) in enumerate(pairs(spans)):
            z,t=level(u),level(v)
            a,b=(u,-.813,z),(v,-.813,t)
            ring=[a,b,(v,.813,t),(u,.813,z)]
            m.slab(ring,.087,shade(TEAK,1.+.041*cos(i*1.37)),SUGI,True)
            m.beam(a,ring[-1],.009,.018,OLD)
            if i%3==0:nodes.append([CX+u,ARCH,z])
            for f in (-1.,1.):
                y=f*.77
                m.beam((u,y,z-.077),(v,y,t-.077),.123,.31,REDLACQUER)
                for h,w,mat in ((.106,.081,REDLACQUER),(.466,.044,SUGI),(.791,.068,REDLACQUER),(.846,.086,INK)):
                    m.beam((u,y,z+h),(v,y,t+h),w,w,mat)
                m.block(((u+v)*.5,y,z+.339),(.162,.092,.994))
                for x in (u,v):
                    if x==v and v!=spans[-1]:continue
                    if not i%5 or x in (spans[0],spans[-1]):
                        m.post(x,y,level(x),.998,.054,REDLACQUER,8)
                        m.post(x,y,level(x)+.943,.057,.062,GILT,8)
                        m.ell((x,y,level(x)+1.038),(.066,.066,.078),COAL,1)
                    elif i%2:
                        m.box((x,y,z+.472),(.044,.042,.661),REDLACQUER)
        nodes.append([CX+2.084,ARCH,level(2.084)])
    return nodes


def inlet(m,d,water):
    """One converging trickle and a stone-built water harp beside a bed of gravel."""
    R=rng('琴の庭')
    x,y=-.749,4.981
    with m.at((x,y,0)),d.at((x,y,0)),water.at((x,y,0)):
        m.post(0,0,-.107,.876,.536,BASALT,17,.569)
        m.post(0,0,.694,.12,.583,STONE_GRAY,23,.539)
        m.post(0,0,.82,.009,.465,('5d876e',TILE),28)
        m.block((0,0,.45),(1.068,1.113,.882))
        m.loop((0,0,.821),.536,.064,STONE_GRAY,24)
        water.face([(.49*u,.49*v,.848) for u,v in circle(29)],('6ebdad',WATER))
        # Vertical bamboo stem and a split tube held by a cord lashing.
        for xx in (-.144,.148):
            m.post(xx,.817,.014,1.748,.072,BAMBOO,9)
            for z in (.113,.408,.693,1.016,1.335,1.659):d.post(xx,.817,z,.022,.078,('726137',PLANK),10)
        m.rod((0,1.123,1.59),(0,.013,1.324),.084,HINOKI,12)
        m.rod((0,.038,1.33),(0,.007,1.323),.063,INK,12)
        for i in range(9):
            d.rod((-.212,.792,1.434+i*.025),(.213,.792,1.372+i*.039),.01,ROPE,6)
        for k in (-1.,1.):d.rod((k*.143,.729,1.573),(-k*.143,.726,1.341),.016,ROPE,6)
        def flow(v):return 0.,.003-.196*v,1.313-.474*v*v
        for a,b in pairs(steps(0,1,.091)):
            d.rod(flow(a),flow(b),.018,('a3e8ee',CRYSTAL),6,.017)
        for k in (1,2,3):d.loop((0,-.178,.857),k*.088,.004,'d3f2db',13)
        for i in range(121):
            a=tau*R.random()
            k=R.uniform(.596,1.055)
            dim=R.uniform(.023,.139)
            d.ell((cos(a)*k,sin(a)*k,.045),(dim,.076,dim*.672),ink(R.choice(PEBBLE),ROCK),0,.17,R)
        with d.at((-.707,-.189,0),-.478):
            d.post(0,.091,.019,.586,.033,HINOKI,7)
            d.box((0,0,.473),(.414,.048,.215),HINOKI)
            print_at(d,(0,-.027,.473),.402,.189,'水琴窟',DARK,'f2deac','brush',sub='耳をすませて',mode='bare')
        for k in (-1,1):
            d.rod((-.421,.073+k*.037,.899),(-.943,-.819+k*.039,.303),.031,BAMBOO,7)
        d.rod((-.925,-.828,.328),(-.976,-.907,.318),.051,BAMBOO,7)
        d.rod((-.968,-.901,.319),(-.978,-.909,.318),.039,DARK,7)
        d.line([(-.301,-.396,.878),(.459,-.309,.892),(.648,-.227,.864)],.013,HINOKI)
        d.post(-.322,-.396,.862,.097,.088,HINOKI,13)
        d.post(-.322,-.396,.956,.004,.072,'88603b',13)
    # Weathered stems under the stone lantern. Leave the north return path open.
    for k in range(38):
        u=R.uniform(-3.779,2.897)
        v=R.uniform(5.977,6.353)
        h=R.uniform(1.347,1.846)
        tone=ink(R.choice(('c4bf7a','878963','d4ab63','9e8249','899451')),PLANK)
        d.post(u,v,-.05,h,.047,tone,8)
        for j in range(5):d.post(u,v,.281*j+.119,.013,.052,OLD)
    for z in (.508,1.075,1.346):
        m.rod((-3.91,5.91,z),(3.142,5.91,z),.062,TEAK)
    return pt(x,y,.978)


def pond(m,d,water,w,world):
    r=rng('池畔')
    center=CX,-.323,.323
    ring=[]
    for i,(x,y) in enumerate(circle(66)):
        u=CX+1.671*x*(.944+.062*cos(3.68*y))+y**3*.188
        v=-.323+3.842*y
        ring.append((u,v,.326))
    for i,p in enumerate(ring):
        a=ring[i-1]
        water.face([center,a,p],('53afac',WATER))
        m.face([offset(center,z=-.281),offset(a,z=-.281),offset(p,z=-.281)],('467b76',ROCK))
        m.face([a,p,offset(p,z=-.331),offset(a,z=-.331)],STONE_GRAY)
        m.surface([offset(q,z=-.143) for q in (center,a,p)],-.07,0)
        if abs(p[1]-ARCH)<.868:continue
        z=r.uniform(.209,.338)
        m.ell(offset(p,z=-.091),(.244,.313,z),ink(r.choice(LAVA),ROCK),1,.211,r)
        if r.random()>.49:
            d.ell(offset(p,z=z*.55),(.161,.168,z*.478),ink(r.choice(GREEN),LEAF),1,.26,r)
        if i%2:continue
        x,y,h=along(p,center,r.uniform(.102,.338))
        for j in range(3):
            x+=r.uniform(-.169,.156)
            y+=r.uniform(-.16,.16)
            q=r.uniform(.084,.167)
            c=ink(r.choice(GREEN),LEAF)
            for v,b in pairs(steps(-2.34,3.496,.423)):
                d.face([(x,y,.331),(x+cos(v)*q,y+sin(v)*q,.341),(x+cos(b)*q,y+sin(b)*q,.341)],c)
            if j==0:
                bloom(d,(x,y,.361),.079,r.choice(('fff6cf','fa8587','ffeee9')),r,8)
                bloom(d,(x,y,.388),.057,'ffe7d8',r,6)
    for j in range(354):
        x,y=r.uniform(-1.437,1.418),r.uniform(-3.61,3.61)
        if (x/1.37)**2+(y/3.406)**2>1.:continue
        d.ell((CX+x,-.323+y,.057),(.133,.094,.066),ink(r.choice(PEBBLE),ROCK),0,.216,r)
    t=Wharf(w,ID,pt(CX,-.323),pi/2)
    for k in range(4):w.add('suikin/koi'+str(k),fish_coat(k),'arcades',4)
    for j in range(9):
        key='suikin-nishiki-'+str(j)
        period=orbit(t,key,(0.,0.,.186+.021*(j%3)),2.339+j*.072,.886+.037*j,.017,.261+j*.017,j*.733,1 if j%3 else -1)
        fish=timeline(w,key,key,period*(j+.262)/9,'swim')
        mount(w,fish,'suikin/koi'+str(j%4),s=r.uniform(1.34,2.02),layer='props',zone=ID)


def build(w,world):
    m,d,water=Mesh(),Mesh(),Mesh()
    isles=Mesh()
    steps=bridge(m)
    pond(m,d,water,w,world)
    world['shiomi']['resonator']=rnd(inlet(m,d,water))
    # The bronze-capped rail and granite lantern lead the eye across the water.
    for x,y,s in ((-1.855,-2.068,1.044),(2.149,.458,.847),(1.736,5.393,1.123),(-2.174,4.844,.749)):
        toroi(m,(x,y,.041),s)
        w.light(pt(x,y,1.094*s),'ffae48',77,.36)
    r=rng('庭')
    # Moss at the cliff, a small bank of irises, and a loose belt of wisteria.
    for i,(x,y,width,h) in enumerate(((.443,-5.39,2.38,1.221),(-3.937,3.452,.742,1.12),
            (-3.916,-2.796,.652,.956),(-4.318,-5.118,.497,.638),
            (-3.227,5.525,1.473,.732),(2.472,5.706,1.192,.623))):
        isles.ell((x,y,-.035),(width,h,r.uniform(.32,.469)),('678244',GRASS),2,.085,r)
        for k in range(9):
            u,v=r.uniform(-.813,.813)*width,r.uniform(-.633,.633)*h
            c=ink(r.choice(LAVA),ROCK)
            isles.ell((x+u,y+v,.121),(.317,.219,r.uniform(.134,.381)),c,1,.216,r)
            if k%2:plant(world,'bush/'+str(r.randrange(16)),pt(x+u,y+v,.234),r.random()*tau,r.uniform(.537,1.173),'garden',ID)
        for k in range(24):
            a=r.random()*tau
            q=(x+width*.91*cos(a),y+h*.91*sin(a),.156)
            bend=r.uniform(.11,.3)
            for j in range(5):
                spin=r.random()*tau
                petal(d,q,bend,.081,spin,r.uniform(.144,1.21),r.choice(GREEN))
            v=(q[0],q[1],q[2]+bend*1.33)
            d.rod(q,v,.005,r.choice(GREEN),4)
            bloom(d,v,.053,r.choice(HYDRANGEA if i%2 else FLOWERS),r)
    for j,(kind,x,y,size) in enumerate((('maple',-.871,-5.588,.78),('pine',-3.543,5.636,1.034),
                                         ('lemon',2.72,5.993,.74),('somei',-4.507,-5.76,.331))):
        tree_in(world,kind,pt(x,y,.101),size,j*2.637,2.37 if kind=='somei' else 1.084,ID)
    for x,y in ((-4.039,.019),(-3.998,-1.901)):
        plant(world,'prop/bench',pt(x,y,.009),pi/2,.781,'street',ID)
    for key,part,layer,ao in (('garden',m,'street',6),('islets',isles,'craft',6),
                               ('pebbles',d,'props',4),('pool-surface',water,'street',False)):
        w.put('suikin/'+key,part,layer,ID,'arcades',ao,CENTER)
    w.view('mizuniwa','潮見庭 · 水琴窟',pt(2.834,3.523,.012),pt(-.742,-2.174,1.131))
    return [[-2.591,ARCH,.0],*steps,[2.974,ARCH,.0],[3.049,1.343,0.],[2.671,3.13,0.],
            [1.828,3.837,0.],[.485,4.227,0.],[-.528,3.974,0.]]

"""白砂 ・ Shirasuna. The summer promenade at the east end of the line.

All heights refer to the same nine seafront steps as the permanent beach.
A public landing splits into a row of stalls, a raised drum platform and a
quiet deck. The continuous centre lane stays open to the train and the sea.
"""
from port import *
from shiomi import plant, walk_nodes, precinct

X=round(sandbed(322,0)[0],4)
Z0=1.252
P=(X,0.,Z0)
STAGE=(5.221,-25.948)
FRONT='site-hama-matsuri'
STEPS='site-hama-yagura'
WAVE='site-hama-hanabi'
PALE_WOOD=('e7b879',PLANK)
OIL=('83502e',PLANK)
TAR=('524038',PLANK)
LACQUER=('953632',BRUSH)
CINNABAR='e64831'
EGG='fff0cc'
AI='25374d'
WHITE_LIGHT=('ffdc8c',LIGHT)
RED_LIGHT=('db3f25',LIGHT)
JETTY=('af7251',PLANK)


def at(x,y,z=0.):return X+x,y,Z0+z


def pitch(w,raw,nav):
    """Replace the distant beach dressing in this edition only.

    Each pair of chairs now shares a local pivot with its umbrella. The
    crowns, feet and rescue vehicle corridor have disjoint footprints.
    """
    # The cinema version groups the chairs into the beach mesh. Remove
    # that group and its colliders before laying the separately posed sets.
    k='shore/parasol'
    def replaced(rec):return rec[0]==k or rec[0].startswith('parasol/')
    old=[rec for rec in raw['instances'] if replaced(rec)]
    raw['instances'][:]=[v for v in raw['instances'] if not replaced(v)]
    stats=raw['stats']
    stats['triangles']-=sum(raw['meshes'][rec[0]][3] for rec in old)
    stats['instances']-=len(old)
    stats['parts']-=1
    stats['unique_triangles']-=raw['meshes'].pop(k)[3]
    nav.pop(k)
    d=Mesh()
    beach_details(d,rng('夏の波打ち際'))
    x,y,z=sandbed(277,.36)
    d.block((x,y,z+1.18),(1.757,1.789,2.52))
    with d.at((x,y,z)):
        ring_buoy(d,1.,-.913,2.347,.263)
        for t in (-1,1):d.post(.398*t,.986,-.12,3.138,.039,IRON,9)
        for i in range(8):d.box((0,.994,2.278+i*.101),(.64,.036,.054),CREAM)
        for i,c in enumerate((RED,RED,CREAM,'64aabc','ffc252')):
            d.box((-.468+i*.207,-.689,1.003),(.165,.155,.28),c)
    w.put('shirasuna/rescue',d,'street',bundle='matsuri')
    pose=[(201,.492),(210,.45),(214,.535),(225,.33),(234,.427),(241,.56),(253,.471),
          (257,.546),(261,.462),(271,.41),(290,.343),(297,.496),(343,.382),(349,.523),
          (357,.387),(366,.476),(371,.35)]
    occupied=[(x,y,1.867)]
    for i in range(4):
        m=Mesh()
        sunbeds(m,(0.,0.,0.),i,0.)
        w.add('shirasuna/daybed'+str(i),m,'matsuri',6)
    r=rng('海水浴')
    for u,depth in pose:
        p=sandbed(u,depth)
        shade=r.randrange(4)
        scale=r.uniform(.955,1.136)
        radius=max(1.709,1.517*scale)
        for x,y,d in occupied:assert dist(p[:2],(x,y))>radius+d,(u,x,y)
        occupied.append((*p[:2],radius))
        assert abs(p[0]-X)>12.5
        plant(raw,'parasol/'+str(shade),p,r.uniform(0,tau),scale,'street')
        w.place('shirasuna/daybed'+str(shade),p,r.uniform(-.32,.29),layer='street')


def deck(w,raw):
    r=rng('杉板')
    m=Mesh()
    detail=Mesh()
    def floorboard(x1,x2,y1,y2,z=0.,planks=.211):
        m.box(((x1+x2)/2,(y1+y2)/2,z-.101),(x2-x1,y2-y1,.187),TAR,True)
        # Discrete planks and nail pairs follow the joist pitch. Use a
        # different lumber cut at each expansion joint, including the ends.
        for i,(a,b) in enumerate(pairs(steps(y1,y2,planks))):
            n=ceil((x2-x1)/4.3)
            cusps=[x1+(x2-x1)/n*(k+(.31 if i%2 else 0.)) for k in range(1,n)]
            for u,v in pairs([x1,*cusps,x2]):
                c=shade(JETTY,r.uniform(.957,1.096))
                m.box(((u+v)*.5,(a+b)*.5,z-.013),(v-u-.007,b-a-.009,.026),c,bottom=False)
                for x in (u+.064,v-.064):
                    for yy in (a+.048,b-.048):detail.post(x,yy,z,.002,.008,'66524b',6)
        for k in steps(x1+.112,x2-.112,.794):
            m.box((k,(y1+y2)/2,z-.226),(.122,y2-y1,.164),TAR)
    floorboard(-2.37,2.37,-5.8,-2.464)
    floorboard(-6.52,6.52,-20.86,-5.8)
    floorboard(-8.87,8.87,-32.37,-20.86)
    # A wide set of steps faces the sand. Along the edges change the riser
    # count at the lower end where the beach slope becomes steeper.
    for j in range(4):
        floorboard(-8.87,8.87,-32.37-(j+1)*.386,-32.37-j*.386,-.159*(j+1),.202)
    for s in (-1,1):
        for x,y1,y2,n in ((6.52,-16.12,-5.8,1),(6.52,-20.86,-16.12,2),
                           (8.87,-26.1,-20.86,2),(8.87,-32.37,-26.1,3)):
            for j in range(n):
                offset=x+j*.34
                with m.at((s*offset,0,-(j+1)*.156)):
                    m.box((s*.174,(y1+y2)*.5,-.092),(.347,y2-y1,.184),JETTY,True)
        for x,y0,y1 in ((6.441,-20.86,-5.8),(8.816,-32.37,-20.86)):
            for yy in steps(y0+.081,y1-.083,1.7):
                m.post(s*x,yy,-1.02,.794,.081,TAR,8)
    w.put('matsuri/boardwalk',m,'landmark',WAVE,'matsuri',p=P)
    w.put('matsuri/nails',detail,'props',WAVE,'matsuri',p=P)
    for x,y,a in [(-7.151,-30.96,-.36),(-4.305,-30.652,-.303),(-1.255,-30.54,-.229),
                  (2.482,-30.621,-.086),(-7.712,-27.029,-pi/2),(-7.712,-23.969,-pi/2)]:
        plant(raw,'prop/bench',at(x,y),a,1.,'street',WAVE)


def wayfinding(w,world,streets):
    at_grade=road(0,302.)
    start=min(range(len(streets['nodes'])),key=lambda i:dist(streets['nodes'][i],at_grade))
    # The tram is crossed at the on-grade crossing, clear of the raised
    # platform, then the lane runs seaward of the benches and lights.
    lead=[at_grade,road(0,303.319,-6.431),road(0,301.202,-11.82)]
    lead.extend(road(0,u,-16.59) for u in [302.,307.,315.,322.])
    x,y,z=sandbed(322.,0.)
    h=Z[0]-z+.052
    lead.append((x,y+.41,Z[0]))
    lead.extend((x,y+.08-.203-k*.389,z+h*(1-k/9)) for k in range(9))
    lead.extend([at(0.,-2.277,z-Z0),at(0.,-3.852),at(0.,-6.051),at(0.,-9.18),at(0.,-13.14),
                 at(0.,-17.193),at(0.,-21.437),at(-.21,-24.051),at(-1.155,-27.219)])
    ids=walk_nodes(streets,lead,first=start)
    def trail(center,pts):
        return [rnd(vsub(at(*pt),center)) for pt in pts]
    a=at(0.,-12.587)
    precinct(world,streets,FRONT,'matsuri','白砂 海まつり',a,0,ids[-9],10.,
             ['逛夜市','海风与刨冰',trail(a,[(.154,-5.278),(-.217,-8.422),(-1.08,-12.83),
             (.21,-14.285),(.1,-16.675),(-1.658,-18.24)])],[-1.,.096,-.35])
    b=at(*STAGE)
    s,t=STAGE
    route=[(.638,-24.421),(.829,-28.04),(3.93,-29.473),(4.387,-31.99),(6.363,-31.99)]
    route+=[(s+1.142,t-5.54+.312*(j+.5),.176*(j+1)) for j in range(10)]
    route.extend([(s+1.142,t-2.13,1.76),(s+1.165,t-1.266,1.76)])
    precinct(world,streets,STEPS,'yagura','浜の櫓',b,0,ids[-3],5.271,
             ['登楼','祭太鼓',trail(b,route)],[-1.,1.26,-.264])
    c=at(-4.047,-28.589)
    precinct(world,streets,WAVE,'hanabi','夕涼み桟敷',c,0,ids[-1],6.544,
             ['观海','花火見物',trail(c,[(-2.145,-28.917),(-2.811,-30.34),(-2.879,-31.79)])],[-.478,-1.,.257])
    w.view('matsuri','白砂海岸 · 夏祭',at(-.62,-3.49),at(.472,-15.7,2.588))
    w.view('koori','白砂の氷 · 露店',at(-1.764,-17.706),at(-4.113,-18.474,1.414))
    w.view('yagura','浜の櫓 · 祭太鼓',at(-3.109,-30.239),at(s,t,3.411))
    w.view('hanabi','夕涼み桟敷 · 花火',at(-2.879,-31.79),(186.,-314.,89.))
    w.view('yomise','浜の灯 · 夜市',at(-1.458,-25.823),at(1.061,-11.991,3.12))


def build(w,world,folder,streets,navigation):
    from ennichi import evening
    pitch(w,world,navigation)
    deck(w,world)
    evening(w,world)
    wayfinding(w,world,streets)

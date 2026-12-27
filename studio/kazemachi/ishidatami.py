"""Stonework, stair mouth signs and plants in the cracks.

The shell and the navigator use a common list of risers from plan.py. Replace
the horizontal top faces with courses of stone. Inset glaze and lime share the
exact same edges so there is no second coplanar layer drifting over the step.
"""
from math import dist
from alley import LANES, side_yaw
from ribbons import *
from sakamon import STAIRS, draw
from plants import BLOSSOMS, HYDRANGEA, FLOWERS, petal, bloom

IRONWORK=('374551',METAL)
GOLD_LEAF=('c69859',METAL)
PEARL=('fff6df',LIME)
ZELKOVA=('744936',PLANK)
ALOES='4b9545 6a9839 a3bf57 346c31 30904b 579363 a2ad37'.split()


def flagstones(world,folder,lane):
    """Cut individual pavers and shallow white edging out of a survey panel."""
    r=rng('御影石',*lane)
    stem,stone,body,tone=STAIRS[lane]
    key='link/%s/%s'%lane
    p,off,n,count,limits=world['meshes'][key]
    file=folder/(p+'.kz')
    vertices=np.memmap(file,dtype=VERT,mode='r',offset=off,shape=(n,)).copy().reshape(-1,4)
    assert count==len(vertices)*2
    shape=vertices['p']
    top=(vertices['c'][:,0,3]==ROCK)&(np.ptp(shape[:,:,2],axis=1)<1.e-5)
    top[:2]=False
    panels=[(e-v,h) for (v,h),(e,g) in pairs(link_profile(*lane)) if e-v>.01]
    assert len(panels)==int(top.sum()),lane
    tint=blend(ink(stone,ROCK),'918c80',.046)
    grime=shade(tint,.692)
    grout=shade(tint,.696)
    m=Mesh()
    line=0
    for points,(rise,z) in zip(shape[top].tolist(),panels):
        a,b,c,d=points
        assert abs(z-a[2])<.00001
        width=(dist(a,b)+dist(c,d))*.5
        def point(u,v):
            return along(along(a,b,u/width),along(d,c,u/width),v/rise)
        def block(x1,x2,y1,y2,hue,edge=False):
            ring=[point(x1,y1),point(x2,y1),point(x2,y2),point(x1,y2)]
            if edge:
                m.face(ring,hue)
                return
            # Mineral stains and a worn arris along the uphill edge.
            dull=r.uniform(.907,.969)
            rim=r.uniform(1.,1.097)
            m.face(ring,hue,colors=[shade(hue,k) for k in (dull,dull*r.uniform(.96,1.04),1.,rim)])
        h=steps(0.,rise,r.uniform(.348,.418) if rise>1. else .57)
        for v,v1 in pairs(h):
            knot=line%3==0
            x=.336
            near=.364 if knot else r.uniform(.521,.836)
            cuts=[x]
            while width-.336-x>near+.264:
                x+=near
                cuts.append(x)
                near=r.uniform(.605,.981)
            cuts.append(width-.336)
            for aa,bb in pairs(cuts):
                color=shade(tint,r.uniform(.876,1.12))
                if stem in ('kingyo','kumo','sakura','hon') and r.random()<.136:
                    color=blend(color,body,.117)
                block(aa+.006,bb-.007,v+.008,v1,color)
                block(aa,aa+.006,v+.008,v1,grout,True)
                block(bb-.007,bb,v+.008,v1,grout,True)
            block(.336,width-.336,v,v+.008,grout,True)
            for s in (-1,1):
                def strip(lo,hi,ink0,flat=False):
                    xa,xb=(lo,hi) if s<0 else (width-hi,width-lo)
                    block(xa,xb,v,v1,ink0,flat)
                strip(.0,.223,shade(grime,r.uniform(.816,1.192)))
                strip(.223,.279,ink(body,TILE) if line%5 else ink(tone,TILE))
                strip(.279,.31,('ede2c0',LIME))
                strip(.31,.336,shade(grime,.83))
            line+=1
    # Preserve every riser, step nose, skirt and foundation of the base kit.
    for q in vertices[~top]:
        pos=q['p'].tolist()
        col=[tuple(map(int,t)) for t in q['c']]
        if col[0][3]==ROCK and abs(pos[0][2]-pos[2][2])>.027:
            col=[shade(tint,s) for s in (.739,.741,.546,.537)]
        m.face(pos,col[0],q['uv'].tolist(),col)
    out,ix=m.arrays()
    assert np.isfinite(out['p']).all() and np.isfinite(out['uv']).all()
    with file.open('ab') as dst:
        start=dst.tell()
        dst.write(out.tobytes())
        dst.write(ix.tobytes())
    world['meshes'][key]=[p,start,len(out),len(ix),limits]
    for stat in ('unique_triangles','triangles'):
        world['stats'][stat]+=len(ix)-count


def stamp(lane):
    """One bronze street drain with slots in a ring outside the centre medallion."""
    tag,stone,body,tone=STAIRS[lane]
    m=Mesh()
    m.post(0,0,-.022,.025,.402,IRONWORK,48)
    m.post(0,0,.003,.003,.371,shade(IRONWORK,1.348),48)
    m.post(0,0,.006,.002,.314,GOLD_LEAF,48)
    draw(m,lane,(0,0,.011),.295,flat=True)
    for i in range(20):
        with m.at((0,0,.007),tau*i/20):
            if i%5:
                m.face([(-.027,.33,0),(.027,.33,0),(.03,.35,0),(-.03,.35,0)],'242e3a')
            else:m.post(0,.346,0,.004,.015,GOLD_LEAF,6)
    return m


def banner(lane):
    """An enamel district mark read on the walk uphill, glazed on both sides."""
    tag,stone,body,tone=STAIRS[lane]
    m=Mesh()
    iron=ZELKOVA if tag in ('sanju','mikan','yu','komugi','furin') else IRONWORK
    m.post(0,0,.001,.341,.121,GRANITE,8,.111)
    m.post(0,0,.289,3.223,.066,iron,10)
    m.post(0,0,.332,.095,.094,GOLD_LEAF,10)
    m.post(0,0,3.438,.079,.103,GOLD_LEAF,10)
    m.post(0,0,3.516,.145,.127,iron,10,.014)
    m.box((.419,0,3.342),(1.214,.13,.114),iron)
    m.beam((0,0,2.794),(.32,0,3.333),.067,.068,iron)
    m.box((1.019,0,3.342),(.051,.149,.135),GOLD_LEAF)
    for x in (.463,.809):
        m.rod((x,0,3.321),(x,0,3.016),.018,GOLD_LEAF,7)
        m.loop((x,0,3.201),.043,.012,IRONWORK,9,'y')
    m.rod((.636,.071,2.759),(.636,-.071,2.759),.411,iron,40)
    for s in (-1,1):
        with m.at((.636,.075*s,2.759),pi if s>0 else 0.):
            m.loop((0.,-.003,0.),.385,.019,GOLD_LEAF,40,'y')
            draw(m,lane,(0.,-.005,0.),.383,edge=True)
    # A tag under the cabinet shows the district colour and walk number.
    for i in range(3):m.post(0,0,1.347+i*.078,.052,.069,ink(body if i==1 else tone,METAL),10)
    m.block((0,0,1.689),(.181,.181,3.378))
    return m


def fresh_sprouts(k):
    m=Mesh()
    r=rng('目地',k)
    count=r.randrange(3,7)
    for i in range(count):
        x,y=r.uniform(-.044,.044),r.uniform(-.204,.204)
        for j in range(11):
            a=pi*(r.random()-.5)
            petal(m,(x,y,0.),r.uniform(.063,.145),r.uniform(.01,.05),a,
                  r.uniform(.221,1.363),r.choice(ALOES),.131,r.uniform(-.01,.007))
        if k%3!=1 and i%2==0:
            tip=(x+r.uniform(.034,.077),y-.032,r.uniform(.077,.169))
            m.rod((x,y,0),tip,.0041,'569449',4)
            bloom(m,tip,.036,FLOWERS[(i//3+k)%len(FLOWERS)],r)
    # Gravel, shells and little petals caught by the grate.
    for i in range(8):
        x,y=r.uniform(-.059,.173),r.uniform(-.258,.264)
        m.ell((x,y,.013),(r.uniform(.009,.027),r.uniform(.006,.021),.015),
              r.choice(('b1a599','d1c8b1','7d6856','877964','f5cbb4')),0,.17,r)
    return m


def trail(m,p,yaw,scale,color):
    with m.at(p,yaw):
        def oval(x,y,a,b):
            m.face([((x+u*a)*scale,(y+v*b)*scale,0) for u,v in circle(9)],color)
        oval(0,0,.045,.033)
        for k in range(4):oval((k-1.5)*.029,.061-.014*abs(k-1.5),.0117,.0179)


def border(w,key,lane,panels):
    """Tiny per-landing variations follow planter and railing offsets."""
    tag,stone,body,tone=STAIRS[lane]
    band,u=lane
    half=half_link(u)
    name='stair/'+tag
    r=rng('石段',band,u)
    m=Mesh()
    for turn,((v,h),(b,g)) in enumerate(pairs(panels)):
        if b-v<.006:continue
        if tag=='komugi' and v<299.:
            # Cat prints lead to the exact landing of こむぎ, ending at the
            # original set of prints climbing the last stretch to the ledge.
            for index,t in enumerate(steps(v,b,.32)[:-1]):
                x=.276*sin((t-271)*.826)+.063*(-1)**(turn//2+index)
                trail(m,pt(u+x,t+.164,h+.014),side_yaw(u,t)-pi/2,r.uniform(.817,1.074),
                      ink('6b493a' if index%2 else '825844',BRICK))
        for side in (-1,1):
            middle=(v+b)*.5
            if r.random()<.169 or b-v>1.:
                along_lane=middle if b-v<1. else v+.477
                x=u+side*(half-.23)
                i=r.randrange(8)
                w.place('stair/sprig'+str(i),pt(x,along_lane,h+.011),
                        side_yaw(u,along_lane)+side*pi/2,r.uniform(.78,1.14),'petals',key)
            drift=tag in ('sanju','yu','sakura','hon','komugi','tsuki')
            for j in range(int(r.expovariate(.413 if drift else 1.83)*min(2.,(b-v)*2.2))):
                x=u+side*(half-.277-r.random()**2*(half-.333))
                y=r.uniform(v+.079,b-.083)
                f=r.uniform(.017,.038)
                a=r.random()*tau
                c=r.choice(BLOSSOMS) if drift else r.choice(('b29345','749840','a86f35','9b9648','abb15e'))
                # Flecks sit only on the treads, never in mid-air beside a riser.
                petal(m,pt(x,y,h+.009),f*1.5,f,a,.01,c,.097,.008)
                if r.random()<.3:
                    petal(m,pt(x,y,h+.013),f,f*.756,a+2.,.067,c,.113)
    if m.tris:w.put(name+'/drift',m,'detail',key,'arcades')


# An address leads to the bottom of each stair. The second, optional walk
# winds up to a particular landing and turns to face the small attraction.
STOPS={
    'sanju': (2,'拜访地藏','小小的地藏堂'),
    'komugi':(2,'找小麦','猫咪小麦的石台'),
    'kingyo':(1,'看金鱼','两只金鱼钵'),
    'yu':    (2,'听水声','竹筒手水钵'),
    'sakura':(3,'看花伞','花见坂的纸伞'),
    'lemon': (2,'买柠檬','岛上柠檬直卖所'),
    'misaki':(3,'望海岬','山顶的投币望远镜'),
    'kumo':  (3,'看风车','云坂的彩纸风车'),
    'tsuki': (3,'等月亮','月待坂的月兔和团子'),
    'kamome':(3,'看海鸟','码头缆桩上的海鸥'),
    'mikan': (2,'挑橘子','蜜柑小摊'),
    'hon':   (0,'换本书','校舍后面的街角书箱'),
    'furin': (3,'听风铃','挂短笺的风铃'),
    'hoshi': (3,'摘星光','亮起星灯的石阶'),
}


def address(w,world,streets,lane,profile,land,outlook):
    tag=STAIRS[lane][0]
    u=lane[1]
    key='stair-'+tag
    j,action,title=STOPS[tag]
    v,b,h=land[j]
    # A viewpoint shares the same eye line when arriving on foot and
    # when picking its postcard. All coordinates in the file are Z-up.
    card={'sanju':'jizo','kingyo':'kingyo','lemon':'lemon','furin':'furin-stairs'}.get(tag)
    if card:
        shot=next(e for e in w.views if e['id']==card)
        def local(q):return q[0],-q[2],q[1]
        end,aim=map(local,(shot['position'],shot['target']))
    elif tag=='komugi':
        cat=next(e for e in world['neighbours'] if e['name']=='こむぎ')
        end=pt(u-.114,b-.656,h)
        aim=cat['point']
    elif tag in ('mikan','yu','hon'):
        prop={'yu':'basin','mikan':'fruit','hon':'library'}[tag]
        obj=next(r for r in reversed(w.records) if r[0]=='stair/'+tag+'/'+prop)
        end=rotpt((.393 if tag=='hon' else .294,-1.55,0.),obj[4],obj[1:4])
        aim=rotpt((.036,-.097,1.14 if tag!='yu' else .943),obj[4],obj[1:4])
    elif tag in ('sakura','hoshi'):
        end=pt(u+.425,b-2.686,h)
        aim=pt(u-.125,b-.873,h+2.795)
    else:
        end,aim=outlook
    assert abs(end[2]-h)<.061,(lane,h,end)
    route=[]
    for t,z in profile:
        if t>v+.0001:break
        point=pt(u,t,z)
        # The collision field handles the vertical rise at each nosing.
        if route and dist(point[:2],route[-1][:2])<.001:route.pop()
        route.append(rnd(point))
    route.append(rnd(end))
    delta,idx=min((dist(p,route[0]),i) for i,p in enumerate(streets['nodes']))
    assert delta<.01 and key not in streets['sites']
    route[0]=streets['nodes'][idx]
    streets['sites'][key]=[idx,'stair',LANES[lane][0]]
    world.setdefault('stairs',[]).append(dict(id=key,name=LANES[lane][0],lane=lane,action=action,
                                             title=title,path=route,target=rnd(aim)))


def build(w,world,folder,streets):
    from saka_yard import courtyard
    assert LANES.keys()==STAIRS.keys()
    for k in range(8):w.add('stair/sprig'+str(k),fresh_sprouts(k),'arcades')
    for lane,(tag,stone,body,tone) in STAIRS.items():
        band,u=lane
        key='stair-'+tag
        prof=link_profile(*lane)
        land=[(v,b,h) for (v,h),(b,g) in pairs(prof) if b-v>2.]
        assert len(land)==4 and all(b-v>3.6 for v,b,_ in land)
        if tag in ('misaki','lemon'):
            # Reuse the potted plants from the first pass. Leave space for
            # the tripod's footing and the last leg of the citrus stall.
            side=1 if tag=='misaki' else -1
            a,b,h=land[STOPS[tag][0]]
            x=u+side*(half_link(u)-.553)
            old=pt(x,.5*(a+b)-.329,h+.009)
            for row in world['instances']:
                if row[0].startswith('pot/') and dist(row[1:4],old)<.015:
                    row[1:4]=rnd(pt(x,b-.812,h+.009))
                    row[4]=round(side_yaw(x,b-.812),6)
        flagstones(world,folder,lane)
        border(w,key,lane,prof)
        # Keep the original vertical sign at the top. The round arm projects
        # over the pedestrian path only above the head clearance line.
        m='stair/'+tag
        w.add(m+'/inlay',stamp(lane),'arcades')
        for j in (0,3):
            first,end,z=land[j]
            x=u+.111*sin(band+j)
            mid=first+(end-first)*(.336 if j==0 else .306)
            a=side_yaw(u,mid)-pi/2
            w.place(m+'/inlay',pt(x,mid,z+.006),a+(pi if j==3 else 0),1.,'props',key)
        first,end,z=land[0]
        v=first+.391
        h=half_link(u)
        a=frame(warp(u-h,v),warp(u+h,v))
        pole=pt(u-h+.311,v,z+.011)
        w.put(m+'/arm',banner(lane),'street',key,'arcades',False,pole,a)
        w.light(rotpt((.626,-.267,2.624),a,pole),'ffcd8a',52,.327)
        outlook=courtyard(w,key,lane,land)
        address(w,world,streets,lane,prof,land,outlook)
    print('Stair identity marks',len(STAIRS))

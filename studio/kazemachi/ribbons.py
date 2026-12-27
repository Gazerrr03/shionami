"""Roadways, terraced ground, common walks, footbridges and canal.

All steps, landings and walls share the parcel boundary knots. Ground height is
exported per triangle, so a sloping road does not become a bounding-box stair.
"""
from plan import *
from streetlife import *
from plants import tree
from math import floor

ASPHALT=('797b87',ROAD)
LANE=('96938d',ROAD)
PALE='fff6db'
VERMILION='c84532'
COPPER='4f766c'
STONEWALL=('94968d',STONE)
GRANITE=('cecabe',ROCK)
PROMENADE=('d9c4ab',BRICK)
QUAY=('bec1b8',LIME)
DECK=('b38665',PLANK)
SHOULDER=('5a9f8a',ROAD)
MARKS=('fff6de',ROAD)
STREAM=('369fa4',WATER)
SALT=('239bb4',WATER)
RAIL='435064'
LIMIT=(-416.51,417.51)
SHORE=-18.9
TRACK=-4.665


def exact_steps(a,b,gap,extra=()):
    cuts=sorted(set([a,b]+[p for p in extra if a<p<b]))
    return [i for u,v in pairs(cuts) for i in steps(u,v,gap)[:-1]]+[b]


def ribbon(m,a,b,v1,v2,z,mat,nav=False,thick=0,side=STONEWALL,gap=3.,extra=()):
    if b<=a or v1>=v2:return
    for u1,u2 in pairs(exact_steps(a,b,gap,extra)):
        ring=[pt(u1,v1,z),pt(u2,v1,z),pt(u2,v2,z),pt(u1,v2,z)]
        if thick:
            m.slab(ring,thick,mat,side,True if nav else None,bottom=False)
        else:
            m.face(ring,mat)
            if nav:m.surface(ring)


def track_point(u,side=0.,high=0.):
    # Railway gauge, the platform edge and the shoe on the pantograph all refer
    # to the orthonormal frame of the track, independent of map distortion.
    return local(u,TRACK,0,side,Z[0]+high)


def rail_strip(m,a,b,l,r,h,mat,thick=0,nav=False):
    for u,v in pairs(steps(a,b,1.344)):
        rim=[track_point(u,l,h),track_point(v,l,h),track_point(v,r,h),track_point(u,r,h)]
        if thick:m.slab(rim,thick,mat,QUAY,True if nav else None,bottom=False)
        else:m.face(rim,mat)


def curb(m,a,b,v,z,width=.16,h=.126,col=QUAY):
    ribbon(m,a,b,v-width*.5,v+width*.5,z+h,col,thick=h+.013,side=shade(col,.833),gap=2.55)


def parapet(m,path,high=.852,mat=PALE,knee=.46,thick=.053,nav=True,posts=True):
    for j,(p,q) in enumerate(pairs(path)):
        if dist(p,q)<.035:continue
        for h in (high,knee) if knee else (high,):
            m.beam(vadd(p,(0,0,h)),vadd(q,(0,0,h)),thick*1.29,thick,mat)
        if posts:
            m.post(*p,high+.034,thick*.676,mat,6)
        if nav:
            dx,dy,dz=unit(vsub(q,p))
            def v(t,s):
                return (t[0]-s*dy*.048,t[1]+s*dx*.048,t[2]+high)
            m.surface([v(p,-1),v(q,-1),v(q,1),v(p,1)],min(p[2],q[2]),0)
    if posts and path:m.post(*path[-1],high+.035,thick*.676,mat,6)


def cable(m,a,b,slack,rad=.016,mat='35343e',n=7,sides=4):
    pts=[]
    for i in range(n+1):
        t=i/n
        x,y,z=along(a,b,t)
        pts.append((x,y,z-4*t*(1-t)*slack))
    m.line(pts,rad,mat,sides)


def paint(m,x,y,z,dx,dy,color):
    m.face([(x-dx*.5,y-dy*.5,z),(x+dx*.5,y-dy*.5,z),(x+dx*.5,y+dy*.5,z),(x-dx*.5,y+dy*.5,z)],color)


def link_street(w,band,u):
    ground,m=Mesh(),Mesh()
    r=rng('link',band,u)
    half=half_link(u)
    profile=link_profile(band,u)
    isstep=any(a[0]==b[0] for a,b in pairs(profile))
    main=half>=3 and not isstep
    mat=ASPHALT if main else ('b1a99c',BRICK) if not isstep else ('b4aca1',ROCK)
    # Bridge the few centimetres between the warped road edge and the
    # straight chord spanning a whole alley. The join sits below both finishes.
    for (veer,z),side in ((profile[0],-1),(profile[-1],1)):
        collar=[pt(u+x,veer+y,z-.007) for x,y in
                ((-half,-.17),(half,-.17),(half,.17),(-half,.17))]
        ground.face(collar,mat)
        ground.surface(collar)
    course=0
    for (v,h),(v2,d) in pairs(profile):
        ring=[pt(u-half,v,h),pt(u+half,v,h),pt(u+half,v2,d),pt(u-half,v2,d)]
        if v==v2:
            course+=1
            ground.face(ring,shade(mat,.69))
            continue
        ground.face(ring,mat)
        ground.surface(ring)
        if isstep and v2-v<.6:
            ground.face([pt(u-half+.18,v,h+.008),pt(u+half-.18,v,h+.008),pt(u+half-.18,v+.052,h+.008),pt(u-half+.18,v+.052,h+.008)],'d9d0b6' if course%6 else 'ebd28e')
        for s in (-1,1):
            a=u+s*half
            b=u+s*(half-.165)
            low=Z[band]-.65
            ground.face([pt(a,v,low),pt(a,v2,low),pt(a,v2,d),pt(a,v,h)],STONEWALL)
            ground.face([pt(a,v,h+.016),pt(b,v,h+.016),pt(b,v2,d+.016),pt(a,v2,d+.016)],'c3baae')
            if not isstep and main:
                xx=u+s*(half-.796)
                ground.face([pt(xx,v,h+.012),pt(xx-.081,v,h+.012),pt(xx-.081,v2,d+.012),pt(xx,v2,d+.012)],MARKS)
    if isstep:
        for side in (-1,1):
            x=u+side*(half-.172)
            line=[pt(x,v,h) for j,(v,h) in enumerate(profile) if j in (0,len(profile)-1) or j%6==1 or (j>0 and v-profile[j-1][0]>1)]
            parapet(m,line,.944,IRON,.496,.046)
    elif main and band<4:
        for j in (0,1):
            v,h=profile[-1 if j else 0]
            with m.at(pt(u,v+(1.9 if not j else -1.9),h+.026),j*pi):
                if band==0:
                    paint(m,0,0,0,half*1.46,.129,MARKS)
                    print_at(m,(-1.289,.993,.012),.934,1.565,'止まれ','fff4da','747988','heavy',vert=True,flat=True,mode='bare')
    # Rail against the water, and a resting ledge at the top of each stair.
    if u in BANKS:
        s=1 if u==BANKS[0] else -1
        trail=[pt(u+s*(half-.244),v,z) for i,(v,z) in enumerate(profile) if not isstep or i%5==0 or i==len(profile)-1]
        if not isstep:parapet(m,trail,1.03,COPPER,.454,.068)
        for v,z in (profile[1],profile[-2]):
            w.place('prop/lamp',pt(u+s*2.16,v,z),-pi/2*s,1.,'street')
            w.light(pt(u+s*1.758,v,z+4.161),'ffbf73',108)
    if u in (-151,-39,182,302) and band%2==0:
        w.place('prop/mirror',pt(u+half-.46,profile[0][0]+1.09,profile[0][1]),-.46,1.,'street')
    w.put(f'link/{band}/{u}',ground,'roads',bundle='paths')
    w.put(f'rail/{band}/{u}',m,'detail',bundle='paths')


def block_ground(w,b):
    k=b.band
    m=Mesh()
    mat1=('#d1c6b6',DIRT) if k<4 else ('bdbaa4',DIRT)
    mat2=('d2c9b8',DIRT) if k<5 else ('c9bfa8',DIRT)
    if b.special in ('field','court','farm','garden','wood','orchard','grove','canalpark','shrine','tea','pagoda'):
        mat1=('96b568',GRASS)
        mat2=('81a059',GRASS)
    if b.special in ('library','school','station','square','cinema','clinic','elementary','fish','boatworks','nursery','onsen','observatory'):
        mat1=('d1c6b5',TILE)
        mat2=('bcb49f',BRICK)
    if b.special:
        seam=b.v2-3.173 if b.special not in ('wood','orchard') else b.v2-3.5
    else:seam=b.middle
    # One pad per level, continued all the way to the stone backs of the neighbouring pads.
    for side,(v1,v2,z,mat) in enumerate(((b.v1-.036,seam+.039,Z[k],mat1),(seam,b.v2+.036,Z[k+1],mat2))):
        for v,vv in pairs(steps(v1,v2,2.82)):
            ribbon(m,b.u1-.026,b.u2+.026,v,vv,z-.012,mat,True,gap=3.45)
        for uu in (b.u1,b.u2):
            for v,vv in pairs(steps(v1,v2,2.6)):
                m.face([pt(uu,v,Z[k]-.63),pt(uu,vv,Z[k]-.63),pt(uu,vv,z),pt(uu,v,z)],STONEWALL)
    # Rear gardens overlook the lower neighbourhood over a continuous capped retaining wall.
    for a,c in pairs(steps(b.u1,b.u2,2.7)):
        m.face([pt(a,seam,Z[k]-.1),pt(c,seam,Z[k]-.1),pt(c,seam,Z[k+1]),pt(a,seam,Z[k+1])],STONEWALL)
    curb(m,b.u1,b.u2,seam,Z[k+1],.269,.086)
    if Z[k+1]-Z[k]>.96:
        path=[pt(u,seam+.084,Z[k+1]) for u in steps(b.u1+.129,b.u2-.129,2.78)]
        parapet(m,path,.929,IRON,.503,.047)
    w.put('pad/'+b.name,m,'terrain',bundle='paths')
    r=rng('orchard',b.name)
    if not b.special:
        # Hedge crests and tree crowns at the backs of lots, away from entrance paths.
        for u in steps(b.u1+2.16,b.u2-2.16,r.uniform(5.2,9.0)):
            j=r.random()
            if j<.33:
                typ=r.choice(['keyaki','aoba','lemon','pine','sakura','somei']) if k<6 else r.choice(['lemon','cypress','pine','aoba','keyaki'])
                tree(w,typ,pt(u,seam-.464,Z[k]-.022),r,r.uniform(.56,.94))
            else:
                w.place('bush/'+str(r.randrange(16)),pt(u,seam-.48,Z[k]-.012),r.random()*pi,r.uniform(.945,1.755),'garden')
    return seam


def decorate_run(w,town,i,lo,hi):
    r=rng('run',i,lo)
    m=Mesh()
    v,z=V[i],Z[i]
    h=HALF[i]
    width=3.22 if i in (0,3,7) else h-.94 if i in (1,5,6,9) else h-.545
    middle=1.456 if i==0 else 0.
    links=links_on(i)
    mat=ASPHALT if i not in (1,4,8) else (('b9a598',BRICK) if i==1 else LANE)
    nodes=[u for u in links if lo-6<u<hi+6]
    ribbon(m,lo,hi,v-h-.015,v+h+.015,z,mat,True,gap=2.36,extra=nodes)
    # A stopped edge stripe, interruption at every entrance. Real sidewalks share the
    # same profile as the road so that a child can always cross at an intersection.
    boundaries=sorted(set([lo,hi]+[clamp(u+s*half_link(u),lo,hi) for u in nodes for s in (-1,1)]))
    for a,b in pairs(boundaries):
        if any(abs((a+b)/2-u)<half_link(u)-.01 for u in nodes):
            continue
        for side in (-1,1):
            if i==0 and side==-1:continue
            side1=v+middle+width*side
            side2=v+h*side
            if i in (0,1,3,7):
                paver=('c4bbab',TILE) if i!=1 else ('dbc1a4',BRICK)
                ribbon(m,a,b,min(side1,side2),max(side1,side2),z+.058,paver,True,.075,QUAY)
                curb(m,a,b,side1,z,.2,.096)
                u=side1-side*.192
                ribbon(m,a,b,u-.055,u+.055,z+.017,MARKS)
            elif side==1:
                ribbon(m,a,b,min(side1,side2),max(side1,side2),z+.014,SHOULDER)
                ribbon(m,a,b,side1-.046,side1+.043,z+.023,MARKS)
            else:
                ribbon(m,a,b,side1-.049,side1+.049,z+.015,MARKS)
                ribbon(m,a,b,side2-.107,side2+.127,z+.018,QUAY)
        if i in (0,3,7):
            u=a+.486
            while u<b-2.94:
                ribbon(m,u,u+2.78,v+middle-.057,v+middle+.057,z+.019,'f7bd62' if i==0 else MARKS)
                u+=5.765
        if b-a>4.5:
            for x in steps(a+1.54,b-1.54,15.4):
                angle=yaw_at(x,v)
                w.place('prop/drain',road(i,x,h-.227,.071 if i in (0,1,3,7) else .023),angle,1,'detail')
    for u in nodes:
        if not lo<=u<hi:continue
        if u in MAIN and i in (0,1,3,5,7) and u not in (MAIN[0],MAIN[-1]):
            x=u+half_link(u)+1.673
            if u==65:x=u-half_link(u)-1.673
            # Zebra bars align independently of the local street-angle distortion.
            for off in steps(-width+.49,width-.49,.69):
                ribbon(m,x-1.282,x+1.282,v+middle+off-.165,v+middle+off+.165,z+.028,MARKS)
            if i==0:
                ribbon(m,u-1.62,u+1.62,TRACK-1.768,TRACK+1.719,z+.046,('a29e9b',LIME))
        if u not in BANKS:
            w.place('prop/manhole',road(i,u,middle+.667,.025),0,1.,'detail')
    if i==0:
        # Embedded single track with real sleepers and an overhead catenary.
        ribbon(m,lo,hi,TRACK-1.69,TRACK+1.69,z+.016,('716e68',DIRT))
        for t in steps(lo+.14,hi-.144,1.022):
            ribbon(m,t-.105,t+.096,TRACK-1.081,TRACK+1.081,z+.031,('846450',PLANK))
        for s in (-1,1):
            rail_strip(m,lo,hi,s*.572-.0385,s*.572+.0385,.081,SILVER,.055)
        ribbon(m,lo,hi,TRACK+1.75,TRACK+1.859,z+.026,MARKS)
    if i in (3,6,7):
        with m.at(road(i,lo+(hi-lo)*.48,middle+1.481,.032),yaw_at(lo,v)-pi/2):
            print_at(m,(0,0,0),1.171,3.77,'通学路' if i==6 else '２０',PALE,ASPHALT[0],'heavy',vert=True,mode='bare',flat=True)
    w.put(f'run/{i}/{lo}',m,'roads',bundle='paths')


def wire_street(w,town,i):
    r=rng('powerline',i)
    z=Z[i]
    h=HALF[i]
    v=V[i]
    nodes=links_on(i)
    stops=[u for row,u in town.stops if row==i]
    # Preserve real door approaches. A warped contour can put a gate several
    # metres from its nominal road parameter. Reserve the swept walk line.
    from shapely.geometry import Point, MultiLineString
    lanes=MultiLineString([[town.nodes[a][:2],town.nodes[b][:2]] for a,b in town.graph.edges
        if abs(town.nodes[a][2]-z)<.19 and abs(town.nodes[b][2]-z)<.19])
    def gap(p):
        return lanes.distance(Point(*p[:2]))
    def clear(u,margin=1.18):
        return (all(abs(u-x)>half_link(x)+margin for x in nodes) and
                all(abs(u-x)>3.44 for x in stops) and not BANKS[0]<u<BANKS[1])
    def shift(u):
        return next((u+d for d in (0,-1,1,-2,2,-3,3,-4,4,-5,5,-6,6) if clear(u+d) and gap(road(i,u+d,offset))>.79),None)
    # Local profile breakpoints control the tangent. This keeps the overhead line
    # reaching the insulators at both ends even on the sharper bends.
    m=Mesh()
    last=None
    for j,trial in enumerate(steps(-405,405,24.6 if i<8 else 29.4)):
        offset=h-.59 if i in (0,3,7) else -h+.496
        u=shift(trial)
        if u is None:continue
        turn=yaw_at(u,v)+(pi if offset<0 else 0)
        p=road(i,u,offset,.068 if i in (0,1,3,7) else .01)
        key='prop/pole' if i not in (1,8) else 'prop/lamp'
        w.place(key,p,turn,1.,'street')
        w.light(rotpt((0,-1.048,6.045 if key=='prop/pole' else 4.20),turn,p),'ffbb7c',168 if i in (0,3,7) else 96)
        if last and key=='prop/pole':
            q,yaw=last
            for k in (-1,0,1):
                c=(0,k*.89,8.637)
                cable(m,rotpt(c,yaw,q),rotpt(c,turn,p),.63+.136*k,.016,'34353c',8)
            for offset2 in (-.431,.405):
                c=(0,offset2,6.463)
                cable(m,rotpt(c,yaw,q),rotpt(c,turn,p),.919,.028,'34353c',8)
        last=p,turn
        if key=='prop/pole':
            nearest=min((l for l in town.lots if l.row==i and l.side*offset>0 and l.use!='park'),key=lambda l:abs(l.u-u),default=None)
            if nearest and abs(nearest.u-u)<15:
                b=rotpt((nearest.width*.323,0,2.86),nearest.yaw,nearest.front)
                cable(m,vadd(p,(0,0,5.32)),b,.491,.016,IRON,7)
        if i==1:
            with m.at(p,turn):
                m.box((0,-.64,4.016),(.077,1.255,.062),BRONZE)
                lantern(m,(0,-1.097,3.675),.236,('f45a43',LIGHT),'祭')
    if i in (0,3,6,7):
        for j,u in enumerate(steps(-405,405,15.82 if i!=6 else 11.56)):
            if not clear(u,2.04) or i==0 and any(abs(u-station)<13 for station in (-251,-66,129,330)):continue
            edge={3:.586, 7:.317}
            offset=(-h+edge.get(i,.816) if i!=6 else h-.422) if i!=0 else -9.24
            p=road(i,u,offset,.054 if i in (3,7) else .012)
            if gap(p)<1.22:continue
            a=yaw_at(u,v)
            name=r.choice(('sakura','somei','somei','sakura','keyaki')) if i==6 else r.choice(('keyaki','aoba','lemon','sakura'))
            tree(w,name,p,r,r.uniform(.667,.94),fall=i==6,light=i==6 and j%4==1)
            with m.at(p,a):
                depth={3:.748,7:.507}.get(i,1.204)
                m.box((0,0,.074),(1.576,depth,.149),QUAY,True,top=('765d43',DIRT),bottom=False)
            if j%2:
                w.place('bush/'+str(j%16),rotpt((.738,0,.129),a,p),a,.482 if i in edge else .758,'garden')
    for j,u in enumerate(stops):
        side=1
        origin=road(i,u,h-.336,.072 if i in (0,3,7) else .022)
        angle=yaw_at(u,v)
        # One pole and one side for boarding, to keep the throat of every alley clear.
        def curbpoint(x,y=0.):return rotpt((x,y,0),angle,origin)
        post=next((curbpoint(x) for x in (1.36,1.78,.84,-1.06,2.17) if gap(curbpoint(x))>.57),curbpoint(1.36))
        w.place('prop/stop',post,angle,1.,'street')
        if i in (0,3,7) and h>=4.8:
            chosen=None
            for size in (.91,.81):
                for shift_x in (-2.77,-3.52,3.51,-4.57,4.51,-5.42,5.67):
                    if min(gap(curbpoint(shift_x+t*size,-.684+y*size)) for t in (-1.82,-.967,0,.967,1.82) for y in (-.83,.04,.83))>.66:
                        chosen=curbpoint(shift_x,-.684)
                        break
                if chosen:break
            if not chosen:continue
            pos=chosen
            w.place('prop/shelter',pos,angle,size,'street')
            w.light(vadd(pos,(0,0,2.11)),'ffe2a0',68)
    if i==0:
        last=None
        for u in steps(-414,415,19.1):
            ang=yaw_at(u,TRACK)
            pole=track_point(u,-1.932)
            apex=road(0,u,TRACK,5.243)
            m.post(*pole,5.89,.087,TEAL,7)
            m.block(vadd(pole,(0,0,1.4)),(.16,.16,2.8))
            m.rod(vadd(pole,(0,0,5.382)),track_point(u,.393,5.382),.041,TEAL,6)
            m.rod(vadd(pole,(0,0,4.763)),apex,.027,TEAL,6)
            m.post(*apex,.203,.066,CREAM,6)
            if last:
                cable(m,last,apex,.038,.021,IRON,4)
                cable(m,vadd(last,(0,0,.74)),vadd(apex,(0,0,.74)),.562,.018,IRON)
            last=apex
    w.put('line/'+str(i),m,'detail',bundle='paths')


def bridge(w,i):
    m=Mesh()
    v=V[i]
    h=HALF[i]
    z=Z[i]
    a=BANKS[0]+half_link(BANKS[0])
    b=BANKS[1]-half_link(BANKS[1])
    mat=VERMILION if i in (1,5,8) else ('497877' if i in (3,6,7) else ('c0bfb1',LIME))
    ribbon(m,a-.266,b+.266,v-h-.207,v+h+.207,z-.012,('9c9482',DIRT),thick=.61,side=QUAY,gap=2.28)
    for side in (-1,1):
        # Leave the entire river mouth open along the seaside promenade.
        y=v+(h+.04)*side if i>0 or side>0 else SHORE+.104
        if i==0 and side<0:
            ribbon(m,a-.091,b+.091,SHORE,-h,z-.04,QUAY,thick=.453,side=STONEWALL)
        path=[pt(u,y,z+.047) for u in steps(a-.406,b+.426,1.91)]
        parapet(m,path,.999,mat,.468,.108)
        for j,(p,q) in enumerate(pairs(path)):
            m.post(*p,1.226,.09,mat,7)
            m.post(p[0],p[1],p[2]+1.17,.141,.109,BRASS,7,.043)
            for s in (.23,.5,.77):
                m.post(*along(p,q,s),.82,.041,mat,5)
            m.beam(vadd(p,(0,0,-.402)),vadd(q,(0,0,-.402)),.292,.286,mat)
        if i in (1,3,5,7):
            for x in (a+.479,b-.479):
                p=pt(x,y,z)
                m.box(vadd(p,(0,0,.703)),(.408,.408,1.406),GRANITE,False)
                lantern(m,vadd(p,(0,0,1.771)),.258,('ffcf81',LIGHT))
                w.light(vadd(p,(0,0,1.96)),'ffb46c',83)
        # Interlocking arch stones below the rail.
        for aa,bb in pairs(steps(a,b,1.04)):
            def q(x,dy=0):return pt(x,y+dy,z-.491-1.238*((x-(a+b)/2)/((b-a)/2))**4)
            p1,p2=q(aa),q(bb)
            p3,p4=q(bb,-.429*side),q(aa,-.429*side)
            m.slab([p1,p2,p3,p4],.319,GRANITE,shade(GRANITE,.86))
    w.put(f'bridge/{i}',m,'roads',bundle='paths')


def canal(w,i):
    m=Mesh()
    a,b=BANKS[0]+3.5,BANKS[1]-3.5
    lo=V[i]-HALF[i] if i>=0 else SHORE-1.5
    hi=V[i+1]-HALF[i+1] if i+1<len(V) else V[-1]+18
    z1=Z[i]-2.394 if i>=0 else .006
    z2=Z[i+1]-2.394 if i+1<len(V) else z1
    r=rng('fish ladder',i)
    profile=link_profile(i,36) if 0<=i<9 else None
    def elevation(v):
        if profile:
            if v<profile[0][0]:return Z[i]-.112
            for (x,y),(x2,y2) in pairs(profile):
                if x<=v<=x2:return lerp(y,y2,(v-x)/max(.001,x2-x))-.163
        return Z[min(max(0,i+1),9)]-.176
    def bed(v,x):
        if not profile:return z1
        start=V[i]+HALF[i]
        u=(v-start+.524*sin(x*.381)+.845*sin(x*.88+i))/(hi-start)
        slope=clamp((u-.11)/.812)
        if i in (0,1):
            slope=clamp((u-.506)/.09)
        elif i==2:
            slope=clamp((u-.192)/.29)*.631+clamp((u-.76)/.116)*.369
        else:
            slope=.65*slope+.35*(clamp((u-.18)/.13)*.34+clamp((u-.5)/.136)*.31+clamp((u-.764)/.133)*.35)
        return lerp(z1,z2,slope)
    def margin(y,side):
        t=clamp((y-(V[i]+HALF[i]+1.1))/3.)*clamp((hi-1.1-y)/2.63)
        return .15+(3.51+1.23*sin(y*.31+side)+1.46*sin(y*.073+1.45*side)+.27*sin(y*1.337))*t*(1.246 if i>2 else .83)
    for y,yy in pairs(steps(lo,hi,.847)):
        xs=steps(a-.27,b+.27,1.85)
        for x,x2 in pairs(xs):
            ring=[pt(u,v,bed(v,u)) for u,v in ((x,y),(x2,y),(x2,yy),(x,yy))]
            rate=ring[3][2]-ring[0][2]
            color=ink(blend('1b898e','66bdb6',clamp(rate*1.73)),WATER)
            m.face(ring,color)
            if rate>.103 and r.random()<.7:
                u=r.uniform(x,x2)
                v=r.uniform(y,yy)
                m.face([pt(u,v,bed(v,u)+.044),pt(u+.096,v-.163,bed(v-.163,u)+.048),
                   pt(u+.031,v-.974,bed(v-.974,u)+.056)],('a9e4d9',FOAM))
        for side,x in ((1,a),(-1,b)):
            left,right=margin(y,side),margin(yy,side)
            h=bed(y,x);h2=bed(yy,x)
            m.face([pt(x,y,h-.36),pt(x,yy,h2-.36),pt(x,yy,elevation(yy)),pt(x,y,elevation(y))],STONEWALL)
            if i<0:continue
            def marginpt(v,f):
                where=x+side*margin(v,side)*f
                return pt(where,v,bed(v,where)+.403+.087*sin(v*1.464)-.663*f*f)
            for f,t in ((0,.494),(.494,.796),(.796,1.)):
                m.face([marginpt(y,f),marginpt(y,t),marginpt(yy,t),marginpt(yy,f)],('96a961',GRASS) if f<.6 else ('908b78',ROCK))
            if left>.98:
                pos=marginpt(y,.837)
                if r.random()<.848:
                    w.place('jetty/rock'+str(r.randrange(8)),pos,r.random()*pi,r.uniform(.442,1.423),'coast')
                if r.random()<.47:
                    w.place('bush/'+str(r.randrange(16)),marginpt(y,.44),r.uniform(0,tau),r.uniform(1.115,1.918),'garden')
                if r.random()<.16:
                    tree(w,r.choice(['aoba','keyaki','pine','sakura','willow']),marginpt(y,.326),r,r.uniform(.43,.96))
                if i>=3 and r.random()<.48:
                    u=r.uniform(a+4.413,b-4.638)
                    w.place('jetty/rock'+str(r.randrange(8)),pt(u,y,bed(y,u)-.119),r.uniform(0,tau),r.uniform(.37,1.356),'coast')
    if profile:
        for side,u in ((1,36),(-1,65)):
            v,z=profile[len(profile)//2]
            tree(w,'willow' if i<3 else r.choice(['somei','keyaki','aoba']),pt(u+side*2.24,v,z),r,r.uniform(.782,1.124))
    w.put('canal/'+str(i),m,'water',bundle='paths')



def fill_gardens(w,town):
    for lot in town.lots:
        if lot.use!='park':continue
        m=Mesh()
        r=rng(lot.id)
        with m.at(lot.p,lot.yaw):
            m.box((0,0,.071),(lot.width-.43,lot.depth-.53,.145),('a1b960',GRASS),True)
            for s in (-1,1):
                bench(m,2.592*s,1.225,.15,2.38)
            m.box((0,.532,.32),(2.673,2.04,.386),CEDAR,False,top=('dfbd73',SAND))
        for s in (-1,1):
            tree(w,'sakura',rotpt((s*3.117,2.175,.132),lot.yaw,lot.p),r,.873)
        w.put(lot.id+'/park',m,'garden',bundle='paths')


def promenade(w):
    for a,b in pairs(MAIN):
        m=Mesh()
        z=Z[0]
        for y,y2 in pairs((SHORE,-14.812,-11.538,-7.578)):
            ribbon(m,a,b,y,y2,z,PROMENADE if y<-14 else QUAY,True,gap=1.983)
        if (a,b)!=BANKS:
            for u,u2 in pairs(steps(a,b,2.31)):
                m.face([pt(u,SHORE,-2),pt(u2,SHORE,-2),pt(u2,SHORE,z),pt(u,SHORE,z)],STONEWALL)
            for u,u2 in pairs(exact_steps(a,b,33.42,(-342,-308,-263,-247,-184,-169,-92,-69,-40,-19,103,113,191,201,315,330,374,385,386.95,393.08))):
                if any(x<(u+u2)*.5<y for x,y in ((-342,-308),(-263,-247),(-184,-169),(-92,-69),(-40,-19),(103,113),(191,201),(315,330),(374,385),(386.95,393.08))):continue
                parapet(m,[pt(x,SHORE+.21,z) for x in steps(u,u2,2.24)],.938,PALE,.463,.085)
        for u in steps(a+2.98,b-3.25,19.68):
            angle=yaw_at(u,-14.3)
            m.post(*pt(u,-10.8,z),.521,.082,IRON,8)
            if (a,b)==BANKS:continue
            w.place('prop/bench',pt(u,-13.563,z),angle,1.119,'street')
            w.place('prop/lamp',pt(u-2.267,-14.065,z),angle,1.065,'street')
            w.light(pt(u-2.267,-14.94,z+4.464),'ffba68',163,.53)
        ribbon(m,a,b,-10.726,-10.63,z+.018,MARKS)
        ribbon(m,a,b,-14.897,-14.83,z+.018,('d3ab66',BRICK))
        w.put(f'seafront/{a}',m,'terrain',bundle='paths')


def streets(w,town):
    for b in town.blocks:block_ground(w,b)
    fill_gardens(w,town)
    for i,v in enumerate(V):
        for u,u2 in pairs(LIMIT[:1]+MAIN[1:-1]+LIMIT[1:]):decorate_run(w,town,i,u,u2)
        if i<9:
            for u in cross_links(i):link_street(w,i,u)
        bridge(w,i)
        canal(w,i)
        wire_street(w,town,i)
    canal(w,-1)
    promenade(w)
    print('Lanes and terraces complete',flush=True)

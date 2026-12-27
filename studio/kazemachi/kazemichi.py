"""Windbell pass. A continuously graded road, sea-view steps and a working bus loop."""
from headland import cape
from residents import *
from motion import sample
from gardens import wisteria


def survey(town):
    c=cape()
    # Walk around the planted roundabout islands at both ends of the pass.
    def around(i):
        return local(-413,V[i]+(1.456 if i==0 else 0),-9.171,3.815,Z[i])
    last=town.node(around(0))
    town.edge(town.junction[0,-413],last)
    sites={s:(lot,d,down) for lot,s,d,down in c.sites}
    stops={83:'夕波海岸',185:'旅館前',323:'風鈴坂',486:'西岬三丁目',641:'珈琲畑'}
    for s in sorted(set([*sites,*stops,*steps(0,c.L,3.61)])):
        k=town.node(c.pos(s))
        town.edge(last,k)
        last=k
        if s in sites:
            l,d,down=sites[s]
            q=town.node(c.pos(s,d*4.106))
            town.edge(k,q)
            h=town.node(l.front)
            town.edge(q,h,.7,stairs=down>0)
            town.sites[l.id]=[h,l.use,l.title]
        if s in stops:
            h=town.node(c.pos(s,-3.213))
            town.edge(k,h)
            town.sites[f'west-stop-{s}']=[h,'bus',stops[s]+'バス停']
    corner=town.node(around(7))
    town.edge(last,corner)
    town.edge(corner,town.junction[7,-413])
    return [l for l,*_ in c.sites]


def threshold(w,lot,s,sign,drop):
    c=cape()
    r=rng('terrace',lot.id)
    m=Mesh()
    W=lot.width*.5+.618
    # Work in the coordinate system of the level shopfront. The verge curves,
    # so apron corners are cut from the actual road boundary one by one.
    origin=lot.front
    H=lot.setback
    m.box((0,(lot.depth+.822-.836)*.5,-4.514),(W*2,lot.depth+1.658,9.026),STONEWALL,True,top=('bfae9c',DIRT))
    mouth=1.505 if drop else W
    def edge(x):
        a=s+x*sign
        for j in range(3):
            q=rotpt(vsub(c.pos(a,sign*4.08),origin),-lot.yaw)
            a+=(x-q[0])*sign
        return x,q[1],q[2]+.008
    if not drop:
        lip=-1.391 if s==316 else -1.224
        m.box((0,(-.829+lip)*.5,-.391),(W*2,-.823-lip,.786),STONEWALL,True,top=('c0b6a6',TILE))
        for x1,x2 in pairs(steps(-W,W,.655)):
            p,q=edge(x1),edge(x2)
            f=(x1,lip,.003)
            g=(x2,lip,.003)
            m.slab([p,q,g,f],.776,('c0b6a6',TILE),STONEWALL,True)
    else:
        n=ceil(drop/.168)
        for j in range(n):
            f=1-j/n
            z=drop*f
            dy=(H-.815)/n
            y=-H+(j+.5)*dy
            m.box((0,y,z-.157),(2*mouth,dy+.002,.312),GRANITE,True)
            m.box((0,y-dy*.312,z+.008),(2*mouth,.031,.019),ENAMEL)
            for a in (-1,1):
                m.box((a*mouth,y,z-.771),(.264,dy+.012,2.117),STONEWALL,False)
                if not j%3:m.post(a*mouth,y,z+.134,.776,.027,TEAL)
        for a in (-1,1):
            m.rod((a*mouth,-H,drop+.92),(a*mouth,-.838,.999),.041,CREAM)
            railing(m,a*mouth if a>0 else -W,W if a>0 else -mouth,-.792,0,.766,TEAL)
        m.box((0,-1.116,.014),(mouth*2,.564,.063),GRANITE,True)
    for i in (-1,1):
        x=i*(W-.172)
        m.box((x,lot.depth*.55,.317),(.174,lot.depth+.309,.637),STONEWALL,False)
        m.box((x,lot.depth*.55,.661),(.233,lot.depth+.393,.061),QUAY)
    w.put(lot.id+'/foundation',m,'roads',lot.id,'west',5,origin,lot.yaw)
    if s==316:
        from glasswork import workshop
        workshop(w,lot)
    if not drop:
        x=W-.578
        # A level stone shoe under each planter bridges the apron crossfall.
        z=max(0.,edge(x)[2])*.76+.016
        foot=Mesh()
        foot.post(x,-1.58,z-.437,.437,.297,GRANITE,8)
        w.put(lot.id+'/plinth',foot,'petals',lot.id,'west',False,origin,lot.yaw)
        w.place('pot/'+str(s%16),rotpt((x,-1.58,z),lot.yaw,origin),lot.yaw,1.17,'petals')
    else:
        w.light(c.pos(s,6.847,1.056),'ffbd69',88)


def windroad(w):
    c=cape()
    r=rng('west coast')
    m=Mesh(); d=Mesh()
    def land(s,sign,gap,threshold=0):
        return any(abs(s-ss)<l.width*.5+gap and sign==direction for l,ss,direction,level in c.sites)
    def strip(x,y,o,p,h,mat,nav=False):
        ring=[c.pos(x,o,h),c.pos(y,o,h),c.pos(y,p,h),c.pos(x,p,h)]
        m.face(ring,mat)
        if nav:m.surface(ring)
    # Sea-facing parapet has an interruption for every flight down to a lower shop.
    limits=[0.,c.L]
    for l,s,sign,drop in c.sites:limits.extend((s-l.width*.5-1.24,s+l.width*.5+1.24))
    for a,b in pairs(exact_steps(0,c.L,1.135,limits)):
        q=(a+b)*.5
        strip(a,b,-4.112,4.112,.001,('6c6d79',ROAD),True)
        strip(a,b,-4.106,-3.076,.009,('4b997f',ROAD))
        for sign in (-1,1):
            x=sign*3.036
            strip(a,b,x-.063,x+.063,.016,MARKS)
            outer=sign*4.106
            A,B=c.pos(a,outer),c.pos(b,outer)
            m.face([vadd(A,(0,0,-5.369)),vadd(B,(0,0,-5.369)),B,A],STONEWALL)
        if int(a/4.71)%2==0:strip(a,b,-.053,.054,.012,'efb559')
        if 4.2<q<c.L-3.24:
            if not land(q,1,1.235):
                strip(a,b,3.891,4.109,.119,QUAY)
                A,B=c.pos(a,4.014),c.pos(b,4.014)
                parapet(d,[A,B],.874,ENAMEL,.452,.061,True,False)
                if int(a/2.03)!=int(b/2.03):d.post(*A,.903,.046,ENAMEL)
            elif not any(abs(q-ss)<1.944 and direction==1 for _,ss,direction,_ in c.sites):
                A,B=c.pos(a,4.016),c.pos(b,4.016)
                parapet(d,[A,B],.857,TEAL,.438,.051,True,False)
                d.post(*A,.906,.057,ENAMEL)
            if not land(q,-1,1.216):
                high=.61+1.404*(.5+.5*sin(q/15.14))**.573
                A=c.pos(a,-4.197,-.149); B=c.pos(b,-4.197,-.149)
                ha=.813+1.404*(.5+.5*sin(a/15.14))**.573
                hb=.813+1.404*(.5+.5*sin(b/15.14))**.573
                F=vadd(A,(0,0,ha)); G=vadd(B,(0,0,hb))
                m.face([A,F,G,B],STONEWALL)
                m.beam(F,G,.317,.169,GRANITE)
                m.surface([F,G,c.pos(b,-4.578,hb-.149),c.pos(a,-4.578,ha-.149)],min(A[2],B[2]),0)
                P=c.pos(a,-6.061,ha-.29); Q=c.pos(b,-6.061,hb-.29)
                U=c.pos(a,-19,-.733); T=c.pos(b,-19,-.733)
                m.face([F,P,Q,G],MOSS)
                m.face([P,U,T,Q],MOSS)
                # At a cut into the bank the high ground must turn back along
                # both sides of the parcel. Close both the stone face and its cap.
                for ss,side,H,K,N in ((a,-1,F,P,U),(b,1,G,Q,T)):
                    if not land(ss+side*.08,-1,1.218):continue
                    for q1,q2 in ((H,K),(K,N)):
                        m.face([q1,q2,vadd(q2,(0,0,-5.476)),vadd(q1,(0,0,-5.476))],STONEWALL)
                        m.beam(q1,q2,.187,.139,GRANITE)
                    base=c.pos(ss+side*.29,-4.878,-.717)
                    m.ell(base,(.823,.88,.89),('897f73',ROCK),1)
                    w.place('bush/'+str(int(ss)%16),vadd(base,(0,0,.692)),c.angle(ss),1.097,'garden')
                    w.place('bush/'+str((int(ss)+4)%16),c.pos(ss+side*.312,-6.327,-.061),c.angle(ss),1.358,'garden')
                m.face([U,vadd(U,(0,0,-3.76)),vadd(T,(0,0,-3.76)),T],STONEWALL)
                if r.random()<.64:w.place('bush/'+str(r.randrange(16)),c.pos(a,-4.979,ha-.12),r.uniform(0,tau),r.uniform(.896,1.711),'garden')
                if not land(q,-1,3.935) and r.random()<.244:
                    tree(w,r.choice(('somei','lemon','keyaki','pine','sakura','maple')),c.pos(a,-5.954,ha-.416),r,r.uniform(.83,1.472))
                if not land(q,-1,4.495) and r.random()<.188:
                    tree(w,r.choice(('pine','keyaki','cypress','cypress')),c.pos(a,-12.472,ha*.357-.896),r,r.uniform(1.165,1.809))
        if int(a/18.742)!=int(b/18.742):
            w.place('prop/drain',c.pos(a,-3.871,.031),c.angle(a),1,'detail')
    for lot,s,sign,drop in c.sites:threshold(w,lot,s,sign,drop)
    from glasswork import flower_bank
    flower_bank(w,c)
    for s in (83.,185.,323.,486.,641.):
        a=c.angle(s)
        w.place('prop/stop',c.pos(s,-3.762,.024),a+pi,1,'street')
        w.light(c.pos(s,-3.512,3.45),'ffdca1',136)
        if s in (323.,486.):
            w.place('prop/bench',c.pos(s-1.744,-3.617,.072),a+pi,.947,'street')
        for i in range(8):
            strip(s+2.324,s+4.323,-2.795+i*.731,-2.463+i*.731,.034,MARKS)
    for s in (43,87,135,169,235,259,307,368,398,448,503,537,607,655):
        w.place('prop/mirror',c.pos(s,3.769,.03),c.angle(s)+.873,1.,'street')
    last=None
    for j,ss in enumerate(steps(9.,c.L-7.986,19.783)):
        s=next((ss+k for k in (0,1.812,-2.31,3.991,-4.75,5.72) if not land(ss+k,-1,.3)),None)
        if not s:continue
        p=c.pos(s,-3.745,.022)
        a=c.angle(s)+pi
        w.place('prop/pole',p,a,1.,'street')
        w.light(c.pos(s,-2.481,5.921),'ffb669',236,.629)
        if last:
            s1=last
            for dy in (-.85,0,.85):
                cable(d,c.pos(s1,-3.745+dy,8.642),c.pos(s,-3.745+dy,8.642),.734,.016,IRON,12)
            cable(d,c.pos(s1,-3.736,6.552),c.pos(s,-3.736,6.552),.596,.028,DARK,12)
        last=s
    for j,s in enumerate(steps(8,c.L-8,15.452)):
        if land(s,1,.831):continue
        w.place('prop/lamp',c.pos(s,3.841,.016),c.angle(s),1,'street')
        w.light(c.pos(s,2.783,4.212),'ffb76d',222,.582)
    for j,s in enumerate(steps(12,c.L-11,1.448)):
        if land(s,1,1.815):continue
        if s<46:continue
        # Low flowering crests outside the rail, punctuated by windswept pines.
        low=r.uniform(.056,.479)
        p=c.pos(s,4.931,-low)
        m.ell(vadd(p,(0,0,-1.231)),(1.253,1.191,1.474),('81796d',ROCK),1,.242,r)
        if r.random()<.791:w.place('bush/'+str(r.randrange(16)),p,c.angle(s),r.uniform(.787,1.546),'garden')
        if j%6==0 and not 284<s<344:
            tree(w,r.choice(('pine','pine','keyaki','lemon','somei')),c.pos(s,7.223,-4.078),r,r.uniform(.776,1.137))
    w.put('windroad/paving',m,'roads',bundle='west')
    w.put('windroad/joinery',d,'street',bundle='west')
    w.view('windroad','風鈴坂 · 海岸巴士',c.pos(320.11,-3.664,.062),c.pos(305.234,.235,1.689))
    w.view('lookout','西岬 · 灯影',c.pos(502.233,2.742,.043),c.pos(481.479,.074,1.938))



def slope_bus(w):
    c=cape()
    # Each turnaround is confined to the existing circular terminal apron.
    path=[]
    last=None
    for f in (1,-1):
        start,end=(0,c.L) if f==1 else (c.L,0)
        stops=[83,185,323,486,641]
        if f<0:stops.reverse()
        piece=road_route(w,'toward',lambda s:c.pos(s,f*1.344,.036),[(start,0)]+[(s,5.272) for s in stops]+[(end,0)],6.244,1.122)
        t0=path[-1][0] if path else 0
        length=path[-1][5] if path else 0
        for t,x,y,z,a,l in piece[(1 if path else 0):]:
            path.append([t+t0,x,y,z,a,length+l*f])
        base=c.pos(end,0,.036)
        a=c.angle(end)+(pi if f<0 else 0.)
        radius=3.26
        u0=6.216
        def delta(x):return 1.344+(radius-1.344)*(.5-.5*cos(x/u0*pi))
        points=([(x,delta(x)) for x in steps(0,u0,.307)[:-1]]+
                [(u0+radius*cos(b),radius*sin(b)) for b in steps(pi/2,-pi/2,.084)[:-1]]+
                [(x,-delta(x)) for x in steps(u0,0,.307)])
        for k in range(1,len(points)):
            length=dist(points[k],points[k-1])
            speed=min(2.276,sqrt(min(k,len(points)-k)*1.15))
            yaw=frame(points[k-1],points[min(len(points)-1,k+1)])
            path.append([path[-1][0]+length/speed,*rotpt((*points[k],0),a,base),a+yaw,path[-1][5]+length])
    path=norm_route(path)
    w.routes.pop('toward')
    for i,p in enumerate(path):
        a,b=path[max(0,i-4)],path[min(len(path)-1,i+4)]
        p.append(round(atan2(b[3]-a[3],max(.1,b[5]-a[5])),6))
    w.routes['windbell']=path
    for j,s in enumerate((291,636)):
        t=nearest_time(path,c.pos(s,1.344,.036))
        obj=timeline(w,'windbus-'+str(j),'windbell',t,'incline',.386)
        mount(w,obj,'bus/0' if j==0 else 'bus/1',layer='transit')
        for x in (-2.482,2.164):mount(w,obj,'bus/wheel',(x,0,.386),joint='wheel',layer='transit')
        mount(w,obj,civilian(w,'driver',0,'seated'),(3.194,-.508,1.066),pi/2,.941,'step','transit')
        for i in range(3):
            mount(w,obj,civilian(w,'daily',i,'seated'),(-2.433+.994*i,.78,1.056),.01,.954,'step','transit')


def west_headland(w):
    windroad(w)
    slope_bus(w)
    c=cape();r=rng('evening walk')
    for j,s in enumerate((73.149,133.,161.327,244.641,299.717,324.885,375.034,480.19,511.34,566.635,624.751)):
        side=r.choice((-1,1))
        p=c.pos(s,3.435,.024)
        w.place(civilian(w,'daily' if j%2 else 'traveller',j%4),p,c.angle(s)+pi+.17*side,1,'people','岬')
    for j,(a,b) in enumerate(((190,236),(283,335),(392,455),(527,602))):
        label=f'windpass-{j}'
        def shoulder(x):
            # The benches occupy the rear of the green lane at two stops.
            detour=max(.224*clamp(1.953-abs(x-s+1.746)*.607) for s in (323,486))
            return c.pos(x,-3.038+detour,.014)
        duration=promenade_path(w,label,shoulder,a,b,1.163,.259)
        for i in range(3):
            obj=timeline(w,label+'-'+str(i),label,(i+.157)*duration/3,'walk',.983)
            for key,p,joint in walker(w,('daily','artist','traveller')[i],(7,1,3)[i]):
                mount(w,obj,key,tuple(v*.983 for v in p),s=.983,joint=joint,layer='walkers')
    print('Windbell pass',round(c.L,1),'m',len(c.sites),'additional premises',flush=True)

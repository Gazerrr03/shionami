"""Landmarks heard before they are seen: shopping street gateway, streamers and gulls."""
from residents import *
from precinct import pennants
from sacred import karahafu


def glider(w):
    m=Mesh()
    white='fff7e8'
    m.ell((0,0,0),(.223,.068,.067),white,1,axis=(0,0,1))
    m.ell((.164,0,.061),(.081,.062,.069),white,1)
    m.rod((.214,0,.044),(.317,0,.028),.026,'e9a332',6,.008)
    for s in (-1,1):
        m.ell((.196,s*.054,.076),(.011,.007,.012),DARK,0)
        m.face([(-.112,0,.011),(-.286,s*.089,.02),(-.34,0,.023)],'dddcd5')
    w.add('gull/body',m,'birds')
    for s in (-1,1):
        m=Mesh()
        profile=[(-.114,.029,.014,.221),(-.101,.218,.092,.208),(-.063,.354,.101,.164),(-.119,.541,.068,.126),
                 (-.192,.644,.049,.062),(-.22,.699,.044,.023)]
        for i,((x,y,z,L),(X,Y,Z,K)) in enumerate(pairs(profile)):
            for j in range(3):
                dye=(('b9c5ca','ccd6da','e0e5e2') if i<3 else ('353644','434857','eff3ec'))[j]
                a,b=j/3,(j+1)/3
                ring=[(x+L*a,s*y,z+.023*sin(a*pi)),(x+L*b,s*y,z+.023*sin(b*pi)),(X+K*b,s*Y,Z+.023*sin(b*pi)),(X+K*a,s*Y,Z+.023*sin(a*pi))]
                m.slab(ring if s>0 else ring[::-1],.015,dye,white)
            for k in range(4):
                a=k/4
                q=(lerp(x,X,a),s*lerp(y,Y,a),lerp(z,Z,a))
                m.face([q,vadd(q,(-.025,.037*s,0)),vadd(q,(.059,.032*s,.015))],white if i<3 else DARK)
        w.add('gull/wing'+('l' if s<0 else 'r'),m,'birds')


def breeze(w):
    # Closed curves in open water, with speed parameterized by arc length.
    rows=[]
    prev=None
    total=0.
    for a in steps(0,tau,.008):
        x=166.+374*sin(a)-63*(1-cos(a))
        y=-253.-119*(1-cos(a))+51.571*sin(a)
        yaw=atan2(-119*sin(a)+51.571*cos(a),374*cos(a)-63*sin(a))
        if prev:total+=dist(prev,(x,y))
        prev=(x,y)
        rows.append([total/5.563,x,y,.034,yaw,total])
    w.routes['ferry']=norm_route(rows)
    timeline(w,'liner','ferry',0,'ship')
    glider(w)
    r=rng('umineko')
    # Loose schools over the breakwater and beaches. The height of the turns
    # is independent of flapping so birds can briefly glide in the sea breeze.
    for j,(x,y,rx,ry,h,count) in enumerate(((-171,-139,99,52,18,13),(-249,-56,47,29,11,7),(-28,-97,59,37,12,9),
              (132,-91,115,45,11.5,10),(328,-42,72,36,10.1,10),(-83,-163,47,28,24,8),
              (29,-327,215,71,31,13),(-173,-196,38,21,6.3,6),(220,-29,27,31,13,7))):
        for i in range(count):
            H=h+r.uniform(-3.478,3.946)
            a1=r.uniform(-.219,.191)
            curve=[]
            R=r.uniform(.781,1.112)
            c=cos(a1);s=sin(a1)
            for a in steps(0,tau,.072):
                X=rx*cos(a)*R
                Y=ry*sin(a)*R
                z=H+1.47*sin(2*a+j)+1.436*cos(3*a+i*.184)
                angle=atan2(ry*cos(a),-rx*sin(a))+a1
                curve.append([x+X*c-Y*s,y+Y*c+X*s,max(z,3.22),angle])
            rows=[]
            total=0
            speed=r.uniform(6.83,10.02)
            for n,p in enumerate(curve):
                if n:total+=dist(p[:3],curve[n-1][:3])
                rows.append([total/speed,*p,total])
            label='gull-%d-%d'%(j,i)
            w.routes[label]=norm_route(rows)
            obj=timeline(w,label,label,r.uniform(.04,.974)*rows[-1][0],'gull')
            size=r.uniform(.905,1.362)
            mount(w,obj,'gull/body',s=size,layer='birds')
            for side in ('l','r'):
                mount(w,obj,'gull/wing'+side,s=size,joint='wing'+side,layer='birds')


def carp(w):
    # Hollow windsocks with a binding around the mouth, hand-laid scales and a
    # forked tail. The origin of each is its swivel on the hanging line.
    for idx,color in enumerate(('254363','be3d3b','358391','e57f38','557c4f')):
        m=Mesh()
        def shape(f,a):
            radius=.179*(1+.13*sin(f*pi)-.419*f)
            x=.355+1.643*f
            y=radius*cos(a)+sin(f*5.927)*.053
            z=-.219-.297*f+.057*sin(f*7.445)+sin(a)*radius
            return (x,y,z)
        for i in range(20):
            a=tau*i/20
            b=a+tau/20
            for j in range(12):
                x0=j/12; x1=(j+1)/12
                c=color if j not in (0,3) else ENAMEL
                if j==4:c=GOLD
                ring=[shape(x0,a),shape(x0,b),shape(x1,b),shape(x1,a)]
                m.face(ring,(c,BRUSH))
                if j>=5 and (j+i)%2==0:
                    points=[shape(x0+.05*sin(k*pi/4),a+(k/4)*(b-a)) for k in range(5)]
                    m.line(points,.009,ENAMEL,4)
            v=shape(1,a);q=shape(1,b)
            m.face([v,q,(2.118+.236*abs(sin(b)),q[1]*1.287,q[2]+.114*sin(b)),
                    (2.118+.236*abs(sin(a)),v[1]*1.287,v[2]+.114*sin(a))],color if i%3 else ENAMEL)
        m.loop((.355,0,-.219),.178,.018,RED if idx==0 else ENAMEL,18,'x')
        for s in (-1,1):
            m.rod((0,0,0),(.355,s*.164,-.186),.009,ENAMEL,5)
            y=s*.174+.047
            m.rod((.582,y,-.186),(.582,y+s*.023,-.186),.108,'efc964',13)
            m.rod((.582,y+s*.023,-.186),(.582,y+s*.029,-.186),.072,INDIGO,13)
            m.ell((.576,y+s*.037,-.169),(.017,.013,.017),ENAMEL,0)
        w.add('satsuki/carp'+str(idx),m,'birds',4)
    r=rng('koi')
    for k in (0,1,2,4,6):
        m=Mesh()
        for j,v in enumerate(steps(V[k]+16,V[k+1]-11,14.7)):
            a=pt(33.312,v,Z[k]+6.74)
            b=pt(67.64,v,Z[k]+7.619)
            for u,p in ((33.312,a),(67.64,b)):
                # The end posts use the same variable rise as the path below.
                profile=link_profile(k,36 if u<50 else 65)
                low=np.interp(v,[q[0] for q in profile],[q[1] for q in profile])
                m.post(p[0],p[1],low,p[2]-low+.14,.074,TEAL,7)
                m.ell(p,(.118,)*3,BRASS,1)
            cable(m,a,b,1.298,.022,IRON,26)
            for i in range(13):
                f=(i+.5)/13
                x,y,z=along(a,b,f)
                w.place('satsuki/carp'+str((i*3+j)%5),(x,y,z-4*1.298*f*(1-f)),r.uniform(-1.291,-.964),r.uniform(.762,1.234),'flags','',f'koi-{k}-{j}-{i}')
        w.put(f'satsuki/{k}',m,'landmark',bundle='birds')


def shopping_street(w):
    # A sign spanning the gently curved, pedestrian-only sun street. The lights
    # hang clear of a fire engine and do not cover the doorway of any shop.
    # A projecting second-floor railing can reach 3.54 m from the centre.
    # Keep the posts inside that line and return each arm towards the lane.
    # The complete lanterns leave a 4.73 m wide opening between their rims.
    post=3.075
    radius=.274
    lamp_x=2.365+radius
    for number,u in enumerate((-144.131,-46.88,6.98)):
        m=Mesh()
        for s in (-1,1):
            m.box((s*post,0,2.876),(.269,.309,5.762),TEAL,False)
            m.box((s*post,0,.437),(.476,.499,.871),CLINKER)
            for h in (.87,3.32,3.72,5.17):m.box((s*post,0,h),(.376,.395,.124),GOLD)
            m.beam((s*post,0,4.094),(s*2.48,0,5.183),.142,.178,TEAL)
            for q in (-1,1):
                m.beam((s*post,0,4.73),(s*lamp_x,q*.622,4.73),.049,.071,DARK)
                m.post(s*lamp_x,q*.622,4.4,.318,.017,DARK)
                lantern(m,(s*lamp_x,.622*q,4.057),radius,('ff6137',LIGHT))
        m.box((0,0,5.816),(7.907,.379,1.416),TEAL)
        for a in (0,pi):
            with m.at((0,0,0),a):
                print_at(m,(0,-.195,5.826),7.686,1.223,'風 待 銀 座 商 店 街',ENAMEL,TEAL,'brush',
                         sub='K A Z E M A C H I     G I N Z A',lit=True)
        karahafu(m,m,0,-.303,6.473,4.285,.786,.812,('486e7b',METAL),TEAL)
        w.put(f'ginza/arch{number}',m,'landmark',bundle='public',ao=6,p=road(1,u,0,.05),yaw=yaw_at(u,V[1])+pi/2)
    m=Mesh()
    for j,u in enumerate((-139.611,-130.21,-120.437,-110.724,-101.138,-84.172,-72.316,-60.438,-49.924)):
        a=road(1,u,-3.782,5.206)
        b=road(1,u,3.782,5.206)
        for p in (a,b):
            m.post(*vsub(p,(0,0,5.157)),5.461,.052,TEAL)
            m.ell(vadd(p,(0,0,.348)),(.123,)*3,BRASS)
        if j%3:
            cable(m,a,b,.663,.013,BRONZE,13)
            for i in range(11):
                v=(i+.5)/11
                x,y,z=along(a,b,v)
                h=z-4*v*(1-v)*.663
                m.post(x,y,h-.194,.196,.012,DARK)
                lantern(m,(x,y,h-.347),.164,('fa5a3c' if i%3 else 'fff8d4',LIGHT))
                if i%5==2:w.light((x,y,h-.637),'ff9858',113,.618)
        else:pennants(m,a,b,15,.527)
    w.put('ginza/lanterns',m,'street',bundle='public',ao=False)
    w.view('ginza','風待銀座 · 商店街',road(1,-147.428,-.79,.061),road(1,-127.32,.751,2.4))


def hanabira(w):
    # Rotating, curled, notched petals, drifting in the lee of the cherry trees.
    # Clouds are sparse by the harbour and denser on the wooded hill and cape.
    for i in range(5):
        m=Mesh()
        color=ink(('f7a1b6','ffc4da','ffe1e3','ffede1','ffdae1')[i],LEAF)
        leaf=[(-.019,0,0),(-.006,-.011,.002),(.012,-.014,.008),(.024,-.007,.008),
              (.017,0,.006),(.023,.007,.011),(.008,.013,.007),(-.007,.009,.003)]
        for j,p in enumerate(leaf):m.face([(0,0,-.002),leaf[j-1],p],color)
        w.add('petal/'+str(i),m,'garden')
    serial=0
    for rec in tuple(w.records):
        if rec[0] not in ('tree/somei','tree/sakura'):continue
        key,x,y,z,a,sx,sy,sz,layer,zone,_=rec
        if y>452 and zone!='summit':continue
        brush=rng('blizzard',x,y)
        n=23 if x<-421 or zone.startswith('site-grove-') else 8 if zone else 5
        for j in range(n):
            angle=brush.uniform(0,tau)
            radius=brush.uniform(.77,3.061)*sx
            p=(x+radius*cos(angle),y+radius*sin(angle),z+.05)
            serial+=1
            w.place('petal/'+str(brush.randrange(5)),p,angle,brush.uniform(.63,1.371),'petals',zone,'sakura-'+str(serial))


def yacht(w,i):
    from port import deck_hull, ring_buoy
    m=Mesh()
    bright='fff9e8'
    shadow='e6edf1'
    body=('1c617b','a74b38','336363','d28e27')[i]
    deck_hull(m,0,body,bright,('ca995d',PLANK),.901)
    m.box((-.124,0,.973),(4.27,2.569,.482),bright)
    m.box((-.165,0,1.328),(3.031,1.853,.406),('4a7490',GLASS))
    m.box((-.165,0,1.55),(3.182,1.978,.104),bright)
    ring_buoy(m,-1.617,-1.303,1.171,.229)
    m.post(.624,0,1.57,13.654,.072,bright,8,.051)
    m.rod((.624,0,2.372),(-4.061,-.821,2.34),.055,bright,6)
    for x,y,h in ((5.217,0,1.384),(-4.987,0,.981),(-.23,1.747,.97),(-.23,-1.747,.97)):
        m.rod((x,y,h),(.624,0,14.7),.022,IRON,4)
    for side in [-1,1]:
        def at(a,b):
            if side<0:
                return (.583-(4.619*b+.145)*(1-a),-.811*(1-a)*(b+sin(pi*b)*.78),2.439+12.617*a)
            return (.812+(4.207*b+.071)*(1-a),-.16-.613*sin(pi*b)*(1-a),1.867+11.126*a+b*(1-a)*.372)
        for j in range(14):
            a=j/14; d=(j+1)/14
            c=body if j==7 or (j>=11 and i in (1,2) and side<0) else bright
            for k in range(8):
                b=k/8; e=(k+1)/8
                m.face([at(a,b),at(d,b),at(d,e),at(a,e)],shadow if k in (0,7) and c==bright else c)
            if j and j%3==0:m.rod(at(a,0),at(a,.94),.013,shadow,4)
    m.face([(.614,0,15.244),(.614,0,14.691),(-.719,.114,14.768)],'db4537')
    w.add('boat/jib'+str(i),m,'marine',7)


def regatta(w):
    from port import wake
    for i in range(4):yacht(w,i)
    m=Mesh();wake(m,15.17,1.29)
    w.add('boat/spray',m,'marine')
    # Keep the sailing club well inside the outer ferry circuit. Separate
    # courses for the juniors and the white ocean racers off the headland.
    for j,(x,y,dx,dy,s,n) in enumerate(((174,-149,163,30,.98,8),(-449,-214,88,26,1.063,5))):
        route='yacht-course-'+str(j)
        length=0.
        rows=[]
        for a in steps(0,tau,.015):
            q=(x+dx*cos(a),y+dy*sin(a),.025)
            if rows:length+=dist(q,rows[-1][1:4])
            turn=atan2(dy*cos(a),-dx*sin(a))
            rows.append([length/3.411,*q,turn,length])
        w.routes[route]=norm_route(rows)
        for i in range(n):
            start=rows[-1][0]*((i+.216+.194*sin(1.58*i))/n)
            scale=s*(.842+.114*cos(2.64*i))
            obj=timeline(w,'race-%s-%s'%(j,i),route,start,'ship')
            mount(w,obj,'boat/jib'+str(i%4),s=scale,layer='boats')
            mount(w,obj,'boat/spray',(-4.433*scale,0,.034),s=scale,layer='boats',joint='wake')

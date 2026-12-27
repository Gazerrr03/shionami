"""Special parcels. Each site owns its approach, canopy, lights and human-scale anchors.
The same site frame transforms landscape, building kits, activity points and cameras.
"""
from shapely.geometry import Point
from port import *
from rooms import table, chair, cup, lamp, vase, shelves, books, fusuma, mat_area, bed

JASPER=('347970',METAL)
KAWARA=('43516a',SLATE)
MOSS=('86aa62',GRASS)
CLINKER=('b66447',BRICK)
PLASTER=('f8ebd3',LIME)
ENAMEL='f5efd5'
BOARDWALK=('b68a62',PLANK)
LANTERN=('ffda91',LIGHT)
RATTAN=('cda378',PLANK)
NAMES=dict(fish='風待漁港 朝市',station='風待町駅',beach='白砂 海の家',canalpark='せせらぎ親水公園',
    garden='しおさい花園',boatworks='潮見造船所',cinema='星の座',elementary='東浜小学校',nursery='みかん保育園',
    library='市立風待図書館',square='海鳥広場',clinic='風待総合診療所',court='西岬テニスコート',
    terrace='月見台',school='県立花見坂高校',field='花見坂運動場',onsen='山吹温泉',grove='花見の森',
    orchard='みかん園',shrine='風守神社',observatory='海の星天文台',wood='潮騒の森',pagoda='光明寺三重塔',
    tea='空見茶寮',farm='丘の市民農園')


class Site:
    def __init__(self,w,b):
        self.b=b
        self.id='site-'+b.special+'-'+b.name
        self.r=rng(self.id)
        self.w=w
        self.kind=b.special
        self.name=NAMES[b.special]
        self.m,self.d=Mesh(),Mesh()
        v=(b.v1+b.v2-3.173)/2
        self.o=pt(b.u,v,b.z-.012)
        self.a=yaw_at(b.u,v)
        self.poly=make_poly(b.u1,b.u2,b.v1,b.v2-(3.5 if b.special in ('orchard','wood') else 3.173))
        self.stairs=[LineString([warp(u,v) for v in steps(b.v1,b.v2,1.75)])
                     for u in (b.a,b.b) if b.band>=4]
        self.footprints=[]
        self.root=rotpt(vsub(pt(b.u,b.v1,b.z),self.o),-self.a)
        self.entry=rotpt(vsub(pt(b.u,b.v1+3.7,b.z),self.o),-self.a)
        self.viewpoints={}

    def pt(self,x,y,z=0):
        return rotpt((x,y,z),self.a,self.o)

    def rebase(self,x,y):
        self.o=self.pt(x,y)
        self.root=vsub(self.root,(x,y,0))
        self.entry=vsub(self.entry,(x,y,0))

    def keep(self,x,y,width,depth):
        self.footprints.append((x,y,width*.5,depth*.5))
        poly=Polygon([self.pt(x+dx*width/2,y+dy*depth/2)[:2] for dx,dy in ((-1,-1),(1,-1),(1,1),(-1,1))])
        if poly.difference(self.poly).area>.3:
            raise ValueError((self.id,'building outside pad',poly.difference(self.poly).area))

    def valid(self,x,y,r=.45):
        front=LineString([self.root[:2],self.entry[:2]])
        return (self.poly.contains(Point(*self.pt(x,y)[:2]).buffer(r))
            and all(abs(x-a)>c+r or abs(y-b)>d+r for a,b,c,d in self.footprints)
            and front.distance(Point(x,y))>1.+r)

    def place(self,key,x,y,z=0,a=0,s=1,layer='street',actor=''):
        self.w.place(key,self.pt(x,y,z),self.a+a,s,layer,self.id,actor)

    def light(self,x,y,z,c='ffc178',power=104,size=.66):
        self.w.light(self.pt(x,y,z),c,power,size)

    def plant(self,x,y,kind='keyaki',s=1.,fall=False):
        if not self.valid(x,y,.31):
            return
        # Upper landings look down into the adjacent crown. Pull large trees
        # away from side paths so the pedestrian's eye clears the branches.
        p=self.pt(x,y,-.006)
        axis=min((lane.distance(Point(*p[:2])) for lane in self.stairs),default=1e6)
        tree(self.w,kind,p,self.r,s,self.id,fall,clearance=max(1.25,axis-1.227))
        # The trunk kit owns its collision ring, including after replanting.
        self.footprints.append((x,y,.34,.34))

    def bush(self,x,y,s=1,z=0):
        self.place('bush/'+str(self.r.randrange(16)),x,y,z,self.r.uniform(0,tau),s,'garden')

    def border(self,kinds=('aoba','lemon','keyaki','somei'),spread=5.6,dense=False):
        b=self.b; r=self.r
        for i in range(3):
            half=(b.v2-3.68-b.v1)
            length=b.u2-b.u1 if i==2 else half
            for t in steps(1.3,length-2,1.84):
                jitter=r.uniform(.58,1.67)
                u,v=((b.u1+jitter,b.v1+t) if i==0 else (b.u2-jitter,b.v1+t) if i==1 else (b.u1+t,b.v2-3.7-jitter))
                x,y,_=rotpt(vsub(pt(u,v,b.z),self.o),-self.a)
                if not self.valid(x,y,.44): continue
                if r.random()<(1.84/spread if i==2 or dense else 1.26/spread):
                    self.plant(x,y,r.choice(kinds),r.uniform(.76,1.18) if dense else r.uniform(.55,.98),True)
                else:self.bush(x,y,r.uniform(.8,1.94))

    def marker(self,x,y,a=0.,color=TEAL,subtitle=''):
        with self.m.at((x,y,0),a):
            for s in (-1,1): self.m.post(.827*s,0,0,1.45,.056,BLACKWOOD,8)
            self.m.box((0,0,1.106),(1.964,.129,.67),BLACKWOOD,False)
            print_at(self.m,(0,-.067,1.114),1.876,.563,self.name,ENAMEL,color,'sign',sub=subtitle)

    def person(self,x,y,a=0,style='daily',z=.005,action='standing'):
        self.w.people.append((self.pt(x,y,z),self.a+a,style,action,self.id))

    def view(self,key,name,p,target):
        self.w.view(key,name,self.pt(*p),self.pt(*target))

    def save(self):
        self.w.put(self.id,self.m,'landmark',self.id,'public',7,self.o,self.a)
        self.w.put(self.id+'/details',self.d,'craft',self.id,'craft',5,self.o,self.a)
        self.w.precincts.append(dict(id=self.id,kind=self.kind,name=self.name,
            center=rnd(self.o),front=rnd(self.pt(*self.entry)),yaw=round(self.a,6),
            **self.viewpoints))


def clockface(m,x,y,z,r,rim=TEAL,*,clock):
    m.rod((x,y+.02,z),(x,y-.112,z),r,rim,36)
    m.rod((x,y-.114,z),(x,y-.13,z),r*.915,('fff5dc',LIGHT),36)
    m.loop((x,y-.139,z),r*.91,r*.022,BRASS,40,'y')
    for j,(c,s) in enumerate(circle(60)):
        big=j%5==0
        m.rod((x+c*r*(.708 if big else .829),y-.153,z+s*r*(.708 if big else .829)),
              (x+c*r*.873,y-.153,z+s*r*.873),r*(.026 if big else .007),INDIGO,5)
    # A common, continuous movement drives all the dials in town.
    w,o,angle,zone=clock
    for j,(length,width,col) in enumerate(((.588,.052,INDIGO),(.845,.034,INDIGO),(.804,.009,RED))):
        hand='clock-'+str(j)
        if hand not in w.meshes:
            h=Mesh()
            h.rod((0.,0.,-.095),(0.,0.,length),width,col,9,width*.61)
            if j==2:h.loop((0,0,-.086),.031,.008,RED,10,'y')
            w.add(hand,h,'craft')
        pos=rotpt(m.pt((x,y-.155-r*(.05+.075*j),z)),angle,o)
        w.place(hand,pos,angle+m.yaw,r,'craft',zone,hand)
    m.rod((x,y-.133,z),(x,y-.157-r*.231,z),r*.076,BRASS,12)


def lanterns(t,a,b,n,sag=.462,pattern=('ee5136','ffefc4'),radius=.148):
    m=t.d
    cable(m,a,b,sag,.016,DARK,n*2)
    for i in range(n):
        k=(i+.5)/n
        x,y,z=along(a,b,k)
        z-=4*sag*k*(1-k)
        m.post(x,y,z-.178,.179,.012,DARK,4)
        lantern(m,(x,y,z-.291),radius,ink(pattern[i%len(pattern)],LIGHT))
        if i%4==1:t.light(x,y,z-.477,pattern[i%len(pattern)],47,.479)


def pennants(m,a,b,n,sag=.58):
    cable(m,a,b,sag,.012,IRON,n*2)
    delta=unit(vsub(b,a))
    for j in range(n):
        v=(j+.5)/n
        x,y,z=along(a,b,v)
        z-=4*sag*v*(1-v)
        dx,dy=delta[0]*.142,delta[1]*.142
        m.face([(x-dx,y-dy,z),(x+dx,y+dy,z),(x+.038*sin(v*21),y-.093,z-.421+.068*cos(v*61))],
               (('e46a48','efd47b','6b9baf','e4e7d1','4d9187')[j%5],BRUSH))


def railing(m,x1,x2,y,z=0,h=.948,c=TEAL):
    m.block(((x1+x2)/2,y,z+h*.5),(x2-x1,.1,h))
    for a in steps(x1,x2,1.846):
        m.post(a,y,z,h,.048,c,7)
    for a in steps(x1,x2,.252):
        m.post(a,y,z+.164,h-.174,.015,c,5)
    for b in (h,.156):
        m.rod((x1-.044,y,z+b),(x2+.044,y,z+b),.037 if b<h else .057,c,8)


def lightwell(m,x,y,z,w,h,trim=CREAM,n=3,pane=GLAZED,hbar=.75):
    a=x-w*.5; b=x+w*.5
    m.face([(a,y,z),(b,y,z),(b,y,z+h),(a,y,z+h)],pane)
    for i in range(n+1):
        m.box((a+i*w/n,y-.027,z+h*.5),(.087 if not i%n else .043,.101,h+.035),trim)
    for q in (0,hbar,1):
        m.box((x,y-.033,z+h*q),(w+.056,.094,.063 if q==hbar else .119),trim)
    m.box((x,y-.071,z-.07),(w+.236,.281,.098),trim)


def arch(m,x,y,z,r,rise,trim=ENAMEL,glass=GLAZED,bar=True):
    pts=[(x+r*cos(pi*i/18),y,z+rise*sin(pi*i/18)) for i in range(19)]
    if glass: m.face(pts,glass)
    for a,b in pairs(pts): m.beam(a,b,.176,.166,trim)
    m.box((x,y,z),(r*2+.19,.195,.116),trim)
    if bar:
        for i in range(1,6):m.beam((x,y,z),pts[i*3],.041,.041,trim)


def gallery(m,x,y,z,length,width,height,trim=BLACKWOOD,roof=JASPER,spacing=3.25):
    # Cantilevered canopy, underside purlins and a rain gutter.
    for c in steps(x-length/2+.17,x+length/2-.17,spacing):
        m.box((c,y-width+.25,z+height*.5),(.128,.128,height),trim,False)
        m.box((c,y-width*.5,z+height-.063),(.146,width,.162),trim)
        for s in (-1,1):
            m.beam((c,y-width+.25,z+height-.739),(c+.614*s,y-width+.25,z+height-.08),.076,.102,trim)
    m.box((x,y-width+.25,z+height-.131),(length,.119,.175),trim)
    m.slab([(x-length*.5,y-width,z+height+.087),(x+length*.5,y-width,z+height+.087),
            (x+length*.5,y+.083,z+height+.52),(x-length*.5,y+.083,z+height+.52)],.159,roof,trim)
    m.rod((x-length*.5,y-width-.031,z+height+.024),(x+length*.5,y-width-.031,z+height+.024),.062,roof,8)
    for c in steps(x-length*.5+.81,x+length*.5-.81,4.6):
        m.box((c,y-width*.5,z+height-.093),(1.26,.133,.081),('ffe6a7',LIGHT))


def pavilion(t,cx,cy,w,d,levels=1,h=3.78,wall=PLASTER,trim=TEAL,roof=JASPER,
             open_rear=False,doors=True,shape='hip',floor=('e7d3af',TILE),bay=3.7,sills=.768,over=.826,rise=2.18,service=False):
    # Long-span hall with masonry piers, actual glazed openings, clear central doors,
    # separately modelled soffit and continuous timber framing at each storey.
    t.keep(cx,cy,w,d)
    m=t.m; q=t.d
    A=w/2; B=d/2; H=levels*h+.127
    with m.at((cx,cy,0)),q.at((cx,cy,0)):
        for i in range(levels):
            z=i*h+.12
            if i==0:m.box((0,0,z-.118),(w+.403,d+.403,.237),GRANITE,True,top=floor)
            else:
                # Straight stairs along the back wall, stacked in the same direction.
                d0=d-2.84
                run=min(w-3.15,6.15)
                m.box((0,-1.272,z-.095),(w,d-2.544,.19),PLASTER,True,top=floor)
                m.box((run/2+(w-run)/4,B-1.272,z-.095),((w-run)/2,2.544,.19),PLASTER,True,top=floor)
                m.box((-run/2-(w-run)/4,B-1.272,z-.095),((w-run)/2,2.544,.19),PLASTER,True,top=floor)
                n=ceil(h/.169)
                for j in range(n):
                    x=-run/2+run/n*(j+.5)
                    ht=z-h+h*(j+1)/n
                    m.box((x,B-1.302,ht-.097),(run/n+.015,1.95,.194),RATTAN,True,top=BOARDWALK)
                for yy in (B-2.269,B-.33):
                    m.rod((-run*.5,yy,z-h+1),(run*.5,yy,z+1),.041,trim)
                    for k in range(0,n,2):
                        m.post(-run*.5+run*(k+.5)/n,yy,z-h+h*(k+1)/n,.938,.024,trim)
                railing(q,-run*.5,run*.5,B-2.54,z,.979,trim)
            for side,(length,depth) in enumerate(((w,B),(d,A),(w,B),(d,A))):
                n=max(3,round(length/bay))
                if n%2==0:n+=1
                l=length/n
                with m.at((0,0,z),side*pi/2),q.at((0,0,z),side*pi/2):
                    y=-depth
                    for j in range(n):
                        x=(j-(n-1)*.5)*l
                        opening=i==0 and j==n//2 and ((side==0 and doors) or (side==2 and open_rear))
                        if service and side==1 and (j==n-1 or (t.kind=='clinic' and not i and j==n//2)):opening=True
                        a=sills if not opening else 0.
                        b=h-.61 if not opening else min(2.857,h-.37)
                        gutter=l*.113 if not opening else max(.123,(l-2.84)*.5)
                        length1=l-2*gutter
                        for k in (-1,1):
                            xx=x+k*(l*.5-gutter*.5)
                            m.box((xx,y,h*.5),(gutter+.003,.222,h),wall,False)
                        if not opening:
                            m.box((x,y,a*.5),(length1,.226,a),wall,False)
                            m.block((x,y,(b+a)/2),(length1,.154,b-a))
                            pane=GLAZED if t.r.random()>.32 else ('f9d9ab',SCREEN)
                            lightwell(m,x,y,a,length1-.062,b-a,trim,max(2,round(length1/.964)),pane)
                            if t.r.random()<.44:
                                q.box((x,y+.12,b-.183),(length1-.046,.05,.365),('d2baa1',BRUSH))
                        else:
                            for k in (-1,1):
                                m.box((x+k*length1*.5,y,b*.5),(.136,.296,b),trim)
                            q.box((x,y-.11,b-.126),(length1,.145,.114),trim)
                        m.box((x,y,(b+h)*.5),(length1,.225,h-b),wall,False)
                        q.box((x+l*.5,y-.103,h*.5),(.129,.137,h),trim)
                    m.box((0,y-.066,h-.076),(length+.249,.266,.186),trim)
            for x in steps(-A+1.67,A-1.67,4.51):
                for y in (-d*.24,d*.24):
                    q.box((x,y,z+h-.302),(1.22,.371,.114),('fff5d6',LIGHT))
        m.box((0,0,H+.007),(w+.35,d+.35,.19),trim,top=roof)
        if shape=='hip':
            with m.at((0,0,0),pi/2),q.at((0,0,0),pi/2):
                gabled(m,q,B,A,H+.125,rise,roof,wall,trim,min(A*.42,B),over,False)
            for x in steps(-A+over,A-over,.565):
                q.beam((x,-B+.087,H-.103),(x,-B-over,H-.178),.091,.123,trim)
        if shape=='flat':
            for s in (-1,1):
                m.box((0,s*B,H+.24),(w+.177,.207,.49),wall)
                m.box((s*A,0,H+.24),(.207,d,.49),wall)
            for x in (-w*.33,w*.32):
                m.box((x,0,H+.595),(2.32,1.71,1.07),WHITE)
                for y in (-.392,.392):q.post(x,y,H+1.13,.084,.351,PANEL,10)
    if service:
        from circulation import service_lift
        bays=max(3,round(d/bay))
        if bays%2==0:bays+=1
        service_lift(t,cx+A,cy+B-d/(2*bays),h,levels)
    return H


def reading_desk(m,x,y,z,r,wide=2.18):
    table(m,(x,y,z),wide,.986,.721,BOARDWALK)
    for s in (-1,1):
        chair(m,(x+s*wide*.29,y+.759,z),c=TEAL)
        m.box((x+s*.47,y+.18,z+.746),(.257,.314,.041),r.choice(('e56948','498b94','f5e0c2')))
        m.box((x+s*.47,y+.18,z+.771),(.237,.301,.008),CREAM)
    m.post(x, y, z+.717,.485,.023,BRASS)
    m.post(x, y, z+1.176,.112,.216,JASPER,10,.124)
    cup(m,x+.051,y-.221,z+.722)


def fountain(t,x,y,scale=1.):
    m=t.m
    with m.at((x,y,0)):
        s=scale
        for z,r,h,c in ((0,3.37,.158,GRANITE),(.158,3.16,.343,PLASTER),(.501,2.97,.036,('55bfc2',WATER))):
            m.post(0,0,z*s,h*s,r*s,c,42)
        m.loop((0,0,.506*s),3.08*s,.107*s,GRANITE,46)
        for z,h,r,r2,c in ((.493,.137,.951,.909,GRANITE),(.63,.4,.731,.402,WHITE),(1.03,.49,.336,.441,WHITE),
                           (1.52,.33,.374,1.595,GRANITE),(1.85,.156,1.595,1.595,PLASTER),(2.006,.669,.224,.175,BRASS),
                           (2.675,.238,.165,.663,BRASS)):
            m.post(0,0,z*s,h*s,r*s,c,24,r2*s)
        for a,b in circle(12):
            m.block((a*2.98*s,b*2.98*s,.244*s),(1.474*s,1.474*s,.488*s))
            pts=[((.714+.112*k)*s*a,(.714+.112*k)*s*b,s*(2.86+.052*k-.01341*k*k)) for k in range(16)]
            m.line(pts,.026*s,('a7e7ea',GLASS),5)
        m.ell((0,0,2.997*s),(.153*s,.153*s,.212*s),BRASS,2)
    t.light(x,y,1.08,'8ef9ff',138,.85)


def park_table(t,x,y,shade1='c24d35',a=0,z=0):
    with t.d.at((x,y,z),a):
        m=t.d
        m.post(0,0,0,.687,.108,TEAL)
        m.post(0,0,.687,.082,.644,BOARDWALK,14)
        m.block((0,0,.384),(1.08,1.08,.768))
        cup(m,.297,0,.77)
        cup(m,-.231,.121,.77)
        for j in range(3):
            with m.at((0,0,0),j*tau/3):chair(m,(0,1.025,0),c=CREAM)
        m.post(0,0,.765,1.985,.036,BLACKWOOD)
        m.post(0,0,2.18,.597,1.641,(shade1,BRUSH),14,.085)
        for j,(u,v) in enumerate(circle(14)):
            dx,dy=circle(14)[j-1]
            m.face([(dx*1.641,dy*1.641,2.18),(u*1.641,v*1.641,2.18),(u*1.641,v*1.641,2.063),(dx*1.641,dy*1.641,2.063)],
                  'fff2d4' if j%2 else shade1)


def bicycle_row(t,x,y,n,a=0):
    for j in range(n):
        dx,dy=rotpt(((j-(n-1)/2)*.81,0,0),a)[:2]
        t.place('prop/bike'+str(t.r.randrange(4)),x+dx,y+dy,0,a+1.272+t.r.uniform(-.131,.131),t.r.uniform(.891,1.04),'props')

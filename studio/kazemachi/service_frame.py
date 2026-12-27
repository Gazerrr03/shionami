"""An inhabited public address occupies a standard house lot.

Measure the street elevation in the carpenter's bay. Make furniture that has
to be round or human-sized in true metres. Both systems use the same central
portal, clear stair landings and street node as the housing survey.
"""
from rooms import *
from nokiba import OLD, HINOKI, SUGI, IVORY, WHEAT, WASHI, COPPER_ROOF

PARCHMENT='fff9e9'
BRICK_RED=('ad5744',BRICK)
JADE='387366'
JADE_PAINT=('80bfb1',BOARD)
BLUESTONE=('596275',STONE)
LINEN=('eae4ca',BRUSH)
ALABASTER=('f5ecd6',LIME)
GRANITE=('91918e',STONE)
GUN='37404a'
OAK=('b07949',PLANK)
ROSEWOOD=('6d3931',PLANK)
BISCUIT=('f3dbab',LIME)
BULB=('fff0c9',LIGHT)
AQUA=('8abac6',GLASS)
RUST='b33d2d'
OXIDE=('497c72',METAL)
ENAMEL='f8ecd4'


def plate(m,p,w,h,text,fg=PARCHMENT,bg=INDIGO,*,sub='',edge=BRASS,style='sign',
          lit=False,vert=False,mode='bare',depth=.062):
    x,y,z=p
    m.box((x,y+depth/2,z),(w+.046,depth,h+.046),edge)
    print_at(m,(x,y-.004,z),w,h,text,fg,bg,style,sub,vert,mode,lit)


def paper(m,p,c='fffae6',a=0,w=.193,h=.275,lines=5,ink='587889'):
    with m.at(p,a):
        m.box((0,0,.0016),(w,h,.0032),c)
        for j in range(lines):
            m.box((0,h*(.324-j*.107),.0036),(w*(.47 if not j else .758),.008 if not j else .003,.001),ink)


def brass_lamp(m,x,y,z,r=.116,metal=GUN):
    # Leave a full stoop and a person's head under the metal shoe.
    z=max(z,SILL+2.045+max(.16,r*1.18))
    m.rod((x,y,z-.13),(x,y-.225,z-.13),.026,metal)
    m.post(x,y-.225,z-.16,.105,.044,metal,8,.088)
    m.ell((x,y-.225,z),(r,r,r*1.18),BULB,2)
    m.post(x,y-.225,z+.095,.069,r*1.22,metal,12,.04)
    m.ell((x,y-.225,z+.17),(.023,.023,.035),BRASS,1)


def ellipse(m,x,y,z,w,h,border,mat,n=24):
    ring=[(x+w*a,y,z+h*b) for a,b in circle(n)]
    m.face(ring,mat)
    m.line(ring+[ring[0]],min(w,h)*.089,border)


def curve(m,center,w,h,mat,width=.066,depth=.123,start=0,end=pi,steps=20):
    # Segmented reveals, not a cylinder placed across the opening.
    x,y,z=center
    pts=[(x+w*cos(t),y,z+h*sin(t)) for t in np.linspace(start,end,steps+1)]
    for a,b in pairs(pts):
        m.beam(a,b,depth,width,mat)


def fan(m,x,y,z,w,h,frame,tone=AQUA,n=6):
    arc=[(x+w*cos(t),y,z+h*sin(t)) for t in np.linspace(0,pi,24)]
    m.face(arc,tone)
    curve(m,(x,y-.024,z),w,h,frame)
    m.box((x,y-.015,z),(2*w,.086,.061),frame)
    for i in range(1,n):
        a=pi*i/n
        m.rod((x,y-.05,z),(x+w*cos(a),y-.05,z+h*sin(a)),.016,frame,6)
    curve(m,(x,y-.05,z),w*.4,h*.4,frame,.034,.046,steps=12)


def cornice(m,x,y,z,w,main,edge,scale=1.):
    for dx,dz,e,d,h,col in ((0,0,0,.214,.174,main),(0,-.129,-.078,.16,.088,edge),
                             (0,.115,.112,.296,.055,edge),(0,.182,.145,.369,.083,main)):
        m.box((x+dx,y-d*scale/2,z+scale*dz),(w+scale*e,d*scale,h*scale),col)
    for u in steps(x-w*.48,x+w*.48,.375):
        m.box((u,y-.132*scale,z-.167*scale),(.096*scale,.183*scale,.095*scale),main)


def flower_box(m,x,y,z,w,trim=WHITE,seed=0):
    r=rng('sill',seed,x,z)
    m.box((x,y,z),(w,.258,.248),trim,top=('604034',DIRT))
    m.box((x,y,z+.085),(w+.08,.297,.057),shade(trim,1.23))
    for s in (-1,1):
        xx=x+s*w*.328
        m.box((xx,y,z-.12),(.053,.306,.049),GUN)
        m.beam((xx,y-.126,z-.122),(xx,y+.165,z-.37),.041,.038,GUN)
    for t in steps(-w/2+.12,w/2-.111,.146):
        yy=y+r.uniform(-.065,.065)
        zz=z+r.uniform(.17,.288)
        m.ell((x+t,yy,zz),(.136,.132,.161),ink(r.choice(GREEN),LEAF),1)
        for i in range(3):
            offset=x+t+r.uniform(-.107,.102), yy-r.uniform(.025,.128),zz+r.uniform(.017,.152)
            m.ell(offset,(.056,.054,.051),ink(r.choice(('ff8b9f','ffdfcb','fff86d','ff695c')),LEAF),0)


class Frame:
    def __init__(self,w,raw,house,scale,num):
        self.w,self.raw,self.h,self.scale=w,raw,house,scale
        self.zone,self.name,self.use=house['id'],house['name'],house['use']
        self.origin,self.yaw,self.count=house['origin'],house['yaw'],house['levels']
        self.prefix='house/civic/'+str(num)
        self.top=SILL+LEVEL*self.count
        self.wall,self.trim,self.roof,self.ridge,self.sign,self.room=map(lambda _:Mesh(),range(6))
        self.random=rng('council',self.zone)
        self.entry=None
        self.wall_tone=IVORY
        self.tour=None

    def point(self,*p):
        return rotpt(p,self.yaw,self.origin,self.scale)

    def light(self,p,power=51,c='ffca87',size=.4):
        self.w.light(self.point(*p),c,power,size)

    def visit(self,action,title,path,target,deck=0):
        # Path entries are foot coordinates, with optional storey index.
        trail=[self.h['door']]
        for x,y,*level in [(0,-3.39),*path]:
            trail.append(rnd(self.point(x,y,SILL+LEVEL*(level or [0])[0])))
        self.tour=dict(id=self.zone,action=action,title=title,path=trail,
                       target=rnd(self.point(*target)),level=deck)

    def view(self,key,name,pos,target):
        self.w.view(key,name,self.point(*pos),self.point(*target))

    def skeleton(self,lower,upper,joint,*,tile=('d9cdb6',TILE),floor=('d2a371',PLANK),shades=True):
        # Reproduce the side and rear holes. The alleys already measured
        # their extractor fans, bars, pipe brackets and clothes rails.
        _,family,num=self.h['kit'].split('/')
        k=int(num)
        old=look(family,k)
        design=(upper,lower,joint,*old[3:])
        self.wall_tone=upper
        r=rng('minka',family,k)
        m,d=self.wall,self.trim
        self.roof.box((0,0,self.top-.069),(2*A+.216,2*D+.216,.192),upper,top=GRANITE)
        for i in range(self.count):
            z=SILL+i*LEVEL
            floor_plate(m,i,floor if i else tile)
            elevation(Mesh(),Mesh(),A,i,0,old,family,k,r)
            for j,(p,a,L) in enumerate([((A,0,0),pi/2,D),((0,D,0),pi,A),((-A,0,0),-pi/2,D)],1):
                with m.at(p,a),d.at(p,a):
                    elevation(m,d,L,i,j,design,family,k,r)
            if i<self.count-1:stair(m,d,i,i==self.count-2)
            for side in (-1,1):
                m.box((side*A,-D,z+1.48),(.214,.225,3.01),joint,False)
                d.box((side*(A-.157),0,z+.087),(.063,2*D-.185,.174),joint)
            d.box((0,D-.165,z+.087),(2*A-.194,.075,.174),joint)
            if i or shades:
                for x,y in ([(0,-1.727)] if i else [(-1.91,-1.989),(.828,1.539),(-2.391,2.03)]):
                    lamp(self.room,(x,y,z+2.81),1 if joint not in (OLD,SUGI) else 2)
        for s in (-1,1):
            x=s*(A-.057)
            d.post(x,-D-.229,.071,self.top-.065,.051,shade(joint,.74),8)
            for z in steps(.26,self.top-.22,1.4):
                d.post(x,-D-.229,z,.052,.064,BRASS,8)
            d.line([(x,-D-.229,self.top-.091),(x,-D-.399,self.top+.035),(x,-D-.399,self.top+.161)],.057,shade(joint,.74),7)
        self.h['kit']=self.prefix

    def front(self,i,mat,joint,bays,*,arch=0,panels=False,skirt=None,glazing=AQUA):
        """Cut horizontal bands to form the window jambs and header.
        Each bay: x centre, clear width, sill, head and number of lights.
        Zero lights is an open apparatus bay. Floor zero reserves the door.
        """
        m,d=self.wall,self.trim
        z=SILL+i*LEVEL
        with m.at((0,-D,z)),d.at((0,-D,z)):
            holes=list(bays)
            if i==0: holes.append((0,2*PORT,0.,2.31,-1))
            def panel(l,r,b,t,material=mat):
                if r-l>.0001 and t-b>.0001:
                    m.box(((l+r)/2,0,(t+b)/2),(r-l,.18,t-b),material,False)
            last=-A+.102
            for x,w,lo,hi,num in sorted(holes):
                a,b=x-w/2,x+w/2
                assert a>=last-.0001 and b<=A-.098 and hi<LEVEL,(self.name,i,last,a,b,hi)
                panel(last,a,0,LEVEL-.055)
                panel(a,b,0,lo)
                panel(a,b,hi,LEVEL-.055)
                last=b
                for j in (a,b):
                    d.box((j,-.018,(hi+lo)/2),(.079,.216,hi-lo+.078),joint)
                if num<=0:
                    d.box((x,-.026,hi),(w+.132,.2,.126),joint)
                    continue
                t=hi-arch
                tint=glazing if i==0 else self.random.choice((glazing,('78a6b3',GLASS),('ffe8b8',SCREEN)))
                m.face([(a,0,lo),(b,0,lo),(b,0,t),(a,0,t)],tint,[(0,0),(1,0),(1,1),(0,1)])
                m.block((x,0,(hi+lo)/2),(w,.132,hi-lo))
                if arch:
                    fan(m,x,-.01,t,w/2,arch,joint,tint,6 if w>1.4 else 4)
                    for s in (-1,1):
                        corner=(x+s*w/2,0,hi)
                        arc=[(x+s*w*.5*cos(u),0,t+arch*sin(u)) for u in np.linspace(0,pi*.5,13)]
                        for p,q in pairs(arc):
                            m.face([corner,p,q] if s==1 else [corner,q,p],mat)
                for j in range(1,num):
                    d.box((a+w/num*j,-.019,(lo+t)/2),(.039,.091,t-lo),joint)
                for k in (lo,t):d.box((x,-.035,k),(w+.083,.144,.079),joint)
                if not arch:
                    d.box((x,-.034,t-(t-lo)*.234),(w,.108,.039),joint)
                if panels:
                    d.box((x,-.032,lo+(t-lo)*.368),(w,.093,.036),joint)
                    for j in range(num):
                        d.box((a+w/num*(j+.5),-.043,(lo+t)/2),(.024,.077,t-lo),joint)
                if lo>.22:
                    d.box((x,-.112,lo-.064),(w+.24,.284,.117),skirt or joint)
            panel(last,A-.102,0,LEVEL-.055)
            if skirt:
                for s in (-1,1):
                    k=PORT if not i else 0
                    if not any(num==0 for x,_,_,_,num in holes if s*x>0):
                        d.box((s*(A+k)*.5,-.132,.091),(A-k,.125,.182),skirt)

    def door(self,frame,*,bars=2,panel=.594,stained=True,tone=AQUA):
        # Slider in the reveal. The handle is on the closing edge.
        m=Mesh()
        for j in range(bars+1):
            m.box(((j/bars-.5)*1.48,-.012,1.111),(.075 if j in (0,bars) else .041,.084,2.215),frame)
        m.box((0,0,panel/2),(1.543,.061,panel),frame)
        for j in range(max(2,bars)):
            x=1.464*((j+.5)/max(2,bars)-.5)
            m.box((x,-.041,panel/2),(1.28/max(2,bars),.023,panel-.132),shade(frame,1.18))
        for h in (.059,panel,2.17):
            m.box((0,-.019,h),(1.555,.093,.077),frame)
        m.face([(-.741,0,panel),(.741,0,panel),(.741,0,2.181),(-.741,0,2.181)],tone)
        if stained:
            for t in (1.791,2.103):
                m.box((0,-.039,t),(1.51,.049,.04),frame)
            for j in range(2*bars):
                x=(j+.5-bars)*.74/bars
                m.box((x,-.042,1.946),(.731/bars,.02,.278),('ffd690' if j%2 else '9cccbf',SCREEN))
                m.box((x-.365/bars,-.052,1.946),(.023,.027,.309),frame)
        for s in (-1,1):
            pull=-.608 if self.use in ('fire','garage') else .608
            m.box((pull,s*.036,1.046),(.091,.029,.327),frame)
            m.box((pull,s*.054,1.046),(.066,.009,.282),BRASS)
            m.box((pull,s*.059,1.046),(.032,.006,.242),GUN)
        self.entry=m

    def flat(self,face,edge):
        top=self.top
        for s in (-1,1):
            self.roof.box((0,s*D,top+.279),(2*A+.12,.177,.589),face)
            self.roof.box((s*A,0,top+.279),(.189,2*D,.589),face)
            self.ridge.box((0,s*D,top+.595),(2*A+.23,.26,.066),edge)
            self.ridge.box((s*A,0,top+.595),(.266,2*D,.066),edge)

    def clock(self,p,r,body=GUN,edge=BRASS):
        """Mount a physical dial at 1:1. The standard station movement turns
        in true seconds, unaffected by how broad the facade happens to be."""
        x,y,z=p
        # Keep the entire rim above a standing visitor. The clock movement
        # and its housing share this adjusted centre, even on a scaled shell.
        z=max(z,SILL+2.04+r)
        m=Mesh()
        m.rod((0,0,0),(0,-.126,0),r,body,48)
        m.rod((0,-.126,0),(0,-.155,0),r*.925,BULB,48)
        for i in range(60):
            a=tau*i/60
            t=.698 if i%5==0 else .844
            m.rod((r*sin(a)*.901,-.16,r*cos(a)*.901),(r*sin(a)*t,-.16,r*cos(a)*t),
                  r*(.024 if i%5==0 else .007),body,6)
        m.loop((0,-.139,0),r*.94,r*.033,edge,48,'y')
        m.loop((0,-.163,0),r*.622,r*.006,edge,48,'y')
        m.rod((0,-.16,0),(0,-.216-r*.209,0),r*.071,edge)
        key=self.prefix+'/dial'
        self.w.put(key,m,'trim',self.zone,'civic',4,self.point(x,y,z),self.yaw)
        for j in range(3):
            key='clock-'+str(j)
            pos=self.point(x,y-(.17+r*(.05+.076*j))/self.scale[1],z)
            self.raw['instances'].append([key,*rnd(pos),self.yaw,r,r,r,'trim',self.zone,key])
            self.raw['stats']['instances']+=1
            self.raw['stats']['triangles']+=self.raw['meshes'][key][3]

    def save(self):
        far=Mesh()
        far.box((0,0,self.top*.5),(2*A,2*D,self.top),self.wall_tone,bottom=False)
        for i in range(self.count):
            for s in (-1,1):
                far.box((0,s*D,i*LEVEL+1.636),(6.82,.047,1.3),('6091a2',GLASS))
        far.embed(self.roof)
        for name,part,layer,samples in [('shell',self.wall,'shell',8),('trim',self.trim,'trim',7),
             ('cover',self.roof,'covers',6),('ridge',self.ridge,'ridge',5),('sign',self.sign,'sign',5),
             ('rooms',self.room,'furniture',8),('far',far,'far',0)]:
            k='tenant/'+self.zone if layer=='furniture' else self.prefix+'/'+name
            self.w.put(k,part,layer,self.zone,'civic',samples,self.origin,self.yaw,self.scale)
        if self.entry:
            key='door/civic-'+self.zone
            self.w.put(key,self.entry,'doors',self.zone,'civic',5,self.point(0,-D,SILL),self.yaw,self.scale,
                       'slide#right' if self.use in ('fire','garage') else 'slide')
            for i,r in enumerate(self.raw['instances']):
                if r[9]==self.zone and r[8]=='doors':
                    self.raw['stats']['instances']-=1
                    self.raw['stats']['triangles']-=self.raw['meshes'][r[0]][3]
                    del self.raw['instances'][i]
                    break
        if self.tour:self.raw.setdefault('serviceRooms',[]).append(self.tour)

def counter(b,title,paint,*,wood=OAK,top=HINOKI,glass=False,height=.94,pattern=0):
    """Reception, including a wheelchair-height writing ledge and pen tray."""
    m=b.room
    r=b.random
    with m.at((0,0,SILL)):
        body=shade(paint,.84)
        m.box((-2.461,1.216,height*.5),(2.657,.697,height),wood,False)
        m.box((-2.461,1.135,height),(2.806,.944,.082),top)
        m.box((-2.461,.852,.125),(2.671,.049,.155),body)
        for x in steps(-3.754,-1.13,.104):
            m.box((x,.855,height*.52),(.045,.035,height*.62),shade(wood,.816))
        m.box((-2.462,.81,height*.78),(2.669,.094,.037),BRASS)
        m.box((-1.668,.611,.699),(.952,.526,.058),top)
        for x in (-1.965,-1.375):m.beam((x,.485,.679),(x,.827,.403),.049,.055,body)
        paper(m,(-1.793,.552,.729),'faf7ee',-.051)
        pen(m,-1.45,.528,.729,paint)
        m.box((-3.14,1.178,height+.066),(.443,.267,.052),GUN)
        m.box((-3.14,1.186,height+.153),(.058,.075,.209),GUN)
        m.box((-3.14,1.186,height+.331),(.562,.073,.341),GUN)
        m.box((-3.14,1.228,height+.331),(.501,.017,.283),('98c5d0',LIGHT))
        m.box((-3.14,1.141,height+.316),(.105,.017,.039),SILVER)
        m.box((-3.14,1.461,height+.061),(.419,.157,.039),PANEL)
        m.post(-1.34,1.269,height+.039,.19,.075,paint)
        for k in range(5):
            m.rod((-1.34,1.269,height+.155),(-1.34+r.uniform(-.072,.085),1.271+r.uniform(-.061,.065),
                  height+r.uniform(.285,.375)),.012,r.choice(DRINKS),6)
        m.box((-2.266,1.102,height+.053),(.255,.201,.022),body)
        paper(m,(-2.267,1.108,height+.065),a=.021,w=.194,h=.157)
        m.post(-1.755,1.066,height+.044,.057,.061,BRASS,12,.035)
        m.ell((-1.755,1.066,height+.085),(.054,.054,.042),BRASS,2)
        m.post(-1.755,1.066,height+.118,.027,.011,GUN)
        if glass:
            for x in (-3.71,-2.678,-1.191):m.box((x,.964,1.564),(.047,.086,1.306),body)
            m.box((-2.438,.961,2.2),(2.633,.104,.095),body)
            m.box((-3.19,.963,1.623),(1.056,.029,1.128),AQUA)
            m.box((-1.908,.963,1.912),(1.457,.029,.469),AQUA)
        for x in (-3.53,-1.406):
            m.post(x,.792,2.356,.488,.013,body)
        plate(m,(-2.465,.717,2.246),2.54,.345,title,PARCHMENT,paint,lit=True,edge=body,depth=.142)
        m.box((-2.505,2.81,1.413),(3.224,.14,2.831),('f5e5c7',LIME),False)
        for x in (-4.09,-3.532,-2.718,-1.845,-.921):
            m.box((x,2.803,1.414),(.069,.241,2.828),wood)
        m.box((-2.496,2.718,.447),(3.174,.083,.854),wood)
        for j in range(3):
            x=-3.372+j*.868
            m.box((x,2.709,1.514),(.707,.055,.956),top)
            if pattern:
                print_at(m,(x,2.676,1.514),.599,.865,('海の市','風待町','七夕')[j],
                         INDIGO,('fff2cf','efdfc6','b7dad5')[j],'brush',mode='poster')
            else:
                m.box((x,2.671,1.5),(.591,.032,.829),PARCHMENT)
                for k in range(6):
                    m.box((x,2.65,1.748-k*.08),(.312 if k==0 else .458,.01,.024 if k==0 else .009),paint)


def pen(m,x,y,z,c):
    m.post(x,y,z,.043,.063,GUN,10,.038)
    m.rod((x,y,z+.021),(x-.018,y+.043,z+.201),.011,c,7)
    m.rod((x-.018,y+.043,z+.201),(x-.021,y+.048,z+.231),.011,BRASS,7)
    m.line([(x,y,z+.011),(x+.081,y-.03,z+.006),(x+.106,y+.038,z+.011),
            (x+.096,y+.074,z+.041),(x+.026,y+.091,z+.186),(x-.018,y+.043,z+.199)],.0045,GUN,4)


def lounge(m,mat,style='side',z=0):
    # Three linked seats with individual backs and a small book rack.
    with m.at((2.095,-.973,z),-pi/2):
        for i in (-1,1):
            m.box((.594*i,0,.193),(.064,.071,.386),GUN)
            m.box((.594*i,0,.041),(.095,.558,.09),GUN)
        m.box((0,0,.337),(1.758,.133,.116),GUN)
        for x in (-.641,0,.641):
            m.box((x,-.057,.441),(.591,.539,.117),mat)
            m.box((x,.226,.693),(.599,.142,.482),mat)
            m.box((x,.285,.746),(.451,.047,.262),shade(mat,.703))
        m.block((0,0,.449),(1.878,.596,.898))
        for j in range(4):
            x=(j-1.5)*.632
            m.box((x,.049,.474),(.041,.079,.306),GUN)
            m.box((x,-.061,.634),(.048,.384,.049),OAK)
        if style=='side':
            table(m,(-1.313,.042,0),.572,.446,.478)
            for j in range(3):
                with m.at((-1.314,.04,.488+.047*j),.081*j):
                    m.box((0,0,0),(.296,.368,.042),SPINES[j])
                    m.box((0,-.184,.002),(.257,.012,.027),CREAM)


def cabinets(m,w=2.522,x=-2.35,y=4.268,z=0,mat=TEAL,rows=5,cols=4):
    for j in range(cols):
        xx=x+w*((j+.5)/cols-.5)
        m.box((xx,y,z+.981),(w/cols-.009,.522,1.962),shade(mat,.75))
        for i in range(rows):
            h=z+1.921*(i+.5)/rows
            m.box((xx,y-.271,h),(w/cols-.033,.055,1.921/rows-.019),mat)
            m.box((xx,y-.304,h+.049),(.131,.017,.048),PARCHMENT)
            m.box((xx,y-.327,h-.051),(.159,.036,.021),GUN)
    m.block((x,y,z+.987),(w,.557,1.974))


def office(b,i,paint=JADE,*,archives=False):
    m=b.room
    r=b.random
    with m.at((0,0,SILL+i*LEVEL)):
        cabinets(m,2.964,-2.453,4.214,mat=paint)
        with m.at((-3.927,-1.725,0),pi/2):
            shelves(m,(0,0,0),3.44,r,'book',5)
        if archives:
            with m.at((2.11,.385,0),-pi/2):
                cabinets(m,3.163,0,0,mat=shade(paint,1.21),cols=6)
        for y in (-2.346,.692):
            table(m,(-2.121,y,0),2.096,.968,.749)
            chair(m,(-2.201,y+.81,0),c=BLACKWOOD)
            paper(m,(-2.211,y+.07,.753),a=r.uniform(-.23,.17))
            books(m,-1.452,y-.127,.753,.551,6,r)
            cup(m,-2.851,y+.282,.755,CREAM)
            m.box((-2.984,y-.22,.802),(.236,.303,.097),shade(paint,1.12))
            pen(m,-1.718,y+.234,.751,paint)
        if not archives:
            lounge(m,paint)
            vase(m,(-2.816,-1.087,.003),ENAMEL,r)

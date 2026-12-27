"""Nagi, a glassblower's studio at the bend. All measurements in metres.

Only the paper slip, cord and clapper pivot in a gust. The heavy shell hangs
from the eave. Blue-wave embroidery and a three-finned fish wrap the glass.
"""
from streetlife import *
from plants import bloom
from atelier import SHOP

GLAZE=('68bdde','f49573','63d7cb','82cfff','ef9ed1','68c5af')
THREAD=('fffbdf',LEAF)
REFLEX=('ffeed4',GLINT)


def furin(m,p,no,radius=.107):
    k=no%len(GLAZE)
    glass=(GLAZE[k],CRYSTAL)
    def coord(a,h,lift=0):
        t=radius*sqrt(max(0,1-h*h))+lift
        return t*sin(a),-t*cos(a),(h-.944)*radius
    def paint(corners,color):
        m.face([coord(a,b,.0017) for a,b in corners],color)
    with m.at(p):
        # Open hand-blown shell. Every longitude terminates on the rolled rim.
        for h,g in pairs([-.734,-.636,-.51,-.32,-.13,.063,.25,.435,.568,.713,.83,.915,.965,.995]):
            for u,v in pairs(steps(0,tau,.201)):
                m.face([coord(u,h),coord(v,h),coord(v,g),coord(u,g)],glass)
        m.loop((0,0,-1.677*radius),radius*.68,.00242,('aacaee',LEAF),28)
        m.loop((0,0,-1.592*radius),radius*.756,.00245,('2a6590','e25d45','41a996')[k%3],30)
        m.post(0,0,-.004,.016,.0167,BRASS,12)
        m.post(0,0,-radius*1.339,radius*1.45,.0024,'a13834')
        # An elongated softbox reflection and two smaller pinpoints.
        for a,h,w,v in [(-.69,.51,.092,.134),(.66,.34,.053,.06),(-.475,.524,.05,.054),(1.84,.427,.1,.134),(3.9,.45,.12,.09)]:
            paint([(x*w+a,y*v+h+.044*x) for x,y in circle(10)],REFLEX)
        for j in range(3):
            a=-.083+2.094*j
            if (no+j)%3==0:
                for h in (.0,-.25):
                    for l in (-1,0,1):
                        for size in (.312,.22,.137):
                            def band(t,d):
                                return a+(l+.5*(h==0))*.699+d*cos(t),h-.095+d*sin(t)
                            nodes=steps(0,pi,.343)
                            for u,v in pairs(nodes):
                                paint([band(u,size),band(v,size),band(v,size+.031),band(u,size+.031)],THREAD)
            elif (no+j)%3==1:
                red=('e33029',LEAF)
                paint([(a-.32,-.04),(a-.704,.193),(a-.623,-.04),(a-.714,-.187)],red)
                paint([(a-.165,.003),(a-.068,.261),(a+.108,.182),(a+.191,.02)],red)
                paint([(a+.119,-.176),(a-.098,-.313),(a-.037,-.064)],red)
                for i in range(14):
                    u=tau*i/14
                    v=tau*(i+1)/14
                    paint([(a+.02,-.05),(a+.416*cos(u),-.04+.179*sin(u)),(a+.416*cos(v),-.04+.179*sin(v))],red)
                for radius1,hue in ((.079,CREAM),(.05,NAVY)):
                    m.face([coord(a+.24+x*radius1,y*radius1+.003,.0037-.023*radius1) for x,y in circle(10)],hue)
                for x,h in ((.51,.071),(.61,.235),(.517,.314)):
                    paint([(a+x+.044*i,h+.04*j) for i,j in circle(8)],THREAD)
            else:
                for x,h,r in ((-.43,.071,.178),(-.093,-.204,.249),(.376,.003,.207)):
                    for i in range(5):
                        t=i*pi*.4+.19
                        paint([(a+x+(.68*cos(t)+.34*cos(t)*u-.457*sin(t)*v)*r,
                                h+(.68*sin(t)+.34*sin(t)*u+.457*cos(t)*v)*r)
                                for u,v in circle(6)],('ffbac0',LEAF))
                    paint([(a+x+.052*i,h+.052*j) for i,j in circle(8)],GOLD)


def tanzaku(w,i):
    m=Mesh()
    m.post(0,0,-.243,.243,.00275,SEAL)
    m.post(0,0,-.093,.083,.0094,BRASS)
    m.ell((0,0,-.074),(.0155,.0155,.024),SEAL,1)
    m.ell((0,0,-.128),(.012,.012,.015),GOLD,1)
    paper=('ecf6ef','fff5d5','ece6f3','e1f1f8')[i%4]
    color=('286398','cb423b','446893','2a7472')[i%4]
    m.box((0,0,-.407),(.084,.0018,.394),(paper,BRUSH))
    for j in (0,pi):
        with m.at(yaw=j):
            print_at(m,(0,-.0015,-.389),.072,.268,('風の音','夏待ち','花便り','潮騒','凪','夕涼み')[i%6],color,paper,'brush',vert=True,mode='bare')
            for z in (-.544,-.568,-.578):
                m.box((0,-.0018,z),(.083,.0016,.00365),color)
    m.loop((0,0,-.229),.006,.0018,BRASS,12,'y')
    w.add('wish/'+str(i),m,'west')


def seigaiha(m,x,y,z,w,h,phase):
    # The thread is woven along the pleats of each cloth panel.
    def p(u,v,g=0):
        return x+u*w,y+v*.064+(.006+.022*v)*cos(u*20+phase)-g,z-v*h
    U,V,S,T=SHOP.stamp('',(1.,1.),'fff2d6','204164',deco='aizome')
    def uv(u,v):return lerp(U,S,u+.5),lerp(T,V,v)
    for u,v in pairs(steps(-.5,.5,.041)):
        for a,b in pairs(steps(0.,1.,.261)):
            st=[(u,b),(v,b),(v,a),(u,a)]
            m.face([p(x,y) for x,y in st],('ffffff',PRINT),[uv(x,y) for x,y in st])
    for e in (-1,0,1):
        m.box((x+w*.369*e,y,z+.039),(.052,.012,.144),('264569',BRUSH))


def stool(m,x,y):
    m.post(x,y,.499,.053,.193,CEDAR,17)
    m.loop((x,y,.533),.169,.0055,LIGHTWOOD,18)
    for j in range(4):
        a=pi/4+j*pi/2
        m.rod((x+.191*cos(a),y+.191*sin(a),.003),(x+.12*cos(a),y+.12*sin(a),.518),.0234,CEDAR,7)
        b=a+pi/2
        m.rod((x+.164*cos(a),y+.164*sin(a),.219),(x+.164*cos(b),y+.164*sin(b),.219),.0143,LIGHTWOOD,6)
    m.block((x,y,.25),(.355,.355,.523))


def workshop(w,lot):
    r=rng('Nagi')
    m=Mesh()
    # Unequal bays. On the left is a display of finished glass, on the right a
    # potter's stool and an outdoor workstation with brushes in a bamboo cup.
    for sign in (-1,1):
        x=sign*2.96
        m.box((x,-1.307,2.799),(3.358,.118,.175),BLACKWOOD)
        m.slab([(x-1.654,-1.434,2.836),(x+1.654,-1.434,2.836),(x+1.654,-.087,3.065),(x-1.654,-.087,3.065)],.059,('39485e',SLATE),BLACKWOOD)
        for j in range(14):
            xx=x-1.559+j*.239
            m.rod((xx,-1.443,2.842),(xx,-.09,3.076),.056,('4a5965',SLATE))
        m.rod((x-1.651,-1.368,2.677),(x+1.651,-1.368,2.677),.026,LIGHTWOOD,10)
        for a in (-1,1):
            m.box((x+a*1.537,-1.215,1.372),(.117,.099,2.744),BLACKWOOD,False)
            m.beam((x+a*1.537,-1.215,2.41),(x+a*1.232,-1.215,2.782),.091,.094,TIMBER)
        # Indigo noren are short to leave clear space above the paper tails.
        for j in range(6):
            xx=x+(j-2.5)*.511
            seigaiha(m,xx,-1.393,2.608,.496,.45+r.uniform(-.017,.023),j*.714)
            i=j+(sign==1)*6
            k=i%6
            z=2.045-(.047,.203,.084,.124,.026,.177)[k]
            yy=-1.221-r.uniform(.0,.064)
            m.rod((xx,yy,z),(xx,-1.37,2.71),.0032,'9e5341')
            m.loop((xx,yy,z+.012),.017,.004,BRASS,12,'y')
            scale=r.uniform(.08,.124)
            furin(m,(xx,yy,z),i,scale)
            tanzaku(w,i)
            pos=rotpt((xx,yy,z-scale*1.21),lot.yaw,lot.front)
            w.place('wish/'+str(i),pos,lot.yaw+r.uniform(-.28,.433),r.uniform(.79,1.013),'craft',lot.id,'chime-'+str(i))
        length=1.967 if sign==1 else 2.691
        X=x+(.265 if sign==1 else 0)
        m.box((X,-.774,.426),(length,.743,.844),CEDAR,False)
        for i in range(13):
            xx=X+length*((i+.5)/13-.5)
            m.box((xx,-1.15,.446),(length/13-.009,.023,.729),shade(TIMBER,r.uniform(.83,1.24)))
        m.box((X,-.799,.864),(length+.089,.792,.073),LIGHTWOOD)
        m.box((X,-.815,.907),(length*.77,.771,.012),('406892',BRUSH))
        for j in range(5 if sign<0 else 3):
            xx=X+j*.374-(.766 if sign<0 else .37)
            m.post(xx,-.906,.912,.043,.137,TIMBER,14)
            m.post(xx,-.906,.956,.013,.115,CREAM,14)
            furin(m,(xx,-.906,1.108),j,.084)
        w.light(rotpt((x,-1.123,2.398),lot.yaw,lot.front),'ffaf58',27,.37)
    stool(m,1.884,-.858)
    m.post(3.962,-.827,.899,.225,.088,BAMBOO,15,.103)
    m.loop((3.962,-.827,1.133),.094,.008,GOLD)
    for j in range(12):
        t=j*2.399
        tip=(3.962+.159*cos(t),-.827+.159*sin(t),r.uniform(1.278,1.505))
        foot=(3.962,-.827,.915)
        m.rod(foot,tip,.0084,TIMBER)
        m.rod(along(foot,tip,.907),tip,.017,r.choice([DARK,SEAL,INDIGO]),7,.001)
    # The open ledger and brush are a little record of the final commission.
    with m.at((-1.966,-.882,.925),-.331):
        m.box((0,0,0),(.286,.205,.021),HANA)
        print_at(m,(0,.037,.012),.232,.078,'風 鈴 帳',NAVY,HANA,'brush',mode='bare',flat=True)
        m.rod((-.086,-.063,.021),(.131,-.022,.021),.009,BLACKWOOD)
    w.put('windhall/porch',m,'craft',lot.id,'west',False,lot.front,lot.yaw)



def vine(m,r,n):
    for k in range(n):
        x=r.uniform(-.414,.414)
        run=r.uniform(.283,1.268)
        last=(x,-.107,.06)
        offset=r.uniform(0,tau)
        for j in range(11):
            f=j/10
            here=(x+.082*sin(f*8+offset),.034+.04*sin(f*5+offset),.013-run*f)
            m.rod(last,here,.0059,'425231',5)
            if r.random()<.905:
                t=r.uniform(-.211,.277)
                if j%2:t=pi+t
                width=r.uniform(.049,.108)
                petal(m,here,width*1.439,width,t+.29*cos(offset),r.uniform(-1.12,.53),r.choice(GREEN),.34)
            if j%5==2 and k%3==0:
                bloom(m,here,.055,r.choice(['fff6e1','ffbf83','e76563']),r)
            last=here


def flower_bank(w,c):
    from plants import tree
    r=rng('windward garden')
    for i in range(6):
        vine_mesh=Mesh()
        vine(vine_mesh,r,5+i)
        w.add('ivy/'+str(i),vine_mesh,'west')
    for ss in steps(7.,c.L-7.,1.63):
        if any(abs(ss-s)<l.width*.5+1.712 and d<0 for l,s,d,_ in c.sites):continue
        if r.random()>.37 and not 295<ss<330: continue
        h=.664+1.404*(.5+.5*sin(ss/15.14))**.573
        w.place('ivy/'+str(r.randrange(6)),c.pos(ss,-4.015,h+.042),c.angle(ss),r.uniform(.78,1.31),'petals')
    # Blooms come over the bend, framing the approach to the shop.
    for ss,s in ((299.832,1.082),(309.124,.891),(325.443,1.171),(332.328,.93),(511.64,1.23)):
        h=.664+1.404*(.5+.5*sin(ss/15.14))**.573
        tree(w,'somei' if ss>324 else 'sakura',c.pos(ss,-5.107,h-.224),r,s)
    for j in range(11):
        m=Mesh()
        q=293+j*4
        for i in range(146):
            s=q+r.uniform(-2,2)
            a=r.random()
            d=r.choice([1,-1,-1])*lerp(.73,4.023,a**.212)
            if abs(d)>3.826 and d>0:continue
            p=c.pos(s,d,.014+.009*(d<-3.016)+r.uniform(.0,.0046))
            a=r.uniform(-pi,pi)
            petal(m,p,r.uniform(.017,.055),r.uniform(.018,.037),a,r.uniform(-.08,.18),r.choice(BLOSSOMS),.066)
        w.put('spring/%d'%j,m,'petals',bundle='west')

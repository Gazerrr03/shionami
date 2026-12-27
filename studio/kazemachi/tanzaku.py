"""七夕飾り, handmade contributions to the shopping street.

The order of parts and folded paper technique are informed by Hiratsuka's
citizens' guide. Here four groups share a bamboo spar in the glazed hall.
A spherical basket is held clear of the lantern by internal wire. Long strips
are cut from the same colourways as the flowers of their group's basket.
"""
from galleria import *
from tsubaki import point

PAPER='fff1cd'
PINE='165452'
ROUGE='da392b'
FOIL=('edbd63',METAL)
GLOW=('ffce73',LIGHT)
HEMP=('885638',PLANK)
BAMBOO=('7e9d52',BRUSH)
# Registered groups, not advertisements. The other two sides carry a pictogram.
ALBUM=[
    ('海の分校', '海', '1a5d7c','197dbe 00859e 41d1c5 c3e9de ffe4b7'),
    ('風待漁協', '魚', '992732','df3528 fb653d ffaf3d ffe992 fff4cc'),
    ('青藍書房', '本', '313864','4653ad 4e86dd 79cde1 d6e8f8 f5848b'),
    ('潮見庭',   '湯', '214e42','216956 289683 7fba53 dbe366 ffe0ac'),
    ('東花見会', '花', '9c3354','b02864 e64974 f48394 f9c2bb ffe1b7'),
    ('音楽教室', '音', '49376a','564893 874eaf b675bc ef9bce fccbad'),
    ('風待灯台', '灯', '9b3925','d64921 f78025 fcc23f fff4b6 f3be95'),
    ('月待坂',   '月', '273d71','23316b 5957a7 f89d49 ffcb56 fff8d9'),
]
PIVOTS=(-135.673,-125.281,-115.564,-105.663)


def paper_flower(m,p,axis,R,hue,r):
    """Folded fans on a wire. Two fluted layers around a bright fold."""
    vx=unit(cross(axis,(0.,0.,1.)))
    vy=cross(axis,vx)
    tip=point(p,(R*.478,axis))
    phase=r.uniform(0.,tau)
    for j in (0,1):
        fold=[]
        for i in range(14 if not j else 10):
            a=tau*i/(14 if not j else 10)+phase+j*.377
            h=R*(.093+j*.296+(i%2)*.267)
            L=R*r.uniform(.861,1.044)*(1.03-.38*j)
            fold.append(point(p,(L*cos(a),vx),(L*sin(a),vy),(h,axis)))
        center=p if not j else tip
        for i,v in enumerate(fold):
            k=shade(hue,.934+.12*(i%2))
            m.face([center,fold[i-1],v],k,colors=[shade(hue,.62+j*.115),shade(k,1.094),k])


def basket(j):
    r=rng('七夕・くす玉',j)
    m=Mesh()
    origin=(0.,0.,0.)
    palette=ALBUM[j][3].split()
    # The lamp colours the inner shade, visible between the tissue flowers.
    m.ell(origin,(.387,.387,.385),ink(blend(palette[2],'ffdb93',.4),LIGHT),2)
    for i in range(8):
        with m.at(origin,i*pi/8):
            m.loop(origin,.425,.0061,BAMBOO,24,'y',4)
    for k in (-.372,-.316,-.024,.233,.319,.389):
        m.loop((0.,0.,k),sqrt(.424**2-k*k),.008,HEMP)
    for i in range(160):
        a=2.39996323*i
        s=(i+.5)/160.
        h=2.*s-1.
        l=sqrt(1-h*h)
        n=(l*cos(a),l*sin(a),h)
        p=tuple(k*.426 for k in n)
        # A rising wave wraps two thirds of the way around each roundel.
        v=.604*cos(h*3.4+.444*j)+.457*sin(3*a+3*h+j*.192)
        k=int(clamp(round(1.821+1.85*v)+r.choice((0,0,0,1)),0,4))
        c=shade(palette[k],r.uniform(.934,1.094))
        paper_flower(m,p,n,r.uniform(.082,.103),c,r)
    return m


def diamond(m,p,width,height,color):
    x,y,z=p
    m.face([(x-width*.5,y,z),(x,y,z-.5*height),(x+width*.5,y,z),(x,y,z+.5*height)],color)


def bonbori(j):
    m=Mesh()
    group,seal,col,colors=ALBUM[j]
    last=colors.split()[3]
    m.post(0.,0.,-1.248,1.024,.054,HEMP)
    m.post(0.,0.,-.554,.291,.132,FOIL,10,.225)
    for t in (0.,pi*.5,pi,pi*1.5):
        with m.at(yaw=t):
            for b in (-1.183,-.517):
                m.box((0,-.313,b),(.687,.052,.042),HEMP)
                m.box((0,-.346,b),(.681,.023,.021),FOIL)
            m.box((.307,-.307,-.862),(.038,.038,.723),HEMP)
            m.box((0,-.295,-.848),(.617,.013,.631),('ffeac6',LIGHT))
            if t%pi==0:
                print_at(m,(0,-.327,-.843),.562,.412,group,'fff4cd',col,'brush',mode='rule',lit=True)
                for a in (-1,1):
                    m.box((0,-.309,-.851+.234*a),(.497,.016,.022),ink(col,BRUSH))
                for i in range(3):
                    diamond(m,((i-1)*.111,-.324,-1.085),.079,.079,ink(col,BRUSH))
            else:
                diamond(m,(0,-.309,-.85),.573,.591,ink(last,LIGHT))
                print_at(m,(0,-.327,-.846),.375,.393,seal,'ffe9c6',col,'brush',mode='bare',lit=True)
    m.loop((0,0,-1.249),.352,.033,HEMP,24)
    m.loop((0,0,-1.296),.353,.013,FOIL,24)
    return m


def fukinagashi(j):
    """All strips share a root plane; let the bottom of each one twist freely."""
    m=Mesh()
    r=rng('吹き流し',j)
    palette=ALBUM[j][3].split()
    for k in range(24):
        a=tau*k/24
        reach=r.uniform(1.326,1.711)
        radius=.351 if k%2 else .323
        spin=r.uniform(-.37,.19)
        curl=r.uniform(-.35,1.44)
        col=(0,1,1,2,3,4,4,3)[(j+k)%8]
        def at(t,edge):
            twist=spin*t+.037*sin(11*t+j*.378)
            R=radius+.034*sin(8*t+a)+.038*t**2
            u=a+twist+curl*t
            v=a+twist
            span=.041
            x=R*cos(v)+edge*span*cos(u+pi*.5)
            y=R*sin(v)+edge*span*sin(u+pi*.5)
            z=-t*reach
            return (x+.096*t*t,y+.158*t*t,z+.037*sin(9*t+a)*t)
        cuts=[.0,.031,.077,.108,.151,.236,.315,.439,.572,.639,.731,.786,.824,.872,.934,.98,1.]
        for i,(a1,a2) in enumerate(pairs(cuts)):
            mat=FOIL if i in (0,2,11) else (palette[(col+(2 if i>=13 else 0))%5],BRUSH)
            value=(j+2*i+k)%17
            if value==4 and i in (4,5,9,13):mat=(PAPER,BRUSH)
            m.face([at(a1,-1),at(a2,-1),at(a2,1),at(a1,1)],mat)
    return m


def matsuri(w):
    m=Mesh()
    for j in range(len(ALBUM)):
        for name,make in (('kusudama',basket),('bonbori',bonbori),('streamer',fukinagashi)):
            w.add('tanabata/'+name+str(j),make(j),'arcades')
    # Two families to the west, two to the east, all four staggered in height.
    for i,u in enumerate(PIVOTS):
        high=7.105
        a,k=bearing(u)
        A,B=p(u,-2.996,high),p(u,2.996,high)
        m.rod(A,B,.068,BAMBOO,12,.048)
        for t in (.022,.155,.318,.465,.623,.787,.964):
            m.rod(along(A,B,t-.004),along(A,B,t+.004),.073,HEMP,9)
        for j in (-1,1):
            m.rod(p(u,j*2.527,high),p(u,j*2.527,7.671),.013,SHADOW,6)
        for n in range(4):
            index=((0,4,2,6),(5,1,3,7),(6,3,4,0),(2,7,1,5))[i][n]
            x=(-2.339,-.816,.816,2.339)[n]
            drop=(1.316, .681, .942, 1.531)[n if not i%2 else 3-n]
            q=p(u,x,high-drop)
            m.rod(p(u,x,high+.034),q,.018,HEMP,6)
            origin=vadd(q,ORIGIN)
            for part,z in (('kusudama',0.),('bonbori',0.),('streamer',-1.277)):
                w.place('tanabata/'+part+str(index),offset(origin,z=z),a+.073*sin(4*n+i),
                        (1.,1.,.927 if part=='streamer' and n in (1,2) else 1.),'flags')
            if n in (0,3):
                w.light(offset(origin,z=-1.179),'ffc893',132,.526)
    w.put('shioji/bamboo',m,'covers',bundle='arcades',p=ORIGIN)

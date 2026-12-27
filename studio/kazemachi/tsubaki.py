"""A cutting library for street-side planting within arm's reach.

All specimens share one oriented flower head. Vary the number of whorls,
fold and angle to get a winter camellia or a pale spray of cherry blossom.
Z is up, local -Y faces the pavement.
"""
from kit import *
from plants import petal

BLOOM=('fff1e7','fff6ea','ffd8d3','ffbacb','ffafc1','f97e99')
CARMINE=('d22431','ee3048','de2656','ff5065')
SALMON=('ffc34c','ffd943','ffdd84','ffbe32')
JADE=('1e4741','265745','347050','43755b','6f975f')
LIME_GREEN=('33824d','669944','95bd4e','83b044','abc747')
BARK=('6d4f48',PLANK)
CHESTNUT=('523736',PLANK)
TWIG=('5d5534',PLANK)


def point(p,*terms):
    return tuple(t+sum(v[i]*a for a,v in terms) for i,t in enumerate(p))


def corolla(m,p,n,size,col,r,camellia=False):
    """Curl each carpel outwards. Cherry petals end in a small cleft."""
    d=unit(n)
    u=unit(cross(d,(0,1,0) if abs(d[2])>.713 else (0,0,1)))
    v=cross(u,d)
    def f(a,t,g,b):
        x,y=t*cos(a)-g*sin(a),g*cos(a)+t*sin(a)
        return point(p,(x*size,u),(y*size,v),(b*size,d))
    phase=r.uniform(-1.545,1.76)
    if camellia:
        for j,scale in enumerate((1.,.738,.477)):
            for i in range(6):
                a=phase+tau*(i+.453*j)/6
                # The lip is deepest in the pale heart of the flower.
                k=.61+j*.099
                shape=[f(a,t*scale,s*scale,b*k) for t,s,b in (
                    (.056,0.,-.106),(.327,-.221,.41),(.62,-.39,.588),(.867,-.362,.663),
                    (1.,-.12,.714),(.978,.283,.767),(.738,.483,.732),(.319,.266,.519))]
                center=f(a,.579*scale,0.,.487*k)
                for h,b in enumerate(shape):
                    c=ink(shade(col,1.21-.119*j),LEAF)
                    ca=shade(c,1.17-abs(4-h)*.132)
                    cb=shade(c,1.17-abs(4-(h-1)%8)*.132)
                    m.face([center,b,shape[h-1]],ca,colors=[shade(c,.637),ca,cb])
        for i in range(13):
            a=tau*i/13
            q=f(a,r.uniform(.098,.249),0.,r.uniform(.616,.791))
            m.rod(f(a,.108,0.,.31),q,size*.026,'fff7a1',4,size*.044,False)
            m.ell(q,(size*.064,)*3,('ffb938',LEAF),0)
        m.ell(f(0.,0.,0.,.484),(size*.159,)*3,('ffd45a',LEAF),0)
    else:
        for i in range(5):
            a=phase+tau*i/5
            c=ink(shade(col,r.uniform(.944,1.067)),LEAF)
            pts=[f(a,x,y,z) for x,y,z in ((0.,0.,0.),(.632,-.399,.136),(.946,-.152,.259),
                   (.856,0.,.174),(.998,.192,.209),(.659,.413,.123))]
            m.face(pts,c,colors=[shade(c,.731),c,shade(c,1.08),c,shade(c,1.127),c])
        m.face([f(0.,x*.185,y*.185,.087) for x,y in circle(6)],('ffc45a',LEAF))


def blade(m,p,a,t,L,W,col,vein=False):
    """Two folded faces and a pointed tip, attached by the dark base."""
    u=(cos(a),sin(a),t)
    v=(-u[1],u[0],.22*cos(a*2.36))
    mid=point(p,(.51*L,u),(.12*L,(0,0,1)))
    tip=point(p,(L,u))
    c=ink(col,LEAF)
    for j in (-1,1):
        ps=[point(p,(l*L,u),(j*s*W,v),(.029*L,(0,0,1))) for l,s in ((.21,.341),(.421,.473),(.69,.382))]
        paint=[shade(c,.688),shade(c,.875),shade(c,.922),c,shade(c,1.209)]
        row=[p,*ps,tip]
        for k in range(4):
            light=shade(c,1.045+j*.119)
            m.face([mid,row[k],row[k+1]],light,colors=[light,paint[k],paint[k+1]])
    if vein:
        m.line([p,mid,tip],W*.0178,ink(blend(col,'f1fc82',.31),LEAF),3)


def tsubaki(key):
    m=Mesh()
    r=rng(key,'椿')
    for j in range(9):
        az=2.39996*j; h=r.uniform(.472,.848)
        D=r.uniform(.169,.367)
        end=(cos(az)*D,sin(az)*D,h)
        x0=(0.,0.,-.143)
        for i in range(5):
            t=(i+1)*.2
            p=(end[0]*t*t,end[1]*t**1.723,t*h)
            m.rod(x0,p,.021-.0037*i,TWIG,5,.018-.0037*i,False)
            x0=p
            if i==0:continue
            for k in range(4):
                a=az+tau*k/4+r.uniform(-.5,.5)
                blade(m,p,a,r.uniform(-.39,.94),r.uniform(.136,.226),.102,r.choice(JADE),k==1)
            if ((i!=4 and j%2) or i<3):continue
            normal=(cos(az),sin(az),.35+r.random()*.3)
            q=point(p,(r.uniform(.056,.117),normal))
            m.rod(p,q,.012,TWIG,5)
            col=BLOOM[0] if key%2==0 else r.choice(CARMINE)
            corolla(m,q,normal,r.uniform(.077,.102),col,r,True)
    return m


def spray(key):
    """One branch fork and its terminal buds. Repeat at the canopy fringe."""
    r=rng('夜桜',key)
    m=Mesh()
    for j in range(6):
        a=2.399*j
        q=(.257*cos(a),.257*sin(a),r.uniform(-.278,.265))
        last=(0,0,0)
        col=r.choice(BLOOM[:4])
        for i in range(3):
            u=(i+1)/3.
            end=(q[0]*u,q[1]*u,q[2]*u+.063*sin(pi*u))
            m.rod(last,end,.0081-.0018*i,CHESTNUT,4,.0063-.00183*i,False)
            last=end
            if i!=0:
                normal=(.681*cos(a),.681*sin(a),r.uniform(-1.,.828))
                corolla(m,end,normal,r.uniform(.061,.082),col,r)
                for k in range(2):
                    b=a+(k-.5)*1.834
                    x=(.566*cos(b),.566*sin(b),r.uniform(-.814,.441))
                    p=point(end,(.121,x))
                    m.rod(end,p,.0021,'c0645f',3,caps=False)
                    corolla(m,p,x,r.uniform(.047,.061),r.choice(BLOOM),r)
            else:
                blade(m,end,a+.572,.34,.092,.045,'a27b40')
    return m


def limb(m,path,start,end,mat,seed_name):
    """Crooked wood, tapering at the branch tips. Each section turns slightly."""
    r=rng('木肌',seed_name)
    for i,(a,b) in enumerate(pairs(path)):
        k=len(path)-1
        h0=lerp(start,end,i/k)
        h1=lerp(start,end,(i+1)/k)
        m.rod(a,b,h0,mat,9 if h0>.047 else 6,h1)
        m.ell(a,(h0*1.045,)*3,shade(mat,r.uniform(.88,1.123)),1,.06,r)
        if h0<.054:continue
        U=unit(vsub(b,a))
        V=unit(cross(U,(1,0,0) if abs(U[1])>.614 else (0,1,0)))
        W=cross(U,V)
        for _ in range(10):
            angle=r.uniform(0,tau)
            v=point((0,0,0),(cos(angle),V),(sin(angle),W))
            t,u=r.uniform(.218,.946),r.uniform(.04,.21)
            length=lerp(h0,h1,t)
            f=point(along(a,b,t-u),(.968*lerp(h0,h1,t-u),v))
            g=point(along(a,b,t),(.985*length,v))
            m.rod(f,g,.065*length,shade(mat,r.choice((.595,.811,1.278))),4,.044*length,False)


def may_bells(key):
    m=Mesh()
    r=rng('木香薔薇',key)
    for j in range(6):
        p=(r.uniform(-.244,.244),r.uniform(-.121,.053),.015)
        drop=r.uniform(.3,1.072)
        phase=r.uniform(0,4.71)
        for i in range(9):
            q=(p[0]+r.uniform(-.04,.044),-.117+.066*sin(phase+i*.671),-(i+1)*drop/9)
            m.rod(p,q,.0083,TWIG,4,.0075,False)
            for k in range(3):
                blade(m,q,r.uniform(-pi,pi),r.uniform(-1.16,.983),r.uniform(.099,.151),.076,
                      r.choice(LIME_GREEN if i<5 else JADE))
            p=q
            if (i+j)%4:continue
            for h in range(3):
                a=2.39996*h
                d=(cos(a),-.89,sin(a))
                corolla(m,point(p,(.083,d)),d,r.uniform(.045,.073),r.choice(SALMON if key%2 else BLOOM[:2]),r)
    return m

"""Hand-set granite, garden edges and rising walks for the glass quarter.

Axes for a flight are +X uphill, +/-Y the edges. Every nosing is also a
navigation surface. Irregular joints are cosmetic and never catch a foot.
"""
from math import dist
from ribbons import *
from plants import petal, BLOSSOMS

SLAB=('a9a59d',ROCK)
BASALT=('636776',ROCK)
ROPE=('cead79',BRUSH)
BRANCH=('603e37',PLANK)
COPING=('cec7b7',ROCK)
GILT=('c49459',METAL)
STEEL=('424555',METAL)
COAL=('35445a',METAL)
LUMEN=('ffcb75',LIGHT)
CINDER=('76716a',ROCK)
TAN=('e0cbab',ROCK)
LAVA='827779 636376 68676c 838186 81858b 8e8982 686461 635d5e 605562 727781 929387'.split()


def offset(p,x=0,y=0,z=0):return vadd(p,(x,y,z))


def laid_stone(m,p,q,h,code,*,tilt=.07,scale=1.,fill=True):
    """A bonded battered face, viewed from the right of p to q.

    Work on the exposed plinth only. An uninterrupted lime core lies behind
    the chamfers. Both endpoints are at the level of the coping.
    """
    if h<.07:return
    length=dist(p[:2],q[:2])
    if length<.1:return
    r=rng('rubble',code)
    rows=max(1,round(h/(.437*scale)))
    with m.at(p,frame(p,q)):
        dz=(q[2]-p[2])/length
        def here(x,z,lift=0):return (x,tilt*z-lift,z+x*dz)
        if fill:
            m.face([here(0,-h),here(length,-h),here(length,0),here(0,0)],('544f4a',ROCK))
        for j in range(rows):
            z0,z1=-h*j/rows-.009,-h*(j+1)/rows+.009
            x=0.
            while x<length-.02:
                right=min(length,x+scale*r.uniform(.453,.951)*(.627 if not x and j%2 else 1))
                if length-right<.283*scale:right=length
                a,b=x+.009,right-.009
                x=right
                width=b-a
                ribbon=min(width*.227,.068*scale,r.uniform(.042,.12))
                lift=r.uniform(.041,.11)*scale
                c=ink(r.choice(LAVA),ROCK)
                vein=shade(c,r.uniform(.734,.841))
                rect=[(a,z1),(b,z1),(b,z0),(a,z0)]
                cut=[];edge=[]
                for k,(u,v) in enumerate(rect):
                    frac=r.uniform(.24,1.)
                    du=(1 if k in (0,3) else -1)*ribbon
                    dv=(1 if k<2 else -1)*ribbon
                    cut.append(here(u+frac*du,v+frac*dv,lift*r.uniform(.82,1.19)))
                    edge.append(here(u,v,.003))
                m.face(cut,c,colors=[shade(c,j) for j in (.855,.937,1.073,1.)])
                for k in range(4):
                    m.face([edge[k-1],edge[k],cut[k],cut[k-1]],shade(c,1.178) if k==3 else vein)


def platform(m,x1,x2,y1,y2,z,mat=SLAB,h=9.5):
    m.box(((x1+x2)*.5,(y1+y2)*.5,z-h*.5),(x2-x1,y2-y1,h),STONEWALL,True,top=mat,bottom=False)


def eaves_light(m,p,scale=1.,angle=0.,metal=BLACKWOOD):
    """Timber and oiled paper lamp with inset frosted panes."""
    s=scale
    with m.at(p,angle):
        def box(x,y,z,u,v,h,a):
            m.box((x*s,y*s,z*s),(u*s,v*s,h*s),a)
        box(0,0,.065,.442,.442,.13,GRANITE)
        box(0,0,.308,.264,.264,.461,metal)
        box(0,0,.487,.41,.41,.076,metal)
        box(0,0,.821,.307,.307,.62,LUMEN)
        for a in (-.16,.16):
            for b in (-.16,.16):box(a,b,.836,.036,.036,.672,metal)
            for b in (-.091,0.,.091):
                box(a,b,.836,.012,.012,.598,metal)
                box(b,a,.836,.012,.012,.598,metal)
        for z in (.59,1.031,1.103):box(0,0,z,.351,.351,.018,metal)
        box(0,0,1.141,.508,.508,.052,metal)
        for a,b in pairs([0,.5*pi,pi,1.5*pi,tau]):
            m.face([(s*.38*cos(v+pi*.25),s*.38*sin(v+pi*.25),s*1.162) for v in (a,b)]+[(0,0,1.319*s)],COAL)
        m.ell((0.,0.,1.313*s),(.047*s,.047*s,.069*s),GILT,0)
        m.block((0,0,.57*s),(.362*s,.362*s,1.118*s))


def rail(m,a,b,color=BRANCH,*,thin=False,block=True):
    """Balusters, bronze cappings, side rails and corner newels."""
    span=dist(a[:2],b[:2])
    count=max(1,int(ceil(span/1.418)))
    angle=frame(a,b)
    if span<.11:return
    with m.at(a,angle):
        slope=(b[2]-a[2])/span
        def beam(z,w,h,mat):
            m.beam((0,0,z),(span,0,z+span*slope),w,h,mat)
        for j in range(count+1):
            x=span*j/count
            z=slope*x
            m.box((x,0,z+.034),(.142,.142,.102),CINDER)
            m.box((x,0,z+.477),(.089,.089,.956),color)
            m.box((x,0,z+.971),(.113,.112,.066),GILT)
            m.box((x,0,z+.887),(.111,.123,.022),GILT)
        beam(.866,.114,.088,color)
        beam(.184,.073,.067,color)
        if thin:
            beam(.506,.038,.041,color)
        else:
            for i in range(count):
                for j in range(1,8):
                    x=span*(i+j/8)/count
                    m.box((x,0,x*slope+.537),(.038,.034,.679),color)
        if block:
            m.block((span*.5,0,.425+span*slope*.5),(span,.082,.89+abs(span*slope)))


def tread(m,x0,x1,width,z,f,q,side):
    """Three or four worn blocks carry the foot, above a deep continuous core."""
    W=width*.5
    m.box(((x0+x1)*.5,0,z-3.697),(x1-x0+.002,width,7.394),STONEWALL,True,top=shade(SLAB,.74),bottom=False)
    r=rng('riser',q,f)
    cuts=steps(-W,W,.84)
    for j in range(1,len(cuts)-1):cuts[j]+=r.uniform(-.183,.183)
    for j,(y0,y1) in enumerate(pairs(cuts)):
        stone=shade(r.choice((SLAB,SLAB,GRANITE,COPING)),r.uniform(.924,1.013))
        base=x0-r.uniform(.012,.031)
        m.box(((base+x1)*.5,(y0+y1)*.5,z-.093),(x1-base,y1-y0-.008,.207),shade(stone,.803),top=stone,bottom=False)
        m.box((base+.022,(y0+y1)*.5,z+.005),(.051,y1-y0-.007,.026),shade(stone,1.118))
        if j==1 and (f+1)%4==0:
            m.box((base+.022,(y0+y1)*.5,z+.019),(.021,.245,.005),GILT)
    for sign in side:
        h=.087 if sign==1 else .145
        m.box(((x0+x1)*.5,sign*(W+.01),z-3.2+h),(x1-x0+.003,.194,6.401),STONEWALL,top=GRANITE,bottom=False)
        m.box(((x0+x1)*.5,sign*(W+.01),z+h-.031),(x1-x0+.004,.204,.069),COPING)
        if not (f+1)%4:
            m.box((x0-.008,sign*(W+.01),z-.013),(.012,.122,.073),STEEL)
            m.box((x0-.017,sign*(W+.01),z-.008),(.015,.089,.038),LUMEN)
        for i in range(r.randrange(5)):
            petal(m,(r.uniform(x0+.06,x1-.04),sign*(W-r.uniform(.127,.402)),z+.017),r.uniform(.025,.047),.031,r.random()*tau,.043,r.choice(BLOSSOMS),.11)


def flight(m,p,q,count,width,name,sides=(-1,1)):
    """Return prescribed foot centres at the *actual* height of each tread."""
    run=dist(p[:2],q[:2])
    rise=q[2]-p[2]
    assert .137<rise/count<.18 and .286<run/count<.416,(name,run/count,rise/count)
    path=[]
    with m.at(p,frame(p,q)):
        for i in range(count):
            x0=i*run/count
            x1=(i+1)*run/count
            z=rise*(i+1)/count
            tread(m,x0,x1,width,z,i,name,sides)
            path.append(rnd(m.pt(((x0+x1)*.5,0,z))))
        for sign in sides:
            y=sign*(width*.5+.01)
            for i in (0,1):
                z=.482+.541*i+rise/count*.5
                a=(-.12,y,z-.058)
                b=(run+.13,y,z+rise+.073)
                m.rod(a,b,.021+.013*i,BRANCH if i else STEEL,9)
                if i:
                    for x,u,h in (a,b):
                        m.rod((x,u,h),(x,u,h-.147),.034,GILT,9)
            for i in range(0,count,3):
                z=rise*(i+1)/count
                x=run*(i+.5)/count
                m.post(x,y,z+.039,.985,.0266,STEEL)
                m.post(x,y,z+.117,.096,.044,GILT)
                m.post(x,y,z+.933,.066,.044,GILT)
            for j in range(count):
                x=run*(j+.5)/count
                z=rise*(j+1)/count
                m.block((x,y,z+.389),(run/count,.114,.922))
    return path

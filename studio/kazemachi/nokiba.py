"""軒端 • a demountable timber bay, lattice, roof and carved portico.

The bay is one ken. The ridge is parallel to X. The hipped volume ends
under a shorter triangular gable. Rolled caps, rafter tails and gutters
have their own draw distance so a far silhouette costs very little.
"""
from cliff import *

KEN=1.82
SUGI=('743e33',PLANK)
CEDAR_RED=('a25135',PLANK)
TEAK=('935e42',PLANK)
HINOKI=('ddb17a',PLANK)
OLD=('483636',PLANK)
INK=('38333d',PLANK)
COPPER_ROOF=('46706d',METAL)
IVORY=('fff0d9',LIME)
WASHI=('fff3dc',BRUSH)
BLUE=('38548b',SLATE)
SMOKE=('44526b',SLATE)
SHELL=('e2cca9',LIME)
CELADON=('a6d9cb',SCREEN)
WHEAT=('ffc56b',LIGHT)


def asanoha(m,x,y,z,w,h,tone=HINOKI):
    """A panel of sixfold hemp leaves in the transom over a sliding screen."""
    radius=min(h*.48,w*.31)
    count=max(1,round(w/(1.787*radius)))
    with m.at((x,y,z)):
        m.box((0,.026,0),(w,.045,h),('513c37',PLANK))
        for i in range(count):
            u=w*((i+.5)/count-.5)
            ring=[(u+r*w/(2*count*.866026),-.009,s*radius) for r,s in circle(6,pi/2)]
            for j,a in enumerate(ring):
                b=ring[j-1]
                k=along((u,-.014,0),along(a,b,.5),.672)
                m.beam(a,b,.016,.016,tone)
                m.beam(a,(u,-.013,0.),.013,.013,tone)
                m.beam(k,along(a,b,.5),.009,.012,tone)
                m.beam(k,a,.009,.012,tone)
                m.beam(k,b,.009,.012,tone)
        for sign in (-1.,1.):
            m.box((sign*w*.5,0,0),(.043,.093,h+.041),TEAK)
            m.box((0,0,sign*h*.5),(w,.093,.042),TEAK)


def lattice(m,x,y,z,w,h,*,cols=5,rows=7,frame=TEAK,pane=WASHI,kick=.218,twin=True,trim=False):
    """Face -Y. Backing, rails, kick plate, catches and mortised muntins."""
    with m.at((x,y,z)):
        for side in (-1,1):
            m.box((w*.5*side,0,h*.5),(.048,.074,h),frame)
            m.box((0,0,h*(side+1)*.5),(w,.077,.056),frame)
        if kick:
            m.box((0,0,kick*.5),(w-.037,.052,kick),frame)
            m.box((0,-.009,kick),(w,.081,.034),frame)
        height=h-kick
        if pane:
            m.face([(-w*.5,0,kick),(w*.5,0,kick),(w*.5,0,h),(-w*.5,0,h)],pane,[(0.,-.21),(1.,-.21),(1.,.96),(0.,.96)])
        if twin:
            m.box((0,-.011,h*.5),(.046,.071,h),frame)
            if h>1.5:
                for side in (-1,1):
                    u=(w*.5-.051)*side
                    m.box((u,-.042,.852),(.033,.014,.16),GILT)
                    m.box((u,-.051,.852),(.018,.006,.127),INK)
        for j in range(1,cols):
            m.box((w*(j/cols-.5),-.001,kick+height*.5),(.019,.042,height),frame)
        for j in range(1,rows):
            m.box((0,-.003,kick+height*j/rows),(w,.034,.015),frame)
        if trim:
            for f in (-1,1):
                m.box((w*.51*f,0,h*.5),(.084,.119,h+.099),OLD)
                m.box((0,-.018,h*(1+f)*.5),(w+.178,.145,.081),OLD)


def post(m,p,H,w=.194,tone=OLD,base=True):
    x,y,z=p
    m.box((x,y,z+H*.5),(w,w,H),tone,False)
    if base:
        m.box((x,y,z+.086),(w+.093,w+.093,.172),SLAB)
        m.box((x,y,z+.189),(w+.032,w+.032,.058),COAL)
        m.box((x,y,z+.229),(w+.021,w+.021,.021),GILT)
    for h,edge,d in ((-.42,.031,.047),(-.369,.011,.033),(-.29,.097,.081),(-.15,.164,.22)):
        m.box((x,y,z+H+h),(w+edge,w+edge,d),tone if edge>.074 else GILT)


def bracket(m,p,w=.169,tone=OLD):
    """Stacked bracket arms under the deep eaves."""
    with m.at(p):
        for i,(x,y,z) in enumerate(((1.62,1.62,0.),(3.76,1.22,.467),(1.09,5.132,.976),(5.871,.938,1.494))):
            m.box((0,0,z*w),(x*w,y*w,.552*w),tone if i%2 else SUGI)
        for f in (-1.,1.):
            m.box((f*w*1.48,0,w*.982),(w*.83,w*1.18,w*.603),TEAK)
            m.box((0,f*w*2.106,w*1.51),(w*1.202,w*.766,w*.73),TEAK)
            m.box((f*w*2.924,0,w*1.493),(w*.043,w*.743,w*.356),HINOKI)


def eave_disc(m,x,y,z,r,body,end):
    m.rod((x,y+.179,z+.043),(x,y,z),r,body,8)
    m.rod((x,y-.009,z),(x,y-.025,z),r*1.084,end,9)
    m.rod((x,y-.025,z),(x,y-.031,z),r*.615,shade(body,.77),7)


def irimoya(shell,d,span,depth,z,rise,hip=1.69,roof=SMOKE,trim=OLD,bow=.186):
    """The swept lower hip, front apron and side gables share all knots.

    span and depth are full extents over the *finished eaves*, not wall axes.
    Rise is measured from the centreline of the eave to the ridge tile bed.
    """
    X=span*.5
    Y=depth*.5
    assert 0.<hip<min(X,Y)
    cap=ink(shade(roof,1.19),METAL)
    sill=shade(roof,.841)
    def point(x,t,f):
        ridge=rise*(t*.755+.245*t*t)
        return x,Y*f*(1.-t),z+ridge+bow*(abs(x)/X)**5*(1.-t*.814)
    def width(t):return X-min(hip,t*Y)
    def eave(m,a,b):
        m.beam(offset(a,z=-.176),offset(b,z=-.176),.123,.212,trim)
        m.beam(offset(a,z=-.063),offset(b,z=-.063),.134,.064,sill)
        m.rod(offset(a,z=.017),offset(b,z=.017),.041,cap,7)
    cuts=sorted(set([0.,hip/Y,1.]+[k/8 for k in range(1,8)]))
    # Per-row strips let the tiled eave curl at the corners in both axes.
    for f in (-1,1):
        coords=steps(-1.,1.,.137)
        for a,b in pairs(cuts):
            for u,v in pairs(coords):
                A=point(width(a)*u,a,f)
                B=point(width(a)*v,a,f)
                C=point(width(b)*v,b,f)
                D=point(width(b)*u,b,f)
                poly=[A,B,C,D][::-f]
                shell.face(poly,roof,[(x/3.46,y/3.106) for x,y,_ in poly])
                shell.face([offset(p,z=-.124) for p in poly[::-1]],trim)
                if a==0:eave(shell,A,B)
                if a>=hip/Y:
                    for k in (-1.,1.):
                        if u* k!=1. and v*k!=1.:continue
                        S=point(k*width(a),a,f);T=point(k*width(b),b,f)
                        shell.beam(offset(S,z=-.112),offset(T,z=-.112),.226,.217,IVORY)
                        shell.beam(S,T,.276,.092,roof)
                        d.rod(offset(S,z=.036),offset(T,z=.036),.063,cap,7)
        for pos in steps(-X+.127,X-.128,.248):
            A=point(pos,0,f)
            R=point(pos*.961,min(1.347/Y,.59),f)
            d.beam(offset(A,z=-.258),offset(R,z=-.258),.084,.132,trim)
            d.box(offset(A,y=.043*f,z=-.261),(.071,.011,.102),SHELL)
            with d.at(A,0. if f<0 else pi):
                eave_disc(d,0,-.089,.034,.057,cap,shade(cap,1.191))
        for u,v in pairs(steps(-X,X,.671)):
            a,b=point(u,0,f),point(v,0,f)
            d.rod(offset(a,y=.116*f,z=-.117),offset(b,y=.116*f,z=-.117),.062,COPPER_ROOF,7)
            d.beam(offset(b,z=-.188),offset(b,y=.143*f,z=-.114),.042,.042,STEEL)
        # End aprons, diagonal caps and a ventilated plaster gable.
        for a,b in pairs([k for k in cuts if k<=hip/Y]):
            corners=[point(f*width(t),t,s) for t,s in ((a,-1),(b,-1),(b,1),(a,1))]
            poly=corners[::-f]
            shell.face(poly,roof,[(y/3.334,x/3.12) for x,y,_ in poly])
            shell.face([offset(p,z=-.126) for p in poly[::-1]],trim)
            if not a:eave(shell,corners[0],corners[-1])
            for k in (-1,1):
                A=point(f*width(a),a,k)
                B=point(f*width(b),b,k)
                shell.rod(offset(A,z=.078),offset(B,z=.078),.101,cap,8)
        for pos in steps(-Y+.163,Y-.153,.25):
            with d.at((X*f,pos,z+bow),f*pi/2):
                eave_disc(d,0,-.091,.034,.056,cap,shade(cap,1.11))
        with shell.at(((X-hip-.128)*f,0.,0.),f*pi/2):
            h=point(width(hip/Y),hip/Y,1)[2]
            l=Y-hip
            top=point(X-hip,1.,1.)[2]
            poly=[(-l,0.,h-.244),(l,0.,h-.244),(0.,0.,top-.041)]
            shell.face(poly,IVORY)
            shell.box((0.,-.01,h-.084),(l*2+.079,.178,.176),trim)
            for side in (-1,1):
                shell.beam((l*side,-.007,h-.099),(0.,-.007,top-.128),.132,.12,trim)
            shell.box((0.,0.,(h+top)*.5),(.159,.157,top-h),trim)
            if top-h>.35:
                shell.box((0.,-.029,h+(top-h)*.242),(l*1.412,.113,.11),TEAK)
                for j in (-2,-1,1,2):
                    k=1.-.265*abs(j)
                    shell.box((l*.265*j,0.,h+k*(top-h)*.5),(.089,.126,(top-h)*k),trim)
        with d.at(((X-hip-.09)*f,0.,0.),f*pi/2):
            for k in (-1,1):
                for j in range(7):
                    x=k*l*(.051+.048*j)
                    h1=h+(top-h)*.241
                    d.box((x,-.057,(h1+h)*.5),(.024,.039,h1-h),SUGI)
    # Stacked ridge courses and oversized end tiles with copper centre detail.
    ridge=X-hip
    for j in range(3):
        shell.box((0,0,z+rise+.038+j*.074),(2*ridge+.344+j*.117,.394-j*.047,.071),shade(roof,1.+.05*j))
    shell.rod((-ridge-.353,0,z+rise+.24),(ridge+.353,0,z+rise+.24),.128,cap,9)
    for sign in (-1.,1.):
        with d.at((sign*(ridge+.297),0,z+rise+.169),sign*pi/2):
            d.rod((0,.071,0),(0,-.086,0),.278,sill,16)
            d.loop((0,-.091,0),.228,.027,cap,18,'y')
            for k,u in circle(6):
                d.ell((.133*k,-.092,.133*u),(.045,.017,.045),cap,0)
            d.rod((0,-.084,0),(0,-.125,0),.062,GILT,8)


def karahafu(m,d,p,span,recess,tone=COPPER_ROOF):
    """Undulating copper canopy with a pierced, scalloped cypress fascia."""
    with m.at(p), d.at(p):
        def a(x,v=0):return (span*.5*x,v*recess,span*(.078*cos(pi*x)+.019*cos(tau*x)+.143)+.119*v)
        for k,(u,v) in enumerate(pairs(steps(-1.,1.,.064))):
            A,B=a(u),a(v)
            m.slab([A,B,a(v,1),a(u,1)],.125,tone,OLD)
            m.beam(offset(A,z=-.175),offset(B,z=-.175),.144,.196,SUGI)
            for h,w,mat in ((-.238,.013,HINOKI),(-.049,.021,GILT),(.014,.028,COPPER_ROOF)):
                d.rod(offset(A,y=-.087,z=h),offset(B,y=-.087,z=h),w,mat,7)
            if not k%2:
                d.rod(A,a(u,1),.019,shade(tone,1.38),6)
                d.ell(offset(A,y=-.079,z=-.146),(.024,.012,.024),GILT,0)
        height=span*.063
        m.box((0,.061,height-.179),(span*.851,.171,.139),OLD)
        for x in (-.5,.5):
            m.rod(a(x*2),a(x*2,1),.077,GILT,9)
        for i in range(17):
            u=(i-8)*.081
            v=a(u)[2]-.216
            if v>height-.166:
                d.box((u*span*.5,.051,(v+height-.17)*.5),(.051,.077,v-height+.17),TEAK)
        d.rod((0,-.109,span*.181),(0,-.176,span*.181),.154,GILT,18)
        for k in range(3):
            for p1,p2 in pairs(steps(.09,pi*1.476,.29)):
                def pt(t):
                    b=t+tau*k/3
                    r=.138*(1.-t*.186)
                    return (r*cos(b),-.18,span*.181+r*sin(b))
                d.rod(pt(p1),pt(p2),.012,OLD,5)

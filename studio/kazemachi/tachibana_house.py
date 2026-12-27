"""One-ken domestic carpentry for 橘の屋敷. Local -Y looks down to the orchard."""
from kit import *
from nokiba import irimoya, lattice, asanoha, bracket, karahafu
from rooms import table, chair, books, cup, vase

K=1.82
F=.475
C=('593a32',PLANK)
D=('352936',PLANK)
RED=('8f4935',PLANK)
TEAK=('a16b49',PLANK)
PINE=('cc995e',PLANK)
M=('e8ddbb',LIME)
BONE=('ffefcf',BRUSH)
PAPER=('fff1cc',SCREEN)
BLUE=('254963',BRUSH)
GOLD=('e3b86a',METAL)
BLACK=('333443',METAL)
TILECAP=('435773',SLATE)
STONEBASE=('8f8d89',ROCK)
LIGHTP=('ffe3a6',LIGHT)
WHITE=('efe8d9',TILE)
RIBBON=('426473',BRUSH)
MOSS=('777f46',BRUSH)


def crest(m,p,r,col=GOLD):
    """Five mandarin petals and a seed. The crest faces the street."""
    with m.at(p):
        for u,v in circle(5,pi*.5):
            points=[(r*(.584*u+.365*a*u-.271*b*v),0,r*(.584*v+.365*a*v+.271*b*u)) for a,b in circle(12)]
            m.face(points,col)
        m.rod((0,0,0),(0,-.009,0),.151*r,col,10)
        m.loop((0,0,0),r*1.12,r*.039,col,30,'y',5)


def andon(m,p,sz=1):
    with m.at(p):
        b=.336*sz
        m.box((0,0,0),(b,b,b*1.422),LIGHTP)
        for s in (-1,1):
            for t in (-1,1):m.box((s*b*.476,t*b*.476,0),(.026,.026,b*1.5),C)
            m.box((0,0,s*b*.77),(b+.074,b+.074,.048),D)
            m.box((0,0,s*b*.49),(b+.008,b+.008,.016),TEAK)
        m.post(0,0,b*.817,b*.235,.012,BLACK,7)
        crest(m,(0,-b*.506,0),b*.27,RED)


def ceiling(t,m,x,y,z,span,depth):
    m.box((x,y,z),(span,depth,.13),TEAK)
    for i in steps(x-span/2+.035,x+span/2-.035,.918):
        m.box((i,y,z-.087),(.057,depth,.075),C)
    for j in steps(y-depth/2+.044,y+depth/2-.044,3.649):
        m.box((x,j,z-.131),(span,.169,.141),C)


def deck(m,x0,x1,y0,y1,z=F,stone=False):
    a,b=(x0+x1)/2,(y0+y1)/2
    w,h=x1-x0,y1-y0
    m.box((a,b,z/2-.043),(w,h,z+.086),STONEBASE if stone else C,True,
          ('aeaaa3',STONE) if stone else TEAK)
    if stone:return
    for g in (-1,1):
        m.box((a,b+(h*.5+.008)*g,z-.109),(w,.05,.18),RED)
        m.box((a+(w*.5+.012)*g,b,z-.109),(.051,h,.18),RED)
    # Narrow individual boards with a dark recess between them.
    for i,(ya,yb) in enumerate(pairs(steps(y0,y1,.208))):
        seam=2.51+((i*31)%27)*.092
        for u,v in pairs([x0]+list(steps(min(x0+seam,x1),x1,5.32)) if w>seam else [x0,x1]):
            m.box(((u+v)*.5,(ya+yb)*.5,z+.004),(v-u-.007,yb-ya-.006,.012),
                  shade(TEAK,.948+((i*13+int(u*5))%9)*.013))


def tatami(m,x,y,groups=1):
    # Two mirrored six-mat courses. Stagger borders at neighbouring corners.
    for i in range(groups):
        mats=[(.5,1,1,2),(2,.5,2,1),(.5,3,1,2),(1.5,2,1,2),(2.5,2,1,2),(2,3.5,2,1)]
        for j,(u,v,a,b) in enumerate(mats):
            px=x+(3*i+u)*.91
            py=y+(.91*v if i%2==0 else .91*(4-v))
            with m.at((px,py,F+.016),0 if a>b else pi/2):
                m.box((0,0,.003),(1.811,.901,.018),('c3ba80' if (i+j)%3 else 'c9c288',TATAMI))
                for s in (-1,1):
                    m.box((0,.425*s,.015),(1.811,.048,.01),('354d4c',BRUSH))
                    m.box((0,.403*s,.021),(1.811,.005,.003),'8f996e')


def moon_window(m,d,w,h=2.28):
    # Square plaster face around an open, timber-lined circular reveal.
    r=min(w*.426,h*.421)
    for a,b in pairs(steps(0,tau,.099)):
        def edge(t):
            x,y=cos(t),sin(t)
            return 1/max(abs(x)/(w*.5),abs(y)/(h*.5))
        def u(t,q,v=0):return (cos(t)*q,v,h*.51+sin(t)*q)
        m.slab([u(a,r),u(a,edge(a)),u(b,edge(b)),u(b,r)],.012,M)
        m.face([u(a,r,-.065),u(a,r,.065),u(b,r,.065),u(b,r,-.065)],C)
    for s in (-1,1):d.loop((0,.061*s,h*.51),r,.048,C,48,'y',6)
    for i in [-.63,-.39,.39,.63]:
        dz=r*sqrt(1-i*i)
        d.box((r*i,0,h*.51),(.025,.036,2*dz),TEAK)
    for j in [-.6,-.53,.41]:
        d.box((0,0,h*.51+j*r),(2*r*sqrt(1-j*j),.048,.024),TEAK)


def shoji(m,z,width,height,kick,rows):
    # The town shader discards the reverse of exterior glazing. Paper needs
    # its own inner face, also when the panel moves across another bay.
    lattice(m,0,0,z,width,height,cols=8,rows=rows,frame=TEAK,pane=PAPER,kick=kick)
    x=width*.5
    m.face([(x,.003,z+kick),(-x,.003,z+kick),(-x,.003,z+height),(x,.003,z+height)],
           PAPER,[(0.,-.21),(1.,-.21),(1.,.96),(0.,.96)])


def joinery(t,m,d,start,end,pattern,z=F,top=3.26):
    """One character per structural bay. Openings and door pockets share a frame."""
    angle=frame(start,end)
    L=hypot(end[0]-start[0],end[1]-start[1])
    w=L/len(pattern)
    h=2.127
    with m.at((*start,z),angle),d.at((*start,z),angle):
        for i in range(len(pattern)+1):
            if i and i<len(pattern) and pattern[i-1:i+1]=='--':continue
            x=w*i
            m.box((x,0,(top-z)*.5),(.142,.151,top-z),C,False)
            d.box((x,0,.053),(.158,.168,.093),D)
            d.box((x,0,h+.028),(.174,.201,.08),C)
        m.box((L/2,0,h+.053),(L,.17,.115),C)
        m.box((L/2,0,top-z-.023),(L,.191,.206),D)
        for i,code in enumerate(pattern):
            x=(i+.5)*w
            with m.at((x,0,0)),d.at((x,0,0)):
                if code not in '-o':
                    H=top-z-h-.2
                    if H>.02:m.box((0,0,h+.109+H/2),(w-.116,.087,H),M)
                    if code in 'gafk' and H>.18:
                        asanoha(d,0,-.057,h+.101+H*.5,w-.136,H*.867,PINE)
                if code in 'o-':continue
                if code in 'gfk':
                    d.box((0,0,.018),(w,.142,.032),TEAK)
                    for dy in (-.042,.042):d.box((0,dy,.036),(w,.009,.004),BLACK)
                    # Retract into a neighbouring bay, never through the corner.
                    skin={'g':'slider','f':'fusuma','k':'kura-door'}[code]
                    towards_right=i==0 or (i<len(pattern)-1 and pattern[i-1] in 'gfk')
                    yaw=m.yaw
                    # Adjacent doors in the rear corridor pass on separate tracks.
                    inner=0<i<len(pattern)-1 and pattern[i-1] in 'gfk' and pattern[i+1] in 'gfk'
                    centre=m.pt((0,.137 if inner else -.137,0))
                    t.place('tachibana/'+skin,centre,yaw,(w/1.54,1,h/2.13),
                            'doors','slide#right' if towards_right else 'slide')
                    t.doors.append(dict(style=skin,local=rnd(m.pt((0,0,0))),angle=round(yaw,6),width=round(w,4)))
                    continue
                m.block((0,0,1.),(w,.119,2.1))
                if code=='w':
                    m.box((0,0,.46),(w,.105,.92),M)
                    d.box((0,0,.93),(w,.211,.085),TEAK)
                    lattice(d,0,0,.97,w-.15,1.131,kick=0,cols=4,rows=3,pane=('cddfdc',GLASS))
                elif code=='m':moon_window(m,d,w-.12,h)
                elif code in 'sa':
                    shoji(d,.025,w-.127,h-.054,.266,6)
                elif code=='l':
                    m.box((0,0,h/2),(w-.049,.076,h),D)
                    for sx in steps(-w*.42,w*.42,.086):
                        m.box((sx,-.055,h/2),(.046,.068,h),TEAK)
                else:
                    m.box((0,0,h/2),(w-.091,.11,h),M)
                    m.box((0,0,.174),(w,.131,.347),C)
                    for zh in (.059,.336):m.box((0,0,zh),(w,.164,.047),TEAK)


def make_slider(t):
    m=Mesh()
    shoji(m,.014,1.484,2.102,.328,5)
    for s in [-1,1]:
        m.box((.625,.062*s,1),(.054,.03,.179),BLACK)
        m.box((.625,.081*s,1),(.018,.012,.118),GOLD)
    t.w.add('tachibana/slider',m,'craft')

    for skin,panel in [('fusuma',('efe0bd',BRUSH)),('kura-door',('6c4338',PLANK))]:
        d=Mesh()
        d.box((0,0,1.063),(1.498,.072,2.121),D)
        for side in [-1,1]:
            with d.at((0,.042*side,0),pi if side>0 else 0):
                d.box((0,0,1.066),(1.426,.017,2.042),panel)
                if skin=='fusuma':
                    for k,color in enumerate(['b5be9b','879f88','83928b']):
                        for a,b in pairs(steps(-.713,.713,.109)):
                            def y(u):return .376+.094*sin(u*3.61+.471*k)-.092*k
                            v=-.012-k*.004
                            d.face([(a,v,.054),(b,v,.054),(b,v,y(b)),(a,v,y(a))],color)
                    d.rod((.527,-.011,.981),(.527,-.027,.981),.071,BLACK,16)
                    d.loop((.527,-.028,.981),.059,.008,GOLD,16,'y')
                    crest(d,(0,-.011,1.579),.118,('af905f',BRUSH))
                else:
                    for x in steps(-.648,.648,.157):
                        d.box((x,-.016,1.061),(.119,.032,1.979),TEAK)
                    for z in (.14,.52,1.609,1.984):
                        d.box((0,-.047,z),(1.411,.064,.073),BLACK)
                        for x in [-.52,0,.52]:d.ell((x,-.082,z),(.017,.011,.017),GOLD,0)
                    d.loop((.486,-.062,1.051),.095,.018,BLACK,16,'y')
        t.w.add('tachibana/'+skin,d,'craft')


def stepset(m,x,y,width,yaw=0):
    with m.at((x,y,0),yaw):
        for j in [0,1]:
            z=(2-j)*.158
            m.box((0,-.215-.421*j,z/2-.013),(width+j*.31,.441,z+.026),STONEBASE,True,('bbb29f',STONE))


def lamps(t,d,points):
    for x,y in points:
        entry=(x,y) in [(-8.1,.12),(14.587,8.083)]
        z=2.795 if entry else 2.837
        scale=.799 if entry else 1.07
        hook=z+.251*scale
        d.post(x,y,hook,(3.045 if entry else 3.291)-hook,.013,D)
        andon(d,(x,y,z),scale)
        t.light((x,y,z-.21),48,'ffe1b5')

def casework(m,x,y,width,height,z=F,r=None,n=4):
    m.box((x,y,z+height*.5),(width,.346,height),C,False)
    for k in range(n):
        h=height/n
        if r:
            books(m,x,y-.246,z+h*k+.071,width-.126,round(width/.072),r)
            m.box((x,y-.231,z+k*h+.034),(width,.367,.05),TEAK)
        else:
            m.box((x,y-.18,z+k*h+h/2),(width-.047,.036,h-.027),TEAK)
            for f in (-1,1):
                m.box((x+width*f*.298,y-.221,z+(k+.5)*h),(.141,.046,.037),BLACK)
    m.box((x,y-.054,z+height),(width+.05,.52,.046),RED)


def scroll(m,x,y,z,w,h,variant=0):
    with m.at((x,y,z)):
        m.box((0,0,0),(w,.031,h),[BLUE,('715656',BRUSH),MOSS][variant%3])
        m.box((0,-.019,0),(w*.817,.017,h*.779),BONE)
        m.rod((-.57*w,0,-.5*h),(.57*w,0,-.5*h),.024,D)
        m.rod((0,-.028,.161*h),(0,-.04,.161*h),w*.154,'d86948',20)
        for i,c in enumerate(['a8b2a0','718a86','496076']):
            bottom=-h*(.25+.052*i)
            hills=[(-.405,bottom),(.405,bottom),(.405,bottom+h*.137),(.173,bottom+h*.222),(-.08,bottom+h*.119),(-.25,bottom+h*.246),(-.405,bottom+h*.184)]
            for (u,v),(a,b) in pairs(hills[2:]):
                m.face([(w*a,-.043-i*.002,bottom),(w*u,-.043-i*.002,bottom),(w*u,-.043-i*.002,v),(w*a,-.043-i*.002,b)],c)
        m.box((.26*w,-.053,-.29*h),(.125*w,.006,.111*w),'b34231')


def bedding(m,x,y,angle,col):
    with m.at((x,y,F+.046),angle):
        m.box((0,0,.057),(1.14,2.087,.107),BONE,False)
        m.box((0,-.146,.141),(1.168,1.673,.101),col)
        for j in range(7):
            m.box((0,-.86+j*.239,.193),(1.13,.014,.01),shade(col,.86))
        m.box((0,.563,.202),(1.175,.28,.044),('fff9e6',BRUSH))
        m.ell((0,.827,.176),(.392,.203,.096),BONE,2)
        for s in (-1,1):
            m.box((s*.49,-.263,.197),(.03,1.348,.009),PINE)


def mandarin(m,p,r):
    for i,(x,y) in enumerate(circle(5)+[(0,0)]):
        a,b,c=p[0]+x*.088,p[1]+y*.088,p[2]+(.122 if i==5 else .069)
        m.ell((a,b,c),(.05,.052,.047),r.choice(['fba829','f9882a','ffbf45']),1)
        m.ell((a+.022,b,c+.042),(.032,.011,.009),'57884b',0)


def chabudai(t,m,x,y,angle=0,kettle=False):
    with m.at((x,y,F+.046),angle):
        table(m,(0,0,0),1.68,.916,.34,RED,.067)
        for i,(u,v) in enumerate(((-.589,-.806),(.515,-.806),(-.589,.806),(.515,.806))):
            col=[BLUE,RIBBON,('a44941',BRUSH),('6b7954',BRUSH)][i]
            m.box((u,v,.033),(.565,.581,.066),col)
            m.box((u,v,.074),(.543,.543,.024),shade(col,1.132))
            for s in [-1,1]:
                m.box((u+.239*s,v,.088),(.01,.53,.006),PINE)
        m.post(0,0,.341,.013,.19,D,22)
        if kettle:
            m.ell((0,0,.451),(.114,.11,.104),BLACK,2)
            m.rod((.061,0,.45),(.168,0,.506),.041,BLACK,7,.024)
            m.loop((0,0,.531),.097,.012,C,14,'y')
            m.post(0,0,.532,.029,.06,GOLD,12,.024)
        else:mandarin(m,(0,0,.34),t.r)
        for i in (-1,1):
            m.box((.494*i,.157*i,.348),(.481,.343,.009),MOSS if i>0 else BLUE)
            m.post(.468*i,.154*i,.354,.028,.098,WHITE,16,.12)
            cup(m,.592*i,-.104*i,.344,WHITE)
            for j in [0,.025]:
                m.rod((i*.362,i*.32+j,.372),(.632*i,.32*i+j,.379),.006,C,6)


def wet_rooms(t,m,d,f):
    # The back passage touches the laundry, bath and a separate WC.
    joinery(t,m,d,(-9.10,9.1),(-9.10,12.74),'pf')
    joinery(t,m,d,(-7.28,9.1),(-7.28,12.74),'pp')
    joinery(t,m,d,(-12.74,9.1),(-5.46,9.1),'pfff')
    f.box((-10.92,10.92,F+.021),(3.51,3.53,.017),('8eaaa6',TILE))
    f.box((-11.4,11.715,.74),(2.242,1.335,.544),PINE,False)
    f.box((-11.4,11.715,1.013),(1.995,1.145,.024),('86bcca',WATER))
    for a in [-1,1]:
        f.box((-11.4,11.715+.645*a,1.041),(2.247,.102,.086),PINE)
        f.box((-11.4+1.056*a,11.715,1.041),(.146,1.191,.086),PINE)
    f.line([(-12.56,10,1.26),(-12.56,10,2.4),(-12.22,10,2.4)],.022,BLACK,7)
    f.post(-12.22,10,2.339,.062,.137,BLACK,14,.058)
    f.post(-11.93,10,.488,.257,.18,PINE,12,.127)
    f.box((-7.91,12.139,.946),(.842,.812,.945),WHITE,False)
    f.rod((-7.91,11.74,1),(-7.91,11.678,1),.286,BLACK,22)
    f.rod((-7.91,11.676,1),(-7.91,11.656,1),.217,'628294',21)
    with f.at((-8.77,10.114,0),pi*.5):
        casework(f,0,0,1.221,.767,n=3)
        f.ell((0,-.114,1.25),(.356,.22,.087),WHITE)
        f.box((0,.129,1.868),(.864,.078,.927),('a8bfcc',GLASS))
    f.box((-6.39,12.273,.976),(.56,.352,.981),WHITE,False)
    f.ell((-6.39,11.85,.714),(.283,.453,.233),WHITE)
    f.block((-6.39,11.85,.699),(.511,.808,.471))
    f.box((-6.39,11.84,.967),(.528,.727,.052),WHITE)


def furnishings(t,m,d,f):
    r=t.r
    # Tiled doma, step-up, umbrella crock and a pair of worn wooden sandals.
    casework(f,-10.168,.678,1.307,1.096,.158,n=4)
    vase(f,(-10.31,.694,1.29),WHITE,r)
    f.post(-6.026,-.957,.156,.524,.144,('356076',TILE),13,.181)
    for a in [-1,1]:
        f.rod((-6.026,-.957,.272),(-6.028+.182*a,-.941,1.167),.019,GOLD)
        f.rod((-6.026,-.957,.327),(-6.027+.133*a,-.941,.982),.083,BLUE if a<0 else RED,9,.066)
    for x,y in [(-9.145,.46),(-6.926,.608)]:
        for dx in (-.101,.101):
            f.ell((x+dx,y,.187),(.084,.165,.024),C,1)
            f.ell((x+dx,y-.059,.218),(.081,.092,.035),RIBBON,1)
    # Everyday kitchen, wood worktop, sink, hob, hanging utensils and refrigerator.
    f.box((-12.04,6.527,1.467),(.859,.907,1.98),('b4c6c5',METAL),False)
    for z in (.94,1.551,1.912):
        f.box((-12.04,6.066,z),(.832,.019,.023),BLACK)
    for j in range(6):
        x=-11.184+j*.622
        casework(f,x,6.786,.602,.836,n=3)
        f.box((x,6.78,1.317),(.635,.685,.073),PINE)
        if j!=3:
            f.box((x,6.986,2.505),(.602,.351,.73),TEAK)
            f.box((x,6.796,2.248),(.105,.057,.024),BLACK)
    f.box((-10.813,6.76,1.377),(.913,.511,.041),('5b7882',METAL))
    f.line([(-10.79,7.012,1.354),(-10.79,7.012,1.757),(-10.79,6.76,1.756),(-10.79,6.76,1.682)],.018,BLACK)
    f.box((-8.539,6.76,1.387),(.87,.531,.052),BLACK)
    for i in [-1,1]:
        f.post(-8.539+i*.215,6.76,1.423,.031,.151,C,14)
    f.post(-8.743,6.76,1.452,.221,.143,('a83c2c',METAL),15,.169)
    f.post(-8.743,6.76,1.673,.037,.181,WHITE,13,.061)
    for j,col in enumerate([RIBBON,WHITE,RED,PINE]):
        f.post(-9.956+j*.216,6.88,1.357,.243,.077,col,10,.065)
        f.post(-9.956+j*.216,6.88,1.598,.041,.078,D)
    table(f,(-10.424,4.752,F),2.241,.915,.737,TEAK)
    mandarin(f,(-10.42,4.75,1.22),r)
    for x in [-11.1,-9.78]:
        for dy in [-1,1]:chair(f,(x,4.752+dy*.745,F),0 if dy>0 else pi)
        cup(f,x,4.582,1.217)
    # Twin tatami rooms. A screen can close off the reception room from dinner.
    chabudai(t,f,-2.792,5.373,0,False)
    chabudai(t,f,2.728,5.425,0,True)
    casework(f,-4.103,6.874,2.19,.761,n=3)
    # Family crockery and a fruit tray. The city keepsakes belong to their
    # original residents and are never cloned into the player's house.
    with f.at((-4.161,6.783,1.27)):
        f.post(0,0,0,.044,.196,TEAK,16,.237)
        f.loop((0,0,.054),.211,.021,PINE,20)
        mandarin(f,(0,0,.051),r)
        for j in range(4):f.post(.578,0,.033+j*.062,.067,.076,WHITE,12,.139)
        vase(f,(-.738,0,.024),RIBBON,r)
    casework(f,-1.45,6.852,1.799,1.69,r=r,n=4)
    f.box((1.79,6.888,.578),(3.348,.613,.187),RED,False)
    f.post(3.377,6.614,.654,2.36,.078,C,10,.061)
    scroll(f,1.424,7.171,1.853,.818,1.741)
    vase(f,(2.444,6.774,.686),('376673',TILE),r)
    andon(f,(.544,6.793,.957))
    # Bedroom, work journal and futon under the reading lamp.
    bedding(f,7.103,5.491,0,('456b80',BRUSH))
    casework(f,6.662,6.788,2.143,.782,n=3)
    andon(f,(6.102,6.788,1.54),.942)
    table(f,(10.145,5.312,F),.739,2.227,.703,TEAK)
    chair(f,(9.347,5.34,F),pi/2)
    for i in range(4):
        with f.at((10.06,5.474,1.187+i*.029),.09*i):
            f.box((0,0,0),(.302,.221,.028),BONE if i%2 else BLUE)
    f.box((10.086,4.895,1.186),(.342,.535,.012),BONE)
    f.rod((9.945,4.838,1.198),(10.126,4.98,1.201),.009,BLACK)
    vase(f,(10.241,6.107,1.189),WHITE,r)
    # North wing opens off the running corridor. Private bedroom, library, craft room.
    for i in range(4):
        casework(f,.992+i*1.762,12.33,1.722,2.136,r=r,n=5)
    table(f,(3.11,10.881,F),3.46,1.064,.739)
    for x in (1.87,3.122,4.29):
        chair(f,(x,11.675,F))
        cup(f,x,10.672,1.217)
        for i in [0,1]:f.box((x+.264,10.913,1.221+i*.051),(.234,.278,.049),BLUE if i else TEAK)
    table(f,(10.727,11.61,F),3.336,1.197,.811,C)
    casework(f,8.072,12.348,1.344,1.891,r=r,n=4)
    for i in range(7):
        f.box((9.45+i*.423,11.884,1.424),(.341,.31,.236),[RIBBON,TEAK,MOSS][i%3])
        f.box((9.45+i*.423,11.71,1.424),(.128,.02,.068),BONE)
    # The half-finished scale model of a coastal cutter on the craft bench.
    with f.at((10.22,11.344,1.298),-.132):
        f.box((0,0,.02),(.938,.244,.04),C)
        for x in (-.252,.25):f.box((x,0,.077),(.034,.12,.089),GOLD)
        f.ell((0,0,.177),(.476,.123,.092),PINE,2)
        f.post(.051,0,.203,.655,.012,C,7)
        f.face([(.037,0,.79),(-.371,0,.288),(.037,0,.288)],BONE)
        f.face([(.063,0,.709),(.064,0,.288),(.396,0,.288)],RIBBON)
        f.face([(.051,0,.851),(-.104,0,.821),(.051,0,.791)],'d94927')
    wet_rooms(t,m,d,f)

def main_house(t,m,d,f):
    make_slider(t)
    deck(m,-12.74,12.74,1.82,12.74)
    for x in (-5.46,0.,5.46):tatami(d,x,3.64,2)
    tatami(d,-5.46,9.1,2)
    deck(m,-10.92,-5.46,-1.82,1,.155,True)
    deck(m,-10.92,-5.46,1,1.432,.315)
    deck(m,-10.92,-5.46,1.432,1.82)
    for y in [-1.46,-.82,-.18,.46]:
        for x in steps(-10.625,-5.784,.615):
            d.box((x,y,.157),(.593,.622,.011),('817970',STONE))
    from tachibana_loft import upper
    upper(t,m,d,f)
    with m.at((-8.19,.534,0),pi/2),d.at((-8.19,.534,0),pi/2):
        irimoya(m,d,7.874,7.018,3.247,2.113,.91,('344760',SLATE),C,.186)
    ceiling(t,m,-8.19,0,3.091,5.58,3.687)
    karahafu(m,d,(-8.19,-3.713,2.793),4.483,1.946,('436460',METAL))
    for x in (-10.118,-6.262):
        m.box((x,-3.28,1.316),(.211,.209,2.632),C,False)
        m.box((x,-3.28,.182),(.35,.35,.364),STONEBASE)
        bracket(d,(x,-3.28,2.512),.136)
        andon(d,(x,-3.506,2.394),.812)
        t.light((x,-3.817,2.33),24)
    j=lambda a,b,p,z=F,h=3.26:joinery(t,m,d,a,b,p,z,h)
    j((-10.92,-1.82),(-5.46,-1.82),'lgl',.155,3.018)
    for x in [-10.92,-5.46]:j((x,-1.82),(x,1.82),'pw',.155,3.018)
    j((-12.74,1.82),(-10.92,1.82),'w')
    j((-5.46,1.82),(12.74,1.82),'oooooooooo')
    for x in (-12.74,12.74):j((x,1.82),(x,12.74),'owwgpp' if x>0 else 'pwpwpp')
    j((-12.74,12.74),(12.74,12.74),'pwsppwpppppwwp')
    j((-12.74,3.64),(-5.46,3.64),'pppg')
    j((-5.46,3.64),(10.92,3.64),'sgasgasgs')
    for x,pat in [(-5.46,'gp'),(0,'gp'),(5.46,'sf'),(10.92,'pw')]:
        j((x,3.64),(x,7.28),pat)
    j((-12.74,7.28),(10.92,7.28),'pppgpppppfpfp')
    j((-5.46,9.1),(12.74,9.1),'ppgpfpspgp')
    for x in (-5.46,0,7.28):j((x,9.1),(x,12.74),'pp')
    for x in [-4.55,4.55,11.83]:
        stepset(m,x,1.82,1.396)
    for i in range(11):
        x=-5.46+i*K
        bracket(d,(x,1.82,3.117),.118,C)
        m.box((x,1.82,.115),(.254,.254,.23),STONEBASE)
        if i in (0,3,6,9):
            d.post(x+.234,1.52,2.969,.325,.012,BLACK,5)
            andon(d,(x+.234,1.52,2.771),.849)
            t.light((x+.234,1.47,2.625),26)
    # Support the lamp under the lower entrance ceiling.
    lamps(t,d,[(-8.1,.12),(-10.39,4.791),(-2.792,5.373),(2.721,5.39),(8.984,5.425),
               (-6.2,8.157),(3.23,8.157),(10.725,8.157),(3.22,10.763),(10.943,11.4),(-10,10.52)])
    furnishings(t,m,d,f)


def dojo(t,m,d,f):
    x,y=-20.02,-1.82
    deck(m,-23.66,-16.38,-8.19,4.55)
    with m.at((x,y,0),pi/2),d.at((x,y,0),pi/2):
        irimoya(m,d,15.22,9.55,3.912,2.664,1.547,TILECAP,C,.161)
    ceiling(t,m,x,y,3.821,7.338,12.815)
    def side(a,b,p):joinery(t,m,d,a,b,p,F,3.747)
    side((-23.66,-8.19),(-23.66,4.55),'pwwpwwp')
    side((-23.66,-8.19),(-16.38,-8.19),'pmwp')
    side((-23.66,4.55),(-16.38,4.55),'pppp')
    side((-16.38,-8.19),(-16.38,4.55),'sasgsas')
    stepset(m,-16.38,-1.82,3.6,pi/2)
    for yy in steps(-8.18,4.54,3.235):
        d.box((x,yy,3.419),(7.349,.195,.278),D)
        for s in [-1,1]:
            d.beam((x+s*3.518,yy,2.756),(x+s*2.263,yy,3.515),.098,.114,C)
    for y0 in [-5.34,-1.81,1.731]:
        for xx in [-22.67,-17.23]:
            d.post(xx,y0,3.056,.701,.016,BLACK)
            andon(d,(xx,y0,2.856))
            t.light((xx,y0,2.747),43)
    # Parallel timber practice strips and brass corner inlays.
    for x0 in [-22.541,-17.579]:
        f.box((x0,-1.825,.49),(.031,8.289,.006),PINE)
    for y0 in [-5.979,2.313]:
        f.box((x,y0,.49),(4.989,.034,.006),PINE)
    for y0 in [-4.403,-2.921,.928]:
        f.box((-23.34,y0,1.29),(.274,.12,1.628),C,False)
    for z in [.713,1.354]:
        f.box((-23.312,-2.05,z),(.284,5.422,.129),TEAK)
    for i in range(15):
        yy=-4.465+i*.34
        f.rod((-23.03,yy,.504),(-23.334,yy,1.89+i%3*.18),.023,PINE,8,.016)
        f.post(-23.086,yy,.778,.042,.073,BLACK,8)
    f.block((-23.25,-2.04,1.03),(.611,5.172,1.51))
    f.box((x,4.113,.6),(4.758,.655,.241),TEAK,False)
    for s in (-1,1):
        andon(f,(x+s*1.853,4.014,1.022))
        vase(f,(x+s*1.297,4.07,.725),WHITE,t.r)
    scroll(f,x,4.427,1.97,1.13,1.979,2)
    for i in range(4):
        f.box((-22.31,-7.512,.553+i*.121),(1.571,.89,.112),BLUE if i%2 else RIBBON)
    f.block((-22.31,-7.512,.708),(1.57,.903,.48))
    from tachibana_loft import kura
    kura(t,m,d,f)


def tea_house(t,m,d,f):
    # Covered gallery across a narrow tsuboniwa.
    deck(m,12.74,16.38,7.28,9.1)
    for side in [7.28,9.1]:
        for x in (13.19,14.56,15.931):
            m.box((x,side,1.763),(.124,.124,2.715),C,False)
        for z in [.661,1.119]:m.box((14.56,side,z),(3.64,.081,.084),RED)
        for i in steps(12.893,16.226,.18):d.box((i,side,.883),(.028,.027,.399),C)
        m.block((14.56,side,.796),(3.647,.065,.697))
    with m.at((14.56,8.19,0)),d.at((14.56,8.19,0)):
        irimoya(m,d,5.2,2.961,3.014,.68,.697,('4d716b',METAL),C,.046)
    deck(m,16.38,23.66,3.64,10.92)
    tatami(d,17.29,5.46,2)
    with m.at((20.02,7.28,0)),d.at((20.02,7.28,0)):
        irimoya(m,d,9.787,9.35,3.514,2.525,1.997,('4e656e',SLATE),C,.16)
    ceiling(t,m,20.02,7.28,3.39,7.358,7.359)
    j=lambda a,b,p:joinery(t,m,d,a,b,p)
    j((16.38,3.64),(23.66,3.64),'o--o')
    m.box((20.02,3.64,2.998),(4.008,.221,.236),C)
    for x in (18.2,21.84):bracket(d,(x,3.64,2.816),.116)
    j((16.38,5.46),(23.66,5.46),'mgsa')
    j((16.38,10.92),(23.66,10.92),'wppp')
    j((16.38,5.46),(16.38,10.92),'mgs')
    j((23.66,5.46),(23.66,10.92),'swp')
    stepset(m,20.02,3.64,2.811)
    chabudai(t,f,20.145,7.218,0,True)
    f.box((20.852,10.191,.631),(4.946,1.152,.307),RED,False)
    scroll(f,20.546,10.779,1.884,1.011,1.674,1)
    for x in [18.33,21.714,22.432]:
        vase(f,(x,9.952,.803),WHITE,t.r)
    andon(f,(19.106,10.093,1.126),1.167)
    casework(f,17.319,10.382,1.54,1.223,n=3)
    lamps(t,d,[(19.532,7.391),(22.945,4.612),(14.587,8.083)])


def build_home(t):
    m=t.part('frame','landmark')
    d=t.part('eaves')
    f=t.part('life','detail')
    main_house(t,m,d,f)
    dojo(t,m,d,f)
    tea_house(t,m,d,f)
    t.view('engawa','临池缘侧 · 出生点',(2.438,2.171,F),(5.856,-6.264,1.029))
    t.view('mikan','居间与茶几',(-1.014,6.222,F),(-3.056,3.626,1.031))
    t.view('shoin','榻榻米客间',(4.876,4.387,F),(2.42,6.258,1.611))
    t.view('asahi','卧室的晨光',(8.423,6.655,F),(7.89,3.366,1.176))
    t.view('kuri','朝食厨房',(-6.605,4.223,F),(-10.523,5.597,1.54))
    t.view('oke','桧木浴间',(-9.731,10.09,F),(-11.938,11.843,1.45))
    t.view('hon','藏书室',(5.831,9.988,F),(2.851,11.784,1.701))
    t.view('keiko','西庭道场',(-18.166,-6.859,F),(-20.23,2.636,1.352))
    t.view('saryo','月窗茶室',(21.899,9.115,F),(18.054,5.051,1.366))
    t.view('doma','归家玄关',(-8.858,-1.094,.155),(-7.594,2.655,1.387))

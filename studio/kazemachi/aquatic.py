"""Marine life for 沖の島. Geometry in true metres, positive X forward.

Different species share a small set of local swimming lanes. The physical
lane dimensions keep fins inside the tank. Each swimmer gets an independent
phase on its lane and an articulated silhouette at the aquarium window.
"""
from strait import *
from motion import timeline


def orbit(t,key,p,dx,dy,dz,pace,phase,hand=1,drop=0):
    # Sample by travel length to avoid slowing down at the rounded corners.
    # Use a superellipse in the long display so schools turn before the rock.
    rows=[]
    pos=None
    length=0.
    for a in steps(0.,tau,.039):
        angle=a*hand
        u=dx*cos(angle)
        v=dy*sin(angle)*(1+.344*cos(angle)**4)
        z=dz*sin(2*angle+phase)+drop*sin(5*angle-.11)
        q=t.pt(vadd(p,(u,v,z)))
        if pos is not None:length+=dist(q,pos)
        pos=q
        du=-dx*sin(angle)
        dv=dy*(cos(angle)+.344*cos(angle)**5-1.376*sin(angle)**2*cos(angle)**3)
        yaw=t.site['yaw']+atan2(dv*hand,du*hand)
        rows.append([length/pace,*q,yaw,length])
    t.w.routes[key]=norm_route(rows)
    return rows[-1][0]


def swimmer(t,path,key,n,offset,shape,s=1.):
    name=key+'-'+str(n)
    actor=timeline(t.w,name,path,offset,'swim')
    mount(t.w,actor,'waterlife/'+shape,s=s,layer='detail',zone='oki')
    return actor


def eye(m,x,y,z,r):
    for s in (-1,1):
        for j,c in enumerate(('bfc2aa','172c41','060d1c')):
            m.rod((x,s*(y+r*(.19*j-.21)),z),(x,s*(y+r*.19*j),z),
                  r*(1-.157*j),c,13)
        m.ell((x+.279*r,s*(y+r*.397),z+.384*r),(.178*r,.143*r,.173*r),'ffffff',1)


def bream(kind):
    # Flank colours vary along the lateral line, not across hard-edged boxes.
    m=Mesh()
    hues=[('175484','cbe6f0','72b9d2','e5bf52'),('a24b46','ffe2ba','fa836c','cf4244'),
          ('342d3c','fff2c2','e6c473','eb9e2f'),('235765','eaeece','92b296','6c9e80')]
    back,belly,side,fin=hues[kind]
    depth=(.031,.088,.102,.056)[kind]
    width=(.02,.039,.031,.043)[kind]
    profile=[(-.162,.166,.143),(-.13,.233,.29),(-.081,.625,.696),(-.034,.895,.88),
             (.031,1.,1.),(.081,.921,.881),(.129,.641,.684),(.159,.373,.34),(.174,.135,.094)]
    rings=[]
    count=16
    for u,w,h in profile:
        rings.append([(u,y*width*w,z*depth*h) for y,z in circle(count)])
    for j,(a,b) in enumerate(pairs(rings)):
        for k in range(count):
            port=cos((k-.5)*tau/count)
            height=sin((k-.5)*tau/count)
            color=blend(side,back,clamp((height-.149)*1.04)) if height>0 else blend(side,belly,clamp(-height*1.29))
            if kind==2 and j in (2,4,6) and height>-.42:color=back
            if kind==0 and abs(height)<.224:color=belly
            if kind==1 and port*height>0:color=shade(color,1.081)
            m.face([a[k-1],a[k],b[k],b[k-1]],color)
    m.face(rings[-1],side)
    m.face(rings[0][::-1],side)
    # Flexible tail, two-part dorsal and anal fin, and translucent fan rays.
    h=(.043,.061,.054,.055)[kind]
    for f in (-1,1):
        tip=(-.244,0,f*h*1.33)
        root=(-.148,0,f*depth*.117)
        m.face([(-.165,0,0),root,tip,(-.211,0,.026*f),(-.206,0,0)],fin)
        for k in range(4):
            m.rod(root,along((-.207,0,0),tip,.24*(k+1)),.0017,shade(fin,.82),4,.00053,False)
    m.face([(-.111,0,depth*.349),(-.066,0,depth*1.097),(.037,0,depth*1.281),
            (.065,0,depth*.869),(-.028,0,depth*.61)],fin)
    m.face([(-.104,0,-depth*.454),(-.083,0,-depth*1.182),(.021,0,-depth*.951)],fin)
    for s in (-1,1):
        m.face([(.056,width*.925*s,-.002),(-.042,width*1.64*s,-depth*.521),(.051,width*s,-depth*.287)],fin)
        m.line([(.083,s*width*.699,depth*.528),(.058,s*width*.969,.006),
                (.06,s*width*.899,-depth*.344),(.078,s*width*.576,-depth*.607)],.00153,back,4)
        if kind in (0,1):
            for j in range(7):
                x=.033-.019*j
                w=width*lerp(.976,.601,(j/6)**2)
                m.ell((x,s*w,depth*.171),(.0036,.002,.0029),back if not kind else 'faebc0',0)
    m.rod((.171,-.004,-.001),(.171,.004,-.001),.0032,back,7)
    eye(m,.123,.694*width,depth*.22,.0097 if kind==0 else .0147)
    return m


def turtle():
    m=Mesh()
    moss='526354'
    trim='aca86c'
    # Scuted shell. Displaced vertices over a gently arched carapace.
    def shell(r,a):
        return (.016+.443*r*cos(a),.316*r*sin(a)*(1+.214*r*cos(a)),
                .19*sqrt(max(0.,1.-r*r))+.013*cos(a*5)*r*r)
    for j in range(20):
        a,b=(j-1)*pi/10,j*pi/10
        for k,(p,q) in enumerate(((0,.351),(.351,.672),(.672,.916),(.916,1.))):
            hue=('5b6953','6b7e5b','807c4d','c2af73')[k]
            ring=[shell(p,a),shell(q,a),shell(q,b),shell(p,b)]
            m.face(ring if k else ring[:3],shade(hue,.88+(j%3)*.086))
            if k==3 or j%2==0:m.rod(shell(p,a),shell(q,a),.0068,trim,4)
            m.rod(shell(q,a),shell(q,b),.0075,trim,4)
        m.face([shell(1.,a),shell(1.,b),(0,0,-.086)],'d2bd82')
    m.ell((.44,0,-.013),(.21,.116,.094),moss,2)
    m.ell((.607,0,.022),(.177,.132,.129),'9a9b6e',2)
    m.ell((.66,0,-.043),(.115,.126,.064),trim,1)
    eye(m,.696,.103,.052,.029)
    for s in (-1,1):
        for j in range(6):
            a=j*tau/6
            m.ell((.61+.08*cos(a),s*.082,.091+.034*sin(a)),(.032,.021,.019),moss,1)
        m.ell((-.357,.192*s,-.046),(.167,.114,.037),moss,1)
        # Separate flippers are pivoted near the coracoid, not at the tip.
    return m


def flipper(s):
    m=Mesh()
    bands=[]
    for x,y,z,w,h in ((.014,0,0,.134,.063),(.083,.157,.041,.168,.038),
                      (.019,.386,.032,.134,.03),(-.084,.564,.02,.109,.022),
                      (-.201,.682,-.034,.052,.017),(-.279,.715,-.071,.004,.01)):
        bands.append([(x+u*w,s*y,z+v*h) for u,v in circle(8)])
    for j,(a,b) in enumerate(pairs(bands)):
        for k in range(8):
            m.face([a[k-1],a[k],b[k],b[k-1]],('8f9959','869061','687855','515c46')[(k+j)%4])
    return m


def jelly(kind):
    m=Mesh()
    r=rng('moon-jelly',kind)
    outside,disc,fringe=[('53becd','b1fff0','7ed8d1'),('c483cc','ffd4ce','fbabcd'),
                       ('80a5d9','e6eeff','bdc3ff')][kind]
    def p(t,h):
        a=h*1.561
        radius=.178*sin(a)*(1+.032*cos(12*t)*h**3)
        return radius*cos(t),radius*sin(t),.14*cos(a)+.022*sin(t*6)*h**6
    for j in range(24):
        a,b=j*tau/24,(j+1)*tau/24
        for k in range(5):
            x,y=k/5,(k+1)/5
            ring=[p(a,x),p(a,y),p(b,y),p(b,x)]
            hue=blend(disc,outside,y)
            m.face(ring if k else ring[:3],ink(hue,LIGHT))
            if j%4==0:m.rod(p(a,x),p(a,y),.002,ink(disc,GLINT),4)
        m.rod(p(a,1),p(b,1),.0066,ink(disc,LIGHT),5)
        if j%2: continue
        length=r.uniform(.186,.442)
        per=r.uniform(3.77,9.78)
        rad=.133 if j%4 else .064
        path=[(rad*cos(a)+t*.034*sin(t*per+j),rad*sin(a)+.033*cos(4*t)*t,.027-length*t)
              for t in steps(0,1,.094)]
        if j%4:
            m.line(path,.0026,ink(fringe,LIGHT),4)
        else:
            for index,(u,v) in enumerate(pairs(path)):
                thick=.015*(1-.6*index/len(path))
                m.rod(u,v,thick,ink(disc if index%3 else fringe,LIGHT),5,thick*.792)
    for x,y in circle(4,pi/4):
        m.loop((.043*x,.043*y,.124),.028,.0043,ink(disc,GLINT),12)
    return m


def aquatic(t):
    w=t.w
    for i in range(4):w.add('waterlife/fish'+str(i),bream(i),'ocean',5)
    for i in range(3):w.add('waterlife/jelly'+str(i),jelly(i),'ocean')
    w.add('waterlife/turtle',turtle(),'ocean',6)
    for s in (-1,1):w.add('waterlife/fin'+str(s),flipper(s),'ocean')
    # Turtles surface to breathe at different places. The deep end is screened
    # by a walkway. Both carapaces can be seen over the enclosure from above.
    for i,(dx,dy,z) in enumerate(((5.475,1.69,2.752),(3.421,.428,2.747))):
        key='nursery-swim-'+str(i)
        period=orbit(t,key,(13.394,-14.63,z-.156*i),dx,dy,.091,.433-.118*i,.318+1.761*i,1 if i else -1,.008)
        scale=.938 if i==0 else .721
        actor=swimmer(t,key,'caretta',i,period*(.786 if i==0 else .35),'turtle',scale)
        for s in (-1,1):
            mount(w,actor,'waterlife/fin'+str(s),(.285*scale,.196*s*scale,-.015*scale),
                  s=scale,layer='detail',zone='oki',joint='flipper'+str(s))
    # Mid-water lanes. A shoal of silver sardines reads as a single gesture
    # from the corridor. Slow bream use the open rocks near the seabed.
    F=TOP+.146
    r=rng('shimmer')
    for i,(u,v,dx,dy,z,dz,speed,school,shape,scale,direction) in enumerate((
        (10.767,5.287,5.476,.951,2.624,.271,.893,29,0,.861,1),
        (10.91,5.341,5.13,.686,2.438,.188,.827,22,0,.697,1),
        (11.356,5.31,4.939,.469,2.769,.191,.701,12,0,.674,1),
        (10.746,5.198,5.106,1.008,1.923,.243,.527,9,1,1.418,-1),
        (10.891,5.099,3.879,.789,1.552,.168,.38,7,3,1.16,-1),
        (10.536,5.071,4.316,.66,1.208,.119,.455,11,2,.881,1),
    )):
        key='eelgrass-'+str(i)
        period=orbit(t,key,(u,v,F+z),dx,dy,dz,speed,i*.51,direction,.038)
        for j in range(school):
            offset=period*((j+r.uniform(-.19,.19))/school + i*.096)%period
            swimmer(t,key,'shoal'+str(i),j,offset,'fish'+str(shape),scale*r.uniform(.841,1.22))
    for i,x in enumerate((-7.524,-12.372)):
        for j in range(13):
            # Slow pulse, a few centimetres of drift per second.
            key=f'medusa-{i}-{j}'
            height=1.142+j%3*.696+r.uniform(-.038,.076)
            place=(x+(j//3-1.85)*.744+.178*sin(j),4.291+(.2 if j%3==2 else -.208),F+height)
            period=orbit(t,key,place,r.uniform(.081,.235),.139,.156,.073+r.random()*.049,j*1.14,(-1)**j,.027)
            swimmer(t,key,'moon'+str(i),j,period*r.random(),'jelly'+str(2 if j%4==0 else i),r.uniform(.581,1.269))

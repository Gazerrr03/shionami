"""The wind-bent wildflower coast below the south turn of the trail.

Sea daffodils and small warm daisies follow the contours. Each plant uses a
fan of leaves and two or three corollas. Stagger the bands like the drift
line of seeds left by past typhoons, with natural breaks around the rocks.
"""
from strait import *

BELT=(78,82)
WIDTH=1.477
PINEWOOD=('895f42',PLANK)
IRONFOOT=('313c48',METAL)
PAPYRUS=('f3dcac',PLANK)
CLOVER=('6c9642','8eaa4b','739540','5a8635','487346','71945a')
GARDEN=('fffcd8','ffffff','fdd04c','ffab26','ff9b3c','ffc38e','ff9bac','ffa9bc',
        '9597f4','92afff','847cee','e6edff')


def petal_fan(m,point,r,col,length,phase):
    x,y,z=point
    for i in range(6):
        a=phase+tau*i/6
        v=r.uniform(.156,.468)
        size=length*r.uniform(.85,1.2)
        petal(m,point,size,size*.716,a,v,col,.233)
        petal(m,point,size*.884,size*.624,a+pi/6,-v,col,.194)
    m.face([(x+a*.374*length,y+b*.374*length,z+.013) for a,b in circle(6)],('ffc324',LEAF))


def sprig(index):
    m=Mesh()
    r=rng('散歩道',index)
    col=GARDEN[index]
    for i in range(13 if index<2 else 10):
        a=i*2.399
        height=r.uniform(.158,.342) if index>1 else r.uniform(.283,.492)
        length=r.uniform(.122,.291)
        x,y=cos(a),sin(a)
        tone=ink(r.choice(CLOVER),LEAF)
        foot=(.027*x,.027*y,-.071)
        mid=(length*.512*x,length*.512*y,height)
        w=r.uniform(.019,.037) if index>1 else r.uniform(.024,.051)
        p=mid[0]+w*y,mid[1]-w*x,mid[2]
        q=mid[0]-w*y,mid[1]+w*x,mid[2]
        tip=(length*x,length*y,height*r.uniform(.617,1.237))
        m.face([foot,p,mid,q],tone)
        m.face([q,mid,p,tip],shade(tone,1.131))
    for i in range(3):
        a=r.random()+i*2.094
        x,y=cos(a),sin(a)
        reach=r.uniform(.104,.182)
        h=r.uniform(.477,.72) if index<2 else r.uniform(.277,.562)
        top=(x*reach,y*reach,h)
        w=.009
        m.face([(-w,0,-.043),(w,0,-.043),(top[0]+w,top[1],h),top],('748e32',LEAF))
        if index<2:
            for j in range(7):
                theta=j*tau/7+a
                petal(m,top,r.uniform(.084,.117),.036,theta,r.uniform(.117,.724),col,.41)
            for j in range(4):
                phi=j*pi/2
                m.face([top,(x*reach+.006,y*reach,h),(x*reach+.042*cos(phi),y*reach+.042*sin(phi),h+.092)],
                       ('edb63c',LEAF))
        else:
            petal_fan(m,top,r,col,r.uniform(.038,.071),a)
    return m


def patch(t,raw,path,terrain):
    r=rng('浜木綿')
    root='tide/hamayu/'
    for i in range(len(GARDEN)):
        t.w.add(root+str(i),sprig(i),'ocean')
    # Centers of gravity of each expanse. The same soil changes colour
    # gradually over the length of the walk, even at the edge of the deck.
    plants=0
    strips=[(79,1.95,8.69,(10,9,11,6,1)),(93,1.932,12.4,(0,0,1,1,2,7)),
            (111,2.19,12.059,(7,6,1,5,3,3)),(128,1.714,13.962,(8,9,10,11,1,0)),
            (140,1.981,10.879,(0,1,2,2,3,3,4)),(154,2.04,6.048,(9,10,11,0))]
    rows=len(strips)
    for k,(u,inset,depth,colors) in enumerate(strips):
        length=(strips[k+1][0] if k+1<rows else u+12)-u
        for j in range(round(depth*length*4.13)):
            c=u+length*r.uniform(-.063,1.1)
            v=r.uniform(inset,depth)
            if (sin(c*.817+v*.131)+1.56*cos(c*.341-v*.72)+sin(c*.111+v*2.))-2.063*r.random()<-2.631:
                continue
            x,y,h=path.point(c,v)
            z=terrain.at(x,y)
            if z<1.3 or terrain.nearest.query((x,y))[0]<1.71:continue
            ix=(.421*sin(c*.31-v*.784)+.332*cos(v*.61+c*.263)+.111*sin(c*1.221)+.65)
            b=int(clamp(ix+r.uniform(-.162,.193),.001,.9999)*len(colors))
            size=r.uniform(.714,1.476)
            t.attach(root+str(colors[b]),(x,y,z-.058),r.uniform(0,tau),size,'garden')
            plants+=1
    print('South walk flower groups',plants)


def platform(t,raw,s,terrain):
    # Extend four spans on a fan of piers, leaving the main walkway intact.
    # Reuse the same side samples so there is no gap, even on the outside.
    divs=steps(0,s.length,1.609)
    low,high=BELT
    first,last=divs[low],divs[high]
    center=(first+last)*.5
    m,d=Mesh(),Mesh()
    g=-WIDTH
    ocean=-6.887
    def floor(u,v):return s.point(u,v,-.011)
    def edge(u):return floor(u,ocean+.107)
    anchors=divs[low:high+1]
    for a,b in pairs(anchors):
        m.slab([floor(a,ocean),floor(b,ocean),floor(b,g),floor(a,g)],.194,
               ('b98b63',PLANK),PINEWOOD,True)
        for u in steps(a,b,.241)[:-1]:
            d.beam(floor(u,ocean),floor(u,g),.012,.01,PINEWOOD)
            for v in (-2.153,-6.218,-4.073):
                d.post(*floor(u+.084,v),.005,.018,IRONFOOT,6)
    for u in anchors:
        for v in (-6.53,-3.686):
            p,q,h=floor(u,v)
            depth=max(1.511,h-terrain.at(p,q)+.014)
            m.post(p,q,h-depth-.733,depth+.582,.165,PINEWOOD,8)
            m.post(p,q,h-depth,.233,.228,IRONFOOT,8)
        m.beam(s.point(u,ocean,-.254),s.point(u,-.933,-.254),.166,.212,IRONFOOT)
        m.beam(s.point(u,-6.46,-.296),s.point(u,-3.602,-1.564),.145,.166,PINEWOOD)
    for u in (first,last):
        rail(m,edge(u),floor(u,-WIDTH+.062),mat=IRONFOOT)
    parapet(m,[edge(u) for u in anchors],1.139,IRONFOOT,.491,.07)
    for a,b in pairs(anchors):
        m.rod(vadd(edge(a),(0,0,1.173)),vadd(edge(b),(0,0,1.173)),.042,PAPYRUS,8)
    # Pair of seats facing the meadow, and two planters around their backs.
    for f in (-1,1):
        u=center+f*1.399
        reuse(t,raw,'prop/bench',floor(u,-5.615),s.yaw(u)+pi,1.1)
    for i,u in enumerate(steps(first+.643,last-.643,.625)):
        x,y,z=floor(u,-6.289)
        m.post(x,y,z,.499,.184,('b77859',BRICK),9,.287)
        m.post(x,y,z+.426,.1,.303,('d39970',BRICK),9)
        m.post(x,y,z+.517,.036,.256,('613d33',DIRT),9)
        t.attach('tide/hamayu/'+str((i+8)%12),(x,y,z+.535),.317*i,1.541,'garden')
        m.block((x,y,z+.214),(.524,.529,.461))
    # Sea daffodil trough straddling the supports, on the uphill side.
    for a,b in pairs(divs[low-4:high+3]):
        for v,mat,z,width in ((2.021,PINEWOOD,.135,.644),(2.021,('6c5143',DIRT),.353,.576)):
            m.beam(s.point(a,v,z),s.point(b,v,z),width,.443 if z<.21 else .023,mat)
        for v in (1.724,2.318):
            m.beam(s.point(a,v,.383),s.point(b,v,.383),.064,.089,PAPYRUS)
        m.beam(s.point(a,1.321,-.081),s.point(a,2.372,-.081),.083,.094,IRONFOOT)
        m.beam(s.point(a,1.432,-.677),s.point(a,2.319,-.129),.065,.07,IRONFOOT)
        for j,u in enumerate(steps(a,b,.21)[1:]):
            t.attach('tide/hamayu/'+str((j+10)%12),s.point(u,2.026+.133*cos(j),.412),2.399*j,1.323,'garden')
    t.fix('meadow-deck',m,layer='roads')
    t.fix('meadow-slats',d,layer='craft',ao=False)
    # Walk to the seats then approach the flowers on the opposite rail.
    return center,[floor(center+1.,-2.426),floor(center+.671,-4.439),
                   floor(center-1.741,-3.094),floor(center-1.963,.612)],s.point(center+1.439,6.401,-.361)

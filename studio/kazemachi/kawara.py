"""Japanese irises, water grass and riprap beside a working water mill.

Leave two different sight lines: low through the irises from the east deck
and high over the weir from the stone steps. Water drops in successive pools.
"""
from brook import *
from plants import GREEN, bloom, HYDRANGEA
from suikin import toroi

IRIS=('a576d4','8654c8','9171ec','6650aa','643fce','fff7f1')
SWORD=('609345','8ea43c','74a543','438050','4a7941','3a835a')
MOSS=('5c7435','839333','7c9842','6e8238','667445','4e713a')


def hanashobu(k):
    """Three hanging falls carry a yellow flash around three standing petals."""
    r=rng('花菖蒲',k)
    m=Mesh()
    for j in range(17):
        a=r.random()*tau
        b=cos(a);c=sin(a)
        h=r.uniform(.29,.719)
        f=r.uniform(.014,.07)
        reach=r.uniform(.096,.357)
        tangent=r.uniform(.014,.028)
        col=ink(r.choice(SWORD),LEAF)
        p=f*b,f*c,-.064
        m0=f*b*1.94,f*c*1.94,h*.443
        m1=b*reach*.622,c*reach*.622,h*.857
        q=b*reach,c*reach,h
        def edge(v,t):return offset(v,x=-c*t,y=b*t)
        for sign in (-1,1):
            e=edge(m0,sign*tangent)
            v=edge(m1,sign*tangent*.75)
            m.face([p,m0,e],shade(col,.811))
            m.face([m0,m1,v,e],col)
            m.face([m1,q,v],shade(col,1.131))
    if k>=6:return m
    for i in range(3):
        a=tau*i/3+r.random()
        h=r.uniform(.455,.808)
        with m.at((0.,0.,0.),a):
            m.rod((.047,0,-.02),(.159,0,h),.007,'60993c',5,.004)
            m.ell((.155,0.,h-.023),(.015,.023,.052),('a0b74d',LEAF),0)
            with m.at((.155,0.,h)):
                if i==1:
                    m.ell((.007,.001,.041),(.026,.025,.067),ink(IRIS[k],LEAF),1)
                    continue
                for j in range(3):
                    with m.at((0.,0.,0.),j*tau/3):
                        c=ink(IRIS[k],LEAF)
                        for s in (-1,1):
                            m.face([(0.,0.,0.),(.05,.024*s,.013),(.049,0,.023)],shade(c,1.106))
                            m.face([(.05,.024*s,.013),(.079,.033*s,-.013),(.088,0,-.007),(.049,0,.023)],c)
                            m.face([(.079,.033*s,-.013),(.084,.02*s,-.052),(.09,0,-.065),(.088,0,-.007)],c)
                            m.face([(.022,0,.012),(.043,.007*s,.026),(.066,0,.013)],('ffcf44',LEAF))
                            m.face([(.0,0,0),(.028,.018*s,.049),(.021,0,.082),(.019,0,.058)],shade(c,1.217))
    return m


def blooms(w,raw,r,anchor,z):
    x,y=anchor
    for j in range(13):
        a=2.39996*j
        d=.648*sqrt(j/13.)
        pos=(x+d*cos(a),y+d*sin(a),z+.013*r.random())
        kind=r.randrange(8)
        w.place('kawara/shobu'+str(kind),pos,r.uniform(0,tau),r.uniform(.73,1.17),'garden',SAND)


def lily(k):
    r=rng('水面',k)
    m=Mesh()
    for i in range(9):
        t=2.3999*i
        l=.419*sqrt(i/9)
        s=r.uniform(.102,.198)
        col=ink(r.choice(('638c45','799547','80ad4a','559346','47864b')),LEAF)
        with m.at((l*cos(t),l*sin(t),.017+i*.0027),t):
            for a,b in pairs(steps(.163,tau-.163,.447)):
                p=(0.,0.,-.006)
                q=(s*cos(a),s*sin(a),.006+.006*sin(4*a))
                v=(s*cos(b),s*sin(b),.006+.006*sin(4*b))
                m.face([p,q,v],shade(col,.91+.09*cos(2*a)))
                m.face([p,offset(q,z=.002),offset(q,x=-.005,y=.004,z=.002)],shade(col,1.271))
    for i in range(2 if k<4 else 0):
        p=(.42*i,-.126,.024)
        for ring in range(3):
            for j in range(8):
                length=.119-.023*ring
                petal(m,p,length,.051,j*tau/8+ring*.39,.396+.545*ring,
                      ('ffc6c9','fff7ef','fffafe')[ring] if k%2 else ('f66985','ff94ac','ffd5e1')[ring])
        m.ell(offset(p,z=.049),(.038,.038,.046),('ffca18',LEAF),1)
    return m


def spillways(m,w,r):
    """A splintered half log at a time, with low bypasses for fish."""
    for j,(y,span) in enumerate([(210.68,(44.,53.5)),(214.182,(40.891,52.6)),
                                 (218.94,(42.11,52.73)),(222.994,(33.56,50.716)),
                                 (226.734,(33.221,49.118))]):
        a,b=span
        for x1,x2 in pairs(steps(a,b,.81)):
            x=(x1+x2)*.5
            v=y+.358*sin(.776*x)
            h=plane(x,v)
            side=(x-a)/(b-a)
            if abs(side-.62)<.123:continue
            m.ell((x,v,h-.108),(.701,.637,r.uniform(.213,.553)),shade(BASALT,r.uniform(.827,1.292)),1,.267,r)
            if r.random()<.738:
                m.ell((x,v,h+.184),(.51,.47,.219),ink(r.choice(MOSS),GRASS),1,.19,r)
            for k in range(r.randint(3,7)):
                x0=x+r.uniform(-.401,.411)
                y0=v+r.uniform(-.977,-.441)
                m.ell((x0,y0,plane(x0,y0)+.022),(.14,.236,.098),FLOE,0,.228,r)
        if j==0:continue
        for k in (-1,1):
            x=lerp(a,b,.62)+k*.812
            h=plane(x,y)+.319
            m.post(x,y,h-1.,1.176,.118,BRANCH,7)
            m.post(x,y,h+.161,.026,.128,'bc8750',7)
            m.loop((x,y,h+.114),.118,.014,ROPE,8)


def setting(w,raw):
    m=Mesh()
    r=rng('石と草')
    def bank(x,y,h=1.,moss=True):
        z=plane(x,y)
        radius=r.uniform(.625,.871)*h
        height=.625*radius
        m.ell((x,y,z-.038),(radius*1.294,radius,height),
              shade(r.choice((BASALT,SLAB,CINDER)),r.uniform(.81,1.05)),1,.266,r)
        if moss:
            m.ell((x,y,z+.497*height),(radius*1.13,radius*.82,height*.705),
                  ink(r.choice(MOSS),GRASS),1,.214,r)
        return z+height*.816
    # Weir, foreshore and two islands of iris. Keep one diagonal sluice
    # between the last post and the outfall below the mill.
    spillways(m,w,r)
    for j in range(74):
        x=r.uniform(33.37,53.16)
        y=r.uniform(209.67,228.177)
        if (x<41.846 and y<212.693) or (abs(x-40.63)<.821 and y<219.701):continue
        bank(x,y,r.uniform(.517,1.57),r.random()<.78)
    for side in (-1,1):
        for v in steps(184.,216.,.818):
            x,y=warp(39.5+r.uniform(.52,.926) if side<0 else 61.5-r.uniform(.272,1.242),v)
            if side<0 and y<212.36:continue
            if side>0 and y<205.37 and y>201.03:continue
            h=bank(x,y,r.uniform(1.186,2.096))
            if r.random()<.78:
                plant(raw,'bush/'+str(r.randrange(16)),(x,y,h-.257),r.random()*tau,r.uniform(.975,1.857),'garden')
    for x,y,s in [(39.26,200.045,.646),(40.361,200.377,1.318),(42.513,200.883,.459),
                  (45.018,200.024,.783),(47.661,201.849,.949),(49.807,201.249,.833),
                  (50.752,201.27,.872),(51.42,201.613,.68),(47.553,205.381,.582),
                  (47.423,207.466,1.329),(46.237,207.944,1.136),(44.387,208.896,1.38),
                  (43.241,206.878,.629),(42.706,205.929,.428),
                  (42.254,208.139,.933),(43.138,209.348,1.71),
                  (39.411,205.126,1.23),(39.426,204.611,1.206),(39.989,204.337,.597),
                  (35.541,200.176,.812),(34.921,199.653,1.131)]:
        bank(x,y,s)
    for x,y,z,s in [(46.978,207.991,8.642,.741),(52.991,206.376,8.882,1.112),
                    (51.705,209.065,9.199,1.794),(39.612,204.896,8.742,1.11),
                    (44.231,209.262,9.201,1.077),(40.188,200.207,8.82,.869),
                    (51.486,201.272,8.806,.87),(38.856,199.919,8.548,.72),
                    (42.961,210.634,9.314,.978)]:
        plant(raw,'bush/'+str(3*(r.randrange(5))),(x,y,z),r.random()*tau,s,'garden')
    for j,(kind,x,y,s) in enumerate([('willow',52.885,209.864,.933),('aoba',35.619,214.613,.967),
                    ('willow',46.547,211.066,.916),('aoba',48.195,215.614,1.278),
                    ('pine',36.139,218.484,1.193),('aoba',50.921,223.91,1.69),
                    ('keyaki',34.892,226.334,1.04),('somei',43.392,224.47,1.088)]):
        h=bank(x,y,2.003)
        tree_in(raw,kind,(x,y,h-.247),s,j*.441)
        for k in range(4):
            a=1.571*k
            plant(raw,'bush/'+str(r.randrange(16)),(x+.77*cos(a),y+.84*sin(a),h-.421),
                  r.uniform(0,tau),r.uniform(1.056,1.698),'garden')
    for x,y in [(51.713,207.157),(40.186,200.52),(39.275,204.856),(42.263,208.473),
                (43.511,206.766),(44.716,209.267),(47.237,207.55),(46.387,207.886),
                (51.421,201.039),(52.618,206.27),(45.148,200.059),(49.715,201.121),
                (44.811,208.312),(43.443,209.379),(39.651,204.239)]:
        if x>50 and y>205 and x<52.4:continue
        blooms(w,raw,r,(x,y),plane(x,y)+.008)
    for i,(x,y) in enumerate(((40.298,205.441),(41.273,204.872),(42.228,204.565),
            (44.486,207.246),(46.432,205.281),(46.177,204.243),(47.176,204.492),
            (43.942,200.515),(46.557,201.411),(48.127,202.076),(40.883,200.412))):
        w.place('kawara/lily'+str(i%6),(x,y,POOL+.002),r.random()*tau,r.uniform(.821,1.089),'garden',SAND)
    # Local altar. Sight line from a resting position towards the lily pads.
    for p,s in [((47.489,207.643,9.277),.86),((39.763,204.203,8.906),.76)]:
        toroi(m,p,s)
        w.light(offset(p,z=1.11*s),'ffb969',47,.392)
    # Actual dressed stone voussoirs darken the bays beneath the crossing.
    for j in range(3):
        for x in steps(36.614,53.267,.943):
            y=199.243+r.uniform(-.073,.079)
            if 42.793<x<46.867:continue
            z=WALK-1.014-j*.461
            if j==2 and 40.31<x<49.82:continue
            y=warp(39.55+(x-34.22)*1.047,FALL)[1]
            m.box((x,y-.262,z),(.939,.45,.448),shade(SLAB,r.uniform(.914,1.083)))
    # Thin flagstone joint following the actual walkway apron.
    for k,(p,q) in enumerate((((39.779,200.283,YARD),(39.779,201.377,YARD)),
                              ((39.782,203.177,YARD),(39.782,204.77,YARD)))):
        laid_stone(m,p,q,1.29,('vesper',k),tilt=.041)
    w.put('kawara/moss',m,'coast',bundle='seseragi',ao=6)


def planting(w,raw):
    for i in range(8):
        w.add('kawara/shobu'+str(i),hanashobu(i),'seseragi')
    for i in range(6):w.add('kawara/lily'+str(i),lily(i),'seseragi',5)
    setting(w,raw)

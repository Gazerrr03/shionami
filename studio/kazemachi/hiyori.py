"""日和硝子工房 • furnace, pipe rest, lamp shop and open craft room."""
from nokiba import *
from shiomi import MIDDLE,plant
from glasswork import stool,furin

ID='site-shiomi-kobo'
CENTER=(-570.365,8.655,MIDDLE)
ANGLE=-pi/2
W,L=3.19,3.454
SILL=.126
WINDOW=('fff5d3',SCREEN)
SEA=('315865',BOARD)
CAULK=('4f312c',BRICK)
PEACH=('d66b44',BRICK)
BISQUE=('f2d99c',BRICK)
KILN='cd7249 b15843 a45841 ad614f bb674a ba6341 8c4d39 d58261 9a5136 8f4931'.split()
JEWELS='56bfc8 68c1ba df7041 44559b f1ad4c 81b4e8 90bf73 ca7092'.split()
ICE='f6e0a7'
III=('343640',METAL)


def at(x,y,z):return rotpt((x,y,z),ANGLE,CENTER)


def blow(kind):
    """Normalised body profile, then a rolled lip, strands, bubbles and pontil."""
    m=Mesh()
    r=rng('細工',kind)
    paint=JEWELS[kind%8]
    shell=ink(paint,CRYSTAL)
    trailed=ink(r.choice(('cfedf1','f19454','ecbaa7','a5eedf','e1f6ff','ffebb0')),LEAF)
    profile=(
        ((.061,.0),(.062,.008),(.099,.04),(.116,.106),(.109,.172),(.059,.236),(.031,.258),(.027,.329),(.041,.35)),
        ((.042,.0),(.054,.009),(.073,.026),(.091,.091),(.088,.137),(.078,.153),(.061,.167),(.098,.219)),
        ((.046,.0),(.056,.005),(.056,.014),(.024,.027),(.011,.039),(.011,.088),(.054,.112),(.063,.153),(.068,.19)),
        ((.066,.0),(.074,.012),(.094,.099),(.074,.178),(.044,.197),(.039,.211),(.045,.268),(.059,.278))
    )[kind%4]
    for j,((a,z),(b,h)) in enumerate(pairs(profile)):
        for i,(u,v) in enumerate(pairs(steps(0,tau,.353))):
            shade0=ink(paint,LEAF) if j==0 else shell
            def lathe(t,s,height):
                w=.924 if kind in (1,4,6) and i%2 else 1.
                return (w*s*cos(t),w*s*sin(t),height)
            m.face([lathe(u,a,z),lathe(v,a,z),lathe(v,b,h),lathe(u,b,h)],shade0)
    R,H=profile[-1]
    m.loop((0,0,H),R,.0043,trailed,18)
    m.post(0,0,.003,.003,profile[0][0],shell,14)
    foot=profile[4 if kind%4==2 else 2][1]
    mid=profile[6][1] if kind%4!=2 else H
    def xyz(t,h):
        u=np.interp(h,[p[1] for p in profile],[p[0] for p in profile])+.0018
        return u*cos(t),u*sin(t),h
    for i in range(2):
        a=lerp(foot,mid,.3+i*.211)
        arc=[xyz(t,a+(mid-foot)*(.132*sin(5*t+kind)+.057*cos(9*t))) for t in steps(0,tau,.144)]
        m.line(arc,.00167,trailed,4)
    for i in range(8):
        v=r.uniform(.25,.88)
        h=lerp(foot,mid,v)
        size=r.uniform(.0015,.0055)
        m.ell(xyz(r.uniform(0,tau),h),(size,size,size*1.333),('ebf8fc',GLINT),0)
    for q in steps(.7,7.,2.2)[:-1]:
        m.line([xyz(q-.108*i,lerp(foot,mid,.52+i*.353)) for i in (0,.25,.5,.75,1)],.0024,('ffe7cd',GLINT),5)
    return m


def brickface(m,x,y,z,w,H,r,blend=False):
    with m.at((x,y,z)):
        m.box((0,.042,H*.5),(w,.084,H),CAULK)
        rows=max(1,round(H/.097))
        for j in range(rows):
            cuts=steps(-w*.5,w*.5,.273)
            if j%2==0 and len(cuts)>2:cuts=[cuts[0],*[(u+v)*.5 for u,v in pairs(cuts)],cuts[-1]]
            for a,b in pairs(cuts):
                m.box(((a+b)*.5,-.012,(j+.5)*H/rows),(b-a-.009,.034,H/rows-.009),
                      ink('d4ad86' if blend else r.choice(KILN),ROCK),bottom=False)


def hearth(m,d):
    r=rng('furnace')
    # An arched firebrick throat, bronze door, soot hood and flue above it.
    with m.at((-1.464,1.728,SILL)),d.at((-1.464,1.728,SILL)):
        m.box((0,.694,.888),(2.452,1.388,1.776),CAULK,False)
        m.box((0,.667,.309),(2.61,1.551,.53),BASALT)
        m.box((0,.667,.588),(2.63,1.581,.084),STEEL)
        brickface(d,0,-.007,.626,2.459,1.153,r)
        for f in (-1.,1.):
            with d.at((f*1.231,.684,0),f*pi/2):
                brickface(d,0.,-.004,.63,1.381,1.143,r)
            m.box((f*.784,-.121,.435),(.125,.159,.51),III)
            m.box((f*.451,-.121,.421),(.606,.022,.312),INK)
            for k in range(8):
                d.box((f*.451+(k-3.5)*.069,-.141,.427),(.015,.023,.256),STEEL)
            d.box((f*.463,-.173,.436),(.281,.031,.021),GILT)
        def arch(a,r,depth):
            return r*cos(a),depth,.964+r*sin(a)
        for j,(a,b) in enumerate(pairs(steps(0.,pi,.187))):
            d.face([(0,-.05,.963),arch(a,.383,-.052),arch(b,.383,-.052)],('ff7323',LIGHT))
            d.face([(0,-.058,.963),arch(a,.291,-.058),arch(b,.291,-.058)],('ffda65',GLINT))
            d.face([(0,-.061,.963),arch(a,.214,-.061),arch(b,.214,-.061)],('fff6bf',GLINT))
            for u,v,color in ((.372,.406,III),(.408,.624,ink(r.choice(KILN),ROCK))):
                d.face([arch(a+.01,u,-.21),arch(a+.01,v,-.21),arch(b-.009,v,-.21),arch(b-.009,u,-.21)],color)
                for t in (u,v):
                    d.face([arch(a,t,-.208),arch(b,t,-.208),arch(b,t,-.043),arch(a,t,-.043)],shade(color,.843))
        for f in (-.503,.503):brickface(d,f,-.211,.626,.244,.338,r,True)
        d.box((0.,-.058,.796),(.742,.054,.335),('ff8829',LIGHT))
        d.box((0.,-.091,.858),(.594,.014,.212),('ffdd74',LIGHT))
        m.box((0.,-.194,.701),(1.46,.591,.117),III,False)
        d.box((0.,-.212,.772),(.94,.622,.029),BASALT)
        for f in (-.594,.594):
            d.box((f,-.253,.769),(.063,.486,.163),STEEL)
            d.box((f,-.471,.818),(.111,.063,.038),GILT)
        m.box((0.,.625,1.796),(2.69,1.74,.108),III)
        lo=[(x*1.295,.621+y*.814,1.829) for x,y in ((-1,-1),(1,-1),(1,1),(-1,1))]
        hi=[(.296*x,.831+.313*y,2.632) for x,y,z in lo]
        for j in range(4):
            m.face([lo[j-1],lo[j],hi[j],hi[j-1]],III)
            d.rod(lo[j],hi[j],.023,STEEL)
        for j in range(8):d.ell((.313*(j-3.5),-.193,1.796),(.022,.021,.022),GILT,0)
        m.post(0.,.94,2.521,3.795,.261,STEEL,12)
        for i in range(7):d.post(0.,.94,2.609+i*.592,.061,.306,III,12)
        m.post(0.,.94,6.197,.036,.388,COPPER_ROOF,12)
        for i in range(5):m.post(0.,.94,6.244+i*.079,.046,.32,STEEL,12,.264)
        m.post(0.,.94,6.641,.193,.391,COAL,14,.062)
    with d.at((-2.832,.879,SILL)):
        for j in range(5):
            x=.119*j
            d.rod((x,0,0),(x,.122,1.498+j*.06),.023,III,7)
            d.rod((x,.112,1.346+j*.06),(x,.132,1.566+j*.06),.032,OLD)
        d.box((.223,.03,.107),(.741,.342,.216),TEAK,False)
        d.box((.223,.089,1.073),(.751,.101,.063),STEEL)


def stand(d,x,y,a):
    with d.at((x,y,SILL),a):
        d.box((0,0,.481),(.551,.548,.066),TEAK)
        for u in (-.264,.264):
            for v in (-.26,.26):
                d.box((u,v,.367),(.051,.051,.734),OLD)
                d.ell((u,v,.752),(.039,.04,.038),III,0)
            d.box((u,-.114,.782),(.066,.831,.069),III)
        d.block((0,0,.411),(.582,.599,.822))
        d.rod((-.907,.123,.831),(.924,.123,.831),.022,STEEL,8)
        d.rod((-.992,.123,.831),(-.768,.123,.831),.029,GILT,8)
        # A hot centre remains visible through the cooler skin of the gather.
        for i,(a,b) in enumerate(pairs(steps(-pi/2,pi/2,.238))):
            tint=ink('fc5f1e' if i<4 or i>9 else 'ffa638',LIGHT)
            def drop(t,u):
                r=.12*cos(t)
                return (1.016+.185*sin(t),.123+r*cos(u),.831+r*sin(u)-.036*(sin(t)+1.)**2)
            for u,v in pairs(steps(0.,tau,.33)):
                d.face([drop(a,u),drop(a,v),drop(b,v),drop(b,u)],tint)
        d.ell((1.026,.017,.833),(.036,.011,.019),('fff1af',GLINT),1)
        for i in (-.064,-.021,.044):
            d.loop((1.016+i,.123,.831-.036*(i/.185+1.)**2),.119-(i/.185)**2*.064,.0051,('de441d',LIGHT),18,'x')
        for j in (-1.,1.):
            d.rod((.126,-.209,.523),(.243,-.038+.041*j,.526),.0081,III,6)


def atelier(w,world,m,d):
    for i in range(8):
        w.add('hiyori/glass'+str(i),blow(i),'arcades')
    r=rng('足跡')
    def cups(x,y,z,angle=0.,cols=5,rows=1):
        for i in range(cols):
            for j in range(rows):
                p=rotpt(((i-(cols-1)/2)*.328,(j-(rows-1)/2)*.273,0.),angle,(x,y,z))
                th=r.random()*tau
                w.place('hiyori/glass'+str(r.randrange(8)),at(*p),th,r.uniform(.647,1.061),'props',ID)
    # Glassware shelves on the north side, amber cullet under the work bench.
    for side in [-1,1]:
        x=2.864*side
        y=-.915 if side<0 else .416
        with d.at((x,y,SILL),-pi*.5*side):
            for j in (-1,1):
                d.box((j*1.048,0.,.924),(.064,.436,1.847),OLD)
            d.box((0,.208,.973),(2.114,.043,1.831),('c7a77c',BOARD))
            for i in range(4):
                d.box((0,0,.369+.456*i),(2.151,.466,.042),TEAK)
                d.box((0,-.232,.382+.456*i),(2.189,.028,.051),GILT)
                cups(x,y,SILL+.392+.456*i,pi*.5,6)
            d.block((0.,0,.912),(2.117,.471,1.83))
    stand(d,-1.528,-.263,-.115)
    with d.at((1.647,2.598,SILL)):
        d.box((0,0,.836),(2.181,1.193,.091),OLD)
        for a in (-1.,1.):
            for b in (-1.,1.):d.box((.989*a,.491*b,.396),(.106,.092,.798),TEAK)
        d.block((0,0,.417),(2.18,1.16,.834))
        for i in range(4):
            x=(i-1.5)*.481
            d.box((x,.033,.93),(.441,.617,.114),HINOKI)
            d.box((x,.038,.98),(.416,.579,.031),SUGI)
            for j in range(39):
                mat=ink(JEWELS[2*i],CRYSTAL if j%2 else LEAF)
                d.ell((x+r.uniform(-.162,.162),r.uniform(-.184,.241),1.02+r.random()*.036),(.027,.041,.034),mat,0,.17,r)
        for k in range(5):d.rod((-.827,-.479+k*.043,.899),(.893,-.452+k*.043,.899),.014,STEEL,6)
    with d.at((-1.767,-2.756,SILL)):
        for u in (-.824,.824):
            for v in (-.317,.317):d.box((u,v,.431),(.07,.071,.861),SUGI)
        d.box((0.,0.,.859),(1.919,.812,.068),HINOKI)
        d.block((0.,0.,.448),(1.907,.821,.901))
        print_at(d,(0.,-.42,.771),1.061,.387,'夏の硝子市',NAVY,HANA,'brush',sub='HAND MADE')
    cups(-1.767,-2.756,SILL+.894,0,5,2)
    d.box((-1.657,-3.671,SILL+.042),(1.666,.313,.098),TEAK)
    cups(-1.657,-3.661,SILL+.093,0,4,1)
    for i in range(4):
        u=-2.479+.49*i
        furin(d,(u,-3.746,2.423),3+i,.099)
        d.post(u,-3.746,2.413,.38,.0028,ROPE)
        plant(world,'wish/'+str(3+i),at(u,-3.746,2.302),ANGLE-.168*i,.68,'props',ID,'chime-kobo-'+str(i))
    with d.at((1.48,3.309,1.979)):
        d.box((0,0,.0),(2.384,.09,1.017),TEAK)
        d.box((0,-.05,0),(2.227,.04,.884),('344c45',BRUSH))
        print_at(d,(-.231,-.076,.253),1.303,.236,'硝子の色見本','fff6cb','344c45','brush',mode='bare')
        for j,t in enumerate('藍 緑 朱 琥珀 青 藤'.split()):
            x=-.853+.263*j
            d.post(x,-.104,-.147,.186,.061,ink(JEWELS[(3,6,2,4,5,7)[j]],CRYSTAL),9)
            print_at(d,(x,-.078,-.273),.226,.156,t,'fff2ce','344c45','sign',mode='bare')
        d.box((.75,-.088,.037),(.436,.034,.561),IVORY)
        print_at(d,(.75,-.109,.091),.411,.376,'風鈴教室',NAVY,HANA,'brush',sub='土曜 14時')
        for sign in (-1,1):d.ell((.75+sign*.16,-.123,.263),(.016,.011,.016),RED,0)
    for x,y in ((1.967,-1.754),(.978,1.436)):
        with d.at((x,y,SILL)):stool(d,0,0)


def room(w,world,m,d):
    m.box((0,0,.021),(2*W+.347,2*L+.579,.21),BASALT,True,top=('bdafa0',BRICK))
    for side in (-1.,1.):
        with m.at((side*W,0,SILL),side*pi/2),d.at((side*W,0,SILL),side*pi/2):
            m.box((0,0,1.607),(2*L,.154,3.213),IVORY,False)
            m.box((0,0,.438),(2*L,.248,.877),SEA)
            for i in (-1.,0.,1.):
                x=i*L*.666
                m.box((x,-.111,1.977),(2.127,.094,1.641),TEAK)
                lattice(d,x,-.163,1.199,2.,1.523,pane=CELADON,kick=.103,cols=7,trim=True)
                with d.at((x,0,0.),pi):lattice(d,0,-.14,1.402,1.992,1.313,pane=WINDOW,cols=6,trim=True)
            m.box((0,0,3.08),(2*L+.46,.235,.273),OLD)
        for j in range(-2,3):post(m,(side*W,j*L*.5,SILL),3.236,.142)
        post(m,(side*1.419,L,SILL),3.12,.115)
        post(m,(side*.872,-L,SILL),3.14,.156)
        with d.at((side*2.034,-L,SILL)):
            lattice(d,0,0,.21,2.031,2.426,cols=8,kick=.271,rows=7,pane=WINDOW if side>0 else None,trim=True)
            d.block((0,0,1.204),(2.179,.163,2.409))
            d.box((0.,0.,.113),(2.214,.19,.228),SEA)
        m.box((0.,side*L,3.166),(2*W+.417,.21,.266),OLD)
        m.box((0.,side*L,2.799),(2*W,.171,.447),SHELL)
    m.box((0,L,SILL+1.531),(2*W,.172,3.062),IVORY,False)
    for x in (-1,0,1):m.box((x*2.671,0,3.291),(.14,2*L+.36,.21),OLD)
    m.box((0,0,3.541),(W*2+.255,2*L+.341,.17),TEAK)
    m.box((0,-L-.189,2.909),(2.841,.131,.454),SUGI)
    print_at(d,(0,-L-.264,2.909),2.803,.419,'日和硝子工房','fce0a3','443134','brush',lit=True)
    m.box((0,-L-.112,2.566),(W*2+.539,.431,.14),TEAK)
    for k in (-1,0,1):
        x=k*.539
        d.box((x,-L-.217,2.244),(.512,.023,.674),JAN_BLUE)
        print_at(d,(x,-L-.235,2.244),.451,.497,'ひより'[k+1],ICE,'234e6a','brush',mode='bare')
        d.box((x,-L-.227,1.948),(.51,.035,.016),ICE)
        lantern(d,(x*3.7,0.,2.673),.186,('ffd286',LIGHT))
        d.post(x*3.7,0.,2.93,.598,.013,COAL)
        w.light(at(x*3.7,-.081,2.397),'ffc976',107,.401)
    w.light(at(-1.441,1.136,1.034),'ff690e',226,.48)
    w.light(at(-.477,-.152,1.073),'ff831f',57,.42)
    w.light(at(.291,-3.87,2.462),'ffac4e',158,.418)
    with m.at((0,0,0),pi/2),d.at((0,0,0),pi/2):
        irimoya(m,d,8.681,7.676,3.062,1.828,hip=.913,roof=('a35239',SLATE),bow=.081)
    for x in (-2.648,2.648):
        d.post(x,L+.461,.077,2.839,.04,COPPER_ROOF,8)
        d.rod((x,L+.461,2.913),(x,L+.902,2.929),.046,COPPER_ROOF,7)


JAN_BLUE=('234e6a',BRUSH)


def build(w,world):
    m,d,small=[Mesh() for _ in range(3)]
    room(w,world,m,d)
    hearth(m,d)
    atelier(w,world,m,small)
    for key,mesh,layer,bake in (('atelier',m,'landmark',8),('timber',d,'craft',6),('bench',small,'props',7)):
        w.put('hiyori/'+key,mesh,layer,ID,'arcades',bake,CENTER,ANGLE)

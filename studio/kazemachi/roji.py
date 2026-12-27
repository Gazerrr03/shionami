"""Life between the houses • service walls and the sides of stair streets.

A fitting is authored with its back against y=0, looking toward -Y. Each
placement is derived from the *built* opening, not a second random layout.
A shared half-bay admits one lattice, one piece of equipment, or a garden.
Corners have their own narrow channel for ducts and rainwater.
"""
from collections import Counter
from shapely import STRtree
from shapely.geometry import Polygon,LineString
from architecture import *
from plants import petal,bloom

ZINC = ('849194',METAL)
SPAR = ('466163',METAL)
IRONBLUE = ('394957',METAL)
FAWN = ('be9d76',PLANK)
PEARL = ('f8efde',LIME)
GINKGO = ('c6c6ae',METAL)
PAPER = ('f2dfbc',BRUSH)
VERDIGRIS = ('478387',METAL)
RUBY = ('c04135',METAL)
CELADON = ('89b5aa',TILE)
RIM = ('c5b494',METAL)
BARK = ('674934',PLANK)
GUNMETAL = ('545657',METAL)
PAMPAS = 'ded2a7'
FAN = ('498851','4d9341','6caa54','86b243','276245','497d3c')
MUM = ('fff291','ee8d61','fffedd','f98e9f','ea6362')
CLOTH = ('f5c25a','4179a0','de6862','71a58f','255775')


def upright(m,x,y,z,h,r,mat,lo=.046,count=3):
    m.post(x,y,z,h,r,mat,8)
    for a in range(count):
        m.post(x,y,z+lo+a*(h-2*lo)/(count-1),.029,r*1.284,shade(mat,1.19),8)


def eaves(k):
    """A sloping frost cap, Westernised scalloped awning, or tiled skirt."""
    m=Mesh()
    w=1.
    h=.076 if k==1 else .149
    body=(VERDIGRIS,IRONBLUE,('374b59',SLATE),('b45838',SLATE))[k]
    for x in (-.653,.653):
        m.beam((x,-.008,.161),(x,-.437,.011),.056,.069,SPAR)
        m.beam((x,-.019,-.123),(x,-.318,.063),.052,.049,SPAR)
    m.slab([(-w,-.471,0),(w,-.471,0),(w,0,h),(-w,0,h)],.049,body,BARK)
    m.box((0,-.475,-.035),(2.02,.045,.089),shade(body,1.152))
    if k==1:
        for j in range(12):
            a=-1+j/6
            b=a+1/6
            col=ink(CREAM if j%2 else '628795',BRUSH)
            m.face([(a,-.48,.02),(b,-.48,.02),(b,-.01,h+.014),(a,-.01,h+.014)],col)
            m.face([(a,-.507,.011),(a,-.522,-.098),((a+b)/2,-.529,-.145),
                    (b,-.522,-.098),(b,-.507,.011)],col)
    if k in (2,3):
        for x in steps(-.977,.977,.23):
            m.rod((x,-.485,.014),(x,-.021,h),.048,body,8)
            m.rod((x,-.517,.004),(x,-.478,.018),.061,shade(body,1.31),8)
    if not k:
        for x in steps(-.957,.957,.37):
            m.beam((x,-.475,.014),(x,-.016,h+.02),.021,.028,shade(body,1.262))
    return m


def lattice(k):
    """Kōshi, shallow guards over a kitchen sill, or a hinged night screen."""
    m=Mesh()
    paint=(BARK,TIMBER,SPAR,ROSEWOOD,FAWN)[k]
    if k==4:
        for x in (-.949,.949):
            m.box((x,-.039,.502),(.058,.093,1.106),TIMBER)
        for i in range(22):
            y=-.079+.023*sin(i*.31)
            m.rod((-.992,y,.111+i*.039),(.991,y,.111+i*.039),.017,shade(FAWN,.911+.121*sin(i)),5)
        for x in (-.836,0,.836):
            m.box((x,-.117,.531),(.022,.023,.862),BARK)
        return m
    if k in (0,1):
        for x in (-.999,.999):
            m.box((x,-.027,.492),(.08,.136,1.084),paint)
        for z in (.031,.279,.787,1.011):
            m.box((0,-.067,z),(2.052,.066,.036),paint)
        for i,x in enumerate(steps(-.942,.942,.109 if not k else .158)):
            width=.043 if k or i%3==0 else .021
            m.box((x,-.104,.506),(width,.07,1.038),paint)
        return m
    for z in (.057,.381):
        m.rod((-1.,-.167,z),(1.,-.167,z),.023,paint,7)
        for f in (-1,1):m.rod((f,-.009,z),(f,-.168,z),.021,paint,6)
    for x in steps(-1,1,.181):
        m.post(x,-.167,.051,.383,.014,paint,6)
        if k==3:m.post(x,-.167,.413,.031,.022,BRASS,6)
    return m


ROSEWOOD = ('663b34',PLANK)


def meter(k):
    """Two-valve gas meter with a protected register and a service loop."""
    m=Mesh()
    case=(GINKGO,SPAR,SILVER)[k]
    for f in (-1,1):
        x=f*.119
        h=.861-f*.037
        upright(m,x,-.127,.023,h,.028,ZINC,.047)
        m.post(x,-.127,h,.153,.043,case)
        m.post(x,-.127,h+.021,.029,.059,RIM)
        m.rod((x,-.126,h+.095),(x,-.211,h+.095),.027,SPAR)
        m.box((x,-.206,h+.089),(.095,.019,.042),RUBY if f>0 else BRASS)
    m.box((0,-.129,1.209),(.399,.213,.452),case,False)
    m.box((0,-.241,1.206),(.265,.036,.171),FAWN)
    m.box((0,-.266,1.243),(.209,.019,.072),IRONBLUE)
    for j in range(7):
        m.box(((j-3)*.026,-.279,1.247),(.017,.009,.041),CREAM if j<5 else RED)
    for s in (-1,1):
        m.line([(s*.119,-.133,1.384),(s*.119,-.129,1.533),
                (s*.161,-.128,1.602),(s*.264,-.131,1.605),(s*.333,.003,1.613)],.029,GUNMETAL,7)
        m.rod((s*.336,-.029,1.607),(s*.336,.01,1.607),.078,ZINC,10)
    return m


def water_heater(k):
    m=Mesh()
    hue=(('eee2ce',METAL),('759294',METAL),('aaac9e',METAL))[k]
    m.box((0,-.118,1.696),(.676,.232,1.042),hue,False)
    m.box((0,-.129,1.508),(.696,.237,.013),SPAR)
    for j in range(7):
        m.box((0,-.249,2.153-.031*j),(.49,.028,.018),IRONBLUE)
    m.box((.149,-.244,1.601),(.269,.026,.118),WHITE)
    m.box((.149,-.26,1.601),(.223,.017,.043),CLOTH[k])
    for i,x in enumerate((-.214,-.082,.021,.197)):
        v=-.12
        m.post(x,v,1.038,.149,.044,ZINC,7)
        m.post(x,v,1.071,.023,.052,BRASS)
        if i==1:
            m.line([(x,v,1.038),(x,-.18,.826),(.055,-.198,.731),(.306,-.136,.757),(.406,-.087,.967),(.407,0,1.167)],.032,RIM,8)
        else:upright(m,x,v,.066,1.,.032 if i==2 else .034,SPAR if i==3 else hue,.164,2)
    return m


def vent(k):
    m=Mesh()
    hue=(IRONBLUE,GINKGO,ZINC)[k]
    m.box((0,-.039,0),(.584,.076,.534),hue)
    m.box((0,-.089,.014),(.466,.057,.426),('30393c',METAL))
    for j in range(6):m.box((0,-.127,-.174+j*.073),(.414,.056,.022),hue)
    m.slab([(-.306,-.322,-.036),(.306,-.322,-.036),(.296,-.035,.271),(-.296,-.035,.271)],.037,hue)
    for f in (-1,1):
        x=f*.291
        m.face([(x,-.314,-.053),(x,-.062,-.052),(x,-.062,.254)],hue)
    return m


def drain(k):
    m=Mesh()
    mat=(SPAR,ZINC,IRONBLUE)[k%3]
    h=(k//3+1)*LEVEL
    upright(m,0,-.074,.192,h-.374,.048,mat,.183,(k//3+1)*2)
    m.line([(0,-.076,.201),(0,-.091,.131),(0,-.139,.083),(0,-.221,.064)],.049,mat,7)
    m.line([(0,-.074,h-.206),(0,-.097,h-.037),(0,-.224,h+.047)],.048,mat,7)
    m.post(0,-.201,h-.003,.127,.076,mat,8,.134)
    for z in steps(.506,h-.521,1.555):
        m.box((0,-.021,z),(.137,.063,.058),IRONBLUE)
    for x in (-.031,.031):
        m.box((x,-.148,.017),(.021,.139,.012),ZINC)
    return m


def garden_screen(k):
    """Passion vine tied to a reed trellis on an unglazed half bay."""
    m=Mesh()
    r=rng('朝顔',k)
    c=('386296','8d77c4','db677f','f8ecda','dc8834')[k]
    for x in (-.903,-.42,0.,.42,.903):m.post(x,-.169,.237,1.978,.021,BAMBOO,6)
    for z in steps(.281,2.231,.311):m.rod((-.957,-.158,z),(.955,-.158,z),.023,BAMBOO,6)
    m.box((0,-.211,.174),(1.996,.38,.341),('a66649',BRICK),False)
    m.box((0,-.216,.341),(2.067,.419,.084),('c38562',LIME))
    m.box((0,-.216,.391),(1.944,.358,.035),('644339',DIRT))
    for j in range(6):
        x=j*.317-.827
        h=r.uniform(1.11,2.231)
        path=[(x+.127*sin(z*9.712+j),-.22+.027*sin(z*5.571),z) for z in steps(.398,h,.089)]
        m.line(path,.01,'659046',4)
        for i,p in enumerate(path):
            a=r.uniform(-2.838,-.398)
            tilt=r.uniform(-1.043,.651)
            for f in (-1,1):
                petal(m,p,r.uniform(.087,.233),r.uniform(.063,.206),a+.541*f,tilt,r.choice(FAN))
            if i>2 and r.random()<.165:
                x,y,z=p
                m.rod(p,(x,y-.123,z-.041),.018,ink(c,LEAF),8,.063)
                m.rod((x,y-.127,z-.041),(x,y-.164,z-.057),.059,'fff2d0',8,.013)
                m.ell((x,y-.134,z-.05),(.012,.037,.016),'e1a042',0)
    return m


def namako(k):
    """White pointing over dark tile, drawn as shallow masonry relief."""
    m=Mesh()
    color=(('4e5460',TILE),('526a73',SLATE),('655757',TILE))[k]
    grout=('f8eddd',LIME)
    m.box((0,-.031,.447),(2.,.051,.719),color)
    for z in (.099,.827):
        m.box((0,-.064,z),(2.011,.121,.059),CONCRETE)
    for x in steps(-1,1,.2):
        for f in (-1,1):
            h=min(.709,(1-f*x)*1.656)
            if h>.079:
                m.beam((x,-.064,.089),(x+f*h/1.656,-.064,.089+h),.016,.028,grout)
    for f in (-1,1):
        for i in (1,2):
            z=.089+.3312*i
            m.beam((-f,-.064,z),(-f+f*(.798-z)/1.656,-.064,.798),.016,.028,grout)
    return m


def niche(k):
    """Planter stand tucked below a kitchen window."""
    m=Mesh()
    r=rng('鉢',k)
    material=(BARK,SPAR,RIM,GUNMETAL)[k]
    for x in (-.832,.832):
        for y in (-.087,-.339):
            m.box((x,y,.233),(.033,.034,.477),material)
        m.beam((x,-.027,.404),(x,-.37,.099),.033,.028,material)
    for z in (.088,.46):
        m.box((0,-.222,z),(1.909,.389,.043),material)
    m.block((0,-.208,.324),(1.848,.399,.648))
    for i,x in enumerate((-.637,-.207,.208,.654)):
        h=r.uniform(.124,.207)
        color=r.choice((CELADON,('bc764f',BRICK),PEARL,('af6049',LIME)))
        m.post(x,-.217,.475,h,.117,color,10,.171)
        m.post(x,-.217,.471+h,.023,.179,shade(color,1.112),10)
        m.post(x,-.217,.496+h,.004,.159,('4b4335',DIRT),10)
        for j in range(26):
            a=j*2.399
            point=(x+.038*cos(a),-.217+.041*sin(a),.489+h)
            petal(m,point,r.uniform(.081,.221),r.uniform(.031,.123),a,r.uniform(.262,1.624),r.choice(FAN),.247,.031)
        if (k+i)%3!=2:
            for j in range(4):
                a=r.uniform(0,tau)
                p=x+.079*cos(a),-.217+.093*sin(a),.671+h+r.uniform(.052,.102)
                m.rod((x,-.216,h+.49),p,.006,'87a842',4)
                bloom(m,p,r.uniform(.027,.063),MUM[(i+k)%len(MUM)],r)
        if not i%2:
            with m.at((x,-.259,.109),-.076):
                m.post(0,0,0,.217,.123,VERDIGRIS,10)
                m.loop((0,0,.19),.141,.019,VERDIGRIS,10,'y')
                m.rod((.083,0,.052),(.302,-.029,.264),.038,VERDIGRIS,6,.022)
                m.rod((.291,-.029,.257),(.329,-.031,.276),.064,GINKGO,8)
        else:
            m.post(x,-.219,.115,.153,.086,FAWN,8,.153)
    return m


def louvre(k):
    """Slatted weatherboard protecting a wall with no opening."""
    m=Mesh()
    grain=(BARK,ROSEWOOD,CEDAR,('4f6868',PLANK))[k]
    m.box((0,-.033,1.293),(1.993,.068,2.153),shade(grain,.696))
    for x in steps(-.959,.959,.125):
        m.box((x,-.092,1.292),(.088,.082,2.105),shade(grain,1.013+.106*cos(x*37.29)))
    for z in (.197,2.381):
        m.box((0,-.093,z),(2.036,.16,.074),grain)
    for f in (-1,1):
        m.box((f*.951,-.139,1.273),(.071,.078,2.219),shade(grain,.842))
    return m


def crest(k):
    """A fired tile with a simple local emblem, for the gable of a workshop."""
    m=Mesh()
    paint=ink(CLOTH[k],TILE)
    with m.at((0,-.067,0)):
        m.rod((0,.079,0),(0,-.034,0),.681,BARK,28)
        m.rod((0,-.038,0),(0,-.058,0),.622,paint,28)
        m.loop((0,-.067,0),.573,.013,PEARL,28,'y')
        if k in (0,1):
            m.rod((.157,-.051,.206),(.157,-.076,.206),.106,CREAM,16)
            m.face([(-.313,-.076,.047),(-.098,-.076,.051),(-.156,-.076,.371)],CREAM)
            m.face([(-.041,-.076,.051),(.074,-.076,.063),(-.073,-.076,.29)],CREAM)
            for j in range(3):
                m.line([(x,-.079,-.12-.071*j+.031*cos(x*15.78+j*.936))
                        for x in steps(-.432,.432,.061)],.013,CREAM,5)
        else:
            for i in range(5+k):
                a=tau*i/(5+k)
                m.ell((.288*sin(a),-.073,.288*cos(a)),(.089,.037,.186),CREAM,1,axis=(sin(a),0,cos(a)))
            m.rod((0,-.076,0),(0,-.123,0),.084,FAWN,12)
    return m


DETAIL = dict(cap=(eaves,4), drain=(drain,9), screen=(lattice,5), vine=(garden_screen,5),
              heater=(water_heater,3), meter=(meter,3), slate=(namako,3), shutter=(louvre,4),
              crest=(crest,5), vent=(vent,3), niche=(niche,4))


def openings(raw,folder,prefix):
    name,offset,N,_,_=raw['meshes'][prefix+'/shell']
    buf=np.memmap(folder/(name+'.kz'),dtype=VERT,mode='r',offset=offset,shape=(N,))
    windows=buf['p'][np.isin(buf['c'][:,3],(GLASS,SCREEN))].reshape(-1,4,3)
    spans={}
    for sash in windows:
        x,y,z=map(float,sash.mean(axis=0))
        if y < -D+.003:continue
        side=1 if x>A-.003 else 3 if x<-A+.003 else 2
        center=(y,-x,-y)[side-1]
        width=float(np.ptp(sash[:,0 if side==2 else 1]))
        low,high=[float(f(sash[:,2])) for f in (np.min,np.max)]
        spans[side,1 if center>0 else -1,int(z/LEVEL)]=(center,width,low,high)
    return spans


def clearance(houses):
    # Test each wall, not just the distance between building origins.
    def loop(h):
        w,d=h['dims'][0]/2,h['dims'][1]/2
        return [rotpt((u,v,0),h['yaw'],h['origin'])[:2] for u,v in ((-w,-d),(w,-d),(w,d),(-w,d))]
    corners=[loop(h) for h in houses]
    parcels=[Polygon(g) for g in corners]
    tree=STRtree(parcels)
    for i,house in enumerate(houses):
        for side in (1,2,3):
            face=LineString((corners[i][side],corners[i][(side+1)%4]))
            width=min([6.]+[face.distance(parcels[j]) for j in tree.query(face.buffer(6)) if j!=i])
            yield house,side,width


def alleys(w,raw,folder):
    scales={r[9]:r[5:8] for r in raw['instances'] if r[8]=='shell'}
    windows={}
    totals=Counter()
    for h,side,space in clearance(raw['houses']):
        if space<1.363:continue
        prefix=h['kit']
        name=h['id']
        r=rng('露地',side,name)
        if prefix not in windows:windows[prefix]=openings(raw,folder,prefix)
        x,y,angle,L=[(A,0,pi/2,D),(0,D,pi,A),(-A,0,-pi/2,D)][side-1]
        sx,sy,sz=scales[name]
        u,v=(sy,sx) if side!=2 else (sx,sy)
        yaw=h['yaw']+angle
        wall=rotpt((x,y,0),h['yaw'],h['origin'],(sx,sy,sz))
        count=h['levels']
        k=int(prefix.split('/')[-1])
        shop=h['use']!='home'
        open_side=space>2.17 and side!=2
        def mount(id,x,z,style=None,width=1.,height=1.,gap=0.):
            builder,variants=DETAIL[id]
            j=r.randrange(variants) if style is None else style
            key='roji/'+id+'/'+str(j)
            if not w.has(key):w.add(key,builder(j),'arcades',8)
            w.place(key,rotpt((x*u,-.089*v-gap,z*sz),yaw,wall),yaw,
                    (width*u,min(1.,v),height*sz),'props' if id in ('niche','meter','heater') else 'craft',name)
            totals[id]+=1
        if r.random()<(.68 if open_side else .389):
            mount('drain',r.choice((-1,1))*(L-.276),0.,(count-1)*3+k%3)
        if space>1.79 and r.random()<(.73 if side==2 else .493):
            mount('heater' if r.random()<.569 else 'meter',0.,.044)
        if open_side and (k%4==2 or (k%7==3 and shop)):
            mount('slate',0.,.022,k%3,L-.122)
        for f in (-1,1):
            for story in range(count):
                sash=windows[prefix].get((side,f,story))
                z=LEVEL*story
                if sash:
                    center,width,bottom,head=sash
                    if space>1.894 and not (side==1 and k%3==1) and r.random()<(.651 if open_side else .428):
                        mount('cap',center,head+.176,k%4,(width+.488)*.5)
                    if r.random()<(.583 if open_side else .243):
                        form=r.randrange(5)
                        mount('screen',center,bottom,form,width*.509,head-bottom,.011)
                    if (not story and open_side and k%4!=0 and not (side==3 and k%3==0)
                            and r.random()<.597):
                        mount('niche',center,.02)
                else:
                    center=(L-.05)*.5*f
                    if story or space<1.896:
                        if r.random()<.573:mount('vent',center,z+1.921)
                        elif shop and open_side and r.random()<.711:mount('crest',center,z+1.604)
                        continue
                    if not open_side:
                        if r.random()<.682:mount('vent',center,2.113)
                        continue
                    pick=r.random()
                    if pick<.364 and not (side==3 and k%3==0):mount('vine',center,0.)
                    elif pick<.823:
                        mount('shutter',center,0.,k%4,L*.379)
                        if shop or r.random()<.27:mount('crest',center,1.597,k%5,gap=.177)
                    else:mount('vent',center,1.938)
    print('Side and rear walls',len(windows),dict(totals))

"""Interchangeable pavement shop bays. The stock follows the tenant.

Start with the as-built mounting point rather than choosing a second location
on the pavement. A 1.55 m bookcase may change to a tool rack but cannot grow
across the approach to a door. Contents, name plate and shade use local axes.
"""
from rooms import *
from arcades import bookselling, potteries, coffee
from keepsakes import STORIES, maneki, gramophone, GILT
from tsubaki import blade
from plants import bloom
from merchants import dish
from math import dist

SALT=('f9edda',BRUSH)
SIGN=('842823',BRUSH)
NAVY=('21415f',BRUSH)
TAG=('fff1ca',BRUSH)
GLOW=('ffd486',LIGHT)
LINEN='fff5d6'
LARCH=('bb7848',PLANK)
DEEP=('50312d',PLANK)
HAND=('35464c',METAL)
TIN=('9ea2a4',METAL)
BONE=('fff5de',BRUSH)
WABI=('236155',BRUSH)
PAPER='fff1d8'
INK='18354d'
RED='bd3628'


def placard(m,x,y,z,title,bg,fg,w=.211,h=.091):
    m.box((x,y,z),(w+.024,.019,h+.021),DEEP)
    print_at(m,(x,y-.011,z),w,h,title,fg,bg,'sign',mode='bare')


def rack(m,color,caption,levels=(.155,.564,.971,1.358),width=1.539):
    """A portable wheeled case looking towards -Y."""
    W=width*.5
    for i in (-1,1):
        x=i*(W-.054)
        m.box((x,.013,.804),(.064,.428,1.416),DEEP)
        for j in (-.137,.137):
            m.rod((x-.021,j,.068),(x+.021,j,.068),.063,HAND,10)
            m.rod((x-.023,j,.068),(x+.023,j,.068),.026,TIN,8)
        m.box((x,-.209,.774),(.071,.021,1.189),LARCH)
    m.box((0,.209,.811),(width-.063,.042,1.401),(color,BOARD))
    for z in levels:
        m.box((0,-.018,z-.027),(width,.447,.054),TIMBER)
        m.box((0,-.236,z-.007),(width+.015,.026,.042),LIGHTWOOD)
        m.box((0,-.205,z-.063),(width-.101,.019,.018),GLOW)
    m.box((0,-.016,1.491),(width,.451,.196),DEEP)
    m.box((0,0,1.61),(width+.089,.546,.064),LARCH)
    print_at(m,(0,-.244,1.489),width-.136,.182,caption,LINEN,color,'brush',lit=True)
    m.block((0.,0.,.743),(width,.49,1.486))


def library(kind):
    """Local prints are developed from the same twelve blocks as home objects."""
    m=Mesh()
    color='315376' if kind=='book' else '765a54'
    rank=[.131,.552,.966,1.38]
    rack(m,color,'海 辺 の 文 庫' if kind=='book' else '絵 は が き',rank)
    for j,x in enumerate((-.498,-.166,.166,.498)):
        for i in range(3):
            with m.at((x,-.133,rank[i]+.002),.031*sin(7*i+j)):
                index=4*i+j
                if kind=='book':
                    bookselling(m,index)
                    for k in range(3):
                        m.box((0,.067+k*.077,.146),(.239,.072,.292),SPINES[(i+j+k)%9])
                else:
                    story=list(STORIES)[index]
                    for k in range(7):
                        m.box((.007*sin(k),k*.038,.127),(.179,.032,.247),SALT)
                    print_at(m,(0,-.021,.136),.171,.221,STORIES[story][0],INK,PAPER,'brush',mode='woodcut/'+story)
                    for y in (.13,-.03):
                        m.rod((-.152,y,.057),(.155,y,.057),.0071,BRASS,5)
                if j%2==0:placard(m,0.,-.141,-.027,'¥ 580' if kind=='book' else '¥ 160',LINEN,INK,.121,.048)
    return m


def earthenware():
    m=Mesh()
    rank=[.136,.559,.974,1.373]
    rack(m,'874c39','み さ き の 器',rank)
    for j in range(3):
        for i in range(5):
            x=(i-2)*.276
            with m.at((x,-.031,rank[j])):
                if j==1:
                    for k in range(i%3+2):
                        h=k*.054
                        c=(SEAL,TEAL,INDIGO)[i%3]
                        m.post(0,0,h,.024,.068,c,16)
                        m.rod((0,0,h+.024),(0,0,h+.101),.067,SALT,18,.124,False)
                        m.loop((0,0,h+.101),.122,.006,c,16)
                        m.post(0,0,h+.043,.006,.069,c,16)
                elif j==2 and i==2:maneki(m)
                else:potteries(m,i+j)
                if i%2:placard(m,0.,-.239,-.026,'¥ 850',LINEN,INK,.144,.061)
    return m


def toolbox():
    """Rice-paddle, ironmongery and a line of hammered pans in the sun."""
    m=Mesh()
    rack(m,'714433','台 所 道 具',(.133,.621,1.373))
    for i in range(4):
        x=(i-1.5)*.342
        with m.at((x,0,.139)):
            c=(HAND,TIN,('c17844',METAL),('d7bc81',METAL))[i]
            m.post(0.,0.,0.,.154,.122,c,18,.155)
            for j in (-1,1):
                m.loop((.141*j,-.019,.169),.053,.011,c,12,'x')
            m.loop((0.,0.,.151),.151,.009,TIN,20)
            m.post(0.,0.,.152,.034,.154,TIN,16,.094)
            m.post(0.,0.,.186,.033,.038,DARK)
            m.post(0.,0.,.229,.081,.105,c,13,.124)
            m.loop((0.,0.,.308),.124,.0065,TIN,14)
        with m.at((x,-.024,.626)):
            if i==2:
                m.post(0,0,0,.196,.093,HEMPWOOD,12,.106)
                for j in range(7):
                    q=(.134*cos(j*2.4),.144*sin(j*2.4),.453+.074*sin(6*j))
                    m.rod((0.,0.,.037),q,.0112,LIGHTWOOD,6)
                    m.ell(q,(.05,.015,.068),LIGHTWOOD,1)
            else:
                m.rod((0,.047,.034),(0,.047,.686),.017,HAND,7)
                m.rod((0,.047,.391),(0,.047,.669),.029,DEEP,8)
                m.loop((0,.047,.687),.024,.008,HAND,10,'y')
                m.rod((0,.101,.179),(0,.009,.179),.122,HAND,24,.159)
                m.rod((0,.007,.179),(0,-.004,.179),.135,c,19)
                m.loop((0,-.008,.179),.151,.009,BRASS,24,'y')
        placard(m,x,-.257,.593,('¥ 980','¥ 850','¥ 320','¥ 720')[i],PAPER,INK,.148,.056)
    return m


HEMPWOOD=('b18951',BOARD)


def record():
    m=Mesh()
    rack(m,'8b3227','今 月 の 一 枚',(.137,.557,.965,1.37))
    r=rng('灯台レコード')
    for j,z in enumerate((.138,.559,.967)):
        for k in range(4):
            x=(k-1.5)*.333
            with m.at((x,-.135,z)):
                for y in range(10):
                    m.box((0,.033+y*.024,.154),(.299,.017,.308),r.choice(SPINES))
                if k==0 and j==2:
                    m.rod((0,.006,.158),(0.,-.025,.158),.151,('24283a',METAL),32)
                    for h in (.084,.101,.124,.146):
                        m.loop((0.,-.025,.158),h,.0023,'556272',24,'y')
                    m.rod((0,-.027,.158),(0.,-.032,.158),.053,RED,24)
                    m.rod((0,-.034,.158),(0.,-.037,.158),.008,HANA)
                else:
                    kind=list(STORIES)[(j*3+k)%12]
                    print_at(m,(0,-.016,.159),.306,.312,STORIES[kind][0],LINEN,r.choice([SEAL,TEAL,INK]),
                             'brush','レコード',mode='woodcut/'+kind)
    return m


def fish_box():
    """Iced horse mackerel, snapper and squid in the coast cooperative's trays."""
    m=Mesh()
    r=rng('一番船')
    for i in range(3):
        with m.at(((i-1)*.677,0.,0.)):
            for j in range(3):
                z=.109+j*.213
                m.box((0,0,z),(.648,.619,.188),('378aa8','e9ede8','a7dbd8')[j])
                m.box((0,0,z+.084),(.656,.63,.038),HANA)
                for x in (-.176,0,.176):m.box((x,-.31,z+.021),(.106,.013,.043),HAND)
            m.box((0,0,.679),(.643,.619,.118),SALT)
            m.box((0,0,.738),(.605,.582,.023),('dbf2ef',GLINT))
            for j in (-1,1):
                m.box((.309*j,0,.773),(.037,.592,.12),SALT)
                m.box((0,.298*j,.773),(.651,.033,.12),SALT)
            for _ in range(47):
                q=(r.uniform(-.286,.284),r.uniform(-.265,.264),.756)
                m.ell(q,(.035,.044,.034),('b0dcdf',CRYSTAL),0,.43,r)
            for j in range(4):
                with m.at(((j-1.5)*.142,-.016,.831+.008*(j%2)),.113):
                    if i==2:
                        m.rod((0,-.067,0),(0.,.228,0),.054,SALT,12,.011)
                        for k in range(7):
                            m.rod(((k-3)*.011,-.04,.011),(.018*(k-3),-.203+.03*sin(k),-.011),.008,SALT,5,.004)
                        m.ell((0,-.081,.018),(.052,.071,.043),SALT,1)
                    else:
                        c='ad4956' if i else '466381'
                        m.ell((0,0,0),(.051,.194,.068),SILVER if not i else 'ea956e',1)
                        m.ell((0,0,.029),(.043,.183,.049),c,1)
                        m.face([(0,.131,0),(.0,.249,.062),(.0,.215,.004),(.0,.249,-.031)],c)
                        m.ell((.011,-.142,.041),(.014,.021,.021),DARK,1)
            placard(m,0,-.326,.683,('鯵　¥ 230','鯛　¥ 780','烏賊　¥ 380')[i],INK,PAPER,.338,.112)
            m.block((0,0,.421),(.671,.68,.842))
    return m


def shokuhin(kind):
    """Food models in cedar-framed cases at a shop's entrance."""
    m=Mesh()
    r=rng('見本',kind)
    meals=kind=='sushi'
    rack(m,'294565' if meals else '306140','本 日 の 握 り' if meals else '新 茶 と 甘 味',(.129,.59,.996,1.388),1.26)
    for i,z in enumerate((.131,.591,.997)):
        for j in range(3):
            with m.at(((j-1)*.378,-.009,z)):
                if meals:
                    if i==1:
                        m.box((0,0,.03),(.312,.347,.046),DEEP)
                        m.box((0,0,.053),(.278,.319,.012),SIGN)
                        for k in range(3):
                            for h in (-1.,1.):
                                x=(k-1)*.085
                                y=.075*h
                                m.post(x,y,.061,.071,.039,'243b34',12)
                                m.post(x,y,.132,.004,.036,HANA,12)
                                m.post(x,y,.136,.006,.023,('e24f43','96b331','ed9835')[j],9)
                    elif i==2 and j==2:maneki(m)
                    else:dish(m,(0,0,0),'sushi',r)
                elif i==0:dish(m,(0,0,0),'candy',r)
                elif i==1:
                    potteries(m,j+2)
                else:
                    for h in (-1,1):
                        x=h*.067
                        c=(SEAL,TEAL,INDIGO)[j]
                        m.post(x,.042,0,.219,.065,c,16)
                        m.post(x,.042,.218,.022,.067,GILT,16)
                        m.loop((x,.042,.043),.066,.003,GILT,13)
                        print_at(m,(x,-.025,.137),.063,.121,('香','煎茶','新茶')[j],c,PAPER,'brush',vert=True,mode='bare')
                placard(m,0,-.261,-.026,'¥ '+str((8+i*4+j if meals else 3+i*2+j)*100),LINEN,INK,.187,.063)
    return m


def viewfinder(m,x,y,z,a):
    with m.at((x,y,z),a):
        m.post(0,0,0,.09,.026,HAND,8)
        m.box((0,0,.205),(.248,.146,.259),HAND)
        m.box((0,0,.208),(.211,.153,.234),'413c42')
        for i in (-1,1):
            m.box((i*.114,-.022,.21),(.019,.111,.222),TIN)
            m.box((i*.081,-.018,.371),(.007,.123,.097),DARK)
            m.box((i*.081,-.018,.431),(.012,.127,.023),BLACKWOOD)
        m.box((0,.032,.38),(.162,.015,.128),BLACKWOOD)
        m.box((0,0,.337),(.236,.147,.023),TIN)
        for h in (.152,.267):
            for t,l,c in ((-.086,.063,BRASS),(-.118,.055,DARK),(-.144,.047,TIN),(-.151,.041,DARK)):
                m.rod((0,-.072,h),(0,t,h),l,c,16)
            m.ell((0,-.153,h),(.028,.008,.028),('49628c',CRYSTAL),1)
            m.ell((-.014,-.159,h+.011),(.009,.004,.009),('b2f6ff',GLINT),0)
        m.rod((.121,0,.221),(.174,0,.221),.041,BRASS,11)
        m.loop((.163,0,.221),.036,.009,HAND,11,'x')


def studio():
    m=Mesh()
    # A two-lens reflex on three telescopic legs.
    viewfinder(m,0.,0.,1.149,.092)
    m.post(0,0,.826,.336,.028,TIN)
    for i in range(3):
        a=tau*i/3.+.456
        foot=(.33*cos(a),.33*sin(a),.037)
        q=(.052*cos(a),.051*sin(a),1.163)
        m.rod(foot,q,.017,TIN,7,.029)
        m.rod(q,along(foot,q,.571),.031,HAND,8)
        m.rod(foot,along(foot,q,.076),.023,BLACKWOOD)
        m.rod((0.,0.,.837),along(foot,q,.615),.0074,HAND,7)
    m.box((0,-.101,.91),(.416,.041,.191),DEEP)
    print_at(m,(0,-.123,.91),.387,.157,'記念写真',INK,LINEN,'brush',mode='bare')
    m.block((0.,0.,.758),(.557,.519,1.516))
    return m


def speaker(m,x,y,z,s):
    with m.at((x,y,z)):
        m.box((0,0,s*.902),(s,.675*s,1.802*s),BLACKWOOD)
        m.box((0,-.337*s,.908*s),(.94*s,.044*s,1.734*s),DEEP)
        for h,R in ((.56,.383),(1.372,.28)):
            m.rod((0,-.359*s,h*s),(0,-.376*s,h*s),R*s,DARK,18)
            m.loop((0,-.381*s,h*s),R*s,.019*s,BRASS,18,'y')
            m.rod((0,-.38*s,h*s),(0,-.398*s,h*s),R*.341*s,HAND,17)


def music():
    m=Mesh()
    m.box((0.,0.,.329),(1.26,.576,.656),BLACKWOOD)
    for i in range(6):
        m.box(((i-2.5)*.198,-.289,.333),(.179,.035,.56),TIMBER)
    m.box((0,0,.661),(1.295,.614,.067),DEEP)
    for side in (-1,1):
        speaker(m,side*.445,.0,.699,.294)
    with m.at((0,0,.695)):gramophone(m)
    m.block((0,0,.51),(1.286,.607,1.02))
    print_at(m,(0,-.311,.346),.769,.234,'音の小窓',PAPER,'582b38','brush',lit=True)
    return m


def syrup():
    """Covered crates of ramune, a hand lettered ice flag and a dipper."""
    m=Mesh()
    m.post(0,0,.004,.637,.297,'3d6f7c',18,.389)
    m.loop((0,0,.047),.309,.021,TIN,19)
    m.loop((0,0,.644),.387,.022,HAND,21)
    m.post(0,0,.642,.022,.367,('afd9e1',CRYSTAL),24)
    for i in range(19):
        a=2.399963*i
        r=.068*sqrt(i)
        x=r*cos(a)
        y=r*sin(a)
        z=.641+.016*sin(i)
        c=ink(('73d4c1','93cbfc','85bbd9')[i%3],CRYSTAL)
        m.post(x,y,z,.067,.037,c,12)
        m.post(x,y,z+.067,.034,.037,c,12,.014)
        m.post(x,y,z+.101,.038,.014,c,10,.025)
        m.post(x,y,z+.139,.024,.026,('4074c2','ef4232','eed685')[i%3],10)
        m.loop((x,y,z+.03),.039,.009,PAPER,11)
    m.post(.232,.274,.0,1.689,.016,BRASS,7)
    m.box((.017,.274,1.661),(.545,.032,.038),TIMBER)
    print_at(m,(.0,.261,1.319),.417,.642,'氷',RED,PAPER,'brush',mode='waves')
    placard(m,0,-.373,.491,'ラムネ　¥ 150',PAPER,INK,.41,.119)
    m.block((0,0,.429),(.755,.691,.858))
    return m


def schedule(m,h,side,kind):
    """A shingle, old members' plaque and the two indigo sleeves of a doorway."""
    group,tint,tag,short={
        'book':('貸本', '274e75','古本市','古'),
        'camera':('写場','173947','証明写真','写'),
        'music':('音楽','805675','小さな演奏会','音'),
        'sushi':('鮨','9b332a','本日大漁','鮨'),
        'grocer':('八百屋','266750','朝採り','菜'),
        'hardware':('荒物','87432d','日用品','金'),
        'fruit':('果実','bf4d2c','冷しみかん','果'),
        'tea':('茶','306543','一番茶','茶'),
    }[kind]
    sx,sy=h['dims'][0]/8.64,h['dims'][1]/9.36
    # A low rim in the street, raised well above the doorway. Avoid the
    # existing vertical blade and leave the central store sign unobstructed.
    x=3.627*sx
    y=-1.276*sy-.131
    z=2.966+.19*side
    m.box((x,y*.491,z+.715),(.067,-y+.21,.093),HAND)
    m.beam((x,-.227,z+.933),(x,y+.384,z+.715),.043,.066,POLISHED_IRON)
    with m.at((x,y,z),pi*.5):
        m.box((0,0,.124),(.671,.188,1.029),DEEP)
        for j in (-1,1):
            m.box((0,0,.13+.533*j),(.752,.264,.051),GILT)
            with m.at((0,-.119*j,.119),pi if j<0 else 0):
                print_at(m,(0,0,0),.609,.932,group,LINEN,tint,'brush',vert=True,lit=True)
        m.post(0,0,.632,.097,.044,BRASS)
    xx=1.011*sx
    for j in (-1,1):
        x=j*xx
        m.box((x,-.223,.96),(.132,.121,1.889),DEEP)
        for k in range(5):
            m.box((x+j*(.111+k*.06),-.214,1.168),(.02,.111,1.366),LARCH)
        for b in (.276,1.63,1.844):
            m.box((x,-.221,b),(.157,.154,.027),GILT)
        m.box((x,-.286,.923),(.176,.022,.514),TIMBER)
        if j>0:
            print_at(m,(x,-.304,.924),.147,.487,'営業中',LINEN,tint,'brush',vert=True,lit=True)
        else:
            print_at(m,(x,-.304,.924),.147,.487,tag,tint,LINEN,'brush',vert=True,lit=True)
    # The two paper lamps fall outside the L-shaped sliding door.
    for i in (-1,1):
        x=1.969*sx*i
        m.box((x,-.536,2.591),(.041,.916,.043),DEEP)
        m.post(x,-.937,2.448,.144,.012,TIN)
        lantern(m,(x,-.937,2.292),.127,('ffc571' if i==1 else 'f16d3f',LIGHT),short if i==1 else '')
    # Narrow flowerbed below the upstairs reveal. Fastened back to uprights.
    for j in (-1,1):
        m.box((j*sx*2.81,-.558,3.537),(sx*2.397,.231,.193),DEEP)
        for k in range(12):
            x=j*sx*2.81+(k-5.5)*.163*sx
            z=3.629+.027*sin(6.82*k+j)
            r=rng('花市',h['id'],k)
            for l in range(4):
                a=r.random()*tau
                blade(m,(x,-.612,z),a,r.uniform(-.46,1.36),r.uniform(.073,.146),.062,r.choice(GREEN))
            bloom(m,(x,-.682,z+.087),.071,r.choice(['fff0d1','d8353e','ffb06e','ff9870','faef52']),r)
        for k in (-1,1):
            u=j*sx*2.81+k*.994*sx
            m.beam((u,-.105,3.079),(u,-.62,3.522),.061,.061,HAND)
            m.beam((u,-.102,3.418),(u,-.628,3.418),.091,.064,HAND)


POLISHED_IRON=('b88c58',METAL)
REFIT={'hardware':toolbox,'pottery':earthenware,'fish':fish_box,'book':lambda:library('book'),
       'record':record,'stationery':lambda:library('paper'),'sushi':lambda:shokuhin('sushi'),
       'tea':lambda:shokuhin('tea'),'music':music,'camera':studio,'fruit':syrup}


def rent(w,world):
    """Swap only a nominated piece, retaining each address, pivot and service."""
    from machipiano import TAMURA
    addresses={h['id']:h for h in world['houses']}
    stalls=[]
    for rec in world['instances']:
        k,x,y,z,a,sx,sy,sz,layer,zone,actor=rec
        h=addresses.get(zone)
        use=h and h['use']
        trade=use in REFIT and (
            (k=='goods/book' and use in ('hardware','pottery','record','stationery','book')) or
            (k=='goods/market' and use=='fish') or
            (k=='prop/poster' and use=='camera') or
            (k.startswith('prop/drink') and zone.startswith(('01N349-','01S349-')) and
             use in ('sushi','tea','music','fruit')))
        if trade:
            name='mise/'+use
            if not w.has(name):w.add(name,REFIT[use](),'arcades',6)
            w.place(name,(x,y,z),a,(sx,sy,min(sz,1.026)),'props',zone)
        elif not (k=='prop/poster' and zone==TAMURA):
            stalls.append(rec)
            continue
        world['stats']['instances']-=1
        world['stats']['triangles']-=world['meshes'][k][3]
    world['instances']=stalls
    for h in addresses.values():
        if not h['id'].startswith(('01N349-','01S349-')): continue
        m=Mesh()
        schedule(m,h,1 if h['id'][2]=='N' else -1,h['use'])
        w.put('mise/entrance-'+h['use'],m,'trim',h['id'],'arcades',6,h['door'],h['yaw'])
        for j in (-1,1):
            w.light(rotpt((j*2.176,-1.119,1.424),h['yaw'],h['door']),'ffb469',32,.281)

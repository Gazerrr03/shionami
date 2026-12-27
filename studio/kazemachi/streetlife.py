"""Small-scale craft. Pavement props, shops and addresses used on either side of the bay."""
from architecture import *
from plants import planter, petal, bush, BLOSSOMS, GREEN

DRINKS=('c74a39','edcb68','719cb8','466758','e76d37','f7eee7','79aa94','5a5374')
INDIGO='26405c'
GOLD='f8ce7c'
SEAL='b2322d'
TEAL='2b6660'
SAKURA='f7a9b6'
HANA='f6eddb'
FACADE={
'book':('f8e6c8','294359','BOOKS  &  PAPER'),'flower':('fff4da','548678','F L O R I S T'),
'florist':('fcffd9','61895c','F L O W E R S'),'cafe':('f4dfb2','553c37','K I S S A   ／   C O F F E E'),
'music':('ffefdc','655a77','M U S I C   S C H O O L'),'post':('fffcf6','ca3c2c','〒   P O S T   O F F I C E'),
'market':('fff7db','376853','FRUIT   &   VEGETABLE'),'grocer':('fff2d6','416e64','LOCAL   MARKET'),
'fish':('edf9e8','215676','漁協直送   ／   本日入荷'),'wind':('ffeed6','264564','G L A S S   &   W I N D'),
'clinic':('247485','fdfff4','+   C L I N I C'),'fire':('f9eacb','ad3930','F I R E   S T A T I O N'),
'police':('f3ecde','304662','K O B A N'),'townhall':('264662','fff2d5','K A Z E M A C H I   T O W N   H A L L'),
'bank':('f6f7d7','255d60','信用・信頼   KAZE BANK'),'sushi':('ffdfaf','252d38','地魚   ・   江戸前'),
'pharmacy':('ffffff','2c7769','P H A R M A C Y'),'convenience':('f4ebdc','256e88','24 h  ・  MARKET'),
'bakery':('713e2c','f8ce89','O V E N   &   B R E A D'),'tea':('e9e5c0','3a6444','煎 茶   ・   ほ う じ 茶'),
'hotel':('efe0b6','443732','R Y O K A N'),'camera':('e6e6cc','394252','P H O T O   S T U D I O'),
'barber':('194669','eee5d4','CUT  &  SHAVE'),'bath':('f0e6c2','225d80','ゆ   暖 簾 の 湯'),
'record':('fff4c5','b84534','V I N Y L   &   C D'),'surf':('e9faff','2589a2','B E A C H   C L U B'),
'ice':('fffaec','df6980','S O D A  &  I C E'),'bike':('fff1d2','345971','C Y C L E   S H O P'),
'care':('fff0e4','b16e73','ケア・訪問看護'),'nursery':('fffcde','407fb0','ほいくえん   ・   風 待'),
'laundry':('fff8ed','51a0b5','COIN   LAUNDRY'),'radio':('223653','f0cc67','FM   76.3   M H z')}
FOOD={'sushi','tea','tavern','soba','diner','bento','noodle','ramen','cafe','ice','tofu','candy','bakery'}


def lantern(m,p,r=.167,mat=('ef603d',LIGHT),letter=''):
    x,y,z=p
    m.ell(p,(r,r,r*1.43),mat,1)
    for k in (-1,1):
        m.post(x,y,z+r*k*1.31-r*.16,r*.29,r*.65,BRONZE,9)
    for j in (-.82,-.42,0,.42,.82):
        rp=r*sqrt(1-(j/1.46)**2)
        m.post(x,y,z+j*r,.009,rp*.981,shade(mat,.75),10)
    if letter:
        print_at(m,(x,y-r*1.015,z),r*1.42,r*1.56,letter,DARK,'fbb067','brush',mode='bare',lit=True)


def bench(m,x=0,y=0,z=0,length=1.84,back=True):
    for j in range(5):
        m.box((x,y+(j-2)*.098,z+.449),(length,.088,.058),CEDAR)
    for side in (-1,1):
        xx=x+side*length*.378
        m.box((xx,y,z+.391),(.068,.55,.054),IRON)
        for k in (-1,1):
            m.box((xx,y+k*.188,z+.18),(.071,.068,.41),IRON)
        if back:
            m.beam((xx,y+.186,z+.418),(xx,y+.312,z+.918),.063,.052,IRON)
    if back:
        for j in range(3):
            m.box((x,y+.193+.032*j,z+.626+j*.114),(length,.041,.107),CEDAR)
    m.block((x,y,z+.33),(length,.557,.66))


def bike(m,color):
    wheel='27303b'
    for x in (-.555,.555):
        m.loop((x,0,.338),.308,.035,wheel,18,'y',6)
        m.loop((x,0,.338),.279,.017,SILVER,16,'y',4)
        for i in range(8):
            a=i*pi/8
            m.rod((x+.28*cos(a),.011,.338+.28*sin(a)),(x-.28*cos(a),-.011,.338-.28*sin(a)),.0055,SILVER,3,caps=False)
        m.rod((x,-.067,.338),(x,.067,.338),.052,IRON,7)
    f=(-.55,0,.34)
    saddle=(-.176,0,.822)
    axis=(-.079,0,.327)
    front=(.39,0,.724)
    m.line([f,saddle,axis,front,(.555,0,.338)],.028,color,6)
    m.line([f,axis,(-.17,0,.78),(.268,0,.62),front],.024,color,6)
    m.rod((.386,0,.72),(.332,0,1.08),.022,SILVER,8)
    m.rod((.332,-.239,1.08),(.332,.239,1.08),.015,SILVER,6)
    for s in (-1,1):
        m.rod((.330,s*.234,1.08),(.184,s*.245,1.08),.026,BLACKWOOD,6)
        m.rod((-.082,0,.33),(-.082,s*.132,.33+s*.099),.014,SILVER,6)
        m.box((-.08,s*.153,.33+s*.099),(.084,.11,.025),IRON)
    m.ell((-.178,0,.876),(.148,.095,.057),BLACKWOOD,1)
    m.loop((-.084,-.046,.338),.096,.014,SILVER,11,'y',4)
    for j in (0,1):
        x=.565
        z=.786+j*.19
        m.line([(x-.116,-.162,z),(x+.116,-.162,z),(x+.116,.162,z),(x-.116,.162,z),(x-.116,-.162,z)],.012,IRON)
    for j in range(5):
        y=(j-2)*.079
        m.post(.681,y,.787,.19,.006,IRON,4)
    m.rod((-.14,.01,.3),(-.283,-.165,.01),.016,IRON,6)
    m.block((0,0,.48),(1.68,.29,.96))


def vending(m,r,c):
    m.box((0,0,.936),(1.046,.624,1.822),c,False)
    m.box((0,-.321,1.33),(.945,.026,.84),'f5ede0')
    for i in range(3):
        z=1.064+.251*i
        m.box((0,-.358,z-.09),(.919,.076,.041),SILVER)
        m.box((0,-.364,z-.132),(.88,.017,.016),('fffed2',LIGHT))
        for j in range(8):
            x=(j-3.5)*.112
            col=r.choice(DRINKS)
            m.post(x,-.373,z-.068,.137,.037,col,7)
            m.post(x,-.373,z+.057,.018,.032,CREAM,6)
            m.post(x,-.373,z-.011,.044,.038,('fff1ba',SCREEN),6)
            m.box((x,-.395,z-.089),(.063,.014,.023),('4c98dc',LIGHT))
    m.box((-.05,-.337,.29),(.686,.079,.171),IRON)
    m.box((.278,-.353,.667),(.272,.089,.284),DARK)
    m.box((.264,-.403,.726),(.162,.02,.044),('5ad4b1',LIGHT))
    m.box((.27,-.405,.62),(.139,.022,.028),SILVER)
    print_at(m,(-.218,-.323,.666),.527,.272,'しお風',CREAM,c,'round',mode='bare',lit=True)
    for s in (-1,1):
        with m.at((s*.53,0,.87),s*pi/2):
            print_at(m,(0,0,0),.394,1.232,'冷たい',CREAM,c,'round',vert=True,mode='bare')
        m.box((s*.398,0,.046),(.121,.72,.091),CONCRETE)


def maildrop(m):
    m.post(0,0,0,.893,.095,SEAL)
    m.post(0,0,.755,.796,.248,SEAL,12)
    m.post(0,0,1.551,.075,.288,'cf3b31',12,.198)
    m.box((0,-.217,1.39),(.315,.087,.087),DARK)
    m.box((0,-.249,1.449),(.382,.154,.055),RED)
    print_at(m,(0,-.254,1.128),.245,.316,'〒',CREAM,SEAL,'sign',sub='POST',mode='bare')
    m.block((0,0,.78),(.497,.497,1.56))


def mirror(m):
    orange='ec7823'
    m.post(0,0,0,2.768,.052,orange,9)
    m.rod((0,.003,2.398),(.302,0,2.571),.056,orange)
    m.rod((.321,.061,2.689),(.321,-.051,2.689),.414,orange,24)
    m.rod((.321,-.052,2.689),(.321,-.064,2.689),.368,IRON,24)
    m.ell((.321,-.065,2.689),(.359,.059,.359),('cdeaf0',MIRROR),2)
    m.loop((.321,-.064,2.689),.38,.023,orange,24,'y')
    for i in range(9):
        a=pi*.14+i*.08*pi
        b=a+pi*.081
        m.face([(.321+.42*cos(f),y,2.689+.42*sin(f)) for f,y in ((a,.01),(a,-.192),(b,-.192),(b,.01))],orange)
    print_at(m,(0,-.056,1.658),.121,.49,'注意',SEAL,CREAM,'heavy',vert=True)
    m.block((0,0,1.09),(.126,.126,2.18))


def pole(m):
    shaft=('a9a79d',LIME)
    m.post(0,0,-.21,8.96,.196,shaft,10,.116)
    for z in (1.12,2.62,5.82,6.2,7.26,8.13,8.47):
        m.post(0,0,z,.067,.173 if z>6.0 else .206,PANEL,8)
    for side in (-1,1):
        m.rod((0,side*.152,.16),(0,side*.152,7.001),.027,IRON,5)
    for j in range(11):
        x=.13*(-1)**j
        m.rod((x,0,1.997+j*.342),(x*2,0,1.997+j*.342),.017,PANEL,5)
    for z,length in ((8.43,2.15),(7.47,1.68),(6.21,1.036)):
        m.box((0,0,z),(.115,length,.12),PANEL)
        m.beam((0,0,z-.43),(0,length*.38,z),.065,.063,PANEL)
        for y in (-length*.416,0,length*.416):
            m.post(0,y,z,.241,.046,IRON,7)
            for d in range(3):m.post(0,y,z+.085+d*.053,.026,.077,CREAM,7)
    for i in (-1,1):
        m.post(.086,i*.396,6.38,.819,.201,'838f94',10)
        for j in range(3):
            m.post(.086,i*.396,6.462+j*.343,.044,.217,SILVER,9)
        m.line([(.083,.398*i,7.17),(.144,.416*i,7.54),(.124,.32*i,7.611),(.124,.218*i,7.669)],.021,IRON)
    m.box((.168,0,3.457),(.246,.336,.516),PANEL)
    m.post(0,0,.502,.611,.204,'e8a93f',10)
    for i in range(3):
        m.post(0,0,.53+i*.203,.092,.209,IRON,10)
    m.rod((0,0,5.855),(0,-1.016,6.113),.04,IRON)
    m.ell((0,-1.108,6.112),(.213,.409,.099),PANEL,1)
    m.ell((0,-1.108,6.061),(.165,.33,.073),('ffeaba',LIGHT),1)
    m.block((0,0,1.),(.372,.372,2.))


def streetlamp(m):
    color='45515b'
    m.post(0,0,0,4.25,.083,color,9,.049)
    m.post(0,0,0,.59,.14,color,9,.094)
    m.line([(0,0,4.19),(0,-.08,4.443),(0,-.24,4.599),(0,-.477,4.642),(0,-.735,4.596),(0,-.846,4.44)],.053,color,8)
    m.post(0,-.845,4.304,.164,.315,INDIGO,12,.081)
    m.ell((0,-.845,4.26),(.227,.227,.171),('ffd28b',LIGHT),1)
    m.block((0,0,1.),(.231,.231,2.))


def stop(m):
    m.post(0,0,0,.081,.241,CONCRETE,12)
    m.post(0,0,0,2.472,.042,IRON,8)
    m.rod((0,.065,2.219),(0,-.075,2.219),.312,SEAL,22)
    m.rod((0,.068,2.219),(0,-.083,2.219),.273,'fff2d8',22)
    print_at(m,(0,-.088,2.219),.401,.235,'風待',SEAL,'fff2d8','heavy',sub='BUS',mode='bare')
    m.box((0,0,1.354),(.451,.068,.701),TEAL)
    print_at(m,(0,-.039,1.354),.425,.657,'時刻表',TEAL,'fff8e5',mode='schedule')
    m.block((0,0,1.12),(.29,.21,2.24))


def shelter(m):
    for x in (-1.781,1.781):
        for y in (-.782,.782):
            m.post(x,y,0,2.596,.061,TEAL,7)
            m.block((x,y,1.2),(.125,.125,2.4))
        m.beam((x,-.89,2.536),(x,.89,2.598),.113,.08,TEAL)
    m.box((0,.858,1.322),(3.66,.071,2.46),GLAZED,False)
    m.box((0,.818,1.242),(3.66,.074,.16),CREAM)
    m.box((0,0,2.641),(4.029,2.074,.119),('76a999',METAL))
    m.box((0,-.93,2.518),(3.971,.083,.315),TEAL)
    print_at(m,(0,-.981,2.507),2.842,.288,'風待町営バス　・　海岸線',CREAM,TEAL,'sign',mode='bare',lit=True)
    m.box((0,-.228,2.525),(2.891,.12,.078),('fff2d4',LIGHT))
    bench(m,-.39,.458,0,2.157)
    print_at(m,(1.253,.719,1.498),.777,1.16,'星まつり',INDIGO,'efd7c2','brush',sub='八月十七日',mode='poster')


def manhole(m):
    m.post(0,0,0,.006,.324,IRON,16)
    m.post(0,0,.006,.007,.291,PANEL,16)
    m.post(0,0,.013,.004,.263,IRON,16)
    for j in range(8):
        a=j*pi/4
        with m.at(yaw=a):
            m.box((0,.16,.02),(.038,.142,.007),PANEL)
    m.post(0,0,.017,.012,.069,SILVER,10)


def drain(m):
    m.box((0,0,0),(.676,.38,.02),DARK)
    for i in range(13):
        m.box(((i-6)*.05,0,.011),(.022,.374,.018),PANEL,bottom=False)
    for s in (-1,1):
        m.box((0,s*.173,.021),(.69,.032,.02),SILVER,bottom=False)


def board(m,food=True):
    for s in (-1,1):
        m.beam((s*.283,-.199,0),(s*.283,.012,1.06),.055,.045,TIMBER)
        m.beam((s*.283,.199,0),(s*.283,.012,1.06),.055,.045,TIMBER)
    m.box((0,-.106,.59),(.603,.081,.841),CEDAR)
    print_at(m,(0,-.152,.59),.525,.763,'本日のおすすめ' if food else '海の祭り',
             'fff5ce',TEAL if food else INDIGO,'brush',sub='風 待 町',mode='menu' if food else 'poster')
    m.block((0,0,.511),(.61,.338,1.022))


def glass_bell(m,p,c,n=10):
    x,y,z=p
    m.post(x,y,z,.21,.004,BRONZE,4)
    m.ell(p,(.093,.093,.082),(c,GLASS),1)
    m.loop((x,y,z-.043),.083,.005,'e3f6f9',12,'z',4)
    m.post(x,y,z-.174,.175,.004,BRASS,4)
    m.ell((x,y,z-.053),(.02,.02,.032),GOLD,0)
    m.face([(x-.029,y-.018,z-.383),(x+.032,y-.018,z-.378),(x+.031,y,z-.15),(x-.03,y,z-.15)],('fff2d6',LIME))
    m.face([(x-.029,y-.025,z-.349),(x+.032,y-.025,z-.348),(x+.031,y-.022,z-.32),(x-.03,y-.022,z-.32)],c)
    for i in range(n):
        a=i*tau/n
        m.ell((x+.092*cos(a),y+.092*sin(a),z+.016*sin(2*a)),(.012,.012,.011),('ffe6c2',GLINT),0)


def outdoor_goods(m,kind):
    r=rng('goods',kind)
    if kind=='market':
        for j in range(3):
            x=-.686+j*.686
            m.box((x,0,.327),(.633,.62,.65),CEDAR)
            for k in range(3):
                m.box((x,-.311,.164+k*.179),(.642,.04,.034),BLACKWOOD)
            for s in (-1,1):
                m.box((x+s*.296,0,.693),(.054,.641,.14),LIGHTWOOD)
                m.box((x,s*.292,.693),(.621,.056,.14),LIGHTWOOD)
            for i in range(13):
                a=x+(i%4-1.5)*.134
                y=(i//4-1.43)*.151
                if i==12:y=.18
                mat=('ee8f21','c33828','7aab3d')[j]
                m.ell((a,y,.736+r.uniform(.0,.061)),(.073,.074,.074),shade(mat,r.uniform(.87,1.17)),1)
                petal(m,(a,y,.834),.059,.028,r.uniform(0,tau),.48,'427b47')
            print_at(m,(x,-.345,.709),.205,.103,['￥100','￥150','￥80'][j],'413028','fff2ae','heavy',mode='bare')
        m.block((0,0,.387),(2.08,.69,.774))
    elif kind=='wind':
        m.box((0,0,.69),(2.252,.63,.071),CEDAR,False)
        for x in (-1.04,1.04):
            for y in (-.242,.242):
                m.box((x,y,.343),(.072,.072,.686),TIMBER)
            m.box((x,.24,1.57),(.064,.064,1.76),TIMBER)
        m.box((0,.236,2.39),(2.286,.074,.068),TIMBER)
        for j in range(9):
            glass_bell(m,((j-4)*.239,.24,2.181),r.choice(['4d99cf','83dadb','ed7c62','b0cfff']))
        for j in range(6):
            m.post((j-2.5)*.31,.032,.726,.131,.121,'669499',12,.088)
    elif kind=='plants':
        for j in range(4):
            x=(j-1.5)*.49
            planter(m,(x,.13,0),r,1.19,j%2==0)
            if j%2==0:planter(m,(x+.131,-.312,0),r,.89,True)
        m.block((0,0,.28),(2.076,.883,.56))
    else:
        for side in (-1,1):
            m.box((side*.748,0,.605),(.059,.46,1.21),TIMBER)
        for i in range(4):
            m.box((0,0,.114+.341*i),(1.51,.426,.061),CEDAR)
            for j in range(20):
                c=r.choice(DRINKS)
                m.box(((j-9.5)*.071,-.029,.268+.341*i),(.062,.269,r.uniform(.199,.277)),c)
        m.block((0,0,.62),(1.55,.48,1.24))


def prepare_props(w):
    for name,builder in [('mirror',mirror),('pole',pole),('lamp',streetlamp),('bench',bench),('stop',stop),('shelter',shelter),
          ('mail',maildrop),('drain',drain),('manhole',manhole),('menu',board),('poster',lambda m:board(m,False))]:
        m=Mesh()
        builder(m)
        w.add('prop/'+name,m,'street',8 if name not in ('mirror','lamp','manhole','drain') else False)
    for i,col in enumerate(('c43929','e3e6e1','2b6b9e','529179')):
        m=Mesh()
        bike(m,col)
        w.add(f'prop/bike{i}',m,'street')
        m=Mesh()
        vending(m,rng('vending',i),col)
        w.add(f'prop/drink{i}',m,'street')
    for name in ('market','wind','plants','book'):
        m=Mesh()
        outdoor_goods(m,name)
        w.add('goods/'+name,m,'street',6)
    for name,k,shop in [('wood',0,False),('steel',1,False),('glass',0,True)]:
        m=Mesh()
        door_panel(m,k,shop)
        w.add('door/'+name,m,'street')


def awning(m,w,p,body,striped=True):
    x,y,z=p
    n=17 if striped else 1
    for j in range(n):
        x1=x-w*.5+j*w/n
        x2=x-w*.5+(j+1)*w/n
        tint='f9e8c7' if striped and j%2 else body
        prev=(y,z)
        for b in range(1,5):
            v=b*.25
            cur=(y-.98*v,z-.236*v*v)
            m.face([(x1,*prev),(x1,*cur),(x2,*cur),(x2,*prev)],(tint,BRUSH))
            prev=cur
        y0,z0=prev
        m.face([(x1,y0,z0-.121),(x2,y0,z0-.121),(x2,y0,z0),(x1,y0,z0)],tint)
        if striped:
            m.face([(x1,y0,z0-.116),((x1+x2)*.5,y0,z0-.187),(x2,y0,z0-.116)],tint)
    for s in (-1,1):
        xx=x+s*(w*.5-.025)
        m.rod((xx,y,z-.306),(xx,y0,z0-.046),.023,PANEL)
    m.rod((x-w*.5,y0,z0-.092),(x+w*.5,y0,z0-.092),.021,SILVER)


def noren(m,p,body,letters,r):
    x,y,z=p
    m.rod((x-1.136,y,z),(x+1.136,y,z),.023,CEDAR)
    n=max(3,len(letters))
    width=1.896/n
    for j in range(n):
        a=x-.948+width*(j+.5)
        b=z-r.uniform(.273,.334)
        q=y-r.uniform(.004,.044)
        m.face([(a-width*.462,q,b),(a+width*.461,q,b+.012),(a+width*.47,y,z),(a-width*.471,y,z)],(body,BRUSH))
        if j<len(letters):
            print_at(m,(a,y-.047,z-.159),width*.81,.212,letters[j],HANA,body,'brush',mode='waves')
        for d in (-1,1):
            m.box((a+width*.32*d,y,z),(.061,.045,.08),body)


def house_name(w,lot,use,k):
    m=Mesh()
    r=rng('crest',lot.id)
    if use=='home':
        x=r.choice([-1.226,1.568])
        m.box((x,-D-.138,1.665),(.216,.084,.364),BLACKWOOD)
        print_at(m,(x,-D-.183,1.665),.189,.343,lot.group,BLACKWOOD[0],'e8d9be','brush',vert=True,mode='bare')
        m.box((-1.327,-D-.193,1.008),(.461,.222,.33),r.choice([TEAL,SEAL,'667883',BRONZE]))
        m.box((-1.327,-D-.304,1.077),(.317,.028,.041),DARK)
        m.box((-1.327,-D-.304,.966),(.188,.026,.048),CREAM)
        if k%3==0:
            lantern(m,(-1.191,-D-.359,2.115),.119,('ffe4b5',LIGHT))
        else:
            m.box((-1.196,-D-.219,2.121),(.228,.134,.302),IRON)
            m.box((-1.196,-D-.294,2.123),(.165,.062,.24),('ffeac4',LIGHT))
    else:
        kind=lot.use
        fg,bg,sub=FACADE.get(kind,r.choice([(HANA,'8e3830','風 待 町'),(HANA,TEAL,'創 業　昭 和 三 十 二 年'),(GOLD,'553d3a','風 待 商 店 街'),('2c414e','edd8ac','K A Z E M A C H I')]))
        style='sign' if use=='civic' else r.choice(['sign','brush','brush','round'])
        signwidth=min(6.94,max(3.14,len(lot.title)*.565+1.02))
        mode='rail' if kind=='convenience' else 'rule'
        y=-D-.222
        shape=k%4
        # Headland shops on the lower terrace face an ascending flight.
        # Keep projecting fixtures outboard of its 1.505 m half-width,
        # stone cheek and the walker's shoulder. Convert metres to kit X.
        flight=lot.id.startswith('west-') and lot.side>0
        outside=(1.505+.132+.185+.04)*(2*A/lot.width) if flight else 0.
        if use=='civic':
            m.box((0,-D-.155,2.736),(8.56,.317,.622),bg)
            print_at(m,(0,-D-.325,2.736),signwidth,.59,lot.title,fg,bg,style,sub,mode=mode,lit=True)
            if kind in ('clinic','vet','care','pharmacy','dental'):
                for a,b in ((.477,.143),(.143,.477)):
                    m.box((-3.64,-D-.359,2.738),(a,.074,b),('50b791',LIGHT))
            m.box((0,-D-.641,2.391),(3.85,1.271,.128),TEAL)
        else:
            # Overhead sign is above the fabric or projecting wooden hood.
            width=signwidth
            m.box((0,y,2.76),(width+.23,.19,.744),BLACKWOOD)
            print_at(m,(0,y-.101,2.76),width,.635,lot.title,fg,bg,style,sub,lit=True)
            if kind in ('cafe','market','grocer','flower','bakery','florist','ice','fruit','book','surf','record') or shape==0 and kind!='wind':
                # Striped side canopies clear the entrance and overhead lettering.
                inner=max(.882,outside)
                for side in (-1,1):
                    awning(m,4.198-inner,(side*(4.198+inner)*.5,-D-.212,2.579),bg,True)
            else:
                roof=(r.choice(ROOFS),SLATE)
                for side in (-1,1):
                    with m.at((side*2.61,-D-.085,2.44)):
                        m.slab([(-1.633,-.643,-.16),(1.633,-.643,-.16),(1.633,0,.0),(-1.633,0,.0)],.103,roof,BLACKWOOD)
                        for j in range(11):
                            m.rod(((j-5)*.297,-.68,-.165),((j-5)*.297,0,.012),.052,roof,6)
            if kind in FOOD or kind in ('bath','wind','hotel','fish','pottery','tavern'):
                letters={'ramen':'らーめん','bath':'ゆゆゆ','sushi':'御寿司','soba':'そば処','wind':'風鈴屋','hotel':'御宿凪','tea':'お茶処'}.get(kind,lot.title[-3:])
                noren(m,(0,-D-.292,2.421),bg,letters,r)
        if use!='civic' and k%3!=2 or kind=='wind':
            # Project perpendicular to façade, so the street-facing print reads walking either way.
            x=-3.683
            z=3.18
            m.box((x,-D-.72,z+.981),(.075,1.52,.087),BRONZE)
            m.box((x,-D-1.071,z),(.163,.63,1.816),bg)
            for s in (-1,1):
                with m.at((x+s*.086,-D-1.071,z),s*pi/2):
                    print_at(m,(0,0,0),.577,1.721,lot.title[:5],fg,bg,style,vert=True,lit=True)
        if kind=='barber':
            for j in range(12):
                m.post(-.944,-D-.314,.97+j*.075,.075,.091,[SEAL,HANA,'276ba4',HANA][j%4],8)
            for z in (.963,1.845):m.ell((-.944,-D-.314,z),(.114,.114,.08),SILVER,1)
        elif kind in ('ramen','tavern','sushi','tea','wind','hotel','soba','noodle'):
            # Hang beyond the projecting eave. The bottom metal cap is
            # 1.47 radii below the centre, and the stoop is above the street.
            radius=.157
            x,y=-max(1.346,outside+radius),-D-1.511
            z=SILL+2.09+radius*1.47
            m.beam((x,-D-.046,3.198),(x,y-.061,3.198),.058,.067,BLACKWOOD)
            m.post(x,y,z+1.37*radius,3.198-z-1.37*radius,.014,BRONZE)
            lantern(m,(x,y,z),radius,('f3653e',LIGHT),'酒' if kind=='tavern' else '風' if kind=='wind' else '味')
        if kind=='bath':
            m.post(3.12,3.06,.1,14.1,.566,('c8906d',BRICK),14,.378)
            for i in range(5):
                m.post(3.12,3.06,10.67+.671*i,.36,.462,CREAM if i%2 else RED,14)
        if kind=='fire':
            m.box((1.84,-D-.264,.976),(1.135,.27,1.962),SEAL)
            print_at(m,(1.84,-D-.412,1.42),.743,.347,'消火栓',HANA,SEAL,mode='bare')
    return m


def furnish_exterior(w,lot,use,k):
    r=rng('stoop',lot.id)
    scale=(lot.width/(A*2),lot.depth/(2*D),1.)
    h=lot.setback
    def pos(x,y,z=0.):
        return rotpt((x,y,z),lot.yaw,lot.front)
    def put(key,x,y,yaw=0,s=1.,layer='props'):
        w.place(key,pos(x,y),lot.yaw+yaw,s,layer,lot.id)
    w.put('address/'+lot.id,house_name(w,lot,use,k),'sign',lot.id,'signs',False,lot.p,lot.yaw,scale)
    door='wood' if use=='home' and k%2==0 else 'steel' if use=='home' else 'glass'
    w.place('door/'+door,pos(0,0,SILL),lot.yaw,scale,'doors',lot.id,'slide')
    if use=='home':
        side=r.choice((-1,1))
        if r.random()<.47 and h>1.39:
            put('prop/bike'+str(k%4),side*lot.width*.31,-.864,r.uniform(-.33,.33))
        else:
            # Low front garden, with a stone cap and a gap precisely at the threshold.
            if h>1.91 and r.random()<.77:
                put('garden/'+str(k%10),side*lot.width*.289,-h+.44,0,(lot.width/9.2,.94,r.uniform(.9,1.17)))
        for j in range(r.choice((2,3,3,4))):
            x=-side*(1.51+.556*j)
            if abs(x)>lot.width*.48:break
            put('pot/'+str(r.randrange(16)),x,-r.uniform(.613,1.01),r.uniform(0,pi),r.uniform(.77,1.16),'petals')
        if h>2.42 and r.random()<.57:
            for j in range(2):
                put('bush/'+str(r.randrange(16)),-side*(1.726+j*1.04),-h+.664,0,r.uniform(.84,1.17),'garden')
    else:
        kind=lot.use
        if lot.id=='west-316':
            w.light(pos(0,-.769,2.228),'ffbc73',49,.487)
            return scale
        if kind=='post': put('prop/mail',-lot.width*.321,-1.041)
        elif kind=='bike':
            for j in range(2):put('prop/bike'+str((k+j)%4),-lot.width*.286,-.587-j*.531,.185)
        elif kind in ('market','grocer','flower','florist','fruit','wind','book','record','stationery','pottery','hardware','tea','fish'):
            obj='plants' if kind in ('flower','florist','tea') else 'market' if kind in ('market','grocer','fruit','fish') else 'wind' if kind=='wind' else 'book'
            put('goods/'+obj,-lot.width*.286,-.812,0,min(lot.width/8.74,1.126))
        elif kind in FOOD:
            put('prop/menu',-1.609,-.948,.26)
            if lot.width>7.68:put('prop/bench',-lot.width*.359,-.661,0,.804)
        else:
            put('prop/poster',-lot.width*.243,-.976,.21)
        if kind in ('convenience','bath','laundry','repair','bike','garage','surf','market','sport','ice') or r.random()<.19:
            put('prop/drink'+str(k%4),lot.width*.278,-.886)
        else:
            for j in range(3):
                put('pot/'+str(r.randrange(16)),1.337+.583*j,-r.uniform(.65,1.062),r.uniform(0,tau),r.uniform(.73,1.047),'petals')
        w.light(pos(0,-1.103,2.573),'ffc183',41,.501)
    return scale


def prepare_fences(w):
    for i in range(10):
        m=Mesh()
        r=rng('garden',i)
        mat=r.choice([('9a978a',STONE),('9ca6a6',BRICK),('aba8a2',BRICK),('f2ead7',LIME)])
        m.box((0,0,.301),(2.78,.271,.602),mat,False)
        m.box((0,0,.62),(2.866,.334,.093),('d8cfb9',LIME))
        for s in (-1,1):
            m.box((s*1.29,0,.5),(.245,.362,1.),mat,False)
            m.box((s*1.29,0,1.042),(.324,.412,.088),PANEL)
        if i%2:
            for j in range(14):
                m.box(((j-6.5)*.164,0,.843),(.083,.064,.536),CEDAR)
            m.box((0,0,.992),(2.36,.073,.071),TIMBER)
        else:
            for j in range(4):
                bush(m,((j-1.5)*.638,.149,.448),.65,.791,r,flowers='ajisai' if i%4==0 else False,density=16)
        w.add('garden/'+str(i),m,'garden',6)

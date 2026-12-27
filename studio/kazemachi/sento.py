"""汐の湯 • shoes and milk below. Blue mosaic, a wall painting and sunlit steam above."""
from karada import *
from nokiba import irimoya, karahafu, bracket, lattice, asanoha, BLUE, TEAK
from sentaku import towels
from yunoya import ICE

TURQUOISE=('93c5bd',TILE)
AQUAMARINE=('4a8da3',TILE)
CLOUD='f3efcf'
LAGOON='76bcbd'
ANCHOR='234563'
PINE='1e574f'
BAMBOO='9abb83'
HONEY='f8ba36'
COBALT='2d5487'
TERRACOTTA=('a05240',BRICK)
MILK='ffedd3'
YUZU='fece44'
STONE_GREY=('869498',LIME)


def yu(b):
    m=b.sign
    for s in (-1,1):
        # Neon-edged enamel plaque, copper lamps, small belly of the roof.
        x=2.557*s
        m.rod((x,-D-.104,4.882),(x,-D-.263,4.882),.791,INDIGO,36)
        m.loop((x,-D-.268,4.882),.737,.031,BRASS,36,'y')
        print_at(m,(x,-D-.27,4.89),.972,1.025,'ゆ',ENAMEL,INDIGO,'brush',mode='bare',lit=True)
        brass_lamp(m,s*3.923,-D-.113,1.936,.163)
    karahafu(b.trim,m,(0,-D-1.411,2.781),6.516,1.438,COPPER_ROOF)
    for s in (-1,1):
        x=s*2.851
        b.trim.box((x,-D-1.19,1.528),(.185,.187,3.078),TEAK,False)
        bracket(b.trim,(x,-D-1.21,2.839),.153,OLD)
        b.trim.box((x,-D-1.19,.167),(.251,.257,.334),BLUESTONE,False)
        for j in range(3):m.box((x,-D-1.19,.337+.056*j),(.205,.209,.017),BRASS)
    plate(m,(0,-D-1.546,2.829),2.174,.662,b.name,'fbd894','502625',style='brush',edge=BRASS)
    noren(m,(0,-D-.844,2.364),COBALT,'汐の湯',b.random)
    for s in (-1,1):m.rod((s*1.039,-D-.851,2.361),(s*1.039,-D-.112,2.461),.029,OLD)
    for i in range(2):
        x=-1.161 if not i else 1.161
        plate(m,(x,-D-.249,1.588),.414,1.376,'日 帰 り' if i else '営 業 中',
              SAIL,COBALT if i else RUST,vert=True,style='brush',edge=HINOKI)


SAIL='f6edd5'


def chimney(b):
    x,y=-2.774,2.256
    z=b.top+1.209
    m,d=b.roof,b.ridge
    m.box((x,y,z+.211),(1.385,1.391,1.961),TERRACOTTA)
    d.box((x,y,z+1.134),(1.497,1.478,.148),COAL_TILE)
    m.post(x,y,z,8.856,.565,TERRACOTTA,20,.398)
    for j in range(8):
        h=1.357+j*1.012
        d.post(x,y,z+h,.069,.604-.021*h,GUN,18)
        for s in (-1,1):
            d.rod((x+s*.156,y-.344,z+h),(x+s*.156,y-.675,z+h),.017,GUN,6)
    for s in (-1,1):d.post(x+s*.169,y-.673,z+1.368,7.947,.014,GUN,7)
    for h in steps(1.421,9.218,.31):
        d.rod((x-.169,y-.682,z+h),(x+.169,y-.682,z+h),.012,GUN,6)
    d.post(x,y,z+8.76,.314,.492,GUN,24)
    d.post(x,y,z+9.061,.037,.318,'25222a',20)
    d.post(x,y,z+8.98,.046,.518,SILVER,24)
    plate(d,(x+.151,y-.711,z+5.483),.603,3.812,'汐 の 湯',ENAMEL,RUST,edge=GUN,style='brush',vert=True)


COAL_TILE=('4d4d63',SLATE)


def fuji(m):
    """Layered paint in shallow relief. Sky transitions into a cut-paper coast.
    Local X runs along the west wall, from the shower stalls to the corner."""
    r=rng('朝風呂')
    w=5.53
    m.box((0,.036,1.371),(w,.071,2.643),IVORY)
    # Keep the under-painting flush by drawing only one face per strip.
    for j in range(12):
        z=.54+j*.178
        palette=['ffd98b','ffdc9f','fcdcb5','fadfc8','f3dfcf','e5dfce','c5ddcf',
                 'acd5cf','91cccf','79c1d2','69b8ca','5eabc3']
        m.face([(-w/2,-.003,z),(w/2,-.003,z),(w/2,-.003,z+.179),(-w/2,-.003,z+.179)],palette[j])
    for k in range(3):
        m.rod((1.129,-.005,2.023),(1.129,-.011-k*.004,2.023),.318-.012*k,
              ['f7e2c3','fff8cd','ec7041'][k],36)
    for x,y,z,a in ((-.291,-.026,2.361,1.102),(-2.039,-.024,2.031,.662),(1.761,-.025,1.947,.862),
                    (1.897,-.027,2.359,.401),(.804,-.021,1.742,.497)):
        for j in range(4):
            m.ell((x+a*(j-1.5)*.282,y,z+.036*sin(j*2)),(.381*a,.009,.048+.021*cos(j*.96)),CLOUD,1)
    # Two faces of Fuji, ash folds and fractured snow line.
    m.face([(-2.71,-.037,.885),(-.276,-.037,.846),(-.263,-.037,2.153),(-.566,-.037,2.151),
            (-1.367,-.037,1.51)],'608ba9')
    m.face([(-.331,-.039,.849),(1.86,-.039,.893),(.608,-.039,1.532),(-.236,-.039,2.163)],'337695')
    for i in range(24):
        u=(i+.1)/24
        a=-.56+.349*u
        x=-2.34+4.021*u
        h=r.uniform(1.002,1.545)
        m.face([(x,-.043,h),(x+.059,-.043,h-.01),(a,-.043,2.139)],r.choice(('7eafce','447c9c','a8c8ce')))
    for i in range(16):
        u,v=i/16,(i+1)/16
        a=-1.107+1.521*u
        c=-1.107+1.521*v
        m.face([(a,-.046,1.749+.08*sin(3.718*i)),(c,-.046,1.749+.08*sin(3.718*(i+1))),
                (-.568+.361*v,-.046,2.163),(-.568+.361*u,-.046,2.163)],CLOUD if i<9 else 'c8e6e3')
    for i,(z,f,c) in enumerate(((1.371,1.461,'568b85'),(1.207,1.192,'2e7670'),(1.031,3.147,'245968'))):
        y=-.053-.008*i
        def height(x):
            return .997+(z-.997)*abs(x/2.78)+.119*sin(4.719*x+f)+.083*cos(2.368*x+f)+.036*sin(12*x+f)
        for a,b in pairs(steps(-w/2,w/2,.156)):
            m.face([(a,y,.61),(b,y,.61),(b,y,height(b)),(a,y,height(a))],c)
    m.box((0,-.087,.674),(w,.023,.421),'429ba8')
    for i in range(73):
        x=r.uniform(-2.484,2.484)
        z=.5+r.random()*.37
        m.box((x,-.102,z),(r.uniform(.086,.429),.004,.017),r.choice((LAGOON,'a3ddd6',CLOUD)))
    for x,z,s in ((.86,.688,.487),(.477,.774,.269),(-1.276,.717,.246)):
        m.face([(x-s*.384,-.113,z),(x+s*.012,-.113,z+.011),(x+s*.026,-.113,z+s*.799)],CLOUD)
        m.face([(x+.031,-.113,z+.016),(x+s*.363,-.113,z+.029),(x+.043,-.113,z+s*.621)],'fff6dd')
        m.box((x,-.116,z-.02),(s*.796,.006,.025),COBALT)
    for s in (-1,1):
        x=2.297*s
        for j in range(4):
            a=x+s*.087*j
            z1=.91+.121*j
            m.beam((a,-.117,.607),(a-s*.121,-.117,z1+.074),.028,.074,'315055')
            for k in range(6):
                u=a-.117*s+.167*sin(2.32*k)
                m.ell((u,-.129,z1+.117*cos(2.32*k)),(.173,.013,.083),PINE if k%2 else '418574',1)
    # White grout catches the light only close up.
    for x in steps(-w*.5,w*.5,.222):m.box((x,-.143,1.592),(.005,.004,2.162),CLOUD)
    for z in steps(.517,2.671,.222):m.box((0,-.144,z),(w,.003,.005),CLOUD)


def shower(m,x,tone):
    with m.at((x,0,0)):
        m.box((0,.081,1.214),(.966,.187,2.414),tone)
        m.box((0,-.016,1.165),(.622,.039,.922),STEEL_BLUE)
        m.box((0,-.044,1.165),(.576,.027,.87),'8daeb9')
        for j in range(2):
            m.beam((-.256+j*.108,-.064,1.352),(.028+j*.108,-.064,1.591),.005,.037,'bfd3d4')
        m.box((0,-.128,.686),(.966,.281,.062),SAIL)
        # Separate hot and cold buttons feed a central spout and hand shower.
        for s in (-1,1):
            m.rod((.13*s,.021,.514),(.13*s,-.165,.514),.043,SILVER,9)
            m.rod((.13*s,-.131,.514),(.13*s,-.187,.514),.039,COBALT if s>0 else RUST,9)
        m.line([(0,0,.531),(0,-.223,.531),(0,-.229,.474)],.024,SILVER,8)
        m.post(.371,-.113,.631,1.34,.014,SILVER,9)
        m.line([(.193,-.113,.504),(.279,-.308,.287),(.442,-.197,.332),(.366,-.149,1.733),
                (.377,-.307,1.88)],.013,GUN,7)
        m.rod((.377,-.291,1.883),(.377,-.339,1.836),.058,STEEL_BLUE,12,.075)
        for k,c in enumerate(('eda174','9ac1c2',SAIL)):
            u=-.309+.109*k
            m.post(u,-.112,.718,.154,.048,c,8)
            m.post(u,-.112,.869,.039,.023,SILVER)
        m.post(0,-.418,0,.157,.093,YUZU,16,.159)
        m.post(0,-.418,.156,.004,.138,'d39423',16)
        for s in (-1,1):
            m.box((s*.15,-.945,.14),(.039,.31,.275),YUZU)
        m.box((0,-.945,.281),(.366,.333,.061),YUZU)
        m.block((0,-.561,.164),(.377,1.118,.328))


STEEL_BLUE='657d89'


def water_room(b):
    z=SILL+LEVEL
    m=b.room
    r=b.random
    with m.at((0,0,z)):
        # Frost the lower windows and keep an air gap above each screen.
        for p,angle,w in [((0,4.45,0),0,8.363),((-4.132,-2.983,0),pi/2,2.749),
                          ((4.132,0,0),-pi/2,8.894),((0,-4.482,0),pi,8.226)]:
            with m.at(p,angle):
                m.box((0,0,.631),(w,.059,1.262),TURQUOISE)
                for i,c in enumerate((COBALT,HINOKI)):
                    m.box((0,0,1.104+.149*i),(w,.081,.048),c)
                count=max(2,round(w/1.412))
                for j in range(count):
                    lattice(m,w*((j+.5)/count-.5),.001,1.271,w/count,1.131,cols=5,rows=3,
                            frame=TEAK,pane=('b7e1db',SCREEN),kick=.084)
                m.box((0,0,2.466),(w,.146,.118),TEAK)
        for i in range(9):
            m.box((-3.944+i*.985,0,2.931),(.118,8.937,.124),HINOKI)
        for x in (-3.856,-.788,1.018):
            m.box((x,.023,2.728),(.14,8.849,.161),TEAK)
        m.box((-1.312,.041,2.991),(5.756,8.891,.045),HINOKI)
        with m.at((-4.018,1.261,0),pi/2):fuji(m)
        for s in (-1,1):
            m.box((-4.03,1.261+s*2.808,1.366),(.263,.122,2.737),COBALT)
        m.box((-4.011,1.261,2.768),(.427,5.756,.161),COBALT)
        m.box((-3.971,1.261,2.673),(.112,5.656,.017),('fcf6d6',LIGHT))
        with m.at((-1.864,-4.009,0),pi):
            for i in range(4):shower(m,(i-1.5)*.964,TURQUOISE if i%2 else WHITE_TILE)
            m.block((0,0,1.159),(3.868,.248,2.318))
        with m.at((2.091,-.54,0),-pi/2):
            for i in range(3):shower(m,(i-1)*.964,WHITE_TILE)
            m.block((0,0,1.159),(2.903,.248,2.318))
        for y in (-2.305,1.471):
            m.box((-1.295,y,2.661),(5.239,.147,.092),WASHI)
            m.box((-1.295,y,2.596),(5.116,.076,.041),('fff8d8',LIGHT))
        # Raised soaking pool with a recessed floor and cypress coping.
        u,v=-2.478,1.44
        dx,dy=1.292,2.322
        m.box((u,v,.131),(dx*2,dy*2,.262),AQUAMARINE,False)
        for i in range(2):
            for s in (-1,1):
                x=u+s*(dx+.069)*(1-i)
                y=v+s*(dy+.071)*i
                w,h=(.144,2*dy+.277) if i==0 else (2*dx,.149)
                m.box((x,y,.283),(w,h,.566),TURQUOISE,False)
                m.box((x,y,.599),(w+.019,h+.015,.081),HINOKI)
        m.box((u+dx-.231,v,.323),(.463,2*dy,.134),WHITE_TILE)
        for j in range(4):
            m.box((u+dx+.04,v-1.721+j*1.154,.483),(.218,.974,.053),COBALT)
        for a,c in pairs(steps(u-dx,u+dx-.457,.225)):
            for d,e in pairs(steps(v-dy,v+dy,.224)):
                m.box(((a+c)*.5,(d+e)*.5,.268),(c-a-.006,e-d-.006,.012),
                      (r.choice(('2c8293','63b6c1','4496a3','b5dace','5f909e')),LIME))
        # Two timber spouts at the quiet end.
        for x in (u-.616,u+.283):
            m.box((x,v+dy+.071,.771),(.213,.273,.463),TEAK)
            m.box((x,v+dy-.079,.984),(.224,.558,.105),HINOKI)
            for j in range(4):
                m.rod((x-.061+.037*j,v+dy-.338,.956),(x-.061+.037*j,v+dy-.416,.517),.018,
                      ('a0ceda',CRYSTAL),7,.012)
            for j in range(2):
                m.loop((x,v+dy-.422,.526),.079+.086*j,.006,('c3ede4',FOAM),18)
        for j in range(7):
            a=r.uniform(u-dx+.251,u+dx-.282);c=r.uniform(v-dy+.237,v+dy-.947)
            m.ell((a,c,.538),(.061,.067,.066),YUZU,2)
            m.ell((a+.026,c,.598),(.036,.018,.011),PINE,1)
    p=b.point(u,v,z+.518)
    water=Mesh()
    water.face([(-dx,-dy,0),(dx,-dy,0),(dx,dy,0),(-dx,dy,0)],ICE)
    b.w.put('sento/pool-surface',water,'furniture',b.zone,'civic',False,p,b.yaw,b.scale)
    b.raw.setdefault('sento',[]).append([*rnd(p),round(2*dy*b.scale[1],4),round(2*dx*b.scale[0],4),b.yaw])
    b.light((-3.168,1.286,z+2.519),72)
    b.visit('看浴场壁画','汐之汤的富士山',[(3.35,-3.39),(3.35,3.018,1),(0,3.018,1),(0,.616,1)],
            (-3.928,1.261,z+1.251),deck=1)
    b.view('yubune','汐の湯 · 柚子風呂',(.075,.446,z),(-3.943,1.227,z+1.137))


def cooler(m,p):
    x,y,z=p
    with m.at(p):
        m.box((0,.27,1.011),(1.418,.051,2.022),SILVER)
        m.box((0,0,.152),(1.418,.619,.304),CERAMIC)
        for s in (-1,1):m.box((s*.687,0,.974),(.051,.62,1.935),CERAMIC)
        m.box((0,0,1.938),(1.422,.643,.271),CERAMIC)
        print_at(m,(0,-.324,1.93),1.293,.206,'びん牛乳',COBALT,ENAMEL,mode='bare',lit=True)
        for j in range(4):
            h=.351+.366*j
            m.box((0,0,h-.023),(1.333,.591,.046),SILVER)
            for k in range(7):
                u=(k-3)*.174
                c='d5af83' if j==1 else SAIL
                m.post(u,-.149,h,.178,.056,c,9)
                m.post(u,-.149,h+.176,.069,.056,c,9,.031)
                m.post(u,-.149,h+.24,.026,.038,RUST if j%2 else COBALT,9)
                m.post(u,-.149,h+.062,.047,.057,RUST if j%2 else COBALT,9)
        m.block((0,0,.998),(1.424,.65,1.996))


def build(b):
    b.skeleton(IVORY,IVORY,OLD,tile=HINOKI,floor=WHITE_TILE)
    for i in range(2):
        b.front(i,IVORY,OLD,[(s*2.476,2.392,1.691 if i else .833,2.441,4)
                               for s in ((-1,0,1) if i else (-1,1))],skirt=COAL_TILE)
        for s in (-1,1):
            lattice(b.trim,s*2.476,-D-.161,SILL+i*LEVEL+(1.691 if i else .833),2.395,.751 if i else 1.608,
                    cols=10,rows=4,pane=None,kick=.093)
            for k in (1.091,3.981):
                b.trim.box((s*k,-D-.086,b.top/2),(.187,.267,b.top),OLD)
            if not i:asanoha(b.trim,s*2.476,-D-.129,SILL+2.656,2.384,.28)
    b.door(TEAK,bars=4,panel=.527)
    irimoya(b.roof,b.ridge,9.631,10.584,b.top+.096,2.286,1.826,BLUE)
    yu(b)
    chimney(b)
    counter(b,'番　台',COBALT,wood=TEAK)
    m=b.room
    with m.at((0,0,SILL)):
        with m.at((1.927,-4.165,0),pi):
            m.box((0,0,.873),(.876,.468,1.746),DOVE,False)
            plate(m,(0,-.249,1.547),.778,.227,'入 浴 券',INDIGO,ENAMEL,edge=FLINT,lit=True)
            for j,age in enumerate(('大人','中人','小人','貸切')):
                h=1.269-.149*j
                plate(m,(-.118,-.257,h),.442,.128,age,INDIGO,SAIL,edge=SILVER,depth=.026)
                m.rod((.244,-.221,h),(.244,-.282,h),.059,JADE if j<3 else RUST,12)
            m.box((0,-.241,.551),(.619,.068,.169),GUN)
            m.box((0,-.291,.493),(.627,.166,.033),SILVER)
        with m.at((-3.743,-1.964,0),pi/2):cabinets(m,3.056,0,0,0,OAK,6,7)
        with m.at((2.022,-1.633,0),-pi/2):cooler(m,(0,0,0))
        with m.at((2.08,.541,0),-pi/2):cabinets(m,2.391,0,0,0,TEAK,4,6)
        for j in range(2):
            x=-2.72+j*.918
            chair(m,(x,-3.718,0),pi,TEAK)
        table(m,(-1.873,-1.603,0),1.619,.829,.706,TEAK)
        for j in range(3):towels(m,-2.378+j*.507,-1.618,.709,b.random)
        cabinets(m,2.667,-2.462,4.226,0,TEAK,4,5)
        b.clock((.76,4.382,2.135),.393,OLD)
    water_room(b)

"""風待町役場 ・ a painted timber municipal hall with a working public clock."""
from service_frame import *

PALE=('acdaca',BOARD)
BOTTLE='296258'
MILK=('fff2cf',BOARD)
AUBURN='a44c38'


def drum(b):
    m,d,H=b.roof,b.ridge,b.top
    # Roof silhouette survives the full-city LOD switch.
    gabled(m,d,A,D,H+.203,2.396,COPPER_ROOF,IVORY,BOTTLE,hip=3.626,over=.514,clay=False)
    for s in (-1,1):
        with m.at((s*2.772,-3.807,H+.474)),d.at((s*2.772,-3.807,H+.474)):
            m.box((0,0,.447),(1.096,1.334,1.19),MILK)
            gabled(m,d,.571,.691,1.063,.527,OXIDE,MILK,BOTTLE,over=.109,clay=False)
            d.box((0,-.671,.598),(.712,.106,.69),BOTTLE)
            for j in range(6):
                d.box((0,-.749,.329+j*.107),(.722,.129,.042),PALE)
    y=-3.269
    # Corner pilasters carry a four-sided lantern underneath the metal cap.
    with m.at((0,y,H)),d.at((0,y,H)):
        m.box((0,0,2.048),(2.354,2.491,4.095),PALE)
        for z,t,col in [(.32,.167,BOTTLE),(1.569,.218,MILK),(1.746,.086,BOTTLE),
                        (3.66,.156,MILK),(3.89,.078,BOTTLE),(4.049,.216,MILK)]:
            m.box((0,0,z),(2.589,2.721,t),col)
        for s in (-1,1):
            for t in (-1,1):
                p=(1.108*s,1.186*t,2.176)
                m.box(p,(.207,.209,3.434),MILK)
                d.box((p[0],p[1],3.589),(.336,.331,.155),IVORY)
        for i in range(4):
            with d.at(yaw=i*pi/2):
                v=-1.25 if not i%2 else -1.183
                if i:
                    d.box((0,v,2.686),(1.56,.114,1.231),BOTTLE)
                    for j in range(8):
                        d.box((0,v-.064,2.201+j*.149),(1.533,.123,.071),MILK)
                for x in (-.672,-.336,0,.336,.672):
                    d.box((x,v,.961),(.252,.045,.741),('fff0bd',SCREEN))
                    d.box((x,v-.03,.977),(.292,.073,.027),BOTTLE)
        # Bell-shaped sheet copper seams and ridge flashing.
        rings=[(1.637,4.13),(1.246,4.44),(.764,5.234),(.606,5.891),(.524,6.078)]
        for i in range(4):
            with m.at(yaw=i*pi/2),d.at(yaw=i*pi/2):
                for (u,a),(v,c) in pairs(rings):
                    m.face([(-u,-u,a),(u,-u,a),(v,-v,c),(-v,-v,c)],OXIDE)
                    for x in steps(-1,.982,.254):
                        d.rod((x*u,-u,a),(x*v,-v,c),.021 if x>-1 else .059,JADE,6)
                d.box((0,-1.607,4.103),(3.303,.117,.111),BOTTLE)
        m.box((0,0,6.122),(1.119,1.111,.155),JADE)
        m.post(0,0,6.151,.597,.569,OXIDE,8,.066)
        m.post(0,0,6.619,1.125,.045,BRASS,9)
        d.ell((0,0,6.855),(.132,.132,.178),BRASS,2)
        d.rod((-.509,0,7.37),(.53,0,7.37),.029,BRASS,7)
        d.face([(.328,0,7.201),(.626,0,7.37),(.328,0,7.552)],BRASS)
        d.face([(-.574,0,7.198),(-.257,0,7.266),(-.257,0,7.462),(-.574,0,7.541)],BRASS)
        d.ell((0,0,7.746),(.077,.077,.084),BRASS,2)
    b.clock((0,y-1.254,H+2.688),.87,BOTTLE)


def portico(b):
    m=b.trim
    for s in (-1,1):
        x=s*1.42
        m.box((x,-D-.746,1.608),(.599,.73,2.967),ALABASTER,False)
        m.box((x,-D-.752,.239),(.723,.946,.473),GRANITE,False)
        m.box((x,-D-.743,.559),(.712,.893,.145),MILK)
        m.box((x,-D-.772,2.512),(.701,.923,.22),MILK)
        brass_lamp(m,x,-D-1.164,1.985,.136)
        for u in (-.115,0,.115):m.box((x+u,-D-1.124,1.301),(.053,.055,1.163),MILK)
        m.beam((x,-D-1.221,2.514),(.865*s,-D-1.221,2.916),.117,.173,ALABASTER)
    m.box((0,-D-.657,2.893),(3.914,1.446,.404),ALABASTER)
    m.box((0,-D-.679,3.143),(4.063,1.551,.119),BOTTLE)
    cornice(m,0,-D-1.298,3.029,3.996,MILK,ALABASTER,.694)
    plate(b.sign,(0,-D-1.496,2.866),2.382,.361,b.name,GOLD,'243c41',style='brush',depth=.187)
    for side in (-1,1):
        with m.at((side*1.856,-D-.671,3.224),side*pi/2):
            # Turn the railing across each return.
            m.box((0,0,.461),(1.312,.089,.082),BOTTLE)
            for x in steps(-.589,.59,.16):m.post(x,0,0,.458,.019,BOTTLE)
        m.box((side*1.815,-D-1.327,3.638),(.179,.187,.865),MILK)
        m.ell((side*1.815,-D-1.327,4.144),(.119,.12,.134),BRASS,2)
    for x in steps(-1.765,1.765,.227):
        m.post(x,-D-1.326,3.254,.746,.026,MILK,8)
        m.post(x,-D-1.326,3.379,.399,.069,MILK,8,.035)
    m.box((0,-D-1.325,4.037),(3.735,.188,.105),BOTTLE)
    m.box((0,-D-1.325,3.352),(3.735,.188,.106),MILK)
    b.light((0,-D-.633,2.222),88)


def table_map(b):
    """Street and house positions on the model are driven by the playable plan."""
    from headland import cape
    from plan import road,warp,MAIN,V
    m=b.room
    r=b.random
    X,Y,_=b.scale
    # 1 to 427. Rotate so north points toward the left-hand window.
    with m.at((-2.531,-2.078,SILL)):
        table(m,(0,0,0),2.034,3.126,.711,ROSEWOOD,.178)
        W,L=.94,1.495
        m.box((0,0,.734),(W*2,L*2,.056),'528c9d')
        for s in (-1,1):
            m.box((W*s,0,.756),(.042,L*2+.064,.089),BRASS)
            m.box((0,L*s,.756),(2*W,.049,.089),BRASS)
        def scale(x,y,h=.783):return ((148-y)/(427*X),(x+94)/(427*Y),h)
        for u,v in pairs(steps(-411,417,15.)):
            m.face([scale(*warp(u,-11)),scale(*warp(v,-11)),scale(*warp(v,459)),scale(*warp(u,459))],'b2c58c')
        for i in range(10):
            for u,v in pairs(steps(-412,415,17.)):
                a=8.1 if not i else 5.4
                m.face([scale(*road(i,k,t)[:2],.786) for k,t in [(u,-a),(v,-a),(v,a),(u,a)]],CREAM)
        for u in MAIN:
            for v,t in pairs(steps(-1,422,24)):
                m.face([scale(*warp(j,k),.787) for j,k in [(u-3,v),(u+3,v),(u+3,t),(u-3,t)]],PARCHMENT)
        for a,c in pairs(steps(0,cape().L,14.)):
            p=scale(*cape().pos(a)[:2]);q=scale(*cape().pos(c)[:2])
            m.beam(p,q,.127,.007,'99b586')
            m.beam(vadd(p,(0,0,.004)),vadd(q,(0,0,.004)),.014,.004,CREAM)
        for a,c in pairs(steps(0,442,22.)):
            m.beam(scale(*warp(50,a),.791),scale(*warp(50,c),.791),.032,.004,'4484a2')
        for h in b.raw['houses']:
            x,y,_=h['origin']
            sx,sy=h['dims']
            c=r.choice(('9b7354','697684','8f979b','748e8c')) if h['use']=='home' else 'c7683d'
            with m.at(scale(x,y,.787),pi/2+h['yaw']):
                z=.014+h['levels']*.0052
                m.box((0,0,z/2),(sx/479,sy/479,z),'fff3ce',top=c,bottom=False)
                if h['id']==b.zone:
                    m.post(0,0,z,.155,.003,GUN,6)
                    m.ell((0,0,z+.16),(.021,.019,.021),'d74439',2)
        for p in b.raw['precincts']:
            x,y,_=p['center']
            if x< -655 or y< -170 or y>494:continue
            with m.at(scale(x,y,.785),pi/2+p['yaw']):
                m.box((0,0,.016),(.044,.05,.032),ALABASTER,top=JADE,bottom=False)
        for j in range(3):
            m.box((.456+j*.029,-.459+j*.026,.808),(.08,.013,.026),CREAM,top=RUST)
        for j in range(7):
            x,y,z=scale(-175+j*12,-19,.785)
            m.box((x,y,z),(.175+j*.006,.008,.008),PARCHMENT)
        for u in steps(-490,362,132.):
            x,y,z=scale(u,-156+34*cos(u),.785)
            m.ell((x,y,z),(.019,.041,.017),ENAMEL,1)
            m.face([(x,y-.021,z+.018),(x,y+.013,z+.076),(x,y+.012,z+.015)],RUST)
        with m.at((1.031,0,.631),pi*.5):
            plate(m,(0,0,0),1.194,.115,'風 待 町   ・   1 / 427',INDIGO,ENAMEL)


def council(b):
    m=b.room
    with m.at((0,0,SILL+LEVEL*2)):
        mat=('426258',BRUSH)
        print_at(m,(-1.44,4.548,1.886),2.375,.552,'議 場',GOLD,INDIGO,'brush')
        m.box((-1.469,3.83,.506),(2.314,.768,1.012),ROSEWOOD,False,top=HINOKI)
        for i in range(3):
            y=-2.158+1.619*i
            for j,x in enumerate((-3.371,-1.55,1.376)):
                table(m,(x,y,0),1.296,.514,.735,OAK)
                chair(m,(x,y-.63,0),pi,c=mat)
                paper(m,(x,y,.738),a=-.098,lines=6)
                plate(m,(x+.378,y-.247,.818),.258,.073,str(i*3+j+1),PARCHMENT,GUN)
                m.post(x-.398,y,.741,.054,.047,GUN)
                m.rod((x-.397,y,.771),(x-.372,y-.193,1.008),.012,GUN)
                m.ell((x-.372,y-.194,1.012),(.034,.044,.036),GUN,1)


def streetside(b):
    from plan import road,steps,HALF,yaw_at,V
    # Move the cherry to the east end of the civic frontage to keep a
    # corridor to the clock. Replant its original stone box with hydrangeas.
    u=steps(-405,405,15.82)[24]
    offset=-HALF[3]+.586
    t=u-2.746
    p=road(3,u,offset,.054)
    q=road(3,t,offset,.054)
    delta=vsub(q,p)
    for item in b.raw['instances']:
        if item[0].startswith('tree/sakura') and hypot(item[1]-p[0],item[2]-p[1])<.002:
            item[1:4]=rnd(q)
            item[5]=item[6]=.732
        if item[0].startswith('petal/') and hypot(item[1]-p[0],item[2]-p[1])<2.85:
            item[1:4]=rnd(vadd(item[1:4],delta))
    patch=Mesh()
    with patch.at(q,yaw_at(t,V[3])):
        patch.box((0,0,.074),(1.578,.749,.148),GRANITE,True,top=('765d43',DIRT),bottom=False)
        for x in (-.624,.645):
            bush(patch,(x,0,.154),.322,.297,b.random,flowers='ajisai')
    with patch.at(p,yaw_at(u,V[3])):
        for j in (-1,0,1):bush(patch,(j*.514,0,.151),.567,.393,b.random,flowers='ajisai')
    b.w.put('yakuba/forecourt',patch,'garden','','civic',5)
    b.view('yakuba','本町 · 時計のある役場',(-2.952,-16.4,.062),(0,-D,6.421))


def build(b):
    streetside(b)
    b.door(BOTTLE,bars=4)
    b.skeleton(ALABASTER,PALE,MILK,tile=('ecdcbc',TILE),floor=OAK)
    b.front(0,ALABASTER,BOTTLE,[(s*2.947,1.727,.588,2.421,3) for s in (-1,1)],arch=.498,panels=True,skirt=GRANITE)
    for j in (1,2):
        b.front(j,PALE,MILK,[(i*1.598,1.051,.561,2.381,2) for i in (-2,-1,0,1,2)],
                arch=.365,panels=True,skirt=BOTTLE)
    m=b.trim
    for s in (-1,1):
        flower_box(m,s*2.952,-D-.292,.455,1.952,BOTTLE)
        for z in steps(.118,2.639,.274):
            m.box((4.108*s,-D-.122,z),(.504,.16,.207),IVORY)
        x=s*4.063
        m.box((x,-D-.139,6.15),(.231,.18,6.023),MILK)
        for j in (1,2):
            for k in (1,2):
                x=1.598*k*s
                for t in (-1,1):
                    m.box((x+t*.685,-D-.134,.127+LEVEL*j+1.293),(.207,.129,1.681),BOTTLE)
                    for a in range(9):m.box((x+t*.685,-D-.218,.671+j*LEVEL+.194*a),(.207,.047,.043),JADE)
                if j==1:flower_box(m,x,-D-.293,3.609,1.207,JADE)
    for j in (1,2,3):
        cornice(m,0,-D-.074,j*LEVEL+.049,8.876,MILK,BOTTLE,.883 if j<3 else 1.26)
    # A pair of low notices on the blank face of the stair shaft.
    with b.room.at((2.45,0,SILL),-pi/2):
        b.room.box((0,0,1.63),(3.49,.057,1.133),OAK)
        b.room.box((0,-.05,1.63),(3.351,.075,1.01),BOTTLE)
        for i,title in enumerate(('海の市','風待町','七夕')):
            print_at(b.room,(-.863+i*.86,-.094,1.628),.599,.865,title,INDIGO,
                     ('fff2cf','efdfc6','b7dad5')[i],'brush',mode='poster')
    portico(b)
    drum(b)
    counter(b,'町 民 課　・　住 民 窓 口',BOTTLE,wood=ROSEWOOD,pattern=1)
    lounge(b.room,('548579',BRUSH),z=SILL)
    cabinets(b.room,2.99,-2.328,4.166,SILL,BOTTLE)
    office(b,1,archives=True)
    table_map(b)
    council(b)
    b.visit('看沙盘','町役场全城沙盘',[(0,-2.212),(-.952,-2.211)],(-2.443,-2.071,.943))
    b.view('mokei','風待町役場 · 町の模型',(-1.117,-2.891,SILL),(-2.649,-1.943,.937))

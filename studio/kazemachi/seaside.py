"""Facing the water. Local railway, auction hall, boatbuilders' yard, beach house."""
from precinct import *

TILES=('b24938',SLATE)
HEMLOCK=('614439',PLANK)


def cupola(m,x,y,z,r,c=JASPER):
    # Folded copper cap with bead, lightning rod and weather vane.
    for h,rad,h2,rad2 in ((0,1.13,.086,1.115),(.086,1.115,.173,.862),(.173,.862,.573,.612),
                            (.573,.612,.87,.349),(.87,.349,.986,.055)):
        m.post(x,y,z+r*h,r*(h2-h),r*rad,c,16,r*rad2)
    m.post(x,y,z+.957*r,r*.68,r*.022,BRASS)
    m.ell((x,y,z+1.105*r),(r*.088,)*3,BRASS)
    m.rod((x-.48*r,y,z+1.4*r),(x+.55*r,y,z+1.4*r),r*.013,DARK)
    m.face([(x-.55*r,y,z+1.4*r),(x-.31*r,y,z+1.49*r),(x-.31*r,y,z+1.32*r)],BRASS)
    m.face([(x+.28*r,y,z+1.4*r),(x+.51*r,y,z+1.552*r),(x+.44*r,y,z+1.4*r),(x+.51*r,y,z+1.245*r)],BRASS)


def tower(t,x,y,z,r,base,top,trim=TEAL):
    m=t.m; d=t.d
    with m.at((x,y,z)),d.at((x,y,z)):
        m.box((0,0,r*1.173),(r*2,r*2,r*2.345),base)
        for i in range(4):
            with m.at((0,0,0),i*pi/2),d.at((0,0,0),i*pi/2):
                for s in (-1,1):
                    m.box((s*r*.922,-r,1.123*r),(.112*r,.124*r,r*2.28),trim)
                    m.box((s*r*.922,-r,2.194*r),(.194*r,.262*r,.136*r),ENAMEL)
                clockface(d,0,-r-.037,r*1.249,r*.673,trim,clock=(t.w,t.o,t.a,t.id))
                for a in (-.67,-.34,0,.34,.67):
                    d.box((a*r,-r,2.155*r),(.118*r,.213*r,.204*r),trim)
        for h,tone in ((.1,trim),(.328,ENAMEL),(2.252,ENAMEL),(2.371,trim)):
            m.box((0,0,h*r),(r*2.207,r*2.207,.119*r),tone)
        # Octagonal belfry, glazed louvres.
        m.post(0,0,r*2.433,.79*r,.843*r,top,8)
        for j in range(8):
            with d.at((0,0,0),j*pi/4+pi/8):
                d.box((0,-r*.796,r*2.85),(.398*r,.057*r,.503*r),IRON)
                for q in range(5):
                    d.box((0,-r*.837,r*(2.67+q*.091)),(.43*r,r*.065,r*.033),trim)
                d.box((r*.29,-r*.766,r*2.835),(.076*r,.128*r,.79*r),CREAM)
        cupola(m,0,0,3.183*r,r*.979,trim)


def station(t):
    m,d,r=t.m,t.d,t.r
    # The station is on the inland side. A raised crossing leads to a sea-side
    # island platform so the tram lines need not cut through the booking hall.
    cx=-3.95; y=3.46
    H=pavilion(t,cx,y,32.92,11.78,1,5.428,('fff0d6',BOARD),HEMLOCK,TILES,True,bay=3.8,rise=3.209)
    front=y-5.89
    with m.at((cx,front,0)),d.at((cx,front,0)):
        tower(t,0,3.116,H+.586,2.436,('ffefce',BOARD),JASPER,'3c736c')
        for s in (-1,1):
            gallery(m,s*10.53,0,.002,12.56,2.442,3.288,HEMLOCK,('477075',METAL))
            m.box((s*4.118,-.132,2.638),(.312,.403,5.243),HEMLOCK,False)
            m.box((s*4.118,-2.86,1.774),(.386,.377,3.561),HEMLOCK,False)
            m.box((s*4.118,-2.86,.481),(.69,.617,.963),CLINKER)
            for k in range(3):
                d.box((s*4.118,-2.86,3.121+k*.161),(.466+k*.199,.463+k*.126,.14),HEMLOCK)
            m.beam((s*4.118,-2.86,2.946),(s*3.079,-2.86,3.811),.21,.17,HEMLOCK)
            d.post(s*3.556,-2.859,2.789,.754,.027,BRASS)
            lantern(d,(s*3.556,-2.859,2.594),.289,('ffd194',LIGHT))
            t.light(cx+s*3.556,front-2.87,2.351,'ffb657',93)
            t.place('prop/bench',cx+s*9.36,front-1.08,.005,0,1.29)
        gabled(m,d,4.379,2.814,3.985,2.748,TILES,('f9e9c9',BOARD),HEMLOCK,0,.431,False)
        m.box((0,-2.887,3.881),(8.778,.29,.262),HEMLOCK)
        arch(d,0,-2.912,4.576,1.34,1.261,HEMLOCK,('ffcf8b',SCREEN))
        for s in (-1,1):m.box((s*2.492,-2.89,4.567),(.194,.198,1.219),HEMLOCK)
        m.box((0,-3.001,3.831),(5.311,.248,1.094),HEMLOCK)
        print_at(d,(0,-3.136,3.831),5.126,.936,'風 待 町 駅','302f31','fff2d3','brush',sub='K A Z E M A C H I',lit=True)
        for s in (-1,1):
            xx=s*2.39
            m.box((xx,0,.642),(2.055,.352,1.258),HEMLOCK,False)
            m.box((xx,-.061,1.279),(2.263,.82,.148),CEDAR)
            print_at(d,(xx,-.193,2.632),1.825,.344,'出 札 口' if s<0 else '案 内 所',ENAMEL,TEAL,'sign')
            d.box((xx,.332,1.56),(.519,.214,.425),PANEL)
            d.box((xx,.222,1.56),(.473,.021,.37),DEEP)
            lightwell(d,xx,0,1.744,1.949,.65,HEMLOCK,3)
            for j in range(4):
                d.post(xx-.748+j*.481,-.098,1.348,.421,.017,BRASS)
        for xx in (-6.548,6.547):
            m.box((xx,-.367,1.814),(1.556,.141,1.897),HEMLOCK)
            print_at(d,(xx,-.442,1.813),1.434,1.741,'時 刻 表' if xx<0 else '海の音楽会',INDIGO,CREAM,
                     'sign',sub='風待町  •  18 : 00',mode='schedule' if xx<0 else 'poster',lit=True)
        for s in (-1,1):
            for k in range(3):
                x=(5.75+k*4.12)*s
                with d.at((x,4.051,.137),pi/2):
                    bench(d,0,0,0,3.038)
                    bench(d,0,-.864,0,3.038,False)
                d.post(x,4.051,3.605,1.982,.02,BRONZE)
                d.post(x,4.051,3.506,.217,.4,TEAL,9,.161)
                d.ell((x,4.051,3.464),(.198,.198,.18),LANTERN)
            for j in range(3):
                xx=(3.721+j*.594)*s
                d.box((xx,11.277,1.189),(.562,.592,2.095),('759b98',METAL),False)
                for k in range(4):
                    d.box((xx,10.98,.423+.504*k),(.529,.039,.463),CREAM)
                    d.box((xx-.16,10.957,.456+.504*k),(.102,.031,.128),PANEL)
        for xx in (-2.48,-1.451,1.451,2.48):
            d.box((xx,7.526,.671),(.242,1.244,1.054),TEAL,False,top=SILVER)
            d.box((xx,7.185,1.218),(.171,.235,.039),INDIGO)
    for i,(x,y) in enumerate(((-24,-4),(-18,-8),(15.2,-6.42),(23,1.64),(28.7,8.01))):
        t.plant(x,y,'somei' if i%2 else 'keyaki',1.123,True)
        for k in range(3):t.bush(x+sin(k*2)*1.119,y+cos(k*2)*.97,1.13)
    bicycle_row(t,-24,1.2,8)
    bicycle_row(t,16.5,6.62,7)
    t.place('prop/mail',cx+7.63,-5.43)
    t.place('prop/drink0',cx-12.79,-3.12)
    t.place('prop/drink2',cx-14.08,-3.12)
    t.place('prop/lamp',-17.026,-7.922)
    t.place('prop/lamp',6.114,-8.962)
    t.border(('keyaki','somei','lemon'),8)
    t.person(cx+2.38,front+.681,0,'station',.122)
    t.person(cx+2.47,front-.879,3.01,'artist')
    t.person(cx-9.31,front-1.111,0,'traveller',.452,'seated')
    t.person(cx-.994,2.37,-.32,'traveller',.125)
    t.view('station','風待町駅 · 駅前広場',(-8.75,-10.21,.084),(-2.,-.4,4.48))
    platform(t.w)


def platform(w):
    m=Mesh()
    z=Z[0]
    for stop,no,title,west,east in ((-251,'01','朝市前','西岬','風待町'),(-66,'02','風待町','朝市前','東浜'),(129,'03','東浜','風待町','白砂'),(330,'04','白砂','東浜','青葉')):
        h=.159
        rail_strip(m,stop-11,stop+11,-4.589,-1.358,h,('bdb7ad',TILE),.17,True)
        rail_strip(m,stop-11,stop+11,-1.698,-1.446,h+.01,('ecbb50',TILE))
        for a,b in pairs(steps(stop-9,stop+9,4.5)):
            x=(a+b)/2
            with m.at(track_point(x,-3.817,h),yaw_at(x,TRACK)):
                length=dist(road(0,a,-8.998),road(0,b,-8.998))
                m.box((0,0,1.419),(.126,.126,2.85),TEAL,False)
                for side in (-1,1):
                    m.beam((0,0,2.043),(0,side*1.193,2.793),.117,.109,TEAL)
                m.box((0,.1,2.843),(.166,3.562,.127),CREAM)
                m.box((0,0,2.981),(length+.101,3.887,.184),JASPER)
                m.box((0,.741,2.803),(length*.59,.16,.089),('fff0cb',LIGHT))
            w.light(road(0,x,-8.447,h+2.532),'ffdaa0',78)
        for x in (stop+3.9,stop-4.103):
            w.place('prop/bench',track_point(x,-3.163,h),yaw_at(x,TRACK)+pi,1,'street')
        with m.at(track_point(stop,-4.034,h),yaw_at(stop,TRACK)):
            for x in (-1.313,1.313):m.post(x,0,0,2.511,.056,TEAL)
            m.box((0,0,1.846),(3.04,.161,1.021),TEAL)
            for a in (0,pi):
                with m.at((0,0,0),a):
                    print_at(m,(0,-.086,1.845),2.932,.93,no+'   '+title,DEEP,'fff7e6','sign',
                             sub=west+'    ←          →    '+east,mode='rail',lit=True)
        # Lamps at the foot crossing, with striped diagonal warning blades.
        cross=stop+12.19
        for u in steps(cross-1.26,cross+1.26,.57):
            ribbon(m,u-.14,u+.14,-1.851,4.717,z+.031,MARKS)
        for side in (-1,1):
            with m.at(track_point(cross+1.728*side,side*1.954),yaw_at(cross,TRACK)):
                m.post(0,0,0,3.126,.067,DARK)
                for b in range(6):m.post(0,0,.17+b*.321,.173,.071,'f0ae36')
                for s in (-1,1):
                    for j in range(7):
                        a=(j-3.5)*.146
                        m.beam((s*a,.057*s,3.08+a),(s*(a+.146),.057*s,3.226+a),.092,.144,'ffbd31' if j%2==0 else DARK)
                    m.rod((s*.177,-.16,2.426),(s*.177,.16,2.426),.134,DARK,12)
                    m.rod((s*.177,-.17,2.426),(s*.177,.17,2.426),.096,('f54331',LIGHT) if s<0 else '6d4147',12)
    w.put('tram/platforms',m,'landmark',bundle='public',ao=5)


def fish_crates(w):
    for j in range(4):
        m=Mesh(); r=rng('fish',j)
        tint=('f5e9c9','487e9a','ebac54','81b1bc')[j]
        m.box((0,0,.071),(.836,.597,.128),tint,top='d2e4e6')
        for s in (-1,1):
            m.box((s*.413,0,.139),(.036,.614,.28),tint)
            m.box((0,s*.292,.139),(.811,.038,.277),tint)
        for k in range(32):
            m.ell((r.uniform(-.361,.36),r.uniform(-.244,.244),r.uniform(.136,.191)),(.064,.053,.048),'d7eff4',0)
        color=('427086','d57557','88a8ac','5c7389')[j]
        for k in range(4 if j!=1 else 3):
            with m.at((-.303+k*(.192 if j!=1 else .273),-.031,.229),r.uniform(-.123,.243)):
                m.ell((0,0,0),(.073,.201,.061),'c8dbd7' if not j%2 else color,1)
                m.ell((.013,0,.019),(.066,.193,.05),color,1)
                m.ell((.053,-.123,.047),(.024,.023,.017),'ffefd5',1)
                m.ell((.061,-.127,.061),(.013,.013,.01),DARK,0)
                for s in (-1,1):
                    m.face([(0,.114,.001),(.024*s,.221,.012),(.087*s,.288,.041),(.012*s,.256,.012)],color)
                    m.face([(.021*s,-.023,.054),(.078*s,.028,.027),(.115*s,.101,.058)],color)
        w.add('goods/catch'+str(j),m,'craft',5)


def truss(m,y,a,h,rise,paint):
    m.box((0,y,h),((a+.431)*2,.219,.206),paint)
    for side in (-1,1):
        m.beam((0,y,h+rise),(side*(a+.432),y,h),.201,.215,paint)
        for v in (.25,.5,.75,1.):
            m.beam((side*a*(v-.25),y,h+rise*(1.02-v+.25)),(side*a*v,y,h),.11,.129,paint)
            m.box((side*a*(v-.25),y,h+rise*(1.04-v+.25)/2),(.121,.133,rise*(1.04-v+.25)),paint)


def auction(t):
    m,d=t.m,t.d
    fish_crates(t.w)
    t.keep(0,1.35,36,15.8)
    m.box((0,1.35,.023),(36,15.8,.102),QUAY,True,top=('b1aa98',TILE))
    for x in (-9,9):
        with m.at((x,1.35,0),pi/2),d.at((x,1.35,0),pi/2):
            gabled(m,d,7.76,8.76,5.343,2.724,('4d7889',METAL),('ecdfc8',BOARD),TEAL,0,.564,False)
            for y in steps(-8.63,8.63,4.4):
                truss(d,y,7.875,5.121,2.745,CREAM)
                for s in (-1,1):
                    m.box((s*7.50,y,2.62),(.293,.239,5.23),TEAL,False)
                    m.box((s*7.50,y,.506),(.472,.433,1.013),GRANITE)
                    m.beam((s*7.50,y,3.914),(s*6.24,y,5.12),.19,.189,TEAL)
                    d.box((s*3.54,y,4.752),(.315,1.965,.149),('ffffda',LIGHT))
            for s in (-1,1):
                m.box((s*7.591,0,4.573),(.216,18.047,.975),('ebe4d4',BOARD))
        for side in (-1,1):
            for j in range(3):
                xx=x+side*3.097; yy=-3.76+j*4.77
                table(d,(xx,yy,.075),2.665,1.542,.787,TEAL)
                for ii in range(3):
                    for k in range(2):
                        t.place('goods/catch'+str((j+ii+abs(x)+k)%4),xx+ii*.868-.868,yy-.349+k*.696,.87,layer='craft')
                if side<0:
                    t.person(xx,yy+1.244,0,'fish',.08)
                if j%2:
                    t.person(xx-.741,yy-1.344,pi,'daily',.08)
                for i in range(3):
                    xx1=xx+(i-1)*.746
                    d.post(xx1,yy-.572,1.098,.413,.012,DARK)
                    print_at(d,(xx1,yy-.59,1.48),.367,.173,('朝どれ','一皿 500','特 売')[i],RED,CREAM,'heavy')
        t.light(x,0,4.038,'ffe0ae',401,2.659)
    m.box((0,-7.118,4.998),(14.917,.361,2.168),TEAL)
    for sign_x in (-5.17,5.17):m.box((sign_x,-6.62,4.47),(.14,.931,.99),TEAL)
    print_at(m,(0,-7.306,4.998),14.626,1.941,'風 待 漁 港　朝 市',CREAM,INDIGO,'brush',sub='K A Z E M A C H I     F I S H    M A R K E T')
    for i,xx in enumerate((-15.685,-10.735,-6.36,-1.907,2.396,6.696,11.154,15.92)):
        label=('鮮魚','刺身','海鮮丼','しらす','干物','寿司','牡蠣','天ぷら')[i]
        color=(RED,INDIGO,TEAL)[i%3]
        with d.at((xx,-6.688,.04),.04):
            d.post(0,0,0,3.766,.032,TEAL)
            d.rod((-.114,0,3.725),(.843,0,3.725),.032,TEAL)
            print_at(d,(.388,0,2.565),.743,2.261,label,CREAM,color,'brush',vert=True)
            d.post(0,0,0,.153,.199,QUAY)
        if i%2==0:awning(d,4.106,(xx+2.126,-6.373,3.986),color)
    lanterns(t,(-17.78,-6.507,3.923),(17.72,-6.507,3.923),36,.733,(RED,'fff2ca',INDIGO))
    for x in (-12,-7,11):
        park_table(t,x,-10.019,(TEAL,RED,'cf9644')[x%3])
    for x in (-20.619,19.983,22.341):
        for i in range(7):
            if i==2:continue
            z=.0
            for j in range(t.r.randint(1,3)):
                t.place('goods/catch'+str(t.r.randrange(4)),x,-4.3+i*1.479,z,.16,.978,'craft')
                z+=.285
    t.place('prop/drink0',-17.814,-4.773,0,-pi/2)
    bicycle_row(t,20.32,-8.68,5)
    t.border(('pine','keyaki','lemon'),7)
    t.view('fish','漁港 · 朝市',(8.374,-11.312,.037),(2.629,1.143,1.842))


def shipwright(t):
    m,d=t.m,t.d
    a,b=6.172,10.624
    t.keep(-5,3,2*a,2*b)
    with m.at((-5,3,0)),d.at((-5,3,0)):
        m.box((0,0,.017),(2*a+.33,2*b+.33,.141),QUAY,True)
        gabled(m,d,a,b,6.063,3.438,('587686',METAL),('e1d3b8',BOARD),TEAL,0,.569,False)
        for y in steps(-b,b,4.531):
            truss(d,y,a,5.861,3.422,TEAL)
            for s in (-1,1):
                m.box((a*s,y,3.021),(.285,.332,6.042),TEAL,False)
                lightwell(d,s*2.271,y,5.418,1.077,.318,TEAL,3,('ffe6b6',LIGHT))
        for s in (-1,1):
            m.box((a*s,0,2.155),(.199,b*2,4.31),('acb9b7',METAL),False)
            m.box((a*s,0,5.736),(.211,b*2,.659),('f0e1bf',BOARD))
            with m.at((a*s,0,0),s*pi/2):
                lightwell(m,0,0,4.31,b*2,1.105,CREAM,21)
        m.box((0,b,3.047),(a*2,.22,6.094),('bec5be',METAL),False)
        m.box((0,-b,5.685),(a*2,.283,1.024),('c4d1c6',BOARD))
        print_at(m,(0,-b-.148,5.681),6.264,.954,'潮 見 造 船 所',ENAMEL,TEAL,'brush')
        for s in (-1,1):
            m.box((s*5.274,-b,2.721),(1.628,.321,5.43),('788c92',METAL),False)
            for i in range(10):d.box((s*(4.518+i*.146),-b-.18,2.739),(.041,.048,5.341),PANEL)
        with d.at((0,-2.126,.947),-pi/2):
            stations=deck_hull(d,0,'945537',RATTAN,TIMBER)
            for x,w,rocker in stations:
                d.beam((x,-w,1.02+rocker),(x,w,1.02+rocker),.125,.17,CEDAR)
                for s in (-1,1):
                    d.rod((x,s*w*.83,.447),(x,s*w,1.272+rocker),.065,RATTAN)
            d.block((0,0,.14),(10.91,3.6,2.102))
        for y in (-5.31,-2.73,.21):
            d.box((0,y,.307),(4.687,.221,.457),CEDAR,False)
            for s in (-1,1):
                d.beam((2.15*s,y,.366),(1.923*s,y,1.554),.118,.156,BRONZE)
        for s in (-1,1):
            table(d,(4.982*s,-.72,.08),1.226,7.139,.873,CEDAR)
            for i in range(7):
                d.box((4.782*s,-3.615+i*.762,.987),(.178,.663,.119),RATTAN)
            for i in range(4):
                d.loop((5.969*s,5.23+i,2.1),.391,.082,'d6b073',14,'x')
    for x in (4.367,11.221):
        m.box((x,-6.319,3.673),(.387,.369,7.348),'e19e3f',False)
        d.box((x,-6.319,.477),(.583,3.229,.787),PANEL,False)
        for s in (-1,1):
            d.beam((x,-6.319+s*1.433,.799),(x,-6.319,3.63),.179,.169,'e19e3f')
    m.box((7.794,-6.319,7.064),(7.421,.652,.706),'edb54b')
    d.box((8.513,-6.317,6.597),(.972,.736,.384),TEAL)
    for k in (-1,1):d.post(8.518+k*.192,-6.311,3.723,2.839,.02,IRON)
    d.loop((8.514,-6.315,3.674),.211,.046,IRON,10,'y')
    for j in range(3):
        for i in range(6-j):
            d.box((7.117+i*.628+j*.306,3.661,.169+j*.335),(.606,9.711,.296),RATTAN,False)
    t.person(4.361,.352,-1.611,'craft')
    t.person(-1.687,-2.576,-1.01,'craft',.09)
    t.place('prop/drink2',2.14,-7.196)
    t.border(('aoba','lemon'),8.6)


def bathhouse(t):
    m,d=t.m,t.d
    h=pavilion(t,0,4.907,24.386,10.719,1,3.643,('faeacc',BOARD),'3c807d',('419c9b',METAL),True,rise=2.94)
    gallery(m,0,-.29,.02,25.971,3.335,2.979,ENAMEL,JASPER,3.746)
    m.box((0,-3.384,3.516),(6.38,.204,.911),TEAL)
    print_at(m,(0,-3.497,3.517),6.212,.825,'白 砂　海 の 家',ENAMEL,TEAL,'brush',sub='S H I R A S U N A   •   B E A C H   H U T')
    for s in (-1,1):
        for i in range(4):
            x=s*(3.4+2.349*i)
            m.box((x,7.59,1.318),(2.272,2.344,2.636),RATTAN,False)
            m.box((x,6.339,1.261),(2.12,.192,2.5),('e5d4b6',BOARD))
            d.box((x+.737,6.186,.979),(.091,.115,.324),BRASS)
            print_at(d,(x,6.239,1.782),.468,.381,str(i+(1 if s<0 else 5)),TEAL,ENAMEL)
        for j in range(3):
            with d.at((s*(4+j*3.622),-6.673,0),t.r.uniform(-.2,.2)):
                park_table_local(d,'df7765' if j%2 else '579a98')
        table(d,(s*7.047,3.171,.12),8.83,.955,.971,BOARDWALK)
        for j in range(14):
            x=s*(3.317+j*.566)
            c=t.r.choice(('f4c978','dd7268','f9ead8','92b7bb','2b829f'))
            d.post(x,3.124,1.102,.325,.072,c,9,.083)
            d.post(x,3.124,1.424,.057,.067,ENAMEL,9)
    for i in range(7):
        x=14.595+i*.853
        c=('fed4b7','72a2a4','f4c54a','da5c40')[i%4]
        d.ell((x,-1.323,1.325),(.398,.114,1.356),c,2,axis=(.102,.234,1.046))
        d.rod((x-.124,-1.729,.071),(x+.128,-1.123,2.559),.028,ENAMEL)
    for x in (-16,-14,14,16):
        t.plant(x,5.661,'pine',1.172)
    for x in (-9.36,10.18):
        ring_buoy(d,x,-3.717,2.254,.414)
    t.person(-6.195,3.941,0,'daily',.123)
    t.person(14,-3.723,2.51,'coast')
    t.place('prop/drink2',-13.856,.566)
    bicycle_row(t,-17.86,-2.049,6,-pi/2)
    t.border(('pine','lemon','keyaki'),6.3)


def park_table_local(m,c):
    m.post(0,0,0,.688,.103,TEAL)
    m.post(0,0,.68,.058,.743,BOARDWALK,12)
    m.block((0,0,.38),(1.31,1.31,.76))
    for a in (0,pi/2,pi,-pi/2):
        with m.at((0,0,0),a):
            chair(m,(0,.994,0),c=ENAMEL)
            cup(m,0,.412,.743,c)
    m.post(0,0,.734,2.043,.037,HEMLOCK)
    m.post(0,0,2.237,.586,1.469,c,16,.068)

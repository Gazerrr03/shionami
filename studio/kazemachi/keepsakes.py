"""The objects that make these homes different.

A shadow box is carried on an existing bookcase, 1151 mm off the finished
floor. The object, note and sight line share that datum. Everything in this
module stays on a wall, a piece of furniture, a shelf or a window reveal.
There is no invisible obstacle in the route from the door to the kitchen.
"""
from rooms import *
from plants import bloom

PEWTER = '77929a'
BLUE = '4579a0'
PAPER = 'fff9e3'
GILT = 'e9b35c'
CERAMIC = 'b4d7ce'
WOOD = ('b47842', BOARD)
TEA = ('677960', BRUSH)
# A craft, an actual neighbourhood connection, and the owner's handwritten
# line. The caption is typeset separately from the exterior nameplate.
STORIES = {
    'beacon': ('灯台守', '灯塔夜灯', '沿海走回家，转过最后一个弯，先看见的总是这一点光。', 'site-fish-'),
    'railcar': ('汐風号', '第一班电车', '小学时把车票夹在车窗边，想象自己已经能开着它去上学。', 'site-station-'),
    'boat': ('五月の帆', '给海风的白帆', '下水仪式那天没有风。那艘小船是我们游着推到防波堤外的。', 'site-boatworks-'),
    'nightsky': ('北の空', '掌中的星图', '小时候觉得海面的灯是掉下来的星星，长大才学会用星星找回航路。', 'site-observatory-'),
    'shrine': ('風のお守り', '春祭的红鸟居', '第一次独自穿过石灯笼，绕回去一看，家里人还在第一级台阶等我。', 'site-shrine-'),
    'goldfish': ('金魚鉢', '捞回家的夏天', '庙会最后一只纸网已经破了，摊主悄悄多舀了一勺水。', 'site-square-'),
    'cat': ('また明日', '收信的招财猫', '每天路过车站的邮筒，都会对它说一声早。哪天它翘班，心里还会有点失落。', 'site-station-'),
    'gramophone': ('凪の音', '手摇留声机', '祖父会把窗户推开半扇，让唱片里也听得见海。', 'record'),
    'bough': ('花だより', '一枝山樱', '送给搬去东京的朋友。春天把它搁在窗台，就像还住在坡上。', 'site-grove-'),
    'cinema': ('二人の席', '最后一场电影', '票根上的座位隔了一条走道。散场后我们一起走过了整条银座。', 'site-cinema-'),
    'roof': ('小さな家', '老街的屋顶', '以前下雨时还能从床上听出哪片瓦松了。修好了，反而想念那声音。', 'site-library-'),
    'orange': ('冬の庭', '第一树蜜柑', '收成总是一半在篮子里，一半被路上碰见的熟人分走。', 'site-orchard-'),
}
PREFER = {
    'tailor':'roof cinema bough cat', 'baker':'orange railcar cat roof',
    'cyclist':'boat beacon orange railcar', 'carver':'shrine boat roof railcar',
    'musician':'gramophone cinema nightsky boat', 'family':'goldfish railcar cat orange roof',
    'angler':'beacon goldfish boat nightsky', 'tea':'bough shrine orange roof',
    'cook':'orange boat roof gramophone', 'student':'railcar goldfish nightsky cinema',
    'artist':'bough boat beacon roof', 'journalist':'railcar cinema gramophone cat',
    'nurse':'cat beacon shrine goldfish', 'teacher':'nightsky railcar bough goldfish',
    'camera':'cinema beacon nightsky shrine', 'gardener':'orange bough goldfish shrine',
    'reader':'roof nightsky gramophone cat', 'florist':'bough shrine goldfish gramophone',
}


def thread(m, x, z, x1, z1, y, c=GILT):
    m.rod((x, y, z), (x1, y, z1), .002, c, 5)


def cone_tree(m, x, y, z, s=1):
    m.post(x, y, z, .042*s, .006*s, CEDAR, 7)
    for k,c in enumerate(('3e7460','668660','6c9965')):
        m.post(x, y, z+(.028+k*.023)*s, .053*s, (.033-.004*k)*s, c, 8, .002*s)


def cutout(m, loop, y, c):
    m.face([(x,y,h) for x,h in loop], c)


def beacon(m):
    for a in (-1,1):
        for j in range(2):
            m.ell((a*(.073+j*.033), .017-j*.028,.019),(.048,.042,.025),PEWTER,0)
    for i,c in enumerate((PAPER,SEAL,PAPER,SEAL,PAPER)):
        m.post(0,0,i*.043,.043,.061-i*.0045,c,16,.061-(i+1)*.0045)
    m.post(0,0,.215,.012,.065,INDIGO,18)
    m.post(0,0,.227,.047,.031,('ffdb84',LIGHT),10)
    m.post(0,0,.274,.026,.049,RED,16,.009)
    m.post(0,0,.3,.025,.004,BRASS)
    for i,s in circle(10):
        m.post(.059*i,.059*s,.225,.027,.0018,INDIGO,5)
        m.post(.032*i,.032*s,.225,.052,.0021,BRONZE,5)
    m.loop((0,0,.252),.059,.002,INDIGO,20)
    m.box((0,-.061,.029),(.022,.008,.057),TEAL)
    m.box((0,-.052,.114),(.017,.008,.02),NAVY)


def tram(m):
    for i in range(7):
        m.box(((i-3)*.054,0,.005),(.029,.158,.01),CEDAR)
    for s in (-1,1):
        m.box((0,s*.048,.016),(.413,.008,.016),PEWTER)
        for k in (-1,1):
            for j in range(2):
                x = k*(.081+j*.045)
                m.rod((x,.054*s,.044),(x,.063*s,.044),.021,IRON,10)
                m.rod((x,.063*s,.044),(x,.066*s,.044),.008,BRASS,8)
    m.box((0,0,.1),(.368,.124,.096),TEAL)
    for z,h,c in ((.089,.005,GILT),(.116,.041,'598293'),(.139,.007,HANA),(.153,.019,PEWTER)):
        m.box((0,0,z),(.372,.128,h),c)
    for i in range(9):
        m.box(((i-4)*.045,0,.115),(.005,.131,.047),PAPER if abs(i)<3 else TEAL)
    for s in (-1,1):
        m.box((.122*s,-.065,.093),(.033,.004,.087),IRON)
        m.box((.122*s,-.068,.095),(.029,.004,.079),HANA)
        m.box((.122*s,-.071,.112),(.023,.002,.034),NAVY)
        m.ell((s*.186,0,.079),(.004,.008,.009),WARM,1)
        m.box((s*.066,0,.168),(.058,.092,.014),SILVER)
    m.line([(x,0,z) for x,z in ((0,.163),(-.033,.187),(0,.216),(.033,.187),(0,.163))],.003,IRON,5)
    m.box((0,0,.215),(.074,.01,.005),IRON)


def boat(m):
    m.box((0,0,.011),(.26,.09,.022),CEDAR)
    for k in (-1,1):
        m.post(k*.092,0,.02,.026,.009,BRASS)
    for a,b in ((.038,.078),(.078,.091)):
        rim = [(-.184,-.036),(-.011,-.056),(.124,-.038),(.207,0),(.124,.038),(-.011,.056),(-.184,.036)]
        m.slab([(x,y,b+.015*max(0,x/.19)) for x,y in rim],b-a,TEAL if b<.09 else PAPER)
    m.post(-.014,0,.093,.217,.0034,TIMBER)
    m.rod((-.149,0,.119),(.032,0,.119),.0032,TIMBER)
    cutout(m,[(-.014,.119),(-.156,.119),(-.017,.304)],-.004,PAPER)
    cutout(m,[(.003,.127),(.163,.119),(.002,.281)],.002,CREAM)
    cutout(m,[(-.014,.207),(-.088,.207),(-.075,.224),(-.014,.224)],-.006,BLUE)
    cutout(m,[(-.014,.311),(-.077,.301),(-.014,.287)],0,SEAL)
    thread(m,-.014,.307,.188,.095,.003,CEDAR)


def globe(m):
    m.post(0,0,0,.027,.086,CEDAR,16,.051)
    m.post(0,0,.027,.032,.018,GILT,10)
    m.loop((0,0,.196),.141,.0065,BRASS,32,'y')
    m.rod((-.052,0,.053),(.052,0,.335),.004,GILT)
    m.ell((0,0,.196),(.115,.115,.115),'18405b',2)
    for i in (-1,0,1):
        m.loop((0,0,.196+i*.063),.116 if i==0 else .099,.0013,'96784d',26)
    for x in (-.117,0,.117):
        m.ell((x,0,.196),(.008,.008,.008),GILT,0)
    bear = [(-.090,.224),(-.055,.24),(-.02,.225),(.017,.236),(.04,.241),(.061,.21),(.044,.182),(.017,.196),(.017,.236)]
    def point(x,z):
        return (x,-sqrt(max(0,.118**2-x*x-(z-.196)**2)),z)
    m.line([point(*v) for v in bear],.0019,GILT,5)
    for v in bear:
        m.ell(point(*v),(.005,.005,.005),('ffdf87',LIGHT),0)


def shrine(m):
    for j in range(3):
        m.box((0,.005*j,.004+j*.008),(.317-j*.04,.131-j*.019,.008),MORTAR)
    for k in (-1,1):
        x = k*.086
        m.post(x,0,.024,.041,.019,IRON,9)
        m.post(x,0,.065,.161,.015,RED,10,.012)
        cone_tree(m,.161*k,.029,0,1.23)
    m.box((0,0,.168),(.268,.024,.021),RED)
    m.box((0,0,.209),(.314,.032,.028),RED)
    m.box((0,0,.196),(.032,.036,.06),INDIGO)
    m.box((0,-.019,.196),(.011,.003,.041),GILT)
    rim = [(i*.038,0,.222 + .019*(i/4)**2) for i in range(-4,5)]
    for a,b in pairs(rim):
        m.beam(a,b,.051,.013,DARK)
    cord = [(i*.02,-.016,.132 + .028*(i/4)**2) for i in range(-4,5)]
    m.line(cord,.004,GILT)
    for p in cord[1::2]:
        with m.at(p):
            cutout(m,[(-.009,0),(.005,0),(.002,-.011),(.009,-.017),(-.003,-.028),(-.006,-.019)],0,PAPER)


def fish(m):
    # Ceramic goldfish wind bells. The strips hang above a bowl glazed blue inside.
    m.post(0,0,0,.053,.085,CERAMIC,22,.118)
    m.post(0,0,.053,.003,.116,BLUE,22)
    m.loop((0,0,.056),.119,.006,TEAL,24)
    m.line([(-.172,0,0),(-.172,0,.266),(-.142,0,.291),(.142,0,.291),(.172,0,.266),(.172,0,0)],.006,BRASS)
    for k in (-1,1):
        x,z = .069*k,.184+.031*k
        with m.at((x,0,z),.152 if k>0 else pi-.313):
            c = 'e75936' if k==1 else 'd89552'
            m.rod((0,0,.029),(0,0,.29-z),.0015,GILT)
            m.ell((0,0,0),(.048,.029,.037),c,1)
            for s in (-1,1):
                m.ell((.026,s*.022,.008),(.009,.007,.009),PAPER,1)
                m.ell((.029,s*.027,.009),(.005,.003,.005),DARK,1)
                cutout(m,[(-.023,0),(-.076,.045*s),(-.076,0)],s*.005,c)
                cutout(m,[(-.031,0),(-.064,.031*s),(-.064,.017*s)],s*.007,PAPER)
            m.rod((0,0,-.027),(0,0,-.057),.0018,BRASS)
            m.box((0,0,-.078),(.021,.003,.045),PAPER)

def maneki(m):
    m.box((0,0,.019),(.267,.193,.038),('b83943',BRUSH))
    m.ell((0,0,.103),(.076,.066,.092),PAPER,2)
    m.ell((0,-.009,.211),(.083,.069,.069),PAPER,2)
    for s in (-1,1):
        m.ell((s*.036,-.054,.059),(.029,.037,.024),PAPER,1)
        m.rod((s*.051,-.006,.248),(s*.071,-.002,.304),.031,DARK if s<0 else 'd78338',7,.004)
        m.ell((s*.032,-.07,.212),(.009,.006,.013),DARK,1)
        m.ell((s*.031,-.076,.218),(.003,.002,.003),HANA,0)
        for j in range(3):
            thread(m,.043*s,.191+j*.006,.081*s,.182+j*.014,-.067,DARK)
    m.ell((0,-.081,.196),(.008,.004,.005),SAKURA)
    m.loop((0,0,.162),.062,.008,SEAL,15)
    m.ell((0,-.072,.153),(.017,.017,.017),GILT)
    m.rod((.067,0,.091),(.091,-.023,.209),.021,PAPER,8,.023)
    m.ell((.089,-.019,.212),(.024,.022,.029),PAPER,1)
    m.ell((.089,-.039,.215),(.012,.004,.013),SAKURA)
    m.ell((-.031,-.061,.094),(.046,.012,.055),GILT,1)
    print_at(m,(-.031,-.074,.094),.043,.067,'福',SEAL,GILT,'brush',mode='bare')
    m.ell((-.061,-.05,.111),(.026,.022,.021),PAPER,1)


def gramophone(m):
    m.box((0,0,.047),(.297,.179,.089),TIMBER)
    for z in (.011,.091):
        m.box((0,0,z),(.323,.197,.017),BLACKWOOD)
    m.post(-.043,0,.1,.015,.083,IRON,18)
    m.post(-.043,0,.115,.003,.084,DARK,24)
    m.post(-.043,0,.118,.002,.028,RED,16)
    m.post(-.043,0,.119,.012,.003,SILVER,8)
    m.line([(.093,.027,.102),(.093,.027,.16),(.053,.036,.161),(.019,.024,.118)],.007,SILVER)
    m.box((0,-.091,.049),(.128,.01,.031),BRASS)
    for i in range(-4,5):
        m.rod((i*.013,-.095,.047),(i*.013,-.098,.047),.004,DARK,6)
    m.line([(.12,.047,.1),(.126,.041,.195),(.107,.032,.232),(.064,.018,.237)],.014,GILT)
    # Fluted open horn, including a darker reverse and a beaded edge.
    axis = [(.085,.019,.232,.015),(.042,.004,.242,.021),(.008,-.009,.251,.041),
            (-.024,-.024,.261,.079),(-.032,-.026,.266,.104)]
    rings = []
    for x,y,h,r in axis:
        band = []
        for i,(a,b) in enumerate(circle(24)):
            w = r*(1.06 if i%2 else .96)
            band.append((x-.413*a*w+.256*b*w,y+.91*a*w,h+.96*b*w))
        rings.append(band)
    for high,low in pairs(rings):
        for j in range(len(high)):
            m.face([low[j],low[j-1],high[j-1],high[j]],GILT if j%2 else BRASS)
    m.line(rings[-1]+rings[-1][:1],.003,BRASS,5)
    m.line([(.142,-.014,.055),(.181,-.014,.055),(.181,.046,.055),(.205,.046,.055)],.004,BRASS)
    m.rod((.184,.046,.055),(.205,.046,.055),.009,TIMBER)


def bonsai(m,fruit):
    r = rng('枝',fruit)
    m.post(0,0,.004,.058,.072,TEAL if fruit else '467188',16,.107)
    m.loop((0,0,.061),.105,.007,BRASS,16)
    m.post(0,0,.059,.003,.101,'664835',16)
    m.line([(0,0,.061),(-.014,.005,.097),(.004,.009,.141),(-.023,.003,.216)],.014,BLACKWOOD,7)
    for j in range(7):
        a = j*2.449
        x = cos(a)*(.129-.012*j)
        y = sin(a)*.049
        z = .161+.018*j
        m.rod((0,0,.099+.016*j),(x,y,z),.009,TIMBER,6,.004)
        for i in range(5):
            p = (x+r.uniform(-.049,.049),y+r.uniform(-.028,.028),z+r.uniform(-.008,.031))
            m.rod((x,y,z),p,.0026,BLACKWOOD,5)
            if fruit:
                m.ell(p,(.038,.022,.022),r.choice(('729843','529056','647e49')),0)
            else:
                bloom(m,p,.021,r.choice(('fdcddb','ffd9cd','e997ab','fff7e9')),r)
        if fruit:
            m.ell((x,y-.024,z-.014),(.016,.016,.016),'ffa338',1)


def projector(m):
    for k in (-1,1):
        x = k*.078
        m.rod((x,.061,.118),(x,0,.231),.011,BRONZE)
        m.rod((x,.021,.231),(x,-.029,.231),.06,DARK,16)
        for y in (-.031,.023):
            m.rod((x,y+.002,.231),(x,y-.002,.231),.074,PEWTER,18)
            m.loop((x,y,.231),.073,.003,BRASS,20,'y')
            for a,b in circle(6):
                m.rod((x+a*.044,y+.004,.231+b*.044),(x+a*.044,y-.004,.231+b*.044),.016,DARK,9)
        m.rod((x,-.035,.231),(x,-.043,.231),.009,GILT)
    m.box((0,0,.017),(.303,.158,.032),BLACKWOOD)
    m.box((-.02,0,.092),(.202,.117,.134),TEAL)
    m.box((-.09,-.063,.089),(.033,.012,.095),SILVER)
    m.rod((.081,0,.109),(.151,0,.109),.033,BRONZE,12,.043)
    m.rod((.144,0,.109),(.163,0,.109),.046,BRASS,14)
    m.ell((.163,0,.109),(.009,.035,.035),GLAZED,1)
    for j in range(5):
        m.box((.023-j*.018,-.059,.092),(.009,.006,.076),INDIGO)
    m.line([(-.153,0,.231),(-.14,0,.123),(.154,0,.231)],.0025,BRONZE)


def house(m):
    m.box((0,0,.004),(.423,.209,.008),('9da56c',GRASS))
    for i in (-1,1):
        cone_tree(m,i*.151,-.038*i,.009,1.54 if i<0 else 1.17)
    m.box((0,0,.086),(.216,.153,.156),WHITE)
    for k in (-1,1):
        m.slab([(-.127,0,.231),(.127,0,.231),(.127,k*.105,.158),(-.127,k*.105,.158)],.012,RED,TIMBER)
        for j in range(15):
            x = -.119 + .017*j
            m.rod((x,0,.232),(x,k*.105,.159),.004,RED,5)
    for s in (-1,1):
        cutout(m,[(-.108,.158),(.108,.158),(0,.225)],.076*s,HANA)
        for x in (-.067,.067):
            m.box((x,-.078,.112),(.042,.006,.059),TEAL)
            m.box((x,-.082,.112),(.033,.004,.049),WARM)
            m.box((x,-.084,.112),(.004,.004,.051),TEAL)
        m.box((0,0,.009),(.058,.208,.008),CONCRETE)
    m.box((0,-.079,.057),(.044,.008,.092),BLACKWOOD)
    m.box((.068,.029,.209),(.031,.037,.097),MORTAR)


def make_object(kind):
    m = Mesh()
    m.box((0,0,.014),(.482,.267,.028),BLACKWOOD)
    m.box((0,0,.032),(.467,.254,.012),LIGHTWOOD)
    m.box((0,0,.041),(.449,.237,.006),('3b686d',BRUSH))
    with m.at((0,0,.044)):
        {'beacon':beacon,'railcar':tram,'boat':boat,'nightsky':globe,
         'shrine':shrine,'goldfish':fish,'cat':maneki,'gramophone':gramophone,
         'bough':lambda m: bonsai(m,False),'orange':lambda m: bonsai(m,True),
         'cinema':projector,'roof':house}[kind](m)
    return m

def cabinet(kind):
    """A little exhibition on the right-hand bookcase inside the front door."""
    m = make_object(kind)
    # Ex libris, 3:1 print, kept out of the model's silhouette.
    m.box((.536,0,.014),(.473,.267,.028),TIMBER)
    m.box((.536,.088,.318),(.501,.044,.626),CEDAR)
    m.box((.536,.062,.349),(.462,.02,.519),PAPER)
    print_at(m,(.536,.049,.349),.401,.46,STORIES[kind][0],INDIGO,'ffedcd','brush',
             sub='風 待 町',mode='woodcut/'+kind)
    r = rng('margins',kind)
    # Lacquered letter tray, small folding brass spectacles and an airmail envelope.
    with m.at((.455,-.068,.03),-.067):
        for i in range(4):
            with m.at((0,0,i*.0065),r.uniform(-.074,.074)):
                m.box((0,0,.003),(.205,.104,.006),r.choice((PAPER,HANA,'ded9c0')))
        for j in range(7):
            m.box((-.088+.028*j,-.047,.028),(.014,.006,.003),SEAL if j%2==0 else NAVY)
        m.box((.075,.023,.028),(.031,.041,.002),TEAL)
        for j in range(3):
            m.box((-.019,-.018+j*.014,.028),(.088,.004,.002),PEWTER)
        for x in (-.037,.037):
            m.loop((x,.009,.042),.031,.002,BRASS,14)
            m.rod((x*1.7,.011,.042),(-x*.9,.005,.055),.002,BRASS,5)
        m.rod((-.009,.008,.042),(.009,.008,.042),.002,BRASS,5)
    with m.at((.678,-.051,.03)):
        m.post(0,0,0,.092,.043,TEAL,12,.049)
        for i in range(4):
            x = (i-1.5)*.014
            m.rod((x,0,.053),(x*1.78,x,.144+.013*(i%3)),.005,r.choice(DRINKS),6)
    return m


def wall_board(k):
    m = Mesh()
    r = rng('notice',k)
    # The board is tied to the cupboard, clear of both fusuma panels.
    m.box((0,0,0),(1.228,.046,.594),BLACKWOOD)
    m.box((0,-.026,0),(1.19,.015,.555),('cf9959',BOARD))
    color = r.choice((SEAL,TEAL,BLUE))
    for x in (-.493,.493):
        m.ell((x,-.044,.246),(.012,.009,.012),GILT,0)
    # Japanese tear-off calendar. May follows the carp streamers at the canal.
    with m.at((-.392,-.043,-.007)):
        m.box((0,0,0),(.327,.018,.459),HANA)
        m.box((0,-.011,.162),(.325,.009,.118),color)
        print_at(m,(0,-.018,.162),.303,.104,'五月',PAPER,color,'brush',mode='bare')
        for j in range(6):
            m.box((-.129+j*.05,-.009,.227),(.009,.026,.021),BRONZE)
        for j in range(31):
            day = j+4
            x = (day%7-3)*.044
            z = .067 - (day//7)*.059
            ink = SEAL if day%7==0 or 2<=j<=4 else NAVY
            if j+1==4+k:
                m.loop((x,-.022,z),.021,.0021,RED,12,'y',4)
            for f in range(1+(j>8)):
                m.box((x+.011*(f-.5*(j>8)),-.013,z),(.006,.004,.017),ink)
    # A spring photograph, school notices and handwritten tickets. Pins stand
    # proud of the paper and the string casts a real shadow in Cycles.
    for j in range(3):
        x = -.113+j*.235
        z = r.uniform(.003,.083)
        c = r.choice((TEAL,BLUE,RED,'e1b869','719bae'))
        across = r.uniform(-.109,.095)
        with m.at((x,-.043,z)):
            def at(u,v,d=.004):
                return (u*cos(across)-v*sin(across),-d,u*sin(across)+v*cos(across))
            def paper(x,z,w,h,c,depth):
                m.face([at(x+s*w/2,z+q*h/2,depth) for s,q in ((-1,-1),(1,-1),(1,1),(-1,1))],c)
            paper(0,0,.194,.23,PAPER,.004)
            if j!=k%3:
                paper(0,.012,.164,.174,r.choice(('94b2cb','f0c497','f6ddbe')),.005)
                for i in (-1,0,1):
                    paper(i*.048,-.031,.051,r.uniform(.033,.085),c,.006)
                paper(.021,.063,.02,.023,RED,.006)
                paper(0,-.088,.071,.005,INDIGO,.006)
            else:
                for i in range(6):
                    paper(-.01,.069-i*.026,.12 if i!=5 else .084,.006,c,.005)
            m.ell((0,-.009,.097),(.014,.012,.014),RED if j==0 else GILT,1)
    m.line([(-.127,-.057,.166),(.106,-.066,.136),(.37,-.057,.179)],.003,CEDAR,5)
    for i in range(3):
        x = -.082+.203*i
        with m.at((x,-.048,-.187)):
            m.box((0,0,0),(.184,.008,.081),r.choice((SAKURA,'8cb3ac',PAPER)))
            m.box((-.054,-.006,0),(.006,.005,.079),CREAM)
            m.box((.014,-.006,.013),(.084,.004,.009),NAVY)
            m.box((.004,-.006,-.009),(.071,.004,.006),TEAL)
            m.ell((0,-.014,.042),(.011,.011,.011),SEAL,0)
    return m


def appliance(m,x,y,z,coat):
    # Rice cooker on the service counter. All positions are relative to its feet.
    with m.at((x,y,z)):
        for zz,r in ((.016,.113),(.185,.131)):
            m.post(0,0,zz,.015,r,IRON,16)
        m.post(0,0,.03,.16,.117,coat,16,.131)
        m.ell((0,0,.199),(.132,.132,.059),coat,2)
        m.box((0,-.128,.139),(.121,.017,.062),SILVER)
        m.box((0,-.138,.143),(.074,.005,.031),INDIGO)
        m.box((0,-.142,.144),(.021,.005,.016),('9ee386',LIGHT))
        m.post(0,.047,.252,.014,.022,BRONZE)
        m.rod((-.067,-.022,.269),(.067,-.022,.269),.012,DARK,7)
        for k in (-1,1):
            m.post(.067*k,-.022,.239,.032,.009,IRON)


def kitchenware(k):
    m = Mesh()
    r = rng('breakfast',k)
    coat = r.choice((PAPER,'bb5351','85aaa4','f5c372'))
    appliance(m,-1.416,3.785,.898,coat)
    # Plates stand on edge beside the window with the folded tea towel.
    m.box((-.729,3.665,.911),(.566,.176,.025),SILVER)
    for i in range(5):
        x = -.946 + .078*i
        m.rod((x,3.652,1.012),(x+.015,3.652,1.012),.095,CERAMIC if i%2 else PAPER,14,.109)
        m.rod((x,3.652,.945),(x+.009,3.652,1.015),.004,PEWTER,5)
        for y in (3.593,3.714):
            m.post(x-.011,y,.923,.107,.004,PEWTER,5)
    for h in (.937,.969):
        m.box((-.305,3.679,h),(.161,.156,.03),('f6efda',BRUSH))
    for j in range(4):
        m.box((-.315+j*.015,3.676,.986),(.006,.156,.003),coat)
    # Brass studs at the foot of the cupboards.
    for i in range(6):
        x = .514+i*.319-2.71
        m.box((x,3.582,.193),(.051,.037,.051),BRASS)
    # Pot handle, small stove knobs, a bottle from the dairy, fridge magnets.
    m.rod((.342,3.916,1.047),(.342,3.632,1.107),.024,BLACKWOOD)
    for i in range(3):
        x = .262+i*.203
        m.rod((x,3.531,.694),(x,3.498,.694),.023,IRON,10)
    with m.at((.957,4.341,.897)):
        for i,c in enumerate(('449687',GILT,RED)):
            x = (i-1)*.098
            m.post(x,0,0,.173,.046,c,9)
            m.post(x,0,.173,.061,.046,c,9,.02)
            m.post(x,0,.234,.037,.022,CREAM,9)
            m.post(x,0,.061,.077,.047,HANA,9)
    for i in range(4):
        x = 1.34+i*.161
        z = 1.049+r.uniform(-.12,.093)
        m.box((x,3.563,z),(.139,.019,.158),PAPER)
        m.box((x,3.551,z+.014),(.122,.006,.113),r.choice((TEAL,BLUE,SAKURA,'ffb66f')))
        m.ell((x,3.539,z+.079),(.016,.012,.016),r.choice(DRINKS),1)
        m.box((x+.019,3.552,z-.056),(.065,.005,.008),BRONZE)
    m.box((1.854,3.565,1.519),(.244,.018,.31),CREAM)
    print_at(m,(1.854,3.553,1.519),.212,.274,'牛乳',NAVY,CREAM,'round',sub='風待牧場',mode='bare')
    # Bath bucket and ladle on the rim beside the wooden tray.
    m.post(-2.899,3.91,.64,.151,.111,LIGHTWOOD,12,.127)
    for j in range(2):
        m.loop((-2.899,3.91,.683+.079*j),.118+j*.009,.005,BRONZE,12)
    m.rod((-2.84,3.908,.774),(-3.122,3.98,.863),.012,TIMBER,7)
    # A handrail and the rounded control on the shower mixer.
    m.rod((-4.136,3.17,1.013),(-4.136,3.76,1.013),.018,SILVER)
    for y in (3.17,3.76):
        m.rod((-4.231,y,1.013),(-4.136,y,1.013),.026,PEWTER)
    return m

def upper_room(k):
    # The study under the seaside window. Laptops in some rooms, a fountain
    # pen and correspondence in others, plus a lamp that points at the paper.
    m = Mesh()
    r = rng('study',k)
    with m.at((-2.495,-4,.78),pi):
        if k%4 < 2:
            m.box((0,0,.014),(.417,.277,.028),PEWTER)
            for j in range(4):
                for i in range(10):
                    m.box(((i-4.5)*.036,.061-j*.034,.031),(.03,.021,.006),IRON)
            m.box((0,-.108,.03),(.108,.056,.004),SILVER)
            for y,w,h,c in ((.118,.427,.271,IRON),(.108,.39,.242,INDIGO),(.103,.34,.191,'93b6b5')):
                m.box((0,y,.167),(w,.009,h),c)
            for j in range(6):
                m.box((-.043,.097,.229-.023*j),(r.uniform(.116,.221),.004,.011),TEAL if j%2 else CREAM)
        else:
            with m.at((.005,-.049,.009),r.uniform(-.179,.147)):
                for side in (-1,1):
                    m.box((.103*side,0,0),(.198,.276,.018),PAPER)
                    for j in range(7):
                        m.box((.105*side,.093-j*.032,.011),(.134,.002,.002),PEWTER)
                m.rod((-.014,-.047,.02),(.143,.014,.02),.007,INDIGO,7)
                m.rod((.136,.012,.02),(.166,.02,.02),.008,GILT,6,.002)
            m.post(.241,.111,0,.079,.037,TEAL,10)
            m.post(.241,.111,.08,.022,.027,DARK,10)
        c = r.choice(FABRICS)
        m.post(-.383,.062,0,.021,.107,c,16)
        m.rod((-.383,.062,.019),(-.496,.072,.309),.014,PEWTER)
        m.rod((-.496,.072,.309),(-.241,.071,.505),.014,PEWTER)
        m.rod((-.241,.071,.505),(-.161,.052,.378),.038,c,12,.103)
        m.ell((-.162,.052,.372),(.066,.066,.058),('ffdf9c',LIGHT),1)
        m.ell((-.496,.072,.309),(.033,.033,.033),BRONZE,1)
        # Alarm clock on the windowsill.
        m.rod((-.513,.179,.088),(-.513,.086,.088),.085,TEAL,18)
        m.rod((-.513,.084,.088),(-.513,.08,.088),.069,PAPER,20)
        a = k*pi/6
        for dx,dz in ((.04*sin(a),.04*cos(a)),(-.042,.024)):
            thread(m,-.513,.088,-.513+dx,.088+dz,.073,INDIGO)
    for j in range(2):
        x = 1.05+j*.773
        m.box((x,3.93,2.286),(.677,.605,.304),('977058' if j else 'b79967',BOARD))
        m.box((x,3.93,2.406),(.699,.614,.054),('a58363',PLANK))
        m.box((x,3.623,2.284),(.204,.016,.088),HANA)
        m.box((x,3.613,2.287),(.114,.005,.013),BRONZE)
        for s in (-1,1):
            m.box((x+s*.189,3.93,2.426),(.032,.619,.021),IRON)
    # Valance above the desk and light-gathering gauze on both sides.
    c = r.choice(('fff3cd','8cb2b4','d5e8e8','fed3be','668c83','9e6881'))
    for x in (-2.703,0,2.703):
        m.rod((x-1.207,-4.488,2.374),(x+1.207,-4.488,2.374),.019,PEWTER)
        for side in (-1,1):
            for j in range(8):
                a = x+side*(.831+j*.047)
                b = x+side*(.831+(j+1)*.047)
                m.face([(a,-4.45,.661),(b,-4.45,.661),
                        (b,-4.455+.031*(-1)**j,2.369),(a,-4.455-.031*(-1)**j,2.369)],
                       (c if j%2 else shade(c,.88),BRUSH))
            m.box((x+side*1.071,-4.418,1.172),(.34,.073,.067),GILT)
    return m


def genkan(k):
    m = Mesh()
    r = rng('genkan',k)
    # Cabinet-end hook rail, three charms and the two intercom switches.
    for side in (-1,1):
        x = side*1.019
        y = -4.55
        m.box((x,y,1.293),(.143,.061,.247),HANA)
        for j in range(3):
            m.box((x,y+.035,1.224+.068*j),(.094,.019,.047),PAPER)
            m.box((x+.028,y+.047,1.223+.068*j),(.016,.004,.014),TEAL if j else RED)
        m.box((side*(A-.126),-2.193,.061),(.035,4.412,.099),BLACKWOOD)
        m.box((side*(A-.126),2.171,.061),(.035,4.378,.099),BLACKWOOD)
    m.box((1.126,-4.536,1.777),(.28,.084,.379),'e2d5bc')
    m.box((1.126,-4.487,1.83),(.207,.016,.149),'435059')
    m.box((1.142,-4.475,1.83),(.137,.012,.093),'7e9a9d')
    for i in range(3):
        m.box((1.038+.087*i,-4.488,1.682),(.042,.014,.037),r.choice((GOLD,TEAL,SEAL)))
    # A lacquered work bag or rattan basket on the free end of the lower credenza.
    x = -1.36
    m.box((x,-4.197,.931),(.221,.169,.199),('ad8359',BRUSH))
    m.box((x,-4.195,1.019),(.237,.177,.041),BLACKWOOD)
    for s in (-1,1):
        m.box((x+s*.061,-4.104,.928),(.022,.008,.203),BRONZE)
        m.box((x+s*.061,-4.099,.965),(.024,.005,.042),GILT)
        m.post(x+s*.055,-4.179,1.032,.048,.008,BRONZE)
    m.rod((x-.055,-4.179,1.079),(x+.055,-4.179,1.079),.011,BRONZE)
    # Votive charms, room thermostat and heater remote at the kitchen end.
    with m.at((-1.853,.23,0),pi):
        m.box((0,0,1.529),(.326,.061,.123),LIGHTWOOD)
        for i in (-1,0,1):
            y = -.078
            x = .102*i
            m.rod((x,-.01,1.543),(x,y,1.543),.009,BRASS)
            m.loop((x,y,1.501),.039,.003,r.choice(FABRICS),10,'y')
            m.box((x,y,1.418),(.056,.014,.096),r.choice((INDIGO,SEAL,TEAL)))
            for j in range(2):
                m.box((x,y-.009,1.407+j*.029),(.018,.005,.016),GILT)
        m.box((-.662,0,1.42),(.268,.068,.223),HANA)
        m.box((-.662,-.038,1.451),(.211,.011,.086),IRON)
        for j in range(4):
            m.box((-.745+.054*j,-.04,1.356),(.041,.021,.029),PEWTER)
    # Mark the step with a darker oak sill.
    m.box((0,-3.268,.013),(1.812,.041,.026),BLACKWOOD)
    return m


def positioned(w,h,key,p,scale,yaw=0,layer='furniture'):
    position = rotpt(p,h['yaw'],h['origin'],scale)
    w.place('life/'+key,position,h['yaw']+yaw,scale,layer,h['id'])


def nearest_sites(raw, h, wanted):
    # A household's object points at a real address on the live street graph.
    choices = [(s['id'],s['front']) for s in raw['precincts'] if s['id'].startswith(wanted)]
    choices += [(s['id'],s['door']) for s in raw['houses'] if s['use']==wanted]
    origin = h['door']
    return min(choices,key=lambda item: sum((a-b)**2 for a,b in zip(origin,item[1])))[0]


def furnish(w,raw):
    memories = {}
    scales = {v[9]:v[5:8] for v in raw['instances'] if v[8]=='shell'}
    variations = set()
    for key in sorted(STORIES):
        w.add('life/object/'+key,cabinet(key),'keepsakes',10)
    for name, count, maker in [('memory',12,wall_board),('study',8,upper_room),
                                ('door',6,genkan),('kitchen',6,kitchenware)]:
        for i in range(count):
            w.add(f'life/{name}/{i}',maker(i),'keepsakes',8)
    for h in raw['houses']:
        if h['use']!='home':
            continue
        address = h['id']
        r = rng('remember',address)
        scale = scales[address]
        # Keep the ownership cues independent of architectural style.
        for _ in range(200):
            kind = r.choice(PREFER[h['work']].split())
            page,door,kitchen = r.randrange(12),r.randrange(6),r.randrange(6)
            key = (kind,page,door,kitchen)
            if key not in variations:
                variations.add(key)
                break
        else:
            raise ValueError('Repeated contents at '+address)
        title, label, note, goal = STORIES[kind]
        obj = (1.424,-.161,SILL+1.151)
        positioned(w,h,'object/'+kind,obj,scale)
        positioned(w,h,'memory/'+str(page),(1.691,.028,SILL+1.982),scale)
        positioned(w,h,'door/'+str(door),(0,0,SILL),scale)
        positioned(w,h,'kitchen/'+str(kitchen),(0,0,SILL),scale)
        for level in range(1,h['levels']):
            study = r.randrange(8)
            positioned(w,h,'study/'+str(study),(0,0,level*LEVEL+SILL),scale)
        memories[address] = dict(kind=kind,title=title,label=label,note=note,
            at=rnd(rotpt(vadd(obj,(0,0,.171)),h['yaw'],h['origin'],scale)),
            destination=nearest_sites(raw,h,goal))
    return memories

"""Furniture for the old picture house and the booking hall.
The brass star on the floor is the same motif as the projection booth.
"""
from rooms import *
from keepsakes import GILT, PAPER, STORIES
from civic import star
from precinct import RATTAN

AMBER = ('ffc36e',LIGHT)
MILK = ('ffe2a3',LIGHT)
ROUGE = ('9a2e3b',BRUSH)
OAK = ('704538',PLANK)
TURQUOISE = ('317675',TILE)
INK = ('142b46',LIME)


def compass(m,z=.127):
    # Low-relief terrazzo. The granite below the inlay is still the walk surface.
    m.post(0,0,z,.005,2.39,INK,56)
    for r in (2.33,2.167,1.077,.967,.329):
        m.loop((0,0,z+.008),r,.016,BRASS,56)
    for i in range(16):
        with m.at((0,0,z+.009),tau*i/16):
            out = 2.12 if i%4==0 else 1.624 if i%2==0 else 1.089
            for f in (-1,1):
                m.face([(.132,0,0),(out,0,0),(.552,f*.192,0)],GILT if f==1 else BRASS)
            m.post(2.25,0,.001,.003,.038,PAPER,9)
    m.post(0,0,z+.011,.005,.309,ROUGE,24)


def chandelier(m):
    m.post(0,0,6.207,.21,2.611,TEAL,32,2.805)
    m.post(0,0,6.162,.056,2.507,BRASS,32)
    m.post(0,0,6.136,.031,2.454,INK,32)
    m.post(0,0,5.298,.857,.078,BRASS,12)
    m.post(0,0,5.158,.24,.362,GILT,15,.327)
    m.ell((0,0,5.199),(.377,.377,.314),MILK,2)
    for i in range(24):
        a = tau*i/24
        with m.at((0,0,0),a):
            m.post(2.281,0,6.087,.05,.089,AMBER,9,.106)
            m.beam((.544,0,6.121),(2.033,0,6.121),.034,.022,GILT)
            if i%2: continue
            m.rod((1.608,0,6.161),(1.608,0,5.267),.018,BRASS)
            m.beam((.277,0,5.313),(1.622,0,5.177),.048,.052,GILT)
            m.post(1.608,0,5.157,.159,.189,BRASS,8,.101)
            m.post(1.608,0,4.712,.447,.121,MILK,8,.191)
            m.post(1.608,0,4.677,.053,.125,BRASS,8,.145)
            m.post(1.608,0,4.544,.147,.009,GILT,6,.126)
            for s in (-1,1):
                m.rod((1.608,.119*s,4.694),(1.608,.191*s,5.174),.009,BRASS,5)
    m.loop((0,0,5.195),1.604,.046,BRASS,24)
    m.loop((0,0,5.088),1.604,.02,BRASS,24)


def print_case(m, kind):
    # Posters are original drawings from this production. The headboard and
    # two dark red velvet wings hold them off the glazed doors.
    m.box((0,0,1.627),(2.384,.158,3.003),OAK,False)
    m.box((0,-.086,1.619),(2.271,.037,2.884),BRASS)
    m.box((0,-.107,1.617),(2.146,.036,2.779),ROUGE)
    for s in (-1,1):
        m.box((s*.968,-.146,1.633),(.053,.032,2.679),('ffd184',LIGHT))
    print_at(m,(0,-.147,1.682),1.769,2.031,STORIES[kind][0],INDIGO,'ffedcd','brush',
             sub='風 待 町',mode='woodcut/'+kind,lit=True)
    for x in (-.648,.648):
        m.beam((x,-.143,.434),(x*.369,-.143,.434),.062,.036,GILT)
    star(m,0,-.162,.433,.139,AMBER)


def popcorn(m,r):
    # Brass corn kettle on the rear counter, painted vent grille, open scoop
    # and striped paper tubs. The kettle itself is a revolved profile.
    box = ('aa2834',METAL)
    m.box((0,0,.142),(.982,.612,.276),box)
    m.box((0,0,.298),(.997,.629,.052),GILT)
    for s in (-1,1):
        for f in (-1,1):
            m.box((s*.46,f*.284,.83),(.043,.037,1.084),BRASS)
        m.box((0,s*.282,.344),(.96,.032,.059),CREAM)
    for j in range(12):
        m.box((-.413+.035*j,-.312,.157),(.018,.018,.116),DARK)
    for x in (.211,.335):
        m.rod((x,-.296,.149),(x,-.331,.149),.034,DARK,10)
        m.rod((x,-.33,.149),(x,-.344,.149),.023,AMBER if x<.3 else TEAL,8)
    m.rod((0,0,1.151),(0,0,1.48),.039,BRASS)
    m.post(0,0,.901,.209,.204,SILVER,14,.235)
    m.ell((0,0,.919),(.208,.208,.092),PANEL,2)
    m.post(0,0,1.105,.032,.249,BRASS,15)
    m.post(0,0,1.133,.075,.231,PEWTER,14,.067)
    m.rod((.167,0,.989),(.531,0,1.09),.019,SILVER,7)
    m.rod((.461,0,1.074),(.648,0,1.122),.034,OAK,9)
    m.box((0,0,1.399),(1.029,.689,.264),box)
    m.box((0,0,1.557),(1.092,.693,.063),BRASS)
    print_at(m,(0,-.347,1.405),.968,.218,'POPCORN',HANA,'aa2834','sign',mode='bare',lit=True)
    for x in (-.352,.354):m.box((x,0,1.236),(.051,.504,.073),MILK)
    m.ell((-.093,.021,.41),(.367,.216,.128),'db992f',1)
    for j in range(157):
        x,y=r.uniform(-.396,.396),r.uniform(-.21,.21)
        z=.377+max(0,.178*(1-(x/.37)**2-(y/.237)**2))+r.uniform(-.022,.029)
        m.ell((x,y,z),(.046,.043,.048),r.choice((PAPER,GOLD,'f6cb72','ffedaf')),0)
    for i in range(3):
        with m.at((-.896+i*.206, .086-i*.081,0)):
            m.post(0,0,0,.246,.085,PAPER,18,.114)
            for j in range(9):
                with m.at((0,0,0),tau*j/9):
                    m.face([(-.014,-.087,0),(.014,-.087,0),(.019,-.116,.246),(-.019,-.116,.246)],RED)
            for j in range(8):
                m.ell((.072*sin(2.45*j),.07*cos(2.45*j),.249+j*.005),(.042,.041,.043),r.choice((CREAM,GOLD)),0)


PEWTER='88999e'


def lobby():
    m = Mesh()
    r = rng('cinematheque')
    with m.at((1,-5.27,0)):
        compass(m)
        chandelier(m)
    # Inlaid dividing strips lead to the side aisles, away from the serving counter.
    for s in (-1,1):
        for f in (0,1):
            x = 1+s*(9.731+f*.17)
            m.beam((x,-2.066,.131),(x,-5.078,.131),.042,.006,BRASS)
            m.beam((x,-5.078,.131),(1+2.64*s,-5.078+f*.17,.131),.042,.007,BRASS)
        for i,kind in enumerate((('nightsky','boat','cat') if s<0 else ('railcar','bough','cinema'))):
            with m.at((1+s*(1.8+i*4.011 if i!=2 else 13.718),-1.952,0)):
                print_case(m,kind)
        # Fluted archway, exit downlight and a ribbon of antique bulbs.
        x = 1+s*9.741
        for f in (-1,1):
            a = x+1.749*f
            m.box((a,-1.86,1.623),(.228,.33,3.245),OAK)
            m.box((a,-2.043,1.625),(.063,.034,3.239),GILT)
        m.box((x,-1.924,3.108),(3.606,.311,.192),ROUGE)
        for j in range(17):
            m.ell((x-1.58+j*.198,-2.114,3.102),(.052,.043,.052),AMBER,0)
        for y in (-9.011,-1.947):
            for h in (4.275,4.407,5.043):
                m.box((1+s*7.577,y,h),(15.137,.121,.061),GILT)
        # Cabinets beneath the original counters and a glowing transom.
        x = 1+s*9.735
        m.box((x,-7.239,.694),(6.411,.071,.936),OAK,False)
        for j in range(26):
            m.box((x-3.086+j*.247,-7.293,.681),(.058,.053,.831),CEDAR)
        m.box((x,-7.308,.319),(6.504,.082,.078),BRASS)
        for f in (-1,1):
            m.post(x+2.751*f,-6.592,1.159,2.334,.047,BRASS)
            m.post(x+2.751*f,-6.592,3.906,2.512,.017,BRASS)
        m.box((x,-6.563,3.667),(5.964,.296,.639),ROUGE)
        m.box((x,-6.573,3.356),(6.025,.318,.059),GILT)
        m.box((x,-6.573,3.977),(6.025,.318,.057),GILT)
        for a in (-1,1):
            with m.at((x,-6.563,3.669),pi if a>0 else 0):
                print_at(m,(0,-.155,0),4.992,.463,'ポップコーン   ・   ラムネ' if s<0 else '切 符   ・   パンフレット',
                    PAPER,'993544','brush',mode='bare',lit=True)
        with m.at((x,-4.743,5.938)):
            for a in (-1,1):
                m.beam((a*2.177,0,.471),(a*2.177,0,-.638),.065,.058,BRASS)
            m.box((0,0,-.652),(4.437,.16,.078),GILT)
            m.box((0,0,-.709),(4.243,.151,.066),AMBER)
        for a in (-1,1):
            for j in range(4):
                z = 1.481+j*.302
                m.box((x+1.331*a,-8.726,z),(2.558,.511,.064),TIMBER)
                for i in range(11):
                    xx = x+1.331*a-1.09+.216*i
                    c = r.choice(('374d6a','499d80','df9d44','e4835e','d7cba5'))
                    if s<0:
                        m.post(xx,-8.693,z+.038,.162,.064,c,8)
                        m.post(xx,-8.693,z+.196,.059,.063,c,8,.027)
                        m.post(xx,-8.693,z+.242,.046,.027,GOLD,7)
                        m.post(xx,-8.693,z+.064,.092,.065,CREAM,8)
                    else:
                        m.box((xx,-8.713,z+.154),(.202,.256,.248),('b88161',BOARD),top=LIGHTWOOD)
                        m.box((xx,-8.571,z+.152),(.141,.037,.082),CREAM)
                        m.box((xx,-8.549,z+.152),(.048,.009,.046),BRASS)
            m.box((x+1.331*a,-8.819,.828),(2.562,.397,1.333),OAK,False)
    # Mounted against the back wall with a gap around the glass splash guard.
    m.box((-8.757,-8.04,.671),(2.224,.774,1.091),RED,False,top=BRASS)
    with m.at((-8.757,-8.04,1.217),pi): popcorn(m,r)
    return m

def auditorium():
    m = Mesh()
    r = rng('the last screening')
    # A functioning aisle, hidden lighting below the cornices and a fixed
    # projection booth above the last row. Clear of the seat sight lines.
    m.box((1,.117,6.871),(9.375,2.983,3.756),INK)
    for h in (4.946,5.217,8.625):
        m.box((1,.146,h),(9.612,3.152,.084),GILT)
    for k in (-1,0,1):
        m.box((1+k*2.566,1.642,6.416),(1.631,.083,.84),GILT)
        m.box((1+k*2.566,1.707,6.416),(1.461,.055,.686),DARK)
        if k:
            for j in range(6):
                m.box((1+k*2.566,1.735,6.118+j*.116),(1.393,.053,.035),PANEL)
        else:
            m.rod((1,1.717,6.419),(1,1.96,6.419),.252,BRASS,16,.239)
            m.rod((1,1.96,6.419),(1,2.01,6.419),.197,('ffe9b9',GLINT),19)
    m.box((1,8.776,10.962),(29.973,19.622,.031),INK)
    for s in (-1,1):
        x = 1+s*12.406
        for dx in (0,.15,.273):
            m.box((x+s*dx,8.536,10.909),(.056,18.796,.04),BRASS)
        m.box((x+s*.342,8.536,10.877),(.026,18.796,.04),('ba8043',LIGHT))
        for j in range(13):
            y = .286+j*1.415
            m.rod((1+s*14.856,y,10.863),(1+s*12.290,y,10.863),.052,OAK)
            m.ell((x,y,10.849),(.051,.051,.082),AMBER,0)
        for h,c in ((.307,BRASS),(.355,AMBER),(1.991,BRASS),(2.147,BRASS),(10.488,OAK),(10.644,GILT)):
            m.box((1+15.309*s,8.978,h),(.177,19.294,.059),c)
    for j in range(171):
        x,y=r.uniform(-10.91,12.9),r.uniform(2.251,17.974)
        a = r.choice((.028,.016,.025,.043))
        m.ell((x,y,10.931),(a,a,.026),('fbd9a5' if j%3==0 else '7ca6cd',LIGHT),0)
    # Projected panel is at y=18.771. Frame it without covering the image.
    for z in (.965,10.101,10.233):
        m.box((1,18.69,z),(22.316,.093,.056),GILT)
    for s in (-1,1):
        for j in range(3):
            m.box((1+s*(10.881+j*.119),18.693,5.602),(.056,.086,9.323),BRASS)
        for j in range(4):
            x = 1+s*(2.516+3.114*j)
            m.box((x,17.688,.37),(1.55,.055,.217),OAK)
            for k in range(7):
                m.box((x-.621+k*.207,17.651,.379),(.139,.033,.043),('e7ad5f',LIGHT))
        for j in range(10):
            z=.128+.147*(9-j)
            y=3.371+j*1.199
            # Nickel-plated number tabs on aisle seats, from A to J.
            m.box((1+s*.986,y-.127,z+.38),(.026,.163,.108),GILT)
            m.box((1+s*.967,y-.127,z+.38),(.017,.085,.032),BRONZE)
    return m


def machine(m,c):
    m.box((0,0,.812),(.814,.661,1.611),('e4e2cf',METAL),False)
    m.box((0,-.344,.822),(.798,.049,1.548),c)
    for s in (-1,1):m.box((.369*s,-.374,.914),(.043,.063,1.349),BRASS)
    m.box((0,-.371,1.194),(.613,.021,.444),IRON)
    m.box((0,-.384,1.197),(.56,.012,.386),('abdfe1',LIGHT))
    for i in range(3):
        for j in range(4):
            x,y=-.199+j*.132,1.089+i*.101
            m.box((x,-.399,y),(.12,.019,.083),INDIGO if i%2==0 else TEAL)
            m.box((x,-.412,y),(.067,.009,.017),HANA)
    m.box((0,-.422,.848),(.647,.146,.181),PANEL)
    for i in range(6):
        x=-.255+i*.1
        m.box((x,-.501,.858),(.088,.016,.087),PAPER if i!=4 else WARM)
    m.box((0,-.407,.642),(.484,.081,.092),DARK)
    m.box((0,-.451,.642),(.368,.007,.017),('bcef78',LIGHT))
    m.box((0,-.504,.526),(.612,.284,.044),BRONZE)
    m.box((0,-.476,.584),(.184,.142,.014),PAPER)
    m.box((0,-.402,.193),(.62,.041,.167),IRON)
    for j in range(4): m.box((0,-.429,.141+j*.036),(.534,.019,.014),SILVER)
    m.box((0,-.137,1.731),(.76,.318,.267),DARK)
    print_at(m,(0,-.3,1.731),.718,.23,'きっぷ',PAPER,TEAL,'round',mode='bare',lit=True)


def concourse():
    m = Mesh()
    # A raised railway map with a ticket pair and two stamp pads in the hall.
    with m.at((-3.95,-2.43,.127)):
        for j in (-1,1):
            with m.at((.566*j,9.987,0)):
                machine(m,TEAL if j<0 else BLUE)
            m.post(1.36*j,10.298,0,2.931,.045,BLACKWOOD)
            m.rod((1.36*j,10.298,2.698),(1.36*j,9.979,2.881),.036,BRASS)
        m.box((0,10.087,2.476),(3.181,.163,1.041),OAK,False)
        m.box((0,9.996,2.483),(3.047,.035,.943),('e5e7c7',GLINT))
        m.box((0,9.968,2.433),(2.382,.033,.064),TEAL)
        for i,name in enumerate(('朝市前','風待町','東浜','白砂')):
            x=(i-1.5)*.773
            m.rod((x,9.96,2.433),(x,9.935,2.433),.088,RED if i==1 else TEAL,12)
            m.rod((x,9.934,2.433),(x,9.929,2.433),.045,PAPER,12)
            print_at(m,(x,9.957,2.692),.634,.267,name,INDIGO,'e5e7c7','sign',mode='bare',lit=True)
            m.box((x,9.96,2.183),(.308,.014,.056),RED if i==1 else TEAL)
        # Under the dormer are covered station lamps and the truss purlins.
        for x in (-10.616,0,10.616):
            for y in (1.403,8.352):
                m.box((x,y,5.105),(10.611,.188,.206),TIMBER)
                for f in (-1,1):
                    m.beam((x+4.65*f,y,5.086),(x+5.297*f,y,4.174),.134,.141,BLACKWOOD)
                    m.post(x+1.242*f,y,3.929,1.161,.019,BRASS)
                m.box((x,y,3.886),(2.718,.461,.154),TEAL)
                m.box((x,y,3.802),(2.566,.373,.057),MILK)
        for f in (-1,1):
            x = 2.39*f
            # A rolling date stamp and several old card tickets at the counter.
            for i in (-1,1):
                m.box((x+i*.21,-.236,1.237),(.184,.103,.021),OAK)
                m.box((x+i*.21,-.241,1.254),(.166,.099,.016),SEAL)
                m.post(x+i*.21,-.241,1.262,.075,.025,BRASS,9)
                m.ell((x+i*.21,-.241,1.369),(.051,.051,.053),BLACKWOOD,1)
            for k in range(3):
                with m.at((x,-.316,1.231+k*.009),k*.158):
                    m.box((0,0,0),(.114,.062,.008),CREAM)
                    m.box((.032,0,.005),(.011,.064,.004),TEAL)
        # The wall clock and timber ticket validations can be seen from either bank.
        for s in (-1,1):
            for j in range(8):
                x = s*(.88+j*.47)
                m.box((x,7.526,2.924),(.364,.167,.132),TIMBER)
            m.post(s*3.645,7.526,3.,2.161,.018,BRASS)
        m.box((0,7.526,3.296),(7.658,.159,.672),TEAL)
        for a in (0,pi):
            with m.at((0,7.526,3.296),a):
                print_at(m,(0,-.089,0),6.991,.59,'汐風電鉄   ・   海岸線',PAPER,TEAL,'brush',
                    sub='S H I O K A Z E   R A I L W A Y',mode='bare',lit=True)
    return m


BLUE='467e98'


def tea_veranda():
    """A split rise from the tea rows up to the veranda and two geta shelves."""
    m = Mesh()
    with m.at((-4.068,-1.246,0)):
        # The centre column bears the roof. Keep both lanes clear beside it.
        for side in (-1,1):
            x = 1.319*side
            m.box((x,-.293,.067),(2.422,.619,.148),('968d80',STONE),True)
            for i in range(3):
                m.box((x,-.49+i*.194,.143),(2.422,.181,.013),('c0ae97',STONE))
            m.box((x,-.632,.125),(2.371,.056,.048),OAK)
            for u in (-1.,1.):
                m.box((x+u*.95,-.639,.117),(.066,.057,.061),BRASS)
            for j in range(2):
                with m.at(((1.773+.377*j)*side,-.31,.152),side*(.123-.19*j)):
                    for foot in (-1,1):
                        with m.at((.071*foot,.0,0),foot*.077):
                            for v in (-1,1):
                                m.box((0,.079*v,.023),(.099,.018,.046),OAK)
                            m.box((0,0,.057),(.109,.248,.029),RATTAN)
                            m.line([(-.048,-.073,.069),(0,.004,.129),(.046,-.071,.069)],.009,
                                   INK if j==1 else ROUGE,6)
                            m.rod((0,.004,.129),(0,.077,.069),.008,ROUGE)
            # One small paper lantern at either side for the late tea service.
            with m.at((side*2.178,.488,.28)):
                m.box((0,0,.066),(.386,.391,.13),OAK,False)
                m.box((0,0,.358),(.308,.3,.468),MILK,False)
                for u in (-1,1):
                    for v in (-1,1):m.box((.152*u,.15*v,.407),(.022,.022,.611),BLACKWOOD)
                for i in range(4):
                    m.box((0,0,.178+i*.132),(.333,.326,.013),OAK,False)
                m.box((0,0,.618),(.419,.412,.063),BLACKWOOD)
                print_at(m,(0,-.152,.373),.216,.221,'茶','80543b','ffe2a3','brush',mode='bare',lit=True)
    # The low tables face the sea. Set out matcha bowls and nerikiri on lacquer.
    for y in (4.337,8.192):
        for i,x in enumerate((-11.321,-7.786,-.134,3.721)):
            with m.at((x,y,.482),.08*(i-2)):
                m.box((0,0,.013),(.673,.432,.026),BLACKWOOD)
                for side in (-1,1):m.box((0,.206*side,.028),(.674,.022,.017),ROUGE)
                m.post(-.143,0,.026,.034,.058,TURQUOISE,18,.083)
                m.post(-.143,0,.06,.082,.083,TURQUOISE,18,.099)
                m.loop((-.143,0,.142),.098,.006,CREAM,21)
                m.post(-.143,0,.141,.002,.087,'879846',20)
                m.post(.125,.01,.026,.019,.119,ROUGE,18,.136)
                for j in range(6):
                    a = tau*j/6
                    m.ell((.125+.032*cos(a),.01+.032*sin(a),.072),(.031,.032,.034),
                          ('f7b0ba','ffd470','c4da86','ffefd5')[i],1)
                m.ell((.125,.01,.098),(.021,.021,.011),'ffcf55',1)
                m.rod((.197,-.113,.052),(.271,.153,.054),.008,RATTAN,6,.003)
    return m


def amenities(w,raw):
    for site in raw['precincts']:
        kind = site['kind']
        if kind=='tea':
            w.put('public/engawa',tea_veranda(),'craft',site['id'],'foyer',9,site['center'],site['yaw'])
            for x in (-6.246,-1.89):
                w.light(rotpt((x,-1.12,.74),site['yaw'],site['center']),'ffcc72',21,.27)
            continue
        if kind not in ('cinema','station'):continue
        pieces = [('lobby',lobby),('hall',auditorium)] if kind=='cinema' else [('concourse',concourse)]
        for title,fn in pieces:
            w.put('public/'+title,fn(),'craft',site['id'],'foyer',9,site['center'],site['yaw'])
        if kind=='cinema':
            for p,energy in [((1,-5.27,4.612),206),((-9.1,-5.116,2.888),136),((10.18,-5.27,2.881),124)]:
                w.light(rotpt(p,site['yaw'],site['center']),'ffd898',energy,.88)
        else:
            w.light(rotpt((-3.95,6.689,2.814),site['yaw'],site['center']),'ffe49d',149,.571)

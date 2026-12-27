"""Store-specific display cases and service equipment. Counter, sign and
merchandise have separate kits, so a change of tenant need not move a wall."""
from rooms import *

SPECIALS={
    'noodle':('中華そば','餃子','冷やし中華','おにぎり','焼きそば'),
    'ramen':('醤油らーめん','塩バター','海老そば','つけ麺','味噌らーめん'),
    'soba':('ざる蕎麦','たぬき蕎麦','天ざる','月見そば','おろし蕎麦'),
    'sushi':('にぎり','上巻き','いなり','ばらちらし','玉子'),
    'diner':('しらす丼','海老フライ','親子丼','玉子焼き','さば塩焼き'),
    'bento':('幕の内','のり弁','おむすび','鶏そぼろ','梅ごはん'),
    'cafe':('炭火珈琲','カフェオレ','珈琲ゼリー','メロンソーダ','プリン'),
    'tea':('玉露','みかん茶','抹茶','ほうじ茶','かき氷'),
    'ice':('あまおう','氷みかん','いちごミルク','宇治金時','レモン氷'),
    'tofu':('木綿豆腐','手揚げ','絹ごし','ごま豆腐','すくい豆腐'),
    'candy':('桜餅','水ようかん','みたらし','草だんご','いちご大福'),
    'bakery':('塩パン','カレーパン','桜あんぱん','食パン','バゲット'),
    'tavern':('本日の刺身','枝豆','冷やっこ','海鮮焼き','串盛り')}
CERAMICS=('85c7b5','184d73','d98f61','b93831','f2f4ee')
CUSTOMS={
    'post':('小包　切手','b6372c'),'townhall':('住民窓口','276354'),'police':('道案内','25405d'),
    'bank':('預金　振込','285969'),'fire':('消防団','ac4031'),'vet':('どうぶつ診療','447676'),
    'pharmacy':('お薬手帳','317665'),'care':('デイケア','467466'),'clinic':('診察受付','387083'),
    'dental':('歯科受付','4a90aa'),'bath':('男湯　女湯','255579'),'hotel':('帳　場','734931'),
    'sports':('一礼','285683'),'nursery':('ひよこ組','ce694c'),'laundry':('両替','407489')}


def bread(m,x,y,z,i):
    m.ell((x,y,z+.062),(.169,.09,.071),('cc7337','e8974d','efa658')[i%3],2)
    for s in (-1,0,1):
        a=x+s*.074
        m.line([(a-.019,y-.059,z+.109),(a,y,z+.135-.006*abs(s)),(a+.021,y+.053,z+.113)],.009,'ffda88',5)


def dish(m,p,use,r):
    with m.at(p):
        c=r.choice(CERAMICS)
        if use in ('ramen','noodle','soba'):
            # Wheel-thrown donburi, two blue bands, a vermilion comb pattern.
            m.post(0,0,0,.019,.078,INDIGO,32)
            m.post(0,0,.018,.019,.072,c,32,.094)
            m.rod((0,0,.037),(0,0,.11),.094,HANA,32,.151,caps=False)
            m.loop((0,0,.11),.15,.0065,HANA,40)
            for rad,h in ((.105,.051),(.11,.057),(.145,.101)):
                m.loop((0,0,h),rad,.0017,INDIGO,32)
            for i,(cx,cy) in enumerate(circle(32)):
                with m.at((0,0,0),i*tau/32):
                    m.rod((.117,-.003,.062),(.14,.003,.092),.0021,RED,4)
                    m.rod((.125,.005,.073),(.14,.009,.092),.0013,RED,4)
            soup='9a5026' if use=='ramen' else 'b97132'
            m.post(0,0,.098,.008,.146,soup,32)
            for j in range(7):
                def strand(t):
                    a=t*1.3*pi+.78*j
                    r=.039+.0114*j+.009*sin(12.566*t+.56*j)
                    return (.006+r*cos(a),-.011+r*sin(a),.107+.0048*sin(23.84*t+j))
                m.line([strand(k/27) for k in range(28)],.0035,'f6cb78',6)
            # Egg, roasted pork with a fat spiral and fine green onion.
            m.ell((.071,.043,.11),(.052,.043,.019),'fff6de',2)
            m.ell((.069,.041,.125),(.029,.023,.009),'f69223',2)
            m.ell((.058,.034,.133),(.007,.004,.0014),'ffdd6c',1)
            x=-.027;y=.069
            m.post(x,y,.106,.018,.051,'993e26',21,.054)
            m.post(x,y,.124,.004,.049,'e6a272',21)
            m.line([(x+(.006+i*.0014)*cos(i*.496),y+(.006+i*.0014)*sin(i*.496),.128) for i in range(29)],.0035,'fff0cc',6)
            for j in range(16):
                x=.032*cos(j*2.4);y=.032*sin(j*2.4)
                m.loop((x-.086,y-.009,.116+.0012*j),.011,.0037,('548d4a','7cba62','98cd67')[j%3],8)
            if use!='soba':
                for k in range(2):
                    with m.at((-.104+k*.103,.073+.051*k,.107),.875-.921*k):
                        m.face([(-.037,-.014,0),(.037,-.019,0),(.038,.023,.091),(.012,.02,.093),(-.037,.022,.086)],'293b33')
                        for j in range(4):
                            x=-.025+j*.016
                            m.rod((x,-.018,.005),(x,.019,.086),.0008,'515736',4)
            for j in range(32):
                x,y=cos(j*2.39),sin(j*2.39)
                a=.123+.012*cos(j*5.43)
                m.post(a*x,a*y,.106,.00065,.0036+.0017*sin(j*1.72),'ffbf5f',6)
            for s in (-1,1):
                m.rod((-.174,-.075+s*.011,.123),(.197,-.082+s*.013,.123),.0037,TIMBER,8,.006)
                for i in range(2):
                    m.rod((.162+.008*i,-.0814+s*.013,.123),(.165+.008*i,-.08146+s*.013,.123),.0061,BRASS,8)
            return
        m.post(0,0,.002,.026,.152,c,20,.173)
        m.post(0,0,.028,.005,.165,HANA,20)
        if use in ('sushi','tavern','diner','bento','tofu'):
            for j in range(3):
                y=(j-1)*.072
                m.ell((0,y,.061),(.076,.037,.031),HANA)
                tint='f8edd5' if use=='tofu' else ('fb7c51','d9493d','eeb545')[j]
                m.box((0,y,.092),(.16,.064,.024),tint)
                if j==2:m.box((0,y,.101),(.043,.067,.028),DARK)
                else:
                    for t in (-1,0,1):m.rod((t*.04-.017,y-.03,.105),(t*.04+.017,y+.031,.105),.0028,'fdd9ab',4)
            return
        if use=='bakery':bread(m,0,0,.033,r.randrange(3))
        elif use in ('cafe','ice'):
            m.post(0,0,.033,.002,.095,'b75b2c',32)
            tone='ffdc8c' if use=='cafe' else '9fe6dc'
            m.post(0,0,.035,.09,.066,tone,24,.051)
            m.post(0,0,.125,.007,.051,'9f401c',24,.049)
            for k in range(9):
                u=k*tau/9
                x,y=cos(u),sin(u)
                length=.008+.017*(.5+.5*sin(k*2.79))
                m.rod((x*.05,y*.05,.125),(x*(.05+length*.159),y*(.05+length*.159),.125-length),
                      .0068,'ba5429',7,.0022)
                m.ell((.027*x,.027*y,.143),(.024,.023,.018+sin(u)*.002),HANA,2)
                m.ell((.018*x,.018*y,.155),(.023,.022,.016),'fff9e9',2)
            m.ell((0,0,.179),(.023,.023,.025),'cd2a23',2)
            m.ell((-.008,-.018,.189),(.004,.003,.004),'fff8d6',1)
            m.line([(0,0,.198),(.003,0,.207),(.011,0,.214),(.024,.004,.224)],.0013,'5b7339',5)
            # Silver teaspoon rests alongside the pudding.
            m.ell((.111,0,.043),(.019,.03,.0042),SILVER,2)
            m.rod((.111,-.017,.042),(.141,-.134,.043),.0041,SILVER,7,.0064)
        else:
            m.rod((-.072,-.15,.044),(.081,.117,.044),.005,TIMBER)
            for k,colour in enumerate(('86ae62','fff0db','f29ca7')):
                m.ell(((k-1)*.038,(k-1)*.061,.067),(.042,.038,.042),colour,1)


def food(m,use,r):
    # Split cedar cards slide into a channel above the counter. Their text
    # follows the menu of the tenant under the awning.
    labels=SPECIALS[use]
    m.box((-1.433,2.661,2.519),(4.891,.115,.196),BLACKWOOD)
    for j,label in enumerate(labels):
        x=-3.328+j*.577
        m.box((x,2.602,2.178),(.302,.049,.861),LIGHTWOOD)
        print_at(m,(x,2.575,2.182),.276,.812,label,BLACKWOOD[0],'f9deb2','brush',vert=True,mode='bare')
        m.rod((x,2.568,2.545),(x,2.559,2.545),.012,BRONZE)
        # The inner three stools have place settings.
        if j in (1,3):
            m.box((x,1.861,.966),(.664,.473,.008),('80513b',PLANK))
            dish(m,(x,1.834,.974),use,r)
            cup(m,x+.226,1.774,.974,TEAL)
    if use in ('tavern','sushi','ramen','noodle','soba','diner','bento'):
        for j in range(4):
            x=-3.411+j*.119
            m.post(x,1.994,.968,.154,.052,('394d47','951f13','f5e8ca','cf5c30')[j],11)
            m.post(x,1.994,1.118,.053,.031,IRON,9)
        m.post(.113,2.002,.969,.157,.086,TIMBER,14)
        for j in range(16):
            x=r.uniform(.062,.164);y=r.uniform(1.953,2.05)
            m.rod((x,y,1.05),(x+(x-.112)*.56,y,1.287+r.random()*.087),.006,CEDAR,5)
    else:
        # Tray rack, glass ends and a stepped shelf of pastries in the bay.
        with m.at((-3.783,2.861,0),pi/2):
            m.box((0,0,.387),(1.638,.658,.774),CEDAR,False)
            for j in range(3):
                h=.798+j*.316
                m.box((0,0,h),(1.664,.681,.048),LIGHTWOOD)
                if j==2:continue
                for k in range(4):
                    x=(k-1.5)*.389
                    if use=='bakery':
                        for s in (-1,1):bread(m,x,.122*s,h+.031,j+k)
                    else:dish(m,(x,0,h+.031),use,r)
            for s in (-1,1):
                m.box((s*.813,0,1.124),(.026,.683,.636),GLAZED)
                m.box((s*.815,-.336,1.124),(.034,.034,.639),BRASS)
    for x,y in [(-2.881,-2.633),(1.629,-.081)]:
        dish(m,(x-.197,y,.726),use,r)
        m.box((x+.131,y+.284,.751),(.249,.157,.048),TEAL)
        print_at(m,(x+.131,y+.284,.778),.207,.112,'お品書き',CREAM,TEAL,'brush',mode='bare',flat=True)
    if use=='cafe':
        with m.at((.362,2.365,.966)):
            m.box((0,0,.232),(.926,.428,.457),SILVER,top=DARK)
            m.box((0,-.221,.126),(.819,.216,.236),DARK)
            for j in range(3):
                a=(j-1)*.242
                cup(m,a,-.251,.254,CREAM)
                m.rod((a,-.241,.367),(a,-.241,.408),.034,BRONZE)
                m.rod((a,-.224,.398),(a+.127,-.326,.398),.014,IRON)
    else:
        for x in (-.207,.404):m.rod((x,2.485,2.434),(x,2.499,2.849),.013,BRONZE)
        m.box((.101,2.489,2.238),(.917,.196,.473),('785541',BOARD))
        print_at(m,(.101,2.389,2.238),.854,.397,'営業中',HANA,'9e3330','brush',lit=True)


def barber(m):
    # A shallow stair-side bay, an adjustable chair and a proper looking glass.
    with m.at((1.664,-.591,0)):
        m.post(0,0,0,.102,.404,IRON,18,.228)
        m.post(0,0,.102,.352,.139,SILVER,16)
        m.box((0,0,.486),(.693,.689,.143),SEAL)
        m.box((0,-.256,.853),(.664,.163,.686),'973841')
        m.post(0,-.258,1.179,.156,.042,SILVER)
        m.box((0,-.266,1.359),(.407,.16,.167),SEAL)
        for s in (-1,1):
            m.box((s*.344,.027,.664),(.086,.54,.08),DARK)
            m.rod((s*.34,.22,.646),(s*.34,.22,.509),.032,IRON)
            m.rod((s*.193,.29,.46),(s*.193,.68,.153),.023,SILVER)
        m.box((0,.706,.145),(.553,.206,.039),DARK)
        m.block((0,.184,.67),(.819,1.32,1.364))
        m.box((0,1.057,1.184),(1.167,.082,1.912),BRASS,False)
        m.box((0,1.002,1.381),(1.053,.04,1.208),('c0e2df',MIRROR))
        m.box((0,.83,.787),(1.22,.381,.047),TIMBER)
        for j in range(4):
            m.post(-.476+.174*j,.795,.813,.178,.044,DRINKS[j],12)
            m.post(-.476+.174*j,.795,.989,.039,.027,IRON,9)
        m.box((0,1.007,2.159),(1.228,.104,.081),('fff4d6',LIGHT))


def display(m,use,r):
    # The north wall of a small shop is reserved for the till. Specialty
    # equipment fits in the south window without taking the return-stair aisle.
    if use=='barber':
        barber(m)
        return
    if use in CUSTOMS:
        label,col=CUSTOMS[use]
        m.box((-2.505,2.373,1.887),(1.553,.067,.505),DARK)
        print_at(m,(-2.505,2.335,1.887),1.472,.446,label,CREAM,col,'sign',lit=True)
        if use in ('post','townhall','police','bank','fire'):
            for j in range(3):
                for k in range(4):
                    x=-3.073+j*.271
                    z=.784+k*.04
                    m.box((x,-2.193,z),(.228,.349,.039),SPINES[(j+k)%7])
                    m.box((x,-2.197,z+.019),(.21,.339,.008),CREAM)
            if use=='fire':
                for j in range(3):
                    x=-3.83+.36*j
                    m.post(x,1.218,0,.647,.125,SEAL,12,.117)
                    m.post(x,1.218,.649,.142,.041,DARK)
                    m.rod((x-.076,1.218,.762),(x+.106,1.218,.82),.026,SILVER,6)
                    m.line([(x-.027,1.21,.753),(x-.157,1.215,.629),(x-.173,1.136,.29)],.02,DARK)
            else:
                with m.at((-3.917,.126,.426),pi/2):
                    m.box((0,0,.574),(1.577,.389,1.141),TIMBER,False)
                    for j in range(5):
                        for k in range(4):
                            x=(j-2)*.299;z=.161+.273*k
                            m.box((x,-.211,z),(.28,.028,.258),col)
                            m.box((x,-.237,z+.053),(.137,.016,.037),HANA)
                            m.box((x,-.234,z-.064),(.069,.018,.024),BRASS)
        if use in ('bath','hotel','laundry'):
            for i in range(7):
                x=1.356+.122*i
                m.box((x,1.217,.683),(.091,.095,1.349),TIMBER)
                m.box((x,1.217,1.028),(.101,.117,.386),('ffcc83',LIGHT))
            m.block((1.707,1.216,.641),(.842,.119,1.269))
        return
    if use in ('flower','florist','orchard'):
        bench(m,1.561,-.777,0,1.39)
        for j in range(3):
            vase(m,(1.118+.436*j,-.773,.478),DRINKS[j],r)
        return
    if use in ('market','grocer','fruit','convenience','fish','hardware'):
        table(m,(-2.673,-3.879,0),2.227,.736,.652,LIGHTWOOD)
        for j in range(3):
            x=-3.389+.717*j
            with m.at((x,-3.882,.656)):
                m.box((0,0,.044),(.68,.618,.091),TIMBER)
                for side in (-1,1):
                    m.box((side*.319,0,.123),(.046,.619,.122),LIGHTWOOD)
                    m.box((0,side*.295,.126),(.631,.026,.136),LIGHTWOOD)
                for y in (-.18,0,.18):
                    if use=='fish':
                        m.ell((0,y,.142),(.211,.069,.07),'91bcca',1)
                        m.ell((.148,y-.044,.175),(.016,.017,.018),DARK)
                        m.face([(-.153,y,.158),(-.292,y-.081,.157),(-.277,y+.083,.144)],PANEL)
                    else:
                        for x1 in (-.208,-.067,.067,.208):
                            if use=='hardware':
                                m.post(x1,y,.09,.136,.061,SILVER,9)
                                m.post(x1,y,.226,.079,.032,IRON,7)
                                m.loop((x1,y,.293),.064,.013,SEAL,9)
                            else:
                                m.ell((x1,y,.157),(.07,.082,.071),('ef872d','dd4a33','80ac46')[j],1)
                                petal(m,(x1,y,.223),.066,.032,r.random()*tau,.54,'649b43')
        return
    if use=='record':
        # Three listening stations with exposed vinyl, labels and a tone arm.
        table(m,(-2.685,-3.837,0),2.311,.705,.813,BLACKWOOD)
        for j in range(3):
            x=-3.441+j*.753
            m.box((x,-3.838,.859),(.605,.479,.097),TEAL)
            m.post(x-.053,-3.855,.909,.024,.214,SILVER,24)
            m.post(x-.053,-3.855,.935,.009,.199,DARK,32)
            m.post(x-.053,-3.855,.944,.003,.074,DRINKS[j],16)
            m.rod((x+.199,-3.684,.968),(x+.084,-3.878,.954),.012,BRASS)
        return
    if use in ('pottery','tailor','camera','repair','bike','garage','tool'):
        if use in ('garage','bike'):
            with m.at((1.698,-1.4,.061),pi/2):
                bike(m,SEAL)
            m.block((1.698,-1.4,.526),(.667,2.05,1.052))
        elif use=='tailor':
            for s in (-1,1):m.post(1.715,-1.232+s*.942,0,1.777,.027,IRON)
            m.rod((1.715,-2.174,1.744),(1.715,-.29,1.744),.032,IRON)
            for k in range(10):
                y=-2.04+.171*k
                m.rod((1.715,y,1.742),(1.715,y,1.607),.011,BRONZE)
                for side in (-1,1):
                    m.rod((1.715,y,1.607),(1.715+side*.216,y,1.533),.014,CEDAR)
                m.box((1.715,y,1.181),(.414,.083,.706),(r.choice(FABRICS),BRUSH))
            m.block((1.714,-1.233,.872),(.543,2,1.744))
        else:
            table(m,(1.763,-1.511,0),1.268,1.363,.722,BLACKWOOD)
            if use=='camera':
                for j in (-1,1):
                    x=1.758+.287*j
                    m.box((x,-1.51,.824),(.286,.176,.204),IRON,top=SILVER)
                    m.rod((x,-1.591,.835),(x,-1.778,.835),.086,DARK,16)
                    m.rod((x,-1.78,.835),(x,-1.789,.835),.072,('7799ba',MIRROR),16)
            elif use=='pottery':
                m.post(1.757,-1.511,.722,.068,.469,CEDAR,28)
                for k in range(8):
                    m.post(1.757,-1.511,.79+k*.056,.057,.146+.037*sin(k*.844),'9a5447',18,.146+.037*sin((k+1)*.844))
            else:
                m.box((1.462,-1.669,.783),(.451,.401,.115),SEAL,top=DARK)
                for y in (-1.89,-1.693,-1.454):
                    m.rod((1.969,y,.761),(2.299,y,.767),.024,SILVER,7)
                    m.loop((2.299,y,.765),.056,.016,SILVER,11)
        return
    if use in ('music','piano','radio'):
        table(m,(1.748,-1.273,0),1.232,.827,.765,BLACKWOOD)
        for side in (-1,1):
            x=1.737+side*.431
            m.box((x,-1.172,1.031),(.277,.327,.528),DARK)
            m.rod((x,-1.327,.949),(x,-1.365,.949),.104,IRON,16)
            m.rod((x,-1.33,1.164),(x,-1.366,1.164),.061,BRASS,12)
        if use=='radio':
            m.post(1.621,-1.299,.765,.431,.016,SILVER)
            m.ell((1.62,-1.298,1.221),(.063,.069,.103),IRON,1)
            m.box((1.744,-1.663,.896),(.48,.062,.133),SEAL)
            print_at(m,(1.744,-1.696,.896),.469,.119,'ON AIR',HANA,SEAL,'sign',lit=True)
        else:
            m.post(1.743,-1.247,.765,.53,.023,DARK)
            m.box((1.743,-1.247,1.293),(.394,.055,.267),TIMBER)
            for j in range(2):
                m.box((1.651+.188*j,-1.28,1.302),(.179,.013,.227),HANA)
                for k in range(3):m.box((1.651+.188*j,-1.294,1.226+k*.06),(.152,.008,.009),DARK)
        return
    if use in ('book','studio','stationery','wind'):
        title={'book':'港町通信','studio':'海辺の教室','stationery':'春の文具展','wind':'ガラスの市'}[use]
        print_at(m,(-2.356,2.352,1.644),1.405,1.253,title,TEAL,HANA,'brush',sub='風待町',mode='poster')
        return
    if use in ('sport','surf'):
        for i in range(3):
            with m.at((-3.958,-2.74+.58*i,1.044),pi/2):
                m.ell((0,0,0),(.252,.084,1.038),DRINKS[i+2],2)
                m.box((0,-.082,0),(.039,.015,1.336),HANA)
                m.block((0,0,0),(.54,.171,2.109))
        return
    raise KeyError('missing fixture '+use)


def stock(w,lot,scale):
    if lot.use=='home':return
    name='tenant/'+lot.use
    if name not in w.meshes:
        m=Mesh()
        r=rng('mise',lot.use)
        with m.at((0,0,SILL)):
            if lot.use in FOOD:food(m,lot.use,r)
            else:display(m,lot.use,r)
        w.add(name,m,'retail',8)
    w.place(name,lot.p,lot.yaw,scale,'furniture',lot.id)

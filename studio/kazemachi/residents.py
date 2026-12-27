"""Original residents in layered spring and work clothing, rigged in metres.

Adult base stature is 1.69 m. Hands, garments and accessories are local to a
joint. Walkers share a modular wardrobe; people sitting or working at a stall
are baked into inexpensive single instances, with a non-neutral, activity pose.
"""
from transit import *
from motion import *
from collections import Counter

HAIR=('302d36','492c28','50413e','272e40','433234','54332a','3c3242','614533','87786e','8a5845')
TOP=('f5e5c8','fff0d6','b34b3a','537da2','4b786b','c4a56b','234460','759c94','eda983','d0e0df','bca2b3','544e69')
PANTS=('393849','2c4868','5c6967','a98360','744853','554449','787268','395576')
SKIN=('edb38d','ffcea9','ffd5b5','f6bd93','d49d73','f7c9ac','f1b891')
BAG=('87533e','ce8748','385c68','604031','8c9653')
INK='292638'


def rings(m,layers,mat,n=14):
    # (z, radius x, radius y, y-centre, optional colour). Re-use seam vertices
    # only within each band so that the ink changes cleanly at the collar.
    last=None
    for z,a,b,y,*color in layers:
        ring=[(a*u,y+b*v,z) for u,v in circle(n,pi/n)]
        if last is None:m.face(ring[::-1],mat)
        else:
            for j in range(n):
                m.face([last[j-1],last[j],ring[j],ring[j-1]],color[0] if color else mat)
        last=ring
    m.face(last,mat)


def outfit(style,k):
    r=rng('person',style,k)
    feminine=(k%2==1)
    hair=r.choice(HAIR)
    skin=r.choice(SKIN)
    silk=r.choice(TOP)
    lower=r.choice(PANTS)
    belt=r.choice(BAG)
    hat='straw' if feminine and k%5 in (1,2) else 'cap' if k%7==0 else ''
    tie='de6451'
    apron=''
    skirt=feminine and k%4==1
    bag=r.choice(('tote','pack','camera','satchel','none'))
    if style in ('fish','craft','market','coast'):
        apron=r.choice(('2b5272','346965','31505d','c58654')) if style!='coast' else ''
        hat='wrap' if style=='fish' else 'cap'
        bag='none'
        silk=ENAMEL if style!='coast' else 'e9864e'
        lower='3a4952'
        skirt=False
    if style in ('sports','station','care','teacher'):
        silk=dict(sports='faf4e5',station='2c4962',care='d9eee9',teacher='647d88')[style]
        lower='faf0e4' if style=='care' else INDIGO
        hat='rail' if style=='station' else 'cap' if style=='sports' else ''
        if style=='sports':skirt=False; silk='e99446' if k%2 else '479295'
        tie='a0393b'
        bag='none'
    if style=='traveller':
        bag='pack' if k%3 else 'camera'
        hat='straw' if feminine else 'cap'
    if style=='reader':bag='none'; silk=r.choice(('c3704b','64847a','c28d72','807791'))
    if style=='artist':hat='beret'; bag='satchel'; silk='e6c698' if k%2 else '397780'
    if style=='musician':hat='';bag='none';silk=INDIGO
    if style=='driver':hat='rail';bag='none';silk='617b9b'
    if style=='yukata':
        hat='';bag='none';silk=r.choice(('425b89','54827e','ce8685','7c6489'));lower=silk;skirt=True;tie='ebbe60'
    return dict(k=k,style=style,f=feminine,hair=hair,skin=skin,shirt=silk,lower=lower,hat=hat,
                belt=belt,tie=tie,apron=apron,skirt=skirt,bag=bag)


def head(m,c,guides=None):
    h=c['hair']; sk=c['skin']; k=c['k']
    # Wrap the eyes and cheek colour around an oval face. Eye shapes share
    # the gaze direction. Highlights, upper lash and irises are separate pieces.
    ear=blend(sk,'e27762',.345)
    rings(m,[(.008,.024,.036,-.045),(.016,.045,.059,-.038),
             (.038,.076,.08,-.029),(.073,.098,.098,-.018),
             (.103,.108,.104,-.012),(.143,.114,.109,-.007),
             (.205,.104,.097,.003),(.254,.065,.07,.005)],sk,24)
    iris=('846047','38696d','635675','89594b','386072','b88150')[k%6]
    glasses=c['style'] in ('reader','teacher') or k%11==3
    closed=c['style'] in ('seated','musician','market') and k%3==0
    feminine=c['f']
    for s in (-1,1):
        m.ell((.105*s,.001,.113),(.023,.022,.035),sk,1)
        m.ell((.117*s,-.013,.113),(.009,.008,.016),ear,1)
        if c['style'] in ('artist','traveller','daily') and feminine:
            m.rod((s*.121,-.013,.092),(s*.123,-.017,.064),.0019,BRASS)
            m.ell((s*.123,-.017,.062),(.006,.006,.008),c['tie'])
        with m.at((s*.043,-.1068,.117),s*.328):
            eyeball=len(m.verts)
            if not closed:
                m.ell((0,-.0005,0),(.0228,.0059,.0181),'fff8e8',1)
                m.ell((0,-.005,0),(.0142,.0052,.0186),'392536',1)
                m.ell((0,-.008,-.001),(.012,.003,.0156),iris,1)
                m.ell((0,-.009,.003),(.0087,.0029,.014),INK,1)
                m.ell((-.0045,-.012,.007),(.00452,.0018,.00463),'fff8e8',1)
                m.ell((.0067,-.011,-.007),(.003,.0015,.0024),'ffd88c',0)
            lashes=len(m.verts)
            line=0 if closed else .0089
            lid=[(-.021*s,-.006,line-.002),(-.014*s,-.009,line+.005),(0,-.009,line+.0084),
                 (.0131*s,-.009,line+.0065),(.0216*s,-.006,line+.001)]
            m.line(lid,.00255 if feminine else .0023,INK,5)
            if feminine:
                m.rod((.016*s,-.008,line+.005),(.028*s,-.007,line+.01),.003,INK,5,.0006)
                m.rod((.017*s,-.008,line+.005),(.024*s,-.007,line+.013),.0023,INK,5,.0006)
            if guides is not None and not closed:
                guides.append([eyeball,lashes,len(m.verts)])
            m.line([(-.019*s,-.004,.031),(0,-.004,.035),(.016*s,-.003,.034),(.026*s,-.001,.03)],.00247,shade(h,1.12))
        with m.at((.063*s,-.094,.088),s*.532):
            m.ell((0,.001,0),(.0183,.003,.0061),ear,1)
            for j in (-1,0,1):
                m.rod((j*.006-.001,-.002,-.004),(j*.006+.003,-.002,.003),.00076,'d67860',4)
        if glasses:
            with m.at((.0434*s,-.124,.117),.102*s):
                m.loop((0,0,0),.031,.00213,BRONZE,18,'y',4)
            m.rod((.074*s,-.122,.125),(.11*s,-.005,.128),.0023,BRONZE,4)
            m.rod((0,-.127,.12),(.015*s,-.127,.117),.0021,BRONZE,4)
    m.face([(-.004,-.115,.091),(.003,-.115,.101),(.004,-.12,.088)],shade(sk,.83))
    smile=.0039+.001*sin(k*1.32)
    m.line([(-.017,-.114,.065),(-.009,-.116,.065-smile*.82),(0,-.116,.065-smile),
            (.009,-.116,.065-smile*.74),(.017,-.114,.066)],.00185,'9e4b43',5)
    hair_start=len(m.verts)
    m.ell((0,.044,.163),(.126,.105,.139),h,2)
    m.ell((0,-.007,.232),(.122,.121,.083),h,2)
    # A few wide, curved ribbons of hair, with smaller wisps above the ears.
    # Side part, fringe, cowlick, and weathered caps vary the silhouette.
    part=(-.033,.028,.015,-.006)[k%4]
    style=k%3
    for i in range(11):
        x=(i-5)*.0221
        z=.155+.014*cos(k+i*1.639)+(.018 if glasses else 0.)
        if style==1 and abs(x-part)<.049:z+=.016
        if style==2 and x>0:z+=.011
        if i==1 or i==9:z-=.01
        tint=shade(h,1+.058*(i%3))
        prev=None
        for step,(f,width) in enumerate(((0,.021),(.19,.023),(.34,.0235),(.53,.022),(.68,.019),(.866,.011),(1,.001))):
            height=lerp(.292+.003*sin(i),z-.028*(abs(x)/.112)**2,f)
            along_x=x*(.572+.46*f)+(.012 if style==0 else -.014)*sin(pi*f)+part*(.29-f*.47)
            # Elliptic cross sections keep a continuous sweep from crown to tip.
            along_x=clamp(along_x,-.119,.119)
            y=-.117+(.009 if style==2 else .003)*cos(pi*f)-.018*sin(pi*f)+.057*(along_x/.114)**2
            y+=.061*(1-f)**4
            ring=[(along_x+width*a,y+.728*width*b+width*a*along_x*6.45,height) for a,b in circle(8)]
            if prev:
                for j in range(8):
                    glint=1.403 if step==3 and j==7 else 1.
                    m.face((prev[j-1],ring[j-1],ring[j],prev[j]),shade(tint,glint))
            prev=ring
    for s in (-1,1):
        a=.018 if not feminine else -.069
        m.rod((s*.103,-.041,.221),(.109*s,-.039,.103+a),.032,h,7,.003)
        if feminine:
            m.rod((s*.09,-.068,.175),(s*.104,-.084,.097+a),.012,shade(h,1.08),5,.0008)
    if feminine and style==0:
        m.ell((0,.142,.173),(.067,.07,.068),h,1)
        m.rod((0,.15,.186),(.051,.184,-.098),.058,h,8,.012)
        m.ell((.021,.13,.184),(.062,.051,.028),c['tie'],1)
    if feminine and style==1:
        for s in (-1,1):m.ell((s*.081,.057,.056),(.055,.092,.157),h,2,axis=(s*.21,.114,1.))
    if feminine and style==2:
        m.ell((0,.077,.097),(.119,.061,.152),h,1)
        for s in (-1,1):m.rod((s*.089,.081,.195),(s*.096,.099,-.048),.032,h,7,.008)
    if c['style'] in ('artist','yukata') or (feminine and k%4==1):
        for j in range(2):
            m.rod((.099,-.089,.196+j*.011),(.069,-.119,.18+j*.011),.003,c['tie'] if j else 'e8be7f',5)
    hat=c['hat']
    if hat in ('cap','rail','straw'):
        # Compress the crown under the lining. The brim conceals the turn.
        base=.217 if hat=='straw' else .227
        def fit(x,y,z):
            u=clamp((z-base+.008)/.03,0.,1.)
            radial=min(1.,.106/max(.001,hypot(x,y)))
            k=lerp(1.,radial,u)
            return x*k,y*k,z-max(0.,z-base)*.48
        m.verts[hair_start:]=[(fit(*v),uv,col) for v,uv,col in m.verts[hair_start:]]
    if hat=='straw':
        m.post(0,0,.221,.015,.219,'e1b675',24,.209)
        m.post(0,0,.236,.098,.131,'ecc88d',18,.096)
        m.post(0,0,.237,.031,.136,c['tie'],18,.125)
        m.loop((0,0,.226),.215,.006,'b37842',20)
    elif hat in ('cap','rail'):
        tone=INDIGO if hat=='rail' else c['lower']
        m.post(0,0,.239,.079,.126,tone,18,.141 if hat=='rail' else .071)
        m.ell((0,-.112,.242),(.112,.079,.012),DARK if hat=='rail' else tone,1)
        m.post(0,0,.24,.016,.128,BRASS if hat=='rail' else ENAMEL,16)
        m.ell((0,-.135,.283),(.023,.005,.016),GOLD,1)
    elif hat=='wrap':
        m.post(0,0,.211,.046,.129,'f3e5d2',16,.128)
        m.rod((0,.142,.235),(-.046,.174,.104),.033,ENAMEL,6,.014)
    elif hat=='beret':
        m.ell((.022,.013,.281),(.149,.141,.066),'ac5044',2)
        m.post(.029,.033,.329,.044,.013,'ac5044')
    if c['style']=='care':
        m.ell((0,-.106,.081),(.077,.024,.043),'f4efde',1)


def clothes(m,c,sitting=False):
    silk,lower,sk=c['shirt'],c['lower'],c['skin']
    slim=.901 if c['f'] else 1.
    m.post(0,0,1.284,.138,.059,sk,16,.046)
    rings(m,[(.892,.149*slim,.098,0),(.922,.172*slim,.117,.004),(.984,.149*slim,.101,.003),
             (1.082,.162*slim,.11,.004),(1.188,.193*slim,.12,-.006),(1.289,.206*slim,.094,.004),
             (1.334,.093,.069,0)],ink(silk,BRUSH))
    rings(m,[(.781,.159*slim,.104,0),(.868,.184*slim,.118,0),(.925,.171*slim,.115,0)],lower)
    m.ell((0,0,.846),(.17*slim,.111,.087),lower,1)
    for s in (-1,1):
        m.face([(0,-.116,1.261),(s*.076,-.119,1.214),(s*.107,-.071,1.317),
               (s*.053,-.052,1.357)],ENAMEL)
    if c['style'] in ('station','driver','teacher'):
        m.face([(0,-.119,1.276),(.031,-.134,1.085),(0,-.14,1.035),(-.031,-.134,1.085)],c['tie'])
        for s in (-1,1):
            m.box((s*.132,-.095,1.191),(.076,.011,.035),ENAMEL)
            m.box((s*.124,-.023,1.305),(.079,.094,.014),GOLD)
    elif c['style']=='yukata':
        m.beam((.083,-.052,1.334),(-.093,-.125,1.043),.029,.025,ENAMEL)
        m.beam((-.083,-.052,1.334),(.076,-.113,1.086),.024,.022,ENAMEL)
        rings(m,[(.913,.183,.132,0),(1.055,.177,.126,0)],c['tie'])
        for s in (-1,1):m.ell((s*.077,.147,1.028),(.098,.044,.083),c['tie'],1)
    else:
        for j in range(4):m.ell((.002,-.128+.006*j,1.176-.061*j),(.007,.006,.007),ENAMEL,1)
        if c['style'] in ('daily','artist','traveller') and c['f']:
            # A neckerchief and a small enamel pin in the shirt lapel.
            tone=('a44547','397d92','b68453','759c88')[(c['k']//2)%4]
            for s in (-1,1):
                m.face([(s*.008,-.124,1.255),(s*.044,-.121,1.214),(s*.022,-.122,1.14)],tone)
                m.ell((s*.029,-.122,1.244),(.033,.012,.019),tone,1)
            m.ell((0,-.131,1.239),(.017,.009,.013),shade(tone,1.27),1)
            m.ell((.095,-.118,1.252),(.008,.006,.008),BRASS,1)
    if c['apron']:
        a=c['apron']
        m.face([(-.167,-.173,.629),(.162,-.177,.633),(.146,-.119,1.186),(-.146,-.119,1.186)],a)
        for s in (-1,1):m.rod((s*.112,-.12,1.165),(s*.087,-.039,1.31),.017,a,5)
        m.box((.032,-.147,.888),(.166,.021,.129),shade(a,1.208))
    if c['skirt'] and not sitting and not c.get('walking'):
        length=.224 if c['style']=='yukata' else .544
        rings(m,[(length,.24,.192,0),(length+.03,.236,.194,.001),(.921,.16,.117,.004)],(lower,BRUSH),18)
        for dx,dy in circle(16):
            m.beam((dx*.243,dy*.194,length+.011),(dx*.165,dy*.115,.908),.011,.021,shade(lower,1.078))
    if c['bag']=='pack':
        rings(m,[(.923,.121,.066,.154),(.955,.166,.101,.155),(1.21,.167,.096,.151),(1.312,.128,.083,.147)],c['belt'],12)
        m.ell((0,.154,1.269),(.16,.084,.107),c['belt'],1)
        m.box((0,.243,1.061),(.268,.047,.122),shade(c['belt'],1.242))
        for s in (-1,1):
            m.line([(s*.134,.176,1.229),(s*.127,.023,1.335),(s*.124,-.101,1.251),(s*.164,-.079,1.014)],.023,c['belt'],5)
            m.box((s*.118,.259,1.176),(.03,.021,.056),GOLD)
    elif c['bag']=='camera':
        for s in (-1,1):m.rod((s*.062,-.063,1.337),(s*.069,-.149,1.131),.008,DARK)
        m.box((0,-.151,1.104),(.169,.08,.115),IRON,top=SILVER)
        m.rod((0,-.141,1.109),(0,-.226,1.109),.047,DARK,10)
        m.rod((0,-.222,1.109),(0,-.233,1.109),.032,GLAZED,10)
    elif c['bag'] in ('satchel','tote'):
        m.line([(.105,.026,1.322),(.137,-.113,1.217),(-.122,-.124,.991),(-.191,-.064,.864)],.018,c['belt'],5)
        with m.at((-.176,.017,0),.026):
            rings(m,[(.678,.045,.112,0),(.714,.071,.147,0),(.933,.074,.139,0),(.957,.042,.121,0)],c['belt'],10)
        m.box((-.249,.017,.868),(.02,.253,.114),shade(c['belt'],1.273))
        m.box((-.268,.019,.834),(.019,.043,.062),BRASS)


def arm(m,c,s):
    color=c['shirt']
    sk=c['skin']
    m.ell((-.009*s,0,-.011),(.07,.079,.063),color,2)
    m.rod((0,0,.021),(.047*s,.023,-.271),.07,color,9,.052)
    long=c['style'] not in ('fish','coast','sports')
    m.rod((.047*s,.023,-.257),(.044*s,-.058,-.519),.051,color if long else sk,9,.038)
    if not long:m.rod((.045*s,.015,-.236),(.046*s,.021,-.26),.058,ENAMEL,10)
    m.rod((.046*s,-.055,-.507),(.044*s,-.061,-.536),.042,ENAMEL if long else sk,8,.041)
    m.ell((.047*s,-.071,-.571),(.035,.046,.069),sk,1)
    m.ell((.032*s,-.103,-.556),(.024,.023,.038),sk,0)


def thigh(m,c):
    tint=c['skin'] if c['skirt'] else c['lower']
    m.rod((0,0,.019),(0,0,-.391),.092,tint,10,.069)
    if c['style']=='sports':
        m.rod((0,0,-.234),(0,0,-.417),.076,c['skin'],10,.061)
    m.ell((0,0,-.409),(.067,.077,.084),tint,1)


def shin(m,c):
    mat=c['skin'] if c['skirt'] or c['style']=='sports' else c['lower']
    # The knit cuff and the skin share an edge to keep the material boundary
    # closed even as the calf swings very close to a tracking camera.
    if c['skirt'] or c['style']=='sports':
        sock='fff7df'
        hem=[(-.403,.044,.044,0),(-.319,.046,.049,.005,sock),
             (-.27,.051,.053,.008,sock),(-.268,.054,.056,.008,'ebbfb2'),
             (-.251,.055,.057,.008,sock),(-.249,.049,.052,.008,sock)]
    else:
        cuff=shade(mat,.85)
        hem=[(-.402,.055,.057,0),(-.337,.057,.057,.003,cuff),
             (-.332,.055,.055,.003,cuff),(-.248,.057,.058,.008)]
    rings(m,[*hem,(-.15,.062,.067,.013),(-.099,.063,.068,.013),
             (-.035,.06,.063,.003),(.028,.061,.063,0.)],mat,14)


def shoe(m,c):
    tone=ENAMEL if c['style'] in ('sports','care','traveller') or c['k']%5==2 else '473636'
    m.ell((0,-.043,-.046),(.058,.119,.053),tone,1)
    m.box((0,-.039,-.085),(.097,.178,.019),DARK if tone!=ENAMEL else 'ccc6b7')
    m.ell((0,-.006,-.004),(.054,.064,.049),tone,1)
    for j in range(3):
        m.box((0,-.057-j*.016,-.009-j*.005),(.067,.01,.007),PANEL if tone==ENAMEL else BRONZE)


def turned(m,p,theta,part,*args,yaw=0.,lean=0.):
    f=Mesh()
    part(f,*args)
    if theta or lean:
        cs,sn=cos(theta),sin(theta)
        a,b=cos(lean),sin(lean)
        def rot(x,y,z):
            dy=y*cs-z*sn
            dz=z*cs+y*sn
            return (x*a+dz*b,dy,dz*a-x*b)
        f.verts=[(rot(*v),uv,c) for v,uv,c in f.verts]
    m.embed(f,p,yaw)


def open_book(m):
    for side in (-1,1):
        x=.084*side
        m.box((x,0,0),(.17,.229,.008),TEAL)
        m.box((x,0,.017),(.164,.222,.026),CREAM)
        for i in range(3):
            m.box((x,0,.007+i*.006),(.164,.223,.001),'dbc7a2')
        for j in range(9):
            x=.018+.015*j
            m.box((x*side,.015,.0306),(.002,.158-.012*(j%3),.001),'8e7562')
        m.box((.079*side,-.061,-.0044),(.132,.015,.002),GOLD)
    m.rod((0,-.117,.003),(0,.117,.003),.009,INDIGO)
    m.ell((-.079,.016,-.005),(.055,.055,.002),'ffc869',2)
    m.face([(-.155,-.036,-.008),(-.027,-.036,-.008),(-.099,.017,-.008)],INDIGO)
    m.box((.034,.114,.03),(.012,.085,.001),'b73a39')


def lap(m,c):
    # The wool drapes from the waist over the knees and then falls freely.
    prev=None
    for y,z,width,depth in ((.058,.887,.154,.009),(-.072,.954,.188,.03),
                             (-.231,.943,.202,.048),(-.404,.945,.21,.05),
                             (-.509,.892,.221,.023),(-.523,.725,.228,.021),
                             (-.524,.711,.227,.02),(-.522,.69,.228,.021)):
        row=[]
        for j in range(25):
            u=j/12-1
            crease=(.008+(.006 if y<-.4 else 0))*(j%2)
            row.append((u*width,y-crease*(z<.9),z-abs(u)**5*depth-crease*(z>=.9)))
        if prev:
            for i in range(1,len(row)):
                mat=shade(c['lower'],1.58 if z==.711 else (1.1 if i%2 else .96))
                m.face([prev[i-1],row[i-1],row[i],prev[i]],mat)
            for i,side in ((0,-1),(-1,1)):
                m.face([prev[i],row[i],(side*.194,max(-.485,y),.769),(side*.18,max(y,-.481)+.132,.775)],c['lower'])
        prev=row


def standing(c,action,*,turns=False):
    m=Mesh()
    seated=action=='seated'
    k=c['k']
    z=-.778 if seated else 0
    with m.at((0,0,z)):
        clothes(m,c,seated)
        read=seated and c['style']=='reader'
        driver=c['style']=='driver'
        if seated and c['skirt']:lap(m,c)
        if not turns:turned(m,(0,0,1.392),.417 if read else .057*sin(k+.173),head,c,yaw=.266*sin(k*.927) if not driver else 0.)
        for side in (-1,1):
            dx=side*.088
            if seated:
                turned(m,(dx,0,.861),-1.497,thigh,dict(c,skirt=False))
                turned(m,(dx,-.424,.837),.19,shin,c)
                turned(m,(dx,-.356,.433),0,shoe,c)
            else:
                turned(m,(dx,0,.854),-.037*side,thigh,c,lean=-.069*side)
                turned(m,(dx*1.33,-.017*side,.427),.087*side,shin,c)
                turned(m,(dx*1.331,.013*side,.094),0,shoe,c,yaw=.11*side)
            angle=-.616 if seated else -.054*side-.093
            if driver:angle=-1.112
            if read:angle=-1.028
            if action in ('guitar','fish'):angle=-.761+.12*side
            if c['style']=='fish':angle=-.314+side*.193
            if c['style']=='sports':angle=-.286+side*.372
            turned(m,(side*(.166 if c['f'] else .181),0,1.26),angle,arm,c,side,lean=(.134 if seated else -.053)*side)
        if read:
            turned(m,(0,-.543,1.041),-.773,open_book)
        if action=='guitar':
            m.ell((-.061,-.323,.891),(.221,.09,.22),'bb7442',2)
            m.ell((.144,-.328,.978),(.148,.074,.172),'b97a45',1)
            m.rod((.014,-.402,.936),(.014,-.416,.936),.069,BLACKWOOD,14)
            m.beam((.071,-.354,.954),(.719,-.303,1.322),.068,.074,'783e26')
            for i in range(4):
                m.rod((-.133,-.419,.857+i*.013),(.74,-.334,1.279+i*.013),.0021,CREAM,4)
            m.ell((.721,-.286,1.322),(.093,.028,.046),TIMBER)
        if action=='fish':
            m.line([(.138,-.221,.721),(0,-.615,1.154),(-.165,-1.71,2.213),(-.331,-3.861,2.324)],.013,DARK,6)
            m.rod((-.331,-3.861,2.324),(-.289,-4.221,-2.125),.0034,CREAM)
            m.ell((.111,-.234,.819),(.053,.043,.054),BRASS,1)
    return m


def civilian(w,style,i,action='standing'):
    key=f'person/{style}{i}/{action}'
    if not w.has(key):
        w.add(key,standing(outfit(style,i),action),'residents',5)
    return key


def pleats(m,c):
    """Draped wool bell. Pivot at the waistband, independent of torso and legs."""
    fabric=(c['lower'],BRUSH)
    n=48
    prev=None
    for z,width,depth,shift in ((.035,.167,.127,.0),(-.026,.181,.148,-.007),
                                (-.178,.217,.221,-.021),(-.292,.251,.269,-.043),
                                (-.317,.259,.28,-.042),(-.337,.262,.285,-.042)):
        band=[]
        for i,(x,y) in enumerate(circle(n)):
            ease=1.+.139*max(-z,0.)*(-1 if i%2 else .67)
            band.append((width*x*ease,depth*y*ease+shift,z-.069*z*cos(i*pi/8)))
        if prev:
            for i in range(n):
                mat=shade(fabric,1.242 if z==-.317 else 1.034 if i%2 else .91)
                m.face([band[i-1],band[i],prev[i],prev[i-1]],mat)
        prev=band


def walker(w,style,k):
    c=outfit(style,k)
    c['walking']=True
    base=f'walk/{style}{k}/'
    def parts():
        yield ('body',(0,0,0),clothes,c)
        yield ('head',(0,0,1.392),head,c)
        if c['skirt']:yield ('pleats',(0,0,.886),pleats,c)
        for side,sign in ((-1,'l'),(1,'r')):
            x=side*.087
            yield ('arm'+sign,(side*(.166 if c['f'] else .181),0,1.26),arm,c,side)
            yield ('thigh'+sign,(x,0,.852),thigh,c)
            yield ('shin'+sign,(x,0,.426),shin,c)
            yield ('shoe'+sign,(x,0,.096),shoe,c)
    for joint,p,part,*args in parts():
        if not w.has(base+joint):
            m=Mesh()
            part(m,*args)
            w.add(base+joint,m,'residents',4)
        yield base+joint,p,joint


def promenade_path(w,label,sampler,a,b,speed,half=.369):
    # A social walk along a real lane with semicircular turns. The paths are
    # sampled once and adopted verbatim by both the film and the map runtime.
    def side(u,sign):
        p=sampler(u)
        q=sampler(u+.128)
        return rotpt((0,sign*half,0),frame(p,q),p)
    path=[]
    for s in (1,-1):
        start,end=(a,b) if s>0 else (b,a)
        path.extend(side(u,s) for u in steps(start,end,1.07)[:-1])
        p=sampler(end)
        yaw=frame(p,sampler(end+.172))+(0 if s>0 else pi)
        path.extend(rotpt((half*cos(v),half*sin(v),0),yaw,p) for v in steps(pi/2,-pi/2,.203)[:-1])
    total=0
    out=[]
    for i,p in enumerate(path):
        p0=path[i-1]; p1=path[(i+1)%len(path)]
        a=unit(vsub(p,p0)); b=unit(vsub(p1,p))
        angle=atan2(a[1]+b[1],a[0]+b[0])+pi/2
        if i:total+=dist(p,p0)
        out.append([total/speed,*p,angle,total])
    total+=dist(path[-1],path[0])
    out.append([total/speed,*out[0][1:5],total])
    w.routes[label]=norm_route(out)
    # Local grade for feet and soles on the winding road.
    count=len(out)-1
    for i,p in enumerate(w.routes[label]):
        prev,nxt=out[(i-1)%count],out[(i+1)%count]
        p.append(round((nxt[3]-prev[3])/max(.04,dist(nxt[1:3],prev[1:3])),6))
    return out[-1][0]


def commuters(w,town):
    r=rng('on the way to work')
    byhome=[l for l in town.lots if l.use=='home']
    r.shuffle(byhome)
    cast=[('artist',1),('traveller',8),('daily',2),('daily',7),('daily',9),('daily',6),
          ('daily',11),('daily',4),('daily',1),('daily',3),('craft',6),('traveller',1),
          ('daily',10),('teacher',5),('traveller',3),('daily',5),('daily',0),('traveller',2)]
    # Galleries and waterfront promenade get two lanes. The upper route avoids
    # the tree pits and the entrance line of the bus stops.
    loops=[(0,-11.88,-378.,-201.,1.172,12),(0,-11.917,-188.,81.,1.258,18),
           (0,-11.85,84.,300.,1.312,12),(0,-11.911,305.,393.,1.053,6),
           (1,-.637,-215.,-45.,1.133,19),(1,1.046,-138.,-8.,1.328,16),
           (1,.28,3.,218.,1.198,14),(2,.241,-236.,125.,1.317,11),
           (3,-3.902,-365.,-12.,1.29,13),(3,-3.901,3.,312.,1.09,12),
           (4,.19,-214.,64.,1.214,14),(4,.131,111.,367.,1.261,8),
           (6,-.692,-325.,-76.,1.183,11),(6,-.181,-84.,228.,1.16,11),
           (7,-3.774,-255.,5.,1.027,6),(8,-.341,-224.,122.,1.143,11)]
    for j,(row,v,start,end,speed,n) in enumerate(loops):
        label='lane-'+str(j)
        def walkline(u):
            # Lower the foot on kerb cuts and crossings, with a short ramp
            # to avoid jerking the body when the support surface changes.
            rise=.005 if row==0 else .009
            if row in (3,7):
                clear=min(abs(u-x)-half_link(x) for x in links_on(row))
                rise+=.055*clamp(.49+1.774*clear)
            return road(row,u,v,rise)
        duration=promenade_path(w,label,walkline,start,end,speed,.253 if row in (3,7) else .418)
        for i in range(n):
            uid=byhome.pop().id
            k=(i+j*3+r.randrange(4))%len(cast)
            style,index=cast[k]
            size=r.uniform(.907,1.077)
            offset=duration*(i+r.uniform(.077,.872))/n
            if j==1 and i==2:offset=.497*duration
            a=timeline(w,'p-'+uid,label,offset,'walk',size)
            a['home']=uid
            for key,p,joint in walker(w,style,index):
                mount(w,a,key,tuple(v*size for v in p),s=size,joint=joint,layer='walkers',zone=uid)
    for i,(p,angle,style,action,zone) in enumerate(w.people):
        k=(i+seed(style))%(9 if style=='daily' else 4)
        sid=byhome.pop().id
        if 'onsen' in zone:style='yukata'
        size=r.uniform(.933,1.044)
        if 'garden' in zone and style=='reader' and action=='seated':
            # Her gaze meets that of the ginger cat. Two linked parts keep
            # the pair on the bench in both Blender and the engine.
            c=outfit(style,k)
            w.put('person/bibliophile/seated',standing(c,action,turns=True),'people',sid,'residents',5,p,angle,size)
            face=Mesh()
            head(face,c)
            w.put('person/reader-head/seated',face,'people',sid,'residents',4,
                  vadd(p,(0,0,.614*size)),angle,size,'bibliophile')
        else:
            w.place(civilian(w,style,k,action),p,angle,size,'people',sid)
    # People in the cabins remain parented to the actual vehicle, also in curves.
    for a in w.actors:
        if a['id']=='shiosai-106':
            mount(w,a,civilian(w,'driver',0,'seated'),(4.943,-.496,1.476),pi/2,1,'step','tram')
            for j in range(6):
                mount(w,a,civilian(w,'daily',j,'seated'),(-2.786+j*1.011,.834,1.466),.018,.941,'step','tram')
        if a['id'] in ('service-0','service-3','service-7'):
            mount(w,a,civilian(w,'driver',0,'seated'),(3.194,-.508,1.066),pi/2,.941,'step','transit')
            for j in range(4):
                mount(w,a,civilian(w,'daily',j+1,'seated'),(-2.433+.994*j,.78,1.052),.01,.954,'step','transit')
    # Visitors browse, work, fish, wait and read at places where these actions fit.
    for l in town.lots:
        if l.use in ('home','park') or r.random()>.523:continue
        typ='market' if l.use in FOOD or l.use in ('market','grocer','fruit','flower') else 'daily'
        if l.use in ('clinic','pharmacy','vet','care','dental'):typ='care'
        # Staff stand at the actual serving side of the counter in the scaled
        # floor plan, with an aisle between their back and the rear wall.
        u,v=(-1.317,3.117) if l.use in FOOD else (-2.017,1.938)
        xy=rotpt((u,v,.125),l.yaw,l.p,(l.width/(2*A),l.depth/(2*D),1))
        w.place(civilian(w,typ,r.randrange(4)),xy,l.yaw+r.uniform(-.226,.218),r.uniform(.942,1.069),'people',l.id)
    for u in (-356,-214,-161,-112,-47,-14,74,98,137,168,235,274,328,385):
        w.place(civilian(w,'coast' if u>162 else 'fish',seed(u)%4,'fish'),road(0,u,SHORE+.642,.018),
                yaw_at(u,SHORE),r.uniform(.943,1.029),'people',byhome.pop().id)
    for row,u in town.stops:
        h=HALF[row]-(1.634 if row in (0,3) else .963 if row==7 else .516)
        p=road(row,u+.14,h,.066 if row in (0,3,7) else .009)
        w.place(civilian(w,r.choice(('daily','traveller')),r.randrange(4)),p,yaw_at(u,V[row])+r.uniform(-.34,.37),r.uniform(.91,1.074),'people',byhome.pop().id)
    for u in (-251,-66,129,330):
        for j in (-6.048,1.477,6.792):
            p=track_point(u+j,-2.375,.17)
            w.place(civilian(w,r.choice(('traveller','daily','reader')),r.randrange(4)),p,yaw_at(u,TRACK)+pi+r.uniform(-.57,.39),r.uniform(.93,1.066),'people',byhome.pop().id)
    print('Life on the street',sum(1 for a in w.actors if a['kind']=='walk'),'walkers',
          sum(r[8]=='people' for r in w.records),'at work or resting',flush=True)

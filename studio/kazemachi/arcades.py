"""The last few metres between street and room.

Props reuse the same sill and balcony measurements as architecture.py. New
displays occupy the left shop bay only. The right bay always has to stay
clear all the way back to the lower stair landing.
"""
from rooms import *
from keepsakes import PAPER, GILT, WOOD, BLUE, CERAMIC, STORIES, make_object
from plants import bloom
from plan import STREET


def sudare(k):
    """Roll-up split bamboo. Offset slats allow gaps of daylight."""
    m = Mesh()
    jute = ('ceab68','a57c4d','84734b')[k%3]
    n = (17,25,24,39,29,21)[k]
    width = 1.768
    for s in (-1,1):
        m.beam((s*.776,.381,.074),(s*.776,.014,.063),.037,.038,BLACKWOOD)
        m.beam((s*.776,.015,.064),(s*.776,0,-.044),.027,.034,CEDAR)
    m.rod((-.968,0,0),(.968,0,0),.035,TIMBER,8)
    m.rod((-.909,-.016,-.035*n),(.909,-.016,-.035*n),.046,jute,10)
    for j in range(n):
        z = -.035*j
        c = shade(jute,.84 + .057*((k+j)%5))
        m.rod((-width/2,-.007,z),(width/2,-.007,z),.0158,c,5,caps=False)
    for x in (-.85,-.437,-.025,.43,.85):
        m.rod((x,-.03,.062),(x,-.032,-.035*n-.04),.009,TEAL if k%2 else BRONZE,5)
    m.line([(.824,-.033,.017),(.95,-.057,-.62),(.911,-.06,-.73),(.855,-.043,-.533),(.823,-.028,0)],.0047,BRONZE)
    return m


def drying(k):
    """Stainless balcony clothesline. Sewn collars and pegs on real hangers."""
    m = Mesh()
    c = ('f4e7c6','838eb2','d07965','e6f1f0','659e9b','abb06d')
    for s in (-1,1):
        m.post(1.25*s,.042,0,1.934,.019,PEWTER,6)
        m.beam((1.25*s,.042,1.923),(1.25*s,-.171,1.923),.041,.043,PANEL)
        m.loop((1.25*s,-.142,1.871),.051,.009,PEWTER,9,'x')
    m.rod((-1.327,-.141,1.858),(1.327,-.141,1.858),.018,SILVER,9)
    for j in range(4):
        x = -.92+j*.618
        cloth = c[(k+j*3+j//2)%len(c)]
        with m.at((x,-.141,1.85),.121*sin(7*k+2*j)):
            if (j+k)%3==0:
                m.box((0,0,-.439),(.49,.038,.897),(cloth,BRUSH))
                for z in (-.709,-.772):
                    m.box((0,-.021,z),(.49,.009,.028),HANA)
                for s in (-1,1):
                    m.box((s*.198,0,0),(.028,.066,.119),BLUE)
            else:
                m.line([(-.018,.019,-.013),(-.026,0,.031),(.014,0,.035),(.025,0,.018),
                        (0,0,-.012),(0,0,-.094),(-.225,0,-.183),(.225,0,-.183),(0,0,-.094)],.007,PEWTER,5)
                # Two shoulders, cuffs and a slightly flared hem.
                for s in (-1,1):
                    pts = [(.059,-.107),(.196,-.149),(.305,-.295),(.221,-.362),
                           (.174,-.317),(.182,-.797),(0,-.805),(0,-.168)]
                    ys = (0,0,.014,-.01,-.018,-.027,-.047,-.031)
                    ring = [(u*s,y,v) for (u,v),y in zip(pts,ys)]
                    for i in (1,2,4,5,7):
                        m.face([ring[j] for j in ({1:(0,1,4),2:(1,2,3,4),4:(4,5,6),5:(4,6,7),7:(7,0,4)}[i])],(cloth,BRUSH))
                    m.beam((0,-.033,-.167),(.06*s,.001,-.111),.021,.019,HANA)
                    m.beam((.305*s,.014,-.295),(.221*s,-.01,-.362),.014,.019,HANA)
                if (j+k)%2:
                    m.box((-.088,-.037,-.32),(.102,.017,.092),shade(cloth,.91))
                else:
                    for i in range(3):
                        m.beam((-.181,-.042,-.493-i*.043),(.181,-.042,-.493-i*.043),.006,.022,HANA)
    return m


PEWTER='839096'


def planter_rail(k):
    """Climbing morning glories on a thin diamond net. Some spill over the rail."""
    m = Mesh()
    r = rng('asagao',k)
    clay = r.choice(('a86651','a16244','caba94','929a8d'))
    m.box((0,0,.097),(1.197,.273,.194),clay)
    m.box((0,0,.195),(1.143,.221,.014),'453836')
    m.box((0,-.142,.179),(1.207,.017,.041),shade(clay,1.24))
    for x in (-.532,.532):
        m.post(x,.079,.185,1.864,.011,BAMBOO,7)
    m.rod((-.542,.076,2.041),(.542,.077,2.041),.013,BAMBOO,6)
    for x in (-.35,-.17,0,.17,.35):
        m.rod((x,0,.136),(x,.081,2.04),.004,TEAL,4)
    for i in range(8):
        z = .36+i*.216
        m.rod((-.542,.057,z),(.542,.057,z),.0038,TEAL,4)
    colors = ('7279dc','9e68ba','4698df','fa83aa','f2e7ef')
    for j in range(5):
        x = -.414 + .204*j
        n = r.randrange(6,15)
        line = []
        for i in range(n):
            p = (x+.05*sin(i*2.27+j),.048*sin(i*2.),.169+i*.137)
            line.append(p)
            for a in (-.37,3.73):
                petal(m,p,r.uniform(.096,.172),.113,a+r.uniform(-.4,.4),r.uniform(-.49,.68),
                      r.choice(('477c47','5c9147','599b54','4d8041')),fold=.129,bend=-.022)
            if i>0 and r.random()<.336:
                end = vadd(p,(.015,-.082,.019))
                m.rod(p,end,.009,CREAM,7,.069)
                rim = []
                for a,b in circle(10):
                    rim.append(vadd(end,(a*.069,-.01,b*.069)))
                for i in range(10):
                    m.face([rim[i-1],rim[i],vadd(end,(0,.006,0))],(colors[k%5],LEAF))
                m.ell(vadd(end,(0,-.017,0)),(.018,.007,.019),HANA,0)
        m.line(line,.005,'628252',4)
    return m


def bird_box(k):
    """Painted birdhouse on the balcony rail, a seed tray and a little bird."""
    m = Mesh()
    x = .111
    color = ('317589','bc7160','9d9569','947651')[k]
    m.box((0,0,.033),(.656,.161,.056),TIMBER)
    m.box((x,0,.167),(.231,.207,.275),color)
    m.rod((x,-.104,.211),(x,-.113,.211),.043,DARK,12)
    m.rod((x,-.102,.124),(x,-.212,.124),.012,LIGHTWOOD,6)
    for s in (-1,1):
        m.slab([(x,-.149,.398),(x,.124,.398),(x+.167*s,.124,.279),(x+.167*s,-.149,.279)],.018,RED)
        m.face([(x-.117,.104*s,.297),(x+.117,.104*s,.297),(x,.104*s,.387)],color)
    with m.at((-.174,-.014,.056),.347):
        m.ell((0,0,.079),(.078,.046,.062),'c98753',1)
        m.ell((.061,0,.144),(.043,.037,.042),BRONZE,1)
        m.rod((.089,0,.142),(.132,0,.133),.016,GOLD,6,0.)
        for s in (-1,1):
            m.post(.018*s,0,0,.045,.005,IRON,5)
            m.ell((.078,.034*s,.149),(.006,.005,.006),DARK)
            m.ell((-.023,.039*s,.079),(.056,.021,.031),BLACKWOOD,1)
        m.face([(-.036,0,.072),(-.167,-.022,.104),(-.164,.019,.103)],BRONZE)
    return m


def sash_pot(k):
    m = Mesh()
    r = rng('rail pot',k)
    x = -.1
    for i in range(2):
        a = x+i*.343
        m.post(a,0,0,.288,.096,CEDAR,10,.156)
        m.loop((a,0,.252),.151,.019,BRONZE,11)
        m.post(a,0,.283,.011,.151,'584435',11)
        for j in range(9):
            p=(a,0,.296)
            petal(m,p,r.uniform(.193,.252),.086,r.uniform(0,tau),r.uniform(.16,1.04),r.choice(GREEN))
        for j in range(7):
            p = (a+.092*sin(j*2.41),.091*cos(j*2.41),.493+r.uniform(-.061,.118))
            m.rod((a,0,.281),p,.006,'427044',5)
            bloom(m,p,.068,('f5ddb3','ffaeb1','ac82d5','f9bf4a','ee6944')[k],r)
    return m


def sconce(k):
    """Switched porch, doorbell, speaker and small brass hardware."""
    m = Mesh()
    m.box((0,0,0),(.152,.069,.216),PANEL)
    m.box((0,-.038,.032),(.121,.012,.097),SILVER)
    for j in range(5):
        m.box((0,-.046,.007+j*.014),(.093,.004,.005),DARK)
    m.rod((0,-.033,-.054),(0,-.049,-.054),.028,BRASS,9)
    m.rod((0,-.047,-.054),(0,-.053,-.054),.017,TEAL if k%2 else SEAL,9)
    for s in (-1,1):
        m.ell((s*.056,-.042,-.091),(.006,.005,.006),SILVER,0)
    return m

def coffee(m,x,y,h,flavour):
    # A footed cream soda in the window, with vanilla, a cherry and striped straw.
    with m.at((x,y,h)):
        m.post(0,0,0,.014,.082,'d9efeb',14)
        m.post(0,0,.014,.041,.021,'cde1e0',10)
        m.post(0,0,.053,.182,.056,flavour,16,.09)
        m.loop((0,0,.237),.092,.008,'e5f9f1',16)
        m.ell((0,0,.261),(.084,.084,.086),PAPER,1)
        m.ell((-.043,-.032,.329),(.031,.031,.032),SEAL,1)
        m.rod((-.044,-.03,.353),(-.029,-.029,.387),.003,TEAL,5)
        for i in range(7):
            m.rod((.044+.012*i,.046,.199+i*.033),(.056+.012*i,.046,.232+i*.033),.009,RED if i%2 else PAPER,6)
        for j in range(9):
            a=tau*j/9
            m.ell((.079*cos(a),.079*sin(a),.192-.017*(j%4)),(.008,.008,.011),PAPER,0)


def lunch(m, k):
    m.box((0,0,.036),(.428,.301,.072),SEAL if k%2 else BLACKWOOD)
    m.box((0,0,.072),(.414,.289,.017),DARK)
    m.box((-.078,0,.094),(.231,.261,.037),PAPER)
    if k%3==0:
        m.ell((-.083,0,.134),(.039,.042,.031),SEAL,1)
    elif k%3==1:
        for j in range(3):
            y = -.083+j*.084
            m.ell((-.086,y,.128),(.111,.037,.028),'d97648',1)
            for i in range(3):
                x = -.143+i*.047
                m.rod((x,y+.023,.149),(x+.029,y-.022,.149),.004,'ffe5bf',5)
    else:
        for i in range(4):
            m.box((-.084,-.099+i*.067,.131),(.197,.056,.022),GOLD if i%2 else TEAL)
    for j,c in enumerate(('6d934a','f4ae43','e65e44')):
        y = -.091 + j*.089
        m.ell((.107,y,.114),(.047,.043,.041),c,1)
        m.ell((.164,y,.102),(.034,.031,.026),c,1)


def noodles(m,k):
    m.post(0,0,0,.029,.092,INDIGO,14)
    m.post(0,0,.029,.129,.091,'eaeede',16,.182)
    m.loop((0,0,.136),.174,.006,RED,16)
    m.loop((0,0,.163),.181,.006,TEAL,16)
    m.post(0,0,.159,.005,.163,'ab6238',16)
    for j in range(4):
        m.loop((.037*sin(j*2),.024*cos(j),.168+.004*j),.082-.012*j,.006,'fac163',11,'z',4)
    m.ell((.091,.032,.181),(.052,.046,.021),HANA,1)
    m.ell((.091,.032,.194),(.031,.029,.013),'ff9a37',1)
    for j in range(6):
        m.ell((-.072+.026*(j%3),-.072+.022*(j//3),.179),(.014,.014,.012),'508746',0)
    m.box((-.064,.109,.214),(.122,.01,.143),TEAL)
    for s in (-1,1):
        m.rod((-.18,-.048+.023*s,.198),(.219,-.039+.025*s,.199),.005,TIMBER,5,.009)


def cake(m,k):
    m.post(0,0,0,.016,.182,CERAMIC,14,.19)
    m.loop((0,0,.021),.188,.009,TEAL,18)
    if k%2:
        m.post(0,0,.018,.119,.1,'f2c176',14,.083)
        m.post(0,0,.137,.019,.087,'a74923',15)
    else:
        for j in range(4):
            m.post(0,0,.023+.031*j,.032,.112,'e0ad66' if j%2 else PAPER,16)
    m.ell((0,0,.15),(.071,.071,.062),HANA,1)
    m.ell((0,0,.21),(.033,.033,.036),SEAL,1)


def potteries(m,k):
    r = .061 + k%3*.022
    c = (TEAL,SEAL,'628db4',CERAMIC,GOLD)[k%5]
    m.post(0,0,0,.123,r*.63,c,14,r)
    m.post(0,0,.123,.067,r,c,14,.046)
    m.post(0,0,.19,.103,.046,PAPER,14,.034)
    for z in (.095,.11,.126):
        m.loop((0,0,z),r,.0045,PAPER,12)
    m.loop((0,0,.294),.034,.008,c,10)
    m.post(0,0,.294,.004,.028,DARK,12)


def bookselling(m,k):
    # Japanese pocket books with deep obi and a two-colour relief print.
    kind = list(STORIES)[k%len(STORIES)]
    c = (RED,INDIGO,TEAL)[k%3]
    m.box((0,0,.178),(.276,.071,.356),c)
    m.box((0,0,.181),(.264,.067,.352),PAPER)
    print_at(m,(0,-.037,.191),.253,.29,STORIES[kind][0],INDIGO,'ffedcd','brush',
             sub='風 待 町',mode='woodcut/'+kind)
    m.box((0,-.041,.056),(.279,.006,.044),c)
    m.box((-.018,-.045,.056),(.176,.003,.011),HANA)


def packets(m,k):
    c = ('d7b684','616d82','967455','cedec2')[k%4]
    m.box((0,0,.109),(.36,.273,.218),(c,BOARD))
    for s in (-1,1):
        m.box((s*.092,0,.111),(.017,.28,.226),PAPER)
    m.box((0,-.142,.129),(.138,.006,.09),HANA)
    m.box((.049,-.15,.144),(.023,.005,.028),SEAL)
    for j in range(3):
        m.box((-.012,-.149,.11+.014*j),(.072,.005,.004),TEAL)


def pills(m,k):
    for j in range(4):
        x = -.161+j*.107
        c = ('4c9b92','efa252','af7648','718daf','b5607c','70bd81')[(j+k)%6]
        m.post(x,0,0,.162,.046,c,10)
        m.post(x,0,.162,.031,.047,c,10,.029)
        m.post(x,0,.193,.041,.032,PAPER,12)
        m.post(x,0,.04,.086,.048,PAPER,10)
        for a,b in ((.041,.013),(.013,.041)):
            m.box((x,-.048,.083),(a,.006,b),TEAL)


def herbs(m,k):
    r = rng('counter',k)
    potteries(m,k)
    for j in range(8):
        p = (.103*sin(j*2.4),.083*cos(j*2.4),r.uniform(.35,.426))
        m.rod((0,0,.291),p,.0038,'74905b',4)
        bloom(m,p,.055,r.choice(('e46f52','fff9ea','ffcf4e')),r)


def soda(m,k):
    coffee(m,0,0,0,('52b77c','ecae3f','499ca7','d45e61')[k%4])


def service(m,k):
    # A neighbourhood newsletter rack. The same plates appear in the homes.
    bookselling(m,k)
    for i in range(3):
        m.box((0,i*.046+.061,.159),(.225,.042,.308),SPINES[(k+i)%len(SPINES)])


def display_brush(m,k):
    m.post(0,0,0,.198,.083,TEAL,11,.097)
    for j in range(8):
        t = tau*j/8
        x,y = .074*cos(t),.074*sin(t)
        h = .291+.047*(j%3)
        m.rod((x*.5,y*.5,.091),(x*1.5,y*1.5,h),.009,CEDAR,6)
        m.rod((x*1.5,y*1.5,h),(x*1.86,y*1.86,h+.049),.014,DRINKS[j],6,.003)


def bag(m,k):
    c = (TEAL,SEAL,IRON,'bf864e')[k%4]
    m.box((0,0,.133),(.31,.153,.266),(c,BRUSH))
    m.box((0,0,.24),(.325,.171,.087),shade(c,1.1))
    for s in (-1,1):
        m.box((.081*s,-.088,.174),(.027,.011,.193),BRONZE)
        m.box((.081*s,-.098,.147),(.028,.011,.043),BRASS)
    m.line([(-.086,0,.279),(-.079,0,.338),(.079,0,.338),(.086,0,.279)],.013,BLACKWOOD)


# Handcrafted stock visible from the street, echoing the displays inside.
FITTINGS = {
    'noodles':('ramen soba noodle', [noodles,lunch,noodles,soda,lunch,noodles]),
    'lunch':('bento diner sushi tavern tofu', [lunch,lunch,lunch,noodles,lunch,soda]),
    'kissaten':('ice cafe bakery candy', [cake,soda,cake,soda,cake,soda]),
    'teahouse':('tea pottery hotel', [potteries,cake,potteries,herbs,potteries,herbs]),
    'garden':('flower florist orchard', [potteries,potteries,herbs,herbs,herbs,herbs]),
    'culture':('stationery book studio music camera piano nursery radio', [display_brush,bookselling,bookselling,bookselling,bookselling,display_brush]),
    'delivery':('post bank laundry repair', [packets,packets,packets,bag,service,packets]),
    'health':('care dentist dental clinic vet pharmacy', [pills,pills,pills,herbs,pills,service]),
    'craft':('tailor bike garage tool sport sports surf', [bag,bag,display_brush,bag,bag,bag]),
    'civic':('townhall bath police fire', [service,service,service,service,herbs,service]),
}


def showcase(group):
    m = Mesh()
    r = rng('mise',group)
    finish = r.choice((CEDAR,TEAL,BLACKWOOD,INDIGO))
    lights = ('ffe3a5',LIGHT)
    m.box((0,0,.31),(1.789,.426,.62),finish,False)
    m.box((0,0,.158),(1.823,.45,.033),BRONZE)
    # A shallow polished case with an open back. Each product stays inside the reveal.
    for s in (-1,1):
        for d in (-1,1):
            m.box((.878*s,.207*d,1.145),(.04,.042,1.156),BRASS)
    for j in range(3):
        z = .636+j*.534
        m.box((0,0,z),(1.819,.467,.038),finish,top=LIGHTWOOD)
        m.box((0,-.226,z-.023),(1.773,.021,.024),GILT)
        if j>0:
            m.box((0,-.161,z-.028),(1.692,.031,.019),lights)
    m.block((0,0,1.088),(1.816,.44,1.262))
    first = list(FITTINGS).index(group)
    for i,model in enumerate(FITTINGS[group][1]):
        x = (i%3-1)*.563
        z = .656+.534*(i//3)
        with m.at((x,0,z)):
            model(m,i+first)
        # Individual paper price tags clipped to the shelf edge.
        m.box((x,-.238,z-.051),(.157,.01,.076),CREAM)
        for j in range(3):
            m.box((x+.021*j,-.246,z-.052),(.011,.004,.031),TEAL)
        m.box((x-.044,-.244,z-.052),(.033,.005,.041),RED if i%2 else 'd6983e')
    return m

def placard(name):
    m = Mesh()
    m.box((0,0,0),(.213,.114,.843),PEWTER)
    m.box((0,-.063,0),(.202,.021,.833),INDIGO)
    print_at(m,(0,-.076,0),.203,.819,name,HANA,INDIGO,'sign',vert=True,mode='bare')
    for s in (-1,1):
        m.box((0,-.077,.39*s),(.172,.005,.011),GILT)
    return m


def tailor(k):
    # Three-tier textile display hung within the left window.
    m = Mesh()
    r = rng('weaver',k)
    for j in range(5):
        x = -.625+j*.321
        swatch = r.choice((INDIGO,'34554c','791e34','c5523e','b68143'))
        m.rod((x-.131,0,1.424),(x+.131,0,1.424),.093,swatch,10)
        m.box((x,-.082,1.135),(.248,.018,.592),(swatch,BRUSH))
        for p in range(6):
            m.box((x,-.098,.897+.021*p),(.248,.012,.006),GILT)
        for s in (-1,1):
            m.box((x+.102*s,-.093,1.146),(.007,.006,.53),CREAM)
        m.loop((x,-.094,1.143),.057,.004,PAPER,12,'y')
        m.ell((x,-.095,1.143),(.034,.006,.034),GILT,1)
    m.box((0,0,1.457),(1.588,.059,.066),CEDAR)
    for s in (-1,1):
        m.post(.799*s,0,1.448,1.336,.014,BRONZE)
        m.post(.799*s,0,2.737,.114,.066,TIMBER)
    return m


def engraved_name(i):
    return '風鈴坂' if i==-1 else STREET[i]


def frontages(w, raw):
    fittings = {use:group for group,(uses,_) in FITTINGS.items() for use in uses.split()}
    families = {'shade':(sudare,6),'bird':(bird_box,4),'vine':(planter_rail,5),
                'wash':(drying,6),'pots':(sash_pot,5),'chime':(sconce,2)}
    scales = {v[9]:v[5:8] for v in raw['instances'] if v[8]=='shell'}
    for h in raw['houses']:
        scale = scales[h['id']]
        angle = h['yaw']
        r = rng(h['id'],'at the window')
        def place(name,x,y,z,layer='props'):
            w.place(name,rotpt((x,y,z),angle,h['origin'],scale),angle,scale,layer,h['id'])
        def place_family(family,x,y,z):
            fn,count = families[family]
            i = r.randrange(count)
            name = 'facade/'+family+'/'+str(i)
            if not w.has(name): w.add(name,fn(i),'arcades',7)
            place(name,x,y,z)
        use = h['use']
        style = int(h['kit'].split('/')[-1])
        home = use=='home'
        street = -1 if h['id'].startswith('west-') else int(h['id'][:2])
        if h['id'].endswith('-1') or (street<0 and home and r.random()<.4):
            name = 'street-name/'+str(street)
            if not w.has(name): w.add(name,placard(engraved_name(street)),'arcades')
            place(name,3.973,-D-.178,1.67)
        if home:
            place_family('chime',-1.13,-D-.132,1.388)
            if style%3!=1 and r.random()<.239:
                place_family('shade',2.66,-D-.338,2.361)
        elif use in fittings and use!='tailor':
            group = fittings[use]
            name = 'case/'+group
            if not w.has(name): w.add(name,showcase(group),'arcades',9)
            place(name,-2.55,-4.297,SILL,'furniture')
        elif use=='tailor':
            if not w.has('case/tailor'): w.add('case/tailor',tailor(0),'arcades',9)
            place('case/tailor',-2.55,-4.297,SILL,'furniture')
        # Original balcony dimensions and anchors from the front elevation.
        for level in range(1,h['levels']):
            balcony = style%5 in (0,2,3) or h['kit'].startswith('house/civic/')
            full = style%4<2
            side = -1 if style%2 else 1
            x = 0 if full else side*2.37
            z = LEVEL*level+SILL
            if balcony:
                washing = home and style%3==2
                if home and not washing and r.random()<.376:
                    place_family('wash',side*2.37,-D-.67,z)
                    washing=True
                if full or not washing:
                    p = 2.76*r.choice((-1,1)) if full else x
                    if home and r.random()<.305:
                        place_family('bird',p,-D-1.219,z+.932)
                    else:
                        place_family('vine' if r.random()<.48 else 'pots',p,-D-.962,z)
                    if full and r.random()<.673:
                        place_family('pots',-p,-D-.9,z)
            if (not balcony or not full) and r.random()<(.73 if home else .375):
                # A hanging blind on an upper bay with no balcony in front.
                p = -side if balcony else r.choice((-1,1))
                place_family('shade',p*2.701,-D-.413,level*LEVEL+2.451)

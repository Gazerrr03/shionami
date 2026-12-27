"""Neighbourhood care. A common legible entrance, each practice its own rooms."""
from service_frame import *

WHITE_TILE=('edf0e4',TILE)
PORCELAIN='eaece4'
BATH='9bcfc4'
APPLE='589669'
AQUA_GREEN='3f8d85'
LILAC='897397'
ORCHID='b45f6a'
FLINT='4b6886'
DOVE='bccbd0'
CLOTH=('dfd5bc',BRUSH)
WALNUT=('77503e',PLANK)
DARK_TEAL='345863'
CERAMIC='faf7eb'


def access(b):
    # A step-free approach in a one-bay footprint for the day centre.
    m=b.wall
    m.slab([(-.978,-D-1.466,.012),(.978,-D-1.466,.012),(.978,-D,.121),(-.978,-D,.121)],.048,
           ('d6d6cf',LIME),nav=True)
    for s in (-1,1):
        b.trim.beam((s*.975,-D-1.467,.025),(s*.975,-D,.125),.031,.024,SILVER)
        for q in (0,1):
            b.trim.post(s*1.053,-D-.189-1.101*q,.021,.915-q*.083,.029,SILVER)
        for t in (.69,.917):
            b.trim.rod((s*1.053,-D-1.404,t-.09),(s*1.053,-D-.156,t),.026,HINOKI,9)


def tooth(m,p,s):
    x,y,z=p
    m.ell((x,y,z),(.335*s,.057*s,.257*s),CERAMIC,2)
    for a in (-1,1):
        m.ell((x+.136*s*a,y,z+.105*s),(.198*s,.063*s,.219*s),CERAMIC,2)
        m.rod((x+.145*s*a,y,z),(x+.134*s*a,y,z-.353*s),.157*s,CERAMIC,12,.048*s)
        m.ell((x+.134*s*a,y,z-.353*s),(.049*s,.046*s,.059*s),CERAMIC,1)


def leaf_sign(m,p,s,paint=APPLE):
    x,y,z=p
    for j,(u,v) in enumerate(circle(6,pi/2)):
        m.rod((x,y,z),(x+s*u*.327,y,z+s*v*.327),.056*s,paint,10,.123*s)
        m.ell((x+s*u*.318,y,z+s*v*.318),(.129*s,.114*s,.132*s),paint,2)
    m.ell((x,y-.063*s,z),(.141*s,.081*s,.141*s),GOLD,2)


def pharmacy_sign(m,p,s,paint):
    x,y,z=p
    m.rod((x,y+.098,z),(x,y-.038,z),s*.496,paint,24)
    print_at(m,(x,y-.046,z),.671*s,.672*s,'薬',PARCHMENT,paint,'brush',mode='bare',lit=True)


def emblem(m,p,s,tone,kind):
    x,y,z=p
    m.rod((x,y+.013,z),(x,y-.062,z),s*.588,tone,32)
    m.loop((x,y-.071,z),s*.529,.018*s,ENAMEL,30,'y')
    if kind=='dental':tooth(m,(x,y-.159,z),s*.975)
    elif kind=='pharmacy':pharmacy_sign(m,(x,y-.081,z),s,tone)
    elif kind=='vet':
        from petclinic import paw
        paw(m,(x,y-.115,z),s,ENAMEL)
    else:
        leaf_sign(m,(x,y-.146,z),s*.951,ENAMEL)


def front(b,tone,style):
    # The two wooden clinics, one former dispensary and two white buildings
    # share the openings on the service alley, but have different elevations.
    use=b.use
    low,high,joint,cap=[
        (('f4e6bf',LIME),('fbeac6',BOARD),tone,('5b878b',METAL)),
        (WHITE_TILE,('e4f2ed',LIME),tone,None),
        (('f8e3cc',BOARD),('fcd09f',LIME),OLD,('a65b45',SLATE)),
        (('c8ddcc',TILE),('fffadf',LIME),tone,None),
        (('5e8376',BOARD),('fff6e6',LIME),OAK,('455d6b',SLATE))][style]
    b.skeleton(low,high,joint,tile=('d8e1d8',TILE) if not cap else ('deb687',PLANK))
    b.door(tone,bars=3 if cap else 1,panel=.378,stained=bool(cap))
    clerestory=use=='pharmacy'
    bottom=.464 if clerestory else .783 if cap else .588
    b.front(0,low,joint,[(s*2.691,2.374,bottom,2.267,4 if cap else 3) for s in (-1,1)],
            arch=.328 if style==0 else 0,skirt=GRANITE)
    openings=[
        [(x*1.87,1.372,.688,2.266,2) for x in (-1.55,-.55,.55,1.55)],
        [(-1.611,4.096,.704,2.406,5),(2.606,1.861,.704,2.406,2)],
        [(-2.627,1.937,.56,2.213,3),(0,2.311,.56,2.213,3),(2.627,1.937,.56,2.213,3)],
        [(-2.068,3.582,1.091,2.241,4),(2.068,3.582,1.091,2.241,4)],
        [(x*2.801,1.691,.711,2.172,3) for x in (-1,0,1)]]
    b.front(1,high,joint,openings[style],arch=.315 if style in (0,2) else 0,panels=style==4,skirt=tone)
    m=b.trim
    if cap:
        if style==0:
            gabled(b.roof,b.ridge,A,D,b.top+.108,2.261,cap,high,tone,over=.433,clay=False)
            for i in (-1,1):
                m.box((1.209*i,-D-.141,b.top+.767),(.136,.116,1.426),tone)
            emblem(m,(0,-D-.283,b.top+.969),1.138,tone,use)
        else:
            with b.roof.at(yaw=pi/2),b.ridge.at(yaw=pi/2):
                gabled(b.roof,b.ridge,D,A,b.top+.233,2.414,cap,high,OLD,hip=3.833 if style==2 else 1.836,over=.581)
        for s in (-1,1):
            for x in (1.204,3.994):
                m.box((x*s,-D-.169,1.587),(.114,.189,2.964),joint)
                m.box((x*s,-D-.219,.268),(.203,.145,.515),GRANITE)
            brass_lamp(m,s*1.136,-D-.247,1.863,.112,tone)
            x=2.754*s
            flower_box(m,x,-D-.288,.479,2.361,tone)
            if style==0:
                for j in (.526,1.49):
                    flower_box(m,s*1.896*j,-D-.299,3.666,1.37,tone,2)
            else:
                m.box((2.632*s,-D-.473,3.599),(2.509,.551,.117),tone)
                for k in range(11):
                    m.box((2.636*s+(k-5)*.213,-D-.699,4.026),(.044,.049,.833),joint)
                m.box((2.633*s,-D-.694,4.463),(2.391,.096,.063),tone)
        m.box((0,-D-.212,b.top),(8.875,.314,.207),joint)
        m.slab([(-4.416,-D-.976,3.108),(4.416,-D-.976,3.108),
                (4.416,-D-.088,3.423),(-4.416,-D-.088,3.423)],.133,cap)
        for x in steps(-4.296,4.296,.307):
            m.rod((x,-D-.993,3.136),(x,-D-.085,3.449),.031,shade(cap,1.256),6)
        plate(b.sign,(0,-D-.601,2.671),3.107,.482,b.name,CREAM,tone,style='brush',edge=joint,lit=True)
    else:
        b.flat(high,tone)
        m.box((0,-D-.211,6.635),(8.874,.218,.239),tone)
        m.box((0,-D-.196,6.411),(8.784,.223,.149),IVORY)
        m.box((0,-D-.245,5.719),(8.718,.481,.102),tone)
        m.box((0,-D-.552,2.956),(8.894,1.108,.346),PORCELAIN)
        m.box((0,-D-.584,3.207),(8.958,1.204,.183),tone)
        plate(b.sign,(0,-D-1.155,2.941),4.184,.399,b.name,tone,PARCHMENT,edge=tone,style='heavy',lit=True)
        for s in (-1,1):
            for j in range(9):
                x=s*(1.361+j*.316)
                m.box((x,-D-.117,1.138),(.313,.053,.616),('b2d2d5',SCREEN))
                m.box((x,-D-.148,1.438),(.317,.013,.039),tone)
            m.box((s*4.061,-D-.236,1.563),(.266,.297,2.947),tone)
            m.box((s*4.063,-D-.209,4.566),(.256,.206,2.766),tone)
            m.box((s*2.598,-D-.568,2.756),(1.668,.247,.027),BULB)
            flower_box(m,s*2.56,-D-.319,.39,1.959,IVORY)
            if style==3:
                for j in range(13):
                    m.box((s*2.01+(j-6)*.288,-D-.213,3.704),(.057,.135,.691),tone)
        if style==3:
            for j in range(13):m.box(((j-6)*.427,-D-.209,6.183),(.122,.136,.315),tone)
    x=-4.003 if style in (2,3) else 3.981
    for z in (3.811,4.646):m.box((x,-D-.579,z),(.066,.961,.07),joint)
    m.box((x,-D-.894,4.203),(.214,.394,.74),tone)
    for side in (-1,1):
        with m.at((x,-D-.924,4.257),side*pi*.5):
            emblem(m,(0,-.166,0),1.213,tone,use)
    access(b)
    b.light((.118,-D-.616,2.454),61,'ffe6c3')


def sink(m,p,w=1.401):
    x,y,z=p
    m.box((x,y,z+.427),(w,.487,.854),BATH,False)
    m.box((x,y,z+.862),(w+.069,.538,.073),CERAMIC)
    m.ell((x,y,z+.921),(.33,.198,.041),DOVE,2)
    m.loop((x,y,z+.932),.19,.013,WHITE,18)
    m.line([(x,y+.181,z+.896),(x,y+.182,z+1.156),(x,y,z+1.156),(x,y,z+1.059)],.023,SILVER,7)
    for s in (-1,1):
        m.post(x+.109*s,y+.187,z+.881,.111,.019,SILVER,8)
        m.box((x+.185*s,y+.166,z+.997),(.137,.049,.037),TEAL if s<0 else RED)
        m.box((x+s*w*.256,y-.26,z+.431),(w*.434,.043,.714),CERAMIC)
        m.box((x+s*.102,y-.293,z+.494),(.022,.029,.196),SILVER)
    m.post(x-.505,y,z+.893,.192,.041,APPLE,10)
    m.post(x-.505,y,z+1.081,.054,.019,CERAMIC)


def examination(m,p,tone):
    x,y,z=p
    m.box((x,y,z+.279),(.701,1.646,.489),CERAMIC,False)
    m.box((x,y,z+.521),(.882,1.993,.132),DOVE)
    m.box((x,y,z+.581),(.849,1.916,.105),tone)
    m.ell((x,y+.692,z+.664),(.366,.219,.076),CERAMIC,2)
    for q in (-1,1):
        m.rod((x+q*.448,y-.897,z+.357),(x+q*.448,y+.874,z+.357),.037,SILVER)
    m.block((x,y,z+.524),(.871,1.953,.199))


def drape(m,w):
    m.rod((-w/2,0,2.656),(w/2,0,2.656),.023,SILVER)
    for j in range(12):
        x=.076*j-w/2+.043
        m.loop((x,0,2.62),.045,.008,WHITE,7,'x')
        y=.054*(-1)**j
        m.face([(x-.04,y,.274),(x+.04,-y,.274),(x+.04,-y,2.604),(x-.04,y,2.604)],('d6e5dd',BRUSH))
        m.face([(x-.04,y-.006,.322),(x+.04,-y-.006,.322),(x+.04,-y-.006,.381),(x-.04,y-.006,.381)],JADE)
    m.block((.456-w/2,0,1.443),(.915,.09,2.318))


def eyechart(m,x,y,z,tone):
    m.box((x,y,z),(.598,.052,.867),CERAMIC)
    r=rng('eye',x)
    for i in range(5):
        rad=.064*.799**i
        for j in range(i+2):
            a=r.randrange(4)*pi/2
            curve(m,(x+(j-(i+1)/2)*.489/(i+2),y-.039,z+.255-.135*i),
                  rad,rad,tone,rad*.42,.01,.33+a,tau-.332+a,12)


def examination_room(b,tone,kind='clinic'):
    m=b.room
    with m.at((0,0,SILL)):
        cabinets(m,2.468,-2.433,4.268,0,'d4e2d5')
        lounge(m,ink(tone,BRUSH))
        with m.at((2.368,-.351,0),-pi/2):
            eyechart(m,0,-.023,1.601,INDIGO)
            for i in (-1,1):
                print_at(m,(i*.788,-.017,1.557),.611,.876,'風待町' if i<0 else '海の市',
                         INDIGO,'efdfc6' if i<0 else 'fff2cf','brush',mode='poster')
    with m.at((0,0,SILL+LEVEL)):
        with m.at((2.132,-.337,0),-pi/2):
            cabinets(m,2.911,0,0,0,'bac8cc')
        with m.at((-3.781,-1.897,0),pi/2):
            shelves(m,(0,0,0),2.956,b.random,'clinic',5)
        sink(m,(-3.184,4.171,0))
        if kind=='clinic':
            examination(m,(-2.282,-1.692,0),ink(tone,BRUSH))
            with m.at((-3.968,1.712,0),pi/2):
                cabinets(m,2.296,0,0,0,BATH)
            table(m,(-1.929,1.629,0),1.783,.849,.733,HINOKI)
            chair(m,(-2.102,.901,0),pi,c=tone)
            paper(m,(-2.201,1.459,.736))
            vase(m,(-1.354,1.75,.742),MINT,b.random)
            pen(m,-1.862,1.936,.735,tone)
            with m.at((-1.01,-3.014,0),pi/2):drape(m,2.841)


def clinic(b):
    style,tone={'04N148-3':(0,AQUA_GREEN),'06N292-2':(3,FLINT),'07S802-2':(2,ORCHID)}[b.zone]
    front(b,tone,style)
    examination_room(b,tone)
    counter(b,'総 合 受 付',tone,wood=HINOKI,top=CERAMIC)
    m=b.room
    with m.at((0,0,SILL)):
        # Open consultation alcove with movable privacy screen.
        with m.at((-3.412,-1.223,0),pi/2):
            m.box((0,.717,1.381),(1.112,.083,2.694),('eee4d7',LIME),False)
            sink(m,(0,.345,0))
            eyechart(m,0,.524,1.664,PEAT)
        table(m,(-2.374,-1.33,0),1.134,.774,.743,HINOKI)
        for s in (-1,1):chair(m,(-2.49,-1.33+s*.699,0),0 if s>0 else pi,c=tone)
        m.box((-2.542,-1.281,.889),(.433,.11,.308),PORCELAIN)
        m.box((-2.536,-1.341,.881),(.376,.025,.249),DARK_TEAL)
        for j in range(4):m.box((-2.551,-1.356,.948-.045*j),(.237,.008,.012),BATH)
        paper(m,(-2.09,-1.383,.746))
        m.post(-2.091,-1.374,.771,.028,.051,GUN)
        m.line([(-2.09,-1.367,.771),(-1.972,-1.299,.786),(-2.216,-1.119,.776),
                (-2.312,-1.39,.774),(-2.215,-1.519,.758)],.009,INDIGO)
        m.post(-3.91,-2.961,.073,2.4,.018,SILVER,9)
        with m.at((-2.493,-2.961,0)):drape(m,2.941)
        with m.at((-3.195,-3.944,0),pi):cabinets(m,1.613,0,0,0,tone,4,2)
    b.visit('进诊室','社区诊所问诊室',[(0,-2.664),(-.721,-2.664)],(-2.696,-1.302,1.129))


PEAT='213e49'

def dental_seat(m,p):
    with m.at(p):
        m.post(0,0,0,.114,.387,DOVE,20,.343)
        m.post(0,0,.111,.412,.215,CERAMIC,16,.167)
        cushion=('82c7bc',BRUSH)
        m.box((0,0,.555),(.626,.691,.142),PORCELAIN)
        m.box((0,0,.637),(.598,.709,.106),cushion)
        m.beam((0,.297,.527),(0,.966,1.019),.617,.145,CERAMIC)
        m.beam((0,.281,.614),(0,.933,1.122),.589,.118,cushion)
        m.ell((0,.989,1.14),(.163,.197,.109),cushion,2)
        m.beam((0,-.323,.623),(0,-.861,.302),.586,.122,cushion)
        m.beam((0,-.82,.262),(0,-1.015,.151),.551,.114,FLINT)
        m.block((0,0,.48),(.675,2.039,.96))
        for s in (-1,1):
            m.post(s*.338,.164,.521,.261,.028,SILVER)
            m.box((s*.338,.042,.791),(.096,.476,.067),DOVE)
        m.post(-.56,.34,0,1.769,.059,CERAMIC,10)
        m.line([(-.562,.34,1.721),(-.561,.565,2.077),(-.213,.636,2.072),(.014,.68,1.89)],.039,DOVE,8)
        m.ell((.016,.661,1.862),(.244,.171,.098),PORCELAIN,2)
        for u,v in circle(6):
            m.ell((.019+u*.145,.652+v*.101,1.795),(.047,.042,.035),BULB,1)
        m.post(-.573,.312,.746,.094,.211,PORCELAIN,16,.253)
        m.post(-.573,.312,.84,.011,.189,DOVE,16)
        m.box((.639,.216,.603),(.336,.473,1.203),CERAMIC,False)
        m.box((.639,.216,1.217),(.39,.526,.077),DOVE)
        for i in range(4):
            x=.535+i*.072
            m.rod((x,.209,1.018),(x,-.039,1.298),.014,SILVER)
            m.line([(x,.086,1.161),(x,.098,.95),(x,-.245,.678),(x,-.318,.79),(x,-.108,1.211)],.008,DOVE)
    with m.at((p[0]-.964,p[1],.222),pi/2):
        m.box((0,0,1.045),(1.09,.138,.794),PORCELAIN)
        m.box((0,-.077,1.045),(.96,.041,.68),INDIGO)
        for i in range(6):tooth(m,((i-2.5)*.142,-.124,1.072),.172+.035*sin(i*.62))


def dental(b):
    front(b,ORCHID,1)
    examination_room(b,ORCHID,'dental')
    counter(b,'椿 歯 科   ・   予 約',ORCHID,wood=('e0b794',BOARD),top=CERAMIC)
    with b.room.at((0,0,SILL)):
        dental_seat(b.room,(-2.493,-1.515,0))
        with b.room.at((-3.746,-2.536,0),pi/2):drape(b.room,2.552)
    with b.room.at((0,0,SILL+LEVEL)):
        for y in (1.324,-1.456):dental_seat(b.room,(-1.941,y,0))
    b.visit('看诊椅','椿齿科诊室',[(0,-2.856),(-.413,-2.856)],(-2.639,-1.388,1.099))


def displays(m,x,y,n,r,paint,rows=4):
    with m.at((x,y,0)):
        for k in range(rows+1):
            z=.213+k*.378
            m.box((0,0,z),(n*.223,.378,.044),paint)
            if k==rows:continue
            for j in range(n):
                x=.221*(j+.5-n/2)
                c=r.choice((BATH,AQUA_GREEN,APPLE,FLINT,ORCHID,LILAC,GOLD))
                h=r.uniform(.174,.314)
                if (k+j)%4==0:
                    m.post(x,-.038,z+.025,h*.767,.061,shade(c,.69),9)
                    m.post(x,-.038,z+.025+h*.768,.051,.044,ENAMEL,9)
                    m.post(x,-.038,z+.078,.056,.063,PARCHMENT,9)
                else:
                    m.box((x,-.046,z+.019+h/2),(.172,.201,h),ENAMEL,bottom=False)
                    m.box((x,-.151,z+.019+h*.689),(.168,.011,h*.288),c)
                    m.box((x,-.151,z+.059),(.108,.011,.016),DARK_TEAL)
                m.box((x,-.194,z),(.118,.027,.038),HANA)
        for s in (-1,1):m.box((s*n*.112,0,(z+.038)/2),(.031,.389,z+.038),paint)
        m.block((0,0,z/2),(n*.223,.38,z))


def pharmacy(b):
    classic=b.zone=='03N565-3'
    tone=JADE if classic else AQUA_GREEN
    front(b,tone,4 if classic else 1)
    counter(b,'処 方 せ ん',tone,wood=WALNUT if classic else BATH,top=CERAMIC,glass=True)
    m=b.room
    r=b.random
    with m.at((0,0,SILL)):
        with m.at((-3.894,-1.591,0),pi/2):
            displays(m,0,0,20,r,tone,5)
            plate(m,(0,-.183,2.357),1.933,.212,'日 用 品',CREAM,tone)
        with m.at((2.174,-.693,0),-pi/2):
            displays(m,0,0,14,r,OAK,4)
            plate(m,(0,-.183,1.993),1.621,.202,'健康相談',CREAM,tone)
        with m.at((-1.647,-1.961,0),pi/2):
            displays(m,0,0,11,r,CERAMIC,3)
            displays(m,0,-.435,11,r,CERAMIC,3)
        cabinets(m,2.801,-2.151,4.261,0,tone,6,6)
        table(m,(2.415,-4.171,0),2.246,.523,.594,OAK)
        with m.at((2.406,-4.169,.593),pi):displays(m,0,0,9,r,tone,2)
        for j in (-1,1):
            m.post(-2.746+.426*j,-4.236,.021,.361,.197,CREAM,14,.255)
            m.post(-2.746+.426*j,-4.236,.357,.086,.266,tone,14)
        m.box((-.694,.187,.057),(.322,.444,.114),GUN,False)
        m.rod((-.694,.196,.103),(-.694,.196,1.243),.051,SILVER,9)
        m.box((-.694,.169,1.312),(.321,.137,.269),DOVE)
        m.box((-.694,.101,1.311),(.267,.041,.174),DARK_TEAL)
    office(b,1,tone,archives=True)
    b.visit('逛药房','药局与日用品架',[(0,-2.909)],(-2.461,-1.861,1.214))


def wheelchair(m,p):
    with m.at(p):
        seat=('6385a2',BRUSH)
        for j in (-1,1):
            x=.289*j
            m.loop((x,.106,.311),.29,.022,GUN,28,'x')
            m.loop((x+.039*j,.106,.311),.251,.012,SILVER,24,'x')
            for u,v in circle(16):
                m.rod((x,.106,.311),(x,.106+u*.28,.311+v*.28),.004,SILVER,4)
            m.loop((x,-.337,.108),.088,.019,GUN,15,'x')
            m.rod((x,.115,.128),(x,-.369,.136),.019,DOVE)
            m.rod((x,-.351,.131),(x,-.099,.65),.018,SILVER)
            m.rod((x,-.133,.665),(x,.214,.665),.028,GUN)
            m.rod((x,.112,.296),(x,.264,.956),.018,SILVER)
            m.rod((x,.252,.954),(x,.406,.961),.023,GUN)
            m.box((x*.51,-.435,.136),(.162,.153,.049),GUN)
        m.box((0,-.025,.451),(.507,.481,.061),seat)
        m.beam((0,.161,.469),(0,.228,.884),.515,.069,seat)
        m.block((0,0,.445),(.701,.996,.89))


def care(b):
    b.skeleton(('cfc9ae',TILE),IVORY,WALNUT,tile=('e2cfae',TILE),floor=HINOKI)
    b.door(JADE,bars=1,stained=False,panel=.233)
    b.front(0,IVORY,WALNUT,[(s*2.637,2.616,.406,2.321,4)for s in (-1,1)],skirt=GRANITE)
    b.front(1,('ebe7cd',LIME),WALNUT,[(s*2.01,3.506,.663,2.232,5)for s in (-1,1)],skirt=JADE)
    from nokiba import irimoya
    irimoya(b.roof,b.ridge,9.724,10.723,b.top+.173,2.297,1.8)
    m=b.trim
    for x in (-4.057,-1.226,1.226,4.057):
        m.box((x,-D-.37,1.506),(.178,.21,3.014),WALNUT)
        brass_lamp(m,x,-D-.461,2.085,.117,JADE)
    for s in (-1,1):
        flower_box(m,s*2.634,-D-.433,.322,2.33,JADE)
        m.box((s*2.237,-D-.429,3.419),(3.878,.601,.137),WALNUT)
        for j in range(15):m.box((2.24*s+(j-7)*.231,-D-.673,3.904),(.057,.063,.964),WALNUT)
        m.box((s*2.243,-D-.676,4.406),(3.689,.091,.093),OAK)
    m.box((0,-D-.526,2.934),(8.891,1.1,.177),WALNUT)
    m.box((0,-D-.556,3.067),(9.001,1.143,.083),JADE)
    plate(b.sign,(0,-D-1.163,2.896),3.229,.433,b.name,JADE,CREAM,style='round',lit=True,edge=JADE)
    for s in (-1,1):leaf_sign(m,(s*2.157,-D-1.121,2.976),.618,'eca137')
    access(b)
    counter(b,'デ イ サ ー ビ ス',JADE,wood=HINOKI,top=CERAMIC)
    m=b.room
    with m.at((0,0,SILL)):
        lounge(m,('a7bd90',BRUSH))
        table(m,(-2.599,-1.936,0),1.564,1.401,.72,HINOKI)
        for x in (-3.027,-2.236):
            chair(m,(x,-.921,.001),c=JADE)
        with m.at((-2.539,-3.337,0),pi):wheelchair(m,(0,0,0))
        # Inlaid go board set for a pair game.
        m.box((-2.58,-1.952,.741),(.701,.741,.046),('efbc71',PLANK))
        for j in range(13):
            m.box((-2.869+.048*j,-1.952,.765),(.002,.63,.002),GUN)
            m.box((-2.581,-2.264+.052*j,.765),(.589,.002,.002),GUN)
        for j,(u,v) in enumerate(((3,2),(9,3),(10,9),(2,9),(9,2),(8,2),(8,1),(3,3),(2,2),(3,4),(2,4),(2,5))):
            m.ell((-2.869+.048*u,-2.264+.052*v,.779),(.023,.024,.013),CREAM if j%2 else GUN,2)
        for s in (-1,1):
            cup(m,-2.57+.565*s,-1.965+.422*s,.721,BATH)
            m.post(-2.581+.531*s,-1.961,.721,.094,.061,WALNUT,14,.103)
            m.post(-2.581+.531*s,-1.961,.817,.011,.087,CREAM if s<0 else GUN,12)
        sink(m,(-2.607,4.122,0))
        with m.at((-3.965,1.714,0),pi/2):displays(m,0,0,7,b.random,HINOKI,3)
        with m.at((2.4,0,1.599),-pi/2):
            print_at(m,(0,0,0),1.061,1.133,'七夕',INDIGO,'efdfc6','brush',mode='poster')
    with m.at((0,0,SILL+LEVEL)):
        for j in (-1,1):
            bed(m,(-2.586,j*1.778,0),b.random)
            with m.at((-1.284,j*1.78,0),pi/2):drape(m,2.863)
        cabinets(m,2.546,-2.689,4.224,mat='9ab897')
        lounge(m,ink('adbb84',BRUSH))
    b.visit('看棋局','日托中心的围棋桌',[(0,-1.981),(-1.331,-1.981)],(-2.581,-1.956,.895))

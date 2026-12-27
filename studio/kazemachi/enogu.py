"""Two artists. An oil painter at the cape and a printmaker on the hill."""
from karada import *
from keepsakes import STORIES, globe, maneki
from nokiba import lattice
from shotengai import viewfinder

OLIVE='5c806d'
RED_LEAD='af4f38'
BONE='fff8df'
CERULEAN='4381a6'
POTTERY='bd703e'
STUDIO='f1ddbc'
DUSK='bf7957'
INK_JAR='252c3d'
PIGMENTS='e3ce9a f9f8c7 f3c342 b1423f d66239 86384b 3f87ab 273561 6c9657'.split()


def open_roof(b,color):
    # Two long lights separated by a scissor truss. Leave the ceiling open.
    m=b.roof=Mesh()
    d=b.ridge
    pitch=1.864
    eave=b.top-.049
    width=A+.453
    length=D+.497
    for s in (-1,1):
        m.box((s*A,0,eave-.068),(.186,2*length,.196),SUGI)
        m.face([(-width,s*D,eave),(width,s*D,eave),(0,s*D,eave+pitch)],WASHI)
        d.box((0,s*D,eave),(2*width,.197,.175),SUGI)
        for i in range(5):
            x=(i-2)*1.351
            t=pitch*(1.-abs(x)/width)
            d.box((x,s*(D+.053),eave+t/2),(.123,.127,t),SUGI)
        def p(u,y):return (u*width*s,y,eave+(1-u)*pitch)
        roof=(color,METAL)
        for i in range(16):
            a,bay=length*(i/8-1),length*((i+1)/8-1)
            glazed=s<0 and 3<=i<=11
            for u,v in ((0,.193),(.193,.818),(.818,1)):
                face=[p(u,a),p(u,bay),p(v,bay),p(v,a)]
                if s>0:face.reverse()
                if glazed and u==.193:
                    m.face(face,('bfdcd4',GLASS))
                    d.beam(p(u,a),p(u,bay),.132,.14,SUGI)
                    d.beam(p(v,a),p(v,bay),.132,.14,SUGI)
                else:m.slab(face,.103,roof)
            d.beam(p(0,a),p(1,a),.058,.171,SUGI if glazed else shade(roof,1.091))
        for s1 in (-1,1):
            d.beam(p(0,s1*length),p(1,s1*length),.182,.194,SUGI)
        for y in steps(-D,D,2.421):
            d.beam(p(.62,y),(s*A,y,eave-.24),.154,.149,SUGI)
            d.beam((s*A,y,eave-.24),(-s*A*.45,y,eave+.848),.132,.112,TEAK)
        d.rod(p(1,-length),p(1,length),.076,GUN)
    m.rod((0,-length,eave+pitch),(0,length,eave+pitch),.086,GUN)
    b.trim.box((0,-D-.158,eave+.652),(6.041,.11,.926),IVORY)
    plate(b.sign,(0,-D-.246,eave+.661),4.551,.833,b.name,INK_JAR,BONE,edge=SUGI,style='brush',mode='rule')
    for i in range(7):
        b.sign.rod(((i-3)*.274,-D-.191,eave+1.296),
                   ((i-3)*.274,-D-.286,eave+1.296),.091,PIGMENTS[i+1],12)


TEAK=('975b39',PLANK)


def pot(m,x,y,z,c,r):
    m.post(x,y,z,.181,.074,ink(c,BRUSH),14,.089)
    m.post(x,y,z+.176,.024,.092,shade(c,.87),14)
    m.post(x,y,z+.199,.004,.078,INK_JAR,14)
    for i in range(8):
        a=r.random()*tau
        length=r.uniform(.29,.424)
        dx,dy=r.uniform(.066,.151)*cos(a),r.uniform(.061,.149)*sin(a)
        p=x+dx,y+dy,z+length
        m.rod((x,y,z+.007),p,.007,r.choice([TEAK,HINOKI,RED_LEAD]),5)
        m.rod(p,(x+dx*1.08,y+dy*1.08,z+length+.035),.011,SILVER,6)
        m.rod((x+dx*1.08,y+dy*1.08,z+length+.035),(x+dx*1.142,y+dy*1.142,z+length+.063),
              .013,r.choice(PIGMENTS),6,.004)


def oils(m,p,r):
    with m.at(p,-.338):
        m.post(0,0,0,.024,.219,HINOKI,23)
        m.post(-.091,.083,.021,.005,.044,SUGI,12)
        for i,c in enumerate(PIGMENTS):
            a=.63*i+2.738
            m.ell((.169*cos(a),.169*sin(a),.028),(.031,.028,.019),ink(c,BRUSH),1,.178,r)
        for i in range(4):
            m.ell((.034*sin(i),.042*cos(i),.029+i*.002),(.034,.026,.006),
                  ink(r.choice(PIGMENTS),BRUSH),1,.291,r)
        for j in range(3):
            with m.at((.319,-.134+.126*j,.034),j*.457):
                m.rod((0,0,0),(.163,0,0),.022,ENAMEL,7,.033)
                m.rod((.053,0,0),(.084,0,0),.031,PIGMENTS[j+2],7)
                m.rod((-.028,0,0),(0,0,0),.013,GUN,6)


def headland(m):
    """Wet panel on the west easel. The light, breakwater and two jibs of the ferry bay."""
    r=rng('かもめ')
    w=.533
    m.box((0,.019,.427),(w*2,.037,.854),LINEN)
    for j in range(18):
        c=blend('e9f5d8','4377a0',j/18)
        m.box((0,0,.352+.027*j),(.976,.004,.028),c)
    m.box((0,-.002,.195),(.976,.004,.308),'32859c')
    for i in range(34):
        u=r.uniform(-.434,.421)
        v=r.uniform(.481,.782)
        if v>.738:continue
        for j in range(3):
            m.ell((u,v*.0001-.004,v+.014*j),(.042+.017*sin(j*3.361),.001,.012),
                  'e1e5de' if j==0 else BONE,1,.19,r)
    for a,h,w in ((-1.,.061,.121),(1.,.132,.228)):
        for j in range(9):
            x=a*(.488-(j+.5)*w/9)
            m.box((x,-.006,.363),(.028,.003,h*(1.121-.088*j)),'70a298')
    for j in range(72):
        m.box((r.uniform(-.443,.443),-.007,r.uniform(.049,.337)),(.054,.003,.004),
              r.choice(['7bc8bd','4eafc4','7ac1d5','bce3c9','225e84']))
    for u,v,s in ((.197,.23,.139),(.341,.296,.087),(.083,.296,.062)):
        m.face([(u-s*.39,-.011,v),(u,-.011,v),(u,-.011,v+s)],BONE)
        m.face([(u+.009,-.011,v),(u+.337*s,-.011,v),(u+.009,-.011,v+.662*s)],STUDIO)
        m.box((u,-.012,v-.009),(.898*s,.003,.011),INDIGO)
    m.face([(-.486,-.014,.044),(.198,-.014,.047),(-.1,-.014,.198),(-.485,-.014,.255)],OLIVE)
    for i in range(29):
        u=r.uniform(-.472,-.093)
        m.ell((u,-.015,.191-.169*u),(.023,.002,.036),r.choice((OLIVE,'b8c457','5e9c51')),1)
    for j in range(3):
        z=.212+.119*j
        a=.077-.013*j
        m.face([(-.218-a,-.021,z),(-.218+a,-.021,z),(-.231+a,-.021,z+.119),
                (-.205-a,-.021,z+.119)],RED_LEAD if j==1 else BONE)
    m.box((-.218,-.025,.567),(.169,.006,.022),INDIGO)
    m.box((-.218,-.025,.616),(.089,.006,.082),'ffe785')
    m.face([(-.292,-.027,.661),(-.146,-.027,.661),(-.218,-.027,.718)],INDIGO)
    m.box((-.219,-.026,.288),(.044,.005,.097),INDIGO)
    m.box((-.214,-.026,.459),(.022,.005,.029),INDIGO)
    for i in range(5):
        x=.071+i*.068
        z=.598+.03*sin(i*5.31)
        m.line([(x,-.016,z),(x+.026,-.016,z-.012),(x+.051,-.016,z+.004)],.003,INDIGO,4)
    m.box((.419,-.008,.096),(.058,.013,.061),RED_LEAD)
    for i in (-1,1):m.box((.419+.013*i,-.018,.096),(.008,.012,.036),BONE)


def easel(m,p,a,story):
    with m.at(p,a):
        for s in (-1,1):
            m.beam((s*.414,0,.018),(s*.211,.074,1.816),.073,.066,OAK)
            m.beam((s*.211,.044,1.34),(s*.192,.678,.027),.078,.061,SUGI)
        m.box((0,-.012,1.061),(.112,.062,2.091),TEAK)
        m.box((0,-.064,1.784),(.36,.151,.07),SUGI)
        m.rod((0,-.081,1.79),(0,-.167,1.79),.037,GUN,9)
        m.box((0,-.071,.846),(1.171,.234,.073),TEAK)
        m.box((0,-.162,.884),(1.147,.062,.062),HINOKI)
        m.box((0,.063,.671),(.667,.114,.076),HINOKI)
        m.block((0,.241,.833),(.97,.736,1.666))
        if not story:
            with m.at((0,-.104,.888)):headland(m)
        else:
            plate(m,(0,-.109,1.301),.798,.842,STORIES[story][0],INDIGO,'fff2d9',
                  style='brush',mode='woodcut/'+story,edge=HINOKI)
        for i in (-1,1):m.post(.514*i,-.104,.888,.064,.026,PIGMENTS[i+4],8)


def gallery(m,series):
    m.box((0,.041,1.384),(4.461,.122,2.768),LINEN)
    m.box((0,-.081,.366),(4.497,.23,.717),TEAK)
    m.box((0,-.123,.738),(4.547,.387,.061),HINOKI)
    m.box((0,-.092,2.647),(4.578,.216,.132),SUGI)
    for j,key in enumerate(series):
        x=1.384*(j-1)
        plate(m,(x,-.119,1.68),.891,1.102,STORIES[key][0],INDIGO,'ffedcd',
              style='brush',mode='woodcut/'+key,edge=TEAK)
        m.box((x,-.089,.929),(.318,.024,.102),BONE)
        m.box((x,-.107,.938),(.202,.011,.007),INDIGO)
        m.rod((x,-.079,2.674),(x,-.409,2.674),.017,GUN,6)
        m.rod((x,-.409,2.679),(x,-.336,2.526),.062,GUN,10,.093)
        m.rod((x,-.346,2.531),(x,-.333,2.517),.081,BULB,9)
    m.block((0,0,1.411),(4.581,.346,2.826))


def build(b):
    r=b.random
    hill=b.count==2
    tone=OLIVE if hill else CERULEAN
    timber=TEAK if hill else '467997'
    face=('ebe2d2',BOARD)
    b.skeleton(face,IVORY,timber,tile=OAK,floor=HINOKI,shades=False)
    b.front(0,face,timber,[(s*2.498,2.989,.324,2.347,4) for s in (-1,1)],
            arch=.342,skirt=BLUESTONE,panels=hill)
    if hill:b.front(1,IVORY,timber,[(x*2.634,2.192,.608,2.345,3) for x in (-1,0,1)],arch=.389)
    b.door(timber,panel=.483)
    open_roof(b,tone)
    for s in (-1,1):
        x=s*2.487
        flower_box(b.trim,x,-D-.307,.467,2.822,timber,3*s)
        brass_lamp(b.sign,s*1.046,-D-.186,2.082,.136)
        b.sign.box((x,-D-.261,2.714),(3.422,.422,.176),timber)
    if hill:
        plate(b.sign,(0,-D-.677,2.789),2.864,.541,b.name,ENAMEL,OLIVE,edge=TEAK,style='brush')
        b.trim.box((0,-D-.338,2.914),(8.757,.583,.169),TEAK)
    m=b.room
    with m.at((0,0,SILL)):
        easel(m,(-2.818,-1.369,0),1.214,'railcar' if hill else None)
        table(m,(-1.879,-2.544,0),1.428,.728,.798,HINOKI)
        oils(m,(-1.913,-2.498,.806),r)
        pot(m,-2.36,-2.428,.806,tone,r)
        pot(m,-1.332,-2.516,.806,POTTERY,r)
        chair(m,(-1.537,-1.309,0),-1.721,TEAK)
        for i in range(16):
            x=-2.517+r.uniform(-.486,.605);y=-1.334+r.uniform(-.69,.784)
            m.ell((x,y,.006),(.029,.023,.004),r.choice(PIGMENTS),1,.19,r)
        for j in range(2):
            table(m,(-1.721+j*.862,.943,0),.862,.717,.812,OAK)
            if j:
                with m.at((-.912,.914,.819)):(maneki if not hill else globe)(m)
            else:
                books(m,-1.916,.898,.816,.331,8,r)
                cup(m,-1.431,.892,.813,ENAMEL)
        with m.at((-1.658,4.228,0)):gallery(m,('beacon','boat','nightsky') if not hill else ('bough','orange','roof'))
        with m.at((-3.791,2.078,0),pi/2):
            shelves(m,(0,0,0),2.893,r,'book',6)
        with m.at((2.048,-.331,0),-pi/2):
            gallery(m,('shrine','goldfish','gramophone') if not hill else ('cat','nightsky','cinema'))
        if not hill:
            with m.at((3.753,-.448,0),-pi/2):
                easel(m,(0,0,0),.081,'nightsky')
                table(m,(-1.461,0,0),1.266,.721,.784,TEAK)
                oils(m,(-1.461,0,.791),r)
            cabinets(m,2.022,2.56,4.21,0,tone,4,3)
        for x,y in [(-1.854,1.446),(1.095,-1.336)]:
            if hill:lamp(m,(x,y,2.83),1)
            else:
                m.post(x,y,2.518,.967,.014,GUN,6)
                lamp(m,(x,y,3.151),0)
    if hill:
        with m.at((0,0,SILL+LEVEL)):
            for j in range(2):
                y=-2.166+j*3.862
                easel(m,(-3.256,y,0),1.328,'goldfish' if j else None)
                chair(m,(-1.867,y,0),-1.182,TEAK)
            with m.at((1.839,0,0),-pi/2):
                table(m,(0,0,0),3.818,.851,.784,TEAK)
                for i in range(4):
                    pot(m,-1.423+i*.836,0,.79,r.choice(PIGMENTS),r)
                    paper(m,(-1.142+i*.837,-.127,.793),a=r.uniform(-.18,.28))
            shelves(m,(-2.227,4.047,0),3.389,r,'book',4)
    b.light((-.431,-1.352,2.882),58,'ffce88')
    b.visit('进画室','木刻版画' if hill else '灯塔油画',[(0,-1.87),(-.874,-1.798)],(-2.832,-1.583,1.417))
    if not hill:b.view('enogu','海の絵画室 · 画布',(-.894,-1.831,SILL),(-2.743,-1.682,1.329))

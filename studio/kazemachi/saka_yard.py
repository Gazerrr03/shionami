"""Wayside gardens on the landings. The centre lane always remains open."""
from ishidatami import *
from plants import FLOWERS,bloom
from motion import norm_route,timeline,mount

DARK_BEAM=('5c3935',PLANK)
BURNT=('bf4834',BRUSH)
HALO=('f9d48e',LIGHT)
ASH=('918a78',ROCK)
BISQUE=('fffbed',TILE)
DAWN=('277196',TILE)
TILECAP=('425566',SLATE)
DEW=('b3edf9',CRYSTAL)
HONEY=('d4aa69',PLANK)
VERDIGRIS=('31777b',METAL)
YAMABUKI='fada52'


def turner(m,x,y,rings,n=36):
    """A continuous lathe profile. Each (height,radius,glaze) describes one ring."""
    for (z,r,c),(zz,rr,_) in pairs(rings):
        for (a,b),(u,v) in pairs(circle(n)+[(1.,0.)]):
            m.face([(x+a*r,y+b*r,z),(x+u*r,y+v*r,z),(x+u*rr,y+v*rr,zz),(x+a*rr,y+b*rr,zz)],c)


def rack(m,x,y,z,w,d,t=ZELKOVA):
    for i in (-1,1):
        for j in (-1,1):
            m.box((x+(w*.5-.078)*i,y+(d*.5-.079)*j,z*.5),(.078,.078,z),t)
            m.box((x+(w*.5-.078)*i,y+(d*.5-.079)*j,.038),(.095,.095,.076),IRONWORK)
        for h in (.114,z-.095):
            m.box((x+(w*.5-.078)*i,y,h),(.042,d-.129,.061),t)
            m.box((x,y+(d*.5-.049)*i,h),(w-.123,.063,.069),shade(t,.916))
    for i in range(5):
        m.box((x,y+(i-2)*d/5,z-.024),(w,d*.196,.048),shade(t,1.26+.114*cos(3.4*i)))
    m.block((x,y,z*.5),(w,d,z))


def kiku(m,x,y,z,r,palette=FLOWERS):
    """Small hand thrown vase with a spray of inland daisies."""
    m.post(x,y,z,.131,.071,DAWN,14,.087)
    m.post(x,y,z+.13,.081,.087,BISQUE,14,.051)
    m.loop((x,y,z+.211),.05,.012,DAWN,16)
    for _ in range(7):
        a=r.uniform(0,tau)
        v=r.uniform(.047,.163)
        h=r.uniform(.292,.47)
        p=(x+v*sin(a),y+v*cos(a),z+h)
        m.line([(x,y,z+.157),(x+v*.29*sin(a),y+v*.29*cos(a),z+h*.814),p],.005,'506e36',4)
        petal(m,(x,y,z+.211),.162,.054,a,r.uniform(.2,1.09),r.choice(ALOES))
        bloom(m,p,r.uniform(.03,.063),r.choice(palette),r,7)


def roof(m,w,d,h,rise,material=TILECAP):
    for side in (-1,1):
        a=w*side
        m.slab([(0,-d,h+rise),(a,-d,h),(a,d,h),(0,d,h+rise)][::side],.042,material,DARK_BEAM)
        for i in (-1,1):m.beam((0,i*d,h+rise-.055),(a,i*d,h-.055),.086,.097,ZELKOVA)
        for x in steps(.043,w,.105):
            z=h+rise*(1-x/w)+.012
            m.rod((x*side,-d-.025,z),(x*side,d+.025,z),.035,material,8)
            m.rod((x*side,-d-.048,z),(x*side,-d-.022,z),.05,shade(material,1.17),8)
    m.rod((0,-d-.073,h+rise+.026),(0,d+.073,h+rise+.026),.067,material,8)


def jizo():
    """A rain shelter, votive bib, prayer beads, fresh flowers and an orange."""
    m=Mesh()
    r=rng('石仏')
    m.box((0,0,.164),(.944,.699,.326),('847d71',STONE),False)
    m.box((0,0,.341),(1.097,.787,.078),GRANITE,False)
    for x in (-.433,.433):
        for y in (-.225,.225):
            m.box((x,y,.976),(.083,.081,1.331),DARK_BEAM,False)
            m.box((x,y,.423),(.091,.093,.09),BRASS)
    m.box((0,.248,.956),(.93,.073,1.161),('7c5341',BOARD))
    for s in (-1,1):
        m.box((s*.436,0,1.587),(.092,.844,.103),ZELKOVA)
        m.box((0,s*.257,1.522),(1.23,.083,.068),DARK_BEAM)
    roof(m,.65,.41,1.632,.313)
    # Lathed base and folded robes.
    m.post(0,0,.387,.109,.301,ASH,10,.32)
    m.post(0,0,.495,.057,.305,GRANITE,10,.274)
    for a,b in circle(14):
        m.ell((.247*a,.23*b,.518),(.05,.061,.081),('b0a997',ROCK),1,axis=(a,b,1))
    m.ell((0,.042,.738),(.251,.191,.297),ASH,2)
    for s in (-1,1):
        m.ell((s*.144,-.05,.676),(.162,.183,.102),ASH,1)
        m.ell((s*.143,-.086,.828),(.092,.084,.163),('9f9989',ROCK),1,axis=(s*.24,.42,-1.))
    m.ell((0,.001,1.108),(.198,.171,.204),('b4b1a2',ROCK),3)
    m.ell((0,.005,1.234),(.206,.18,.12),BURNT,2)
    for j in range(32):
        a=tau*j/32
        m.ell((.199*sin(a),.169*cos(a),1.203+.008*sin(7*a)),(.023,.024,.033),shade(BURNT,.983+.126*sin(j)),1)
    for s in (-1,1):
        m.ell((s*.188,0,1.081),(.041,.04,.071),GRANITE,1)
        m.line([(x*s,-.172+x*x*2.11,1.091+.007*cos((x-.081)*42)) for x in steps(.038,.115,.01)],.007,'45403b',6)
    m.ell((0,-.17,1.056),(.019,.018,.019),GRANITE,1)
    m.line([(x,-.154+1.12*x*x,1.006+.009*(x/.049)**2) for x in steps(-.049,.049,.009)],.005,'604741',5)
    m.ell((0,-.149,.864),(.159,.04,.141),BURNT,2)
    m.loop((0,-.169,.858),.117,.011,('d64d3c',BRUSH),21,'y')
    for s in (-1,1):
        m.ell((s*.032,-.218,.833),(.032,.044,.078),GRANITE,2,axis=(-s*.33,0.,1.))
    for j in range(17):
        t=tau*j/17
        m.ell((.086*cos(t),-.232,.764+.092*sin(t)),(.014,.013,.015),DARK_BEAM,0)
    for x in (-.338,.344):kiku(m,x,-.231,.389,r,['fdf6ce','ffed58','f99291'])
    m.post(.025,-.285,.384,.016,.117,BISQUE,14,.146)
    m.ell((.025,-.284,.457),(.081,.079,.066),'f99a29',1)
    petal(m,(.025,-.284,.514),.092,.034,-.514,.108,'6c9a35')
    return m


def fish_coat(i):
    m=Mesh()
    # The paired tail spreads behind the body. Tiny irises and scales stay
    # legible at a child's viewing height above a 65cm porcelain bowl.
    red=('f44023','ffa52c','f65129','192e4a')[i]
    m.ell((.006,0,0),(.047,.027,.025),BISQUE if i==2 else red,2)
    m.ell((.038,0,0),(.022,.023,.022),red,1)
    for s in (-1,1):
        m.ell((.043,.018*s,.009),(.008,.007,.008),BISQUE,1)
        m.ell((.045,.021*s,.012),(.005,.005,.006),'171e26',1)
        m.ell((.047,.023*s,.016),(.002,.002,.002),'fff1a5',0)
        f='ff9d7c' if i!=3 else '4a7295'
        m.ell((-.065,.013*s,.002),(.031,.016,.009),f,1,axis=(-1.,s*.55,.14))
        m.ell((-.043,.004*s,.001),(.021,.011,.01),red,1)
        m.ell((.003,.026*s,-.002),(.022,.009,.004),f,1,axis=(-.8,s*.486,-.2))
    if i!=3:
        for k in range(5):
            x=.007-.016*cos(k*3.37)
            y=.013*sin(k*4.15)
            c=red if i==2 else 'ffc35a' if i==0 else 'fc772c'
            m.ell((x,y,.017),(.011,.007,.007),c,0)
    return m


def water_bowl(w,o,a,key):
    m=Mesh()
    sea=Mesh()
    r=rng('夜のびいどろ')
    rack(m,0.,0.,.627,1.792,.747,DARK_BEAM)
    for i,x in enumerate((-.414,.414)):
        c=DAWN if not i else ('b84622',TILE)
        z=.631
        turner(m,x,0,[(z,.159,c),(z+.038,.178,BISQUE),(z+.058,.224,c),(z+.128,.283,BISQUE),
                       (z+.198,.317,c),(z+.273,.336,BISQUE),(z+.276,.308,'b2dfdb'),
                       (z+.127,.27,'7fb6ba'),(z+.049,.157,'84c8ce')],44)
        m.post(x,0,z+.022,.036,.211,'81c5cb',32)
        m.loop((x,0,z+.266),.325,.017,BISQUE,42)
        m.loop((x,0,z+.195),.319,.007,c,36)
        m.loop((x,0,z+.165),.305,.004,c,36)
        for j in range(19):
            b=tau*j/19
            m.ell((x+.295*sin(b),.295*cos(b),z+.149),(.019,.019,.023),c,0)
        for j in range(93):
            b=j*2.4
            d=.203*sqrt((j+.5)/93)
            m.ell((x+d*cos(b),d*sin(b),z+.053),(r.uniform(.009,.028),.021,.012),r.choice(('a7cab6','8ebaaf','487286','a5dbce','8cc5be','dcddd1')),0,.18,r)
        sea.face([(x+u*.306,v*.306,z+.227) for u,v in circle(42)],('a9e4ee',CRYSTAL))
        for j in range(3):
            u=r.uniform(.481,1.81)
            sx=x+.213*sin(u)
            sy=.226*cos(u)
            q=[(sx,sy,z+.23)]+[(sx+.058*cos(t),sy+.056*sin(t),z+.231) for t in steps(u+.375,u+tau-.091,.377)]
            for p1,p2 in pairs(q[1:]):m.face((q[0],p1,p2),r.choice(('689c3a','7caf41','85b642')))
            if j==1:bloom(m,(sx,sy,z+.232),.043,'ffbacd',r,9)
        for k in (0,1):
            # Separated radii. Cap the orbit speed so the long fins do not
            # cross the porcelain lip, lilies or a second swimmer.
            j=i*2+k
            body='stair/kingyo/goldfish'+str(j)
            w.add(body,fish_coat(j),'arcades',False)
            path=[]
            R=.194 if k==0 else .077
            for t in steps(0.,tau,.047):
                ang=t+1.371*j
                p=rotpt((x+R*cos(ang),R*sin(ang),z+.151+.024*sin(3*ang+1.22*j)),a,o)
                path.append([t*R/(.072 if k==0 else .041),*p,a+pi*.5+ang,R*t])
            uid='kingyo-'+str(j)
            w.routes[uid]=norm_route(path)
            mount(w,timeline(w,uid,uid,j*.477,'swim'),body,layer='props',zone=key)
    m.box((0,0,.275),(1.562,.578,.151),('804128',PLANK),False)
    # Two round paper scoops drying on the near edge of the stall.
    for x,s in ((-.778,1),(.778,-1)):
        y=-.244
        m.post(x,y,.636,.003,.063,('fff5da',BRUSH),24)
        m.loop((x,y,.638),.064,.006,BURNT,24)
        m.rod((x+.055*s,y-.031,.638),(x+.222*s,y-.124,.638),.009,HONEY)
        m.rod((x+.054*s,y-.03,.638),(x+.083*s,y-.046,.638),.012,BURNT)
    for x in (-.831,.831):
        m.post(x,.247,.627,1.586,.027,HONEY,8)
        m.post(x,.247,2.174,.056,.039,ZELKOVA,8)
    m.rod((-.891,.248,2.17),(.891,.248,2.17),.025,DARK_BEAM)
    for j in range(5):
        x=(j-2)*.328
        m.post(x,.248,1.912,.239,.004,IRONWORK,5)
        lantern(m,(x,.247,1.88),.112,('f37d51' if j%2 else 'ffe597',LIGHT))
    m.box((0,.273,1.477),(1.714,.042,.316),ZELKOVA)
    print_at(m,(0,.246,1.477),1.65,.28,'金 魚 す く い','fff8db','b74635','brush',mode='bare',lit=True)
    w.put('stair/kingyo/pool-surface',sea,'props',key,'arcades',False,o,a)
    w.put('stair/kingyo/porcelain',m,'props',key,'arcades',8,o,a)
    w.light(rotpt((0,-.009,1.735),a,o),'ffdfad',32,.264)


def bamboo_well():
    """A stone basin, bamboo pipe, a thin arc of water and two wooden ladles."""
    m=Mesh()
    m.box((0,0,.067),(1.43,.786,.136),('999286',STONE),False)
    m.box((0,0,.201),(1.122,.571,.151),ASH,False)
    m.box((0,0,.47),(1.329,.737,.416),('a3a38e',ROCK),False)
    for j in (-1,1):
        m.box((.616*j,0,.742),(.096,.743,.151),GRANITE,False)
        m.box((0,.326*j,.742),(1.185,.091,.151),GRANITE,False)
    m.box((0,0,.713),(1.182,.569,.043),('559eac',WATER))
    bamboo=('a7a658',PLANK)
    for x in (-.481,-.374):
        m.post(x,.287,.764,.613,.038,bamboo)
        m.post(x,.287,1.212,.028,.043,'a8a266')
    m.rod((-.43,.421,1.284),(-.43,-.001,1.218),.046,bamboo,10)
    m.rod((-.43,0.,1.218),(-.43,-.017,1.215),.036,'575838',10)
    arc=[(-.431,-.018-.133*t,1.207-.082*t-.409*t*t) for t in steps(0,1.,.067)]
    m.line(arc,.0097,('bef4ff',CRYSTAL),6)
    for i in (1,2,3):
        m.loop((-.431,-.151,.738),.043*i,.0024,('a2dce4',FOAM),22)
    for j in (-1,1):
        x=.221+.178*j
        m.rod((x,-.411,.834),(x,.413,.834),.015,BAMBOO,9)
    for k in (-1,1):
        m.post(.266,.111*k,.848,.079,.089,HONEY,14,.081)
        m.post(.266,.111*k,.918,.012,.069,'80574a',14)
        m.rod((-.193,.111*k,.876),(.224,.111*k,.876),.014,LIGHTWOOD)
    return m

def farmstand(tag):
    """A coin jar, two boxes of windfalls and a bias-cut cotton shade."""
    m=Mesh()
    r=rng('無人',tag)
    lemon=tag=='lemon'
    leaf=('4d7b4f',BRUSH) if lemon else ('d96d2a',BRUSH)
    rack(m,0,0,.647,1.529,.618)
    for s in (-1,1):
        m.post(.693*s,.211,0.,2.182,.038,BAMBOO)
        m.post(.693*s,.216,1.783,.142,.045,DARK_BEAM)
        m.beam((s*.693,.214,1.711),(s*.693,-.374,2.008),.041,.058,ZELKOVA)
        m.beam((s*.693,.224,2.122),(s*.693,-.4,2.017),.052,.079,ZELKOVA)
    for i in range(7):
        a=(i-3.5)*.231
        b=a+.231
        hue=leaf if i%2==0 else ('f9efdd',BRUSH)
        m.face([(a,-.403,2.054),(b,-.403,2.054),(b,.328,2.19),(a,.328,2.19)],hue)
        m.face([(a,-.403,2.054),(b,-.403,2.054),(b,-.427,1.941),
                ((a+b)*.5,-.433,1.89),(a,-.427,1.941)],hue)
    m.box((0,.211,1.741),(1.356,.052,.287),DARK_BEAM)
    print_at(m,(0,.181,1.74),1.289,.253,'島のレモン' if lemon else '山のみかん','473726','ffe1a6','brush',mode='bare')
    for s in (-1,1):
        x=s*.414
        for k in (-1,1):
            m.box((x+.292*k,0,.736),(.023,.527,.181),HONEY)
            for h in (.688,.767):
                m.box((x,.264*k,h),(.596,.022,.069),HONEY)
        for i in range(34):
            radius=.228*sqrt((i+.5)/34)
            a=i*2.399
            u=x+radius*cos(a)
            v=radius*.874*sin(a)
            z=.75+.155*(1.-radius**2/.055)+.032*sin(i*1.974)
            paint=shade('ffda32' if lemon else 'ff9324',r.uniform(.864,1.153))
            m.ell((u,v,z),(.063,.062,.087 if lemon else .056),paint,1,.085,r,
                  axis=(r.uniform(-1.46,1.46),r.uniform(-1.9,1.9),.63))
            if i%3:
                petal(m,(u,v,z+.043),.091,.051,a,.161,r.choice(ALOES))
    m.box((0,-.121,.794),(.184,.213,.292),VERDIGRIS)
    m.box((0,-.157,.94),(.212,.212,.067),VERDIGRIS)
    m.box((0,-.166,.976),(.132,.016,.01),DARK_BEAM)
    m.box((0,-.307,.606),(.489,.048,.181),ZELKOVA)
    print_at(m,(0,-.334,.606),.465,.152,'一袋　百円','483527','fff7e3','brush',mode='bare')
    kiku(m,0,.178,.654,r)
    m.block((0,0,.873),(1.509,.548,.459))
    return m


def bookcase():
    """Take one, leave one. The latch has been mended with red twine."""
    m=Mesh()
    r=rng('かえっこ')
    m.post(0,0,.027,.233,.227,GRANITE,6)
    m.post(0,0,.141,.708,.131,ZELKOVA)
    m.box((0,.217,1.282),(.893,.058,1.003),DARK_BEAM)
    for x in (-.436,.436):m.box((x,0,1.273),(.05,.462,.992),ZELKOVA)
    for i,z in enumerate([.782,1.128,1.466,1.727]):
        m.box((0,0,z),(.963,.521,.056),HONEY)
        if i==3:break
        x=-.377
        while x<.361:
            t=r.uniform(.035,.083)
            b=r.uniform(.172,.264) if i<2 else r.uniform(.127,.183)
            c=r.choice(('437b7d','eba569','51739a','db6251','e9c790','955548','487d4b'))
            m.box((x+t*.5,-.022,z+.036+b*.5),(t*.92,.311,b),ink(c,BRUSH))
            for j in (.286,.798):
                m.box((x+t*.5,-.18,z+.034+b*j),(t*.73,.014,.011),BISQUE)
            x+=t
    for x in (-.207,.207):
        m.box((x,-.229,1.257),(.029,.034,.891),DARK_BEAM)
        m.post(x,-.278,1.2,.091,.016,BURNT,6)
    m.box((0,-.224,.892),(.936,.045,.162),DAWN)
    print_at(m,(0,-.249,.892),.898,.136,'まちかど図書箱','fff8da','215577',mode='bare')
    roof(m,.593,.314,1.789,.283,BURNT)
    m.block((0,0,.923),(.914,.529,1.814))
    return m


def chalk_board(m):
    r=rng('けんけんぱ')
    for i,dy in enumerate((0,.352,.729,1.056,1.38,1.71,2.08,2.43)):
        paired=i in (2,4,7)
        c=('fff5ec','fefccc','81deef','ffbaa5')[i%4]
        for k in ((-1,1) if paired else (0,)):
            x=.236*k+r.uniform(-.026,.026)
            pts=[(x+u*r.uniform(.174,.199),dy+v*r.uniform(.168,.193),.017) for u,v in circle(24)]
            m.line(pts+[pts[0]],.0127,c,4)
    for k in range(10):
        x=.712+r.uniform(.0,.211)
        y=r.random()*2.116
        petal(m,(x,y,.027),r.uniform(.081,.156),.086,r.uniform(0,tau),.009,'fef7c9',.029)
    for x in (-.706,.729):
        m.rod((x,1.839,.018),(x+.072,1.899,.019),.016,'ffe6c9',7)


def star(m,c,r,color):
    pts=[]
    for i,(x,z) in enumerate(circle(10,pi/2)):
        k=r*(.49 if i%2 else 1.)
        pts.append(vadd(c,(x*k,0,z*k)))
    for a,b in pairs(pts+pts[:1]):
        for side in (-1,1):m.face([a,vadd(c,(0,side*r*.27,0)),b],color)
    m.line(pts+pts[:1],r*.049,GOLD_LEAF,5)


def fan(m,p,r,c):
    x,y,z=p
    m.post(x,y,z-.052,.086,.044,'f7d99d')
    for i in range(8):
        a=i*pi*.25
        b=a+.795
        h=shade(c,1.14 if i%2 else .95)
        q=(x+r*cos(a),y+r*sin(a),z-.064)
        f=(x+r*cos(b),y+r*sin(b),z-.064)
        m.face([p,q,f],h)
        m.rod(q,p,.008,BAMBOO,5)
        m.rod(q,f,.012,HONEY,6)


def sky_chain(w,key,lane,land,j,style,count):
    """Suspended kit. Use the actual skew of the two handrails as its baseline."""
    from glasswork import furin
    band,u=lane
    tag,stone,body,tone=STAIRS[lane]
    v,b,z=land[j]
    t=v+.846 if j in (0,1) else b-.884
    half=half_link(u)-.147
    r=rng('夏空',tag,j)
    m=Mesh()
    a,b=[pt(u+s*half,t,z+.016) for s in (-1,1)]
    length=dist(a,b)
    az=frame(a,b)
    h=3.844 if j>0 else 4.346
    bow=min(.397,length*.119)
    posts=[]
    for x in (0,length):
        m.post(x,0,0,h+.121,.049,IRONWORK,8)
        m.post(x,0,.022,.188,.092,GRANITE,8)
        m.post(x,0,h+.089,.038,.078,GOLD_LEAF,10)
        m.post(x,0,h+.128,.101,.087,IRONWORK,8,.009)
        posts.append((x,0,h))
    cable(m,*posts,bow,.013,IRONWORK,32)
    for i in range(count):
        p=(i+.5)/count
        x=p*length
        y=0
        cord=r.uniform(.104,.438)
        h0=h-4*bow*p*(1-p)
        ht=h0-cord
        m.post(x,y,ht,cord,.005,IRON,4)
        if style=='stars':
            star(m,(x,y,ht-.12),r.uniform(.11,.179),(tone if i%2 else 'fff0c3',LIGHT))
            for di in range(2):
                u1=x-.047+di*.088
                m.post(u1,0,ht-.418,.256,.0037,BRASS,4)
                m.ell((u1,0,ht-.398),(.017,.017,.029),HALO,0)
        elif style=='furin':
            with m.at((x,y,ht),r.uniform(-.32,.36)):furin(m,(0,0,0),i+j,.136)
            wish='stair/tanzaku'+str(i%6)
            if not w.has(wish):
                # Use new keys while preserving the original six embroidery patterns.
                m2=Mesh()
                m2.post(0.,0.,-.248,.246,.0045,SEAL)
                m2.ell((0,0,-.089),(.019,.019,.049),BRASS,1)
                fg=['286398','cb423b','446893','2a7472','325485','785b83'][i%6]
                paper='e9eedb'
                m2.box((0,0,-.419),(.117,.008,.381),(paper,BRUSH))
                for f in (0,pi):
                    with m2.at(yaw=f):
                        print_at(m2,(0,-.005,-.421),.114,.368,
                                 ('風','鈴','みなと','五月','坂道','光')[i%6],fg,paper,'brush',vert=True,mode='bare')
                w.add(wish,m2,'arcades')
            w.place(wish,rotpt((x,y,ht-.098),az,a),az,1.,'props',key,'chime-'+tag+'-'+str(j)+'-'+str(i))
        elif style=='fan':
            fan(m,(x,y,ht),.212,ink(tone if i%2 else 'ce4652',BRUSH))
            for q,k in enumerate((.193,.314,.291)):
                m.face([(x-.073+.047*q,0,ht-.051),(x-.039+.047*q,.023,ht-.047),
                        (x+.022+.047*q,.181+k*.103,ht-k),(x-.011+.047*q,.174,ht-k+.011)],
                       ink(('fff5dc','efc663','f9a6b9')[q],BRUSH))
        elif style=='fish':
            color=('eb5340','ec8c39','eb7661','cd4940')[i%4]
            with m.at((x,y,ht-.115),-.35+.21*(i%3)):
                m.ell((0,0,0),(.13,.102,.113),(color,LIGHT),2)
                m.face([(.087,0,.032),(.247,.083,.127),(.221,.024,.003),(.237,.04,-.117),(.093,0,-.02)],
                       ('ff9665',LIGHT))
                for f in (-1,1):
                    m.ell((-.06,f*.087,.027),(.032,.019,.032),PEARL,1)
                    m.ell((-.064,f*.097,.029),(.019,.014,.021),DARK,1)
                    m.ell((.032,f*.112,-.047),(.066,.014,.028),('f7be64',LIGHT),1,axis=(1.,0.,-.51))
                m.ell((-.12,0,-.027),(.019,.049,.031),PEARL,1)
        if i==count//2:
            w.light(rotpt((x,0,ht-.236),az,a),'fff0b5' if style=='stars' else 'ffb05a',79,.342)
    w.put('stair/'+tag+'/line'+str(j),m,'street',key,'arcades',False,a,az)


def courtyard(w,key,lane,land):
    tag,stone,body,tone=STAIRS[lane]
    band,u=lane
    half=half_link(u)

    def slot(j,s,t,depth):
        v,b,z=land[j]
        v=v+(b-v)*t
        a=side_yaw(u,v)-pi/2
        # Advance normal to the actual wall. Across warped lots the lateral
        # scale of a local UV metre can vary by a third.
        edge=pt(u+s*half,v,z+.011)
        p=rotpt((-s*depth,0.,0.),a,edge)
        return p,a-s*pi*.5

    def show(name,label,p,a,offset,target):
        w.view(name,label,rotpt(offset,a,p),rotpt(target,a,p))

    if tag=='sanju':
        p,a=slot(2,1,.783,.606)
        w.put('stair/sanju/jizo',jizo(),'craft',key,'arcades',9,p,a)
        w.light(rotpt((0,-.481,1.347),a,p),'ffad6f',34,.316)
        show('jizo','三重塔の坂 · お地蔵さま',p,a,(.368,-1.742,.021),(0.,-.05,.932))
    if tag=='kingyo':
        p,a=slot(1,1,.257,.648)
        water_bowl(w,p,a,key)
        show('kingyo','金魚坂 · すくい鉢',p,a,(-.204,-1.06,.016),(.116,.033,.945))
        sky_chain(w,key,lane,land,0,'fish',6)
    if tag=='yu':
        p,a=slot(2,-1,.226,.67)
        w.put('stair/yu/basin',bamboo_well(),'craft',key,'arcades',8,p,a)
        w.light(rotpt((0,-.092,1.817),a,p),'ffc683',36,.42)
    if tag=='sakura':
        for j in (1,2,3):sky_chain(w,key,lane,land,j,'fan',7)
    if tag=='hoshi':
        for j in (1,2,3):sky_chain(w,key,lane,land,j,'stars',7)
    if tag in ('lemon','mikan'):
        p,a=slot(2,-1,.253,.568)
        w.put('stair/'+tag+'/fruit',farmstand(tag),'craft',key,'arcades',9,p,a)
        w.light(rotpt((0,-.092,1.659),a,p),'ffdb93',28,.287)
        if tag=='lemon':
            show('lemon','檸檬坂 · 直売所',p,a,(-.882,-1.439,.02),(.033,0.,1.294))
    if tag=='furin':
        for j in (1,2,3):sky_chain(w,key,lane,land,j,'furin',6)
        v,b,z=land[3]
        w.view('furin-stairs','風の石段 · 短冊',pt(u-.267,b-.288,z+.022),pt(u+.018,b-.948,z+3.00))
    if tag=='hon':
        p,a=slot(0,-1,.69,.642)
        w.put('stair/hon/library',bookcase(),'craft',key,'arcades',8,p,a)
        m=Mesh()
        chalk_board(m)
        v,b,h=land[0]
        t=v+1.891
        w.put('stair/hon/chalk',m,'props',key,'arcades',False,pt(u-.916,t,h+.007),side_yaw(u,t)-pi/2)

    from miharashi import outlook
    if where:=outlook(w,key,lane,land,slot):
        p,a,point,target=where
        return rotpt(point,a,p),rotpt(target,a,p)

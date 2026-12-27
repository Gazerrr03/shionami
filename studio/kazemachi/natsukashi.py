"""Market still lives from the eyeline of a customer or a shopkeeper."""
from yatai import *

SODA=('52afa9',METAL)
ASA='ea5653'
HONEY='ffda8d'
PASTEL=['ec6d7a','47c2c7','faad39','82c763','4083cb','ea593b','9f73c2']
ICE='e2f2fb'
B=SHELF


def vat(m,p,r,h,staves=16):
    x,y,z=p
    m.post(x,y,z,h*.837,r*.914,OIL,staves,r)
    m.post(x,y,z+h*.786,h*.15,r*.964,('468e95',METAL),staves)
    for i in range(staves):
        a=i*tau/staves
        u,v=r*cos(a),r*sin(a)
        m.rod((x+u*.901,y+v*.901,z+.016),(x+u,y+v,z+h),r*.026,shade(WICKER,1.+.116*sin(i)),5)
    for i in range(3):
        m.loop((x,y,z+h*(.155,.729,.936)[i]),r*(.932,.997,.995)[i],r*(.035,.032,.061)[i],TAR if i<2 else WICKER,staves,'z',6)


def tray(m,p,w,d,c=OIL):
    x,y,z=p
    m.box((x,y,z+.02),(w,d,.04),PALE_WOOD)
    for s in (-1,1):
        m.box((x+s*(w*.5-.015),y,z+.052),(.029,d,.103),c)
        m.box((x,y+s*(d*.5-.014),z+.051),(w-.023,.028,.102),c)


def pot(m,x,y,z,r,h,c):
    m.post(x,y,z,h*.326,.86*r,shade(c,.781),14,r)
    m.post(x,y,z+h*.325,h*.574,r,c,14,.983*r)
    m.post(x,y,z+h*.896,h*.11,.979*r,shade(c,.866),14,.88*r)
    m.loop((x,y,z+h),.886*r,.005,shade(c,1.179),15)


def coinbox(m,x=-1.426):
    m.box((x,-.721,B+.056),(.23,.214,.119),LACQUER)
    m.box((x,-.721,B+.122),(.222,.217,.019),OIL)
    m.box((x,-.73,B+.135),(.159,.024,.006),TAR)
    m.box((x,-.833,B+.088),(.066,.01,.057),BRASS)
    for i in range(8):
        m.post(x+.035*sin(i*1.71),-.966+.039*cos(i*2.87),B+.004+i*.003,.003,.019,BRASS if i%3 else STEEL,13)


def shaved(m,d,r):
    # Cast-iron hand cranked shaver, from the mounting feet to the flywheel.
    blue=('21788a',METAL)
    with m.at((-.799,-.716,B)):
        m.box((0,0,.048),(.462,.401,.086),blue)
        m.post(0,0,.081,.03,.174,STEEL,22)
        for s in (-1,1):
            x=.18*s
            m.post(x,0,.071,.784,.027,blue,9,.019)
            for j in (.088,.342,.732):m.post(x,0,j,.037,.041,BRASS,10)
        m.post(0,0,.343,.046,.211,blue,22)
        m.post(0,0,.408,.187,.147,ICE,14,.136)
        m.post(0,0,.606,.023,.149,STEEL,17)
        m.post(0,0,.627,.41,.021,STEEL,9)
        m.box((0,0,.781),(.419,.111,.068),blue)
        m.loop((0,0,1.042),.087,.011,blue,18)
        m.rod((0,0,.708),(-.307,0,.708),.031,BRASS,8)
        m.loop((-.279,0,.708),.233,.019,blue,24,'x')
        for i in range(7):
            a=i*tau/7
            m.rod((-.28,0,.708),(-.28,.224*cos(a),.708+.224*sin(a)),.011,blue,6)
        m.rod((-.28,0,.941),(-.389,0,.941),.017,IRON,6)
        m.rod((-.383,0,.941),(-.491,0,.941),.022,OIL,8)
        m.post(0.,0.,.112,.096,.073,PAPER,18,.132)
        m.ell((0.,0.,.207),(.118,.128,.083),ICE,2,.055,r)
        for j in range(5):
            d.post(0,0,.842+j*.033,.006,.027,BRASS,12)
    for i,(flavour,paint) in enumerate(zip(('いちご','宇治金時','ブルー','みぞれ','レモン'),
                                           ('f33d5a','649442','36bbda','ffdede','ffd836'))):
        x=-.242+.292*i
        y=-.918+.035*cos(i*1.747)
        m.post(x,y,B,.161,.076,EGG,16,.134)
        m.post(x,y,B+.045,.061,.097,paint,16,.116)
        m.loop((x,y,B+.161),.137,.009,'fff9ed',18)
        m.ell((x,y,B+.176),(.131,.133,.141),ICE,2,.061,r)
        m.ell((x,y,B+.263),(.101,.099,.083),paint,2,.1,r)
        for j in range(9):
            a=j*tau/9
            d.ell((x+.087*cos(a),y+.082*sin(a),B+.271),(.024,.025,.037+r.random()*.042),
                  blend(paint,ICE,r.random()*.616),1,.15,r)
        d.rod((x+.036,y+.073,B+.206),(x+.124,y+.088,B+.406),.009,paint,5)
        d.ell((x+.124,y+.088,B+.406),(.014,.021,.029),paint,1)
        for j in range(2):
            yy=.474+.171*j
            pot(m,x,yy,B,.078,.203,paint)
            d.post(x,yy,B+.202,.047,.046,PAPER,14)
            d.post(x,yy,B+.242,.043,.038,HONEY,13)
            d.rod((x,yy,B+.282),(x,yy-.078,B+.284),.009,SILVER)
            if not j:print_at(d,(x,yy-.081,B+.113),.119,.081,flavour,AI,EGG,mode='bare')
    # Traditional ice flag with indigo waves and a red kanji.
    m.rod((1.702,-1.118,2.148),(1.039,-1.118,2.148),.017,OIL)
    for x in (1.079,1.628):d.post(x,-1.154,2.053,.107,.007,HONEY)
    print_at(d,(1.348,-1.177,1.85),.58,.523,'氷',SEAL,'fff6dd','brush',mode='bare',lit=True)
    for j in range(4):wave(d,(1.136+j*.139,-1.183,1.632),.148,.059,'205799')


def soda_bottle(m,d,p,k=0):
    x,y,z=p
    # Pinched marble-stopper neck, narrow bands of refracted green glass.
    levels=((0,.05),(.114,.051),(.146,.047),(.182,.029),(.204,.032),(.236,.023),(.263,.027))
    for j,((a,r),(b,s)) in enumerate(pairs(levels)):
        m.post(x,y,z+a,b-a,r,shade(SODA,.834+.116*(j%3)),11,s)
    m.post(x,y,z+.024,.072,.052,'3d7291' if k%2 else '308fa1',11)
    m.post(x,y,z+.049,.016,.0535,EGG,11)
    m.post(x,y,z+.254,.022,.034,'335783',11)
    d.post(x,y,z+.261,.009,.035,'78ceeb',11)
    d.ell((x,y-.018,z+.191),(.016,.017,.016),'c0f6ed',1)
    d.rod((x+.03,y-.036,z+.109),(x+.016,y-.027,z+.173),.004,ICE,5)


def ramune(m,d,r):
    # Bottles tumbling in two chilled wooden tubs. Distinctive handle and
    # translucent chips make sense up close, dark vats read from the train.
    for x in (-.838,-.177,.505):
        y=-.769
        vat(m,(x,y,B),.296,.204,20)
        for i in range(7):
            a=i*tau/6
            u,v=x+.174*cos(a)*(i!=6),y+.172*sin(a)*(i!=6)
            soda_bottle(m,d,(u,v,B+.137+r.uniform(.0,.036)),i)
        for i in range(26):
            a=i*tau*.3819
            dist0=r.uniform(.108,.261)
            d.ell((x+dist0*cos(a),y+dist0*sin(a),B+.194+r.random()*.036),(.038,.042,.031),r.choice([ICE,'b0dbdf','9acfd9']),0,.226,r)
        m.rod((x-.279,y+.068,B+.181),(x,y+.31,B+.407),.016,WICKER,5)
        m.rod((x+.279,y+.068,B+.181),(x,y+.31,B+.407),.016,WICKER,5)
    for x in (-1.246,-.425,.396,1.193):
        tray(m,(x,.66,B),.715,.448,STEEL)
        for i in range(8):
            soda_bottle(m,d,(x+(i%4-1.5)*.147,.581+i//4*.138,B+.045),i)


def toffee(m,d,r):
    for j in range(3):
        x=-.786+j*.772
        tray(m,(x,-.765,B),.71,.632)
        for s in (-1,1):
            for i in range(3):
                u,v=x+(i-1)*.216,-.771+.158*s
                z=B+.182+(s+1)*.044+r.uniform(0.,.014)
                c=r.choice(['f73629','ff5745','ae181a','d52035']) if j!=2 else 'ec9b2f'
                m.post(u,v,B+.024,z-B,.011,PALE_WOOD,6)
                m.ell((u,v,z+.078),(.092,.093,.085),ink(c,METAL),2,.035,r)
                m.ell((u-.057,v-.053,z+.122),(.011,.016,.016),'fff6d8',1)
                m.ell((u+.031,v-.081,z+.073),(.008,.011,.019),'ff9a69',1)
                for k in range(7):
                    a=k*tau/7
                    d.ell((u+.057*cos(a),v+.057*sin(a),z+.024),(.029,.029,.032),shade(c,.891),1)
    for j in range(2):
        x=1.425*(-1)**j
        tray(m,(x,.606,B),.39,.478)
        for i in range(6):
            m.ell((x+(i%2-.5)*.16,.457+i//2*.146,B+.129),(.078,.078,.081),r.choice([RED,ASA,'be432a']),1)
    m.post(-.164,.6,B,.297,.238,STEEL,21)
    m.post(-.164,.6,B+.295,.023,.206,'a52a25',19)
    m.rod((-.084,.6,B+.284),(.185,.6,B+.738),.016,OIL,7)
    m.loop((-.164,.6,B+.322),.233,.016,SILVER)


def takoyaki(m,d,r):
    x=-.577
    y=-.74
    m.box((x,y,B+.092),(1.377,.624,.182),STEEL)
    m.box((x,y,B+.192),(1.406,.607,.049),IRON)
    for i in range(9):
        for j in range(4):
            u,v=x+(i-4)*.148,y+(j-1.5)*.143
            c=r.choice(['e7a346','d48234','cd6e2d','f4bf63'])
            d.loop((u,v,B+.22),.061,.005,DARK,11)
            if i==8 and j<2:continue
            m.ell((u,v,B+.217),(.056,.056,r.uniform(.036,.062)),c,1,.064,r)
            for k in range(3):
                d.ell((u+r.uniform(-.039,.037),v+r.uniform(-.029,.029),B+.261),(.009,.004,.006),r.choice(['638545','b56621',CREAM]),0)
    for i in range(3):
        m.rod((x+(i-1)*.379,y-.335,B+.073),(x+(i-1)*.379,y-.307,B+.073),.056,'2a3840',12)
        m.box((x+(i-1)*.379,y-.339,B+.096),(.011,.008,.025),EGG)
    for i in range(3):
        u=.375+.31*i
        tray(m,(u,-.791,B),.303,.464,PALE_WOOD)
        for j in range(6):
            v=-.797+(j//2-1)*.138
            a=u+(j%2-.5)*.114
            m.ell((a,v,B+.115),(.058,.061,.055),'cc7033',1)
            m.ell((a,v,B+.149),(.055,.056,.027),'793d22',1)
            for k in (-1,0,1):
                d.rod((a-.037,v+.031*k-.01,B+.167),(a+.035,v+.031*k+.01,B+.169),.005,EGG,5)
        m.rod((u,-.616,B+.155),(u+.026,-.539,B+.374),.005,PALE_WOOD,5)
    for i,c in enumerate(('dba64f','783721','c69a6a','eee9b9','ae7b36','b62227')):
        x=-.99+i*.364
        pot(m,x,.557,B,.094,.248,c)
        m.post(x,.557,B+.237,.063,.052,RED,10,.017)
        m.post(x,.557,B+.304,.037,.012,EGG)

def fox(m,p,k=0,R=.123):
    """A curved fox or bobtail mask. Lacquer follows the domed cheek."""
    x,y,z=p
    skin=('ffd5ac','fff5d6','f8eac3','323245','fceddb','fff4d9')[k%6]
    ep=SEAL if k%2 else AI
    gilt=GOLD if k%2 else ASA
    if k%6==3:ep=EGG
    r=R
    def face(a,b,d=0.):
        return x+a*r,y-r*(sqrt(max(.01,1-a*a-b*b))*.62+d),z+b*r*1.039
    m.ell(p,(r,r*.612,r*1.045),ink(skin,BRUSH),2)
    m.ell(face(.0,-.282,.06),(r*.311,r*.18,r*.239),skin,1)
    for s in (-1,1):
        tip=(x+1.042*s*r,y+.059*r,z+(1.522 if k%3 else 1.274)*r)
        a=face(.208*s,.817)
        b=face(.946*s,.045)
        c=face(.507*s,.663,.14)
        m.face([a,b,tip],skin)
        m.face([a,c,tip],skin)
        m.face([b,c,tip],skin)
        m.face([face(s*.464,.733,.181),face(s*.855,.403,.237),vadd(tip,(-.086*s*r,-.112*r,-.243*r))],ep)
        # Raised eyebrows, red eyeshadow and two whisker strokes.
        for trans in (0.,.333):
            pts=[face(s*u,t+trans,.071) for u,t in ((.145,-.018),(.432,.095),(.618,.088),(.751,.17))]
            m.line(pts,r*(.044 if not trans else .029),DARK if not trans else ep,6)
        for j in range(2):
            pts=[face(s*u,-t-j*.117,.046) for u,t in ((.369,.197),(.65,.139),(.858,.018))]
            m.line(pts,r*.028,ep,5)
        m.ell(face(s*.281,.524,.064),(r*.081,r*.034,r*.119),gilt,1)
        m.line([face(.016*s,-.427,.221),face(s*.099,-.527,.099),face(s*.232,-.477,.084)],r*.018,AI)
    m.ell(face(0,-.305,.251),(.106*r,.068*r,.066*r),ep,2)
    m.face([face(0,.824,.033),face(.104,.65,.081),face(0,.442,.093),face(-.104,.65,.081)],ep)


def masks(m,d,r):
    for x in (-.779,.603):
        m.box((x,.886,1.651),(1.227,.052,1.299),TAR)
        for j in range(8):
            m.box((x,.848,1.112+j*.157),(1.247,.024,.129),OIL)
        for j in range(9):
            v=x+(j%3-1)*.401
            z=1.207+j//3*.401
            m.rod((v,.896,z),(v,.731,z),.013,PALE_WOOD,5)
            fox(d,(v,.726,z),j+(3 if x>0 else 0),.146)
    for j in range(5):
        x=-1.001+j*.472
        m.post(x,-.792,B,.063,.122,TAR,12)
        m.post(x,-.788,B+.055,.398,.014,WICKER,9)
        m.rod((x,-.694,B+.237),(x,-.841,B+.237),.014,BRASS)
        fox(d,(x,-.853,B+.302+.079*(j%2)),j+1,.156)
    for j in range(3):
        m.box((1.392,.61,B+.13+j*.161),(.416,.412,.151),shade(PALE_WOOD,1.-.053*j))


def balloon(m,d,p,k,R=.081):
    x,y,z=p
    c=ink(PASTEL[k%len(PASTEL)],METAL)
    m.ell(p,(R,R,R*1.083),c,2,.009)
    m.post(x,y,z+R*.937,R*.211,R*.059,c,8,R*.227)
    for j in range(3):
        theta=j*1.87
        f=(.24*j-.227)
        pts=[]
        for i in range(25):
            a=tau*i/24+theta
            t=f+.118*sin(5*a+theta)+.13*cos(2*a+.1*k)
            rad=R*sqrt(1.-t*t)
            pts.append((x+rad*cos(a),y+rad*sin(a),z+1.078*R*t))
        d.line(pts,.0026 if R<.099 else .0039,EGG if j==0 else PASTEL[(k+j*2)%len(PASTEL)],4)
    m.ell((x+.211*R,y-.787*R,z+.577*R),(.094*R,.068*R,.127*R),ICE,1)


def yoyo(m,d,r):
    for j in range(3):
        x=(j-1)*.782
        y=-.798
        vat(m,(x,y,B),.338,.176,22)
        for k in range(7):
            a=k*tau/6.
            u=x+.189*(k!=6)*cos(a)
            v=y+.186*(k!=6)*sin(a)
            h=B+.217+r.random()*.036
            balloon(m,d,(u,v,h),k+5*j)
            d.loop((u,v,h+.108),.029,.002,EGG,10,'y',4)
    for j in range(5):
        x=(j-2)*.628
        a=2.338-abs(j-2)*.173
        c=j+3
        balloon(m,d,(x,.743,a-.182),c,.115)
        m.post(x,.743,a-.061,2.572-a,.003,EGG,5)
    for j in range(4):
        x=.143+.426*j
        tray(m,(x,.502,B),.352,.248)
        for k in range(9):
            u=x+(k%3-1)*.087
            v=.487+(k//3-1)*.047
            d.rod((u,v,B+.041),(u+r.uniform(-.052,.037),v+.084,B+.203),.006,EGG)
            d.loop((u,v,B+.089),.019,.003,BRONZE,7,'y',4)


def loads(code):
    body,detail=Mesh(),Mesh()
    r=rng('縁日',code)
    coinbox(detail)
    {'tako':takoyaki,'kamen':masks,'ringo':toffee,'yo':yoyo,'koori':shaved,'ramune':ramune}[code](body,detail,r)
    return body,detail

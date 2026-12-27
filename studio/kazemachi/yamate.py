"""A ridge dojo and the independent shop that strings its neighbours' rackets."""
from karada import *
from nokiba import irimoya, lattice, asanoha, bracket, SMOKE, TEAK

HEMP=('e1c18d',BRUSH)
INDI=('253755',BRUSH)
UMBER=('705040',PLANK)
CARROT='d9723e'
SPRING='acd44e'
NIGHT='1c2f44'
SAIL='f1eedd'
KOBALT='2a64a3'
STEEL='8c9aab'
TAPE='e1c278'
WALL=('efe2c7',LIME)


def white_jacket(m,x,y,z,c=LINEN,belt=NIGHT):
    """Keikogi on a shoulder hanger, with a double lapel and tied obi."""
    with m.at((x,y,z)):
        m.rod((0,0,.084),(0,0,-.136),.013,BRASS)
        for s in (-1,1):
            m.beam((0,0,-.052),(.267*s,0,-.152),.047,.035,TEAK)
            m.beam((.181*s,0,-.198),(.521*s,0,-.371),.129,.227,c)
            m.beam((.498*s,-.011,-.361),(.538*s,-.011,-.38),.141,.241,shade(c,.875))
            m.face([(.271*s,-.073,-.776),(.19*s,-.083,-.521),(.011*s,-.086,-.523),
                    (0,-.092,-.709)],c)
        m.box((0,0,-.352),(.412,.137,.521),c)
        m.face([(-.091,-.074,-.091),(0,-.078,-.293),(.091,-.074,-.091)],NIGHT)
        m.beam((.147,-.089,-.064),(-.146,-.089,-.528),.038,.049,shade(c,1.064))
        m.beam((-.127,-.087,-.061),(.071,-.087,-.364),.029,.049,shade(c,.919))
        m.box((0,0,-.531),(.427,.225,.064),belt)
        m.box((.032,-.119,-.536),(.086,.064,.064),belt)
        for s in (-1,1):
            m.beam((.021,-.135,-.52),(.127*s,-.133,-.713),.033,.046,belt)


def faceguard(m,p):
    with m.at(p):
        m.ell((0,0,.156),(.172,.176,.179),INDI,2)
        m.box((0,-.033,.058),(.303,.332,.119),INDI)
        for s in (-1,1):
            m.beam((.147*s,-.019,.248),(.197*s,.017,.049),.314,.045,INDI)
            m.rod((0,.171,.142),(.211*s,.171,.041),.013,INDI)
        m.rod((0,-.152,.179),(0,-.18,.179),.12,NIGHT,18)
        m.loop((0,-.183,.179),.121,.014,CARROT,20,'y')
        for i in range(11):
            v=(i-5)*.021
            u=sqrt(.12**2-v*v)
            m.rod((-u,-.201,.179+v),(u,-.201,.179+v),.005,SILVER,6)
        for s in (-1,1):m.post(s*.018,-.202,.062,.234,.006,STEEL)


def kendo(m):
    m.box((0,0,.131),(1.696,.411,.248),UMBER)
    for s in (-1,1):
        m.box((.786*s,0,.678),(.073,.411,1.244),TEAK)
        m.box((0,0,.651+s*.259),(1.639,.325,.067),TEAK)
    m.block((0,0,.662),(1.692,.421,1.324))
    for i in range(10):
        x=(i-4.5)*.151
        m.post(x,-.043,.228,1.164,.023,HINOKI,7,.013)
        m.post(x,-.043,.214,.341,.026,WASHI)
        m.post(x,-.043,.555,.034,.068,UMBER,10)
        for z in (.593,1.128,1.346):m.post(x,-.043,z,.064,.022,SAIL)


def altar(m):
    # A timber kamidana with paired sake flasks, sakaki and paper streamers.
    m.box((0,0,1.883),(1.241,.377,.083),HINOKI)
    m.box((0,0,2.138),(.565,.26,.398),TEAK)
    m.box((0,-.145,2.134),(.391,.051,.318),HINOKI)
    m.box((0,-.174,2.134),(.073,.029,.335),TEAK)
    for s in (-1,1):
        m.beam((.495*s,0,2.297),(0,0,2.592),.407,.084,SMOKE)
        m.box((s*.351,0,2.346),(.057,.133,.254),TEAK)
        m.post(s*.411,-.03,1.928,.166,.048,CERAMIC,9,.03)
        m.post(s*.411,-.03,2.087,.073,.026,CERAMIC)
        m.post(s*.529,-.012,1.928,.148,.062,CERAMIC,9,.042)
        for j in range(3):
            m.ell((s*(.55+j*.04),-.031,2.149+.044*j),(.056,.044,.09),ink(GREEN[j],LEAF),1)
    rope=[(x,-.218,2.202+.197*x*x) for x in steps(-.583,.583,.052)]
    m.line(rope,.029,HEMP,7)
    for x in (-.312,-.074,.167,.397):
        y=-.227
        z=2.204+.197*x*x
        for j in range(3):
            m.beam((x-.034,y,z-j*.057),(x+.029,y,z-.084-j*.057),.019,.058,WASHI)


def dojo(b):
    b.skeleton(WALL,IVORY,OLD,tile=HINOKI,floor=HINOKI)
    b.door(OLD,bars=5,panel=.547,tone=('fbe3ae',SCREEN))
    for i in range(b.count):
        b.front(i,b.wall_tone,OLD,[(s*2.586,2.474,.75 if i else 1.163,2.311,3)
                                   for s in ((-1,0,1) if i else (-1,1))],skirt=TEAK)
        for s in (-1,1):
            lattice(b.trim,s*2.586,-D-.152,SILL+LEVEL*i+(.75 if i else 1.163),2.464,1.561 if i else 1.148,cols=9,rows=4,kick=.093,pane=None)
            b.trim.box((s*1.034,-D-.146,b.top*.5),(.216,.259,b.top),TEAK)
            bracket(b.trim,(s*3.96,-D-.128,SILL+i*LEVEL+2.551),.129)
        b.trim.box((0,-D-.102,SILL+LEVEL*i+2.904),(2*A+.236,.287,.164),OLD)
    irimoya(b.roof,b.ridge,9.461,10.886,b.top+.087,2.236,1.943,SMOKE)
    # Lower tiled canopy.
    m=b.trim
    for y,z in ((-D-.196,3.413),(-D-1.116,3.026)):
        m.box((0,y,z),(8.901,.146,.171),OLD)
    for x in steps(-4.398,4.399,.19):
        y1,y2=-D-1.127,-D-.057
        m.beam((x,y1,3.093),(x,y2,3.522),.203,.061,SMOKE)
        m.rod((x,y1,3.102),(x,y2,3.552),.039,('566070',SLATE),7)
    plate(b.sign,(0,-D-1.241,2.758),2.534,.643,b.name,'ffde91','572f28',edge=BRASS,style='brush',mode='rule')
    for s in (-1,1):
        brass_lamp(m,s*1.058,-D-.207,2.116,.148)
        asanoha(m,s*2.576,-D-.131,2.664,2.478,.302)
        plate(b.sign,(s*1.026,-D-.351,1.529),.312,1.172,
              '剣 道' if s<0 else '柔 道',NIGHT,'f9d79d',style='brush',edge=OLD,vert=True)
    m=b.room
    with m.at((0,0,SILL)):
        for x in (-3.511,-2.467,-1.423,-.379,.665,1.709):
            for j in range(3):
                mat_area(m,x,(j-1)*1.964,1.034,1.952,'d4b48a' if x in (-3.511,1.709) else 'dad699')
        with m.at((-.896,4.107,0)):altar(m)
        for s in (-1,1):
            plate(m,(-.896+s*1.536,4.092,1.624),.533,1.689,
                  '精 力 善 用' if s<0 else '自 他 共 栄',NIGHT,ENAMEL,style='brush',vert=True,edge=OLD)
        plate(m,(-.896,4.092,1.319),.989,.324,'一 礼',NIGHT,ENAMEL,style='brush',edge=OLD)
        with m.at((-2.687,-4.124,0),pi):cabinets(m,2.698,0,0,0,TEAK,6,7)
        m.box((-.984,4.208,.141),(4.261,.64,.279),SUGI,False,top=HINOKI)
        for s in (-1,1):
            x=-.98+1.58*s
            vase(m,(x,4.067,.281),JADE,b.random)
        # Nafudakake. Ranks are fixed, the individual name tags can be moved.
        with m.at((2.439,-.302,1.571),-pi/2):
            m.box((0,0,0),(3.914,.092,1.257),OLD)
            for j,label in enumerate(('初 段','二 段','三 段')):
                x=(j-1)*1.194
                plate(m,(x,-.061,.419),.817,.224,label,'fbe1a4','59342a',style='brush',edge=HINOKI,depth=.021)
                count=(6,5,3)[j]
                for i in range(count):
                    xx=x-.451+.176*i
                    name=('伊藤','島田','遠藤','松山','青木','石川','川本','佐藤','西村','木下','井上','小林','高橋','中島')[i+(0,6,11)[j]]
                    m.box((xx,-.073,-.168),(.159,.071,.623),HINOKI)
                    print_at(m,(xx,-.111,-.162),.133,.498,name,'382a24','ebc489','brush',vert=True,mode='bare')
                    m.rod((xx,-.091,.106),(xx,-.121,.106),.014,GUN)
    with m.at((0,0,SILL+LEVEL)):
        for x in (-3.941,1.904):m.box((x,-.273,.006),(.041,6.794,.012),SAIL)
        for y in (-3.674,3.122):m.box((-1.019,y,.007),(5.86,.034,.014),SAIL)
        for j in range(2):
            with m.at((-3.038+1.829*j,4.28,0)):kendo(m)
        table(m,(-2.346,-3.997,0),2.907,.777,.743,TEAK)
        for i in range(5):faceguard(m,(-3.48+i*.562,-4.057,.75))
        with m.at((2.172,-.253,0),-pi/2):
            m.rod((-1.991,0,2.012),(1.991,0,2.012),.031,TEAK)
            for k in range(3):
                white_jacket(m,(k-1)*1.213,0,1.952,INDI if k==2 else WASHI)
        plate(m,(.521,4.442,1.687),.622,1.911,'不 動 心',NIGHT,ENAMEL,style='brush',vert=True,edge=UMBER)
    b.visit('上剑道场','山手道场的剑道服',[(3.35,-3.39),(3.35,3.018,1),(.417,3.018,1),
                                  (.417,-.817,1)],(2.134,-.172,LEVEL+1.716),deck=1)
    b.view('dojo','山手道場 · 一礼',(0,-2.873,SILL),(-.948,4.207,1.622))


def racket(m,p,c):
    x,y,z=p
    for i in range(11):
        u=(i-5)/6
        v=sqrt(1-u*u)
        m.rod((x+.119*u,y,z-.147*v),(x+.119*u,y,z+.147*v),.0018,CERAMIC,4)
        m.rod((x-.119*v,y,z+.147*u),(x+.119*v,y,z+.147*u),.0018,CERAMIC,4)
    m.line([(x+.118*cos(a),y,z+.147*sin(a)) for a in np.linspace(0,tau,28)],.012,c,7)
    for s in (-1,1):m.rod((x+s*.079,y,z-.106),(x,y,z-.272),.011,c)
    m.post(x,y,z-.451,.193,.017,NIGHT)
    for i in range(8):m.post(x,y,z-.422+i*.019,.005,.018,TAPE)


def basket_ball(m,p):
    m.ell(p,(.132,.132,.132),CARROT,2)
    x,y,z=p
    for ax in ('x','z'):m.loop(p,.131,.004,NIGHT,26,ax,4)
    for s in (-1,1):m.loop((x+s*.087,y,z),.097,.004,NIGHT,23,'x',4)


def court_shoe(m,p,c):
    with m.at(p):
        m.ell((0,0,.041),(.161,.067,.046),SAIL,2)
        m.ell((-.001,0,.067),(.157,.062,.056),c,2)
        m.ell((.081,0,.109),(.072,.059,.067),c,2)
        m.ell((.077,0,.151),(.047,.036,.023),NIGHT,1)
        for j in range(4):
            m.rod((-.081+j*.034,-.047,.091+j*.009),(-.081+j*.034,.047,.091+j*.009),.007,SAIL,5)
        for i in range(2):
            for s in (-1,1):
                m.rod((.021+.044*i,s*.058,.052),(.052+.044*i,s*.058,.117),.009,MANGO,6)


MANGO='f7bf5f'


def stadium(b):
    b.skeleton(WHITE_TILE,ALABASTER,KOBALT,tile=('b3b7ba',TILE))
    b.front(0,ALABASTER,GUN,[(s*2.49,3.007,.388,2.294,3) for s in (-1,1)])
    b.front(1,ALABASTER,GUN,[(s*2.516,2.739,.713,2.232,3) for s in (-1,1)])
    b.door(GUN,bars=1,panel=.333,stained=False)
    b.flat(ALABASTER,KOBALT)
    m=b.sign
    for x in (-3.612,3.612):
        m.box((x,-D-.193,b.top*.5),(.354,.327,b.top),KOBALT)
    m.box((0,-D-.441,2.94),(8.786,.883,1.007),KOBALT)
    for s in (-1,1):
        for j in range(4):
            x=s*(2.803+.34*j)
            m.beam((x,-D-.896,2.528),(x+.217,-D-.896,3.396),.086,.182,SPRING)
    plate(m,(0,-D-.928,2.952),4.899,.697,b.name,SAIL,KOBALT,edge=KOBALT,lit=True,sub='S H I R A S U   S P O R T S')
    for x in (-1.421,1.421):
        m.rod((x,-D-.119,4.938),(x,-D-.217,4.938),.606,KOBALT,32)
        with m.at((x,-D-.229,4.938)):
            for s in (-1,1):
                m.rod((s*.292,0,.314),(-s*.308,0,-.317),.033,SAIL,10,.069)
            m.ell((0,-.067,.123),(.092,.051,.093),MANGO,2)
    m=b.room
    counter(b,'白 砂 ス ポ ー ツ',KOBALT,wood=IVORY,top=HINOKI)
    with m.at((0,0,SILL)):
        # Restringing pliers, hanging rackets and a long shoe wall.
        with m.at((-3.782,-1.447,0),pi/2):
            m.box((0,.201,1.147),(3.987,.094,2.296),('e5eeea',TILE))
            m.block((0,-.002,1.12),(3.991,.465,2.24))
            for i in range(6):
                z=.248+.33*i
                m.box((0,0,z-.033),(3.94,.444,.066),SAIL)
                for j in range(8):
                    court_shoe(m,((j-3.5)*.475,-.033,z),(KOBALT,CARROT,MOSS,SAIL,STEEL,NIGHT)[(j+2*i)%6])
        with m.at((2.126,-.256,0),-pi/2):
            m.box((0,.132,1.397),(3.809,.091,2.522),KOBALT)
            for j in range(10):
                for i in range(3):
                    racket(m,((j-4.5)*.369,0,.849+i*.736),(SAIL,SPRING,CARROT)[(i+j)%3])
            m.block((0,0,1.188),(3.83,.321,2.391))
        with m.at((-1.772,-2.77,0)):
            for j in range(4):
                z=.191+.385*j
                m.box((0,0,z),(1.669,.511,.052),SAIL)
                m.rod((-.821,-.219,z+.112),(.821,-.219,z+.112),.023,SILVER,7)
                for i in range(5):basket_ball(m,((i-2)*.315,-.048,z+.149))
            for s in (-1,1):m.box((s*.842,0,.791),(.052,.511,1.583),KOBALT)
            m.block((0,0,.798),(1.737,.515,1.596))
        m.rod((-3.908,3.974,2.179),(1.728,3.974,2.179),.03,SILVER)
        for j in range(4):white_jacket(m,-3.138+j*1.334,3.974,2.122,WASHI if j%2 else INDI)
        for j in range(2):
            with m.at((-3.039+j*2.774,3.961,0)):kendo(m)
    office(b,1,KOBALT,archives=True)
    b.visit('逛网球架','白砂运动用品店',[(0,-1.392),(.673,-1.392)],(2.186,-.614,1.568))


MOSS='367659'

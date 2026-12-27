"""Asahi Motors • a lane-sized service bay for a single Kei car."""
from service_frame import *
from bousai import service_bay

FLAME='d45339'
SUN='f7c83a'
SEA='2d6888'
COOL='668494'
CARBON='2d3040'
ZINC=('91a8b3',METAL)


def fit(b):
    # The same car and wheel sets are also running on the real street.
    angle=b.yaw-pi/2
    p=b.point(-2.571,-2.243,SILL+.592)
    for name,x,z in (('kei/1',0,0),('kei/wheel',-1.117,.284),('kei/wheel',1.127,.284)):
        q=rotpt((x,0,z),angle,p)
        b.raw['instances'].append([name,*rnd(q),round(angle,6),1.,1.,1.,'props',b.zone,''])
        b.raw['stats']['instances']+=1
        b.raw['stats']['triangles']+=b.raw['meshes'][name][3]
    m=Mesh()
    m.block((0,0,1.142),(1.992,3.476,2.284))
    for sign in (-1,1):
        x=sign*1.37
        m.box((x,0,.06),(.464,.566,.117),GUN,False)
        m.box((x,0,1.263),(.271,.307,2.428),SEA,False)
        m.box((x-.109*sign,0,1.224),(.108,.134,2.177),GUN)
        m.box((x,0,.717),(.322,.349,.575),COOL)
        m.box((x,0,2.498),(.311,.372,.159),SEA)
        m.box((x,-.184,1.389),(.199,.088,.39),GUN)
        for j in (0,1):
            m.rod((x,-.214,1.452-j*.139),(x,-.243,1.452-j*.139),.029,FLAME if j else APPLE)
        for k in (-1,1):
            m.beam((x,0,.425),(.637*sign,.776*k,.434),.116,.109,SUN)
            m.post(.636*sign,.782*k,.442,.42,.081,CARBON,10)
            m.box((.681*sign,k*.89,.415),(.228,1.538,.131),SEA)
        m.box((.713*sign,0,.521),(.302,3.47,.134),CARBON)
        for t in steps(-1.5,1.54,.25):
            m.box((.715*sign,t,.59),(.301,.07,.024),SUN)
    m.box((0,0,2.603),(3.041,.335,.158),SEA)
    print_at(m,(0,-.173,2.606),1.03,.131,'ASAHI',CREAM,SEA,'heavy',mode='bare')
    b.w.put('asahi/bay',m,'props',b.zone,'civic',6,b.point(-2.571,-2.243,SILL),b.yaw)
    b.light((-2.776,-4.033,2.78),74,'fff3e0')


APPLE='72aa5d'


def toolwall(m,p):
    with m.at(p):
        m.box((0,0,.433),(2.907,.55,.844),FLAME,False)
        m.box((0,0,.857),(3.016,.594,.104),BLACKWOOD)
        for j in (-1,0,1):
            for i in range(4):
                x=j*.93
                m.box((x,-.288,.167+.179*i),(.877,.047,.156),shade(FLAME,.87))
                m.box((x,-.32,.196+.179*i),(.837,.043,.031),SILVER)
        m.box((0,.104,1.616),(2.973,.113,1.355),CARBON,False)
        for i in range(13):
            x=(i-6)*.213
            for j in range(6):m.rod((x,.056,1.131+.199*j),(x,.034,1.131+.199*j),.017,DOVE,6)
            tool=.157+.016*i
            if i<=6:
                for j in (1.542,2.099):
                    m.loop((x,0,j),.043,.011,SILVER,10,'y')
                    m.rod((x,0,j-tool),(x,0,j-.043),.014,SILVER)
                    curve(m,(x,0,j-tool),.051,.059,SILVER,.026,.019,.12,pi-.12,9)
            else:
                m.post(x,.005,2.189-tool-.221,.216,.023,COOL if i%2 else FLAME)
                m.post(x,.005,2.02-tool,tool,.011,SILVER)
        for i in range(3):
            m.box((-1.105+i*.279,-.085,1.042),(.211,.147,.294),SUN if i else SEA)
            m.post(-1.054+i*.279,-.085,1.178,.067,.033,GUN)
        m.box((0,.019,2.32),(3.037,.369,.092),FLAME)
        m.box((0,-.106,2.262),(2.774,.089,.033),('ffffcf',LIGHT))


DOVE='738187'


def repair(b):
    m=b.room
    with m.at((0,0,SILL)):
        with m.at((2.076,-.893,0),-pi/2):toolwall(m,(0,0,0))
        with m.at((-4.014,-1.145,0),pi/2):toolwall(m,(0,0,0))
        for j in range(3):
            x=1.824+j*.736
            m.post(x,-4.112,0,.124,.257,GUN,16)
            for i in range(4-j):
                z=.217+i*.172
                m.loop((x,-4.11,z),.218,.096,CARBON,24)
                m.loop((x,-4.11,z+.071),.192,.013,'535161',24)
            m.block((x,-4.117,.343),(.623,.624,.681))
        m.box((-2.624,1.138,.478),(2.771,.692,.956),SEA,False,top=HINOKI)
        plate(m,(-2.637,.771,.616),1.633,.267,'車 検 ・ 整 備',CREAM,SEA)
        for x in (-3.418,-2.119):
            paper(m,(x,1.097,.957),a=x*.15)
        pen(m,-1.693,1.101,.959,FLAME)
        m.box((-2.633,2.811,1.394),(3.027,.168,2.788),('d3dddb',BOARD),False)
        plate(m,(-2.591,2.646,2.131),1.726,.414,'朝日自動車',PARCHMENT,SEA,edge=SUN)
        for x in (-3.671,-3.254,-2.709,-1.884):
            m.box((x,2.673,1.547),(.32,.155,.413),COOL)
            for j in range(3):m.ell((x+(j-1)*.092,2.568,1.513),(.031,.031,.089),BRASS,1)
        with m.at((-2.144,4.182,0)):toolwall(m,(0,0,0))
    office(b,1,SEA)


def build(b):
    b.skeleton(('bad0d6',BOARD),('d8e2db',BOARD),SEA,tile=('acb4ad',LIME),shades=False)
    b.door(SEA,stained=False)
    service_bay(b,'S E R V I C E',('bad0d6',BOARD),SEA)
    b.front(1,('d8e2db',BOARD),SEA,[(-2.561,2.419,.825,2.152,3),(1.692,3.915,.825,2.152,5)])
    m=b.trim
    for x in (-4.188,4.188,-.912):
        m.box((x,-D-.149,4.691),(.209,.246,2.938),SEA)
    for z in (3.248,5.44):
        m.box((0,-D-.195,z),(8.906,.344,.183),SEA)
        m.box((0,-D-.196,z+.13),(8.901,.351,.072),SUN)
    m.box((1.612,-D-.482,2.821),(5.301,.872,.233),SEA)
    plate(b.sign,(1.559,-D-.956,2.844),4.936,.474,b.name,ENAMEL,SEA,style='heavy',sub='A S A H I     M O T O R S',edge=SUN)
    gabled(b.roof,b.ridge,A,D,b.top+.133,1.576,('596e7d',METAL),IVORY,SEA,over=.478,clay=False)
    m.box((0,-D-.501,6.221),(8.851,.135,.443),SEA)
    print_at(m,(0,-D-.579,6.224),4.376,.339,'A S A H I',CREAM,SEA,style='heavy',mode='bare',lit=True)
    for s in (-1,1):
        for j in range(4):
            x=(2.512+j*.299)*s
            m.beam((x,-D-.588,6.047),(x+s*.165,-D-.588,6.375),.019,.139,SUN)
    for x in (-.613,.613):
        m.box((x,-D-.264,6.824),(.071,.499,.638),SEA)
    m.rod((0,-D-.455,6.988),(0,-D-.611,6.988),.447,FLAME,24)
    for u,v in circle(14):
        if v>=0:m.rod((u*.479,-D-.526,6.988+v*.479),(u*.641,-D-.525,6.988+v*.641),.026,SUN)
    fit(b)
    repair(b)
    b.visit('看修车','朝日车行的举升台',[(0,-1.389),(.737,-1.303)],(-2.66,-2.162,1.577))

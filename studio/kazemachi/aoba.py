"""The last open shop on the school run. Cold rice case, drinks, bakery & hot counter."""
from karada import *
from shotengai import placard
from merchants import bread

MATCHA='20875d'
MANGO='f7b43e'
EDO='285589'
SAKE='e8735a'
NORI='1e3535'
SHISO='ac3649'
CITRON='ebbc36'
GLACIER=('ecfffa',LIGHT)


def onigiri(m,p,c):
    with m.at(p):
        ring=[(-.079,0),(.079,0),(.083,.025),(.018,.134),(-.023,.135),(-.081,.028)]
        m.face([(x,-.035,z) for x,z in ring],NORI)
        m.face([(x,.035,z) for x,z in ring[::-1]],NORI)
        for (x,z),(u,h) in pairs(ring+[ring[0]]):
            m.face([(x,-.035,z),(x,.035,z),(u,.035,h),(u,-.035,h)],NORI)
        m.box((0,0,.069),(.022,.073,.142),c)
        m.box((0,-.037,.049),(.099,.004,.058),ENAMEL)
        m.box((0,-.04,.04),(.057,.005,.008),PEAT)
        m.box((0,-.041,.058),(.079,.005,.018),c)
        m.box((0,-.04,.108),(.025,.004,.022),RUST)


def maki(m,p):
    x,y,z=p
    m.post(x,y,z,.014,.089,NORI,9)
    m.post(x,y,z+.012,.107,.046,NORI,14)
    m.post(x,y,z+.117,.003,.039,CERAMIC,14)
    m.post(x,y,z+.121,.003,.021,SAKE,9)
    m.post(x,y,z+.049,.031,.047,MANGO,14)


def carton(m,p,c):
    with m.at(p):
        m.box((0,0,.096),(.118,.118,.192),CERAMIC)
        m.box((0,0,.092),(.122,.121,.138),c)
        m.box((0,0,.241),(.121,.012,.028),CERAMIC)
        m.box((0,-.062,.105),(.073,.007,.067),CERAMIC)
        for s in (-1,1):
            m.beam((0,s*.057,.192),(0,0,.238),.117,.009,c)


def pet(m,p,c,s=1):
    x,y,z=p
    m.post(x,y,z,.171*s,.05,'98bba5',9)
    m.post(x,y,z+.169*s,.041,.05,'92bca8',9,.024)
    m.post(x,y,z+.207*s,.028,.024,c)
    m.post(x,y,z+.032*s,.098,.051,c,9)
    m.post(x,y,z+.063*s,.024,.052,CERAMIC,9)


def fridge(m,width,style):
    # Shoulder-height dairy, low trays of sandwiches or cold rice, edged labels.
    m.box((0,.237,1.046),(width,.066,2.092),SILVER)
    m.box((0,0,.12),(width,.615,.237),DOVE)
    m.box((0,-.031,1.931),(width,.646,.245),CERAMIC)
    for s in (-1,1):m.box((s*(width*.5-.021),0,.99),(.041,.594,1.941),CERAMIC)
    m.block((0,0,1.037),(width,.594,2.077))
    m.box((0,-.357,1.861),(width-.048,.012,.049),EDO)
    title=['お む す び','冷たいお飲み物','牛 乳 ・ ヨ ー グ ル ト'][style]
    print_at(m,(0,-.361,1.958),width-.204,.142,title,EDO,ENAMEL,lit=True,mode='bare')
    for i in range(5):
        z=.252+.309*i
        m.box((0,-.021,z-.015),(width-.052,.586,.029),DOVE)
        m.box((0,-.316,z-.025),(width-.041,.027,.061),CERAMIC)
        m.box((0,-.254,z+.26),(width-.072,.035,.018),GLACIER)
        for j in range(3):
            x=(j-1)*width*.286
            col=[SAKE,SHISO,EDO,CITRON,MATCHA][(j+i+style)%5]
            if style==0:
                for k in range(2):
                    for q in range(3):
                        p=(x+(k-.5)*.178,q*.129-.232,z)
                        if i==0 and q==0:maki(m,p)
                        else:onigiri(m,p,col)
            else:
                for k in range(3):
                    for q in range(2):
                        p=(x+(k-1)*.147,q*.194-.194,z)
                        if style==1:pet(m,p,col,.8 if i>=3 else 1)
                        elif i>1:carton(m,p,col)
                        else:
                            m.post(*p,.127,.059,CERAMIC,9,.066)
                            m.post(p[0],p[1],z+.127,.013,.07,col,10)
            placard(m,x,-.339,z-.026,('鮭','梅','昆布','明太子','高菜')[(i+j)%5] if not style else '¥ '+str(120+10*(i+j)),
                    MANGO if not style else ENAMEL,PEAT,.212,.053)


def till(m):
    m.box((0,0,.453),(2.979,.714,.904),MATCHA,False)
    m.box((0,-.383,.301),(2.952,.059,.491),HINOKI)
    m.box((0,-.381,.696),(2.979,.064,.074),MANGO)
    m.box((0,0,.91),(3.121,.798,.079),CERAMIC)
    with m.at((.226,-.053,.954)):
        m.box((0,0,.092),(.521,.448,.184),FLINT)
        m.post(0,0,.174,.29,.052,PEAT)
        m.box((0,0,.476),(.501,.101,.296),PEAT)
        plate(m,(0,-.063,.476),.433,.205,'いらっしゃいませ',CERAMIC,MATCHA,edge=PEAT,depth=.018,lit=True)
        m.box((.489,0,.049),(.333,.263,.062),DOVE)
        m.box((.489,0,.081),(.301,.231,.014),MIST)
        m.box((-.411,-.082,.072),(.171,.216,.144),FLINT)
        for i in range(3):
            for j in range(4):
                m.box((-.411+.042*(i-1),-.082+.046*(j-1.5),.148),(.028,.028,.011),ENAMEL if i<2 else SAKE)
    # Heated bakery with tongs and paper bags.
    with m.at((-.928,.014,.956)):
        m.box((0,0,.031),(.883,.599,.063),RUST)
        m.box((0,0,.704),(.894,.616,.079),MANGO)
        for s in (-1,1):
            for k in (-1,1):m.box((s*.411,k*.261,.351),(.038,.042,.641),SILVER)
        for j in range(3):
            h=.082+.203*j
            m.box((0,0,h-.021),(.824,.554,.042),SILVER)
            for s in (-1,1):
                for k in (-1,1):bread(m,s*.195,k*.141,h,j)
        print_at(m,(0,-.313,.704),.729,.071,'焼きたて  パン',RUST,ENAMEL,lit=True)
    with m.at((1.146,.041,.942)):
        m.box((0,.112,.299),(.466,.351,.594),PEAT)
        m.box((0,.021,.609),(.483,.524,.254),DOVE)
        m.box((0,-.244,.618),(.403,.033,.19),GUN)
        for i in range(3):
            m.rod(((i-1)*.114,-.252,.623),((i-1)*.114,-.278,.623),.042,(MATCHA,RUST,MANGO)[i],10)
        m.box((0,-.174,.046),(.483,.277,.092),GUN)
        m.post(0,-.177,.377,.161,.024,SILVER)
        m.post(0,-.177,.092,.168,.061,ENAMEL,12,.076)
        m.post(0,-.177,.121,.083,.072,'bd8056',12,.078)


MIST='7fbba4'


def build(b):
    main=('ebe9df',TILE)
    b.skeleton(main,ALABASTER,GUN,tile=WHITE_TILE,shades=False)
    b.front(0,main,GUN,[(s*2.497,3.135,.219,2.344,3) for s in (-1,1)],skirt=GUN)
    b.front(1,main,GUN,[(s*2.672,2.245,.869,2.196,2) for s in (-1,0,1)])
    b.door(GUN,bars=1,panel=.211,stained=False)
    b.flat(main,EDO)
    m=b.sign
    m.box((0,-D-.416,2.959),(8.79,1.15,1.041),ENAMEL)
    for z,h,tone in ((2.569,.138,EDO),(2.719,.062,MANGO),(3.309,.266,MATCHA)):
        m.box((0,-D-1.,z),(8.809,.041,h),tone)
        for s in (-1,1):m.box((s*4.405,-D-.422,z),(.036,1.163,h),tone)
    plate(m,(0,-D-1.049,2.961),3.172,.733,b.name,MATCHA,ENAMEL,sub='A O B A   M A R T',edge=EDO,lit=True)
    for s in (-1,1):
        leaf_sign(m,(1.977*s,-D-1.115,2.977),.656,MATCHA)
        m.box((s*2.55,-D-.051,1.155),(3.096,.039,.104),MATCHA)
        m.box((s*2.55,-D-.058,1.055),(3.095,.027,.043),MANGO)
        for j in range(2):
            plate(m,(s*(1.477+1.021*j),-D-.09,.669),.788,.601,
                  (('新米','おでん') if s>0 else ('冷麦茶','海開き'))[j],
                  ENAMEL,(MANGO,EDO)[j] if s<0 else (SHISO,MATCHA)[j],mode='poster')
    m=b.room
    with m.at((0,0,SILL)):
        for x in (-2.253,0,1.859):
            for y in (-2.184,.31,2.823):
                m.box((x,y,2.84),(.322,1.973,.089),DOVE)
                m.box((x,y,2.791),(.291,1.902,.042),GLACIER)
        with m.at((-2.38,1.173,0)):till(m)
        for j in range(3):
            p,a=[((-3.774,-1.808,0),pi/2),((2.079,-1.156,0),-pi/2),((2.079,.63,0),-pi/2)][j]
            with m.at(p,a):fridge(m,1.561 if j else 1.917,j)
        with m.at((-3.741,-3.624,0),pi/2):
            shelves(m,(0,0,0),1.453,b.random,'food',4)
        for j in range(3):
            shelves(m,(-2.811+2.319*j,4.235,0),2.218,b.random,'book' if j else 'food',5)
        table(m,(-1.748,-1.957,0),.801,2.43,.534,GUN)
        for j in range(3):
            y=-1.205-.766*j
            for k in range(4):
                h=.593+.061*k
                m.box((-1.739,y,h),(.591,.586,.085),MATCHA)
                m.box((-1.739,y,h+.031),(.634,.627,.021),MIST)
            m.box((-1.739,y,.821),(.551,.514,.025),PEAT)
            for s in (-1,1):m.box((-1.739,y+.23*s,.843),(.572,.043,.025),MANGO)
        plate(m,(-2.198,3.827,2.317),3.3,.326,'宅 配 便　・　切 手　・　御 弁 当',MATCHA,ENAMEL,lit=True)
        b.clock((.648,4.371,2.274),.256,EDO)
    office(b,1,MATCHA,archives=True)
    b.visit('看饭团柜','青叶商店饭团柜',[(0,-3.622),(-2.837,-3.621),(-2.864,-2.192)],(-3.763,-1.547,1.305))
    b.view('aoba','青葉商店 · 寄り道',(-.446,-.991,SILL),(-2.359,1.069,1.379))

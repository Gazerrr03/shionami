"""Letter halls in three neighbourhoods.

The harbour keeps its pre-war sorting cupboards. Aoba has a blue-green
enamel and cream tile counter, the west cape a little clapboard annex.
"""
from service_frame import *

POST='c83828'
OXBLOOD='8b302d'
CABINET=('6d4230',BOARD)
FROST=('e6eade',TILE)
TURQUOISE='28655f'
PLASTER=('f3ddb8',LIME)


def yubin(m,p,s,paint=POST):
    x,y,z=p
    for j in (1.,.39):
        m.box((x,y,z+s*.356*j),(s*.844,s*.086,s*.126),paint)
    m.box((x,y,z-.171*s),(.163*s,.087*s,.599*s),paint)


def pigeonholes(m,p,nx,ny,state='sort'):
    r=rng('distribute',nx,ny,state)
    w=.317
    h=.204
    with m.at(p):
        m.box((0,0,ny*h*.5),(nx*w+.084,.403,ny*h+.042),CABINET,False)
        for j in range(ny):
            for i in range(nx):
                x=(i+.5-nx/2)*w
                z=(j+.5)*h
                if state=='lock':
                    mat=shade(TURQUOISE,r.uniform(.86,1.124))
                    m.box((x,-.214,z),(w-.009,.041,h-.009),mat)
                    m.box((x,-.238,z+.049),(.118,.011,.027),LINEN)
                    m.box((x,-.248,z+.049),(.064,.011,.012),GUN)
                    m.rod((x+.072,-.229,z-.036),(x+.072,-.267,z-.036),.018,BRASS,8)
                    m.box((x-.033,-.253,z-.036),(.089,.035,.018),BRASS)
                else:
                    m.box((x,-.212,z),(w-.031,.053,h-.034),shade(CABINET,.36))
                    for k in range(r.randrange(7)):
                        with m.at((x+r.uniform(-.013,.013),-.325,z-.082+k*.022),r.uniform(-.094,.091)):
                            m.box((0,0,.012),(.217,.184,.019),r.choice((CREAM,BISCUIT,'acc6ce','eee5ce')))


def envelope(m,p,a,c,stamp=POST):
    with m.at(p,a):
        m.box((0,0,.003),(.195,.143,.006),c)
        for i in range(4):m.box((.022,.019-.014*i,.007),(.078,.003,.001),PANEL)
        m.box((-.065,.039,.007),(.032,.039,.002),stamp)
        m.box((-.065,.039,.009),(.023,.03,.002),HANA)
        m.loop((-.036,.029,.013),.025,.0019,GUN,18)


def parcels(m,p,r,n=3):
    with m.at(p):
        h=0.
        for j in range(n):
            a,b,c=r.uniform(.408,.591)-j*.031,r.uniform(.289,.337),r.uniform(.111,.231)
            mat=r.choice(('ca9863','deba89','dbb68e','bb9367','ccae87','ecc292'))
            with m.at((.011*j,.009*j,h),r.uniform(-.095,.071)):
                m.box((0,0,c/2),(a,b,c),mat)
                m.box((0,0,c/2),(.03,b+.006,c+.006),CREAM)
                m.box((0,0,c/2),(a+.006,.027,c+.006),CREAM)
                m.box((.123,0,c/2),(.121,.098,c+.009),PARCHMENT)
                for k in range(5):
                    m.box((.09+k*.014,-.012,c+.006),(.003+k%2*.004,.061,.002),GUN)
            h+=c


def correspondence(b,paint,kind):
    m=b.room
    r=b.random
    counter(b,'切 手　・　小 包',POST if kind==0 else paint,wood=OAK if kind==1 else CABINET,top=HINOKI)
    with m.at((0,0,SILL)):
        # The writing desk is on the quiet side facing the high sill.
        with m.at((-3.644,-1.782,0),pi/2):
            table(m,(0,0,0),3.398,.768,.733,OAK)
            m.box((0,.326,.887),(3.337,.061,.29),CABINET)
            for i in range(3):
                x=(i-1)*1.053
                chair(m,(x,-.753,0),pi,c=paint)
                pen(m,x+.253,.139,.733,paint)
                envelope(m,(x-.137,-.014,.737),-.182,ENAMEL)
                paper(m,(x+.152,-.076,.737),a=.059)
                if i<2:
                    m.box((x+.527,0,.943),(.035,.742,.42),CABINET)
                m.post(x-.306,.173,.738,.324,.014,BRASS,7)
                m.post(x-.306,.173,1.054,.128,.146,paint,14,.049)
                m.post(x-.306,.173,1.033,.021,.108,BULB,12)
            m.block((0,.283,1.027),(3.312,.09,.575))
        # Illustration and card racks stand against the stair.
        with m.at((2.13,-.763,0),-pi/2):
            pigeonholes(m,(-.832,0,.215),4,8,'lock')
            plate(m,(-.833,-.214,2.033),1.182,.211,'私 書 箱',CREAM,TURQUOISE)
            m.box((.737,.021,.968),(1.549,.337,1.936),OAK,False)
            for i in range(4):
                z=.389+i*.418
                for j in range(4):
                    x=.173+j*.369
                    title=('風待町','海の市','七夕')[(i+j+kind)%3]
                    ink=('efdfc6','fff2cf','b7dad5')[(i+j+kind)%3]
                    m.box((x,-.166,z),(.274,.062,.393),HANA)
                    print_at(m,(x,-.201,z),.233,.334,title,INDIGO,ink,'brush',mode='poster')
                m.box((.743,-.213,z-.159),(1.557,.053,.058),BRASS)
            plate(m,(.743,-.188,2.035),1.488,.211,'絵 は が き',CREAM,POST)
        # A round postal scale, numbered ticket machine, thumb pad and hanko.
        x=-3.332
        m.post(x,.957,.988,.163,.119,TURQUOISE,14,.082)
        m.rod((x,1.039,1.264),(x,.887,1.264),.147,TURQUOISE,24)
        m.rod((x,.89,1.264),(x,.868,1.264),.121,ENAMEL,22)
        for i in range(15):
            a=(i-7)*.347
            m.rod((x+.088*sin(a),.861,1.264+.088*cos(a)),(x+.111*sin(a),.861,1.264+.111*cos(a)),.003,GUN,4)
        m.rod((x,.857,1.264),(x-.064,.857,1.304),.007,POST)
        m.post(x,.976,1.386,.037,.177,SILVER,18,.207)
        m.box((-2.366,.843,.997),(.154,.166,.047),GUN,top=POST)
        for x in (-2.112,-1.984):
            m.post(x,.911,.983,.048,.044,OXBLOOD,9)
            m.post(x,.911,1.03,.097,.026,OAK,9)
            m.ell((x,.911,1.124),(.042,.042,.053),CABINET,1)
        pigeonholes(m,(-2.581,2.517,.864),8,6)
        pigeonholes(m,(-2.201,4.335,.352),10,8)
        for j in range(3):
            x=-3.443+.689*j
            m.box((x,4.026,.138),(.604,.604,.278),OAK,False)
            parcels(m,(x,4.072,.277),r)
        plate(m,(-2.433,2.216,2.288),1.45,.218,'集 配',PARCHMENT,POST)
        for x in (-2.968,-2.222):
            table(m,(x,-4.066,0),.713,.634,.306,CABINET)
            parcels(m,(x,-4.038,.312),r,n=4)
        with m.at((2.612,-4.172,0),pi):
            table(m,(0,0,0),2.071,.478,.786,OAK)
            pigeonholes(m,(0,0,.787),6,3,'lock')
            plate(m,(0,-.202,1.579),1.221,.211,'夜間窓口',PARCHMENT,POST)
    for i in range(1,b.count):
        office(b,i,paint,archives=i==2)
    b.visit('写明信片', '邮局的窗边书写台',[(0,-1.494),(-1.932,-1.494)],(-3.51,-1.841,.981))


def build(b):
    kind=0 if b.zone=='02N416-2' else 2 if b.zone.startswith('west') else 1
    paint=(TURQUOISE,JADE,OXBLOOD)[kind]
    wash=(BRICK_RED,FROST,('79a7a7',BOARD))[kind]
    trim=(IVORY,TEAL,IVORY)[kind]
    b.skeleton(wash,wash,trim,tile=('e4dbbd',TILE))
    b.door(paint,bars=3,stained=kind!=1)
    b.front(0,wash,paint,[(2.544*s,2.386,.591,2.251,3)for s in (-1,1)],arch=.42 if kind==0 else 0,
            panels=kind==2,skirt=GRANITE)
    for i in range(1,b.count):
        bays=([(s*2.402,2.568,.772,2.213,4) for s in (-1,1)] if kind==1
              else [(1.632*u,1.094,.651,2.312,2)for u in (-2,-1,1,2)])
        b.front(i,wash,trim,bays,arch=.314 if kind!=1 else 0,panels=kind==2,skirt=paint)
    m=b.trim
    if kind==1:
        b.flat(FROST,TEAL)
        for s in (-1,1):
            for i in range(8):
                m.box((s*(1.514+i*.303),-D-.119,3.57),(.115,.085,.525),TEAL)
        m.box((0,-D-.137,5.807),(8.709,.238,.172),paint)
    else:
        with b.roof.at(yaw=pi/2),b.ridge.at(yaw=pi/2):
            gabled(b.roof,b.ridge,D,A,b.top+.121,2.123,OXIDE if kind==0 else ('8b4335',SLATE),
                   IVORY,paint,hip=3.093 if kind==0 else 0,over=.408,clay=False)
        for s in (-1,1):
            m.box((s*1.069,-D-.18,b.top/2),(.224,.247,b.top),trim)
            for z in steps(.17,b.top-.256,.328):
                m.box((s*4.118,-D-.167,z),(.412,.152,.306),trim)
        # Central gable is shallow enough not to intersect the hanging wires.
        z=b.top+.103
        b.roof.face([(-1.29,-D-.32,z),(1.29,-D-.32,z),(0,-D-.32,z+1.264)],trim)
        for s in (-1,1):
            m.beam((s*1.456,-D-.434,z-.096),(0,-D-.434,z+1.339),.194,.185,paint)
            b.roof.slab([(s*1.46,-D-.513,z-.023),(0,-D-.513,z+1.422),(0,-D+.977,z+1.422),(s*1.46,-D+.977,z-.023)],.09,OXIDE)
        ellipse(m,0,-D-.421,z+.463,.237,.309,BRASS,paint)
        for i in range(4):m.box((0,-D-.459,z+.318+i*.089),(.349,.052,.027),IVORY)
        cornice(m,0,-D-.113,b.top-.117,8.981,trim,paint,.86)
    for s in (-1,1):
        brass_lamp(m,.965*s,-D-.314,1.982,.131,paint)
        flower_box(m,2.514*s,-D-.248,.467,2.236,paint,kind)
    m.box((0,-D-.453,2.886),(8.902,.933,.201),paint)
    m.box((0,-D-.471,3.057),(8.954,.967,.166),shade(paint,1.13))
    for x in steps(-4.183,4.183,.477):
        m.beam((x,-D-.106,2.578),(x,-D-.811,2.803),.048,.067,paint)
    plate(b.sign,(0,-D-.994,2.972),3.708,.482,b.name,PARCHMENT,POST,lit=True,
          edge=OXBLOOD,sub='K A Z E M A C H I     P O S T',style='heavy')
    m.rod((0,-D-.083,4.631),(0,-D-.312,4.631),.814,paint,32)
    m.rod((0,-D-.321,4.631),(0,-D-.372,4.631),.759,ENAMEL,32)
    yubin(m,(0,-D-.427,4.631),1.147)
    # The projecting post mark reads from either walking direction.
    for z in (3.573,4.462):m.box((3.978,-D-.646,z),(.053,1.209,.062),GUN)
    m.box((3.979,-D-1.061,4.017),(.221,.748,1.252),OXBLOOD)
    for s in (-1,1):
        with m.at((3.981,-D-1.061,4.016),s*pi/2):
            print_at(m,(0,-.123,0),.716,1.177,'〒',ENAMEL,POST,'heavy','POST',mode='bare',lit=True)
    b.light((.094,-D-.567,2.326),62)
    correspondence(b,paint,kind)
    if not kind:b.view('tegami','風待郵便局 · 絵はがき',(-1.83,-1.034,SILL),(-3.225,-2.365,1.024))

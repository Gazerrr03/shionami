"""Furnished interiors. A straight genkan-to-back-room path and a return stair
are reserved before any furniture is placed. Activity kits identify different
households without growing a separate mesh library for every address."""
from streetlife import *

FABRICS='27566c 717c5b 447873 7c667b c46748 dbac5f 997983 aa5857'.split()
SPINES='cda669 deb779 9e5145 d9c4a1 414458 39476c fae4c3 548375 b06450 dba767 f1ecdd'.split()


def table(m,p,w,d,h,mat=CEDAR,thick=.077):
    x,y,z=p
    m.box((x,y,z+h-.5*thick),(w,d,thick),mat)
    for s in (-1,1):
        for f in (-1,1):
            m.box((x+s*(w*.5-.076),y+f*(d*.5-.076),z+(h-thick)*.5),(.067,.067,h-thick),shade(mat,.83))
    m.block((x,y,z+h*.5),(w,d,h))


def chair(m,p,a=0,c=TIMBER):
    with m.at(p,a):
        table(m,(0,0,0),.45,.45,.429,c,.061)
        for s in (-1,1):
            m.box((s*.186,.193,.639),(.038,.053,.417),c)
        m.box((0,.193,.772),(.429,.056,.143),c)
        m.box((0,0,.446),(.41,.39,.04),('b19a73',BRUSH))


def cup(m,x,y,z,c=CREAM):
    m.post(x,y,z,.093,.034,c,8,.049)
    m.post(x,y,z+.094,.002,.039,'684137',8)
    m.loop((x+.046,y,z+.05),.026,.006,c,7,'y',4)


def lamp(m,p,style=0):
    x,y,z=p
    # Set the drop by the underside of the full shade, not the bulb.
    mount=max(z,2.838)
    drop=.536 if style%2 else .472
    m.post(x,y,mount-drop,drop,.011,IRON,5)
    if style%2:
        m.post(x,y,mount-.574,.225,.313,CEDAR,12,.114)
        m.ell((x,y,mount-.586),(.112,.112,.102),('ffe4ac',LIGHT),1)
    else:
        lantern(m,(x,y,mount-.431),.190,('ffedc8',LIGHT))


def vase(m,p,c,r):
    x,y,z=p
    m.post(x,y,z,.179,.082,c,9,.114)
    m.post(x,y,z+.179,.117,.114,c,9,.042)
    for j in range(4):
        end=x+r.uniform(-.122,.122),y+r.uniform(-.122,.122),z+r.uniform(.375,.603)
        m.rod((x,y,z+.268),end,.007,GREEN[1],4)
        m.ell(end,(.044,.052,.054),ink(r.choice(BLOSSOMS),LEAF),0)


def books(m,x,y,z,w,n,r):
    for i in range(n):
        xx=x-w/2+w*(i+.5)/n
        h=r.uniform(.18,.321)
        tint=r.choice(SPINES)
        m.box((xx,y,z+h/2),(w/n-.007,.181,h),tint,bottom=False)
        if i%2==0:
            m.box((xx,y-.092,z+h*.78),(w/n-.015,.006,.019),HANA,bottom=False)


def shelves(m,p,w,r,kind='book',n=4):
    x,y,z=p
    h=.375*n
    m.box((x,y+.151,z+h*.5),(w,.038,h),TIMBER)
    for s in (-1,1):
        m.box((x+s*(w/2-.034),y,z+h*.5),(.068,.375,h),CEDAR)
    for j in range(n+1):
        m.box((x,y,z+j*.375),(w,.378,.052),CEDAR)
        if j==n:break
        zz=z+j*.375+.027
        if kind=='book':
            books(m,x,y,zz,w-.164,max(4,round(w/.098)),r)
        elif kind=='food':
            for i in range(7):
                c=r.choice(DRINKS)
                m.post(x-w*.39+i*w*.13,y,zz,.188,.063,c,7,.058)
                m.post(x-w*.39+i*w*.13,y,zz+.18,.064,.028,c,6)
        elif kind=='ware':
            for i in range(5):
                m.post(x-w*.387+i*w*.197,y,zz,.135,.051,r.choice(DRINKS),8,.109)
        else:
            for i in range(6):
                pack=r.uniform(.133,.285)
                m.box((x-w*.391+i*w*.156,y,zz+pack/2),(w*.136,.189,pack),r.choice(DRINKS))
    m.block((x,y,z+h*.5),(w,.38,h))


def fusuma(m,x1,x2,y,z=0,h=2.69,tint='f2e0be'):
    w=x2-x1
    m.box(((x1+x2)*.5,y,z+h*.5),(w,.114,h),(tint,LIME),False)
    for xx in steps(x1,x2,.989):
        m.box((xx,y,z+h*.5),(.053,.15,h),BLACKWOOD)
    for zz in (.033,h-.042):
        m.box(((x1+x2)/2,y,z+zz),(w,.156,.067),TIMBER)
    # Fixed wainscot. Reserve pulls for leaves with a real opening.
    m.box(((x1+x2)/2,y,z+.748),(w,.169,.067),TIMBER)
    for j in range(max(1,round(w/.114))):
        xx=x1+(j+.5)*w/max(1,round(w/.114))
        m.box((xx,y,z+.392),(.048,.123,.629),CEDAR)


def mat_area(m,x,y,w,d,color):
    m.box((x,y,.012),(w,d,.024),(color,TATAMI),True)
    for f in (-1,1):
        m.box((x+w*.478*f,y,.026),(.056,d,.012),TEAL)


def bed(m,p,r,traditional=False):
    x,y,z=p
    h=.081 if traditional else .36
    m.box((x,y,z+h*.5),(1.384,2.16,h),CEDAR,False)
    m.box((x,y,z+h+.076),(1.37,2.147,.151),('fcf3dd',BRUSH))
    m.box((x,y-.312,z+h+.189),(1.385,1.55,.107),(r.choice(FABRICS),BRUSH))
    m.box((x,y+.399,z+h+.226),(1.392,.207,.091),CREAM)
    m.ell((x,y+.757,z+h+.204),(.452,.251,.117),('fff9ed',BRUSH),2)
    for side in (-1,1):
        for j in range(2):
            m.box((x+side*(.588+j*.049),y-.394,z+h+.244),(.021,1.344,.005),'ddc29d')
        m.box((x+side*.58,y-.99,z+h+.244),(.146,.017,.006),CREAM)


def kitchen(m,r):
    # Rear service wall. The sink, hob and refrigerator have clear aisle space.
    m.box((-.573,4.023,.421),(3.38,.868,.842),('b58d6a',BOARD),False)
    m.box((-.573,4.023,.864),(3.46,.916,.066),('e4e1d0',LIME))
    for i in range(5):
        x=-1.894+i*.655
        m.box((x,3.581,.421),(.615,.037,.746),LIGHTWOOD)
        m.box((x,3.552,.686),(.221,.041,.026),BRONZE)
        m.box((x,4.321,2.196),(.637,.372,.613),LIGHTWOOD)
    m.box((-.77,4.007,.903),(.709,.47,.026),PANEL)
    m.box((-.77,4.007,.919),(.594,.387,.014),IRON)
    m.line([(-.77,4.292,.9),(-.77,4.292,1.214),(-.77,4.19,1.27),(-.77,4.032,1.27),(-.77,4.032,1.197)],.018,SILVER)
    m.box((.545,4.036,.921),(.811,.578,.053),DARK)
    for i in (-1,1):
        m.loop((.545+i*.19,4.036,.951),.135,.016,PANEL,12)
    m.post(.336,4.015,.966,.143,.147,'b94c3c',10)
    m.post(.336,4.015,1.106,.023,.153,BRASS,10)
    m.post(.336,4.015,1.119,.043,.039,DARK,8)
    m.box((1.624,4.016,.922),(.878,.877,1.844),('e2e6de',LIME),False)
    for h in (.526,1.246):
        m.box((1.624,3.576,h),(.86,.028,.023),PANEL)
        m.box((1.391,3.547,h+.045),(.32,.031,.039),SILVER)
    for k in range(3):cup(m,-1.97+k*.19,4.026,.905,r.choice(DRINKS))
    # Magnet notes, hanging kitchen tools, a cutting board and condiment tins.
    m.box((1.472,3.569,1.468),(.198,.012,.261),'fff1b7')
    for i in range(4):
        m.box((1.455,3.56,1.423+i*.034),(.122,.008,.005),TEAL)
    for i in (-1,1):
        m.ell((1.472+.06*i,3.552,1.584),(.018,.014,.018),SEAL if i==1 else TEAL)
    m.rod((-2.02,4.452,1.716),(-1.035,4.452,1.716),.023,SILVER)
    for i in range(5):
        x=-1.977+i*.216
        m.loop((x,4.452,1.689),.043,.009,IRON,10,'x')
        m.rod((x,4.417,1.673),(x,4.362,1.393),.014,BRONZE,6)
        m.ell((x,4.357,1.323),(.049,.038,.081),SILVER if i%2 else CEDAR,1)
    m.box((-.011,3.977,.914),(.314,.647,.026),LIGHTWOOD)
    for j in range(4):
        x=-2.067+j*.194
        m.post(x,4.294,.902,.183,.068,DRINKS[j],8,.061)
        m.post(x,4.294,1.081,.079,.028,DARK)
        m.post(x,4.294,.954,.068,.072,HANA,8)


def wetroom(m):
    # Small separate bathing and WC area behind the partition.
    x,y=-3.42,2.36
    m.box((-2.512,3.076,1.392),(.106,2.993,2.784),('d9e3de',TILE),False)
    m.box((-2.512,.571,1.392),(.106,.348,2.784),('d9e3de',TILE),False)
    m.box((x,y,.012),(1.657,4.237,.024),('bad0cc',TILE),True)
    m.box((x,3.726,.311),(1.32,1.236,.622),('eceede',LIME),False)
    m.box((x,3.726,.628),(1.16,1.044,.023),'8dc3bf')
    m.ell((-3.812,1.968,.314),(.344,.313,.249),'f8f3ec',1)
    m.block((-3.796,1.968,.297),(.673,.618,.56))
    m.box((-3.97,1.968,.59),(.259,.511,.74),'e5e4dc',False)
    m.rod((-4.153,4.042,1.02),(-4.153,4.042,2.122),.028,SILVER)
    m.rod((-4.153,4.042,2.122),(-3.98,4.042,2.024),.039,SILVER,7,.085)
    m.rod((-2.608,2.177,1.463),(-2.608,2.818,1.463),.016,SILVER)
    m.box((-2.629,2.412,1.197),(.038,.423,.559),('7fa5aa',BRUSH))
    for k in range(2):
        m.box((-2.652,2.414,.967+.045*k),(.011,.422,.017),HANA)
    m.box((-3.422,3.238,.682),(1.43,.186,.057),TIMBER)
    for j in range(3):
        x=-3.934+j*.15
        m.post(x,3.244,.716,.154,.055,DRINKS[j],9)
        m.post(x,3.244,.87,.037,.024,HANA,8)


def occupation(m,job,r):
    # 1.8 x 0.86 workstation, placed against a wall or at the front window.
    base=CEDAR if job not in ('nurse','teacher') else 'e5e4cf'
    table(m,(0,0,0),1.807,.783,.755,base)
    if job in ('artist','journalist','teacher','reader','student'):
        for j in range(6):
            m.box((.513,.026,.782+j*.041),(.426,.287,.039),r.choice(SPINES))
        m.box((-.27,-.004,.765),(.531,.312,.016),CREAM)
        for j in range(4):
            m.box((-.27,j*.05-.077,.776),(.314,.009,.004),DARK)
        if job=='artist':
            m.box((-.35,.212,1.21),(.831,.049,.803),CEDAR)
            print_at(m,(-.35,.184,1.21),.772,.73,'夏の海',INDIGO,'fce2bd','brush',sub='風 待',mode='poster')
        else:
            m.line([(-.711,.182,.75),(-.699,.19,1.164),(-.466,.215,1.23)],.025,IRON)
            m.post(-.443,.218,1.145,.168,.125,TEAL,9,.049)
    elif job=='musician':
        m.box((0,.198,1.066),(1.76,.322,.626),BLACKWOOD)
        m.box((0,-.113,.894),(1.701,.289,.22),DARK)
        for j in range(27):
            x=(j-13)*.058
            m.box((x,-.118,1.013),(.054,.239,.029),CREAM,bottom=False)
            if j%7 in (0,1,3,4,5):
                m.box((x+.019,-.071,1.042),(.031,.149,.029),DARK,bottom=False)
        m.box((0,.037,1.281),(.448,.022,.343),CREAM)
    elif job in ('nurse','baker','cook','tea'):
        for j in range(3):
            c=r.choice(DRINKS)
            m.post(-.043+j*.306,.022,.757,.139,.087,c,10,.119)
            m.post(-.043+j*.306,.022,.897,.014,.106,'ddac75',10)
        m.ell((-.57,0,.922),(.19,.172,.177),TEAL,1)
        m.loop((-.57,0,1.081),.149,.021,BRONZE,12,'y')
        m.rod((-.456,0,.90),(-.284,0,1.04),.06,TEAL,7,.029)
    elif job in ('florist','gardener','family'):
        for j in range(3):vase(m,(-.527+j*.489,.034,.757),r.choice(DRINKS),r)
    elif job in ('tailor','camera'):
        m.box((.12,0,.809),(.811,.344,.106),DARK)
        m.box((.347,0,1.011),(.186,.216,.351),IRON)
        m.box((.037,0,1.155),(.761,.261,.188),TEAL)
        m.post(-.253,0,.886,.215,.019,IRON)
        for j in range(3):m.post(-.674,-.19+.189*j,.762,.132,.067,r.choice(FABRICS),8)
        if job=='camera':
            m.rod((0,-.134,1.151),(0,-.411,1.151),.143,IRON,12)
            m.rod((0,-.412,1.151),(0,-.434,1.151),.104,GLAZED,12)
    elif job=='angler':
        for k in range(3):
            m.rod((-.667+k*.173,0,.766),(-.53+k*.255,.051,2.405),.017,TIMBER,5,.005)
            m.loop((-.64+k*.183,0,.958),.066,.019,SILVER,9,'y')
        m.box((.389,0,.888),(.569,.326,.248),TEAL)
        m.box((.389,0,1.02),(.569,.326,.038),CREAM)
    else:
        for j in range(3):
            m.box((-.256,.179,.784+.061*j),(.891,.154,.055),LIGHTWOOD)
        m.box((.45,-.091,.805),(.19,.169,.097),IRON)
        m.rod((.45,-.091,.852),(.18,-.19,1.19),.022,CEDAR,6)
        if job=='cyclist':
            m.loop((-.195,.242,1.131),.326,.033,IRON,18,'y')
    cup(m,.742,-.204,.761,r.choice(DRINKS))


def breakfast(m,r,style):
    for side in (-1,1):
        # Rice, a lacquer miso bowl, chopsticks and a small dish of pickles.
        with m.at((-1.319,2.048+side*.237,.746),pi if side>0 else 0):
            m.box((0,0,.009),(.609,.399,.017),(FABRICS[(style+1)%8],BRUSH))
            for s in (-1,1):
                x=s*.149
                tint=TEAL if s<0 else '802f2c'
                m.post(x,.021,.017,.021,.044,tint,14)
                m.post(x,.021,.036,.059,.048,tint,14,.099)
                if s<0:
                    m.ell((x,.021,.091),(.097,.095,.031),HANA)
                    m.ell((x,.021,.12),(.021,.021,.019),SEAL)
                else:
                    m.post(x,.021,.085,.004,.092,'a65f34',14)
                    for i in range(4):
                        m.box((x+.038*sin(2*i),.021+.047*cos(i),.089),(.029,.027,.008),CREAM)
            for j in range(2):
                m.rod((-.201,-.137+j*.023,.023),(.217,-.137+j*.023,.023),.0049,BLACKWOOD,6,.008)
    m.box((-1.823,2.063,.816),(.19,.148,.141),CEDAR)
    m.box((-1.823,2.063,.904),(.132,.009,.078),HANA)
    with m.at((-1.971,.239,0),pi):
        print_at(m,(0,0,1.563),.628,.719,'風 待 港',TEAL,'efebd1','brush',sub='春の船便',mode='poster')


def make_family(count,style):
    m=Mesh()
    r=rng('family',count,style)
    with m.at((0,0,SILL)):
        m.box((0,-3.911,.009),(1.796,1.263,.018),('beb7a4',TILE),True)
        m.box((-1.71,-4.228,.415),(.946,.532,.83),CEDAR,False)
        for k in range(4):
            m.box((-1.71,-3.958,.174+.192*k),(.879,.031,.136),LIGHTWOOD)
            m.box((-1.71,-3.931,.174+.192*k),(.11,.026,.018),BRONZE)
        for j in range(2):
            m.ell((.43+j*.172,-4.0,.062),(.063,.134,.059),r.choice(FABRICS),0)
        fusuma(m,-4.207,-.821,.137)
        fusuma(m,.821,2.521,.137)
        lamp(m,(-1.88,-1.43,2.72),style)
        lamp(m,(.334,2.03,2.72),1)
        wetroom(m)
        kitchen(m,r)
        if count==1:
            bed(m,(-2.963,-1.31,0),r,True)
        elif style%3:
            for j in (-1,1):
                for k in (-1,1):
                    mat_area(m,-2.51+j*.771,-1.746+k*.723,1.541,1.44,'d7cb94')
            table(m,(-2.5,-1.613,.032),1.319,.92,.374,TIMBER)
            for side in (-1,1):
                m.box((-2.5,-1.613+side*.798,.103),(.643,.508,.148),('536983' if style%2 else 'b06456',BRUSH))
            cup(m,-2.696,-1.517,.412,TEAL)
            cup(m,-2.194,-1.749,.412,'f2dbbf')
        else:
            m.box((-3.536,-1.8,.273),(1.062,2.535,.546),(r.choice(FABRICS),BRUSH),False)
            m.box((-3.929,-1.8,.592),(.248,2.534,.872),(r.choice(FABRICS),BRUSH),False)
            table(m,(-2.074,-1.786,0),.765,1.534,.456,TIMBER)
            vase(m,(-2.074,-1.8,.459),CREAM,r)
        table(m,(-1.408,2.048,0),1.206,1.11,.745,LIGHTWOOD)
        for s in (-1,1):
            chair(m,(-1.402,2.048+s*.788,0),pi if s<0 else 0)
            cup(m,-1.861,2.048+s*.349,.748,TEAL)
        breakfast(m,r,style)
        for k in (-1,1):
            # Open curtains, held by a fabric loop under the lintel.
            x=k*2.504
            m.rod((x-1.272,-4.493,2.267),(x+1.272,-4.493,2.267),.019,BRONZE)
            for sign in (-1,1):
                for j in range(9):
                    xx=x+sign*(.819+j*.053)
                    c=(FABRICS[(style+2)%len(FABRICS)] if style%2 else 'efd9b1',BRUSH)
                    side=shade(c,.931 if j%2 else 1.089)
                    mid=x+sign*(1.114+j*.017)
                    m.face([(mid,-4.421,1.013),(mid+.017*sign,-4.421,1.013),
                            (xx+.058*sign,-4.46,2.272),(xx,-4.456,2.272)],side)
                    m.face([(xx,-4.37,.632),(xx+.058*sign,-4.372,.632),
                            (mid+.017*sign,-4.421,1.013),(mid,-4.421,1.013)],side)
                m.box((x+sign*1.19,-4.402,1.027),(.18,.044,.072),BRASS)
        m.box((-1.689,-4.25,.842),(.38,.237,.024),INDIGO)
        m.box((-1.664,-4.207,.859),(.207,.153,.017),HANA)
        m.post(-2.048,-4.192,.837,.086,.093,TEAL,12,.114)
        m.loop((-2.038,-4.192,.927),.056,.008,BRASS,12)
        m.box((-1.928,-4.191,.932),(.092,.019,.009),BRASS)
        shelves(m,(1.7,-.162,0),1.32,r,'book',3)
        if count==1:
            with m.at((3.784,.224,0),-pi/2):shelves(m,(0,0,0),2.658,r,'ware',4)
        motif=('潮風','海と空','あじさい','星の港','凪','山桜')[style]
        m.box((-2.52,.032,1.542),(1.062,.082,1.319),BLACKWOOD)
        print_at(m,(-2.52,-.011,1.542),.992,1.258,motif,INDIGO,'ffedc7','brush',sub='風待港',mode='poster')
    for f in range(1,count):
        with m.at((0,0,SILL+f*LEVEL)):
            fusuma(m,-4.21,-.736,-.01)
            fusuma(m,.736,2.407,-.01)
            lamp(m,(-1.929,2.093,2.767),0)
            lamp(m,(.33,-2.024,2.767),style)
            if style%2==1:
                for i in range(3):
                    mat_area(m,-3.52+i*1.11,2.122,1.112,3.35,'d9cb9f')
            bed(m,(-2.837,2.481,.028),r,style%2==1)
            if f>1 or style%2:
                bed(m,(-1.188,2.49,.024),r,style%2==1)
            m.box((1.556,3.892,1.067),(1.694,.87,2.134),('cb9b6c',BOARD),False)
            for x in (1.47,1.609):
                m.box((x,3.419,1.27),(.04,.077,.197),BRASS)
            table(m,(-2.762,-4.001,0),1.989,.781,.78,CEDAR)
            chair(m,(-2.762,-3.236,0))
            books(m,-3.254,-3.94,.79,.72,8,r)
            shelves(m,(-2.801,-.371,0),2.024,r,'book',4)
            if style%3:
                vase(m,(1.674,-4.014,0),MINT,r)
    return m


def shop_floor(kind):
    r=rng('retail',kind)
    m=Mesh()
    with m.at((0,0,SILL)):
        lamp(m,(-1.91,-1.989,2.731),1)
        lamp(m,(.828,1.539,2.731),1)
        lamp(m,(-2.391,2.03,2.731),2)
        if kind in ('restaurant','bar','cafe'):
            kitchen(m,r)
            for j in range(2):
                for i in range(2):
                    x=-2.882+i*4.511
                    y=-2.03+j*1.949 if i else -2.633+j*2.276
                    table(m,(x,y,0),1.211,1.009,.722,CEDAR)
                    for side in (-1,1):
                        chair(m,(x,y+side*.714,0),pi if side<0 else 0.)
                        cup(m,x-.208,y+side*.261,.726,TEAL)
                    vase(m,(x+.21,y,.733),CREAM,r)
            m.box((-1.727,1.887,.482),(3.988,.658,.964),BLACKWOOD,False,top=LIGHTWOOD)
            for j in range(4):
                table(m,(-3.176+j*.862,1.178,0),.411,.434,.587,LIGHTWOOD)
            print_at(m,(-3.32,4.49,1.666),1.061,1.369,'献 立',HANA,TEAL,'brush',mode='menu')
        elif kind=='barber':
            # Keep the mirror and barber chair on the east side in merchants.
            # Opposite them are the shampoo station, service tray and towels.
            with m.at((-3.741,-1.658,0),pi/2):
                m.box((0,0,.416),(1.337,.746,.832),('598379',BOARD),False)
                m.ell((0,0,.853),(.541,.357,.18),WHITE,2)
                m.ell((0,-.024,.99),(.376,.244,.048),PANEL,2)
                m.line([(-.379,.203,.974),(-.379,.203,1.335),(-.213,.009,1.218)],.023,SILVER)
                m.rod((-.213,.009,1.238),(-.209,.009,1.175),.064,SILVER)
                for j in range(3):
                    m.post(.481-.1*j,.231,.899,.189,.044,DRINKS[j],10)
            chair(m,(-2.929,-1.658,0),pi/2)
            bench(m,-2.573,-3.423,0,1.463)
            shelves(m,(-2.496,4.047,0),2.836,r,'ware',4)
            table(m,(-3.173,1.517,0),1.732,.594,.83,CEDAR)
            for j in range(4):
                m.box((-3.339,1.517,.891+j*.119),(.611,.468,.114),WHITE if j%2 else TEAL)
        elif kind in ('clinic','service','library','school','craft','market','flowers','music','laundry','hotel','gallery','tatami'):
            fusuma(m,-4.17,-.852,2.42)
            fusuma(m,.852,2.517,2.42)
            m.box((-2.003,1.22,.494),(2.232,.664,.988),('a67754',BOARD),False,top=LIGHTWOOD)
            m.box((-2.524,1.223,1.134),(.498,.226,.301),PANEL)
            m.box((-2.524,1.096,1.137),(.398,.034,.204),DARK)
            vase(m,(-1.226,1.176,.988),MINT,r)
            if kind=='clinic':
                bench(m,1.67,-1.604,0,1.343)
                bed(m,(-3.127,-2.011,0),r)
                shelves(m,(-2.539,4.121,0),1.978,r,'clinic',5)
            elif kind in ('school','library','market','gallery'):
                for s in (-1,1):
                    x=-2.67 if s<0 else 1.944
                    with m.at((x,-1.254,0),-pi/2*s):
                        shelves(m,(0,0,0),3.24,r,'book' if kind in ('school','library') else 'ware' if kind=='gallery' else 'food',4)
                shelves(m,(-2.551,4.132,0),2.52,r,'book' if kind=='library' else 'ware',3)
            elif kind=='laundry':
                for i in range(4):
                    x=-3.575+i*.747
                    m.box((x,-1.669,.543),(.724,.743,1.086),WHITE,False)
                    m.rod((x,-2.053,.456),(x,-2.143,.456),.272,IRON,15)
                    m.rod((x,-2.142,.456),(x,-2.149,.456),.206,('7eaebb',GLASS),13)
            elif kind in ('craft','music'):
                with m.at((-2.672,-2.356,0)):
                    occupation(m,'musician' if kind=='music' else 'carver',r)
                # Preserve the staff entrance in single-storey workshops.
                shelves(m,(1.219,1.767,0),1.693,r,'ware',3)
            elif kind=='flowers':
                for i in range(3):
                    table(m,(-2.758,-2.93+i*1.22,0),1.76,.64,.589,TIMBER)
                    for j in range(3):planter(m,(-3.279+j*.55,-2.93+i*1.22,.591),r,1.23)
            elif kind in ('tatami','hotel'):
                mat_area(m,-2.684,-1.75,2.73,3.844,'dbc79c')
                table(m,(-2.684,-1.75,.035),1.74,1.063,.448)
                vase(m,(-2.62,-1.774,.49),CREAM,r)
            else:
                bench(m,1.58,-1.428,0,1.423)
                shelves(m,(-2.652,4.178,0),2.48,r,'book',3)
                table(m,(-2.754,-2.181,0),1.728,1.121,.748)
                for s in (-1,1):chair(m,(-2.754,-2.181+s*.753,0),pi if s<0 else 0.)
    return m


def floor_type(use):
    if use=='home':return use
    if use in FOOD:return 'cafe' if use in ('ice','cafe','bakery') else 'restaurant'
    if use in ('book','stationery','record','learning'):return 'library'
    if use in ('clinic','pharmacy','care','dental','vet'):return 'clinic'
    if use in ('grocer','convenience','market','fruit','fish','hardware'):return 'market'
    if use=='barber':return 'barber'
    if use in ('craft','repair','pottery','bike','tailor','garage','camera','tool'):return 'craft'
    if use in ('music','piano','radio'):return 'music'
    if use in ('wind','studio'):return 'gallery'
    if use in ('florist','flower','orchard'):return 'flowers'
    if use in ('laundry','hotel'):return use
    if use in ('bath','sports'):return 'tatami'
    if use=='nursery':return 'school'
    return 'service'


def indoors(w,lot,count,scale):
    kind=floor_type(lot.use)
    # Coordinates of practical lights are stored with their tenant. Cache
    # separately so only relevant rooms light the cinematic and game views.
    for i in range(count):
        fixtures=([(-1.88,-1.43,55),(.334,2.03,64)] if kind=='home' else
                  [(-1.91,-1.989,91),(.828,1.539,76),(-2.391,2.03,108)]) if i==0 else (
                  [(-1.929,2.093,47),(.33,-2.024,59)] if kind=='home' else [(.0,-1.727,102)])
        for x,y,power in fixtures:
            pos=rotpt((x,y,2.023+i*LEVEL),lot.yaw,lot.p,scale)
            w.interiors.append([*rnd(pos),'ffdda8' if kind!='clinic' else 'fff7e9',power,.334,lot.id])
    if kind=='home':
        key=f'rooms/family-{count}-{lot.style%6}'
        if not w.has(key):w.add(key,make_family(count,lot.style%6),'rooms',8)
        w.place(key,lot.p,lot.yaw,scale,'furniture',lot.id)
        job='rooms/'+lot.jobs
        if not w.has(job):
            m=Mesh()
            occupation(m,lot.jobs,rng('trade',lot.jobs))
            w.add(job,m,'rooms',8)
        seat=rotpt((1.65,-1.72,SILL),lot.yaw,lot.p,scale)
        w.place(job,seat,lot.yaw,scale,'furniture',lot.id)
    else:
        key='rooms/store-'+kind
        if not w.has(key):w.add(key,shop_floor(kind),'rooms',8)
        w.place(key,lot.p,lot.yaw,scale,'furniture',lot.id)
        for i in range(1,count):
            key='rooms/top-'+kind
            if not w.has(key):
                m=Mesh()
                r=rng(kind,'loft')
                table(m,(-2.717,-2.015,0),1.966,1.145,.733,CEDAR)
                for y in (-2.825,-1.198):chair(m,(-2.717,y,0))
                with m.at((-2.364,4.123,0)):occupation(m,'teacher' if kind not in ('clinic','hotel') else 'nurse',r)
                shelves(m,(-2.174,1.38,0),2.965,r,'book',4)
                lamp(m,(0,-1.727,2.76),1)
                if kind=='hotel':
                    bed(m,(1.34,1.61,0),r,True)
                w.add(key,m,'rooms',8)
            w.place(key,vadd(lot.p,(0,0,i*LEVEL+SILL)),lot.yaw,scale,'furniture',lot.id)

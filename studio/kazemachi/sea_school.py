"""沖の島 海の分校 • The island excursion.

Keep the old school visible through its new use. The three bays share one
deck, two outward-opening ends and a continuous veranda. The copper bell and
the school clock survive as navigation marks from the sea.
"""
from strait import *
from clubrooms import (porcelaindial, student_exhibition, stationery,
                       folded_bird, pelmet, goose_lamp, MILK)
from rooms import table, chair, cup, vase
from residents import open_book

LEVEL = TOP+.146
TEAK = ('865745',PLANK)
COATED = ('e6e6cc',PLANK)
OPAL = ('8ebdbc',PLANK)
PATINA = ('398688',METAL)
ROOF = ('415c74',SLATE)
LINEN = ('eadbc4',BRUSH)
GREENBOARD = ('194d4d',BRUSH)
LINER = '096381'
NEEDLE = 'bddbdb'
REEF = 'ed7952'


def school_window(m,w,style=0):
    # One 1.8 m sliding sash. Wind and spindrift weather only its sea face.
    m.block((0,0,1.915),(w,.16,3.83))
    m.box((0,0,.409),(w,.137,.818),OPAL)
    for j in range(5):
        m.box((0,-.078,.132+j*.147),(w-.019,.024,.136),shade(OPAL,1.-.043*(j%2)))
    for h,width in ((.081,.11),(.801,.137),(2.964,.093),(3.752,.139)):
        m.box((0,0,h),(w+.028,.239,width),COATED)
    m.box((0,.006,3.979),(w,.161,.33),SHELL)
    for x in (-.5*w,.5*w):
        m.box((x,0,2.071),(.14,.226,4.142),TEAK)
        m.box((x,-.126,.084),(.185,.038,.167),PATINA)
    v=w*.5-.072
    for z,h in ((.87,2.932),(3.01,3.687)):
        m.face([(-v,0,z),(v,0,z),(v,0,h),(-v,0,h)],
               ('87b7ca',GLASS),[(0,0),(1,0),(1,1),(0,1)])
    for x in (0,-v+.035,v-.035):
        m.box((x,-.021,2.182),(.046,.08,2.676),COATED)
    for z in (1.837,2.937):
        m.box((0,-.011,z),(w,.087,.046),COATED)
    if style==1:
        pelmet(m,0,.17,3.597,w-.103,TEAK)


def wings(t):
    m,d=Mesh(),Mesh()
    m.box((0,1.835,-.081),(36.445,10.99,.162),TEAK,True,('d7a778',PLANK))
    # Tongue-and-groove floor, stone sill and drain.
    for y in steps(-3.576,-1.836,.193):
        d.box((0,y,.005),(36.362,.009,.007),TEAK)
    for x in (-18.193,18.193):
        m.box((x,1.846,-.061),(.117,10.956,.127),GRANITE)
    for f in (-1,1):
        with m.at((0,0,0)):
            for j in range(8):
                x=f*(4.5+1.8*j)
                with m.at((x,-1.8,0)):
                    if j!=6:
                        school_window(m,1.8,1 if j%2 or j==4 else 0)
                    else:
                        m.box((0,0,3.473),(1.811,.225,1.34),OPAL,False)
                        m.box((0,0,2.847),(1.803,.267,.102),TEAK)
                        for k in range(7):
                            m.box((-.674+.224*k,-.121,3.418),(.108,.054,.771),TEAL)
            for j in range(5):
                with m.at((f*18.,-.9+1.8*j,0),pi/2*f):
                    school_window(m,1.8,1 if j==1 else 0)
            # Timber dividing wall with the original classroom transom.
            with m.at((f*3.6,4.406,0),pi/2*f):
                m.box((0,0,1.336),(5.622,.178,2.672),SHELL,False)
                m.box((0,0,3.926),(5.622,.159,.451),COATED)
                for x in steps(-2.7,2.7,.933):
                    m.box((x,0,2.067),(.126,.228,4.134),TEAK)
                for h in (.126,2.71,3.713):
                    m.box((0,0,h),(5.618,.219,.149),TEAK)
                m.face([(-2.746,0,2.762),(2.746,0,2.762),(2.746,0,3.717),(-2.746,0,3.717)],GLAZED)
            m.box((f*3.6,-.116,3.507),(.196,3.422,1.222),LINEN)
            m.box((f*3.6,-.115,2.855),(.232,3.421,.127),TEAK)
        # Covered veranda. The deep canopy juts out to either side of the tower.
        with m.at((f*10.8,-1.734,0)):
            tile_slope(m,[(-7.314,-2.332,2.893),(7.409,-2.332,2.893),
                          (7.409,.02,3.701),(-7.314,.02,3.701)],PATINA,.119)
            for x in steps(-7.179,7.179,.359):
                d.beam((x,-2.324,2.924),(x,.023,3.73),.031,.048,MIZU)
            for x in (-7.164,-3.6,0,3.6,7.164):
                m.box((x,-1.796,1.438),(.154,.154,2.876),TEAK,False)
                d.box((x,-1.796,.192),(.237,.237,.384),GRANITE)
                for j in (-1,1):
                    d.beam((x,-1.796,2.21),(x+j*.609,-1.796,2.791),.099,.105,TEAK)
            m.box((0,-1.796,2.784),(14.749,.162,.241),TEAK)
            m.box((0,-2.328,2.841),(14.721,.079,.176),COATED)
            d.rod((-7.365,-2.383,2.736),(7.369,-2.383,2.736),.061,MIZU,9)
        m.box((f*1.735,-1.8,3.606),(3.57,.202,1.059),COATED,False)
        m.box((f*2.668,-1.8,1.543),(1.832,.171,3.086),OPAL,False)
        for x in (1.789,3.6):
            m.box((f*x,-1.8,2.05),(.171,.227,4.139),TEAK,False)
        for j in range(4):
            x=2.007+j*.415
            m.box((f*x,-1.896,1.83),(.362,.019,1.824),GLAZED)
        # Sliding doors stand fully open, clear of the level threshold.
        m.box((f*2.685,-1.922,1.318),(.086,.065,.327),BRASS)
        m.box((f*3.6,-.074,3.083),(.231,1.87,.434),PETROL)
        for y in (-3.071,-1.667):
            m.box((f*2.781,y,1.732),(.264,.258,3.464),TEAK,False)
            m.box((f*2.781,y,.214),(.358,.354,.428),GRANITE,False)
            m.box((f*2.781,y,3.324),(.525,.521,.133),TEAK)
        for y in (-1.712,7.1):
            m.box((f*9,y,4.064),(18.219,.228,.193),TEAK)
    m.box((0,7.203,2.056),(36.031,.258,4.112),COATED,False)
    m.box((0,7.039,.155),(36.041,.145,.31),TEAK)
    m.box((0,7.381,.73),(36.094,.118,1.46),TEAK)
    for x in steps(-18,18,1.8):
        m.box((x,7.224,2.02),(.175,.309,4.043),TEAK)
    for x in steps(-17.9,17.9,3.64):
        m.box((x,2.7,4.012),(.128,8.901,.172),TEAK)
        for y in (-.11,4.941):
            d.beam((x,y,3.713),(x,y,4.14),.024,.026,IRON)
            d.box((x,y,3.641),(1.271,.297,.092),ICE)
            for s in (-1,1):
                d.rod((x-.55,y+s*.069,3.568),(x+.55,y+s*.069,3.568),.035,MILK,7)
    m.box((0,2.7,4.186),(36.284,9.136,.118),('f0debd',PLANK))
    with m.at((0,2.7,0),pi/2),d.at((0,2.7,0),pi/2):
        gabled(m,d,4.5,18.,4.307,2.098,ROOF,COATED,TEAK,over=.767)
    for f in (-1,1):
        for side in (-1,1):
            for x in (7.2,14.4):
                t.light((x*f,2.3+side*2.144,LEVEL+3.284),'ffe3b9',73,.77)
    t.fix('school',m,(0,0,LEVEL),layer='landmark')
    t.fix('sashes',d,(0,0,LEVEL))


def bell_tower(t):
    m=Mesh()
    # Clock high enough to see it from the returning boat. Sea-green copper
    # flashing catches evening light even when the clock face is in shade.
    m.box((0,-2.381,4.364),(6.468,2.742,2.761),OPAL)
    for x in (-3.159,-2.674,2.674,3.159):
        m.box((x,-3.766,4.357),(.161,.175,2.83),COATED)
    for z in (3.162,4.394,5.697):
        m.box((0,-3.791,z),(6.603,.149,.138),COATED)
    for f in (-1,1):
        with m.at((f*2.076,-3.832,4.992)):
            for j in range(3):
                m.box(((j-1)*.335,0,0),(.267,.061,.996),PETROL)
                for k in range(7):
                    m.box(((j-1)*.335,-.037,-.416+.137*k),(.263,.068,.051),TEAL)
        m.beam((f*2.78,-3.074,2.268),(f*1.952,-3.074,3.171),.138,.16,TEAK)
    m.box((0,-3.943,2.989),(6.959,.63,.207),TEAK)
    m.box((0,-3.919,3.672),(5.144,.221,1.208),TEAK)
    m.box((0,-4.04,3.672),(5.018,.054,1.086),BRASSWARE)
    print_at(m,(0,-4.079,3.672),4.932,1.019,'海 の 分 校',PETROL,'f6e3b9','brush',
             sub='O K I N O S H I M A    /    M A R I N E    S C H O O L',mode='bare',lit=True)
    porcelaindial(m,(0,-3.903,5.263),.858,TEAK)
    with m.at((0,-1.497,0)):
        gabled(m,m,3.229,2.31,5.68,2.139,PATINA,COATED,TEAK,over=.476,clay=False)
    # Old cast bronze school bell hung in a four-post timber lantern.
    with m.at((0,-1.789,7.351)):
        m.box((0,0,-.321),(2.01,2.051,1.334),COATED)
        m.box((0,0,.347),(2.314,2.303,.116),TEAK)
        for x in (-.885,.885):
            for y in (-.885,.885):
                m.box((x,y,1.288),(.149,.149,1.838),TEAK)
                m.box((x,y,2.13),(.246,.246,.181),BRASSWARE)
        m.box((0,0,2.135),(1.869,.249,.181),TEAK)
        m.post(0,0,1.801,.308,.06,IRON)
        m.post(0,0,1.508,.335,.31,BRASSWARE,18,.117)
        m.post(0,0,.97,.542,.386,BRASSWARE,18,.312)
        m.post(0,0,.884,.15,.527,BRASSWARE,19,.377)
        m.ell((0,0,.869),(.092,.092,.119),TEAK,2)
        m.rod((0,0,1.156),(0,0,.77),.031,TEAK,7)
        for j in range(4):
            with m.at((0,0,0),j*pi/2):
                m.beam((-.918,-.899,2.156),(.918,-.899,2.156),.137,.15,TEAK)
                m.slab([(-1.343,-1.343,2.219),(1.343,-1.343,2.219),(0,0,3.492)],.119,PATINA)
                m.rod((1.343,-1.343,2.282),(0,0,3.517),.048,MIZU,7)
        m.post(0,0,3.426,.792,.049,PETROL)
        m.ell((0,0,3.637),(.145,.145,.117),BRASSWARE)
        with m.at((0,0,4.201),.236):folded_bird(m,(0,0,0),0,.421,BRASS)
    t.fix('belfry',m,(0,0,LEVEL),layer='landmark')
    t.light((0,-4.64,LEVEL+4.587),'ffe7a4',123,.616)
    t.light((0,-1.931,LEVEL+8.624),'ffc57c',88,.467)


def entrance_hall(t):
    m=Mesh()
    # The roll call board is still the lesson for today. The excursion and
    # the original school on the mountain have the same tide diagram.
    from clubrooms import decorate_board
    m.box((0,6.917,1.558),(5.273,.186,1.547),GREENBOARD)
    with m.at((0,6.802-8.568,0)):
        decorate_board(m,0,0,5.193,0)
    for x in (-2.194,2.194):
        m.box((x,6.782,.711),(.193,.197,1.412),TEAK)
    table(m,(0,5.269,0),4.421,.801,.829,TEAK)
    m.box((0,4.984,.446),(4.026,.13,.562),OPAL)
    print_at(m,(0,4.913,.454),2.218,.384,'風待町立 沖の島分校',ICE,TEAL,mode='bare')
    for x in (-1.171,1.292):
        goose_lamp(m,x,5.002,4.128,.754)
    vase(m,(1.867,5.083,.831),MIZU,rng('iris'))
    for j in range(12):
        m.box((-.049*j,5.062+.013*j,.842+.013*j),(.469,.298,.012),LINEN)
    stationery(m,(-.958,5.116,.829),2,.302)
    cup(m,-1.366,5.043,.829,ICE)
    for s in (-1,1):
        with m.at((s*3.342,3.576,0),-pi/2*s):
            student_exhibition(m,(0,0,1.914),0,
                               ['boat','beacon','bough','gramophone'] if s>0 else ['railcar','goldfish','roof','orange'],.927)
            m.box((0,0,.47),(3.512,.431,.92),TEAK,False)
            for j in range(9):
                x=(j-4)*.381
                for k in range(3):
                    z=.162+.299*k
                    m.box((x,-.223,z),(.338,.022,.251),BLACKWOOD)
                    if (j+k)%3:
                        for f in (-1,1):
                            m.ell((x+.071*f,-.279,z-.053),(.064,.123,.052),
                                  (ICE,PETROL,SEAL)[(j+k+1)%3],1)
        with m.at((s*3.574,-.246,2.619),-pi/2*s):
            m.box((0,0,0),(2.417,.15,.512),TEAK)
            for k in (-1,1):m.post(k*.964,0,.211,.195,.023,TEAK,6)
            for a in (0,pi):
                with m.at((0,0,0),a):
                    print_at(m,(0,-.079,0),2.344,.445,'アマモの海' if s>0 else 'くらげ教室',
                             ICE,PETROL,'brush',mode='bare',lit=True)
    t.fix('register',m,(0,0,LEVEL))
    t.light((0,2.026,LEVEL+3.646),'ffda9b',83,.819)


def ribbon_grass(m,x,y,z,H,r):
    for i in range(r.randrange(4,9)):
        a=i*2.39996
        length=H*r.uniform(.59,1.187)
        width=r.uniform(.015,.046)
        vx=width*cos(a)
        vy=width*sin(a)
        bottom=r.choice(('134237','0d553b','317d53'))
        def edge(f,s):
            k=1.-.94*f**3
            shift=(.174+.1*cos(a))*f**2+.036*sin(f*7+a)
            return (x+s*vx*k+shift+.136*f*cos(a),y+s*vy*k+.18*f*sin(a),z+length*f)
        for u,v in pairs(steps(0,1,.18)):
            m.face([edge(u,-1),edge(u,1),edge(v,1),edge(v,-1)],blend(bottom,'a6d158',u))


def display(t,name,x,y,w,d,h,z,colours,style):
    # The panes are an independent late pass, so an eel does not disappear
    # behind the sky reflection. The deep end and the silvered sides stay solid.
    m,a=Mesh(),Mesh()
    with m.at((x,y,0)),a.at((x,y,0)):
        m.box((0,d*.5,z*.5),(w+.376,d+.332,z),('265765',TILE),False,top=TEAK)
        m.box((0,d*.5,z-.041),(w+.492,d+.463,.102),TEAK)
        m.box((0,d*.5,z+h+.173),(w+.344,d+.398,.348),PETROL,False)
        m.box((0,-.129,z+h+.103),(w+.406,.132,.073),BRASSWARE)
        m.box((0,d-.017,z+h*.5),(w,.107,h),PETROL)
        m.box((0,-.074,z-.001),(w+.286,.138,.168),PETROL)
        m.box((0,.123,z+h-.031),(w-.021,.174,.029),('9be7ff',LIGHT))
        m.block((0,d*.482,z+h*.5),(w+.273,d+.441,h))
        b=w*.5
        m.face([(-b,0,z),(b,0,z),(b,0,z+h),(-b,0,z+h)],('76b8c9',GLASS),
               [(0,0),(1,0),(1,1),(0,1)])
        for f in (-1,1):
            m.box((f*(b+.067),d*.5,z+h*.5),(.146,d+.169,h+.115),PETROL)
            m.box((f*b,-.076,z+h*.5),(.049,.123,h+.115),BRASSWARE)
            m.box((f*(b-.091),d*.5,z+h-.043),(.064,d-.092,.047),('93ddea',LIGHT))
        # Gradients follow the depth of the viewing window. Small particles
        # and overlapping blue silhouettes pick up the moving surface light.
        for u,v in pairs(steps(0,1,.129)):
            ca,cb=[blend(*colours,i**1.5) for i in (u,v)]
            qa=z+u*h
            qb=z+v*h
            a.face([(-b,d-.084,qa),(b,d-.084,qa),(b,d-.084,qb),(-b,d-.084,qb)],
                   ca,colors=[ca,ca,cb,cb])
            for s in (-1,1):
                a.face([(b*s,.018,qa),(b*s,d-.084,qa),(b*s,d-.084,qb),(b*s,.018,qb)],
                       cb,colors=[ca,ca,cb,cb])
        # A luminous surface under the hood replaces a dark lid when the
        # visitor bends down at the glass and looks up through the shoal.
        a.face([(-b,0,z+h-.009),(-b,d-.083,z+h-.009),(b,d-.083,z+h-.009),(b,0,z+h-.009)],
               '66cbd5' if style==0 else '5197bb')
        r=rng('silt',name)
        for j in range(round(41*w)):
            u=r.uniform(-b+.164,b-.18)
            v=r.uniform(.114,d-.106)
            k=r.uniform(z+.13,z+h-.087)
            f=r.uniform(.006,.018)
            a.face([(u-f,v,k),(u,v,k-f),(u+f,v,k),(u,v,k+f)],
                   '7cc9d5' if style else '64aac2')
        if style==0:
            a.box((0,d*.5,z+.055),(w-.014,d-.074,.139),('e6cf91',SAND))
            for i in range(7):
                for j in range(24):
                    u=r.uniform(-b+.15,b-.196)
                    v=r.uniform(.15,d-.238)
                    k=r.uniform(.038,.147)
                    f=r.choice(('546857','566269','8da4a3','9e9472','64564e'))
                    a.ell((u,v,z+.116),(k*1.44,.87*k,k*.758),(f,ROCK),0,.28,r)
            for u,v,f in ((-5.56,2.244,.898),(5.47,2.55,.989),(-3.38,2.73,.668),(.466,2.367,.605),
                          (3.347,2.61,.642),(-4.417,2.19,.518),(4.621,2.37,.498)):
                for j in range(4):
                    k=1-j*.133
                    a.ell((u+sin(j*2.73)*.373*k,v+.15*cos(j),z+.122+f*j*.252),
                          (f*k*.695,f*k*.419,f*k*.564),('5c716b',ROCK),1,.288,r)
            for j in range(58):
                u=r.uniform(-b+.237,b-.412)
                v=r.uniform(d-.397,d-.279)
                ribbon_grass(a,u,v,z+.073,r.uniform(.55,1.611),r)
            for j in range(42):
                u=r.uniform(-b+.411,b-.412)
                v=r.uniform(.28,1.533)
                ribbon_grass(a,u,v,z+.106,r.uniform(.238,.421),r)
            # White fan scallops, spiny urchins and sea stars on the sand.
            for j in range(41):
                u=r.uniform(-b+.237,b-.352)
                v=r.uniform(.313,2.081)
                if j%3==1:
                    a.ell((u,v,z+.178),(.08,.082,.066),PETROL)
                    for k in range(18):
                        t0=k*2.39996
                        a.rod((u,v,z+.148),(u+.119*cos(t0),v+.119*sin(t0),z+.272+.05*sin(2*t0)),
                              .008,'3a365d',4,.0008)
                elif j%3==2:
                    for x1,y1 in circle(5,j):
                        a.rod((u,v,z+.174),(u+x1*.176,v+y1*.176,z+.127),.045,'ec7038',6,.009)
                else:
                    for k in range(11):
                        theta=k*.181+.428
                        a.rod((u,v,z+.158),(u+.119*cos(theta),v+.119*sin(theta),z+.166),
                              .0041,ICE,5,.014)
        else:
            a.box((0,d*.5,z+.05),(w-.014,d-.067,.106),('205579',TILE))
            for i in range(5):
                v=d-.176
                u=(i-2)*w*.176
                for j in range(16):
                    size=.017+.012*cos(j*1.76)
                    a.loop((u+.056*sin(j*1.262+i),v,z+.144*j+.117),
                           size,.0036,'7bbad7',7,'y',3)
        # Old school brass handrail and toe kick.
        m.rod((-b-.146,-.437,.583),(b+.146,-.437,.583),.041,BRASSWARE,9)
        for u in steps(-b-.097,b+.097,1.653):
            m.post(u,-.438,0,.588,.032,PETROL)
            m.post(u,-.437,0,.041,.066,BRASSWARE)
        m.block((0,-.435,.279),(w+.231,.079,.557))
    t.fix('window-'+name,m,(0,0,LEVEL))
    t.fix('submerged-'+name,a,(0,0,LEVEL),layer='props',ao=0)


def eelgrass(t):
    display(t,'meadow',10.8,3.791,12.941,3.013,2.846,.428,
            ('073558','30baca'),0)
    m=Mesh()
    # Drawings have coloured forks for the tail and scale bars in centimetres.
    for i,(x,hue,text) in enumerate(((6.079,'6aafcc','マイワシ'),(10.8,'eb9b79','マダイ'),(15.524,'bfc46a','アマモ'))):
        with m.at((x,3.26,.749)):
            m.box((0,0,0),(1.864,.073,.409),TEAK)
            m.box((0,-.046,0),(1.813,.044,.363),FLAX)
            print_at(m,(.329,-.072,.053),.758,.192,text,PETROL,CREAM,'sign',mode='bare')
            for k in range(11):
                m.box((.049+.061*k,-.076,-.091),(.008,.007,.068 if k%5==0 else .033),TEAL)
            if i==2:
                for k in range(7):
                    m.beam((-.643+.053*k,-.066,-.127),(-.568+.056*k,-.081,.117+.043*sin(k)),
                           .017,.008,TEAL)
            else:
                m.ell((-.41,-.078,0),(.286,.023,.069+.045*i),hue,1)
                m.face([(-.638,-.083,0),(-.82,-.083,.106),(-.82,-.083,-.114)],TEAL)
                m.rod((-.243,-.103,.017),(-.243,-.106,.017),.026,PETROL,10)
        t.light((x,3.19,LEVEL+2.77),'64e7ec',113,.971)
    for x in (5.237,9.341,13.159):
        with m.at((x,-1.243,.006)):
            bench(m,0,0,0,2.441,False)
    t.fix('plates',m,(0,0,LEVEL))
    t.local('school',121,(8.138,2.219,LEVEL),-2.966,False,.896)


def microscope(m,p,a,hue):
    with m.at(p,a):
        m.box((0,0,.023),(.206,.31,.046),PETROL)
        m.box((0,.082,.15),(.068,.088,.257),hue)
        m.box((0,-.03,.139),(.216,.127,.026),PETROL)
        m.box((0,-.033,.154),(.149,.057,.007),('9ebfba',GLASS))
        m.rod((0,0,.067),(0,-.02,.122),.039,SILVER,8,.061)
        m.rod((0,-.023,.124),(0,-.026,.129),.035,('ffe3ab',LIGHT),11)
        m.beam((0,.083,.254),(0,-.042,.31),.055,.074,hue)
        for f in (-1,1):
            m.rod((0,-.041,.275),(f*.038,-.035,.205),.012,BRASSWARE,7)
            m.rod((f*.039,.086,.126),(f*.081,.086,.126),.051,PETROL,12)
            m.rod((f*.082,.086,.126),(f*.097,.086,.126),.022,SILVER,12)
            m.rod((f*.021,-.046,.287),(f*.035,-.121,.384),.019,IRON,8)
            m.ell((f*.035,-.121,.384),(.024,.022,.022),PETROL)
        m.post(0,-.036,.26,.046,.038,SILVER,9)


def lab(t):
    m=Mesh()
    for i,x in enumerate((-7.524,-12.372)):
        display(t,'jelly'+str(i),x,3.425,4.324,1.928,2.574,.511,
                ('092147','207792' if i==0 else '41518e'),1)
        t.light((x,3.074,LEVEL+2.826),'718ee8' if i else '6fcad8',133,.617)
    # Removable demonstration table with backlit slides, a field microscope,
    # lab book and a shell collection, kept away from the through route.
    r=rng('club observations',27)
    for j,x in enumerate((-5.878,-10.486)):
        table(m,(x,-1.018,0),3.04,.915,.806,TEAK)
        for f in (-1,1):
            microscope(m,(x+f*.758,-1.033,.812),pi-f*.183,COATED)
            with m.at((x+f*.176,-.998,.818),pi):
                m.box((0,0,0),(.269,.343,.023),('fff1d6',BRUSH))
                for i in range(7):
                    m.box((.042,.049-.017*i,.011),(.098,.001,.003),TEAL)
                m.loop((0,.121,.019),.034,.008,AZURE,16)
                stationery(m,(-.173,.028,.009),j,.173)
    table(m,(-16.263,4.99,0),1.489,3.341,.821,TEAK)
    for i in range(4):
        y=3.764+.782*i
        m.box((-16.25,y,.847),(1.063,.636,.041),COATED)
        for f in (-1,1):
            x=-16.25+f*.239
            for k in range(14):
                a=.114*k+.746
                m.rod((x,y-.128,.899),(x+.216*cos(a),y+.216*sin(a),.928+.011*sin(k*.282)),
                      .008,r.choice([CREAM,'e9ae8b','d3b48d']),5,.022)
            m.box((x,y+.173,.881),(.239,.098,.021),TEAL)
        m.box((-15.646,y,1.037),(.073,.628,.428),TEAK)
    for j in range(4):
        x=-5.175-j*2.264
        m.beam((x,5.931,3.221),(x,5.931,4.139),.048,.048,IRON)
        m.rod((x,5.931,3.22),(x,6.786,3.22),.061,MIZU,8)
        m.post(x,6.776,.044,3.214,.061,MIZU)
    for x in (-6.35,-9.1,-11.85,-14.6,-16.1):
        m.post(x,6.184,.064,1.548,.526,MIZU,12)
        for z in (.209,1.383,1.548):
            m.post(x,6.184,z,.081,.554,ICE,12)
        m.box((x,6.378,1.823),(.221,.227,.517),PETROL)
    t.fix('laboratory',m,(0,0,LEVEL))
    t.local('teacher',122,(-5.107,1.86,LEVEL),-2.29)
    t.light((-15.615,4.642,LEVEL+3.672),'ffdcaa',83,.38)


def classrooms(t):
    from aquatic import aquatic
    aquatic(t)
    eelgrass(t)
    lab(t)
    t.w.view('amamo','海の分校 · アマモ',island(10.774,1.171,LEVEL),island(10.77,5.411,LEVEL+1.613))
    t.w.view('kurage','海の分校 · くらげ',island(-9.459,1.077,LEVEL),island(-9.694,4.082,LEVEL+1.468))

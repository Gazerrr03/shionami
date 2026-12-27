"""The town shares one story between the school, library and observatory.

All sets use the local metre frame of the original building. Keep furniture
that people touch on the same grid as their seat, shelf, chalkboard or desk.
Long-span trim is visible from outside. Tabletop work has its own close LOD.
"""
from foyer import *
from arcades import bag
from residents import standing, outfit

PINE = ('ac734c',PLANK)
PAGE = 'fff0cc'
RUBBER = '31474b'
AQUA = '6bc2bc'
INKBLUE = '203b51'
CHALK = 'edf3d6'
MARMALADE = 'f2963e'
MINTGREEN = '256263'
POWDER = '8fc5cb'
OXBLOOD = 'ad4741'
SALT = ('e1e3d4',BRUSH)
STARS = ('c2ecfc',LIGHT)


class Interior:
    def __init__(self, world, site, code):
        self.w = world
        self.site = site
        self.code = code

    def pt(self, p):
        return rotpt(p, self.site['yaw'], self.site['center'])

    def attach(self, key, p, a=0., s=1., layer='furniture'):
        self.w.place(key,self.pt(p),self.site['yaw']+a,s,layer,self.site['id'])

    def fix(self, key, mesh, p=(0,0,0), a=0., layer='craft'):
        self.w.put('public/'+self.code+'/'+key,mesh,layer,self.site['id'],
                   'foyer',8,self.pt(p),self.site['yaw']+a)

    def light(self, p, hue, energy, size):
        self.w.light(self.pt(p),hue,energy,size)

    def local(self, role, identity, p, yaw, seated=False, scale=1.):
        state = 'seated' if seated else 'standing'
        key = f'person/{role}{identity}/{state}'
        rig = outfit(role, identity)
        if role=='school':rig.update(shirt='f2ecd7',lower=INDIGO,tie='a03838')
        if seated:rig.update(bag='none',hat='')
        self.w.add(key,standing(rig,state),'foyer',6)
        self.attach(key,p,yaw,scale,'people')


def poster_print(m, p, subject, edge=.39, a=0, flat=False):
    # Reuse the same woodblocks as the keepsakes and the station publicity.
    with m.at(p,a):
        print_at(m,(0,0,0),edge,edge*.46/.401,STORIES[subject][0],INDIGO,'ffedcd',
                 'brush',sub='風 待 町',mode='woodcut/'+subject,flat=flat)


def student_exhibition(m, p, a, subjects, size=1):
    with m.at(p,a):
        w = len(subjects)*.736*size
        m.box((0,.0,0),(w,.06,1.139*size),OAK)
        m.box((0,-.036,0),(w-.069,.021,1.074*size),('bf9564',DIRT))
        for f in (-1,1):
            m.box((0,-.053,f*.544*size),(w,.044,.037),RATTAN)
        for j,k in enumerate(subjects):
            x = size*.731*(j-.5*len(subjects)+.5)
            z = sin(1+4*j)*.029*size
            m.box((x,-.053,z),(.62*size,.012,.913*size),PAPER)
            poster_print(m,(x,-.061,z+.054*size),k,.563*size)
            for f in (-1,1):
                m.rod((x+f*.229*size,-.075,z+.386*size),(x+f*.229*size,-.047,z+.386*size),.019,(SEAL,AQUA,GOLD)[j%3])
            for i in range(2):
                m.box((x,-.061,z-(.343+i*.032)*size),((.358-i*.121)*size,.004,.009),INKBLUE)


def porcelaindial(m,p,R,frame=OAK,a=0):
    with m.at(p,a):
        m.rod((0,.016,0),(0,-.047,0),R,frame,48)
        m.rod((0,-.047,0),(0,-.056,0),R*.899,PAPER,48)
        for j in range(60):
            t=j*tau/60
            u,v=sin(t)*R,cos(t)*R
            k=.697 if j%5==0 else .811
            m.rod((u*k,-.063,v*k),(u*.86,-.063,v*.86),R*(.026 if j%5==0 else .009),NAVY,4)
        for n,(length,t) in enumerate(((.536,-.956),(.787,1.319),(.826,4.546))):
            m.rod((0,-.081,0),(sin(t)*length*R,-.081,cos(t)*length*R),R*(.042,.027,.012)[n],
                  RED if n==2 else INKBLUE,6)
        m.rod((0,-.062,0),(0,-.094,0),R*.05,BRASS)


def folded_bird(m,p,a,scale,c):
    with m.at(p,a):
        def f(*v):
            m.face([(x*scale,y*scale,z*scale) for x,y,z in v],c)
        for s in (-1,1):
            f((-.499,0,.337),(0,.24*s,.347),(.407,0,.288))
            f((-.38,0,.0),(-.499,0,.337),(0,.24*s,.347))
            f((-.38,0,.0),(.407,0,.288),(0,.24*s,.347))
            f((-.362,0,.301),(-.104,1.11*s,.544),(.298,0,.288))
        f((-.382,0,.089),(-.869,0,.84),(-.171,0,.324))
        f((-.869,0,.84),(-1.059,0,.608),(-.732,0,.667))
        f((.119,0,.247),(.991,0,.642),(.287,0,.058))


def stationery(m, p, n, a=0):
    with m.at(p,a):
        color = [SEAL,'80b483','ebbb45',PANEL][n%4]
        m.box((0,.023,.019),(.074,.223,.038),(color,BRUSH))
        m.box((0,.023,.034),(.077,.225,.014),shade(color,1.12))
        m.box((.018,.025,.043),(.008,.215,.005),BRASS)
        m.box((.018,-.058,.047),(.011,.028,.006),CREAM)
        for i in range(1+n%3):
            u=.068+.019*i
            m.rod((u,-.08,.005),(u+.007,.088,.005),.005,[MARMALADE,TEAL,SEAL][i],5)
            m.rod((u,-.097,.005),(u,-.08,.005),.0006,CREAM,6,.005)


def goose_lamp(m,x,y,z,size=1):
    with m.at((x,y,z)):
        m.post(0,0,-.785,.79,.016,IRON,6)
        m.post(0,0,-.884,.163,.107,BRASS,10,.055)
        m.post(0,0,-1.054,.234,.446*size,MINTGREEN,21,.137)
        m.loop((0,0,-1.054),.446*size,.016,BRASS,24)
        m.post(0,0,-1.064,.013,.409*size,MILK,23)
        m.ell((0,0,-1.049),(.165,.165,.115),MILK,2)


def pelmet(m,x,y,z,w,hue=OAK):
    """A tasseled bamboo shade with a draw cord, viewed from inside."""
    m.box((x,y,z),(w,.126,.142),hue)
    m.rod((x-w*.521,y,z-.106),(x+w*.521,y,z-.106),.047,RATTAN)
    for i in range(13):
        m.box((x,y,z-.172-i*.036),(w-.069,.028,.029),BAMBOO if i%3 else RATTAN)
    for i in (-1,1):
        m.rod((x+w*.34*i,y+.023,z-.099),(x+w*.34*i,y+.023,z-.632),.006,CEDAR,4)
    m.rod((x+w*.478,y+.029,z-.106),(x+w*.478,y+.029,z-1.031),.005,PAGE,4)
    m.post(x+w*.478,y+.029,z-1.072,.053,.022,GOLD)


def decorate_board(m, cx, z, width, kind):
    # A sequence of lessons on how to read the bay. Drawn with round chalk.
    def mark(points, hue=CHALK, r=.006):
        m.line([(x,0,y) for x,y in points],r,hue,5)

    with m.at((cx,8.568,z+1.55)):
        for f in (-1,1):
            m.box((0,.009,.718*f),(width+.094,.082,.042),SILVER)
        text = ('五月の潮汐','春の星座','港の写生','光の反射')[kind]
        print_at(m,(-1.71,0,.394),1.32,.249,text,CHALK,TEAL,'brush',mode='bare')
        mark([(-2.379,.233),(-1.032,.231)],'f0c877')
        if kind==0:
            for q in range(4):
                mark([(-2.284,-.477+q*.127),(-.913,-.477+q*.127)],'87b4a8',.0032)
            mark([(-2.292,-.515),(-2.292,.102)])
            mark([(-2.29+x*.036,-.241+.17*sin(x*.31)) for x in range(39)],'ffd676',.009)
            for i,txt in enumerate(('満潮','干潮')):
                print_at(m,(-1.987+i*.647,0,.088),.361,.138,txt,CHALK,TEAL,'brush',mode='bare')
            for j in range(4):
                x=-.408+j*.483
                m.loop((x,-.012,.266),.13,.008,CHALK,26,'y')
                for k in range(9):
                    t=-1+k*.25
                    u=.118*sqrt(1-t*t)
                    mark([(x+u*(-1+.48*j),.266+t*.116),(x+u,.266+t*.116)],'f2de84',.012)
            mark([(-.419+x*.041,-.269+.121*cos(x*.159)) for x in range(39)],POWDER,.007)
        elif kind==1:
            mark([(-2.334,-.276),(-1.992,-.299),(-1.67,-.214),(-1.343,-.073),
                  (-.996,-.062),(-.988,-.479),(-1.33,-.394),(-1.343,-.073)])
            for x,y in ((-.472,-.426),(-.011,.238),(.611,.012),(.879,.483),(1.269,.199)):
                m.rod((x,.002,y),(x,-.01,y),.044,'ffe38b',6)
            mark([(-.472,-.426),(-.011,.238),(.611,.012),(.879,.483),(1.269,.199)],POWDER)
        elif kind==2:
            mark([(-2.379,-.266),(-2.216,-.415),(-1.471,-.415),(-1.362,-.266),(-2.379,-.266)])
            mark([(-1.95,-.249),(-1.95,.181),(-1.633,-.171),(-1.956,-.175)])
            mark([(-1.137,-.293),(-.857,-.28),(-.593,.383),(.344,.361),(.763,-.294),(1.29,-.294)])
            for i in range(18):
                mark([(-.585+.051*i,.37),(-.585+.051*i,.345+.015*(i%3))],GOLD)
        else:
            mark([(-2.22,-.34),(-.38,-.32),(.58,.493)],'ffe089',.014)
            mark([(-.38,-.32),(-1.375,.433)],'ffb0a4',.013)
            for j in range(6):
                mark([(-.38,-.317+.135*j),(-.38,-.256+.135*j)],POWDER)
            mark([(-1.279,-.39),(.427,-.39)],CHALK,.029)
        # Two magnets hold the worksheet by the date.
        m.box((2.364,-.014,.121),(.378,.018,.626),PAPER)
        for j in range(10):
            m.box((2.363,-.025,.287-j*.039),(.313-.04*(j%3),.003,.008),PANEL)
        for f in (-1,1):
            m.rod((2.364+.132*f,-.04,.376),(2.364+.132*f,-.061,.376),.035,
                  RED if f==1 else GOLD)
        m.box((1.563,-.118,-.634),(.21,.112,.051),PANEL)
        m.box((1.563,-.118,-.601),(.199,.108,.031),MARMALADE)
        # Vintage classroom speakers and timepiece.
        porcelaindial(m,(0,.105,1.202),.311)
        for f in (-1,1):
            m.box((f*2.384,.018,1.204),(.553,.29,.419),PINE)
            for i in range(7):
                m.box((f*2.384,-.134,1.062+i*.043),(.459,.022,.022),RUBBER)
        for s in (-1,1):
            m.rod((s*.753,-.223,1.886),(s*.753,-.444,1.417),.017,SILVER)
        m.box((0,-.474,1.379),(2.822,.256,.108),PANEL)
        m.box((0,-.471,1.317),(2.713,.236,.024),MILK)


def study_group(kit, high):
    x,W,n=(2.71,42.633,4) if high else (-.452,39.348,3)
    h=3.731
    cx=W*.154
    side=W*.258-.082
    themes=list(STORIES)
    # Four subject bays per floor. Shared desk and seat accessories.
    for k in range(6):
        key='school/pencil-case'+str(k)
        if kit.w.has(key):continue
        m=Mesh()
        if k<3:
            stationery(m,(-.191,-.034,.756),k,k*.077)
            if k==1:folded_bird(m,(-.155,.149,.756),.158,.074,OXBLOOD)
        else:
            m.box((.063,0,.782),(.196,.266,.006),CREAM)
            for j in range(6):
                m.box((.051,-.105+j*.028,.788),(.117-.009*(j%4),.002,.003),PANEL)
            if k==5:
                folded_bird(m,(.224,.068,.759),-.583,.061,'69bcbd')
            else:
                with m.at((.397,-.04,.299),pi/2):bag(m,k)
        kit.w.add(key,m,'foyer',6)
    for floor in range(n):
        z=.129+h*floor
        rng1=rng(kit.code,'school',floor)
        decor=Mesh()
        # Hide the back of the masonry clock housing behind real bulletin boards.
        if floor:
            decor.box((0,.728,1.627),(5.222,.201,2.942),PINE)
            student_exhibition(decor,(0,.848,1.61),pi,
                               [themes[(floor*3+k)%12] for k in range(6)],1.083)
            with decor.at((0,.849,2.738),pi):
                print_at(decor,(0,-.013,0),2.933,.348,'海 辺 の 文 化 祭',PAPER,MINTGREEN,
                         'brush',mode='bare')
        for s in (-1,1):
            for j in range(2):
                c=s*(cx+j*W*.215)
                kind=(floor+j+(2 if s<0 else 0))%4
                decorate_board(decor,c+s*.69,0,W*.15,kind)
                # Set the ledge, floor skirting, slatted ceiling and the pinned gallery.
                for yy in (2.462,5.253):
                    decor.box((c,yy,3.426),(W*.196,.113,.162),PINE)
                    for f in (-1,1):
                        decor.box((c+f*2.207,yy+.351,3.294),(2.263,.319,.23),'f2f5ed')
                        decor.box((c+f*2.207,yy+.351,3.163),(2.171,.267,.042),MILK)
                for k in range(5):
                    decor.box((c+(k-2)*1.41,4.706,3.465),(.042,7.682,.174),SALT)
                for k in range(3):
                    for i in range(4):
                        decor.box((c+(i-1.5)*1.763,3.23+k*2.171,3.509),
                                  (1.738,2.146,.049),('efe9da',LIME))
                decor.box((c,8.789,3.153),(W*.204,.213,.562),('f1e6d1',LIME))
                decor.box((c,8.624,3.307),(W*.204,.128,.11),PINE)
                decor.box((c+s*.69,8.572,.079),(W*.198-1.38,.13,.142),PINE)
                panel=side+j*W*.215
                wall=(s*panel,4.777,0)
                with decor.at(wall,-s*pi/2):
                    decor.box((0,.083,3.359),(7.731,.176,.652),('f1e6d1',LIME))
                    decor.box((0,-.071,3.292),(7.956,.152,.113),PINE)
                    decor.box((0,-.028,1.502),(7.47,.058,1.943),('69847c',BOARD))
                    for f in (-1,1):
                        decor.box((0,-.09,1.523+f*.973),(7.472,.099,.084),PINE)
                    student_exhibition(decor,(-.461,-.079,1.576),0,
                                       [themes[(kind*4+k)%12] for k in range(6)],1.24)
                    for k in range(9):
                        xx= -2.928+k*.636
                        decor.box((xx,-.16,.608),(.089,.133,.054),BRASS)
                    decor.box((.036,-.156,.074),(7.261,.107,.123),PINE)
                    with decor.at((2.942,-.098,1.672)):
                        # A hanging calendar with a tear-off week.
                        decor.box((0,0,0),(.742,.039,1.117),PAGE)
                        print_at(decor,(0,-.023,.343),.678,.341,'五月',INDIGO,PAGE,'brush',mode='bare')
                        for i in range(31):
                            decor.box((i%7*.09-.263,-.024,.063-(i//7)*.125),(.051,.007,.053),
                                      SEAL if i%7==0 else TEAL)
                for k in range(2):
                    u=c+(-1 if k==0 else 1)*1.817
                    pelmet(decor,u,.818,3.181,3.472,PINE)
                for row in range(4):
                    for col in range(5):
                        p=(x+c+(col-2)*1.149,2.174+row*1.359,z)
                        if rng1.random()>.328:
                            k=rng1.randrange(6)
                            kit.attach('school/pencil-case'+str(k),p,s=1. if high else .921)
                vase(decor,(c+.49,7.482,.991),MINTGREEN,rng1)
                books(decor,c-.558,7.529,.991,.292,3,rng1)
                for k in range(2):
                    decor.box((c-.053,7.341,.993+k*.014),(.343,.245,.014),
                              CREAM if k else '95bdc8')
        kit.fix('floor'+str(floor),decor,(x,0,z))
    z=.129+(n-1)*h
    if high:
        kit.local('teacher',101,(x+cx-.65,7.993,z),-.056)
        kit.local('school',102,(x+cx+1.149,2.174+1.359-.677,z+.449),pi,True,.977)
        kit.local('school',103,(x+cx,2.174+2*1.359-.677,z+.449),pi,True,.94)
    else:
        kit.local('teacher',104,(x+cx+.655,7.996,z),.198)
        kit.local('reader',105,(x-cx,2.174+1.359-.627,.129+.414),pi,True,.941)



def marginalia(m, i):
    """The book itself and desk lamp belong to the reading-table kit."""
    for s in (-1,1):
        with m.at((.47*s,.18,.776),pi):
            for j in range(9):
                m.box((-.077+.017*j,0,.001),(.003,.08+.029*((i*23+j)%5),.002),
                      TEAL if j else SEAL)
            m.box((.088,.022,.003),(.004,.203,.002),GOLD)
            if (s+i)%2:
                m.box((.078,.114,.002),(.024,.146,.003),MARMALADE)
                m.box((.078,.164,.004),(.02,.009,.003),SEAL)
    # Velvet lamp base with switch, cord and light under the shade.
    m.post(0,0,.721,.053,.147,RUBBER,18,.094)
    m.post(0,0,.77,.021,.092,BRASS,20,.052)
    m.loop((0,0,.734),.137,.009,BRASS,22)
    m.line([(0,.033,.732),(-.093,.157,.729),(-.167,.319,.725),(-.156,.488,.725),
            (-.156,.502,.691),(-.152,.502,.534)],.005,IRON,5)
    m.post(.127,0,.732,.039,.008,BRASS)
    m.post(0,0,1.166,.017,.189,MILK,14)
    m.loop((0,0,1.169),.213,.008,BRASS,16)
    m.post(.156,0,.934,.231,.003,BRASS,4)
    m.ell((.156,0,.93),(.011,.011,.019),GILT)
    s=1 if i%2 else -1
    with m.at((s*1.192,-.196,.724),.017*i):
        if i<3:
            for j in range(i+2):
                with m.at((0,0,.035*j),.111*sin(i+j)):
                    m.box((0,0,.017),(.249,.301,.034),(SEAL,TEAL,POWDER,INKBLUE)[j%4])
                    m.box((-.004,-.004,.017),(.231,.306,.026),PAGE)
            poster_print(m,(0,0,(i+2)*.035+.002),('cat','beacon','boat')[i],.226,pi,True)
        elif i==3:
            m.post(0,0,0,.243,.067,'93bcbc',16,.076)
            m.post(0,0,.243,.072,.045,BRASS,15)
            for j in range(4):
                m.loop((0,0,.043+j*.042),.076,.006,PAPER,18)
        else:vase(m,(0,0,0),PAPER,rng('marginalia',i))
    if i%2:stationery(m,(-.374*s,-.203,.725),i,.43*i)
    else:
        for j in (-1,1):
            m.loop((.357*s+.033*j,-.223,.732),.03,.003,BRASS,16)
            m.rod((.357*s+.059*j,-.223,.732),(.321*s+.059*j,-.143,.732),.003,IRON,4)
        m.rod((.353*s,-.22,.732),(.363*s,-.22,.732),.004,BRASS,4)
    if i in (2,4):folded_bird(m,(.884,.079,.731),.311,.084,MARMALADE)


def customs(kit):
    # Trusses at the bays of the old bonded warehouse. Small enamel plates
    # depend on where the bookcase actually is, not the viewer's position.
    for i in range(5):
        k=Mesh()
        marginalia(k,i)
        kit.w.add(f'stacks/desk{i}',k,'foyer',4)
    names=('文学','自然科学','郷土資料','美術','歴史')
    for floor in range(2):
        z=.128+4.988*floor
        m=Mesh()
        r=rng('archive',floor)
        for s in (-1,1):
            for j in range(4):
                for i in range(2):
                    p=(1.8+s*(5.971+j*3.66),-2.887+i*3.059,z)
                    kit.attach('stacks/desk'+str((j+2*i+2*floor+(s==1))%5),p)
            for i in range(5):
                x=1.8+s*(6.126+i*2.946)
                for f in (-1,1):
                    m.box((x+f*.307,5.73,2.452),(.029,.034,.631),BRASS)
                m.box((x,5.721,2.678),(1.605,.144,.408),INKBLUE)
                print_at(m,(x,5.643,2.678),1.531,.334,names[(i+2*floor+(s==1))%5],PAPER,
                         MINTGREEN,'sign',mode='rule')
                goose_lamp(m,x,7.308,4.736,.83)
            for i in range(4):
                x=1.8+s*(i+1)*4.602
                pelmet(m,x,-4.255,4.096,3.451)
                m.box((x,-4.194,1.401),(3.822,.496,.075),OAK)
                vase(m,(x+.86,-4.106,1.44),r.choice((INKBLUE,PAPER,POWDER)),r)
                books(m,x-1.144,-4.152,1.44,.613,9,r)
            with m.at((1.8+20.314*s,0,0),-pi*.5*s):
                # Paneled sides and the events board above the periphery.
                m.box((0.,.126,.595),(8.331,.335,1.117),PINE)
                m.box((0.,-.086,1.231),(8.421,.428,.157),OAK)
                for i in range(8):
                    m.box((-3.391+.955*i,-.055,.594),(.848,.043,.826),OAK)
                    m.box((-3.391+.955*i,-.076,.594),(.769,.027,.743),PINE)
        if floor:
            # The back of the central clock bay holds a reading-club notice.
            student_exhibition(m,(1.8,-4.208,1.927),pi,['nightsky','boat','cat','goldfish','beacon'],1.639)
            porcelaindial(m,(1.8,-4.14,3.547),.428,MINTGREEN,pi)
        for j in range(9):
            x=1.8+(j-4)*4.602
            m.box((x,5.257,4.731),(.276,19.582,.186),OAK)
            for y in (-1.621,3.552):
                m.box((x,y,4.61),(.531,.476,.174),BRASS)
                goose_lamp(m,x,y,4.617)
                if y<0 and j%2==0:kit.light((x,y,z+3.117),'ffdc9d',109,.735)
        for y in (-3.736,1.851,5.032,10.825):
            m.box((1.8,y,4.777),(41.21,.182,.286),PINE)
        for i in range(8):
            x=1.8+(i-3.5)*4.602
            for s in (-1,1):
                m.beam((x+s*2.301,-4.218,3.271),(x+s*.743,-4.218,4.69),.124,.136,OAK)
                m.box((x+s*2.301,-4.168,2.549),(.146,.211,4.293),PINE)
        kit.fix('vault'+str(floor),m,(0,0,z))
    # These chairs are included in the existing table geometry.
    for i,(s,j,row,seat,k) in enumerate(((1,3,0,1,1),(-1,1,0,1,1),(-1,3,1,-1,1),(-1,2,1,1,0),(1,0,0,-1,0))):
        p=(1.8+s*(5.971+j*3.66)+seat*2.87*.29,-2.887+row*3.059+.749,.128+4.988*k+.463)
        kit.local('daily',106+i,p,.036*sin(i),True,.955+i*.011)


def star_canopy(m, r):
    # An inverted lacquered disc painted with the routes of the constellations.
    space=('112646',BRUSH)
    m.post(0,0,3.779,.171,5.984,space,72)
    for i in range(1,6):
        m.loop((0,0,3.778),1.115*i,.009,'356678',64)
    for i in range(24):
        t=i*tau/24
        m.rod((.4*cos(t),.4*sin(t),3.773),(5.63*cos(t),5.63*sin(t),3.773),.006,'437697',5)
        u,v=5.77*cos(t),5.77*sin(t)
        m.rod((u,v,3.736),(u,v,3.76),.067 if i%2==0 else .029,AMBER,6)
    for i in range(180):
        t=r.random()*tau
        radius=r.random()**.5*5.625
        x,y=radius*cos(t),radius*sin(t)
        size=r.uniform(.009,.03)
        m.post(x,y,3.747,.04,size,STARS,5)
    for r1 in (5.664,5.962):
        m.loop((0,0,3.77),r1,.047,BRASS,72)
    # A small model of the orbital station suspended overhead.
    for f in (-1,1):
        m.rod((f*.516,0,3.769),(f*.516,0,2.913),.006,BRASS,4)
        m.box((f*.779,0,2.893),(1.094,.511,.059),INKBLUE)
        for i in range(5):
            for j in (-1,1):
                m.box((f*(.336+i*.211),j*.127,2.871),(.191,.234,.044),'5897b0')
        m.rod((0,0,2.903),(f*1.356,0,2.903),.038,BRASS,6)
    m.rod((0,-.39,2.905),(0,.39,2.905),.195,SILVER,15)
    m.rod((0,-.449,2.905),(0,-.225,2.905),.204,PAPER,15)
    m.rod((0,-.456,2.905),(0,-.411,2.905),.152,INKBLUE,15)
    m.rod((0,-.462,2.905),(0,-.456,2.905),.106,POWDER,15)
    m.rod((0,.385,2.905),(0,.565,2.905),.162,BRASS,15,.272)


def star_atlas(kit):
    m=Mesh()
    star_canopy(m,rng('星空'))
    kit.w.add('planetarium/ceiling',m,'foyer',5)
    m=Mesh()
    for k in range(6):
        a=k*2.44
        radius=.633+k*.347
        with m.at((sin(a)*radius,cos(a)*radius,0),-a):
            if k==5:
                m.loop((0,0,1.173),.31,.023,'ca9273',33)
                m.loop((0,0,1.173),.352,.009,'d9c9a0',33)
            if k==2:
                m.ell((-.097,0,1.195),(.032,.072,.081),'759359',1)
                m.ell((.061,-.096,1.189),(.04,.05,.075),'b3c783',1)
                m.loop((0,0,1.193),.253,.006,BRASS,21)
                m.ell((.221,-.12,1.193),(.026,)*3,CREAM,1)
            if k==4:
                for u in (-1,0,1):
                    m.loop((0,0,1.173+u*.056),.167-.012*abs(u),.019,
                           ('c38765','efc49b','a26552')[u+1],24)
                m.ell((0,-.167,1.143),(.05,.017,.029),'b2644a',1)
    for d in range(60):
        a=d*tau/60
        with m.at((0,0,0),a):
            m.box((0,-2.675,.671),(.044,.041,.126 if d%5==0 else .064),BRASS)
            if d%10==0:
                m.box((0,-2.711,.345),(1.048,.081,.376),OAK)
                print_at(m,(0,-2.754,.345),1.002,.337,'太 陽 系',PAPER,INDIGO,'sign',
                         sub='S O L A R   S Y S T E M')
            if d%5==0:
                m.box((.69,-2.621,.319),(.04,.116,.629),MINTGREEN)
    for rad,h,col in ((2.69,.217,BRASS),(2.689,.547,AMBER),(2.706,.598,BRASS),
                      (2.688,.712,MILK),(2.621,.036,SILVER)):
        m.loop((0,0,h),rad,.014,col,72)
    kit.w.add('planetarium/instrument',m,'foyer',6)
    # The panels are hung between the two bays to keep the long staircase clear.
    for k in range(2):
        z=.123+k*4.096
        m=Mesh()
        for s in (-1,1):
            x=-1.926+s*8.511
            kit.attach('planetarium/ceiling',(x,3.62,z),layer='craft')
            kit.attach('planetarium/instrument',(x,3.62,z),layer='craft')
            kit.light((x,3.62,z+1.536),'ffd271',178,.737)
            with m.at((x+s*6.226,3.62,.051),-s*pi/2):
                m.box((0,0,1.873),(9.394,.352,3.621),('163760',BRUSH),False)
                for j in range(-3,4):
                    x1=j*1.308
                    m.rod((x1,-.226,1.95),(x1,-.171,1.95),.55,INKBLUE,40)
                    m.rod((x1,-.244,1.95),(x1,-.234,1.95),.419,CREAM,40)
                    # Seven stations in the lunar cycle.
                    for u in range(-16,16):
                        a=u/16
                        b=(u+1)/16
                        def limb(v):return sqrt(max(0,1-v*v))
                        def terminator(v):return -.422*limb(v)*cos(abs(j)*pi/3)*(1 if j<0 else -1)
                        def pt(u,v):return (x1+u,-.252,1.95+.419*v)
                        f=1 if j<0 else -1
                        m.face([pt(terminator(a),a),pt(f*.422*limb(a),a),
                                pt(f*.422*limb(b),b),pt(terminator(b),b)],'28405c')
                    m.loop((x1,-.245,1.951),.53,.011,GILT,36,'y')
                    m.box((x1,-.183,1.211),(.837,.128,.023),AMBER)
                print_at(m,(0,-.188,3.196),4.313,.578,'月 の 満 ち 欠 け',PAPER,'163760',
                         'sign',sub='M O O N    ·    P H A S E S',mode='bare')
                for h in (.647,2.678,3.546):
                    m.box((0,-.2,h),(9.51,.062,.046),BRASS)
            for i in range(3):
                x1=x+(i-1)*3.196
                pelmet(m,x1,-3.056,3.451,3.091,INKBLUE)
        kit.fix('sky'+str(k),m,(0,0,z))
    kit.local('artist',111,(7.363,7.196,4.222),-.196)
    kit.local('traveller',112,(9.142,6.737,4.222),-.685)
    kit.local('teacher',113,(-6.763,4.72,.123),-1.432)
    kit.local('reader',114,(-14.139,3.061,.123),1.711)



def display_alcove(m, p, sign, angle=0):
    """A scroll, a speckled floor vase and one spring branch."""
    with m.at(p,angle):
        m.box((0,.199,1.722),(3.821,.117,3.498),('e9d0a0',LIME),False)
        m.box((0,-.168,.112),(3.964,.791,.212),OAK,False)
        m.box((0,-.208,.241),(4,.876,.071),PINE)
        m.box((0,-.163,2.968),(4.027,.779,.34),PINE)
        for s in (-1,1):
            m.box((1.853*s,-.157,1.521),(.106,.684,3.014),OAK,False)
            m.box((1.706*s,-.21,3.224),(.108,.641,.212),BRASS)
        for i in range(27):
            m.box((-1.702+i*.131,-.573,2.967),(.039,.046,.283),BLACKWOOD)
        m.box((-.389,.108,1.711),(.989,.067,2.025),('607970',BRUSH))
        m.box((-.389,.072,1.711),(.841,.028,1.629),('f6e5bd',BRUSH))
        print_at(m,(-.401,.052,1.721),.432,1.371,sign,INKBLUE,'f6e5bd','brush',
                 vert=True,mode='bare')
        m.box((-.693,.043,1.053),(.117,.021,.121),SEAL)
        for s in (-1,1):
            m.rod((-.97,.069,1.711+s*1.012),(.193,.069,1.711+s*1.012),.021,BLACKWOOD)
        with m.at((.943,-.22,.279)):
            for z,h,r,r2,c in [(0,.11,.129,.198,TEAL),(.11,.188,.198,.208,MINTGREEN),
                              (.298,.189,.208,.091,TEAL),(.485,.18,.091,.081,AQUA),
                              (.665,.02,.081,.094,BRASS)]:
                m.post(0,0,z,h,r,c,16,r2)
            r=rng('ume')
            for i in range(4):
                x2=r.uniform(-.943,.569)
                h=r.uniform(1.1,1.944)
                m.line([(0,0,.595),(x2*.39,0,1.002),(x2*.77,-.04,h-.336),(x2,-.16,h)],
                       .016,OAK,6)
                for j in range(7):
                    x=x2*(.68+j*.052)
                    y=-.061-j*.016
                    z=h-.493+j*.071
                    p=(x+r.uniform(-.11,.116),y+r.uniform(-.067,.067),z+.07)
                    m.rod((x,y,z),p,.006,OAK,4)
                    for f in range(5):
                        m.ell(vadd(p,(.026*cos(tau*f/5),-.02,.022*sin(tau*f/5))),
                              (.029,.016,.029),('ffcfce',CREAM,'e27f94')[i%3],0)
                    m.ell(vadd(p,(0,-.031,0)),(.012,.014,.011),GOLD,0)
        for i in range(3):
            m.ell((-1.265,-.198,.309+i*.09),(.242-.044*i,.139,.077),'75716b',1)


def tearoom(kit):
    m=Mesh()
    display_alcove(m,(1.19,11.855,.121),'一期一会')
    display_alcove(m,(-10.137,11.855,.121),'花鳥風月')
    # The ranma and the woven shades subdivide the high exterior windows.
    for s in (-1,1):
        x=-4.068+s*10.004
        with m.at((x,7.11,.123),-s*pi/2):
            for i in (-1,0,1):
                xx=i*3.412
                pelmet(m,xx,-.01,3.217,3.265)
                m.box((xx,0,.426),(3.413,.158,.143),OAK)
                for f in (-1,1):
                    m.post(xx+f*1.658,-.056,0,3.769,.091,OAK,8)
                    m.box((xx+f*1.121,-.064,1.618),(.034,.061,2.446),PINE)
                for j in range(7):
                    m.box((xx+(j-3)*.43,-.106,3.406),(.089,.094,.632),PINE)
        for j in range(2):
            xx=-4.068+s*(4.095+4.09*j)
            pelmet(m,xx,2.206,3.383,3.882)
            m.box((xx,2.22,.551),(4.125,.156,.118),OAK)
            for d in (-1,1):
                m.box((xx+1.962*d,2.229,1.997),(.131,.213,3.776),BLACKWOOD)
    for i in range(9):
        x=-13.61+i*2.381
        m.box((x,7.137,3.592),(.183,10.178,.352),OAK)
    for j in range(15):
        y=2.588+.631*j
        m.box((-4.068,y,3.648),(20.36,.068,.131),PINE)
    for i in range(36):
        m.box((-13.844+i*.556,7.137,3.734),(.539,10.275,.107),('ac7c4c',BOARD))
    for x in (-11.321,-7.786,-.134,3.721):
        for y in (4.337,8.192):
            p=x,y,3.687
            m.post(x,y,2.67,1.017,.013,IRON,6)
            lantern(m,(x,y,2.514),.245,('ffdc9a',LIGHT))
            kit.light((x,y,2.377),'ffbc7c',62,.493)
            # The cushions have woven edges and a central tuft.
            for s in (-1,1):
                v=y+.981*s
                for j in (-1,1):
                    m.box((x+j*.253,v,.231),(.017,.607,.006),'e7b177')
                m.ell((x,v,.23),(.071,.056,.009),SEAL,1)
    for j in range(10):
        x=-13.458+2.069*j
        m.box((x,7.151,.123),(.022,10.017,.003),'37554a')
    for y in (2.975,6.24,9.385):
        m.box((-4.068,y,.123),(20.31,.021,.003),'384c33')
    kit.fix('tokonoma',m)
    kit.local('market',115,(-6.26,9.586,.122),-.522)


def fresh_catch(kit):
    # Price cards need to read correctly from both sides of an open stall.
    m=Mesh()
    for i,xx in enumerate((-15.685,-10.735,-6.36,-1.907,2.396,6.696,11.154,15.92)):
        label=('鮮魚','刺身','海鮮丼','しらす','干物','寿司','牡蠣','天ぷら')[i]
        color=(RED,INDIGO,TEAL)[i%3]
        with m.at((xx,-6.688,.04),.04):
            with m.at((.388,.006,2.565),pi):
                print_at(m,(0,0,0),.743,2.261,label,CREAM,color,'brush',vert=True)
    colors=(TEAL,NAVY,RED)
    for X in (-9.,9.):
        for side in (-1,1):
            for k in range(3):
                x=X+3.097*side
                y=-3.76+4.77*k
                for i in range(3):
                    u=x+(i-1)*.746
                    m.box((u,y-.572,1.48),(.389,.027,.189),PINE)
                    with m.at((u,y-.555,1.48),pi):
                        print_at(m,(0,0,0),.367,.173,('朝どれ','一皿 500','特 売')[i],RED,CREAM,'heavy')
                for a in [(.0,.0),(pi,.0),(-pi*.5,-.55),(.5*pi,-.55)]:
                    with m.at((x,y,0),a[0]):
                        v=-.777+a[1]
                        m.box((0,v,.654),(.691,.029,.256),('f8e8bc',BOARD))
                        print_at(m,(0,v-.017,.654),.663,.221,'風 待 漁 協',colors[k],CREAM,'brush')
                for j in range(3):
                    for i in range(2):
                        color=('e9b04f','6298a8','ed815d')[(j+k)%3]
                        with m.at((x+(j-1)*.788,y-.273+.576*i,.076)):
                            for u in range(2):
                                h=.138+.261*u
                                m.box((0,0,h),(.743,.553,.245),color)
                                for f in (-1,1):
                                    m.box((0,f*.276,h),(.292,.013,.063),'435272')
                                    m.box((f*.369,0,h),(.013,.286,.061),'465065')
                                m.box((0,0,h+.119),(.758,.568,.033),shade(color,.866))
                # Hang the species flags and a shaded lamp above the aisle.
                if k==2 or side<0:
                    for j in (-1,1):m.post(x+j*.822,y+.614,2.44,2.87,.021,BLACKWOOD)
                    m.box((x,y+.613,2.754),(2.166,.055,.559),('224d6c',BRUSH))
                    print_at(m,(x,y+.582,2.759),2.122,.5,('本 日 水 揚 げ','港 の 干 物','朝 市')[k],
                             PAPER,colors[k],'brush',mode='rule')
                m.post(x,y,4.507,1.162,.015,IRON,6)
                goose_lamp(m,x,y,4.537)
    kit.fix('stall',m)


def nursery(kit):
    m=Mesh()
    items=('cat','bough','goldfish','railcar','orange','roof')
    for i in range(5):
        x=-15.826+i*6.493
        with m.at((x,7.36,.127)):
            # Coincides with the existing tables and low shelf at the back.
            for k in range(4):
                a=k*.706
                c=('dfe287','f1aa57','dd7366','6bb5a5','74abcc')[k%5]
                m.box((-1.073+a,1.911,.063),(.677,.687,.126),c,False)
                for v in range(2):
                    for j in range(2):
                        ox=(-1 if j==0 else 1)*.138
                        oy=(-1 if v==0 else 1)*.127
                        m.post(-1.073+a+ox,1.911+oy,.124,.052,.071,c,10)
            for j in range(6):
                for s in (-1,1):
                    xx=-1.86+j*.71
                    c=(RED,TEAL,AQUA,PAPER,GOLD)[(j+i)%5]
                    m.box((xx,.996*s,.156),(.398,.371,.281),c,False)
                    m.post(xx,.996*s,.287,.05,.212,shade(c,1.11),10)
            for k in range(3):
                u=k-1
                m.post(u,0,2.315,1.435,.006,BRASS,4)
                folded_bird(m,(u,0,2.288),i+k,.174,(TEAL,RED,GOLD)[k])
        for f in (-1,1):m.post(x+f*2.118,12.829,.12,3.747,.044,PINE)
        m.box((x,12.826,2.893),(4.315,.074,.063),OAK)
        student_exhibition(m,(x,12.804,1.898),0,[items[(j+i)%6] for j in range(5)],1.21)
        for k in range(4):m.box((x-1.36+.911*k,12.778,2.797),(.677,.054,.162),SPINES[(k+i)%6])
    kit.fix('nursery',m)
    kit.local('care',116,(-.267,5.779,.122),-.939)


def reception(t):
    m=Mesh()
    for side in (-1,1):
        for j,caption in enumerate((('受 付','会 計') if side==-1 else ('小児科','薬 局'))):
            x=-3.418+side*(6.079+6.711*j)
            with m.at((x,8.153,.124)):
                m.box((0,-.384,.449),(4.799,.137,.876),PINE)
                m.box((0,-.469,.589),(4.819,.075,.656),('84a999',BRUSH))
                for i in (-1,1):
                    m.box((0,-.507,.579+i*.311),(4.801,.04,.04),OAK)
                for i in range(25):
                    xx=-2.26+i*.188
                    m.box((xx,-.472,.598),(.073,.058,.67),RATTAN)
                m.box((0,-.537,.981),(4.882,.061,.091),('a7d5c1',METAL))
                m.box((0,-.397,1.066),(4.904,.319,.031),('a56a45',BOARD))
                # Number panel, queue lantern and service curtain.
                m.box((0,-.49,2.636),(4.393,.184,.491),('468973',METAL))
                print_at(m,(0,-.588,2.635),2.374,.402,caption,PAPER,MINTGREEN,'round',mode='bare')
                number=j+1+(2 if side==1 else 0)
                m.rod((-1.849,-.584,2.636),(-1.849,-.612,2.636),.209,PAPER,24)
                print_at(m,(-1.849,-.616,2.636),.286,.267,str(number),TEAL,PAPER,'heavy',mode='bare')
                for i in (-1,1):
                    m.post(1.883*i,-.494,2.831,.937,.018,IRON,6)
                m.box((0,-.558,2.382),(4.338,.216,.051),MILK)
                # The back of the display faces the waiting room.
                m.box((-.773,-.071,1.371),(.642,.062,.366),SALT)
                m.box((-.774,-.095,1.335),(.214,.083,.167),PANEL)
                m.box((-.769,-.092,1.202),(.083,.051,.261),SILVER)
                m.box((-.769,-.091,1.067),(.373,.244,.029),PANEL)
                for i in range(6):
                    m.box((-.981+.076*i,-.109,1.453),(.044,.024,.035),PANEL)
                m.line([(-.738,-.141,1.323),(-.524,-.151,1.053),(-.212,.061,1.061),
                        (-.138,.257,1.061)],.009,RUBBER,4)
                # A number card, pen, acrylic tray and rack of appointment cards.
                with m.at((.151,-.167,1.084),.074):
                    m.box((0,0,.017),(.438,.321,.032),TEAL)
                    m.box((0,0,.039),(.401,.269,.024),PAPER)
                    for i in range(6):
                        m.box((0,.018-i*.021,.053),(.339-i*.014,.004,.002),PANEL)
                    m.box((.112,.071,.056),(.116,.053,.006),POWDER)
                    m.box((-.117,.078,.059),(.031,.03,.013),SEAL)
                    m.rod((.173,-.14,.056),(.109,.078,.057),.008,MINTGREEN)
                m.box((.76,-.173,1.085),(.439,.308,.03),MINTGREEN)
                m.box((.76,-.173,1.101),(.409,.283,.012),('8bbace',BRUSH))
                for i in (-1,1):
                    m.box((.76+.21*i,-.173,1.125),(.016,.299,.083),TEAL)
                    m.box((.76,-.173+.146*i,1.125),(.41,.016,.083),TEAL)
                with m.at((1.419,-.093,1.075)):
                    for k in range(3):
                        u=(k-1)*.241
                        m.box((u,0,.164),(.232,.091,.343),(POWDER,PAPER,'f3d66c')[k])
                        poster_print(m,(u,-.05,.186),('orange','bough','boat')[k],.204)
                    m.box((0,-.089,.041),(.776,.081,.117),CREAM)
                # Cabinets between the reception desk and rear corridor.
                if j:
                    with m.at((0,4.813 if side==1 else 2.446,.013)):
                        m.box((0,0,.73),(4.508,.601,1.449),POWDER,False)
                        for k in range(7):
                            u=(k-3)*.629
                            for q in range(4):
                                h=.258+.332*q
                                m.box((u,-.342,h),(.591,.086,.312),CREAM)
                                m.box((u,-.402,h+.047),(.235,.069,.031),SILVER)
                        for k in range(5):books(m,(k-2)*.81,0,1.46,.673,7,rng('folder',k))
                t.light((x,7.72,2.714),'e9f6df',91,.831)
    porcelaindial(m,(-3.418,13.305,2.773),.51,TEAL)
    t.fix('reception',m)
    t.local('care',118,(-9.863,8.941,.123),.27)


def clubrooms(w,raw):
    for p in raw['precincts']:
        kind=p['kind']
        t=Interior(w,p,kind)
        if kind in ('school','elementary'):study_group(t,kind=='school')
        elif kind=='observatory':star_atlas(t)
        elif kind=='tea':tearoom(t)
        elif kind=='library':customs(t)
        elif kind=='fish':fresh_catch(t)
        elif kind=='nursery':nursery(t)
        elif kind=='station':t.local('station',117,(-7.416,5.712,.13),-.64)
        elif kind=='clinic':reception(t)

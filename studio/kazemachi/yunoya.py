"""硝子の湯 • a free hillside foot bath and rest pavilion above the bus stop.

The old glassworks donated a series of coloured panels. A projecting copper
canopy shelters the approach from the north stairs. The eaves remain open
above the channel so that a seated visitor can watch the ferry.
"""
from nokiba import *
from glasswork import furin
from shiomi import UPPER,STAIR,plant

CENTER=(-575.965,STAIR+KEN,UPPER)
ANGLE=-pi/2
ID='site-shiomi-ashiyu'
FRONT=-4.55
BACK=4.55
HALF=4*KEN
F=.162
WINDOW=('fff8d9',SCREEN)
SUN='ff994b'
STOCK=('d5b281',PLANK)
JAN=('39546c',BRUSH)
SUPPORT=('683f33',PLANK)
LIGHTSLAT=('b87c51',PLANK)
CUSHION=('bec5a6',TATAMI)
ICE=('86d4c7',WATER)
GLASSWARE=('427f7a','87ced0','47a2b4','eead4f','c77543','f8d78f','3d6989','75608e','89a758','f6d2a3','edfae9')


def at(x,y,h=0):return rotpt((x,y,h),ANGLE,CENTER)


def cloister(shell,trim):
    W,D=HALF+.304,BACK+.559
    shell.box((0,0,F*.5-.018),(W*2,D*2,F+.036),OLD,True,top=STOCK)
    # Boards around the perimeter. Inside, turn the run by ninety degrees.
    for q,(u,v) in enumerate(pairs(steps(-D,D,.214))):
        trim.box((0,(u+v)*.5,F+.004),(W*2,v-u-.006,.012),shade(STOCK,.835+.125*cos(q*1.566)),sides=False,bottom=False)
    trim.box((0,-D-.009,F*.5),(W*2,.056,.082),HINOKI)
    for side in (-1,1):
        for i in range(-4,5):
            if side<0 and i in (-2,1,3):continue
            u,v=i*KEN,side*BACK
            post(shell,(u,v,F),3.317,.195,OLD)
            bracket(trim,(u,v,3.192),.159)
        shell.box((0,side*BACK,3.412),(2*W+.87,.251,.197),OLD)
        shell.box((0,side*BACK,2.973),(2*W,.18,.29),SUPPORT)
        shell.box((0,side*BACK,2.776),(2*W+.136,.204,.085),INK)
    for u in range(-4,5,2):
        shell.box((u*KEN,0.,3.391),(.203,2*D+.412,.284),OLD)
    for j in range(-3,4):
        shell.box((0,j*1.41,3.62),(W*2+.28,.164,.162),SUPPORT)
    for side in (-1,1):
        for i in range(-2,2):
            u,v=side*HALF,(i+.5)*KEN
            post(shell,(u,v,F),3.297,.167,OLD)
            bracket(trim,(u,v,3.198),.153)
        with shell.at((side*HALF,0,0),side*pi/2),trim.at((side*HALF,0,0),side*pi/2):
            shell.box((0,0,3.412),(2*D+.681,.217,.217),OLD)
            shell.box((0,0,2.943),(2*D,.171,.24),SUPPORT)
            for i in range(-2,3):
                u=i*KEN
                # One side opens directly towards the glassblowing shed.
                if u*side<-.5 or (i==0 and side>0):
                    if i*side==-2 or not i:continue
                    rail(shell,(u-.862,0,F),(u+.862,0,F),OLD)
                    continue
                shell.box((u,0,F+1.182),(KEN,.092,2.37),IVORY,False)
                shell.box((u,0,F+.391),(KEN,.148,.782),SUGI)
                for j in (0,pi):
                    with trim.at((u,0,.031),j):
                        for x in range(-5,6):
                            trim.box((x*.152,-.078,.554),(.023,.047,.761),OLD)
                        trim.box((0,-.078,.958),(KEN,.111,.083),OLD)
                        lattice(trim,0,-.084,1.034,1.546,1.292,pane=WINDOW,kick=.073,cols=8,rows=6,trim=True)
                shell.box((u,0,2.623),(KEN,.156,.179),OLD)
                shell.box((u,0,2.754),(KEN,.086,.224),SHELL)
    # Projecting entrance, the salt-resistant portion covered in copper.
    for k in (0.,KEN*2):
        post(shell,(k,-5.518,F),2.826,.198,OLD,True)
        shell.box((k,-5.518,.078),(.346,.352,.171),GRANITE)
        bracket(trim,(k,-5.518,2.697),.149,OLD)
        shell.box((k,-5.061,2.981),(.18,1.927,.192),OLD)
    karahafu(shell,trim,(KEN,-6.227,2.799),4.637,2.134)
    shell.box((KEN,-5.556,2.816),(3.966,.214,.217),OLD)
    trim.box((KEN,-5.792,2.922),(1.781,.132,.419),GILT)
    print_at(trim,(KEN,-5.861,2.922),1.756,.391,'硝子の湯','ffe3a4','443637','brush',mode='bare',lit=True)
    for k in (0.,2*KEN):
        for h in (.541,2.433):trim.box((k,-5.518,h),(.214,.221,.076),STEEL)
        lantern(trim,(k,-5.88,2.311),.154,('e64e38',LIGHT),'ゆ')
        trim.box((k,-5.734,2.632),(.062,.612,.061),OLD)
        trim.post(k,-5.88,2.522,.128,.016,COAL)
    # A sawtooth lattice transom folds under each of the open eaves.
    for i in range(-4,4):
        u=KEN*(i+.5)
        if 0<u<3.64:continue
        asanoha(trim,u,FRONT-.025,2.571,1.679,.348)
    # Horizontal scrolls align along the foot of the screens.
    shell.box((0,BACK,F+1.327),(2*HALF,.119,2.654),SUGI,False)
    for i in range(-4,4):
        u=(i+.5)*KEN
        with trim.at((u,BACK,0)):
            if i not in (0,1):lattice(trim,0,-.081,F+.143,1.599,2.29,pane=WASHI if i%3 else WINDOW,cols=8,rows=11,kick=.289,trim=True)
            with trim.at((0,0,0),pi):
                lattice(trim,0,-.074,.989,1.56,1.407,pane=WINDOW,kick=.023,trim=True,cols=7)
                for j in range(-6,7):trim.box((j*.132,-.074,.551),(.023,.057,.779),OLD)
    # A continuous ceiling hides the vent throat from the changing room.
    shell.box((0,0,3.822),(2*HALF+.384,2*BACK+.272,.14),TEAK)
    for s in (-1.,1.):
        shell.box((s*HALF,0,3.377),(.129,2*BACK,.781),IVORY)
        shell.box((0,s*BACK,3.377),(2*HALF,.129,.781),IVORY)


def roof(shell,d):
    irimoya(shell,d,16.884,11.316,3.614,2.922,hip=2.168,roof=SMOKE,bow=.231)
    # Louvre lantern in the ridge for the steam rising over the troughs.
    shell.box((.0,.0,6.52),(6.861,1.964,1.086),IVORY)
    for j in (-1,1):
        shell.box((0,j*.997,6.724),(6.679,.072,.543),OLD)
        for x in range(-3,4):
            d.box((x*1.088,j*.991,6.744),(.089,.132,.79),TEAK)
        for k in range(5):
            d.box((0,j*1.073,6.489+k*.103),(6.488,.112,.038),CEDAR_RED)
    irimoya(shell,d,7.664,2.917,7.068,.779,hip=.95,roof=COPPER_ROOF,bow=.097)
    for f in (-1,1):
        for j in (-1,1):
            x,y=7.868*f,5.744*j
            # Kusari-doi rain cups draining onto a ring of pebbles.
            d.post(x,y,.072,3.594,.011,GILT,6)
            for i in range(17):
                d.post(x,y,.27+i*.201,.082,.019,COPPER_ROOF,7,.064)
            d.loop((x,y,.081),.287,.036,BASALT,14)
            for i,(a,b) in enumerate(circle(15)):
                d.ell((x+a*.187,y+b*.187,.047),(.098,.08,.067),shade(BASALT,1.+.15*sin(i)),0)


def vitreous(m,p,radius):
    """A leaded roundel of the sun, a sail and the three coastal ranges."""
    def glass(u,v):
        if (u-.196)**2+(v-.392)**2<.188**2:return 3 if v<.32 else 5
        if -.651<u<-.042 and -.499<v<.379 and u>-.427-(.3-v)*.426 and u<-.395+.326*(.3-v):return 10
        if -.722<u<-.087 and -.592<v<-.468:return 4
        if v<-.413:return 0 if sin(27*v+4*u)>.32 else 2
        if v<-.022+(.441 if u>=.1 else .199)*sin(5.42*u):return 6 if u<-.24 else 0
        if v<.247+.153*cos(u*6.36):return 2
        return 1 if v<.715 else 10
    # Intersect a coloured diamond grid with the true circular frame.
    boundary=Polygon(circle(56))
    with m.at(p):
        for i in range(-10,11):
            for j in range(-11,12):
                if (i+j)%2:continue
                u=i/10
                v=j/11
                ring=Polygon([(u-.1,v),(u,v-1/11),(u+.1,v),(u,v+1/11)]).intersection(boundary)
                if ring.area<.0001:continue
                mat=ink(GLASSWARE[glass(u,v)],LIGHT)
                pts=[(x*radius,0,z*radius) for x,z in ring.exterior.coords[:-1]]
                m.face(pts,mat)
                m.line(pts+[pts[0]],.0048,COAL,4)
        m.loop((0,-.015,0),radius,.041,OLD,48,'y')
        m.loop((0,-.036,0),radius*.941,.016,GILT,48,'y')


def gallery(m,d):
    """Shallow alcove, reading mats and the narrow reception desk."""
    for q in (0.,KEN*2):
        post(m,(q,BACK-.237,F),2.619,.137)
    m.box((KEN,BACK-.161,1.521),(3.446,.116,2.627),('ecdec8',LIME),False)
    vitreous(d,(KEN,BACK-.243,1.677),.929)
    m.box((KEN,3.973,.364),(3.496,.921,.402),TEAK,False)
    m.box((KEN,3.973,.561),(3.64,.967,.067),OLD)
    for side in (-1.,1.):
        x=KEN+1.348*side
        with d.at((x,3.991,.591)):
            d.post(0,0,.041,.437,.073,OLD)
            d.box((0,0,.32),(.223,.223,.381),WHEAT)
            for i in (-.114,.114):
                for j in (-.114,.114):d.box((i,j,.312),(.014,.014,.401),SUGI)
            for z in (.105,.52):d.box((0,0,z),(.271,.271,.051),OLD)
    # Low reading room with distinct tatami seams. Clear 1.52 m to the
    # entrance and leave 900 mm around each table for a folded wheelchair.
    for side in (-1,1):
        x=KEN*side*2.62+(.39 if side<0 else .622)
        y=2.27
        width=4.561 if side<0 else 3.41
        m.box((x,y,F+.077),(width,4.267,.154),SUGI,True,top=CUSHION)
        for j in range(1,4):
            d.box((x,y+(j-2)*1.061,.319),(width,.035,.011),INDIGO)
        for i in (-1,1):
            d.box((x+width*.49*i,y,.319),(.031,4.21,.011),INDIGO)
        for j in range(4):
            d.box((x+.413*(1 if j%2 else -1),y+(j-1.5)*1.061,.319),(.031,1.065,.011),INDIGO)
        d.box((x,y,.661),(1.711,.856,.063),OLD,False)
        d.box((x,y,.689),(1.659,.822,.023),TEAK)
        for k in (-1,1):
            for j in (-1,1):
                d.box((x+.737*k,y+j*.329,.472),(.076,.075,.315),SUGI)
                d.box((x+.48*k,y+j*.804,.358),(.536,.531,.081),('655a8d' if k<0 else 'bd6553',BRUSH))
                u=x+k*.432
                v=y+j*.276
                d.post(u,v,.701,.011,.092,INK,10)
                d.post(u,v,.712,.079,.045,('799a82',LIME),11,.055)
                d.post(u,v,.79,.004,.05,'98b24d',11)
        d.ell((x-.13,y,.785),(.116,.116,.097),('934d31',LIME),1)
        d.rod((x-.05,y,.805),(x+.069,y+.046,.902),.041,'99552d',8,.026)
        d.loop((x-.225,y,.812),.086,.011,SUGI,14,'y')
        d.post(x-.13,y,.868,.019,.069,DARK)
        d.post(x-.13,y,.886,.022,.016,OLD)
        for u in (-1,1):
            with d.at((x+.45*u,y,-.002),.15*u):
                d.post(0,0,.703,.014,.099,IVORY,11)
                for q in range(3):
                    d.ell((q*.052-.052,0,.742),(.026,.033,.03),('fc8b69','fdf2d3','88aa5c')[q],1)
                d.rod((.069,0,.733),(.146,0,.733),.0038,BAMBOO,5)
    # A pair of woven screens either side of the alcove.
    for s in (-1,1):
        x=KEN+(KEN+.195)*s
        with d.at((x,3.161,.162),.147*s):
            lattice(d,0.,0,.033,1.012,1.428,cols=6,rows=7,pane=WINDOW,kick=.21,twin=False,trim=True)
            d.block((0,0,.698),(1.05,.149,1.38))
            for j in (-1,1):d.box((.427*j,0,.053),(.068,.467,.104),OLD)


def slats():
    m=Mesh()
    for j in range(4):
        m.box((0.,(j-1.5)*.109,.445),(1.812,.099,.076),shade(HINOKI,1.-.018*j))
    for j in (-1,1):
        m.box((j*.679,0,.211),(.114,.374,.391),TEAK)
        m.box((j*.679,0,.079),(.126,.396,.064),COAL)
        for k in (-1,1):m.post(j*.679,k*.162,.482,.002,.017,GILT)
    m.box((0,0,.268),(1.756,.113,.081),TEAK)
    m.block((0,0,.252),(1.807,.412,.512))
    return m


def baths(w,world,m,d,water):
    """Along the open edge towards the west. No invented pool over the deck."""
    r=rng('しおみのゆ')
    w.add('shiomi/seat',slats(),'arcades',6)
    world['shiomi']['springs']=[]
    for j,(x,y,count) in enumerate(((-2.843,-3.537,3),(5.013,-3.389,2))):
        width=KEN*count
        left,right=x-width*.5,x+width*.5
        m.box((x,y,.243),(width+.38,1.143,.154),('7d897f',ROCK),False)
        # A subtly varied cobalt mosaic across the bed and a matching rim
        # under the water line. The same basin rows seed the steam effect.
        for u,v in pairs(steps(left,right,.223)):
            for a,b in pairs(steps(y-.481,y+.481,.159)):
                d.box(((u+v)*.5,(a+b)*.5,.311),(v-u-.004,b-a-.006,.022),
                      ink(r.choice(('389596','72b8bb','468fa4','4ea29d','436d89','779996')),LIME))
        for f in (-1,1):
            dx=(width*.5+.09)*f
            m.box((x+dx,y,.344),(.182,1.142,.36),SLAB,False)
            m.box((x+dx,y,.507),(.172,1.136,.036),HINOKI)
            m.box((x,y+.51*f,.322),(width,.132,.319),SLAB,False)
            m.box((x,y+.51*f,.471),(width,.144,.053),STOCK)
        water.face([(left,y-.446,.455),(right,y-.446,.455),(right,y+.446,.455),(left,y+.446,.455)],ICE)
        world['shiomi']['springs'].append([*rnd(at(x,y,.461)),width])
        for i in range(count):
            u=left+KEN*(i+.5)
            w.place('shiomi/seat',at(u,y+.772,F),ANGLE,1.,'street',ID)
        # Spout made from a split bamboo culm. One broken stream and three
        # unequal rings on the surface are visible from the nearest bench.
        for f in (-1,1):
            u=left-.094 if f<0 else right+.094
            d.post(u,y,.51,.706,.073,BAMBOO,10)
            for k in range(3):d.post(u,y,.654+.247*k,.025,.081,'79653e',10)
            v=u-f*.471
            d.rod((u,y,1.106),(v,y,.982),.059,HINOKI,9)
            d.rod((v,y,.982),(v-f*.0037,y,.981),.038,INK,9)
            for z,z1 in pairs(steps(.466,.969,.119)):
                pt=lambda h:(v-f*(.103-.412*(h-.466)**2),y,h)
                d.rod(pt(z1),pt(z),.012+.011*(z-.466),('79dbe8',CRYSTAL),6)
            for i in range(3):
                d.loop((v-f*.105,y,.46),.049*(i+1),.004,('b5fffe',FOAM),14)
            d.rod((u,y,.564),(u,y,.661),.077,ROPE,8)
            u1=u+f*.426
            d.post(u1,y+.3,F,.288,.174,HINOKI,14,.199)
            d.post(u1,y+.3,F+.284,.006,.178,('9a6d3e',ROCK),14)
            for dz in (.046,.226):
                d.loop((u1,y+.3,F+dz),.176+dz*.091,.012,GILT,14)
            for i in range(2):
                d.box((u1,y+.3,F+.301+.069*i),(.283,.193,.061),IVORY if not i else CREAM)
            d.box((u1+.103,y+.3,F+.403),(.031,.187,.006),'396f99')
    # Soft light pools are anchored well above sitting height.
    for i,(x,y) in enumerate(((-4.35,-.571),(2.,.71),(5.221,-.97),(-3.774,2.308),(4.857,2.417))):
        u=2.417 if i<3 else 2.371
        d.post(x,y,u+.28,3.778-u-.28,.012,COAL,5)
        d.ell((x,y,u),(.219,.219,.308),('ffca85',LIGHT),2)
        for f in (-1,1):d.post(x,y,u+.271*f-.025,.051,.123,OLD,11)
        for t in range(-4,5):
            d.loop((x,y,u+t*.057),.218*sqrt(1-(t*.057/.31)**2),.0048,SUGI,16)
        w.light(at(x,y,u),'ffb368',187,.49)
    # Change and a towel are available at an unattended shelf on the way in.
    for side in (-1,1):
        cx=-6.713 if side<0 else 6.837
        with d.at((cx,side*1.766+.613,F),-.5*pi*side):
            d.box((0,0,.562),(1.778,.464,1.103),TEAK,False)
            for j in range(3):
                for k in range(4):
                    u=(k-1.5)*.435
                    h=.254+j*.31
                    d.box((u,-.232,h),(.382,.111,.28),OLD)
                    d.box((u,-.29,h),(.35,.071,.246),shade(TEAK,r.uniform(.89,1.198)))
                    d.box((u+.079,-.337,h),(.034,.035,.063),GILT)
                    print_at(d,(u-.06,-.331,h),.111,.079,str(1+k+4*j),DARK,'f1ce8d','sign',mode='bare')
            d.box((0,0,1.132),(1.863,.606,.061),HINOKI)
            d.box((-.337,0,1.348),(.421,.072,.379),STEEL)
            print_at(d,(-.337,-.041,1.348),.401,.347,'下足箱',HANA,NAVY,'brush',sub='SHOES')
            for j in range(3):
                for k in range(3):
                    d.rod((j*.122+.16,-.165,1.221+k*.093),(j*.122+.16,.126,1.221+k*.093),.047,'fff9e5',9)


def chimes(w,world,d):
    # Glass cooled on the slope below. Each tongue has its own wind phase.
    for j in range(9):
        u=-6.633+j*.756
        g=2.168+sin(.726*j)*.128
        d.post(u,-4.869,g,2.732-g,.0027,ROPE)
        d.rod((u,-4.573,2.733),(u,-4.91,2.733),.019,GILT,6)
        furin(d,(u,-4.869,g),j,.088)
        plant(world,'wish/'+str(j%5),at(u,-4.869,g-.114),ANGLE+.196*sin(j),.752,'props',ID,'chime-yu-'+str(j))
    # A pair of indigo curtains with a void between them on the axis of entry.
    for j in (-1.,1.):
        x=KEN+j*1.285
        d.box((x,-4.56,2.31),(.934,.022,.865),JAN)
        d.box((x,-4.56,1.921),(.937,.031,.022),HANA)
        d.box((x,-4.56,1.955),(.937,.031,.009),HANA)
        print_at(d,(x,-4.574,2.361),.658,.577,'足' if j<0 else '湯','fff3db','39546c','brush',mode='bare')
        for a in (-.369,.369):
            d.box((x+a,-4.56,2.746),(.086,.061,.096),JAN)
    d.rod((0.,-4.589,2.794),(2*KEN,-4.589,2.794),.029,HINOKI,8)


def build(w,world):
    shell,trim,top,detail,fitout,small,water,glass=[Mesh() for _ in range(8)]
    cloister(shell,trim)
    roof(top,detail)
    gallery(fitout,small)
    baths(w,world,fitout,small,water)
    chimes(w,world,glass)
    for key,mesh,layer,shade in [
      ('hall',shell,'landmark',8),('roof',top,'landmark',6),
      ('ceramic',detail,'craft',4),('lattice',trim,'props',6),
      ('gallery',fitout,'street',7),('furnishings',small,'furniture',6),
      ('chimes',glass,'props',False),('pool-surface',water,'street',False)]:
        w.put('ashiyu/'+key,mesh,layer,ID,'arcades',shade,CENTER,ANGLE)
    for j in (0.,KEN*2):
        w.light(at(j,-5.952,2.222),'ff984c',129,.521)

"""Nagi, Tsuki, Yubae. Eaves, stitched screens and a little travelling luggage."""
from ocha import *
from nokiba import irimoya, karahafu, lattice, asanoha, bracket, SMOKE, CEDAR_RED, BLUE
from karada import sink
from keepsakes import gramophone

TIFFANY='3b817e'
KINU='f8efdf'
SAND=('eddfc7',LIME)
KASURI=('2d4360',BRUSH)
YAKI=('583f3c',BOARD)
BRONZE_HOTEL=('597573',METAL)
CHILI='b74d39'


def moon(m,x,y,z,w,c):
    # Cusp points up and right, the two arcs share both endpoints.
    pts=np.linspace(pi*.412,pi*1.913,28)
    a=(x+w*cos(pts[0]),y,z+w*sin(pts[0]))
    b=(x+w*cos(pts[-1]),y,z+w*sin(pts[-1]))
    outer=[(x+w*cos(t),y,z+w*sin(t)) for t in pts]
    inner=[((1-t)**2*a[0]+t*t*b[0]+2*t*(1-t)*(x-w*1.123),y,
            (1-t)**2*a[2]+t*t*b[2]+2*t*(1-t)*(z-w*.677)) for t in np.linspace(0.,1.,28)]
    for i in range(1,28):
        if i==1:m.face([outer[0],outer[1],inner[1]],c)
        elif i==27:m.face([outer[26],outer[27],inner[26]],c)
        else:m.face([outer[i-1],outer[i],inner[i],inner[i-1]],c)


def eastern(b,k,color):
    m,d=b.trim,b.sign
    trim=YAKI if k else SUGI
    mat=ALABASTER if not k else YAKI
    b.skeleton(mat,mat,trim,tile=('b5926d',PLANK),floor=HINOKI)
    b.door(trim,bars=6,panel=.761,tone=('fdf0bf',SCREEN))
    for i in range(3):
        z=SILL+i*LEVEL
        if not i:
            b.front(0,mat,trim,[(s*2.462,2.399,.849,2.279,4) for s in (-1,1)],skirt=BLUESTONE)
        else:
            b.front(i,mat,trim,[(s*2.732,2.459,.517,2.304,3) for s in (-1,0,1)],skirt=trim)
            m.box((0,-D-.337,z+.399),(8.327,.639,.178),trim)
            m.box((0,-D-.631,z+1.115),(8.418,.081,.089),trim)
            for j,x in enumerate(steps(-4.109,4.109,.156)):
                m.box((x,-D-.627,z+.749),(.043,.056,.672),trim)
                if j%6==0:m.box((x,-D-.632,z+1.119),(.077,.093,.126),BRASS)
        m.box((0,-D-.082,z+2.863),(2*A+.163,.245,.173),trim)
        for s in (-1,1):
            for x in (1.326,4.052):
                m.box((x*s,-D-.128,z+1.473),(.145,.226,2.967),trim)
                bracket(m,(x*s,-D-.127,z+2.537),.114,trim)
            if not i:
                lattice(m,s*2.462,-D-.143,z+.841,2.431,1.452,cols=11,rows=5,pane=None,frame=TEAK,kick=.209)
            if i and k:
                for q in range(8):
                    m.box((s*(3.116+.119*q),-D-.184,z+1.489),(.041,.089,2.297),TEAK)
            if i and not k:
                asanoha(m,s*2.731,-D-.128,z+2.485,2.309,.278)
        if i<2:
            m.slab([(-4.501,-D-.925,z+3.011),(4.501,-D-.925,z+3.011),
                    (4.501,-D-.096,z+3.312),(-4.501,-D-.096,z+3.312)],.127,SMOKE,trim)
            for x in steps(-4.487,4.487,.197):
                m.rod((x,-D-.941,z+3.021),(x,-D-.075,z+3.326),.029,BLUE,6)
                m.beam((x,-D-.843,z+2.866),(x,-D-.046,z+3.158),.057,.071,TEAK)
    irimoya(b.roof,b.ridge,9.387,10.742,b.top+.111,2.082 if k else 1.879,
            1.481,roof=COPPER_ROOF if k else SMOKE,bow=.134)
    if k:
        m.box((0,-D-.801,2.532),(3.141,1.559,.169),YAKI)
        for s in (-1,1):
            m.box((1.316*s,-D-1.412,1.208),(.196,.243,2.521),YAKI,False)
            flower_box(m,s*2.477,-D-.431,.608,1.908,TEAK,k+int(s))
        for x in steps(-1.363,1.363,.146):m.box((x,-D-.829,2.414),(.051,1.493,.119),TEAK)
        plate(d,(0,-D-1.611,2.734),2.699,.558,b.name,'fce2a5','453132',edge=BRASS,style='brush',lit=True)
        plate(d,(1.264,-D-1.559,1.395),.331,1.508,'夕 映',KINU,CHILI,edge=BRASS,style='brush',vert=True)
    else:
        karahafu(m,d,(0,-D-1.389,2.487),3.938,1.429)
        plate(d,(0,-D-1.533,2.601),1.766,.559,b.name,INDI,'f2c781',style='brush',edge=OLD)
        for s in (-1,1):
            m.box((s*1.596,-D-1.204,1.327),(.129,.135,2.661),SUGI,False)
            m.box((s*1.596,-D-1.204,.189),(.178,.181,.378),BLUESTONE)
    noren(d,(0,-D-.623,2.316),color,'夕映' if k else '凪',b.random)
    for s in (-1,1):
        m.rod((s*1.063,-D-.625,2.322),(s*1.063,-D-.128,2.392),.026,TEAK)
        m.rod((s*2.786,-D-.212,2.804),(s*2.786,-D-.791,2.803),.029,OLD)
        m.post(s*2.786,-D-.708,2.655,.154,.013,GUN)
        lantern(d,(s*2.786,-D-.708,2.434),.179,BULB,'宿')


def tsuki(b):
    """Western hotel. Louvered dormer, balusters and turquoise sunroom glass."""
    m,d=b.trim,b.sign
    b.skeleton(IVORY,('afe0ce',BOARD),TIFFANY,tile=('dcc7b0',TILE))
    b.door(TIFFANY,bars=3,panel=.481)
    b.front(0,IVORY,TIFFANY,[(s*2.616,2.241,.409,2.414,3) for s in (-1,1)],arch=.471,skirt=GRANITE)
    for i in (1,2):
        z=SILL+i*LEVEL
        b.front(i,b.wall_tone,TIFFANY,[(s*2.729,2.046,.443,2.581,2)
                                      for s in (-1,0,1)],arch=.434,skirt=KINU)
        for s in (-1,0,1):
            x=2.729*s
            m.box((x,-D-.421,z+.124),(2.418,.867,.212),KINU)
            m.box((x,-D-.781,z+.917),(2.351,.096,.087),TIFFANY)
            for q in range(13):
                xx=x+.177*(q-6)
                m.post(xx,-D-.775,z+.195,.644,.029,KINU,6)
                m.post(xx,-D-.775,z+.315,.191,.074,KINU,7,.039)
                m.post(xx,-D-.775,z+.51,.18,.041,KINU,7,.065)
            for j in (-1,1):
                m.box((x+1.139*j,-D-.454,z+.911),(.07,.697,.081),TIFFANY)
                m.box((x+1.139*j,-D-.758,z+.567),(.107,.115,.826),KINU)
                m.ell((x+1.139*j,-D-.756,z+1.041),(.091,.094,.096),TIFFANY,1)
            flower_box(m,x,-D-.871,z+.658,1.563,TIFFANY,i+int(s)*92)
    for s in (-1,1):
        x=4.151*s
        m.box((x,-D-.159,b.top*.5),(.297,.242,b.top),KINU)
        for h in steps(.142,b.top,.457):
            m.box((x,-D-.203,h),(.381,.218,.151),IVORY)
        for x in (1.136,4.003):
            m.post(s*x,-D-1.132,0,2.604,.089,TIFFANY,10)
            for z in (.091,2.437):m.post(s*x,-D-1.132,z,.193,.133,KINU,12)
        brass_lamp(d,1.133*s,-D-1.212,1.831,.164)
    cornice(m,0,-D-.13,b.top-.16,8.841,KINU,TIFFANY,1.31)
    m.box((0,-D-.726,2.718),(8.793,1.39,.216),TIFFANY)
    cornice(m,0,-D-1.187,2.733,8.784,KINU,TIFFANY)
    plate(d,(0,-D-1.761,2.869),4.689,.723,b.name,INDI,KINU,style='brush',edge=TIFFANY)
    for s in (-1,1):moon(d,2.878*s,-D-1.649,2.728,.24,BRASS)
    irimoya(b.roof,b.ridge,9.231,10.446,b.top+.061,2.421,hip=3.312,roof=BRONZE_HOTEL,trim=KINU,bow=.04)
    m.box((0,-D+.358,b.top+.537),(2.328,1.217,1.174),IVORY)
    for s in (-1,1):
        m.beam((s*1.476,-D+.243,b.top+1.109),(0,-D+.248,b.top+1.904),1.573,.161,BRONZE_HOTEL)
    m.face([(-1.237,-D-.232,b.top+1.043),(1.237,-D-.232,b.top+1.043),(0,-D-.232,b.top+1.876)],IVORY)
    m.rod((0,-D-.181,b.top+.814),(0,-D-.323,b.top+.814),.547,TIFFANY,28)
    moon(d,0,-D-.328,b.top+.814,.411,'fdd87b')


def baggage(m,x,y,z,r):
    with m.at((x,y,z)):
        m.box((0,0,.207),(1.422,.555,.414),KURUMI)
        m.box((0,0,.409),(1.434,.577,.064),TEAK)
        for i in range(2):
            x=.329-i*.684
            m.box((x,0,.651),(.588,.376,.409),r.choice((INDI,COGNAC,STEEL)))
            for s in (-1,1):
                m.box((x+s*.198,0,.649),(.026,.389,.425),KURUMI)
                m.box((x+s*.09,0,.879),(.029,.049,.067),BRASS)
                m.box((x+s*.089,-.184,.713),(.061,.039,.086),BRASS)
            m.box((x,0,.924),(.239,.042,.033),KURUMI)
            with m.at((x+.166,-.215,.696),.073):
                m.box((0,0,0),(.052,.024,.143),ENAMEL)
                m.box((0,-.013,.034),(.044,.008,.042),WINE)
        m.block((0,0,.454),(1.416,.565,.908))


def reception(b,k,color):
    m=b.room
    r=b.random
    counter(b,'フ ロ ン ト' if k==1 else '帳　場',color,wood=OAK if k==0 else TEAK,pattern=1)
    with m.at((0,0,SILL)):
        with m.at((-3.938,-1.637,0),pi/2):
            cabinets(m,2.278,0,0,0,TEAK,5,5)
            baggage(m,-1.969,0,0,r)
        table(m,(-1.929,-1.854,0),1.112,.719,.496,TEAK)
        for s in (-1,1):chair(m,(-1.929,-1.842+.797*s,0),0 if s>0 else pi,color)
        with m.at((-2.146,-1.851,.503)):
            if k==1:gramophone(m)
            else:bonsai(m,k==2)
        paper(m,(-1.72,-1.771,.497),a=.179)
        with m.at((2.147,-.667,0),-pi/2):
            table(m,(0,0,0),3.478,.612,.86,KURUMI)
            for i in range(4):
                x=(i-1.5)*.806
                if k==1:flower_box(m,x,-.039,1.006,.611,TIFFANY,i)
                else:
                    vase(m,(x,.083,.862),color,r)
                    yunomi(m,(x+.164,-.143,.862),color,MATCHA)
                key=list(STORIES)[k*4+i]
                plate(m,(x,.131,1.934),.602,.937,STORIES[key][0],INDIGO,'ffedcd',style='brush',mode='woodcut/'+key,edge=TEAK)
        b.clock((.696,4.361,2.233),.307,color)
        with m.at((.989,4.038,0)):
            sink(m,(0,0,0))
        cabinets(m,2.613,-2.517,4.104,0,color,4,3)
        for j in range(2):
            m.post(.612,-1.841+3.378*j,2.548,.385,.011,GUN,6)
            lantern(m,(.612,-1.841+3.378*j,2.426),.182,BULB)


def build(b):
    k={'00N565-2':0,'west-176':1,'west-573':2}[b.zone]
    color=(INDI,TIFFANY,CHILI)[k]
    if k==1:tsuki(b)
    else:eastern(b,k,color)
    suites(b,k,color)
    reception(b,k,color)

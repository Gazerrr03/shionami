"""Glazed medallions for the fourteen stair streets.

All drawings use a metre-wide plate coordinate system. Triangulate the actual
inlay once, without baking a texture. A crest works overhead, in an enameled
wall bracket or embedded in the stone at a landing.
"""
from functools import lru_cache
from shapely import constrained_delaunay_triangles, get_parts, union_all
from shapely.affinity import rotate
from shapely.geometry import LineString, Polygon
from kit import *

PORCELAIN='fff0d2'
SUN='ffcb5b'
PINK='ffb38e'
GREEN='b7d99a'
WAVE='84dae1'
SNOW='fff8e4'
SALT='fbe1ac'
GLASS_BLUE='355484'

# Stone, glaze, and the detail colour. A walk has the same mark at both mouths.
STAIRS={
    (8,-100):('sanju','aa9f92','8e402f',SUN),
    (6,-91):('komugi','9eaca9','286367',SUN),
    (5,-91):('kingyo','b3a294','24728c','fb6844'),
    (7,-220):('yu','b09e94','7e4540',WAVE),
    (7,116):('sakura','c0a79b','a34866','ffbfc7'),
    (6,-328):('lemon','bdad90','4e7842','fadc58'),
    (8,-5):('misaki','a4b2ac','22507b',SUN),
    (6,5):('kumo','adb5af','5688ad','c6eff9'),
    (5,-39):('tsuki','a6a69f','314577','ffda73'),
    (4,-101):('kamome','b0ad9b','386780','f7a568'),
    (7,-328):('mikan','beab91','37675c','ffa13a'),
    (6,182):('hon','b79584','923c2d',SUN),
    (5,-205):('furin','a1a69d','3b6281',WAVE),
    (7,361):('hoshi','9c9da5','58437a',SUN),
}


def oval(x,y,a,b=None,angle=0.,n=26):
    return rotate(Polygon([(x+a*u,y+(b or a)*v) for u,v in circle(n)]),angle,(x,y),use_radians=True)


def petal_shape(x,y,a,b,angle=0.):
    return rotate(Polygon([(x+a*u,y+b*v) for u,v in
        ((-1,0),(-.32,-.83),(.17,-1),(.62,-.78),(1,0),(.34,.82),(-.16,1),(-.64,.68))]),
        angle,(x,y),use_radians=True)


def facet(x,y,r,i=4):
    return Polygon([(x+r*u*(.29 if k%2 else 1),y+r*v*(.29 if k%2 else 1))
                    for k,(u,v) in enumerate(circle(i*2,pi/2))])


def stroke(pts,t=.026):
    return LineString(pts).buffer(t,quad_segs=3,join_style='round')


def crest(tag,tone,base):
    shapes=[]
    def put(g,c=PORCELAIN):shapes.append((g,c))
    def curve(pts,c=PORCELAIN,t=.026):put(stroke(pts,t),c)
    def band(x1,x2,y,phase=0.,c=PORCELAIN):
        curve([(x,y+.043*cos(x*10.88+phase)) for x in steps(x1,x2,.033)],c,.029)
    def ring(x,y,r,c=SNOW,t=.034):put(oval(x,y,r)-oval(x,y,r-t),c)
    if tag=='sanju':
        put(oval(.263,.327,.212),tone)
        curve([(0,.169),(0,.657)],SNOW,.029)
        put(Polygon([(-.264,-.43),(-.156,.41),(.156,.41),(.264,-.43)]))
        for i,z in enumerate((.246,-.021,-.278)):
            k=.418+i*.103
            put(Polygon([(0,z+.192),(k*.66,z+.024),(k,z+.039),(k*.763,z-.078),(-k*.758,z-.078),
                         (-k,z+.039),(-k*.66,z+.024)]),base)
            curve([(-k,z+.025),(-k*.644,z), (0,z+.142),(k*.644,z),(k,z+.025)],SNOW,.039)
        curve([(-.41,-.451),(.41,-.451)],tone,.044)
    elif tag=='komugi':
        put(union_all([oval(0,-.057,.571,.421), Polygon([(-.525,.081),(-.512,.57),(-.122,.302)]),
                       Polygon([(.525,.081),(.512,.57),(.122,.302)])]))
        for s in (-1,1):
            put(Polygon([(.459*s,.219),(.452*s,.439),(.281*s,.294)]),tone)
            curve([(.132*s,-.048),(.213*s,.031),(.284*s,.041),(.357*s,-.015)],base,.035)
            curve([(0,-.125),(.064*s,-.213),(.145*s,-.219),(.203*s,-.169)],base,.022)
            for k in (-1,1):
                curve([(.391*s,-.159+.035*k),(.688*s,-.163+.113*k)],tone,.024)
        put(oval(0,-.117,.066,.046),'c85b49')
        put(oval(0,-.542,.117),tone)
        put(oval(0,-.571,.028),base)
    elif tag=='kingyo':
        body=oval(-.162,.062,.34,.258,-.196)
        put(union_all([body,petal_shape(.352,.141,.302,.128,.587),
                       petal_shape(.396,-.066,.299,.104,-.218),petal_shape(-.037,.281,.146,.077,.722)]),tone)
        put(oval(-.333,.121,.091),SNOW)
        put(oval(-.353,.117,.051),base)
        put(petal_shape(-.008,-.116,.145,.067,-.662))
        curve([(-.113,.189),(-.071,.126),(-.068,.008),(-.134,-.066)],SNOW,.018)
        ring(-.581,.229,.054,t=.019)
        ring(-.432,.389,.083,t=.022)
        band(-.49,.52,-.378,.227)
        band(-.299,.225,-.533,1.06,WAVE)
    elif tag=='yu':
        for k in (-1,0,1):
            curve([(k*.256+.043*sin(a*6.824), a*.483+.134-.056*abs(k))
                   for a in steps(0.,1.,.079)],tone if k else SNOW,.049)
        put(oval(0,-.228,.608,.244) - oval(0,-.207,.496,.168))
        put(oval(0,-.282,.537,.26) - oval(0,-.202,.578,.218))
        put(oval(.337,-.228,.06,.033),tone)
    elif tag=='sakura':
        p=Polygon([(-.017,.062),(-.191,.3),(-.207,.464),(-.11,.636),(0,.532),
                   (.11,.636),(.2,.464),(.19,.3),(.024,.062)])
        for i in range(5):
            a=2*pi*i/5
            put(rotate(p,a,(0.,0.),use_radians=True),tone if i%2 else SNOW)
            curve([(0,0),(-.25*sin(a),.25*cos(a))],base,.017)
        put(oval(0,0,.087),SUN)
    elif tag in ('lemon','mikan'):
        if tag=='lemon':
            body=rotate(union_all([oval(0,-.11,.486,.346),oval(-.473,-.11,.104),oval(.471,-.11,.107)]),
                        .399,(0,-.11),use_radians=True)
            put(body,tone)
        else:put(oval(0,-.107,.491,.435),tone)
        put(petal_shape(.105,.406,.26,.089,.55),GREEN)
        put(petal_shape(-.266,.392,.201,.092,-.319),SNOW)
        curve([(-.014,.224),(-.074,.479)],GREEN,.028)
        curve([(-.37,-.141),(-.324,-.021),(-.256,.035)],SNOW,.038)
        for x,y in ((.22,-.149),(.274,-.088),(.31,-.179),(.166,-.222)):
            put(oval(x,y,.024),SNOW)
    elif tag=='misaki':
        put(oval(.319,.291,.199),tone)
        put(Polygon([(-.488,-.283),(-.405,.217),(-.188,.221),(-.104,-.29)]))
        curve([(-.469,.246),(-.118,.246)],tone,.031)
        put(Polygon([(-.453,.319),(-.301,.543),(-.133,.319)]))
        put(oval(-.296,.077,.044),base)
        put(Polygon([(-.472,-.15),(-.44,-.015),(-.162,-.015),(-.138,-.15)]),'de5042')
        band(-.459,.537,-.356)
        band(-.266,.293,-.532,1.71,WAVE)
    elif tag=='kumo':
        put(union_all([oval(-.288,.035,.31,.212),oval(-.097,.191,.352),
                       oval(.34,.035,.293,.218),oval(.211,.193,.264)]))
        for i in range(3):curve([(-.48+.111*i,-.239-.121*i),(.497-.091*i,-.239-.121*i)],tone,.029)
    elif tag=='tsuki':
        put(oval(-.096,.09,.507)-oval(.097,.242,.461),tone)
        put(facet(.237,.18,.199))
        put(facet(.494,-.063,.123))
        band(-.332,.356,-.51,.085)
    elif tag=='kamome':
        put(oval(.247,.246,.312),tone)
        for u,v,s in ((-.155,.113,.85),(.247,-.174,.54)):
            put(Polygon([(u+s*x,v+s*y) for x,y in ((-.533,.204),(-.211,.159),(0,.017),(.262,.193),
                        (.54,.246),(.277,.088),(.014,-.173),(-.202,.03))]))
        band(-.511,.453,-.376,.75,WAVE)
        band(-.299,.314,-.526,1.296)
    elif tag=='hon':
        for s in (-1,1):
            put(Polygon([(.037*s,-.393),(.037*s,.269),(.272*s,.367),(.541*s,.351),
                         (.541*s,-.241),(.283*s,-.266)]))
            curve([(.054*s,-.511),(.301*s,-.386),(.601*s,-.355)],tone)
            for k in range(3):
                z=.126-.118*k
                curve([(.164*s,z),(.309*s,z+.047),(.451*s,z+.044)],base,.021)
        put(facet(0,.474,.166),tone)
    elif tag=='furin':
        ring(0,.486,.089,t=.028)
        put(oval(0,.141,.393,.329).difference(Polygon([(-.51,-.5),(.51,-.5),(.51,.005),(-.51,.005)])))
        ring(0,.014,.368,WAVE,.027)
        curve([(-.42,0),(.42,0)],SNOW,.027)
        curve([(0,0),(0,-.246)],SNOW,.018)
        put(oval(0,-.081,.071),tone)
        put(Polygon([(-.076,-.184),(.064,-.173),(.289,-.53),(.165,-.61)]),tone)
        put(facet(-.221,.224,.121),base)
        put(facet(.193,.111,.074),'ce6243')
    elif tag=='hoshi':
        put(facet(-.267,.151,.371),tone)
        put(facet(.298,-.062,.243))
        put(facet(.255,.423,.146),tone)
        curve([(-.574,-.15),(-.269,-.262),(.012,-.223),(.088,-.441),(.253,-.421)],SNOW,.015)
        for x,y in ((-.574,-.15),(-.269,-.262),(.012,-.223),(.088,-.441),(.253,-.421)):
            put(oval(x,y,.051),tone)
    else:raise KeyError(tag)
    return shapes


@lru_cache(None)
def inlay(tag,base,tone):
    """Disjoint regions share their edges and do not fight in the depth buffer."""
    result=[]
    shapes=[(oval(0,0,1,n=56),base),
            (oval(0.,0.,.911,n=56)-oval(0.,0.,.854,n=56),PORCELAIN)]
    shapes+=crest(tag,tone,base)
    used=None
    for geom,col in reversed(shapes):
        g=geom.difference(used) if used is not None else geom
        used=geom.union(used) if used is not None else geom
        for face in get_parts(constrained_delaunay_triangles(g)):
            if face.area<1.e-9:continue
            pts=tuple(face.exterior.coords)[:3]
            result.append((pts if face.exterior.is_ccw else pts[::-1],col))
    return result


def draw(m,street,o,r,edge=False,flat=False):
    tag,stone,body,detail=STAIRS[street]
    for points,tint in inlay(tag,body,detail):
        c=ink(tint,TILE if flat or tint==body else LIGHT if edge else PLANK)
        x,y,z=o
        if flat:ps=[(x+u*r,y+v*r,z) for u,v in points]
        else:ps=[(x+u*r,y,z+v*r) for u,v in points]
        m.face(ps,c)

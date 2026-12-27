"""A playable, human-scale upright lent to the street by the music school.

The maker did the inlay with offcuts from the glass atelier. No keyboard
texture: each key has its own pivot. X grows from the bass to the treble,
Y runs from the pianist towards the strings, Z up from the pavement.
"""
from shotengai import *

TAMURA='01N349-2'
CENTRE=(-2.873,-1.091,.012)
STOOL=(0,-.762,0)
PITCH=.02348
SILK=('fff7de',PLAIN)
EBONY=('261d27',BRUSH)
BURL=('733028',PLANK)
WALNUT=('4c2925',PLANK)
PEAR=('af5e39',PLANK)
VERMILION=('932332',BRUSH)
BRONZE=('cf9347',METAL)
GOLD=('edbd71',METAL)
IRIS=('262d4c',BRUSH)
NACRE=('ffebc0',METAL)
LEATHER=('553236',BRUSH)
FELT=('106353',BRUSH)


def inlay(m):
    """Mother of pearl, brass wire, a setting sun and the island light."""
    m.box((0,-.124,1.079),(1.297,.013,.247),BURL)
    for x in (-1,1):
        m.box((.645*x,-.133,1.079),(.006,.008,.247),BRONZE)
    for j in (-1,1):
        m.box((0,-.133,1.079+.122*j),(1.297,.008,.006),BRONZE)
    for i in range(25):
        x=(i-12)*.049
        h=.032+.012*cos(i*1.984)
        for j in range(3):
            r=.013+j*.0081
            for k in range(8):
                a=k*pi/8
                b=(k+1)*pi/8
                m.face([(x+t*cos(q),-.137,.976+h+t*sin(q)) for t,q in
                        ((r,a),(r+.0025,a),(r+.0025,b),(r,b))],GOLD if j!=1 else PEAR)
    m.rod((-.39,-.137,1.112),(-.39,-.14,1.112),.053,BRONZE,32)
    # Slivers of opalescent glass mounted on the wood ground.
    palette=[('92cbad',METAL),('6cb8a5',METAL),('76a7b3',METAL)]
    for j in range(3):
        y=-.139-.001*j
        for i in range(79):
            x0=(i-39.5)*.0158
            x1=x0+.0158
            def level(x):
                return 1.061-j*.013+.008*cos(x*27+j*.47)+.008*sin(x*11+j)
            m.face([(x,y,level(x)+z) for x,z in ((x0,0),(x1,0),(x1,.009),(x0,.009))],palette[j])
    for x,z,k in ((-.572,1.115,.73),(-.484,1.139,.48),(-.189,1.126,.91),(.104,1.1,.76),(.187,1.139,.53)):
        for d in (-1,1):
            points=((0,0),(.013,.015),(.039,.021),(.023,.014),(.0,-.007))
            m.face([(x+u*k*d,-.141,z+v*k) for u,v in points],NACRE)
    m.face([(x,-.141,z) for x,z in ((.27,1.047),(.338,1.075),(.452,1.087),(.531,1.082),(.586,1.059))],FELT)
    with m.at((.431,-.141,1.079)):
        m.face([(-.017,0,0),(.017,0,0),(.013,0,.062),(-.013,0,.062)],SILK)
        m.box((0,-.001,.047),(.029,.004,.009),VERMILION)
        m.box((0,-.001,.062),(.046,.005,.006),PEAR)
        m.box((0,-.001,.075),(.024,.005,.019),GOLD)
        m.face([(-.019,-.002,.085),(.019,-.002,.085),(0,-.002,.101)],BRONZE)
        m.face([(-.011,-.003,.074),(-.153,-.003,.051),(-.145,-.003,.078)],NACRE)
    for i in range(18):
        x=.578*sin(i*2.131)
        z=1.097+.077*(.5+.5*cos(i*1.731))
        m.ell((x,-.138,z),(.0026,.003,.0039),GOLD,0)


def upright():
    m=Mesh()
    # Rubber shoes isolate the soundboard from the tiled arcade.
    for s in (-1,1):
        x=s*.681
        for y in (-.219,.211):
            m.rod((x-.032,y,.037),(x+.032,y,.037),.037,EBONY,12)
            m.rod((x-.035,y,.037),(x+.035,y,.037),.013,BRONZE,12)
            m.post(x,y,.053,.047,.024,BRONZE)
        m.box((x,-.029,.113),(.093,.561,.072),WALNUT)
        m.box((x,.064,.682),(.089,.402,1.099),WALNUT)
        m.box((x,-.227,.457),(.049,.047,.597),WALNUT)
        for z,r in ((.127,.053),(.194,.04),(.241,.044),(.515,.042),(.584,.051)):
            m.post(x,-.228,z,.047,r,BURL,12)
            m.post(x,-.228,z+.008,.006,r+.002,BRONZE,12)
        m.beam((x,-.214,.458),(x,-.312,.682),.067,.052,WALNUT)
        m.box((x,-.196,.722),(.092,.268,.13),BURL)
        m.box((x,-.214,.786),(.093,.231,.015),WALNUT)
        m.box((x,-.326,.722),(.092,.014,.016),BRONZE)
    # Soundboard, recessed panels, fallboard and brass hinges.
    m.box((0,.101,.668),(1.331,.311,1.107),WALNUT)
    m.box((0,.063,.141),(1.327,.354,.076),BURL)
    for i in range(3):
        with m.at(((i-1)*.42,-.055,.4)):
            m.box((0,-.015,0),(.405,.032,.423),BURL)
            m.box((0,-.032,0),(.347,.015,.361),WALNUT)
            m.box((0,-.041,0),(.331,.01,.34),BURL)
    m.box((0,-.047,.666),(1.401,.57,.069),WALNUT)
    m.box((0,-.325,.688),(1.296,.021,.021),BURL)
    m.box((0,-.334,.681),(1.397,.014,.004),GOLD)
    m.box((0,-.193,.709),(1.241,.226,.019),EBONY)
    m.box((0,-.059,.999),(1.326,.129,.45),BURL)
    m.box((0,-.125,.742),(1.265,.014,.025),VERMILION)
    m.box((0,-.126,.855),(1.284,.016,.184),WALNUT)
    for s in (-1,1):
        x=s*.625
        m.box((x,-.212,.74),(.024,.206,.092),WALNUT)
        m.rod((s*.181,-.141,.927),(s*.642,-.141,.927),.005,BRONZE,8)
        for j in range(3):
            u=s*(.36+j*.052)
            m.rod((u,-.139,.927),(u+s*.04,-.139,.927),.009,GOLD,9)
    # The name plate is legible from the stool.
    print_at(m,(0,-.14,.854),.367,.068,'風 待 楽 器','f3c979','432423','brush',mode='bare')
    inlay(m)
    for i,(w,h,d,c) in enumerate(((1.449,1.217,.029,PEAR),(1.495,1.244,.036,WALNUT),
                                  (1.473,1.269,.016,BURL),(1.46,1.278,.004,BRONZE))):
        m.box((0,.055,h),(w,.487,d),c)
    for x in (-.07,0,.07):
        m.box((x,-.125,.139),(.047,.041,.059),EBONY)
        m.beam((x,-.133,.139),(x,-.266,.091),.037,.024,BRONZE)
        m.ell((x,-.269,.091),(.022,.057,.017),GOLD,1)
    m.block((0.,-.016,.636),(1.453,.58,1.272))
    return m


def bench():
    m=Mesh()
    for i in (-1,1):
        for j in (-1,1):
            x=i*.23
            y=j*.124
            m.box((x,y,.216),(.047,.047,.425),WALNUT)
            m.box((x,y,.021),(.049,.049,.027),BRONZE)
            m.box((x,y,.369),(.061,.061,.027),BURL)
        m.rod((i*.266,0,.384),(i*.301,0,.384),.032,BRONZE,10)
        m.rod((i*.297,0,.384),(i*.322,0,.384),.046,EBONY,12)
    m.box((0.,0.,.402),(.552,.324,.081),BURL)
    m.box((0.,0.,.438),(.569,.348,.023),WALNUT)
    m.box((0.,0.,.466),(.558,.333,.044),LEATHER)
    for i in range(7):
        for j in range(3):
            m.ell(((i-3)*.079,(j-1)*.097,.482),(.058,.074,.014),LEATHER,1)
    for s in (-1,1):
        m.rod((s*.279,-.166,.469),(s*.279,.166,.469),.0024,GOLD,6)
        m.rod((-.279,s*.166,.469),(.279,s*.166,.469),.0024,GOLD,6)
    m.block((0.,0.,.24),(.556,.339,.48))
    return m


def keyboard(w,loc,a):
    m=Mesh()
    m.box((0,-.086,-.014),(PITCH-.001,.172,.028),SILK)
    m.box((0,-.172,-.004),(PITCH-.001,.005,.008),SILK)
    w.add('shioji/ivory',m,'arcades')
    m=Mesh()
    m.box((0,-.048,.009),(.0137,.096,.022),EBONY)
    m.box((0,-.042,.021),(.0118,.084,.006),EBONY)
    m.beam((0,-.089,.021),(0,-.096,.011),.0117,.007,EBONY)
    w.add('shioji/black',m,'arcades')
    count=0
    for key in range(21,109):
        black=key%12 in (1,3,6,8,10)
        x=(count-26+(.0 if black else .5))*PITCH
        if not black:count+=1
        part='shioji/black' if black else 'shioji/ivory'
        w.place(part,loc(x,-.134,.745),a,1,'props',TAMURA,'piano-'+str(key))
    assert count==52


def install(w,world):
    h=next(q for q in world['houses'] if q['id']==TAMURA)
    a=h['yaw']
    origin=rotpt(CENTRE,a,h['door'])
    def loc(x,y,z):return rotpt((x,y,z),a,origin)
    w.put('shioji/piano',upright(),'props',TAMURA,'arcades',7,origin,a)
    w.put('shioji/stool',bench(),'props',TAMURA,'arcades',6,loc(*STOOL),a)
    keyboard(w,loc,a)
    w.view('pianola','田村音楽教室 · 街角钢琴',loc(.636,-1.62,.001),loc(-.216,-.061,.936))
    w.light(loc(-.124,-.348,1.377),'ffd69f',7,.26)

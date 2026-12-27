"""玄関 ・ the last two metres of the walk home.

Re-use the measured doorway, collision opening and signed surname. The cladded
door slides back on its original action. The short parcel numbers on the small
vitreous enamel plates match the resident directory, in all eleven districts.
"""
from collections import Counter
from architecture import *

HINOKI=('c08047',PLANK)
SUMI=('3f3131',PLANK)
HOSHI=('fdd78c',METAL)
KIN=('b78a58',METAL)
EBONY=('302426',BRUSH)
BENGARA=('893327',BRUSH)
AI=('25415c',BRUSH)
URUSHI=('44312e',BRUSH)
MOKU=('a0472f',PLANK)
KEYAKI=('975d39',PLANK)
SHELL=('fce1b6',SCREEN)
BIWA=('ffc967',SCREEN)
JADE=('94c2b6',GLASS)
ICE=('94bed3',GLASS)
SETTINGS=(
    (SUMI,HINOKI,SHELL), (KEYAKI,SUMI,BIWA), (HINOKI,KEYAKI,ICE), (URUSHI,MOKU,SHELL),
    (AI,EBONY,JADE), (SUMI,HINOKI,BIWA), (HINOKI,SUMI,SHELL), (KEYAKI,SUMI,JADE),
    (SUMI,MOKU,ICE), (MOKU,HINOKI,SHELL), (AI,HINOKI,SHELL), (URUSHI,SUMI,BIWA),
)
BANDS=('西岬','青葉町','東浜','空見丘','船大工町','風待本町','せせらぎ町','山吹坂','白砂町','潮見台','花見台')
INKS='245589 255d52 315672 334573 34616a 246160 347a70 415e77 3e7187 376f6c 384676'.split()


def socket(m,x,y,z,r,mat):
    m.rod((x,y,z),(x,y-.012,z),r,mat,10)


def braid(m,p,q,r,mat):
    m.beam((p[0],-.031,p[1]),(q[0],-.031,q[1]),r,.015,mat)


def paper(m,x,y,z,w,h,c):
    # A cut reed, printed washi, or frosted pane in the reveal.
    m.face([(x+i*w,y,z+j*h) for i,j in ((-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5))],
           c,[(0,0),(1,0),(1,1),(0,1)])
    m.face([(x+i*w,y+.009,z+j*h) for i,j in ((.5,-.5),(-.5,-.5),(-.5,.5),(.5,.5))],
           c,[(0,0),(1,0),(1,1),(0,1)])


def asanoha(m,x,z,r,c):
    ring=[(x+r*cos(i*pi/3),z+r*sin(i*pi/3)) for i in range(6)]
    for i,a in enumerate(ring):
        b=ring[(i+1)%6]
        q=(x+(a[0]+b[0]-2*x)/3,z+(a[1]+b[1]-2*z)/3)
        for p in (a,b,(x,z)):braid(m,p,q,.0065,c)
        braid(m,a,b,.013,c)


def tracery(m,mode,wood,trim):
    if mode in (0,1):
        # Two densities of vertical timber. A lighter inner row explains
        # why the pattern seems to shift when passing the doorway.
        n=26 if mode==0 else 18
        for i in range(1,n):
            x=(i/n-.5)*1.421
            if i==n//2:continue
            m.box((x,-.023,1.368),(.022 if mode==0 else .016,.036,1.584),wood)
            if mode==0:
                m.box((x+.017,.021,1.323),(.007,.017,1.556),trim)
        for z in (.914,1.828,1.934):
            m.box((0,-.021,z),(1.431,.045,.027),wood)
        return
    if mode==2:
        for i in (-1,1):
            for j in (-1,0,1):
                x=i*.368
                h=1.329+j*.399
                a=.215
                ring=[(x,h-a),(x+.294,h),(x,h+a),(x-.294,h),(x,h-a)]
                for p,q in zip(ring,ring[1:]):braid(m,p,q,.021,wood)
                socket(m,x,-.018,h,.036,KIN)
                m.rod((x-.289,-.031,h),(x+.289,-.031,h),.008,trim,4)
            for dx in (-.261,.261):
                m.box((x+dx,-.019,1.36),(.031,.041,1.586),wood)
        return
    if mode==3:
        # A round window, two dragonfly wings and a transom in hemp-leaf joinery.
        for i in (-1,1):
            x=i*.368
            m.loop((x,-.026,1.436),.271,.022,wood,32,'y')
            m.loop((x,-.025,1.436),.229,.006,KIN,24,'y')
            for j in (-1,1):
                braid(m,(x+j*.246,.57),(x+j*.246,1.316),.012,wood)
                braid(m,(x+j*.246,1.56),(x+j*.246,1.786),.012,wood)
            for j in (-1,0,1):
                asanoha(m,x+.189*j,1.96,.106,wood)
            m.box((x,-.02,1.79),(.688,.038,.033),wood)
            for j in range(4):
                h=.721+j*.088
                m.box((x,-.019,h),(.666,.037,.015),trim)
        return
    if mode==4:
        # Stepped corners pick up the petrol-blue frame of the glass arcade.
        for j in range(1,5):
            w=.718-.059*j
            for s in (-1,1):
                x=s*w
                top=2.16-.063*j
                bottom=.558+.109*j
                braid(m,(x,bottom),(x,top),.016,wood)
                for z in (bottom,top):
                    braid(m,(x,z),(s*(.11+.068*j),z),.022,wood)
                    socket(m,s*(.116+.068*j),-.033,z,.016,KIN)
        for s in (-1,1):
            for i in range(1,5):
                x=s*.074*i
                z=1.34+.036*i
                m.face([(x,-.016,z-.164),(x+.047,-.016,z),(x,-.016,z+.164),(x-.047,-.016,z)],
                       (BIWA,ICE,SHELL,JADE)[i-1])
                braid(m,(x,.631),(x,z-.164),.012,wood)
                braid(m,(x,z+.164),(x,2.166),.012,wood)
        return
    # Crossed lattices and low snow-viewing lights.
    for i in range(1,8):
        m.box(((i-4)*.179,-.022,1.326),(.022,.035,1.548),wood)
    for i in range(1,10):
        if i not in (2,7,8):
            m.box((0,-.026,.536+i*.162),(1.404,.029,.016),wood)
    for s in (-1,1):
        for i in range(1,4):
            asanoha(m,s*.179*i,1.754,.094,trim)


def joinery(index):
    m=Mesh()
    wood,trim,glaze=SETTINGS[index]
    # A 1.56 m sliding assembly has two visible leaves, a low solid kick
    # panel and bronze flush pulls to clear the mailbox in the pocket.
    for s in (-1,1):
        x=s*.369
        paper(m,x,.0,1.346,.707,1.607,glaze)
        m.box((x,.004,.29),(.714,.06,.479),trim)
        if index%2==0:
            for j in range(9):
                m.box((x+(j-4)*.073,-.028,.291),(.068,.018,.387),wood)
        else:
            m.box((x,-.024,.299),(.628,.024,.391),wood)
            m.box((x,-.037,.299),(.572,.01,.338),trim)
            m.box((x,-.043,.299),(.549,.007,.319),wood)
        for z in (.127,.451):
            m.box((x,-.046,z),(.604,.006,.009),KIN if index%3==2 else trim)
    tracery(m,index%6,wood,trim)
    for x,b in ((-.738,.078),(0.,.056),(.738,.078)):
        m.box((x,0,1.125),(b,.097,2.244),wood)
    # The bottom stile travels over the continuous recessed genkan track.
    # Its origin remains the room datum. The tile is 92 mm below it.
    m.box((0,0,-.033),(1.556,.091,.116),wood)
    m.box((0,-.046,-.052),(1.54,.007,.009),trim)
    for z,h in ((.038,.073),(.535,.086),(2.154,.064),(2.212,.062)):
        m.box((0,-.001,z),(1.564,.097,h),wood)
    for z in (.037,.501,2.178):
        m.box((0,-.053,z),(1.513,.01,.011),KIN)
    side=1. if index%2==0 else -1.
    x=.661*side
    for j in (-1.,1.):
        y=.039*j
        m.box((x,y,1.008),(.086,.031,.307),EBONY)
        m.box((x,y*1.221,1.008),(.062,.016,.267),KIN)
        m.box((x,y*1.314,1.009),(.041,.012,.203),EBONY)
        m.post(x,y*1.463,.898,.224,.007,HOSHI,7)
    socket(m,x,-.042,.791,.031,KIN)
    m.box((x,-.056,.794),(.006,.007,.036),EBONY)
    return m


def restore(sheet,measure,h):
    """Move only the existing plaque and its ink. The originals stay on
    the film stock. A short lintel on the other side carries a new number."""
    _,start,n,_,bounds=measure
    verts=np.frombuffer(sheet,dtype=VERT,offset=start,count=n)
    plate=verts['p'][:28]
    assert np.array_equal(np.flatnonzero(verts['c'][:,3]==PRINT),np.arange(24,28)),h['id']
    assert np.allclose(plate.mean(0)[2],1.665,atol=.003)
    plate[:,0]+=(-1.141-plate[:24,0].mean())
    plate[:,2]+=.044
    bounds[:]=rnd(np.r_[verts['p'].min(0),verts['p'].max(0)])
    return bytes(verts['c'][28,:3]).hex()


def faceplate(k):
    m=Mesh()
    body=INKS[k]
    # Ceramic back plate and a small hinge cover for the electric meter.
    m.box((1.144,-.111,1.818),(.387,.071,.266),SUMI)
    m.box((1.144,-.155,1.818),(.361,.034,.244),KIN)
    m.box((1.144,-.177,1.818),(.348,.016,.231),body)
    print_at(m,(1.144,-.188,1.864),.317,.105,BANDS[k],'fff4df',body,'sign',mode='bare')
    m.box((1.144,-.189,1.754),(.306,.01,.089),EBONY)
    for s in (-1,1):
        for t in (-1,1):
            socket(m,1.144+s*.162,-.181,1.818+.093*t,.007,HOSHI)
        m.box((-1.141+.124*s,-.142,1.709),(.023,.111,.405),MOKU if k%2==0 else URUSHI)
        m.box((-1.141,-.155,1.709+s*.197),(.273,.102,.026),URUSHI)
        socket(m,-1.141+.121*s,-.192,1.71,.009,HOSHI)
    for j in range(7):
        m.box((1.211,-.299,1.164+j*.015),(.218,.018,.007),IRON)
    m.box((1.21,-.303,1.53),(.315,.087,.021),PANEL)
    m.box((1.211,-.319,1.425),(.165,.032,.063),EBONY)
    for k in range(5):
        x=1.153+k*.028
        m.box((x,-.337,1.425),(.023,.012,.036),HOSHI if k==4 else 'e4e1d7')
        m.box((x,-.344,1.425),(.011,.004,.012),EBONY)
    for s in (-1,1):
        x=1.21+.145*s
        socket(m,x,-.294,1.127,.007,SILVER)
        socket(m,x,-.294,1.567,.007,SILVER)
    for z in (.219,.786):
        m.post(1.21,-.219,z,.023,.033,IRON,8)
    return m


def letterbox(color,index):
    m=Mesh()
    # Letter flap, waterproof lip and hinges. A small house sparrow, a
    # folded newspaper or an incoming postcard, picked per household.
    x=-1.327
    c=ink(color,METAL)
    m.box((x,-.21,1.182),(.483,.26,.029),c)
    m.box((x,-.346,1.163),(.461,.027,.046),c)
    m.box((x,-.326,1.108),(.368,.042,.019),KIN)
    for side in (-1,1):
        socket(m,x-.202*side,-.304,.866,.009,KIN)
        socket(m,x-.202*side,-.304,1.129,.009,KIN)
    # Small, physical postal emblem.
    for z in (1.008,1.022):
        m.box((x,-.314,z),(.071,.012,.007),'fff0cf')
    m.box((x,-.314,.992),(.008,.011,.031),'fff0cf')
    socket(m,x+.166,-.304,.955,.024,KIN)
    m.box((x+.166,-.317,.955),(.006,.008,.026),EBONY)
    if index%3==1:
        for j in range(7):
            y=-.327-j*.004
            m.box((x+.023,y,1.096+j*.008),(.18,.006,.063),'f6eeda')
        for i in range(3):
            m.box((x-.005,-.358,1.126+i*.01),(.084,.008,.004),DARK)
        m.box((x+.097,-.358,1.139),(.026,.008,.03),BENGARA)
    elif index%3==2:
        m.rod((x-.107,-.359,1.091),(x+.104,-.359,1.091),.037,'eee3cb',10)
        m.rod((x-.022,-.359,1.091),(x+.026,-.359,1.091),.038,BENGARA,10)
        m.rod((x+.099,-.359,1.091),(x+.107,-.359,1.091),.027,SUMI,10)
    return m


def digit(ch):
    m=Mesh()
    print_at(m,(0,0,0),.036,.074,ch,'fff2df','302426','sign',mode='bare')
    return m


def build(w,world,folder):
    homes={h['id']:h for h in world['houses'] if h['use']=='home'}
    # The address printed at the door must match the travel book exactly.
    assert all(len(zone)<=8 for zone in homes)
    sheets={}
    census=Counter()
    for r in world['instances']:
        key,zone=r[0],r[9]
        if zone not in homes:continue
        h=homes[zone]
        style=seed('建具',zone)%len(SETTINGS)
        if key in ('door/wood','door/steel'):
            name='joinery/panel'+str(style)
            if not w.has(name):w.add(name,joinery(style),'arcades',5)
            r[0]=name
            world['stats']['triangles']+=w.meshes[name][3]-world['meshes'][key][3]
            census['doors']+=1
        elif key=='address/'+zone:
            meta=world['meshes'][key]
            name=meta[0]
            if name not in sheets:
                sheets[name]=np.memmap(folder/(name+'.kz'),mode='r+',dtype='u1')
            color=restore(sheets[name],meta,h)
            scale=r[5:8]
            pivot=rotpt((0.,-D,0.),r[4],r[1:4],scale)
            def place(key,make,off=(0.,0.,0.)):
                if not w.has(key):w.add(key,make(),'arcades',False)
                w.place(key,rotpt(off,r[4],pivot,scale),r[4],scale,'props',zone)
            k=BANDS.index(h['district'])
            place('joinery/district'+str(k),lambda:faceplate(k))
            var=seed('葉書',zone)%3
            place(f'joinery/post-{color}-{var}',lambda:letterbox(color,var))
            for i,ch in enumerate(zone):
                place('joinery/no-'+ch,lambda:digit(ch),((i-(len(zone)-1)/2)*.036+1.144,-.196,1.754))
            census['plates']+=1
    for s in sheets.values():s.flush()
    assert census['doors']==census['plates']==len(homes),census
    print('Entry kits',census)

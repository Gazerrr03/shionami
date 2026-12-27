"""窓辺 ・ everyday life at the raised sill of a 風待町 house.

Widths come from the actual pair of ground floor openings. Sliding shades
remain outside the display. Inhabitants with privacy screens can put their
plants and small craft between lattice and rail.
"""
from sumika import *
from tsubaki import blade
from plants import bloom
from rooms import books

PORCELAIN=('f4f3df',BRUSH)
LACQUER=('34445c',BRUSH)
SILT=('674631',DIRT)
SANDAL=('c98e68',PLANK)
BRANCH=('665332',PLANK)
STEMS='428444 89b32d 88ac4b 416431 306748 558449 3b734d'.split()
FLOWERS='fffdcc f67367 e84950 ffa031 b091e2 5586cb fffff9'.split()
POTS='e1e8db ca4531 e1996b c8895f 4c8193 296761 98b467 f09e53'.split()
EAVE='412932 623f35 885741 4f4042'.split()


def screen(mode):
    m=Mesh()
    # Cotton-paper panes, two plain wood strips and a waist at the low
    # viewing light. Width one metre, stretched on the installed opening.
    c=(URUSHI,KEYAKI,AI,MOKU)[mode]
    n=(8,12,9,8)[mode]
    for j in range(1,n):
        x=j/n-.5
        m.box((x,-.027,.73),(.009,.028,1.43),c,bottom=False)
    for i in range(1,10):
        if mode==0 and i%2==1:continue
        if mode==1 and i in (2,3,4,7):continue
        if mode==2 and i in (1,3,7):continue
        m.box((0,-.023,.146*i),(.995,.023,.016 if i!=3 else .027),c)
    if mode==3:
        for i in range(8):
            for j in range(2):
                x=(i-3.5)*.125
                h=.218+j*1.023
                m.face([(x,-.012,h+.052),(x-.043,-.012,h),(x,-.012,h-.052),(x+.043,-.012,h)],
                       BIWA if i%2 else JADE)
    return m


def bracket(mode):
    """Shallow guard rail, doubled bronze brackets, edge board and brass screws."""
    m=Mesh()
    c=(IRON,HINOKI,URUSHI,BRONZE,KEYAKI)[mode]
    for side in (-1,1):
        x=side*.476
        m.box((x,-.2,-.116),(.027,.355,.047),c)
        m.box((x,-.327,.072),(.021,.041,.381),c)
        m.rod((x,-.341,.025),(x,-.102,-.284),.015,c,6)
        m.rod((x,-.061,-.281),(x,-.134,-.281),.018,KIN,8)
        m.box((x,-.117,-.187),(.061,.043,.232),c)
        m.rod((x,-.326,.239),(x,-.117,.273),.016,c,6)
        m.box((x,-.169,.179),(.019,.138,.04),c)
    for z in (.043,.222):
        m.box((0,-.328,z),(.976,.049,.03),c)
        for s in (-1,1):
            socket(m,.475*s,-.354,z,.009,KIN)
    if mode<2:
        for j in range(17):
            m.box(((j-8)*.053,-.327,.137),(.009,.027,.183),c)
    elif mode==2:
        for j in (-1,0,1):
            m.box((0,-.336,.129+j*.043),(.972,.027,.012),c)
    elif mode==3:
        for j in range(-4,5):
            m.loop((.102*j,-.333,.13),.043,.0055,KIN,14,'y',4)
    else:
        for j in range(-6,7):
            m.box((.068*j,-.331,.131),(.026,.033,.184),c)
    return m


def azalea(m,x,y,r,c,variant):
    a=r.uniform(.067,.096)
    h=r.uniform(.097,.161)
    pot=r.choice(POTS)
    m.post(x,y,0,h,a*.667,pot,12,a)
    m.post(x,y,h*.74,h*.14,a*1.057,pot,12)
    m.post(x,y,h,.005,a*.92,SILT,12)
    for i in range(6):
        p=(x+r.uniform(-.043,.043),y+r.uniform(-.027,.028),h)
        q=(p[0]+r.uniform(-.096,.096),p[1]-.052*r.random(),h+r.uniform(.124,.366))
        m.rod(p,q,.0038,BRANCH,4)
        for j in range(5):
            center=along(p,q,.089+.146*j)
            angle=j*2.34+variant
            blade(m,center,angle,r.uniform(-.52,.87),r.uniform(.05,.125),r.uniform(.018,.047),r.choice(STEMS))
        if i%3!=0 or variant%2:
            bloom(m,q,r.uniform(.036,.069),c,r,5)


def vessels(k):
    r=rng('春の棚',k)
    m=Mesh()
    if k in (0,1,2,3):
        # Never put high flower stems through the lintel. The boxes bolt
        # directly to the existing ledge.
        for j in range(4):
            hue=FLOWERS[(j+k)%7] if k==1 else FLOWERS[2*k]
            azalea(m,(j-1.5)*.279,-.174,r,hue,k+j)
    if k in (4,5):
        # Miniature rice-fish pond, lotus leaves, a trailing blossom and a
        # tiny wooden dipper. The small surface is thin hand-blown glass.
        for i in (-1,1):
            a=i*.389
            c='376778' if i==1 else '966542'
            m.post(a,-.17,.002,.146,.088,c,22,.129)
            m.post(a,-.17,.148,.006,.121,('73c2d4',CRYSTAL),24)
            m.loop((a,-.17,.151),.127,.009,PORCELAIN,20)
            for j in range(4):
                x=a+.059*sin(j*2.391)
                y=-.156+.051*cos(j*2.391)
                m.post(x,y,.154,.004,.038,r.choice(STEMS),10)
                if j%3==0:
                    m.rod((x,y,.144),(x,y,.228),.003,BRANCH,4)
                    bloom(m,(x,y,.226),.046,'ffbcc8' if k==4 else 'fffcf2',r,8)
        azalea(m,.011,-.16,r,'9d7be8',3)
        m.rod((-.213,-.261,.004),(.178,-.283,.019),.009,SANDAL,7)
        m.post(.179,-.283,.008,.042,.033,HINOKI)
    if k==6:
        # A fishing household mends net floats over the breakwater.
        for j in range(7):
            u=(j-3)*.148
            a=.051+.024*r.random()
            c=r.choice(['53889e','76d4c7','81ad73','3890b2'])
            m.ell((u,-.143,a),(a,a,a),ink(c,METAL),2)
            for axis in 'xyz':m.loop((u,-.143,a),a+.002,.004,SANDAL,16,axis)
            m.post(u,-.143,2*a,.019,.024,BRONZE)
            m.loop((u,-.143,2*a+.028),.019,.003,SANDAL,10,'y')
        for j in range(3):
            m.loop((.298,-.191,.19+j*.009),.09,.007,HINOKI,18)
        azalea(m,-.626,-.176,r,'fffaaf',1)
    if k==7:
        # The little red and white tags are half price tickets at the
        # neighbourhood book exchange.
        m.box((0,-.17,.087),(1.063,.207,.174),HINOKI)
        books(m,0,-.168,.175,.918,17,r)
        for j in range(4):
            for i in range(3):
                m.box(((j-1.5)*.251,-.261-.01*i,.13-i*.033),(.185,.041,.02),
                      PORCELAIN if i==0 else BENGARA if i==1 else SUMI)
        for s in (-1,1):
            m.box((.493*s,-.177,.279),(.042,.199,.356),KEYAKI)
    if k in (8,9):
        # Hand painted cylinders and small glazed bottles.
        for i in range(6):
            x=(i-2.5)*.192
            h=r.uniform(.117,.218)
            c=ink(POTS[(k+i*7)%8],BRUSH)
            m.post(x,-.186,0,h*.58,.052,c,14,.083)
            m.post(x,-.186,h*.58,h*.36,.083,c,14,.034)
            m.post(x,-.186,h*.94,h*.24,.034,c,12,.056)
            for j in range(3):
                m.loop((x,-.186,(.345+.079*j)*h),.075+j*.003,.003,PORCELAIN,16)
            if (i+k)%2:
                q=(x+r.uniform(-.076,.076),-.161,h+.213)
                m.rod((x,-.186,h*1.071),q,.004,BRANCH,5)
                bloom(m,q,.068,FLOWERS[i],r)
    return m


def cloth(mode):
    m=Mesh()
    # A light café curtain, hemmed with a sashiko edge, inside the reveal.
    c=['ffedcd','eecea1','f1e6d5','c9dbdb'][mode]
    h=[.278,.343,.229,.471][mode]
    def at(t,z):
        f=t*tau*12
        return t-.5,.13+.025*cos(f),1.45-h+.017*sin(f*.5)+z
    for j in range(72):
        t=j/72
        s=(j+1)/72
        m.face([at(t,0),at(s,0),at(s,h),at(t,h)],ink(shade(c,1.+.12*sin(t*66)),BRUSH))
        for z in (.017,.037):
            m.face([(x,y-.002,v) for x,y,v in (at(t,z),at(s,z),at(s,z+.009),at(t,z+.009))],
                   [MOKU,AI,KEYAKI,BRONZE][mode])
    return m


def build(w,raw,folder):
    homes={h['id']:h for h in raw['houses'] if h['use']=='home'}
    screens={v[9] for v in w.records if v[0].startswith('facade/shade') and v[9] in homes and
             v[3]-homes[v[9]]['origin'][2]<2.66}
    sheets={}
    cache={}
    def openings(h):
        key=h['kit']+'/shell'
        if key not in cache:
            pack,start,n=raw['meshes'][key][:3]
            if pack not in sheets:sheets[pack]=np.memmap(folder/(pack+'.kz'),dtype='u1',mode='r')
            v=np.frombuffer(sheets[pack],dtype=VERT,count=n,offset=start)
            p=v['p']
            idx=(abs(p[:,1]+D)<.001)&(p[:,2]<2.41)&np.isin(v['c'][:,3],(GLASS,SCREEN))
            points=np.flatnonzero(idx)
            spans=[]
            for chunk in points.reshape(-1,4):
                u=p[chunk,0]
                spans.append((float(np.mean(u)),float(np.ptp(u)),int(v['c'][chunk[0],3])))
            assert len(spans)==2,key
            cache[key]=spans
        return cache[key]
    census=Counter()
    for zone,h in homes.items():
        r=rng('窓辺',zone)
        yaw=h['yaw']
        k=int(h['kit'].split('/')[-1])
        sx,sy=h['dims'][0]/8.64,h['dims'][1]/9.36
        def furnish(tag,which,fn,width=1.,z=.764):
            name='mado/'+tag+str(which)
            if not w.has(name):w.add(name,fn(which),'arcades',5)
            p=rotpt((x,-D,z),yaw,h['origin'],(sx,sy,1.))
            w.place(name,p,yaw,(width*sx,sy,1.),'props',zone)
            census[tag]+=1
        boxes=0
        for x,L,pane in openings(h):
            # The right-hand reed screen can hang all the way to the planter.
            if zone in screens and x>0:continue
            if pane==SCREEN and k%7!=3:
                furnish('screen',r.randrange(4),screen,L,.81)
            elif pane==GLASS and r.random()<.526:
                furnish('cloth',r.randrange(4),cloth,L,.81)
            if boxes or r.random()>(.69 if x<0 else .51):continue
            kind=r.choice(dict(reader=[7,2],teacher=[7,0],student=[7,2],angler=[6,4],carver=[9,8],
                               artist=[8,6,9],florist=[0,1,2],gardener=[3,4,5]).get(h['work'],[0,1,2,3,4,5,8,9]))
            furnish('sill',kind,vessels)
            if r.random()<.693:furnish('rail',r.randrange(5),bracket,L+.211)
            boxes+=1
    print('Home windows',len(cache),census)

"""A short crossing to the former island school.

The negative and positive ends of the route are the actual berths. On each
leg a clamped cubic is resampled in metres. Harbour speed depends on lateral
acceleration, distance to berth and stopping distance. The same samples are
used for traffic, the camera and the sweep of the full ferry hull.
"""
from scipy.interpolate import CubicSpline
from shapely import distance, polygons, points
from shapely.geometry import LineString, Polygon
from motion import norm_route, mount, sample
from port import *
from clubrooms import Interior

WHARF = pt(-27, SHORE+.34, 0)
BEARING = .429*yaw_at(-27, SHORE)
ORIGIN = (86., -558., 0.)
TOP = 6.12
DWELL = 17.6


def quay(x, y, z=2.4):
    return rotpt((x,y,z), BEARING, WHARF)


def island(x, y, z=TOP):
    return ORIGIN[0]-x, ORIGIN[1]-y, z


def course():
    town = quay(14.88, -76.99)[:2]
    school = island(0,-36.48)[:2]
    out = [town, quay(2.32,-76.99)[:2], quay(-10.45,-77.17)[:2],
           (-33.3,-117.6), (-46.436,-138.6), (-45.24,-163.2), (-30.8,-215.34),
           (-28.32,-249.), (-20.12,-318.), (-4.,-383.), (6.,-448.5), (9.,-482.),
           (21.,-506.24), (40.2,-518.1), (58.,-521.21), school]
    home = [school, (106.4,-521.24), (124.,-518.43), (146.,-506.3), (163.,-485.),
            (170.,-458.), (151.4,-410.), (104.2,-384.3), (37.,-362.4), (5.23,-330.7),
            (-11.8,-276.5), (-22.5,-240.2), (-28.1,-216.), (-29.25,-176.42),
            (-21.5,-150.72), (-3.2,-125.2), (20.,-113.3), (43.18,-109.1),
            (69.,-102.2), (85.,-87.81), (81.4,-68.13), (67.3,-64.82),
            (48.18,-76.3), quay(43.06,-75.77)[:2], quay(28.49,-76.99)[:2], town]
    return out, home


def passage(knots, a, b):
    ctrl = np.array(knots)
    u = np.r_[0.,np.cumsum(np.linalg.norm(np.diff(ctrl,axis=0),axis=1))]
    cubic = CubicSpline(u, ctrl, bc_type=((1,[cos(a),sin(a)]),(1,[cos(b),sin(b)])))
    params = np.linspace(0.,u[-1],ceil(u[-1]/.33)+1)
    x,y = cubic(params).T
    dx,dy = cubic(params,1).T
    hx,hy = cubic(params,2).T
    theta = np.arctan2(dy,dx)
    ds = np.hypot(np.diff(x),np.diff(y))
    s = np.r_[0.,np.cumsum(ds)]
    # Port thrusters hold the vessel off the pier whilst the stern swings
    # clear. Feather in and out before the line handlers take the boat.
    sides = (BEARING,pi) if a!=0. else (pi,BEARING)
    for u,axis in zip((s,s[-1]-s),sides):
        relief = np.clip(u/10.1,0.,1.) * np.clip((66.-u)/19.,0.,1.)
        d = (1.87 if axis==BEARING else 1.53)*relief**2*(3.-2.*relief)
        x+=d*sin(axis)
        y-=d*cos(axis)
    ds = np.hypot(np.diff(x),np.diff(y))
    s = np.r_[0.,np.cumsum(ds)]
    curvature = (dx*hy-dy*hx)/((dx*dx+dy*dy)**1.5)
    # Slow in shallow water. Limit both lateral acceleration and yaw rate,
    # then sweep in both directions to reduce speed ahead of tight bends.
    k = np.maximum(1e-7,abs(curvature))
    v = np.minimum(np.sqrt(.293/k),.099/k)
    v = np.minimum(v, np.interp(y,[-510,-491,-413,-236,-146,-94],[2.12,3.55,7.93,7.61,4.28,2.39]))
    v[0]=v[-1]=0.
    for j,d in enumerate(ds):
        v[j+1]=min(v[j+1],sqrt(v[j]**2+2*d*.295))
    for j in reversed(range(len(ds))):
        v[j]=min(v[j],sqrt(v[j+1]**2+2*ds[j]*.247))
    t = np.r_[0.,np.cumsum(2*ds/(v[1:]+v[:-1]))]
    return np.stack((t,x,y,.034+0*t,theta,s,v), axis=1)


def schedule():
    out,home = course()
    away = BEARING + pi
    rows = []
    speeds = []
    stops = []
    for leg in (passage(out,away,0.), passage(home,0.,away)):
        t0 = rows[-1][0] if rows else 0.
        t1 = t0+DWELL
        s0 = rows[-1][-1] if rows else 0.
        if not rows:
            rows.append([t0,*leg[0,1:5],s0])
            speeds.append(0.)
        for t,x,y,z,a,s,v in leg:
            rows.append([t1+t,x,y,z,a,s0+s])
            speeds.append(v)
        stops.append({'arrive':round(t0,5),'leave':round(t1,5),'end':round(rows[-1][0],5),
                      'metres':round(leg[-1,5],3)})
    path = norm_route(rows)
    for row,speed in zip(path,speeds):
        row.append(round(float(speed),5))
    return path,stops


def clearance(path, verbose=False):
    # Sweep multiple copies of the actual flared outline, including rubbing
    # strakes. Test against the continuous sailing courses, not just a frame.
    data = np.asarray(path)
    x,y,a = [data[:,j,None] for j in (1,2,4)]
    c,s = np.cos(a),np.sin(a)
    stations = [(-17.41,2.07),(-16.72,3.77),(-13.48,4.45),(12.83,4.45),(15.8,3.69),(17.63,.452)]
    u,v = np.array(stations+[(u,-v) for u,v in reversed(stations)]).T
    hull = polygons(np.stack((x+u*c-v*s, y+u*s+v*c),axis=2))
    coast = pt(-74.16,SHORE+.338,0)[:2]
    barriers = {
        'town':(Polygon([quay(x,y) for x in (0,29.85) for y in ((-72.09,-66.7) if x==0 else (-66.7,-72.09))]),0.),
        'island':(LineString([island(x,-31.35) for x in (-21.6,21.6)]),.04),
        'light':(LineString([coast,(-69.81,-147.),(-100.8,-179.25)]),6.06),
        'sail':(LineString([(174+163*cos(a),-149+30*sin(a)) for a in steps(0,tau,.008)]),6.45),
        'buoy':(points([(-173+41*j,-205-15.238*sin(j*.281)) for j in range(11)]),.38),
        'fleet':(points([(34.731,-313.308),(89.098,-314.076)]),9.51),
        'walk':(Polygon([quay(x,y) for x in (-4.78,4.78) for y in ((-69.84,0.) if x<0 else (0.,-69.84))]),0.),
    }
    margins = {}
    for name,(barrier,padding) in barriers.items():
        if isinstance(barrier,np.ndarray):
            margin = np.min(distance(hull[:,None],barrier),axis=1)-padding
        else:
            margin = distance(hull,barrier)-padding
        k = int(np.argmin(margin))
        margins[name] = round(float(margin[k]),3)
        if verbose:
            print(name,margins[name],data[k,:].round(2))
    return margins


class Wharf(Interior):
    """The quay and classrooms use the same local frame as a shop."""
    def __init__(self, world, code, center, yaw):
        super().__init__(world,dict(center=center,yaw=yaw,id=code),code)

    def fix(self, key, mesh, p=(0,0,0), a=0., layer='craft', ao=7):
        self.w.put('tide/'+self.code+'/'+key,mesh,layer,self.site['id'],
                   'ocean',ao,self.pt(p),self.site['yaw']+a)


MIZU = ('267e83',METAL)
ROPE = 'dbc797'
WARM = ('ffd77c',LIGHT)
PETROL = '183956'
ICE = 'e5f5f1'
AZURE = '347ac3'
SHELL = ('eee6cd',LIME)
OCHRE = ('e5a543',METAL)
BRASSWARE = ('b19462',METAL)
FLAX = ('f3ead2',BRUSH)
SILK = ('f27247',BRUSH)


def mooring(m, x, y, z):
    # Cast bitt and figure-of-eight coils on the quay.
    with m.at((x,y,z)):
        m.box((0,0,.062),(.669,.36,.124),IRON)
        for s in (-1,1):
            m.post(s*.18,0,.093,.411,.098,PETROL,12)
            m.post(s*.18,0,.466,.07,.143,OCHRE,12)
        for j in range(5):
            m.line([(.298*sin(a),.127*sin(2*a),.157+.047*j+.021*cos(a))
                    for a in steps(0,tau,.23)],.023,ROPE,5)
        m.block((0,0,.251),(.63,.273,.502))


def passenger_gate(m,x,y,z,direction):
    # Y negative towards the hull. The queue runs back to the yellow studs.
    with m.at((x,y,z)):
        for s in (-1,1):
            m.box((s*1.362,0,1.481),(.148,.149,2.962),MIZU,False)
            m.box((s*1.362,0,.193),(.292,.254,.386),PETROL,False)
            m.box((s*1.362,0,2.935),(.164,.189,.384),OCHRE)
            m.rod((s*1.362,0,2.323),(s*1.362,.591,3.118),.045,MIZU)
            m.box((s*1.272,.416,.86),(.088,.946,.641),ICE)
            m.rod((s*1.272,0,1.17),(s*1.272,.951,1.17),.041,MIZU)
            m.post(s*1.272,.935,.018,1.152,.042,MIZU)
            m.block((s*1.272,.466,.565),(.115,.937,1.13))
            m.box((s*1.09,1.25,.017),(.061,2.26,.013),PALE)
        m.box((0,0,2.836),(3.17,.186,.67),PETROL)
        m.box((0,.065,3.189),(3.369,.978,.104),MIZU)
        m.box((0,.066,3.242),(3.368,.98,.014),ICE)
        for u in steps(-1.514,1.514,.294):
            m.box((u,.065,3.27),(.023,.971,.057),TEAL)
        with m.at((0,.102,2.837),pi):
            print_at(m,(0,0,0),3.032,.551,direction+' 行き',PALE,PETROL,mode='bare',lit=True)
        print_at(m,(0,-.101,2.834),2.979,.531,'下船口',PALE,PETROL,mode='bare',lit=True)
        for u in steps(-.94,.94,.303):
            for v in range(3):
                m.box((u,.647+.085*v,.028),(.255,.046,.034),OCHRE)
        m.face([(-.25,1.73,.021),(0,1.449,.021),(.25,1.73,.021),(.085,1.73,.021),
                (.085,2.116,.021),(-.085,2.116,.021),(-.085,1.73,.021)],PALE)


def harbour_side(w):
    t = Wharf(w,'minato',WHARF,BEARING)
    m = Mesh()
    # The pier leaves a curved quay obliquely. Cover the tapered gap at
    # its east corner with an actual anti-slip steel transition plate.
    m.box((0,.681,2.384),(9.433,4.733,.152),('939b98',METAL),True)
    for u in steps(-4.62,4.62,.103):
        m.box((u,.672,2.466),(.036,4.617,.012),SILVER)
    passenger_gate(m,20.08,-71.452,2.417,'沖の島')
    for j in range(4):
        x=3.39+j*4.186
        mooring(m,x,-71.45,2.417)
    for n in range(10):
        u=1.1+3.014*n
        if abs(u-20.08)>1.337:
            m.box((u,-71.733,2.449),(1.49,.247,.043),OCHRE)
    # Fascia and skylight strips under the old covered waiting shed.
    for x in (-3.22,4.013):
        m.box((x,-25.141,5.491),(.15,36.575,.409),TEAL)
        m.box((x,-25.141,5.53),(.164,36.617,.111),ICE)
        for y in steps(-42,-8,6.831):
            for f in (-1,1):
                m.beam((x,y,4.429),(x,y+f*1.203,5.36),.143,.116,TEAL)
                m.beam((x,y,4.74),(.391+(x-.391)*.64,y,5.61),.114,.132,WHITE)
    for i,y in enumerate(steps(-42,-8,6.831)):
        m.box((.39,y,5.556),(7.44,.16,.212),TEAL)
        m.box((.39,y,5.355),(1.885,.288,.093),PETROL)
        m.box((.39,y,5.292),(1.785,.235,.07),WARM)
        t.light((.39,y,5.19),'ffe6ba',66,.73)
    for i in range(29):
        y = -3.15-2.153*i
        for x in (-1.101,1.102):
            m.box((x,y,2.428),(.067,.917,.008),OCHRE)
    for y in (-16.8,-38.7,-48.139):
        for f in (-1,1):
            with m.at((-.52*f,y,2.433),pi if f==-1 else 0):
                m.box((0,0,0),(.117,.62,.009),ICE)
                m.face([(-.298,-.289,.004),(0,-.662,.004),(.298,-.289,.004)],ICE)
    # Enamel route board and a little pigeonhole for ticket stubs.
    with m.at((3.427,-17.723,2.417),-pi/2):
        for f in (-1,1):
            m.box((f*1.283,0,1.13),(.142,.121,2.26),TEAL,False)
        m.box((0,0,1.441),(2.611,.136,1.868),MIZU,False)
        m.box((0,-.076,1.441),(2.467,.053,1.74),ICE)
        print_at(m,(0,-.106,2.063),2.43,.426,'風待港　⇄　沖の島',PALE,PETROL,lit=True)
        m.box((0,-.109,1.538),(1.824,.02,.051),VERMILION)
        for x in (-.92,.92):
            m.rod((x,-.117,1.533),(x,-.146,1.533),.116,PETROL,20)
            m.rod((x,-.146,1.533),(x,-.154,1.533),.074,PALE,18)
        for j in range(5):
            m.box((-.402,-.111,1.24-j*.106),(1.303-.064*j,.016,.023),INDIGO)
            for k in range(3):
                m.box((.48+k*.219,-.111,1.24-j*.106),(.158,.017,.034),TEAL)
        m.box((-1.091,-.313,.818),(.413,.48,.59),VERMILION,False)
        m.box((-1.091,-.558,.924),(.32,.019,.077),IRON)
    with m.at((3.442,-34.821,2.413),-pi/2):
        bench(m,0,0,0,2.26)
    t.local('traveller',119,(3.477,-34.326,2.893),-pi/2,True,.998)
    t.local('station',120,(17.869,-70.397,2.418),-2.3)
    t.fix('queue',m)
    t.light((20.08,-70.92,5.01),'ffca8d',104,.42)
    w.view('minato','風待港 · 連絡船',quay(2.13,-59.48),quay(16.3,-76.42,6.284))


def outfit_liner(w,raw):
    # Keep the actor's bind transform stable for individual kit export.
    ship = next(q for q in raw['actors'] if q['id']=='liner')
    m = Mesh()
    deck = ('b89871',PLANK)
    m.box((13.119,0,2.448),(4.636,6.711,.017),deck)
    m.box((-10.733,0,5.403),(4.314,6.98,.033),deck)
    for j in range(23):
        y = (j-11)*.294
        m.box((13.119,y,2.46),(4.634,.007,.006),BLACKWOOD)
        m.box((-10.74,y,5.422),(4.286,.009,.006),BLACKWOOD)
    for s in (-1,1):
        pts=[(12.261,s*4.148,2.47),(13.776,s*3.945,2.47),
             (15.533,s*3.428,2.47),(16.51,s*1.801,2.47),(17.25,s*.282,2.47)]
        parapet(m,pts,1.084,ICE,.577,.056,False)
        for a,b in pairs(pts):
            m.rod(vadd(a,(0,0,1.082)),vadd(b,(0,0,1.082)),.043,CEDAR,8)
            m.rod(vadd(a,(0,0,.293)),vadd(b,(0,0,.293)),.017,SILVER,5)
        m.post(13.24,s*3.742,2.49,1.468,.061,ICE,9)
        m.post(13.24,s*3.742,3.902,.164,.11,('fb513b' if s>0 else '33ff9f',LIGHT),12)
        m.post(13.24,s*3.742,4.065,.039,.128,TEAL,12)
        ring_buoy(m,12.143,s*4.059,3.04,.302)
        m.box((14.663,s*1.25,2.49),(1.783,.459,.093),PETROL)
        for i in range(5):
            m.line([(14.665+.744*cos(a),s*1.25+.218*sin(a),2.733+i*.042)
                    for a in steps(0,tau,.238)],.025,ROPE)
        # Life rafts on davits and reading lights.
        for k in range(3):
            with m.at((-12.805,s*(.615+.973*k),5.43)):
                m.post(0,0,0,.934,.041,ICE,7)
        for x in (-8.864, -1.114, 5.613):
            with m.at((x,s*3.212,7.95)):
                for u in (-.57,.57):
                    m.box((u,0,.006),(.075,.55,.523),MIZU)
                m.rod((-.77,0,.248),(.77,0,.248),.262,ICE,10)
                for u in (-.555,.555):
                    m.rod((u-.042,0,.248),(u+.042,0,.248),.271,'df6a3f',10)
    parapet(m,[(-12.827,u,5.486) for u in steps(-3.616,3.616,1.519)],.884,ICE,.441,.054,False)
    m.rod((-12.83,-3.674,6.415),(-12.83,3.674,6.415),.062,CEDAR,9)
    # Saloon doors, brass wheels and two different ship names on the lintels.
    for x,z,a,name in ((10.711,2.46,pi/2,'風待丸'),(-8.563,5.41,-pi/2,'展望デッキ')):
        with m.at((x,0,z),a):
            m.box((0,.017,1.061),(1.167,.068,2.122),PETROL)
            m.box((0,-.032,1.06),(1.003,.061,2.049),MIZU)
            m.rod((0,-.065,1.489),(0,-.129,1.489),.349,BRASSWARE,24)
            m.rod((0,-.13,1.489),(0,-.135,1.489),.295,('5796a8',GLASS),24)
            for u,v in circle(8):
                m.rod((u*.325,-.128,1.489+v*.325),(u*.325,-.145,1.489+v*.325),.021,PETROL,6)
            m.loop((-.293,-.127,.916),.133,.023,BRASSWARE,14,'y')
            for u,v in circle(4):
                m.rod((-.293,-.129,.916),(-.293+.126*u,-.129,.916+.126*v),.014,BRASSWARE)
            m.box((0,-.073,2.173),(1.753,.128,.272),PETROL)
            print_at(m,(0,-.145,2.173),1.68,.254,name,PALE,PETROL,'sign',mode='bare',lit=True)
    # Aft viewing rail, binoculars and makers' flag.
    m.post(-12.39,2.673,5.418,1.173,.094,TEAL,9)
    m.post(-12.39,2.673,5.418,.114,.247,PETROL,12)
    with m.at((-12.39,2.673,6.621),-pi/2):
        m.box((0,0,0),(.459,.316,.216),MIZU)
        for s in (-1,1):
            m.rod((s*.114,.261,.036),(s*.114,-.339,.036),.087,ICE,12,.141)
            m.rod((s*.114,.263,.036),(s*.114,.319,.036),.071,PETROL,12)
            m.rod((s*.114,-.341,.036),(s*.114,-.348,.036),.118,('337da2',GLASS),12)
    m.post(16.85,0,2.473,2.974,.044,ICE,9)
    m.ell((16.85,0,5.453),(.075,.075,.103),BRASSWARE,1)
    for k in range(12):
        x=16.85-k*.094
        z=5.272-.104*k**.56
        def corner(i,h):
            return (x-.094*i,.124*sin((k+i)*.72),z-h-.034*i)
        m.face([corner(0,0),corner(1,0),corner(1,.638),corner(0,.638)],
               MIZU if k<3 or k>8 else SILK if k==6 else ICE)
    w.add('tide/ship/fittings',m,'ocean',9)
    mount(w,ship,'tide/ship/fittings',layer='boats',zone='liner')


def reuse(t,raw,key,p,a=0,s=1.,layer='street',tag=''):
    # The supplemental pack owns placement, the underlying town owns geometry.
    scale = (s,s,s) if isinstance(s,(float,int)) else s
    w=t.w
    w.records.append([key,*rnd(t.pt(p)),round(t.site['yaw']+a,6),*rnd(scale),
                      layer,t.site['id'],tag])
    w.stats['instances']+=1
    w.stats['triangles']+=raw['meshes'][key][3]


def rail(m,a,b,h=1.061,mat=MIZU,bottom=.41,nav=True):
    path = [along(a,b,u) for u in steps(0,1,1.672/dist(a,b))]
    parapet(m,path,h,mat,bottom,.056,nav)
    for p,q in pairs(path):
        m.rod(vadd(p,(0,0,h+.033)),vadd(q,(0,0,h+.033)),.046,ICE,7)
    m.rod(vadd(a,(0,0,.17)),vadd(b,(0,0,.17)),.013,SILVER,4)
    for p in path:
        m.post(*p,.122,.079,PETROL,7)


def deck(m,x1,x2,y1,y2,z,top=DECK,wall=QUAY,thick=.38):
    m.box(((x1+x2)*.5,(y1+y2)*.5,z-thick*.5),(x2-x1,y2-y1,thick),wall,True,top=top)


def stair_flights(m,center,width,start,z,landing,finish,h,number=12,mat=GRANITE,
                  walls=STONEWALL,trim=OCHRE):
    # Two independent gradients give the same riser spacing above and below
    # the half landing. This also keeps the end of each rail on a post.
    rise=(h-z)/(2*number)
    run=(finish-start-landing)/(2*number)
    x1,x2=center-width*.5,center+width*.5
    for f in range(2):
        y = start+f*(number*run+landing)
        low = z+f*number*rise
        if f:
            deck(m,x1,x2,y-landing,y,low,mat,walls,low-z+.44)
        for i in range(number):
            yf=y+i*run
            top=low+(i+1)*rise
            deck(m,x1,x2,yf,yf+run,top,mat,walls,top-z+.44)
            m.box((center,yf+.029,top+.005),(width-.14,.048,.01),trim)
            for a in (x1+.35,x2-.35):
                m.box((a,yf-.006,top-rise*.5),(.216,.018,.034),WARM if i%3==0 else ICE)
    for x in (x1+.091,x2-.091):
        points=[(x,start-.337,z),(x,start,z),(x,start+number*run,z+number*rise),
                (x,start+number*run+landing,z+number*rise),(x,finish,h),(x,finish+.24,h)]
        for p,q in pairs(points):
            rail(m,p,q,.979,MIZU,.36)
    return rise,run


def rampway(m):
    # 3 x 15.66 m, centreline gradient 1:12.63. Two turn landings 2.30 m
    # deep. Left at the sign or straight up the short central stair.
    x1,x2=-21.57,-5.91
    left,right=-23.94,-3.54
    y0,y1=-19.28,-10.2
    pitch=(y1-y0)/3
    H=(TOP-2.4)/3
    for j in range(3):
        a,b=y0+j*pitch,y0+(j+1)*pitch
        z,h=2.4+H*j,2.4+H*(j+1)
        if j!=1:z,h=h,z
        deck(m,left,x1,a,b,z,QUAY,STONEWALL,z+.16)
        deck(m,x2,right,a,b,h,QUAY,STONEWALL,h+.16)
        pts=[(x1,a,z),(x2,a,h),(x2,b,h),(x1,b,z)]
        m.slab(pts,.364,('c9cbc5',ROAD),QUAY,True)
        for y in (a+.097,b-.097):
            rail(m,(x1,y,z),(x2,y,h),.91)
            m.beam((x1,y,z+.047),(x2,y,h+.047),.151,.117,QUAY)
        for v in (.236,.764):
            x=lerp(x1,x2,v)
            t=lerp(z,h,v)
            m.box((x,(a+b)*.5,t*.5-.18),(.245,pitch-.342,t),QUAY)
        for x,val in ((x1,z),(x2,h)):
            for u in steps(-.86,.86,.089):
                m.box((x,a+pitch/2+u,val+.012),(.227,.04,.014),OCHRE)
        rail(m,(left+.124,a,z),(left+.124,b,z),.97)
        rail(m,(right-.097,a,h),(right-.097,b,h),.97)
    for y,z in ((y0+.113,3.64),(y1-.113,4.88)):
        if y< -15:rail(m,(left+.124,y,z),(x1,y,z))
        else:rail(m,(x2,y,z),(right-.097,y,z))
    for y,z in ((y0+.11,2.4),(y1-.117,TOP)):
        x0,x3=(left,x2) if y< -15 else (x1,right)
        rail(m,(x0,y,z),(x3,y,z),1.037)


def pierhead(t,raw):
    m=Mesh()
    deck(m,-21.6,21.6,-31.35,-25.96,2.4,DECK)
    deck(m,-23.95,23.95,-25.96,-19.28,2.4,('d4c9b4',BRICK))
    for x in steps(-21.1,21.1,4.29):
        for y in (-30.974,-26.379,-20.062):
            pile(m,x,y,2.12,.276)
        m.box((x,-28.622,2.41),(.039,5.185,.018),('926548',PLANK))
        with m.at((x,-31.41,1.56)):
            m.loop((0,0,0),.391,.107,FENDER,18,'y',8)
            for s in (-1,1):
                m.rod((s*.287,0,.271),(s*.118,.036,.836),.026,ROPE,5)
    for f in (-1,1):
        for j in range(2):
            mooring(m,f*(12.68+j*5.46),-30.814,2.4)
        rail(m,(f*21.42,-31.22,2.4),(f*21.42,-25.96,2.4))
        rail(m,(f*21.42,-25.96,2.4),(f*23.81,-25.96,2.4))
        rail(m,(f*23.81,-25.96,2.4),(f*23.81,-19.28,2.4))
        # Pile caps and service gallery below the walking surface.
        m.box((f*23.491,-22.62,1.863),(.316,6.621,.412),TEAL)
        for y in (-25.47,-19.88):
            pile(m,f*23.49,y,2.17,.236)
            m.post(f*23.49,y,2.396,2.873,.096,MIZU,8)
            m.post(f*23.49,y,5.199,.326,.203,WARM,9,.152)
            m.post(f*23.49,y,5.532,.135,.244,TEAL,10,.027)
    for a,b in ((-21.42,3.786),(6.624,21.42)):
        rail(m,(a,-31.21,2.4),(b,-31.21,2.4),1.036)
    passenger_gate(m,5.2,-30.911,2.4,'風待港')
    # Open on both sides so a visitor under the roof can see the arriving ferry.
    with m.at((-14.586,-22.68,2.4)):
        for x in (-6.,-3.,0,3.,6.):
            for s in (-1,1):
                m.box((x,2.074*s,1.411),(.152,.152,2.822),MIZU,False)
                m.beam((x,s*2.074,1.99),(x,s*1.178,3.137),.144,.164,TEAL)
                m.box((x,s*2.074,.318),(.207,.207,.623),ICE)
                m.beam((x,s*2.693,2.593),(x,0,3.679),.169,.185,TEAL)
        for s in (-1,1):
            edge=[(-6.62,0,3.743),(-6.62,s*2.71,2.691),(6.62,s*2.71,2.691),(6.62,0,3.743)]
            m.slab(edge if s<0 else edge[::-1],.13,('45788b',METAL),TEAL)
            for x in steps(-6.565,6.565,.382):
                m.beam((x,0,3.778),(x,s*2.717,2.722),.031,.053,TEAL)
            m.box((0,2.697*s,2.575),(13.337,.086,.154),ICE)
            m.box((0,1.249*s,2.722),(7.291,.055,.041),WARM)
        m.rod((-6.789,0,3.798),(6.789,0,3.798),.084,TEAL,8)
        m.box((0,0,2.707),(3.162,.115,.686),PETROL,False)
        for a in (0,pi):
            with m.at((0,0,0),a):
                print_at(m,(0,-.067,2.704),3.057,.626,'沖の島',ICE,PETROL,sub='O K I N O S H I M A',lit=True)
    for i in range(4):
        for d in (-1,1):
            reuse(t,raw,'prop/bench',(-19.09+3*i,-22.68+d*.452,2.4),pi if d>0 else 0,1.139)
    for x in (-18.48,-11.21):
        t.light((x,-22.68,4.911),'ffda97',76,.506)
    t.light((5.2,-30.32,5.017),'ffd794',109,.522)
    stair_flights(m,0.,6.444,-19.28,2.4,1.496,-10.2,TOP)
    rampway(m)
    # Field station tide pool. A take-off from the disused quarter-size pool,
    # now fed by seawater at the outer wall. Look down from either gallery.
    for x1,x2,a,b in ((3.222,23.94,-19.28,-17.547),(3.222,23.94,-11.713,-10.2),
                       (3.222,5.729,-17.547,-11.713),(21.059,23.94,-17.547,-11.713)):
        deck(m,x1,x2,a,b,2.4,QUAY,STONEWALL,2.74)
    rail(m,(23.81,-19.28,2.4),(23.81,-10.22,2.4))
    for s in (-1,1):
        y=-14.63+s*2.917
        m.box((13.394,y,2.696),(15.664,.314,.596),('57888d',TILE),False,top=ICE)
        rail(m,(5.551,y,2.985),(21.237,y,2.985),.441,TEAL,.213,False)
        x=13.394+7.665*s
        m.box((x,-14.63,2.696),(.334,5.541,.595),('3a7285',TILE),False,top=ICE)
        rail(m,(x,-17.547,2.986),(x,-11.713,2.986),.441,TEAL,.213,False)
        m.box((x-.477*s,-13.282,3.071),(.082,.848,.075),TEAL)
        for k in (-1,1):
            p=x-s*.477
            m.loop((x,-13.282+.391*k,3.069),.491,.043,SILVER,22,'y')
            m.post(p,-13.282+.391*k,2.73,.416,.041,SILVER)
    surface=Mesh()
    surface.face([(5.877,-17.405,2.827),(20.911,-17.405,2.827),
                  (20.911,-11.855,2.827),(5.877,-11.855,2.827)],('39b9c9',WATER))
    t.fix('pool-surface',surface,layer='water',ao=0)
    liner=Mesh()
    liner.box((13.394,-14.63,.908),(15.508,5.881,.296),('51acbc',TILE))
    for s in (-1,1):
        liner.box((13.394,-14.63+2.917*s,1.618),(15.664,.314,1.609),('51acbc',TILE))
        liner.box((13.394+7.665*s,-14.63,1.618),(.334,5.537,1.609),('51acbc',TILE))
    for f in (-1,0,1):
        y=-14.63+1.648*f
        liner.box((13.394,y,1.063),(12.133,.146,.012),('105077',TILE))
        for s in (-1,1):
            liner.box((13.394+6.084*s,y,1.065),(.195,.806,.02),('105077',TILE))
    t.fix('submerged-pool',liner,layer='craft',ao=0)
    m.block((13.394,-14.63,2.667),(15.03,5.55,.554))
    for x in (8.209,17.682):
        m.box((x,-17.747,3.139),(1.965,.094,.486),PETROL)
        print_at(m,(x,-17.799,3.14),1.901,.418,'ウミガメ保護プール',ICE,PETROL,mode='bare')
    t.fix('landing',m,layer='roads')


def courtyard(t,raw):
    m=Mesh()
    deck(m,-25.2,25.2,-10.2,10.8,TOP,('e5d9bb',DIRT),('797775',STONE),TOP+1.29)
    for x1,x2 in ((-25.086,-23.972),(-21.487,-3.321),(3.321,25.086)):
        rail(m,(x1,-10.037,TOP),(x2,-10.037,TOP))
    for f in (-1,1):
        rail(m,(f*25.081,-9.94,TOP),(f*25.081,10.681,TOP))
        for x in (5.38,11.203,17.179,23.282):
            m.box((x*f,-10.248,2.967),(.669,.686,5.88),QUAY)
            m.box((x*f,-10.248,5.796),(.767,.832,.271),MIZU)
        m.box((f*14.262,-10.297,5.997),(21.637,.412,.21),QUAY)
    for x1,x2 in [(-25.081,-22.617),(-19.383,19.383),(22.617,25.081)]:
        rail(m,(x1,10.679,TOP),(x2,10.679,TOP))
    # Smooth path for wheels, framed by a double chain of hydrangeas.
    m.box((0,-5.088,TOP+.012),(5.382,10.195,.024),('d0beb2',BRICK))
    for x in (-2.639,2.639):
        m.box((x,-5.091,TOP+.024),(.137,10.18,.037),GRANITE)
    for x in (-16.112,15.211):
        m.box((x,-5.958,TOP+.012),(16.973,1.867,.024),QUAY)
    r=rng('island hydrangeas',131)
    for f in (-1,1):
        for i in range(3):
            x=f*(6.129+5.263*i)
            y=-8.561
            m.box((x,y,TOP+.151),(3.825,1.362,.302),('b88d6f',BRICK),False,top=('795544',DIRT))
            for u in steps(-1.391,1.391,.833):
                reuse(t,raw,'bush/'+str(3*r.randrange(6)),(x+u,y,TOP+.245),r.random()*pi,r.uniform(.93,1.236),'garden')
            if i:reuse(t,raw,'prop/bench',(x,-4.067,TOP),0,1.103)
        for y,kind in ((-6.482,'somei'),(1.511,'pine'),(7.601,'aoba')):
            x=22.046*f
            m.post(x,y,TOP,.283,1.273,GRANITE,18)
            m.post(x,y,TOP+.274,.039,1.142,('845848',DIRT),18)
            m.block((x,y,TOP+.232),(1.895,1.895,.464))
            spec=raw['meshes']['tree/'+kind][4]
            span=max(map(abs,(spec[0],spec[1],spec[3],spec[4])))
            sx=min((3.94 if y<0 else 2.872)/span,1.31)
            rot=r.uniform(0,tau)
            for suf,lod in (('','trees'),('/mid','medium'),('/far','treeFar')):
                reuse(t,raw,'tree/'+kind+suf,(x,y,TOP+.28),rot,(sx,sx,min(1.25,sx*1.24)),lod)
            for j in range(5):
                a=tau*j/5+.59
                reuse(t,raw,'bush/'+str(3*r.randrange(5)+1),(x+.776*cos(a),y+.776*sin(a),TOP+.261),
                      a,.647,'garden')
        for x in (3.513,19.842):
            reuse(t,raw,'prop/lamp',(x*f,-9.219,TOP),.5*pi*f,.848)
            t.light((x*f,-9.117,TOP+2.821),'ffcb82',103,.51)
    t.fix('courtyard',m,layer='roads')


def excursions():
    # Sightline at the end of each walk in local school coordinates. Stairs
    # on admission, the long ramp at dismissal. Every leg runs both ways.
    floor = TOP+.146
    def leg(name, action, path, look):
        return dict(name=name, action=action, path=[rnd(island(*v)) for v in path], look=rnd(island(*look)))
    start=(5.2,-28.744,2.4)
    middle=(0,1.719,floor)
    left=(-9.459,1.077,floor)
    right=(10.774,1.171,floor)
    shore=(0,-7.434,TOP)
    pool=(13.886,-18.478,2.4)
    return [
        leg('沖の島 · 海上分校','进分校',[start,(.241,-22.251,2.4),(0,-19.315,2.4),shore],(0,-3.144,10.074)),
        leg('自然教室 · 五月潮汐','听课',[shore,(0,-2.619,floor),middle],(0,6.837,floor+1.721)),
        leg('海草床 · 银色鱼群','看鱼群',[middle,(0,.309,floor),(6.801,.309,floor),right],(10.77,5.411,floor+1.613)),
        leg('理科室 · 水母观察','看水母',[right,(5.959,.286,floor),(-5.634,.286,floor),left],(-9.694,4.082,floor+1.468)),
        leg('海风坡道 · 眺望本岛','去海边',[left,(-15.3,.077,floor),(-15.3,-5.979,TOP),(-22.767,-8.7,TOP)],
            (-16.7,-44.71,5.475)),
        leg('海龟养护池','去看海龟',[(-22.767,-8.7,TOP),(-22.767,-11.71,TOP),(-4.68,-11.71,4.88),
            (-4.68,-14.74,4.88),(-22.767,-14.74,3.64),(-22.767,-17.767,3.64),(-4.68,-17.767,2.4),
            (-4.68,-21.775,2.4),(8.071,-21.775,2.4),pool],(13.086,-14.788,2.981)),
        leg('沖の島 · 归航码头','回码头',[pool,(7.153,-21.322,2.4),start],(4.941,-36.,5.55)),
    ]


def harbour_access(streets,stop):
    # An extra cul-de-sac on the pedestrian graph, never an invented path
    # across open water. Local graph on the island starts at the other berth.
    nodes=streets['nodes']
    foot=quay(0,16)
    last=min(range(len(nodes)),key=lambda k:dist(foot,nodes[k]))
    if dist(nodes[last],foot)>2:raise AssertionError('missing harbour corner')
    for p in [quay(1.911,9.), quay(1.913,5.)]+[quay(.34,y) for y in (-5.,-21.,-41.,-54.,-68.95)] + [quay(9.,-68.95),stop['exit']]:
        L=dist(p,nodes[last])
        streets['links'].append([last,len(nodes),round(L,4),round(L/1.19,4)])
        last=len(nodes)
        nodes.append(rnd(p))
    streets['sites']['kazemachi-port']=[last,'ferry','風待港 · 沖の島联络船']


def strait(w,raw,streets):
    from sea_school import wings, bell_tower, entrance_hall, classrooms
    path,calls=schedule()
    margins=clearance(path)
    assert min(margins.values())>.39,margins
    print('Ferry hull clearances',margins)
    raw['routes']['ferry']=path
    stops=[dict(name='風待港',exit=rnd(quay(20.08,-68.95)),look=rnd(quay(1.421,-65.84,4.31))),
           dict(name='沖の島',exit=rnd(island(5.2,-28.744,2.4)),look=rnd(island(0,-3.145,10.035)))]
    harbour_access(streets,stops[0])
    raw['rides'].append(dict(id='okinose',label='風待連絡船',driver='liner',
                             calls=calls,dwell=DWELL,stops=stops,excursion=excursions()))
    harbour_side(w)
    outfit_liner(w,raw)
    t=Wharf(w,'oki',ORIGIN,pi)
    pierhead(t,raw)
    courtyard(t,raw)
    wings(t)
    bell_tower(t)
    entrance_hall(t)
    w.view('okishima','沖の島 · 海の分校',island(3.418,-25.433,2.4),island(0,-2.,10.43))
    classrooms(t)
    from island_walk import island_walk
    raw['rides'][-1]['hike']=island_walk(w,raw)
    w.view('tides','分校 · 潮汐教室',island(-.476,1.216,TOP+.146),island(.039,6.082,TOP+1.576))

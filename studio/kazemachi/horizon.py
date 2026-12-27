"""Seto-like inland sea, an irregular amphitheatre of A.N.T. ridges and a suspension crossing."""
from functools import cache
from math import exp, floor
from PIL import Image
from scipy.ndimage import map_coordinates

from ribbons import *

def ripple_map(dest=DATA,size=1024):
    # Tileable elevation spectrum for the ocean ripple normal. Wind runs diagonally down the gulf.
    r=np.random.default_rng(263)
    fy,fx=np.meshgrid(np.fft.fftfreq(size)*size,np.fft.fftfreq(size)*size,indexing='ij')
    def waves(scale,s,angle):
        u=(cos(angle)*fx-sin(angle)*fy)*s
        v=(sin(angle)*fx+cos(angle)*fy)
        k=np.sqrt(u*u+v*v)
        field=np.exp(-((k-scale)/(.69*scale))**2)*np.minimum(k/scale,1.)
        spec=np.fft.fft2(r.standard_normal((size,size)))*field
        values=np.fft.ifft2(spec).real
        return values/np.std(values)
    h=waves(14,2.81,.11)*.42+waves(32,2.35,.63)*.23+waves(71,1.66,.21)*.116+waves(124,1.76,-.175)*.063
    values=np.clip(.51+h*.205,0.,1.)
    Image.fromarray(np.rint(values*255).astype('u1')).save(dest/'ripples.png')


@cache
def ant():
    return np.load(WORK/'dev/ridge.npy')


def rumple(x,y,scale=1.0):
    px,py=(x*.184*scale+292.2)%799,(y*.184*scale+239.4)%799
    i,j=int(px),int(py)
    k=ant()
    a,b=px-i,py-j
    return (lerp(lerp(float(k[j,i]),float(k[j,i+1]),a),lerp(float(k[j+1,i]),float(k[j+1,i+1]),a),b)-.13)*7.18


def ocean(w):
    m=Mesh()
    def sea_color(x,y):
        # Sunlight in the cove reveals a pale sandy bottom and deepens towards the strait.
        coast=-23+26*sin(x/108)
        d=max(coast-y,0.)
        deep=blend('1db9b9','017c9e',clamp(d/128))
        color=blend(deep,'094472',clamp((d-92)/730))
        return ink(shade(color,1.+rumple(x,y,2.)*.116),WATER)
    xs=steps(-5200,-640,620)[:-1]+steps(-640,640,21)[:-1]+steps(640,5200,620)
    ys=steps(-5300,-790,560)[:-1]+steps(-790,-270,54)[:-1]+steps(-270,86,9)[:-1]+steps(86,3100,415)
    for xa,xb in pairs(xs):
        for ya,yb in pairs(ys):
            pts=[(xa,ya,0),(xb,ya,0),(xb,yb,0),(xa,yb,0)]
            m.face(pts,SALT,colors=[sea_color(x,y) for x,y,_ in pts])
    w.put('bay/water',m,'water',bundle='bay')
    ripple_map(w.dir)


def rim_height(v):
    if v<V[0]:
        return 2.40 if v>-18.9 else max(-20.,2.4+(v+18.9)*.29)
    if v>=V[-1]:return Z[-1]
    for i in range(9):
        if V[i]<=v<=V[i+1]:
            return lerp(Z[i],Z[i+1],clamp((v-V[i]-HALF[i])/(V[i+1]-V[i]-HALF[i]-HALF[i+1])))
    return 0.


def outside_turnaround(u,v):
    if abs(u)<412 or abs(u)>450:return False
    p=warp(u,v)
    edge=413 if u>0 else -413
    s=1 if u>0 else -1
    for k in (0,3,5,7,9):
        q=V[k]+(1.456 if k==0 else 0)
        if abs(q-v)<26 and dist(p,local(edge,q,(13.17 if s>0 and k>=7 else 9.17)*s,0,0)[:2])<14.9:return True
    return False


def rim(u,v):
    d=max(0.,LIMIT[0]-u,u-LIMIT[-1],v-(V[-1]+HALF[-1]))
    z=rim_height(v)
    if d<.01:return z-.046
    if outside_turnaround(u,v):
        i=min((0,3,5,7,9),key=lambda k:abs(v-V[k]))
        return min(z-.186,Z[i]-.219)
    x,y=warp(u,v)
    f=clamp(d/92)
    z+=d*.09
    z+=f*(31+15*cos(u*.0202)+14*sin(v*.034)+63*rumple(x,y,.7)+24*rumple(x,y,2.25))
    z+=max(0,v-446)*(.282+.072*sin(u/91))
    if v<-17.99:
        z-=(-v-17.99)*.083
    if v<-40 and d<124:
        z-=25*clamp((-v-40)/42.)
    return z


def forest_material(p):
    x,y,z=p
    strength=clamp(.39+rumple(x,y,3.7)*.87+.15*sin(y/91.))
    tone=blend('284d46','95ad51',strength)
    if z<3.4:tone=blend('877a68',tone,clamp(z/3.4))
    return ink(tone,GRASS if z>4 else ROCK)


def hill_grid(w,name,u,v,rate):
    r=rng('forest',name)
    m=Mesh()
    forest=0
    grid=[[pt(a,b,rim(a,b)) for b in v] for a in u]
    if name=='north':
        from ropeway import mount_height, clearing
        grid=[[(x,y,mount_height(x,y,z)) for x,y,z in row] for row in grid]
    if name=='west':
        from headland import promontory_regrade,cape
        grid=promontory_regrade(grid,u,v)
        dist_road=cape().tree.query(np.asarray(grid)[:,:,:2].reshape(-1,2))[0].reshape((len(u),len(v)))
    for i,(a,b) in enumerate(pairs(u)):
        for j,(c,d) in enumerate(pairs(v)):
            ps=[grid[i][j],grid[i+1][j],grid[i+1][j+1],grid[i][j+1]]
            p=along(ps[0],ps[2],.5)
            x,y,z=p
            mat=forest_material(p)
            uv=[((qx+qy*.332)/38.791,(qy-qx*.403+qz*.529)/38.791) for qx,qy,qz in ps]
            m.face(ps,mat,uv,colors=[forest_material(q) for q in ps])
            dist=max(0.,LIMIT[0]-a,b-LIMIT[-1],d-(V[-1]+HALF[-1]))
            if dist<1.4 or z<.83 or r.random()>rate:continue
            if name=='north' and clearing(x,y):continue
            if name=='east' and c<-.1 and (a<476 or z<3.68):continue
            if name=='west' and dist_road[i,j]<23.871:continue
            if outside_turnaround((a+b)/2,(c+d)/2):continue
            if 423<v[j]<433 and 32<a<69:continue
            typ=r.choice(['keyaki','keyaki','pine','pine','aoba','cypress','cypress','lemon','somei'] if dist<50 else ['keyaki','cypress','pine','aoba'])
            scale=r.uniform(.74,1.29)*clamp((b-a)/5.,.92,2.25)
            if dist<33 and r.random()<.31:
                tree(w,typ,(x,y,z-.2),r,scale)
            else:
                lod='/mid' if dist<56 else '/far'
                w.place('tree/'+typ+lod,(x,y,z-.84),r.uniform(0,tau),(scale*1.1,scale*1.087,scale),'woods')
            forest+=1
    w.put('ridge/'+name,m,'backdrop',bundle='bay')


def escarpment(w):
    # Match the same knots at the corners of the town, then vary the ridge away from it.
    def cuts(a,b):
        return steps(a,a+57,5.2)[:-1]+steps(a+57,a+145,9.161)[:-1]+steps(a+145,b,19.)
    north=V[-1]+HALF[-1]
    hill_grid(w,'north',steps(LIMIT[0],LIMIT[1],6.2),cuts(north,974),.68)
    vy=steps(-384,-34,18)[:-1]+steps(-34,431,6.25)[:-1]+steps(431,970,18.5)
    hill_grid(w,'east',cuts(LIMIT[1],986),vy,.59)
    X=steps(-990,-698,22.)[:-1]+steps(-698,LIMIT[0],3.89)
    Y=steps(-384,-186,23)[:-1]+steps(-186,410,3.81)[:-1]+steps(410,970,18.5)
    hill_grid(w,'west',X,Y,.453)


def island(w,name,x,y,a,b,height,base,angle,homes=0):
    r=rng('islet',name)
    m=Mesh()
    hill=Mesh()
    def section(t,v):
        # Lobed headlands, a band of rock and a blue forest behind.
        radius=1+.104*sin(3*t+.17*base)+.055*sin(7*t-.59)+.032*sin(11*t+.03*base)
        vx,vy=cos(t),sin(t)
        rel=rotpt((a*vx*radius*v,b*vy*radius*v,0),angle,(x,y,0))
        xx,yy=rel[:2]
        z=(1.-v**1.39)*(.853+.255*v*sin(3*t+v*2)+.455*rumple(xx,yy,.804)+.236*rumple(xx,yy,1.684))
        z+=.21*exp(-((vx*v-.484)**2+(vy*v+.19)**2)*14.)
        z+=.098*rumple(xx,yy,3.16)
        pz=-1.81+height*z*.805
        if v>1.019:pz=-3.42-abs(height*z)
        return (xx,yy,pz)
    n=max(52,min(185,round(a*.51)))
    nv=23 if a>130 else 14
    bands=[[(section(i*tau/n,j*1.1/nv)) for i in range(n)] for j in range(nv+1)]
    for j,(inn,out) in enumerate(pairs(bands)):
        for k in range(n):
            ps=[inn[k-1],out[k-1],out[k],inn[k]]
            if j==0:ps=ps[:3]
            q=along(out[k-1],inn[k],.56)
            if q[2]<.0:mat=('81857e',ROCK)
            elif q[2]<height*.127: mat=(r.choice(('555f60','6d7373','75796c','697371')),ROCK)
            else:
                c=blend('153d45','4e7756',clamp(.36+rumple(*q[:2],2.3)*.86))
                mat=ink(c,GRASS)
            # Change the apparent repeat length on large headlands; a repeated
            # grass texture at street scale would cause moiré in a long lens.
            uv=[((x+y*.307)/41.6,(y-x*.344+z*.419)/41.6) for x,y,z in ps]
            hill.face(ps,shade(mat,r.uniform(.929,1.085)),uv)
            if q[2]>4.437 and j>1 and a>=150 and r.random()<.189:
                scale=r.uniform(.87,1.932)*clamp(a/386,.69,1.53)
                w.place('copse/'+str(r.randrange(5)),vadd(q,(0,0,-1.817)),r.uniform(0,tau),scale,'woods')
            if q[2]>3.28 and j>1 and r.random()<.166 and a<384:
                scale=r.uniform(.593,1.553)
                w.place('tree/'+r.choice(('cypress','keyaki','pine'))+'/far',vadd(q,(0,0,-1.6)),r.random()*pi,scale,'woods')
    # Shore lights and houses are behind the water's navigable limit.
    for j in range(homes):
        t=r.uniform(.389,2.671)
        v=r.uniform(.793,.985)
        q=section(t,v)
        if q[2]<.132 or q[2]>42: continue
        wid=r.uniform(4.0,11.9)
        h=r.uniform(3.212,9.88)
        with m.at(q,r.uniform(-.35,.35)):
            # Revetments ground the white waterfront against its dark shores.
            m.box((0,.931,-5.626),(wid+3.6,13.81,11.521),('697478',STONE),bottom=False,top=QUAY)
            wall=r.choice(WALLS)
            m.box((0,0,h/2),(wid,8.,h),(wall,LIME),bottom=False)
            roof=r.choice(ROOFS)
            if j%3:
                for side in (-1,1):
                    m.slab([(-wid*.544,side*4.51,h),(wid*.544,side*4.51,h),(wid*.544,0,h+2.34),(-wid*.544,0,h+2.34)],.374,roof,bottom=False)
                    m.face([(side*wid*.5,-4.,h),(side*wid*.5,4.,h),(side*wid*.5,0,h+2.34)],(wall,LIME))
            else:
                m.box((0,0,h+.122),(wid+.43,8.5,.45),roof,bottom=False)
            m.box((0,7.763,.48),(wid+3.6,.221,.66),'b2bac4',bottom=False)
            for k in range(max(1,int(h/3.06))):
                m.face([(-wid*.36,4.05,h-k*3.06-.95),(wid*.36,4.05,h-k*3.06-.95),(wid*.36,4.05,h-k*3.06-2.25),(-wid*.36,4.05,h-k*3.06-2.25)],r.choice([('efc989',SCREEN),('5489a1',GLASS)]))
    w.put('islet/'+name,hill,'backdrop',bundle='bay')
    w.put('islet-streets/'+name,m,'backdrop',bundle='bay')


def strait(w):
    for i in range(5):
        r=rng('outer islands',i)
        m=Mesh()
        for j in range(7):
            h=r.uniform(2.51,4.624)
            color=blend('23534a','768c47',r.uniform(.049,.718))
            x,y,z=r.uniform(-6.88,6.817),r.uniform(-5.112,5.33),h*.65
            m.ell((x,y,z),(h*1.126,h,h*r.uniform(.789,1.248)),ink(color,LEAF),1,.174,r)
            for k in range(4):
                a=k*2.399
                size=h*r.uniform(.32,.61)
                pt=(x+.776*h*cos(a),y+.732*h*sin(a),z+h*r.uniform(-.16,.781))
                m.ell(pt,(size*1.29,size,size*.932),ink(shade(color,r.uniform(.886,1.343)),LEAF),0,.227,r)
        w.add('copse/'+str(i),m,'bay')
    for name,spec in {
        '西の山':(-1519,-602,552,247,171,7,.46,226),
        'みかん島':(-786,-808,217,142,74,2,.185,88),
        '丸島':(-368,-913,175,98,75,11,.14,0),
        '舟島':(-221,-1008,332,232,126,3,-.18,45),
        '西の浦':(-88,-889,189,124,75,13,.79,18),
        '霞浦':(481,-1059,438,225,153,28,.038,236),
        '東岬':(1024,-390,419,391,178,5,.23,155),
        '光島':(884,-1093,441,229,255,8,-.073,57),
        '双子岩':(-366,-315,51,33,21,3,.197,0),
        '荒岩':(-396,-285,18,12,10,21,-.5,0),
        '沖の島':(42,-607,115,67,24,33,-.316,0),
        '対岸':(-894,-1477,712,441,242,36,.169,22)
    }.items(): island(w,name,*spec)
    # A skyline across the water, not towers amid the low wooden streets.
    m=Mesh()
    r=rng('across')
    for j in range(73):
        x=r.uniform(277,579)
        y=r.uniform(-914,-799)
        h=r.uniform(9,58)*(1-.3*abs(x-426)/161)
        dx=r.uniform(8.8,19.2)
        dy=r.uniform(10,17.2)
        m.box((x,y,h*.5),(dx,dy,h),r.choice(['b6aaa4','aaa8af','859097','668599','d9c6ac']),bottom=False)
        for k in range(1,int(h/4)):
            yy=y+dy*.5+.042
            zz=4*k
            X=dx*.33
            m.face([(x-X,yy,zz+2.289),(x+X,yy,zz+2.289),(x+X,yy,zz),(x-X,yy,zz)],('6f91a8',GLASS) if j%3==0 or k%4==0 else ('f1bf88',SCREEN))
        if j%4==0:
            m.post(x,y,h,8,.092,IRON,5)
            m.post(x,y,h+8,.65,.33,('fc4039',GLINT),5)
    m.box((429,-866,1.),(359,146,3.),STONEWALL)
    w.put('strait/harbor-city',m,'backdrop',bundle='bay')


def crossing(w):
    m=Mesh()
    color=('f1f5ed',LIME)
    iron='cbd9df'
    deck=29.48
    # Deck runs between separate headlands with a 420 m central span.
    with m.at((465,-649,0),.351):
        m.box((0,0,deck),(1206,12.7,2.62),iron,top=ASPHALT)
        for side in (-1,1):
            y=side*6.34
            m.box((0,y,deck+1.656),(1206,.217,.854),color)
            for x in (-207,207):
                m.box((x,y,46.46),(6.28,5.11,93.48),color)
                m.box((x,y,89.18),(6.487,5.32,.74),iron)
                m.post(x,y,93.1,.732,.387,('ff4539',GLINT),7)
                m.box((x,0,86),(5.343,15.93,5.289),color)
                m.box((x,0,57),(4.8,16.1,3.11),color)
                m.box((x,0,4.98),(19.,23.,11.45),QUAY)
            for a,b,t in ((-487,-207,-1),(-207,207,0),(207,487,1)):
                us=steps(a,b,9.6)
                def top(u):
                    if not t:return 38.2+54.7*(u/207)**2
                    return 30.86+62.23*((487-abs(u))/280)**1.83
                for x,x2 in pairs(us):
                    z=top(x)
                    m.rod((x,y,z),(x2,y,top(x2)),.492,color,7,caps=False)
                    m.rod((x,y,deck+1.21),(x,y,z),.154,iron,5,caps=False)
            for k,x in enumerate(steps(-597,597,28.451)):
                m.post(x,y,deck+1.92,5.887,.105,iron,5)
                m.ell((x,y,deck+7.849),(.37,.37,.299),('ffe09d',GLINT),0)
                if k%3==0 and abs(x)>347:m.box((x,0,14.122),(4.63,9.872,28.224),QUAY)
        for x in (-503.,513.):
            m.box((x,0,deck+.891),(21.451,15.28,10.58),QUAY)
    w.put('strait/futami-bridge',m,'backdrop',bundle='bay')


def horizon(w):
    ocean(w)
    escarpment(w)
    strait(w)
    crossing(w)
    swallow_span(w)
    print('Inland sea and islands complete',flush=True)



def swallow_span(w):
    """Single harp of cables on the outer channel to the citrus island."""
    m=Mesh()
    x1,y1=-788.,-811.
    x2,y2=-1350.,-473.
    L=hypot(y2-y1,x2-x1)
    z=24.
    pillar=('e1f1f1',LIME)
    with m.at((x1,y1,0),atan2(y2-y1,x2-x1)):
        m.box((L/2,0,z),(L,11.72,2.382),'a7bbc9',top=ASPHALT)
        for s in (-1,1):
            m.box((L/2,s*5.912,z+1.657),(L,.331,.843),pillar)
            for i in range(26):
                x=i*L/26
                m.post(x,s*5.676,z+1.843,3.324,.131,'4c6a7f',5)
                m.ell((x,s*5.676,z+5.181),(.651,.651,.413),('ffdf97',LIGHT),0)
        for u in (61.,129.,183.,470.,516.,582.):
            m.box((u,0,11.),(4.267,7.318,24.11),QUAY)
            m.box((u,0,1.186),(7.633,10.46,3.178),STONEWALL)
            m.box((u,0,21.81),(4.92,11.34,2.517),pillar)
        for u in (254.,395.):
            m.box((u,0,1.339),(12.,26.683,5.),QUAY)
            for s in (-1,1):
                m.beam((u,s*11.,2.),(u,s*1.694,82.3),4.623,3.46,pillar)
                m.post(u,s*1.694,82.3,1.276,.576,('ff5a38',GLINT))
                m.box((u,0,52.191),(3.567,10.931,2.815),pillar)
                for t in (-1,1):
                    for j in range(11):
                        top=80.943-2.013*j
                        m.rod((u,(11-(top-2)*.116)*s,top),(u+t*(69.-4.857*j),5.894*s,z+1.446),.21,'f7f3e3',5, caps=False)
            m.box((u,0,z),(6.,16.,4.56),pillar)
    w.put('strait/swallow-span',m,'backdrop',bundle='bay')

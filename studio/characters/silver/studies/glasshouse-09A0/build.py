"""Blender 4.5. Run in a fresh 06B process. Distances in metres, model left in its own units."""
import bpy as b, sys, random
from math import sin, cos, pi
from mathutils import Vector as V, noise
from pathlib import Path

args=sys.argv[sys.argv.index('--')+1:]
out=Path(args[0]).resolve()
out.mkdir(exist_ok=True,parents=True)
width=int(args[1])
quality=int(args[2])
rng=random.Random(508)
U=rng.uniform
pick=rng.choice
tau=2*pi
K=1/1.86
Z=V((0,0,1))
X=V((1,0,0))
Y=V((0,1,0))
s=b.context.scene
s.frame_set(1501)
assert b.data.objects.get('Silver | FK')
s.timeline_markers.clear()
s.unit_settings.system='METRIC'
s.unit_settings.scale_length=1/K
for ob in list(s.objects):
    if ob.type in ['LIGHT','CAMERA']: b.data.objects.remove(ob,do_unlink=True)
s.render.engine='CYCLES'
s.cycles.samples=quality
s.cycles.use_denoising=True
s.cycles.max_bounces=5
s.cycles.diffuse_bounces=2
s.cycles.glossy_bounces=2
s.cycles.transparent_max_bounces=10
s.cycles.sample_clamp_indirect=3
s.render.use_persistent_data=True
s.render.film_transparent=False
s.render.use_border=False
s.render.use_compositing=False
s.render.use_freestyle=False
s.render.resolution_percentage=100
s.render.resolution_x=width
s.render.resolution_y=int(width*9/16)
s.render.pixel_aspect_x=s.render.pixel_aspect_y=1
s.render.image_settings.file_format='PNG'
s.render.image_settings.color_mode='RGB'
s.render.image_settings.color_depth='8'
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
s.view_settings.exposure=0
s.view_settings.gamma=1
s.render.fps=30
s.render.use_sequencer=False
def rgb(h):
    return tuple((k/255)**2.2 for k in bytes.fromhex(h))+(1,)
def mat(h,metal=0,rough=.55,glow=0):
    m=b.data.materials.new('Atelier / '+h)
    m.use_nodes=True
    m.diffuse_color=rgb(h)
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=rgb(h)
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    if glow:
        p.inputs['Emission Color'].default_value=rgb(h)
        p.inputs['Emission Strength'].default_value=glow
    return m
def ramp(n,keys):
    a=n.new('ShaderNodeValToRGB')
    c=a.color_ramp
    c.elements.remove(c.elements[1])
    for i,(pos,h) in enumerate(keys):
        el=c.elements.new(pos) if i else c.elements[0]
        el.position=pos
        el.color=rgb(h)
    return a
s.world=b.data.worlds.new('雪后 · 天光')
s.world.use_nodes=True
w=s.world.node_tree
n=w.nodes
tc=n.new('ShaderNodeTexCoord')
sep=n.new('ShaderNodeSeparateXYZ')
gr=ramp(n,[(0,'fff5eb'),(.09,'d9ecff'),(.245,'77b0ec'),(1,'5687ca')])
w.links.new(tc.outputs['Normal'],sep.inputs[0])
inv=n.new('ShaderNodeMath');inv.operation='MULTIPLY';inv.inputs[1].default_value=-1
w.links.new(sep.outputs['Z'],inv.inputs[0])
w.links.new(inv.outputs[0],gr.inputs[0])
w.links.new(gr.outputs[0],n['Background'].inputs[0])
n['Background'].inputs[1].default_value=1.28
def light(name,typ,pos,power,col,sz,aim=(0,0,0)):
    obj=b.data.lights.new(name,typ)
    obj.color=rgb(col)[:3];obj.energy=power
    if typ=='SUN':obj.angle=sz
    if typ=='AREA':obj.shape='DISK';obj.size=sz*K
    if typ=='POINT':obj.shadow_soft_size=sz*K
    ob=b.data.objects.new(name,obj);s.collection.objects.link(ob)
    ob.location=V(pos)*K
    ob.rotation_euler=(V(aim)-V(pos)).to_track_quat('-Z','Y').to_euler()
light('冬阳','SUN',(-6,1.8,4.5),7.6,'ffdfb3',.06)
light('画室 · 柔光','AREA',(-.75,-2.05,2.7),51,'ffeadb',2.7,(0,0,1.25))
white=mat('eee4d2',.28,.38)
gold=mat('cc9652',.68,.28)
dark=mat('354361',.47,.32)
blue=mat('5b7691',.25)
wood=mat('975b39')
walnut=mat('593428')
honey=mat('c08757')
paper=mat('fff0d5')
ink=mat('343256')
teal=mat('397079')
rose=mat('ad6255')
snow=mat('f2f9ff')
lamp=mat('ffe3a1',0,.4,6)
# Transparent architectural glass, silver reflection strongest at oblique angles
glass=mat('c5eaff',.62,.17)
g=glass.node_tree
mix=g.nodes.new('ShaderNodeMixShader')
tr=g.nodes.new('ShaderNodeBsdfTransparent')
fr=g.nodes.new('ShaderNodeFresnel');fr.inputs[0].default_value=1.41
atten=g.nodes.new('ShaderNodeMath');atten.operation='MULTIPLY';atten.inputs[1].default_value=.23
for a,j,c,k in [(fr,0,atten,0),(atten,0,mix,0),(tr,0,mix,1),(g.nodes['Principled BSDF'],0,mix,2),(mix,0,g.nodes['Material Output'],0)]:
    g.links.new(a.outputs[j],c.inputs[k])
# combine geometry by material within named collections
buf={}
def part(name):
    global col
    col=b.data.collections.new(name)
    s.collection.children.link(col)
def mesh(m,points,faces):
    vs,fs=buf.setdefault(m,([],[]))
    start=len(vs)
    vs.extend(points)
    fs.extend(tuple(start+i for i in f) for f in faces)
def flush(bevel=0):
    for m,(vs,fs) in buf.items():
        me=b.data.meshes.new(col.name)
        me.from_pydata([V(v)*K for v in vs],[],fs)
        me.materials.append(m)
        me.update()
        ob=b.data.objects.new(col.name+' · '+m.name[-6:],me)
        col.objects.link(ob)
        if m==glass:
            ob.visible_shadow=False
            ob.display_type="WIRE"
        elif bevel:
            mod=ob.modifiers.new('倒角','BEVEL');mod.width=bevel*K;mod.segments=2
            mod.limit_method='ANGLE'
    buf.clear()
def quad(m,a,c,d,e):mesh(m,[a,c,d,e],[(0,1,2,3)])
def box(m,p,d,ang=0):
    x,y,z=d;u=V((cos(ang),sin(ang),0))*x/2;v=V((-sin(ang),cos(ang),0))*y/2
    mesh(m,[V(p)+i*u+j*v+k*Z*z/2 for k in (-1,1) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))],
        [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
def rod(m,a,c,r,r2=None,N=8):
    a,c=V(a),V(c)
    d=(c-a).normalized();u=d.orthogonal().normalized();v=d.cross(u)
    rim=[u*cos(i*tau/N)+v*sin(i*tau/N) for i in range(N)]
    mesh(m,[a+r*t for t in rim]+[c+(r if r2 is None else r2)*t for t in rim],
         [tuple(reversed(range(N))),tuple(range(N,2*N))]+[(i,(i+1)%N,(i+1)%N+N,i+N) for i in range(N)])
def path(m,pts,r,N=7):
    for a,c in zip(pts,pts[1:]):rod(m,a,c,r,N=N)
def pot(m,p,profile,n=24):
    for (a,r),(c,t) in zip(profile,profile[1:]):rod(m,V(p)+Z*a,V(p)+Z*c,r,t,n)
def ring(m,p,u,v,r,w,count=40):
    path(m,[V(p)+r*(u*cos(t*tau/count)+v*sin(t*tau/count)) for t in range(count+1)],w)
part('01 · 蜜色木地板与蓝毯')
planks=[mat(h) for h in ('a97658','b48263','b38a70','ad8061','bf906f','a17155')]
for plank in planks:
    nt=plank.node_tree
    tx=nt.nodes.new('ShaderNodeTexNoise');tx.inputs['Scale'].default_value=5;tx.inputs['Detail'].default_value=5
    mp=nt.nodes.new('ShaderNodeVectorMath');mp.operation='MULTIPLY';mp.inputs[1].default_value=(145,3,2)
    nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['Generated'],mp.inputs[0])
    nt.links.new(mp.outputs[0],tx.inputs[0])
    a=ramp(nt.nodes,[(.18,'623b2d'),(.70,plank.name.split(' / ')[1][:6])])
    nt.links.new(tx.outputs[0],a.inputs[0]);nt.links.new(a.outputs[0],nt.nodes['Principled BSDF'].inputs[0])
box(walnut,(0,-.75,-.1),(7.6,11,.1))
for i in range(36):
    y=-6-U(0,2)
    while y<4.5:
        l=U(1.6,3.1)
        box(pick(planks),(-3.5+.2*i,y+l*.5,-.025),(.198,l-.004,.05))
        y+=l
for j,(r,m) in enumerate([(1.97,ink),(1.925,paper),(1.9,blue),(1.77,gold),(1.75,dark),(1.69,blue),(1.67,dark)]):
    rod(m,(0,-.38,0),(0,-.38,.003+j*.00035),r,N=128)
for i in range(64):
    t=i*tau/64
    u=X*cos(t)+Y*sin(t);v=Z.cross(u)
    p=V((0,-.38,.008))
    quad(paper,p+u*1.77,p+u*1.83+v*.04,p+u*1.90,p+u*1.83-v*.04)
flush()
part('02 · 白铜拱廊与玻璃')
A=3.6;H=2.85;B=1.8
def roof(t,y):return V((A*cos(t),y,H+B*sin(t)))
for j in range(8):
    y=-6+1.5*j
    for side in (-1,1):
        x=side*A
        for h,r,a in [(0,.12,white),(.14,.102,gold),(.17,.09,white),(.54,.061,white),(2.54,.078,gold),(2.58,.088,white),(2.70,.12,white),(2.81,.135,gold)]:
            rod(a,(x,y,h),(x,y,H if h==2.81 else .54 if h==.17 else h+.14 if h!=.54 else 2.55),r,N=12)
        for dx in (-.04,.04):rod(gold,(x-side*.052,y+dx,.38),(x-side*.052,y+dx,2.57),.008)
        if j<7:
            box(blue,(x,y+.75,.22),(.14,1.5,.44))
            for z,r in [(.46,.092),(2.36,.034),(2.8,.062)]:
                box(white,(x,y+.75,z),(r*2,1.5,r))
            quad(glass,(x,y,.47),(x,y+1.5,.47),(x,y+1.5,H),(x,y,H))
            path(white,[(x,y+.75+.74*cos(t*pi/24),2.08+.7*sin(t*pi/24)) for t in range(25)],.022)
            ring(gold,(x,y+.75,2.51),Y,Z,.15,.013)
    for dz,r,m in [(0,.052,white),(-.20,.030,white),(-.255,.009,gold)]:
        path(m,[roof(i*pi/48,y)+Z*dz for i in range(49)],r)
    for i in range(25):
        t=i*pi/24
        rod(gold,roof(t,y),roof(t,y)-Z*.2,.011)
        if j<7:
            rod(white,roof(t,y),roof(t,y+1.5),.019)
            if i<24:
                f=(i+1)*pi/24
                quad(glass,roof(t,y),roof(t,y+1.5),roof(f,y+1.5),roof(f,y))
for y in (4.5,):
    box(blue,(0,y,.21),(7.2,.14,.42))
    for z in (.42,.5,2.8):box(white,(0,y,z),(7.2,.14,.069))
    for i in range(7):
        x=(i-3)*1.03
        for dx in (-.515,.515):rod(white,(x+dx,y,.4),(x+dx,y,2.85),.03)
        path(white,[(x+.515*cos(t*pi/20),y,2.01+.76*sin(t*pi/20)) for t in range(21)],.023)
        quad(glass,(x-.515,y,.42),(x+.515,y,.42),(x+.515,y,H),(x-.515,y,H))
        ring(gold,(x+.515,y,2.64),X,Z,.105,.012)
    for i in range(24):
        t=i*pi/24;f=(i+1)*pi/24
        c=V((0,y,H))
        quad(glass,c,roof(t,y),roof(f,y),c+(roof(f,y)-c)*.05)
        if i%2==0:rod(white,c,roof(t,y),.022)
    for scale in (.2,.24,.72):
        path(gold,[V((A*scale*cos(i*pi/36),y,H+B*scale*sin(i*pi/36))) for i in range(37)],.016)
flush()

part('03 · 雪岭')
noise.seed_set(143)
# Snow accumulates on gentler facets. Distant ridges use paler stone.
for layer,(rad,amp) in enumerate([(22,3.85),(42,9.8),(71,14)]):
    rock=mat(['506387','8299b4','adc2df'][layer],glow=.22)
    ice=mat(['b1c9e3','c6d9ed','e1e9f1'][layer],glow=.14)
    N=696; D=68
    pts=[]
    for i in range(N+1):
        t=-2.1+i*4.2/N
        for j in range(D+1):
            l=j/D*2-1;r=rad*(1+l*.32)
            a=V((sin(t)*r,cos(t)*r,0))
            off=noise.fractal((t*4,layer*39,.42),.9,2,4)
            f=noise.ridged_multi_fractal((a.x*.14,a.y*.14,layer+2),.89,2.2,5,1,2)
            a.z=amp*(.56+.41*off+.25*(f-.9)-abs(l+.14*off)*1.29)
            if layer==0:a.z-=2.3
            pts.append(a)
    for i in range(N):
        for j in range(D):
            k=i*(D+1)+j
            for ids in ((k,k+D+1,k+1),(k+1,k+D+1,k+D+2)):
                a,c,d=[pts[q] for q in ids]
                slope=(c-a).cross(d-a).normalized().z
                m=snow if slope>.69 else ice if slope>.48 else rock
                mesh(m,[a,c,d],[(0,1,2)])
box(snow,(0,0,-.68),(80,80,.10))
fir=mat('355779')
pine=random.Random(129)
R=pine.uniform
for i in range(132):
    t=R(-2.05,2.05);r=R(8.1,19)
    p=V((r*sin(t),r*cos(t),-.69));h=R(1.35,3.48)*(0.65 if abs(t)<.16 else 1)
    rod(fir,p,p+Z*h,.038,.001)
    for j in range(12):
        z=.14+j*.069
        top=p+Z*z*h
        radius=(1.1-z)*.155*h
        for f in range(6):
            a=f*tau/6+R(-.28,.28)+j*2.27
            end=top+V((cos(a),sin(a),0))*radius*R(.65,1.25)-Z*R(.016,.062)*h
            rod(fir,top,end,radius*.35,.002,4)
            rod(snow,top+Z*.032*h,end+Z*.006*h,radius*.31,.006,5)
    rod(snow,p+Z*h*.87,p+Z*h,.036*h,.001,6)
flush()
part('04 · 画架和未干的海')
# painter faces the canvas to his right
a=-.32
ex=V((cos(a),sin(a),0));ey=Z.cross(ex)
base=V((-.98,.25,0))
def at(x,y,z):return base+x*ex+y*ey+Z*z
def board(m,x,y,z,w,d,h):box(m,at(x,y,z),(w,d,h),a)
for side in (-1,1):
    rod(wood,at(side*.43,0,0),at(side*.125,.01,1.88),.049,N=4)
    rod(gold,at(side*.43,0,0),at(side*.42,0,.08),.051,N=4)
rod(walnut,at(0,.65,0),at(0,0,1.72),.047,N=4)
board(wood,0,0,1.37,.09,.07,1.62)
for z in (.4,.83,1.66):board(wood,0,0,z,.73,.09,.066)
board(honey,0,-.119,.867,1.21,.22,.058)
board(walnut,0,-.212,.87,1.18,.037,.076)
board(gold,0,-.231,.875,1.15,.005,.008)
board(paper,0,-.076,1.33,1.12,.053,.85)
board(wood,0,-.083,1.78,.24,.14,.053)
rod(gold,at(0,-.16,1.78),at(0,-.215,1.78),.024)
# A hand-built field of horizontal oil strokes, cropped to the canvas
colors=[mat(x) for x in ('223763','435985','636899','9a88a2','f5bba1','fcdeb0','a6b0d2','9297bb','566499')]
for j in range(95):
    z=.937+j*.00828
    x=-.528
    while x<.528:
        nx=min(.53,x+U(.045,.245))
        v=[0,.8,1.5,2,4.7,5.3,6,7,8]
        k=j/95*7.98
        tone=round(v[int(k)]*(1-k%1)+v[int(k)+1]*(k%1)+U(-.45,.45))
        m=colors[max(0,min(tone,8))]
        y=-.104-j*.000023
        quad(m,at(x,y,z-.002),at(nx,y,z-.002),at(nx,y,z+U(.009,.016)),at(x,y,z+U(.009,.016)))
        x=nx
for i in range(45):
    x=-.53+.0235*i
    h=1.276+.1*abs(sin(i*.124+.25))**3+U(0,.012)
    prev=h if i==0 else prev
    quad(colors[1],at(x,-.108,1.27),at(x+.024,-.108,1.27),at(x+.024,-.108,h),at(x,-.108,prev))
    prev=h
board(ink,.174,-.11,1.328,.021,.004,.104)
board(lamp,.174,-.114,1.38,.026,.003,.024)
for gx,gz,f in [(-.3,1.509,1),(-.21,1.54,.65),(-.36,1.555,.57),(-.12,1.51,.51)]:
    for side in (-1,1):
        pts=[at(gx+f*side*.035*k/8,-.11,gz+f*.011*(1-(1-k/7)**2)) for k in range(9)]
        path(ink,pts,.00165*f,4)
for j in range(29):
    board(pick([colors[4],paper,colors[5]]),.174+U(-.04,.04),-.114,1.264-j*.009,U(.008,.064),.002,U(.001,.006))
flush(.003)
part('05 · 画桌')
for p in [V((-2.18,-.91,0)),V((2.52,1.92,0))]:
    for u in (-.55,.55):
        for v in (-.29,.29):
            pos=p+X*u+Y*v
            pot(wood,pos,[(.01,.041),(.09,.034),(.14,.055),(.23,.031),(.56,.047),(.66,.071),(.75,.05)])
            for k in (.084,.58):rod(gold,pos+Z*k,pos+Z*(k+.024),.049)
    box(walnut,p+Z*.69,(1.23,.676,.12))
    box(honey,p+Z*.777,(1.44,.83,.065))
    box(gold,p+Z*.74,(1.4,.8,.009))
    for j in range(3):
        pos=p+V((-.41,.01,.835+j*.054));rot=U(-.32,.32)
        box(pick([teal,ink,rose]),pos,(.39,.32,.05),rot)
        box(paper,pos,(.38,.321,.034),rot)
    for j in range(2):
        pos=p+V((.37-.19*j,.19,.812))
        pot(pick([blue,white,teal]),pos,[(0,.061),(.14,.075),(.17,.067)])
        rod(gold,pos+Z*.17,pos+Z*.181,.071)
        for k in range(13):
            v=V((U(-.13,.13),U(-.11,.11),U(.26,.45)))
            rod(pick([wood,walnut,ink,rose]),pos+Z*.1,pos+v,.005,.007)
            rod(gold,pos+v,pos+v*1.08,.007,.008)
            rod(pick([walnut,blue,white]),pos+v*1.08,pos+v*1.17,.01,.002)
    q=p+V((.24,-.17,.819))
    rod(wood,q,q+Z*.014,.207,N=40)
    for j,m in enumerate(colors):
        t=.5*j
        a1=q+.164*(X*cos(t)+Y*sin(t))+Z*.014
        rod(m,a1,a1+Z*.013,.021,.011)
flush(.002)

part('06 · 紫罗兰藤')
leaf=[mat(h,glow=.055) for h in ('20554a','388572','4f926c','70af7f','356261','628f7b','80ac75')]
stalk=mat('475b3c')
petal=[mat(h,glow=.23) for h in ('6d41b5','9660ea','8160d4','b882ff','9e7cec','c6a1ff','dfc4ff','7250c5')]
heart=mat('ffca45',glow=.38)
def blade(p,u,v,m,curve):
    # Folded along the midrib, outer two edges curl upwards
    q=p+u*.44
    mesh(m,[p,q-v,q+curve,q+v,p+u,p+.16*u+v*.71,p+.16*u-v*.71],
         [(0,6,1,2),(2,1,4),(0,2,3,5),(2,4,3)])
def bloom(p,r,vec):
    n=vec.normalized();u=n.orthogonal().normalized();v=n.cross(u)
    a=U(0,tau);c=pick([0,1,1,2,2,3,3,4,4,5,7])
    points=[];faces=[]
    def lobe(t,l):
        ax=u*cos(t)+v*sin(t)
        ay=n.cross(ax)
        k=len(points)
        points.extend([p+ax*(x*l)+ay*(y*l)+n*(z*l) for x,y,z in
        [(0,0,0),(.47,-.43,.04),(.86,-.42,.12),(1,-.12,.19),(.97,.21,.17),(.81,.43,.1),(.44,.45,.04),(.62,0,-.08)]])
        faces.extend([(k+7,k+j,k+(j+1)%7) for j in range(7)])
    for j in range(5):lobe(a+tau*j/5,r*U(.86,1.15))
    mesh(petal[c],points,faces)
    rod(heart,p,p+n*(r*.13),r*.16,r*.095,5)
def spray(p,size,density=1):
    for _ in range(int(8*density)):
        v=V((U(-1,1),U(-1,1),U(-.85,.75))).normalized()
        u=v.orthogonal().normalized()
        t=U(0,tau)
        u=u*cos(t)+v.cross(u)*sin(t)
        length=U(.085,.20)*size
        blade(p,v*length,u*length*U(.25,.52),pick(leaf),v.cross(u)*(.03*size))
    if U(0,1)>.29:
        q=p+V((U(-.077,.077),U(-.09,.03),U(-.065,.045)))*size
        for j in range(rng.randrange(3,8)):
            vec=V((U(-1,1),U(-1,.25),U(-.74,.86))).normalized()
            bloom(q+vec*U(.028,.092)*size,U(.026,.06)*size,vec)
def vine(start,end,amount,size=1,sway=.1,hang=0):
    last=V(start)
    phase=U(0,tau)
    for j in range(amount+1):
        f=j/amount
        p=V(start).lerp(V(end),f)+sway*V((sin(phase+f*12),cos(phase+f*15),.6*sin(f*8+phase)))-Z*(hang*sin(pi*f))
        if (p-last).length>.00001:rod(stalk,last,p,.009*size,N=5)
        spray(p,size*(1-.4*f))
        last=p
def fall(p,h):
    vine(p,p-Z*h,max(3,int(h/.085)),U(.59,1.05),.047)
for sign in [-1,1]:
    for y in [-4.5,-3,-1.5,0,1.5,3,4.5]:
        x=sign*3.43
        vine((x,y,.15),(x,y,3.04),23,1.55,.154)
        vine((x,y,2.91),(x-sign*U(1,2.3),y,4.23),17,1.55,.14,.1)
        for j in range(4):
            v=U(.05,1.55)
            fall(V((x-sign*v,y+U(-.1,.1),2.99+v*.74)),U(.4,1.37))
        if y<4:
            vine((x,y,2.93),(x,y+1.5,2.93),13,1.34,.1,U(.16,.48))
            for j in range(2):fall(V((x,y+U(.2,1.4),2.7)),U(.39,1.13))
    for y in [-3,-1.5,0,1.5,3,4.5]:
        x=sign*3.18
        p=V((x,y-.76,.02))
        box(white,p+Z*.265,(.65,1.495,.53))
        for z in (.11,.438,.548):box(gold,p+Z*z,(.675,1.495,.019))
        box(white,p+Z*.485,(.69,1.495,.076))
        for i in range(27):
            q=p+V((U(-.32,.32),U(-.74,.74),U(.50,.86)))
            spray(q,1.59)
        for j in range(3):fall(p+V((-sign*.34,U(-.7,.7),.64)),U(.25,.51))
    vine((sign*3.43,4.25,.73),(sign*.6,4.25,.67),28,1.5)
    vine((sign*3.5,4.31,3.1),(sign*.05,4.31,3.73),28,1.36,.12,.28)
    for j in range(9):
        x=U(.36,3.45)
        fall(V((sign*x,4.27,3.58-.22*x)),U(.34,.83) if x<1.4 else U(.58,1.5))
    for x in [1.65,2.82]:
        p=V((sign*x,3.64,.01))
        pot(white,p,[(0,.32),(.08,.32),(.135,.235),(.49,.356),(.53,.364),(.58,.344)])
        for z,r in [(.07,.33),(.53,.37)]:rod(gold,p+Z*z,p+Z*(z+.026),r,N=24)
        for j in range(35):
            q=p+V((U(-.33,.33),U(-.26,.26),U(.5,1.1)))
            spray(q,U(1.24,1.8))
        for j in range(5):fall(p+V((U(-.3,.3),-.32,.71)),U(.24,.61))
for y in (-3,-1.5,.03,1.53,3.03):
    for sign in (-1,1):
        x=sign*U(2.5,3)
        vine((x,y,3.84),(0,y,4.46),27,1.57,.093,U(.27,.7))
        for j in range(7):
            f=U(0,1)
            fall(V((x*(1-f),y,3.84+.58*f-.39*sin(pi*f))),U(.4,1.36))
flush()
part('07 · 黄铜吊灯与高凳')
for x,y,low in [(-2.28,-.1,2.14),(2.36,.14,2.38),(2.57,3.04,2.44),(-2.93,2.96,2.32),(.86,3,2.71)]:
    q=V((x,y,low))
    rod(gold,q+Z*.45,q+Z*1.98,.009)
    pot(gold,q,[(0,.021),(.072,.136),(.107,.128)])
    pot(lamp,q,[(.106,.086),(.24,.105),(.40,.068)])
    pot(gold,q,[(.39,.123),(.44,.144),(.54,.041),(.59,.021)])
    for j in range(6):
        v=.127*(X*cos(j*pi/3)+Y*sin(j*pi/3))
        rod(gold,q+v+Z*.086,q+v+Z*.416,.008)
    light('烛光','POINT',q+Z*.25,7,'ffb25d',.18)
p=V((1.35,.65,0))
for j in range(4):
    v=X*cos(j*pi/2+.2)+Y*sin(j*pi/2+.2)
    rod(wood,p+v*.256,p+v*.16+Z*.62,.026,.037)
    rod(gold,p+v*.256,p+v*.242+Z*.087,.03)
ring(gold,p+Z*.24,X,Y,.22,.015)
pot(wood,p,[(.58,.23),(.625,.27),(.65,.26)])
pot(blue,p,[(.65,.25),(.695,.24),(.71,.21)])
ring(gold,p+Z*.655,X,Y,.25,.005)
# foreground pots
for x,y in [(2.52,-3.52),(-2.5,-3.38),(-2.26,1.56),(2.48,-.47)]:
    p=V((x,y,.012))
    pot(blue,p,[(0,.23),(.1,.21),(.6,.36),(.63,.37),(.67,.35)])
    for z,r in [(.09,.22),(.61,.37),(.66,.36)]:rod(gold,p+Z*z,p+Z*(z+.014),r,N=32)
    for j in range(20):
        q=p+V((U(-.4,.4),U(-.35,.35),U(.77,1.34)))
        rod(stalk,p+Z*.64,q,.007)
        spray(q,1.52)
    for j in range(6):fall(p+V((U(-.31,.31),-.23,.82)),U(.33,.72))
flush()

part('09 · 观察机位')
views={}
for key,p,target,lens in [
 ('entry',(.45,-5.69,1.48),(-.13,0,1.77),25),
 ('side',(2.32,-2.97,1.62),(-.55,.2,1.20),25),
 ('canvas',(-1.35,-2.34,1.54),(-.48,.1,1.45),36),
 ('flowers',(1.01,-.86,1.41),(3.13,2.45,2.65),30),
 ('meet',(.07,-1.65,1.58),(-.14,0,1.56),45)]:
    cam=b.data.cameras.new(key)
    ob=b.data.objects.new(key,cam)
    col.objects.link(ob)
    ob.location=V(p)*K
    ob.rotation_euler=(V(target)-V(p)).to_track_quat('-Z','Y').to_euler()
    cam.lens=lens
    cam.clip_end=200
    cam.clip_start=.025
    cam.dof.use_dof=key in ('canvas','meet','flowers')
    cam.dof.focus_distance=(V(p)-V(target)).length*K
    cam.dof.aperture_fstop=3.7 if key=='meet' else 8
    views[key]=ob
s.camera=views['entry']
# Static review uses held pose, preserve original keys in the source.
s.frame_start=s.frame_end=1501
s.frame_set(1501)
if 'save' in args[3:]:
    s.render.filepath='//glasshouse-'
    for screen in b.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.region_3d.view_perspective='CAMERA'
                area.spaces.active.shading.type='SOLID'
                area.spaces.active.shading.color_type='MATERIAL'
                area.spaces.active.overlay.show_overlays=False
    s.render.use_persistent_data=False
    b.ops.wm.save_as_mainfile(filepath=str(out/'Silver-09A0.blend'),compress=True)
    s.render.use_persistent_data=True
for key in args[3:]:
    if key=='save':continue
    s.camera=views[key]
    s.render.filepath=str(out/(key+'.png'))
    b.ops.render.render(write_still=True)

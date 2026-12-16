"""Ye Xuan | Silver Knight • Blender 4.5.3. Run in a fresh session with blender -b -P build.py or Python with bpy.
Coordinates are scaled from the front and side model sheet. +y is toward the back, h is down.
"""
import bpy, math, os, sys, time
from math import cos,sin,sqrt,exp,pi,radians,atan2
from mathutils import Vector,Matrix
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
P = ROOT.parents[2] / '.work' / 'silver-rebuild'
P.mkdir(parents=True, exist_ok=True)
S=1.82/880
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name="01  叶瑄  |  Silver Knight"
scene.render.engine='CYCLES'
scene.cycles.samples=8
scene.cycles.use_denoising=False
scene.cycles.max_bounces=0
scene.cycles.use_light_tree=False
scene.cycles.use_adaptive_sampling=False
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.render.film_transparent=False
scene.view_settings.view_transform='Standard'
scene.view_settings.look='None'
scene.render.resolution_percentage=100
bpy.context.preferences.filepaths.save_version=0
def clr(h):
    if type(h)!=str:return h
    def conv(x):return (x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4)
    return tuple(conv(int(h[i:i+2],16)/255) for i in (0,2,4))+(1.,)
def blend(a,b,f):return tuple(v+(w-v)*f for v,w in zip(clr(a),clr(b)))
def sat(t):return min(1,max(0,t))
def smooth(t):
    t=sat(t);return t*t*(3-2*t)
def pos(p):
    x,y,h=p
    return Vector((x*S,y*S,(930-h)*S))
def unpos(v):return (v.x/S,v.y/S,930-v.z/S)
def newobj(name,data,collection=None):
    obj=bpy.data.objects.new(name,data)
    (collection or col).objects.link(obj)
    return obj
def group(name,parent=None):
    c=bpy.data.collections.new(name)
    (parent or scene.collection).children.link(c)
    return c
model=group("01  叶瑄  /  Cael")
def part(name,bone='Root'):
    global col,bind
    col=group(name,model);bind=bone
bonespec={}
allobjs=[]
def mat(name,hexval,shade='normal',attr=False):
    m=bpy.data.materials.new(name)
    m.diffuse_color=clr(hexval);m.use_nodes=True
    if hasattr(m.cycles,'emission_sampling'):m.cycles.emission_sampling='NONE'
    n=m.node_tree.nodes;n.clear();links=m.node_tree.links
    def node(t,x,y):
        a=n.new('ShaderNode'+t); a.location=(x,y);return a
    def plug(a,x):
        if isinstance(x,bpy.types.NodeSocket):links.new(x,a)
        else:a.default_value=x
    out=node('OutputMaterial',960,40)
    em=node('Emission',760,40);plug(out.inputs[0],em.outputs[0])
    color=clr(hexval)
    if attr:
        vc=node('VertexColor',-320,310);vc.layer_name='Pigment';color=vc.outputs['Color']
    if shade=='flat':
        plug(em.inputs[0],color);return m
    geo=node('NewGeometry',-1180,100)
    def dot(a,b,y):
        op=node('VectorMath',-950,y);op.operation='DOT_PRODUCT'
        plug(op.inputs[0],a);plug(op.inputs[1],b);return op.outputs['Value']
    def ramp(f,stops,x,y):
        a=node('ValToRGB',x,y);r=a.color_ramp
        for i,(at,c) in enumerate(stops):
            e=r.elements[i] if i<2 else r.elements.new(at)
            e.position=at;e.color=clr(c)
        plug(a.inputs[0],f);return a.outputs[0]
    def mix(a,b,fac,op,x,y):
        t=node('MixRGB',x,y);t.blend_type=op
        plug(t.inputs[0],fac);plug(t.inputs[1],a);plug(t.inputs[2],b);return t.outputs[0]
    diffuse=dot(geo.outputs['Normal'],(-.40,-.71,.58),330)
    val=node('Math',-740,330);val.operation='MULTIPLY_ADD'
    plug(val.inputs[0],diffuse);plug(val.inputs[1],.5);plug(val.inputs[2],.5)
    soft=shade=='skin'
    light=ramp(val.outputs[0],[(.0,'DCB8C1' if soft else '77719B'),(.42,'F4D4D2' if soft else 'B4B2D0'),(.54,'FDE5DF' if soft else 'BEC0DC'),(.59,'FFEEE6' if soft else 'E0E4FA'),(.88,'FFFFFF'),(1.,(1.13,1.09,1.055,1))],-535,170)
    lit=mix(color,light,.70 if shade=='hair' else .91,'MULTIPLY',-50,260)
    facing=dot(geo.outputs['Normal'],geo.outputs['Incoming'],-70)
    rim=ramp(facing,[(0.,'37314C'),(.085,'464161'),(.145,'A1A0BE'),(.33,'F4F8FF'),(.6,'FFFFFF')],-500,-150)
    lit=mix(lit,rim,.39 if soft else .72,'MULTIPLY',165,160)
    ao=node('AmbientOcclusion',-240,-380);ao.samples=5
    ao.inputs['Distance'].default_value=S*(6.3 if soft else 11)
    occ=ramp(ao.outputs['AO'],[(0,'996D7F' if soft else '54517B'),(.74,'F5E5E3' if soft else 'D7DBEC'),(1,'FFFFFF')],20,-270)
    lit=mix(lit,occ,.38 if soft else .68,'MULTIPLY',380,100)
    if shade in ('satin','gem','hair'):
        a=dot(geo.outputs['Normal'],(-.23,-.894,.385),-380)
        spec=ramp(a,[(.86,'000000'),(.966,'151C2E'),(.988,'3D4966'),(1,'FAFEFF')],300,-480)
        lit=mix(lit,spec,{'satin':.1,'hair':.055,'gem':.56}[shade],'ADD',570,20)
    plug(em.inputs[0],lit)
    return m
def mesh(name,vs,fs,m,colors=None,th=0,sub=0,bone=None):
    me=bpy.data.meshes.new(name)
    me.from_pydata([pos(p) for p in vs],[],fs);me.update()
    me.materials.append(m)
    me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    a=me.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    a.data.foreach_set('color',[x for c in colors for x in clr(c)] if colors else list(m.diffuse_color)*len(vs))
    me.color_attributes.active_color_index=0
    o=newobj(name,me)
    if sub:
        md=o.modifiers.new('柔化 • Catmull-Clark','SUBSURF');md.levels=sub;md.render_levels=sub
    if th:
        md=o.modifiers.new('厚度 • Lining','SOLIDIFY');md.thickness=th*S;md.offset=0
    bonespec[o]=bind if bone is None else bone
    allobjs.append(o)
    return o
def grid(name,fn,m,nu,nv,loop=False,caps=False,color=None,rev=False,**kw):
    vs=[];cs=[];fs=[]
    w=nu if loop else nu+1
    for j in range(nv+1):
        for i in range(w):
            u=i/nu;v=j/nv;p=fn(u,v)
            vs.append(p)
            if color:cs.append(color(p,u,v))
            if j:
                a=(j-1)*w+i;b=(j-1)*w+(i+1)%w
                if loop or i<nu:fs.append((a,a+w,b+w,b))
    if caps:
        fs.extend([tuple(range(w)),tuple(range(len(vs)-1,len(vs)-w-1,-1))])
    if rev:fs=[f[::-1] for f in fs]
    return mesh(name,vs,fs,m,cs,**kw)
def cubic(a,b,c,d,t):
    return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
def path(pts,t):
    v=sat(t)*(len(pts)-1);i=min(int(v),len(pts)-2)
    return tuple(cubic(a,b,c,d,v-i) for a,b,c,d in zip(pts[max(0,i-1)],pts[i],pts[i+1],pts[min(i+2,len(pts)-1)]))
def section(prof,h):
    i=0
    while i<len(prof)-2 and h>prof[i+1][0]:i+=1
    return path(prof,(i+sat((h-prof[i][0])/(prof[i+1][0]-prof[i][0])))/(len(prof)-1))[1:]
def oval(name,c,r,m,n=32,**kw):
    def f(u,v):
        a=2*pi*u;b=pi*(v*.9998+.0001)
        return c[0]+r[0]*sin(a)*sin(b),c[1]-r[1]*cos(a)*sin(b),c[2]-r[2]*cos(b)
    return grid(name,f,m,n,n//2,True,True,**kw)
def lathe(name,prof,m,n=64,k=4,offset=None,**kw):
    def f(u,v):
        h,rx,ry,y,*z=path(prof,v);a=u*2*pi
        x=z[0] if z else 0
        p=(x+rx*sin(a),y-ry*cos(a),h)
        return offset(p,a,v) if offset else p
    return grid(name,f,m,n,k*(len(prof)-1),True,True,**kw)
def pipe(name,pts,m,r=1.,axis=(1,0,0),n=12,k=4,color=None,**kw):
    # Path records are x, depth, vertical, half width, half thickness.
    # Axes are parallel transported to avoid twists in curled strands.
    steps=(len(pts)-1)*k
    rows=[];u0=Vector(axis).normalized()
    for i in range(steps+1):
        t=i/steps
        p=path(pts,t);q=Vector(p[:3])
        tan=(Vector(path(pts,t+.0001)[:3])-Vector(path(pts,t-.0001)[:3])).normalized()
        if abs(tan.dot(u0))>.998:u0=tan.orthogonal().normalized()
        v0=tan.cross(u0).normalized();u0=v0.cross(tan).normalized()
        rx=p[3] if len(p)>3 else r
        ry=p[4] if len(p)>4 else rx
        rows.append((q,u0*max(.016,rx),v0*max(.016,ry)))
    def f(u,v):
        p,x,y=rows[round(v*steps)];a=2*pi*u
        return tuple(p+x*cos(a)+y*sin(a))
    return grid(name,f,m,n,steps,True,True,color=color,**kw)
def line(name,pts,m,r=.7,**kw):
    return pipe(name,pts,m,r,n=kw.pop('n',7),k=kw.pop('k',2),**kw)
def circ(name,f,m,r=.7,n=100,**kw):
    return line(name,[f(i/n) for i in range(n+1)],m,r,k=1,**kw)
def sym(pts,s):return [(p[0]*s,*p[1:]) for p in pts]
def mirror(p,s):return (p[0]*s,*p[1:])
keys=[]
def shape(ob,prop,fn):
    if not ob.data.shape_keys:ob.shape_key_add(name='Basis')
    key=ob.shape_key_add(name=prop)
    for p in key.data:p.co=pos(fn(*unpos(p.co)))
    keys.append((key,prop))
def world(sc):
    w=bpy.data.worlds.new('冰雾  /  High key')
    sc.world=w;w.use_nodes=True
    w.node_tree.nodes.get('Background').inputs['Color'].default_value=clr('F2F2F9')
world(scene)
def camera(name,azi,elev,target,scale):
    cd=bpy.data.cameras.new(name);cam=newobj(name,cd)
    cd.type='ORTHO';cd.ortho_scale=scale*S
    a=radians(azi);e=radians(elev)
    cam.location=pos(target)+Vector((sin(a)*cos(e),-cos(a)*cos(e),sin(e)))*6.4
    cam.rotation_euler=(pos(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    return cam
def viewport(sc,loc,dist,angle):
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                v=area.spaces.active
                v.overlay.show_overlays=False
                v.shading.type='SOLID';v.shading.color_type='VERTEX';v.shading.light='STUDIO'
                v.shading.show_cavity=True;v.shading.cavity_type='WORLD'
                v.shading.curvature_ridge_factor=.6
                v.region_3d.view_distance=dist
                v.region_3d.view_location=pos(loc);v.region_3d.view_rotation=angle.rotation_euler.to_quaternion()
                v.region_3d.view_perspective='ORTHO'
def render(sc,camera,path,w,h,samps=4):
    sc.camera=camera;sc.cycles.samples=samps
    sc.render.resolution_x=w;sc.render.resolution_y=h
    sc.render.filepath=str(path)
    bpy.ops.render.render(scene=sc.name,write_still=True)
# The shared coordinate system uses h down from the top of the original full-body sheet.
def flat(n,h):return mat(n,h,'flat')
ink=flat('暮紫 · 睫毛','32213D')
shadow=flat('下睑 · 藕灰','B67B87')
rouge=flat('眼尾 · 胭脂','C73140')
brow=flat('银眉','807790')
lip=flat('唇线','893E4C')
lipshine=flat('水光','FFF5ED')
gleam=flat('星芒','FFFFFF')
skin=mat('冷瓷','FFF2EE','skin')
face=mat('颊 · 釉彩','FFF0EC','skin',True)
sclera=mat('白巩膜','FFFAFC','flat',True)
iris=mat('紫水晶 · 虹膜','9267E4','flat',True)
hair=mat('薄霜 · 发丝','E1E3FB','hair',True)
under=mat('银灰 · 内发','C0C1E1','hair')
hairline=mat('碎银 · 发丝高光','F9F8FF','satin')
silk=mat('雪白绸缎','FFFCFE','satin')
ivory=mat('象牙白 · 礼服','F9F7FF')
pearl=mat('月光 · 饰边','E5E2F5','satin')
mist=mat('霜蓝 · 衬里','C1BFDF','satin')
trousers=mat('银白 · 长裤','EDEAF8')
dark=mat('深堇 · 丝绒','352C52')
indigo=mat('靛青 · 背心','484069','satin')
steel=mat('暗银 · 投影','706580','satin')
silver=mat('白银 · 雕花','C0B2CA','gem')
light=mat('亮银 · 走线','E7DBF0','gem')
gold=mat('香槟金','D2A276','gem')
goldlit=mat('浅金 · 切面','F2D7AD','gem')
rose=mat('橙绯 · 缎带','ED5A49','satin')
coral=mat('杏色 · 内褶','FFA578','satin')
jewel=mat('朱砂 · 宝石','D73349','gem')
blue=mat('冰蓝 · 流苏','92B4EA','satin')
tails=mat('拂晓 · 渐变衣摆','99AEED','satin',True)
leather=mat('珍珠灰 · 长靴','CCCDE7','satin')
cuff=mat('紫灰 · 翻边','8A7CA3','satin')
def poly(n,pts,m,r=.4):return line(n,pts,m,r,k=1,n=8)
def jewelcut(n,org,w,h,d,m,angle=0):
    x,y,z=org
    def p(i,v,sh):
        a=pi*i/2
        xx=w*v*sin(a);zz=h*v*cos(a)
        return x+xx*cos(angle)-zz*sin(angle),y-sh,z+xx*sin(angle)+zz*cos(angle)
    v=[p(i,1,0) for i in range(4)]+[p(i,.48,d*.82) for i in range(4)]+[(x,y-d,z),(x,y+d*.23,z)]
    f=[]
    for i in range(4):
        q=(i+1)%4
        f.extend([(q,i,i+4,q+4),(q+4,i+4,8),(i,q,9)])
    o=mesh(n,v,f,m);o.data.polygons.foreach_set('use_smooth',[False]*12);return o
def outline(n,org,w,h,m,r,angle=0):
    x,y,z=org
    poly(n,[(x+dx*cos(angle)-dz*sin(angle),y,z+dx*sin(angle)+dz*cos(angle)) for dx,dz in [(0,-h),(w,0),(0,h),(-w,0),(0,-h)]],m,r)
def fillmark(n,org,w,h,m,flip=False):
    x,y,z=org
    def f(u,v):
        a=u*2*pi
        xx=sin(a)**3;zz=(13*cos(a)-5*cos(2*a)-2*cos(3*a)-cos(4*a)+2)/16
        return x+w*xx*v,y-.68*(1-v*v),z+(-1 if not flip else 1)*h*zz*v
    grid(n,f,m,60,5,True,th=.39)
    if flip:pipe(n+' · 柄',[(x,y-.37,z+1,.74),(x,y-.94,z+h,.64),(x,y-1.2,z+h+1.2,1.75,.51)],m,n=12)
# Sculpted face, with an integrated bridge and subtle eye sockets
part('01  面部  /  Portrait','Head')
hd=[(56,.6,.6,0),(59,16,20,0),(69,27,33,0),(84,33,39,0),(100,34.1,40.3,0),(111,33.4,39,0),(121,32.8,38.2,0),(130,30,34,-2.2),(138,24,28,-7),(146,16,18,-15.2),(151,9.3,11.6,-20.6),(155.2,.18,.38,-30)]
def profile(h):
    w,d,c=section(hd,h)
    if h>146:
        v=sat((155.2-h)/9.2)
        w=.18+15.82*(.62*v+.38*sqrt(v))
        d=.38+17.62*(.48*v+.52*sqrt(v))
        c=-30.38-2.82*v+d
    return w,d,c
def fy(x,h):
    w,d,c=profile(h)
    plane=c-d*sqrt(max(0,1-(abs(x)/w)**2.45))
    return (plane-5.8*exp(-((h-128)/3.55)**2-(x/3.36)**2)-3.55*exp(-((h-122)/8.2)**2-(x/3.5)**2)
            -2.21*exp(-((h-139.8)/4.8)**2-(x/8.6)**2)+.95*exp(-((h-113.4)/5.3)**2-((abs(x)-15.8)/9.6)**2)
            -1.18*exp(-((h-121.5)/6)**2-((abs(x)-19)/10.4)**2))
def skull(u,v):
    h=56+99.2*(.5-.5*cos(pi*v));a=u*pi*2
    w,d,c=profile(h);x=w*sin(a)
    return x,fy(x,h) if cos(a)>0 else c-d*cos(a),h
def flush(p,u,v):
    x,y,h=p
    if y>=0:return 'FFF0ED'
    f=exp(-((h-119.1)/4.1)**2-((abs(x)-21)/8.3)**2)*.19+.055*exp(-((h-128.1)/3.5)**2-(x/5)**2)
    c=blend('FFF3EE','FFB7B1',f)
    return blend(c,'D68B99',.48*exp(-((h-110.2)/2.87)**2-((abs(x)-16)/9.4)**2)+.26*exp(-((h-140.7)/1.1)**2-(x/5)**2))
grid('面容 · Sculpt',skull,face,192,134,True,True,color=flush)
lathe('颈 · Neck',[(133,17,20,0),(147,14.8,17.5,1),(167,15.6,18.2,0),(181,20,19,1),(194,59,29,1)],skin)
def draw(n,pts,m,s=1,off=.52,depth=fy):
    arr=[]
    for i in range(6*(len(pts)-1)+1):
        x,h,w=path(pts,i/(6*(len(pts)-1)))
        arr.append((s*x,depth(s*x,h)-off,h,w))
    return line(n,arr,m,k=1,n=9)
for s,side in [(-1,'.R'),(1,'.L')]:
    oval('耳廓'+side,(s*36.65,-1.9,117.7),(5.7,6.45,10.26),skin,32)
    oval('耳内'+side,(s*41.47,-2.2,117.9),(1.02,3.8,6.45),mat('耳粉'+side,'EDB9B6','skin'),26)
    line('耳轮'+side,sym([(39,-6.25,114,.05),(40.6,-4.1,111.6,.83),(41.46,-1,111.56,.93),(42.2,1,115,1.09),(42.18,-1,119,.81),(41.5,-2,123,.09)],s),skin,n=12,k=6)
    line('耳屏'+side,sym([(41,-4.7,121,.19),(42.65,-3.1,118,.96),(42.47,-1.7,115,.67),(42.1,.4,115,.07)],s),skin,n=10,k=5)
    draw('眉'+side,[(6.4,107.5,.06),(10.1,106.45,.62),(16,105.6,.68),(22,105.8,.51),(26.3,107.1,.04)],brow,s)
    draw('上睑褶'+side,[(7.9,111.6,.025),(12.1,109.6,.13),(18,109.06,.19),(22.5,109.38,.09),(24.1,109.3,.02)],shadow,s,.33)
    def top(t):return 114.12-1.91*t-2.03*max(0,sin(pi*t))**.87
    def bot(t):return 114.12-1.91*t+2.42*max(0,sin(pi*t))**.67
    def closed(x):
        t=sat((abs(x)-6.7)/17.25)
        return 114.7-1*t-1.11*sin(pi*t)
    def ey(x,h):return fy(x,h)-.52-1.08*max(0,1-((abs(x)-15.4)/9.)**2-((h-113.5)/3.18)**2)
    def eye(u,v):
        x=(6.7+17.25*u)*s;h=top(u)*(1-v)+bot(u)*v
        return x,ey(x,h),h
    def shut(x,y,h):
        hh=closed(x)+.004*(h-113)
        return x,fy(x,hh)-.2,hh
    shape(grid('眼白'+side,eye,sclera,72,28,color=lambda p,u,v:blend('DABCCD','FFFAFE',smooth(v*2.33))), 'Blink',shut)
    def irispt(u,v):
        a=2*pi*u;x=s*(15.05+3.67*v*cos(a));h=112.34+3.47*v*sin(a)
        t=sat((abs(x)-6.7)/17.25)
        h=max(top(t)+.018,min(bot(t)-.018,h))
        return x,ey(x,h)-.144,h
    def irisc(p,u,v):
        x,y,h=p;t=sat((h-110.48)/5.57);a=2*pi*u
        c=blend('241735','8256CC',smooth(t*1.52))
        c=blend(c,'E1BDFF',smooth((t-.45)*1.77))
        c=blend(c,'FFF3FF',(.22+.16*cos(31*a+sin(9*a)))*exp(-((v-.74)/.21)**2)*smooth(t))
        c=blend(c,'573584',smooth((v-.82)/.145)*.9)
        d=sqrt(((abs(x)-15.05)/1.63)**2+((h-112.26)/2.26)**2)
        return blend(c,'271539',(1-smooth((d-.73)/.3))*.94)
    shape(grid('紫晶虹膜'+side,irispt,iris,128,45,True,color=irisc),'Blink',shut)
    for dx,h,r in [(-1.28,112.08,.56),(2.17,114.6,.236),(-2.3,114.56,.15),(.43,115,.11)]:
        x=s*15.05+dx
        shape(oval('眼神光'+side,(x,ey(x,h)-.32,h),(r,.17,r*.92),gleam,18),'Blink',shut)
    def wink(x,y,h):
        t=sat((abs(x)-6.7)/17.25)
        z=closed(x)+.78*(h-top(t))
        return x,fy(x,z)-.89+.42*(y-ey(x,h)),z
    arr=[]
    for i in range(43):
        t=i/42;x=s*(6.7+17.25*t);h=top(t)-.09
        arr.append((x,ey(x,h)-.39,h,.055+.58*sin(pi*t*.87)**.75+.185*t))
    shape(line('上睫毛'+side,arr,ink,k=1,n=10),'Blink',wink)
    for pts in [[(19.5,111.18,.08),(22.7,111.67,.69),(24.32,111.84,.38),(26.01,111.17,.018)],[(20,111.37,.12),(22.1,111.46,.39),(24,110.6,.018)],[(23.3,111.96,.14),(24.2,111.75,.24),(25.4,111.89,.02)]]:
        shape(draw('羽睫'+side,pts,ink,s,.39,ey),'Blink',wink)
    def shut_corner(x,y,h):
        t=sat((abs(x)-6.7)/17.25)
        z=closed(x)+.41+.74*(h-bot(t))
        return x,fy(x,z)-.95+.61*(y-ey(x,h)),z
    for i,j,m,r in [(.03,.82,shadow,.124),(.765,1.,rouge,.31)]:
        arr=[]
        for k in range(23):
            t=i+(j-i)*k/22;x=(6.7+17.25*t)*s;h=bot(t)
            arr.append((x,ey(x,h)-.26,h,.016+r*(sin(pi*k/22)**.63 if m==shadow else (.06+.94*sin(pi*k/32)))))
        shape(line(('眼尾朱砂' if m==rouge else '下睑')+side,arr,m,k=1,n=9),'Blink',shut_corner if m==rouge else shut)
    for t in (.62,.72,.8):
        x=6.7+17.25*t;h=bot(t)
        shape(draw('细睫'+side,[(x,h,.096),(x+.49,h+.67,.016)],shadow,s,.28,ey),'Blink',shut)
draw('鼻下',[(-1.45,130.1,.014),(-.25,130.51,.21),(.44,130.58,.028)],shadow)
draw('高光',[(-.78,126.7,.02),(-.45,127.6,.27),(-.17,127.77,.04)],lipshine)
def joy(x,y,h):
    z=h-1.58*(x/7.4)**2+.14
    return x*1.12,fy(x*1.12,z)+y-fy(x,h),z
shape(draw('薄唇',[(-7.6,139.85,.043),(-6.77,140.05,.265),(-3,140.17,.19),(0,140.29,.17),(3,140.13,.20),(6.5,140.0,.256),(7.6,139.79,.04)],lip),'Smile',joy)
shape(draw('唇光',[(-2,142.24,.012),(-.43,142.31,.295),(1.5,142.21,.028)],lipshine),'Smile',joy)
# Silver hair. Broad shaped ribbons plus narrow relief filaments.
part('02  银发  /  Crown','Head')
def frosting(p,u,v):
    x,y,h=p
    f=.52+.19*cos(2*pi*u*3+v)+.095*cos(2*pi*u*11-v*2)
    a=blend('B6BAE0','FCFCFF',f+.115*cos(u*39+v*3)+.105*sin(v*9+.18*x))
    a=blend(a,'FEFCFF',.44*exp(-((h-81-4*cos(x*.133))/5.9)**2))
    return blend(a,'EDE8FF',.29*smooth((h-150)/320))
def lock(name,pts,s=1,axis=(1,0,0),n=30,k=7):
    return pipe(name,sym(pts,s),hair,axis=axis,n=n,k=k,color=frosting)
def crown(u,v):
    a=2*pi*u;q=min(a,2*pi-a);b=v*(1.23+1.18*smooth((q-.62)/.96)-.53*exp(-((q-1.6)/.37)**2))+.001
    return 39.2*sin(a)*sin(b),3-44.6*cos(a)*sin(b),104-51.5*cos(b)
grid('霜冠 · Hair base',crown,hair,144,52,True,th=1.65,color=frosting)
for s in (-1,1):
    lock('分缝',[(1,-9,55,3,2),(15,-23,61,9,5),(27,-27,76,10,7),(32,-24,99,8,6),(31,-23,120,5,4),(33,-18,134,.08,.08)],s)
    lock('鬓发',[(1,-10,55,2,2),(20,-18,64,10,6),(33,-14,82,9,6),(36,-13,104,7,6),(34,-12,120,4,3),(37,-12,139,.08,.1)],s)
    lock('侧发',[(6,-11,54,2,1),(24,-4,64,7,5),(36,0,86,6,5),(38,2,105,5,4),(34,8,126,4,3),(41,22,155,.07,.09)],s)
    lock('颊侧发束',[(13,-25,62,3,2),(23,-32,77,7,5),(28,-34,101,5.4,4),(28.7,-31,121,3.3,2),(25,-30,135,1.86,1.5),(19,-29,141,.05,.05)],s)
    lock('薄鬓',[(24,-34,75,.28,.2),(31,-32,96,1.5,1.3),(32,-28,120,1.3,1),(28,-26,139,.04,.06)],s,n=15)
lock('刘海 · 右',[(3,-12,55,3,2),(-11,-27,62,10,4),(-20,-36,78,9.1,5.3),(-24,-39,99,5,3.6),(-26,-36,116,2.3,1.7),(-22,-33,132,.06,.04)])
lock('刘海 · 左',[(0,-10,54,2,1.3),(11,-27,61,10.8,5.2),(18,-38.5,80,12.3,6),(23,-40,99,8.8,4.1),(29,-34,112,3.2,2.9),(33,-29,119,.08,.08)])
lock('刘海 · 中分',[(1,-13,53,2,1.2),(-.2,-27,61,12,5.7),(2,-40,81,14.7,6.4),(10,-43,97,10,4.1),(20,-42,105,4.2,2.6),(28,-38,108,.08,.05)])
lock('刘海 · 掠眼弧',[(-1,-18,56,1.2,1),(-10,-31,65,7,4.2),(-12.5,-42,81,8.5,4.75),(-8,-47,97,7.6,3.8),(.14,-45.45,111.8,4.75,2.48),(12.6,-44.67,124.2,3.84,2.27),(25.6,-37.4,131.3,2,1.3),(33.7,-30,130.6,.12,.11),(36,-27,127.4,.024,.03)],axis=(1,0,0),n=42)
lock('弧光 · 01',[(-7,-33,67,.1,.08),(-13.6,-45,85,1.1,.9),(-9.1,-49.5,102,1.23,.86),(2,-49,116,.84,.6),(12.8,-46,126,.08,.08)],n=15)
lock('弧光 · 02',[(-5,-35,69,.15,.09),(1,-46,91,1.36,.88),(8,-46.8,104,1.02,.66),(17,-43,111,.06,.04)],n=16)
lock('发梢 · 羽',[(-3,-14,55,.07,.05),(-7,-19,52,1,.56),(-16,-23,56,1.25,.61),(-26,-24,69,.04,.04)],n=16)
line('光丝',[(-8,-36,66,.03),(-11.8,-44.9,79,.22),(-9.2,-50,95,.24),(-.46,-47.95,111,.15),(12,-46.83,124.3,.03)],hairline,k=8)
part('03  流银  /  Long hair','Mane')
for s in (-1,1):
    for i in range(6):
        a=(i+.46)*.264;xx=sin(a);yy=cos(a)
        sl=[-3,6,-6,4,-4,7][i]+s*3.4
        h=[612,637,601,655,609,632][i]+[5,-10,11,7,-8,13][i]*s
        lock('后发 · %02d'%i,[(xx*4,-5+yy*9,53,3.6,1.8),(xx*23,2+yy*29,62,8,3.4),
            (xx*39,4+yy*44,96,8.1,5.5),(xx*34,23+yy*34,145,9,6.8),
            (xx*39,49+yy*30,188,9,7.5),(xx*52,66+yy*31,255,10,8.2),
            (xx*66+sl*.34,81+yy*31,333,12.5,9),(xx*89+sl*.45,99+yy*25,419,15,10),
            (xx*115+sl*.5,111+yy*28,480,16,10.2),(xx*119+sl,120+yy*26,h-71,11.8,7.9),
            (xx*106+sl,105+yy*24,h-21,4.7,3.16),(xx*87+sl,88+yy*27,h,.044,.037)],s,(s*yy,-xx,0),n=26)
    for i in range(5):
        d=i/5
        end=536+18*i+(i%2)*33+5*s
        lock('叠羽 · 冷银',[(5+3*i,41-2*i,84,1.2,.85),(11+5*i,61-4*i,149,4.1,3.6),(3+10*i,89-5*i,201,5.7,3.2),(7+14*i,114-4*i,310,7.8,4.1),(2+20*i,133-4*i,413,9.4,5.4),(17+23*i,151-4*i,end-76,7.2,4.15),(6+24*i,151-4*i,end-30,3.9,2.6),(-10+23*i,139-4*i,end,.03,.04)],s,n=21)
        lock('银缕 · 细',[(35,28,128,.13,.14),(32+4*i,76-8*i,226,1.46,1.22),(24+14*i,124-9*i,335,1.2,.94),(9+24*i,144-6*i,449,2.5,1.45),(21+24*i,151-5*i,526,2.24,1.68),(22+22*i,153-4*i,561,1.53,1.22),(-2+20*i,142-6*i,594-i*4,.044,.05)],s,n=14)
    for i in range(3):
        lock('流光 · 外翘',[(31,12,115,.8,.4),(36+i*2,48,194,3,2.3),(58+i*5,72,303,2.4,2.6),(96+i*7,97,395,4-i,2.3),(125+i*5,101+i*7,501,5.1-i,3),(119+i*6,103+i*10,565+i*14,2.8-i,2),(85+i*7,64+i*10,620+i*9,.03,.04)],s,n=14)
    lock('前发 · 绸缎',[(33,-14,99,4.6,4),(30,-14,138,6.5,6),(28,-28,170,6.3,5.1),(36,-43,203,6.5,5),(38,-53,246,5.87,5.2),(34,-54,297,6.2,4.6),(38,-48,336,5.6,3.67),(51,-43,363,2.6,1.9),(64,-31,366,.04,.04)],s,n=30)
    lock('前发 · 碎发',[(33,-13,119,.65,.46),(31,-23,149,2.25,1.7),(40,-37,175,1.7,1.46),(57,-36,194,1.54,1.1),(83,-27,205,.05,.04)],s,n=18)
    lock('前发 · 透光',[(34,-43,204,.4,.27),(34,-52,228,1.34,.8),(31,-54,270,1.7,.97),(30,-53,317,1,.7),(39,-43,361,.06,.03)],s,n=14)
    lock('鬓后游丝',[(32,5,126,.53,.46),(37,22,154,2.4,1.77),(43,31,174,1.3,1.14),(57,33,181,.065,.04)],s,n=14)
if os.environ.get('FACE'):
    col=group('test')
    for k,a in [('a',0),('b',29),('s',90)]:
        render(scene,camera(k,a,1,(0,0,113),145),P/('yk_'+k+'.png'),715,715,4)
    sys.exit()
# Fitted tailoring. The y surface is shared by brocade, waist straps and coat facings.
part('04  夜堇 · 背心与翻领  /  Tailoring','Chest')
tor=[(169,19,20.5,0),(176,35,24.5,0),(184,59,33,1),(193,78,39,1),(215,82,44,2),(240,79,48,2),(265,73.5,46,3),(304,63,41,3),(345,53,35,2.5),(367,52,34,2),(389,56,36,2),(417,63,39,2),(431,65,40,2)]
def core(a,h,d=0):
    w,r,y=section(tor,h)
    return ((w+d)*sin(a),y-(r+d)*cos(a),h)
def front(x,h,d=0):
    w,r,y=section(tor,h)
    return y-(r+d)*sqrt(max(.0001,1-(x/(w+d))**2))
def tf(x,h,d=0):return (x,front(x,h,d),h)
grid('靛蓝 · Waistcoat',lambda u,v:core(u*2*pi,169+262*v),indigo,100,104,True,True)
for s in (-1,1):
    def lapx(h):
        return section([(173,13),(191,17),(218,25),(258,35),(287,42),(317,48),(358,52),(390,55),(418,60),(430,63)],h)[0]
    def coat(u,v):
        h=173+256*v
        w=section(tor,h)[0]
        a=math.asin(min(.932,lapx(h)/(w+2.6)))
        return core(s*(a+(pi-a)*u),h,2.6)
    grid('礼服 · Cutaway',coat,ivory,76,88,th=1.45,rev=s<0)
    circ('前襟 · Piping',lambda v:coat(0,v),pearl,1.15,88)
    # Lapel outline flares from notch to shoulder and returns to the side dart.
    outer=[(20,173),(44,179.5),(66,186),(62.6,195),(56,201),(58.4,208),(55.3,224),(47.5,250),(43,281)]
    def lapel(u,v):
        x1,h1=path(outer,v)
        h2=173+108*v
        x2=lapx(h2)-4.2
        return tf(s*(x1*u+x2*(1-u)),h1*u+h2*(1-u),5.45+sin(pi*u)*1.65)
    grid('折峰领 · Peak lapel',lapel,silk,18,64,th=1.6,rev=s<0)
    circ('领边暗金',lambda t:lapel(.982,t),gold,1.08,95)
    circ('领边明线',lambda t:lapel(.936,t),goldlit,.51,95)
    circ('后中裁片',lambda t:core(s*(2.3+.26*t),203+221*t,3.51),mist,.54,45)
    line('后背金线',[core(s*a,h,3.44) for a,h in [(1.92,191),(2.13,202),(2.38,221),(2.64,241),(2.88,258),(3.14,275)]],gold,.86,k=6)
    # dark collar triangles
    def fall(u,v):
        return tf(s*((.8+16*v)*(1-u)+(19+13*v)*u),172+v*(48-23*u)+1.5*(1-v)*u,8.12)
    grid('立领 · Indigo',fall,dark,16,20,th=1.4)
    circ('衣褶缝',lambda t:tf(s*(13+8*t),240+167*t,1.32),dark,.63,56)
bind='Chest'
part('05  黑桃 · 领巾  /  Jabot','Chest')
lathe('内立领',[(159.4,17.8,20,0),(171,19,21,0),(177,21,24,0),(181,25,27,0)],silk)
def ruff(u,v):
    a=u*2*pi;f=cos(a*24)
    return ((19.45+f*.75-1.4*v)*sin(a),-(21.5+f*.78-.55*v)*cos(a),157.5+v*15+(3.4*cos(a)+.66*f)*(1-v))
grid('叠褶领 · Ruffle',ruff,silk,240,10,True,th=.78)
circ('银缎包边',lambda t:ruff(t,0),pearl,.41,245)
lathe('领带 · Choker',[(171,19.8,23.7,0),(172.6,20.7,25,0),(179,23,32.5,0),(183,22.5,27,0)],dark,offset=lambda p,a,v:(p[0],p[1]-6.3*max(0,-cos(a))**2*smooth((v-.22)/.44),p[2]))
def tape(u,v,side):
    x=side*(7+12*v+(u-.5)*(6+6*sin(pi*v)))
    h=215+110*v+5*(u-.5)
    return tf(x,h,8+3*cos(pi*v))
for s in (-1,1):grid('绯红缎带',lambda u,v:tape(u,v,s),rose,12,32,th=.94)
def tassel(u,v):
    x=(u-.5)*(13+v*5)
    return tf(x,217+64*v,10+v*.9+cos(pi*14*u)*.54)
grid('蓝绶 · Tassel',tassel,blue,70,32,th=1)
for v in (.68,.723,.754):
    circ('束线',lambda t:tassel(t,v),mist,.77,25)
for j in (1,0):
    def cravat(u,v):
        q=u*2-1
        x=q*(4.2+(16+2*j)*v**.92)
        h=179+v*(46+13*j+2*cos(q*pi*2.6))-.7*abs(q)
        return tf(x,h,15+4*(1-j)+cos(q*2.8*pi)*v*2.05-4.5*(1-v)-6*(1-v)**5)
    grid('层叠领巾',cravat,silk,68,36,th=1.13)
    circ('杏色滚边',lambda t:cravat(t,1),coral,.94,78)
    grid('领巾反面',lambda u,v:(cravat(u,1)[0]*(1-.12*v),cravat(u,1)[1]+8*v,cravat(u,1)[2]+5*v-3*sin(pi*v)),coral,64,10,th=.6)
x,y,h=cravat(.5,.397)
fillmark('黑桃 · Spade',(x,y-1.84,h),4.45,4.62,dark,True)
jewelcut('领针 · Rim',(0,-41.02,178.9),6.2,5.85,2.4,gold)
jewelcut('领针 · Topaz',(0,-43.2,178.9),4.75,4.37,1.77,goldlit)
# Silver braid, weighted ends and jacket cords
part('06  连环银扣  /  Filigree','Chest')
def mount(x,h,d=0):
    # Work around the edge of the lapel
    return tf(x,h,7.23+d)
for s in (-1,1):
    x=s*26.45
    oval('缀扣',mount(x,273,1.5),(3.86,2.7,4.45),gold,24)
    oval('缀扣亮部',mount(x,273,3.8),(2.33,1.6,2.82),light,22)
    line('短穗带',[mount(x,275),mount(x+s*1,284),mount(x+s*1,295)],steel,1.31,k=5)
    pipe('银穗',[(*mount(x+s*1,h),w,1.65) for h,w in [(289,1.8),(292,2),(309,2.5),(311,.68)]],silver)
def braidpoint(x,z,d=0):
    return mount(44+.436*x+.15*z,239+.49*z-.14*x,d+.44)
for j,R in enumerate([[(0,0),(-9,-7),(-11,-19),(-4,-28),(4,-26),(10,-16),(6,-4),(-8,19),(-13,30),(-22,38)],[(1,3),(12,-8),(22,-4),(24,8),(16,21),(8,31),(6,46),(-2,62)],[(5,9),(-10,1),(-21,7),(-22,21),(-11,31),(15,40),(24,51),(23,63),(12,82)],[(10,21),(18,13),(28,15),(33,27),(30,37),(17,48),(13,62),(12,82)],[(7,-3),(-1,1),(-6,11),(-4,23),(9,30),(22,31),(31,39),(32,47),(23,64)]]):
    pts=[braidpoint(x,h,.75*cos(k*2.4+j)) for k,(x,h) in enumerate(R)]
    line('扣结 · Patina',pts,steel,1.08,k=5,n=10)
    line('扣结 · Highlight',[(x-.24,y-.73,h-.23) for x,y,h in pts],light,.61,k=5,n=8)
    if j<3:
        q=pts[-1]
        oval('银珠',q,(2.35,2.31,2.4),silver,24)
        oval('珠光',(q[0]-.54,q[1]-1.9,q[2]-.6),(.71,.68,.68),silk,14)
for X,H in [(2,2),(18,38)]:
    outline('镂空菱形',braidpoint(X,H,1),2.7,4.73,silver,.75,-.2)
for i in range(3):
    arr=[mount(66+3*i-17*t,189+i*3+(37-3*i)*t,2) for t in [0,.18,.45,.75,1]]
    line('肩绶 · Braided',arr,silver,1.09,k=6,n=10)
    x,y,h=arr[-1]
    pipe('绳坠',[(x,y,h-1,.86),(x-.94,y-.4,h+2,1.87),(x-2.56,y-.57,h+5,1.55),(x-3,y-.64,h+5.6,.44)],light,n=16)
# Sloped belt, fittings and two individually interlaced festoons.
part('07  红心 · 腰带与银链  /  Belt','Hips')
def belt(a,t=.5,d=0):
    h=403-15.5*sin(a)+(t-.5)*21.5
    return core(a,h,7+d)
grid('斜腰带 · Ivory',lambda u,v:belt(u*2*pi,v),silk,154,14,True,th=2.6)
for t in (0,1):
    circ('腰带线',lambda u:belt(u*2*pi,t,.94),silver,.73,170)
def cord(u,v):
    a=2*pi*u
    return core(a,376-12*sin(a)+(v-.5)*5.25,4.6)
grid('束带 · Fine',cord,ivory,140,6,True,th=1.26)
line('纵向扣带',[tf(x,h,5.2) for x,h in [(-25,305),(-17,334),(-9,360),(1,384),(9,404)]],pearl,1.83,k=6)
for a in (-.22,.146):
    pts=[(*belt(a,t,3.23),w,1.92) for t,w in [(-.16,3.7),(-.03,2.34),(.17,1.87),(.85,1.87),(1.03,2.4),(1.15,3.8)]]
    pipe('扣柱 · Brass',pts,gold,n=12,k=3)
    for q in (pts[0],pts[-1]):jewelcut('錾花',q[:3],3.71,3.1,2.3,goldlit,-.17)
x,y,h=belt(-.032,.5,1.83)
fillmark('红心 · Heart',(x,y,h),4.03,3.93,jewel)
oval('红心光泽',(x-1.83,y-.69,h-1.46),(.62,.28,.47),gleam,12)
for j in range(3):
    oval('带孔',belt(-.37-.104*j,.54,1.35),(1.09,1.14,1.12),dark,12)
poly('带扣',[belt(a,t,3.46) for a,t in [(-1.04,.23),(-.621,.23),(-.621,.76),(-1.04,.76),(-1.04,.23)]],gold,1.82)
line('针扣',[belt(-.97,.5,3.54),belt(-.58,.5,4.73)],goldlit,1.6)
for s in (-1,1):
    def stream(u,v):
        return (-53+v*(4+s*5.6)+9*(u-.5),-34-10*v-1.6*cos(u*4.7)+s*2,414+v*(60-6*s)+u*(6*s))
    grid('枫色短绶',stream,rose,10,28,th=1.1)
    circ('金丝',lambda t:stream(.08,t),coral,.36,40)
jewelcut('侧扣',(-52,-36.5,413),6.21,5.8,3.45,goldlit,-.16)
# Trousers
part('08  长裤  /  Trousers','Hips')
lathe('腰臀',[(392,52,32,2),(406,57,35.5,2),(429,64,39,3),(448,64,39,3),(460,59,34,3),(473,46,28,4),(482,12,12,3)],trousers,78)
for s,side in [(-1,'.R'),(1,'.L')]:
    bind='Leg'+side
    def pants(u,v):
        h,w,r,y,x=path([(425,26,27,4,31),(441,31.8,36,3,32),(465,33,38,2,32.8),(492,32.6,36,1,33.7),(540,30,34,-.9,35.5),(600,25.6,27,-2,36.9),(642,21.8,23,-3,38),(655,23,24,-3,38),(664,22,23,-3,38),(676,22.7,23,-1,38),(696,19.6,21.6,0,38),(724,18,18,0,38)],v)
        a=u*pi*2
        f=(1+cos(2*a+1.34))*.64*sin(.33*h+5*sin(a))*exp(-((h-665)/27)**2)+1.72*sin(.19*h+2*cos(a))*exp(-((h-465)/22)**2)
        return s*x+(w+f)*sin(a),y-(r+f+.95*cos(a*4))*cos(a),h
    grid('长裤'+side,pants,trousers,74,116,True,True)
    circ('侧缝'+side,lambda t:pants(.25*s,t),pearl,.49,96)
    circ('裤线'+side,lambda t:pants(0,.25+t*.38),pearl,.44,62)
line('中缝',[(0,-38,417,.33),(0,-38,439,.61),(0,-34,453,.52),(0,-28,462,.1)],mist)
# Metal links in the plane of the drape, alternating by 62 degrees.
part('09  双链 · 菱坠  /  Chains','Thigh.L')
def chain(fun,count):
    for i in range(count):
        t=i/(count-1);p=Vector(fun(t));q=Vector(fun(t+.002))-Vector(fun(t-.002))
        d=q.length/(count-1)/.004;q.normalize()
        b=Vector((0,1,0)).cross(q).normalized()
        b=Matrix.Rotation(radians(47 if i%2 else -22),3,q) @ b
        def ring(u):
            a=2*pi*u
            return tuple(p+q*(d*.73*cos(a))+b*(1.36*sin(a)))
        circ('链环 · %02d'%i,ring,silver,.52,16)
for j in range(2):
    arc=[(60,-24,412),(62,-35,449+7*j),(57,-41,474+10*j),(47,-43,484+13*j),(34,-42,489+12*j),(23,-40,487+9*j),(16,-37.8,482+4*j)]
    chain(lambda t:path(arc,t),30+j*4)
oval('腰带挂扣',(33,-37.65,395),(2.62,4.85,2.72),gold)
jewelcut('挂扣 · 银心',(33,-42.1,395),1.87,2.12,1.17,light)
line('坠链 · 短绳',[(33,-41,395),(32,-41,415),(29.8,-40.2,431),(26.94,-39.3,449)],silver,.77,k=5)
line('坠链 · 系结',[(21.1,-39,472.9),(20,-39.2,471),(16.7,-39,471.2)],silver,.82,k=4)
line('坠链 · 下坠',[(17.37,-39,488.6),(13.4,-40.8,493.1),(9.83,-41,495.61)],silver,.71,k=4)
line('坠链 · 右坠',[(33,-42,489),(32.58,-41,487.35)],silver,.86,k=3)
for hx,hy,hz in [(32,-41,412),(26.94,-39,449),(18,-39,473)]:
    circ('绳环',lambda t:(hx+1.28*cos(2*pi*t),hy,hz+1.7*sin(2*pi*t)),silver,.62,20)
line('绶钉垂环',[(55,-23.6,391),(58.4,-24,401),(60,-24,412)],silver,1.3,k=5)
oval('腰钉',(60,-24,412),(3.6,3.7,3.6),silver)
oval('绶钉',(55,-22.6,391),(3.21,4.28,3.15),gold)
oval('绶钉亮部',(55,-26.1,391),(1.81,1.61,1.84),light)
for x,y,h,w,d,a in [(24,-39,461,5.9,12.3,.24),(17,-39,480,4.65,8.8,-.04),(25,-41,500,8.05,14.75,.54),(13,-41,504,5.21,9,-.36)]:
    outline('菱坠暗边',(x,y,h),w,d,steel,1.13,a)
    outline('菱坠亮边',(x,y-.8,h),w,d,light,.64,a)
    jewelcut('绯晶',(x,y,h),w*.54,d*.53,2.84,jewel,a)
# Split coat panels, tucked beneath the belt.
part('10  风衣摆  /  Coat tails','Tails')
def panel(u,v):
    a=(2*u-1)*1.29
    top=402-15.5*sin(a)
    h=top+v*(536-10*(1-cos(a))-top)
    w,r,y=section(tor,h)
    add=3.55+smooth((h-top-11)/34)*.67
    return ((w+add+5*v)*sin(a),y+(r+add+6*v)*cos(a),h)
grid('内摆 · 象牙白',panel,ivory,84,33,th=1.54,rev=True)
circ('内摆包边',lambda t:panel(t,1),pearl,1.17,80)
circ('中缝 · 内摆',lambda t:panel(.5,t),mist,.64,48)
circ('中缝 · 背心',lambda t:core(pi,275+t*130,3.53),gold,.73,76,bone='Chest')
for s in (-1,1):
    for j in (0,1):
        def split(u,v):
            a=(.05+u*.95)*pi/2
            if j==1:a=.19+u*.97
            else:a=1.10+u*.97
            r=64+v*58+sin(pi*v)*4
            x=(r*sin(a)+v*(10*sin(u*4.1+j*1.8)+10*j))
            y=3+(42+42*v)*cos(a)+v*36+(2+4.1*v)*sin(u*pi*2.4)
            h0=401-15.5*s*sin(a)
            h=h0+v*((659+94*u-25*j)-h0)+v**2*(15*sin(pi*u))
            w,depth,base=section(tor,h)
            f=smooth((h-h0-11)/50)
            offset=4.35+smooth((h-h0-9)/17)*(5.42+1.95*j)
            x=x*f+(w+offset)*sin(a)*(1-f)
            y=y*f+(base+(depth+offset)*cos(a))*(1-f)
            return s*x,y,h
        def cloth(p,u,v):
            c=blend('F9F6FF','A1BEF7',smooth(.05+1.1*v))
            return blend(c,'536BB0',smooth((v-.56)/.44))
        grid('渐蓝后摆 '+str(j),split,tails,46,74,color=cloth,th=1.69)
        for u in (0,1):circ('银绲边',lambda t:split(u,t),mist,.64,86)
# Sleeve, embroidered turned cuff, glove and hands
for s,side in [(-1,'.R'),(1,'.L')]:
    part('11  繁花 · 袖与手套  /  Gloves'+side,'UpperArm'+side)
    def sleeve(u,v):
        x,y,h,w,d=path([(69,1,187,8,12),(75,2,191,16,20),(80,2,202,20,25),(83,1,230,22.6,26.1),(89,0,272,21,23),(99,-1,312,18,20.8),(104,-2,334,20,22),(107,-3,345,17.7,19),(107,-4,360,18,18)],v)
        a=2*pi*u
        f=(.24+v**2*1.26)*sin(5*a+3*v)*cos(14*v-2*sin(a))
        return s*(x+(w+f)*sin(a)),y-(d+f)*cos(a),h-.16*w*sin(a)
    grid('礼服袖'+side,sleeve,ivory,74,65,True,True,rev=s<0)
    circ('纵缝',lambda v:sleeve(.27,v),pearl,.63,68)
    bind='ArmFlex'+side
    pipe('肘带'+side,sym([(107,-3,347,19,20),(112,-5,369,20,20),(115,-6,393,17.4,18),(116,-6,403,16,16)],s),dark,n=38)
    def trim(a,v,d=0):
        h=337+42*v
        w=25+2*cos(pi*v*2)+1.7*v+d
        x=105+8.9*v+w*sin(a)
        return s*x,-3.-2.4*v-w*cos(a),h-w*.197*sin(a)+1.64*cos(a*3)*v**6
    grid('翻袖'+side,lambda u,v:trim(u*2*pi,v),pearl,112,23,True,False,th=1.5,rev=s<0)
    for t,w,m in [(.015,1.46,silver),(.1,.61,light),(.92,.72,silver),(1,1.3,steel)]:
        circ('袖缘',lambda u:trim(u*2*pi,t,.93),m,w,119)
    for i in range(5):
        a=i*2*pi/5
        for l in (-1,1):
            pts=[(0,.825,.18),(.041,.62,1.48),(.112,.43,1.13),(.21,.31,.77),(.349,.245,.77),(.472,.274,1.17),(.52,.387,1.2),(.464,.516,.92),(.332,.53,.71),(.295,.447,.56),(.355,.397,1.45),(.389,.44,.05)]
            line('莨苕纹',[(*trim(a+l*x,z,1.22),r) for x,z,r in pts],silver,n=9,k=3)
        line('花尖',[(*trim(a,z,1.16),r) for z,r in [(.62,.05),(.408,.81),(.26,1.87),(.15,.07)]],light,n=7,k=4)
    bind='Forearm'+side
    def bracer(a,v,d=0):
        r=19.5-9.2*v+1.54*sin(v*2*pi)+d
        x=116+18.8*v+r*sin(a)
        return s*x,-6-9*v-r*cos(a),396+74*v-.248*r*sin(a)
    grid('长手套'+side,lambda u,v:bracer(u*pi*2,v),silk,80,44,True,True,rev=s<0)
    def rim(u,v):
        a=2*pi*u
        t=-.13*(1-v)*(.55+.55*cos(a*11))+.031*v
        return bracer(a,t,1.56-1.1*v)
    grid('尖蕾丝'+side,rim,silk,152,8,True,th=.82)
    for i in range(11):
        oval('绣孔',bracer(i*2*pi/11,-.044,1.57),(1.09,1.04,1.79),mist,14)
    for j in range(6):
        a=j*pi/3
        for l in (-1,1):
            line('金边',[(*bracer(a+l*x,z,.51),r) for x,z,r in [(.526,.033,.37),(.196,.112,.69),(.025,.176,.87),(.027,.288,.58),(.011,.685,.48),(.03,.84,.55),(.51,.961,.39)]],gold,n=8,k=4)
        line('嵌片',[(*bracer(a,z,.75),r) for z,r in [(.025,.05),(.117,1.73),(.221,.81),(.71,.07)]],goldlit,n=8,k=4)
    bind='Hand'+side
    pipe('手掌'+side,sym([(133,-14,460,10.57,10.74),(136,-15,470,11.1,10.8),(138,-17,482,13.7,9.65),(139,-18,493,14.13,8.89),(140,-19,500,12.66,7.3),(141,-19,504,9.5,5.5),(141,-19,505,3.4,2.58)],s),silk,n=28,k=6)
    pipe('拇指'+side,sym([(130,-18,479,5.8),(125,-23,488,5.92),(124,-25,496,4.3),(125,-27,507,3.52),(124,-28,513,2.24),(123,-28,514,.17)],s),silk,n=18,k=6)
    for i in range(4):
        x=129.7+6.63*i
        z0=499.5-i*1.32
        z=[534,540,535,527][i];r=[3.84,3.91,3.58,3.02][i]
        y=-23+2.4*i
        pipe('指 '+str(i+1)+side,sym([(x,y,z0-6,r*1.07),(x+.7,y,z0+3,r),(x+2.2+i*.70,y-1.65,z0+(z-z0)*.46,r*.965),(x+.7+i*.76,y-4.31,z-9,r*.79),(x-2.2+i*.84,y-7,z-2,r*.61),(x-3.2+i*.84,y-8,z,.09)],s),silk,n=18,k=5)
# Half mantle. Separate front hem, lining and braided cords.
part('12  单肩披风  /  Mantle','Cape')
def cape(u,v):
    # u starts at the front of the wearer's left shoulder
    a=u*pi*.78
    x0,y0,h0=path([(67,-30,188),(85,-28,196),(101,-16,204),(103,6,204),(96,23,200),(79,32,193),(49,33,191)],u)
    x1=173-136*u**1.35+5*sin(3*pi*u)
    y1=-24+95*sin(u*pi*.58)
    x=x0*(1-v)+x1*v+12*sin(pi*v)*(1-u)+7*(1-exp(-v*22))*(1-v)*sin(pi*u)
    y=y0*(1-v)+y1*v+7*sin(pi*v)*(u-.6)+sin(u*pi*7)*v**.77*7
    h=h0*(1-v)+(382+52*u-8*cos(6*pi*u))*v
    return x,y,h
grid('风氅 · 表',cape,ivory,92,66,th=1.68)
def lining(u,v):
    q=Vector(cape(u,v))
    du=Vector(cape(u+.0001,v))-q;dv=Vector(cape(u,v+.0001))-q
    return tuple(q-du.cross(dv).normalized()*1.23)
grid('风氅 · 里',lining,mist,92,66,th=.5)
for u in (0,1):
    circ('披风滚边',lambda t:cape(u,t),pearl,1.33,100)
circ('披风底边',lambda t:cape(t,1),silver,1.08,100)
for i in range(3):
    bind='Chest'
    flow=[(61,-30,185+i)]
    for j in range(31):
        u=j/30
        x,y,h=cape(u,.006+(.022+.038*i)*sin(pi*u)**.78)
        flow.append((x+3.37*sin(pi*u),y-3.76*cos(pi*u),h))
    line('肩饰 · Loop '+str(i),flow,silver if i==0 else pearl,2.18,k=3,n=12)
jewelcut('肩章',(63,-31,186),5.1,4.1,3.1,goldlit)
# Boots. The shaft, instep and toe use one continuous loft.
for s,side in [(-1,'.R'),(1,'.L')]:
    part('13  锦靴  /  Boot'+side,'Shin'+side)
    last=[(678,19,21,-1),(694,22.8,25,-.6),(712,22.75,26,1),(745,22.35,27.1,3.6),(776,21.44,26,4.85),(806,18.1,22.7,4.22),(839,13.9,18.2,2.1),(857,13.4,17.88,.5),(873,14.75,21.5,-1),(884,15.5,26,-5.71),(896,18.03,34.87,-13.55),(905,20,45.8,-24.5),(912,21.25,50,-28.5),(918,21.72,51.2,-29.9)]
    def boot(a,h,d=0):
        w,r,y=section(last,h)
        frac=smooth((h-881)/33)
        x=(w+d)*sin(a)*(1-.34*frac*max(0,cos(a))**4)
        yr=y-(r+d)*cos(a)
        return s*(38+x-.106*yr),yr,h-6.3*smooth((h-903)/15)*smooth((yr+32)/41)
    grid('长靴'+side,lambda u,v:boot(u*pi*2,678+240*v),leather,84,110,True,True,rev=s<0,bone='Ankle'+side)
    def bootcuff(a,t,d=0):
        a=abs((a+pi)%(2*pi)-pi)
        return 680+abs(a-pi*.5)*.77+22*max(0,1-abs(sin(a)))**1.25+40*t
    def turn(a,v,d=0):
        return boot(a,bootcuff(a,v),1.25+3.78*(1-v)+d)
    grid('双峰翻边'+side,lambda u,v:turn(u*2*pi,v),cuff,148,23,True,th=1.4,rev=s<0)
    for t,m,w in [(0,steel,1.64),(.084,light,1.08),(.16,silver,.55),(.94,silver,.73),(1,steel,1.26)]:
        circ('翻边滚条',lambda u:turn(2*pi*u,t,.9),m,w,156)
    for l in (-1,1):
        line('靴口卷纹',[(*turn(l*a,t,.92),r) for a,t,r in [(.091,.91,.1),(.32,.62,1.1),(.56,.357,.77),(.87,.272,.92),(1.23,.34,1.31),(1.31,.55,1.04),(.98,.693,.98),(.71,.644,1.1),(.77,.48,.94),(.988,.479,1.73),(1.03,.54,.09)]],light,k=4)
        line('绕边',[boot(l*a,h,dr) for a,h,dr in [(1.34,680,5.7),(.94,684,6),(.45,691,6),(.02,702,6),(-.27,714,5),(-.515,728,3.5),(-.76,734,2.65)]],silver,1.64,k=6)
    for i in range(4):
        h=735+22.5*i;w=(5.77-.76*i)
        for l in (-1,1):
            pts=[]
            for a,z in [(0,h-11.25),(w*l,h),(0,h+11.25)]:
                pts.append(boot(a/section(last,z)[0],z,1.4))
            poly('菱格 · Rose gold',pts,gold if i%2 else coral,1.08)
    for l in (-1,1):
        circ('胫缝',lambda t:boot(l*(.043+.22*exp(-((t-.78)/.11)**2)),814+68*t,1.18),gold,.61,48)
        circ('靴后缝',lambda t:boot(pi+l*.155,735+149*t,.8),pearl,.67,56)
    bind='Foot'+side
    def bottom(a,t):
        x,y,h=boot(a,918,1.07)
        return x,y,h+6*t-1.74*cos(a)
    grid('鞋底'+side,lambda u,v:bottom(u*2*pi,v),steel,88,10,True,True,rev=s<0)
    circ('鞋沿',lambda t:bottom(t*2*pi,.17),gold,1.37,144)
    lathe('方跟'+side,[(916,12.1,13,4,37*s),(919,14.9,15,4,37*s),(927,14.31,14.2,6,37*s),(930,14.2,14.2,6,37*s)],cuff,48)
    for l in (-1,1):
        circ('鞋面镶边',lambda t:boot(l*(1.34*t**.8),876+42*t**.51,1.15),gold,1.08,65)
        circ('鞋面内镶',lambda t:boot(l*(1.12*t**.85),889+29*t**.55,1.2),goldlit,.89,56)
    circ('鞋尖中缝',lambda t:boot(0,876+42*t,.89),gold,.71,48)
    lathe('前掌'+side,[(918,21.2,30,-47,43*s),(922,21,31.5,-47,43*s),(928,20,29,-47,43*s),(930,19,27,-47,43*s)],cuff,48)
# Stage and cameras. Views use a common horizon. Hero is also the startup render.
col=group('02  镜头  /  Cameras')
cams={'Hero':camera('01  白银骑士',19,2.5,(4,5,493),966),
      'Front':camera('02  正面',0,0,(4,0,490),935),
      'Profile':camera('03  侧面',90,0,(0,31,490),935),
      'Back':camera('04  背面',180,0,(0,0,490),935),
      'Portrait':camera('05  眉眼',5,1,(0,-5,142),210),
      'Smile':camera('06  浅笑',-23,1,(0,0,141),216),
      'Details':camera('07  服装',21,1.7,(0,0,343),412),
      'Seams':camera('09  后襟',180,0,(0,0,366),438),
      'Eyes':camera('08  眼尾',0,.4,(0,-24,113),86)}
scene.camera=cams['Hero']
scene.render.resolution_x=1116;scene.render.resolution_y=1920
def proof():
    for k in os.environ.get('TEST','').split(','):
        if k:render(scene,cams[k],P/('yk_'+k+'.png'),730,1310 if k in ('Hero','Back','Front','Profile') else 730,3)
if os.environ.get('TEST') and not os.environ.get('RIG'):
    proof();sys.exit()
# Deformation rig. The two shape controls use property drivers only, no scripted expressions.
col=group('00  骨架与表情  /  Controls',model)
data=bpy.data.armatures.new('Cael · FK')
rig=newobj('叶瑄  /  Controls',data)
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
def bone(name,start,end,parent=None):
    b=data.edit_bones.new(name);b.head=pos(start);b.tail=pos(end)
    if parent:b.parent=data.edit_bones[parent]
bone('Root',(0,0,930),(0,0,842))
bone('Hips',(0,0,434),(0,0,363),'Root')
bone('Chest',(0,0,363),(0,0,162),'Hips')
bone('Head',(0,0,162),(0,0,78),'Chest')
bone('Mane',(0,41,156),(0,126,585),'Chest')
bone('Cape',(81,4,201),(148,48,392),'Chest')
bone('Tails',(0,31,402),(0,87,702),'Hips')
for s,side in ((-1,'.R'),(1,'.L')):
    bone('UpperArm'+side,(79*s,0,196),(108*s,-3,350),'Chest')
    bone('Forearm'+side,(108*s,-3,350),(134*s,-15,468),'UpperArm'+side)
    bone('Hand'+side,(134*s,-15,468),(141*s,-18,516),'Forearm'+side)
    bone('Thigh'+side,(32*s,0,436),(38*s,-3,667),'Hips')
    bone('Shin'+side,(38*s,-3,667),(38*s,0,867),'Thigh'+side)
    bone('Foot'+side,(38*s,0,867),(43*s,-67,914),'Shin'+side)
bpy.ops.object.mode_set(mode='OBJECT')
data.display_type='STICK'
rig.show_in_front=True
for o in allobjs:
    b=bonespec[o]
    def attach(n):
        assert n in data.bones,n
        g=o.vertex_groups.new(name=n)
        g.add(range(len(o.data.vertices)),1.,'REPLACE')
    def transition(n1,n2,start,end):
        assert n1 in data.bones and n2 in data.bones
        bins={}
        for i,v in enumerate(o.data.vertices):
            q=round(smooth((unpos(v.co)[2]-start)/(end-start))*1000)
            bins.setdefault(q,[]).append(i)
        for n,flip in [(n1,True),(n2,False)]:
            g=o.vertex_groups.new(name=n)
            for q,idx in bins.items():
                w=(1000-q if flip else q)/1000
                if w:g.add(idx,w,'REPLACE')
    if b.startswith('Leg'):transition('Thigh'+b[-2:],'Shin'+b[-2:],633,690)
    elif b.startswith('ArmFlex') or b.startswith('UpperArm'):transition('UpperArm'+b[-2:],'Forearm'+b[-2:],322,377)
    elif b.startswith('Ankle'):transition('Shin'+b[-2:],'Foot'+b[-2:],844,888)
    elif b.startswith(('Hand','Forearm')):transition('Forearm'+b[-2:],'Hand'+b[-2:],457,479)
    elif b=='Mane':transition('Head','Mane',127,220)
    elif b=='Tails':transition('Hips','Tails',411,511)
    elif b=='Cape':transition('Chest','Cape',202,268)
    elif o.name.startswith('颈'):transition('Head','Chest',143,173)
    elif b=='Chest':transition('Chest','Hips',317,393)
    elif b=='Thigh.L':transition('Hips',b,420,474)
    else:attach(b)
    md=o.modifiers.new('骨架  /  Pose','ARMATURE');md.object=rig
    md.use_deform_preserve_volume=True
    o.parent=rig
for p,desc in [('Blink','闭眼  0 → 1'),('Smile','浅笑  0 → 1')]:
    rig[p]=0.
    rig.id_properties_ui(p).update(min=0.,max=1.,soft_min=0.,soft_max=1.,description=desc,default=0.)
for key,pr in keys:
    d=key.driver_add('value').driver;d.type='AVERAGE'
    var=d.variables.new();var.name='control';var.type='SINGLE_PROP'
    var.targets[0].id=rig
    var.targets[0].data_path='["'+pr+'"]'
print('Character:',len(allobjs),'meshes',sum(len(o.data.vertices) for o in allobjs),'vertices',len(keys),'shape keys',len(data.bones),'bones',flush=True)
# Optional display base, not part of the character.
col=group('03  星盘  /  Display base')
bind=None
lathe('月白瓷台',[(930,126,126,0),(932,129,129,0),(938,129,129,0),(942,123,123,0)],pearl,148,3)
for r,h,m,w in [(128.4,937,gold,1.4),(126,931.4,light,1.1),(111,930,mist,1.12),(105,930,goldlit,.78)]:
    circ('镶线',lambda t:(r*sin(t*2*pi),r*cos(t*2*pi),h),m,w,200)
for i in range(12):
    a=pi*i/6
    pts=[((99+r)*sin(a)+v*cos(a),(99+r)*cos(a)-v*sin(a),929.58) for r,v in [(-7,0),(0,3.1),(7,0),(0,-3.1),(-7,0)]]
    line('星标',pts,gold,.74,k=1)
viewport(scene,(0,0,490),3.08,cams['Hero'])
scene.camera=cams['Hero']
scene.render.filepath='//YeXuan.png'
scene.render.resolution_x=1332;scene.render.resolution_y=2220
scene.cycles.samples=24
scene.unit_settings.system='METRIC'
bpy.context.view_layer.update()
note=bpy.data.texts.new('START HERE · 使用说明')
note.write("""叶瑄  /  白银骑士     ·     时空中的绘旅人
Blender 4.5.3   |   Cycles   |   1.82 m
F12 渲染。正交相机 01–09 含全身、正侧背、肖像、浅笑、服装、眼尾特写与后襟。
选择 叶瑄 / Controls，在物体属性 → 自定义属性 调节 Blink（闭眼）和 Smile（浅笑）。值域 0–1。
在 3D 视图右上开启叠加层显示骨架，选择骨架后按 Ctrl + Tab 切换姿态模式。
角色集合内可分别隐藏 03 流银、10 风衣摆和 12 单肩披风查看服装。展示台独立。
FK 骨架用于小幅姿势。Mane、Cape、Tails 可分别调整长发、披风与后摆。无布料或碰撞模拟。
角色色彩来自 Pigment 顶点色和节点材质，所有资源均嵌入工程。""")
bpy.ops.wm.save_as_mainfile(filepath=str(P/'YeXuan.blend'),compress=True)
print('Saved',P/'YeXuan.blend',flush=True)

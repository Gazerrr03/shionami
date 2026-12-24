"""09A1 seated painting study. Input is the separate 09A0 room in Blender 4.5."""
import bpy as b, sys, math, random
from mathutils import Vector as V, Matrix, Quaternion as Q
from math import cos, sin, pi, radians, sqrt
from pathlib import Path
import bmesh
args=sys.argv[sys.argv.index('--')+1:]
dst=Path.cwd()/args[0];dst.mkdir(exist_ok=True)
s=b.context.scene
s.frame_set(1501)
A=b.data.objects['Silver | FK']
P=A.pose.bones
K=1/1.86
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
O=V((0,0,0))
ident=Q((1,0,0,0))
def q(axis,deg):return Q(axis,radians(deg))
def smooth(t):
    t=max(0,min(1,t))
    return t*t*(3-2*t)
def rgb(h):return [pow(v/255,2.2) for v in bytes.fromhex(h)]+[1]
def material(name,h,metal=0):
    m=b.data.materials.new(name)
    m.use_nodes=True
    m.diffuse_color=rgb(h)
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=m.diffuse_color
    p.inputs['Metallic'].default_value=metal
    return m
def collection(name):
    c=b.data.collections.new(name);s.collection.children.link(c);return c
chair=collection('09A1 · 胡桃木靠背椅')
tools=collection('09A1 · 写生板与笔')
strokes=collection('09A1 · 纸上笔触')
cams=collection('09A1 · 画画机位')
def link(data,name,where,parent=None):
    ob=b.data.objects.new(name,data);where.objects.link(ob)
    ob.parent=parent
    return ob
def mesh(name,pts,faces,m,parent=None,bevel=0):
    data=b.data.meshes.new(name)
    data.from_pydata([tuple(v*K) for v in pts],[],faces);data.materials.append(m);data.update()
    ob=link(data,name,tools if parent else chair,parent)
    if bevel:
        mod=ob.modifiers.new('圆角','BEVEL');mod.width=K*bevel;mod.segments=3
    return ob
def rod(m,a,c,r,r2=None,parent=None,n=20):
    a=V(a);c=V(c)
    u=(c-a).orthogonal().normalized();v=(c-a).normalized().cross(u)
    rim=[u*cos(i*2*pi/n)+v*sin(i*2*pi/n) for i in range(n)]
    vs=[a+r*t for t in rim]+[c+(r if r2==None else r2)*t for t in rim]
    return mesh(m.name,vs,[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],m,parent)
def block(m,p,dim,parent=None,bevel=.004):
    dx,dy,dz=dim
    pts=[V(p)+V((x*dx,y*dy,z*dz))*.5 for z in [-1,1] for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    return mesh(m.name,pts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m,parent,bevel)
walnut=material('温室 · 胡桃木','663b2f')
brass=material('黄铜','ddb260',.73)
seat=material('鸢尾蓝绒','464575')
maple=material('枫木','b97b47')
navy=material('漆木','28254a')
paper=material('棉纸','fff0da')
ink=material('群青','43426a')
lilac=material('花青','8265ba')
# A crouched pose has the pelvis joint above the seat, knees just below the hip.
block(walnut,(0,.006,.397),(.535,.456,.063),bevel=.024)
block(brass,(0,.006,.42),(.54,.46,.009))
block(seat,(0,.006,.448),(.55,.47,.059),bevel=.028)
for sign in (-1,1):
    for dy in (-1,1):
        p=V((sign*.243,dy*.204,.007))
        u=V((sign*-.019,dy*-.017,.39))
        for z1,z2,r1,r2,m in [(0,.1,.017,.021,brass),(.1,.6,.021,.018,walnut),(.6,.84,.018,.03,walnut),(.84,.89,.03,.031,brass),(.89,1,.031,.028,walnut)]:
            rod(m,p+u*z1,p+u*z2,r1,r2)
    a=V((sign*.239,.192,.394))
    rod(walnut,a,a+Y*.127+Z*.659,.026,.018)
    rod(brass,a+Y*.124+Z*.641,a+Y*.13+Z*.673,.02,.015)
    rod(walnut,(sign*.234,-.185,.21),(sign*.234,.194,.21),.011)
for i in range(21):
    x=-.24+.48*i/21
    def top(t):return V((t,.322,1.04+.062*cos(t*6.5)))
    rod(walnut,top(x),top(x+.48/21),.025)
    rod(brass,top(x)-Z*.023,top(x+.48/21)-Z*.023,.006)
    if i%3==1:rod(walnut,(x,.216,.45),top(x),.009)
# In local board coordinates negative Z faces the artist.
board=link(None,'左手托板',tools)
brush=link(None,'右手 · 水彩笔',tools)
for ob in (board,brush):ob.empty_display_size=.04
block(maple,(0,0,.011),(.463,.356,.017),board,.007)
block(walnut,(0,0,.018),(.447,.34,.005),board,.005)
block(paper,(0,0,.001),(.423,.319,.002),board,.001)
block(navy,(0,.163,.001),(.085,.037,.028),board)
block(brass,(0,.15,-.013),(.087,.009,.005),board)
for dx in (-.025,.025):rod(brass,(dx,.16,.021),(dx,.16,.026),.005,parent=board)
rod(ink,O,Z*.023,.0006,.005,brush)
rod(brass,Z*.023,Z*.05,.005,.0045,brush)
rod(navy,Z*.05,Z*.235,.0048,.003,brush)
rod(brass,Z*.235,Z*.242,.003,.002,brush)
rod(brass,Z*.058,Z*.062,.005,parent=brush)
# Space for the chair: remove the small temporary stool, preserve pendant lights.
for ob in list(b.data.collections['07 · 黄铜吊灯与高凳'].objects):
    if ob.type!='MESH':continue
    bm=bmesh.new();bm.from_mesh(ob.data)
    vs=[v for v in bm.verts if .98<v.co.x/K<1.72 and .27<v.co.y/K<1.02 and v.co.z/K<.75]
    if vs:bmesh.ops.delete(bm,geom=vs,context='VERTS');bm.to_mesh(ob.data)
    bm.free()
# Each blossom is a continuous run of five seven-face lobes. Remove whole flowers
# and their matching yellow centres in generation order with a private RNG.
petals=['6d41b5','9660ea','8160d4','b882ff','9e7cec','c6a1ff','dfc4ff','7250c5']
tones=['b8a0e5','cdb6fa','c5b1eb','ddc5fb','d3c4ff','e4d6ff','eee3ff','c4a9ef']
plants=b.data.collections['06 · 紫罗兰藤']
def trim(obj,n,mask):
    bm=bmesh.new();bm.from_mesh(obj.data)
    assert len(bm.verts)==len(mask)*n
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not mask[v.index//n]],context='VERTS')
    bm.to_mesh(obj.data);bm.free();obj.data.update()
def key(v):return tuple(round(vv,5) for vv in v)
keep={};rand=random.Random(1241)
for ob in plants.objects:
    code=ob.active_material.name.split(' / ')[-1]
    if code not in petals:continue
    m=ob.active_material
    m.diffuse_color=rgb(tones[petals.index(code)])
    p=m.node_tree.nodes.get('Principled BSDF')
    for label in ['Base Color','Emission Color']:p.inputs[label].default_value=m.diffuse_color
    flags=[]
    for i in range(0,len(ob.data.vertices),40):
        v=ob.data.vertices[i].co
        flag=rand.random()<(.34 if v.z/K>2.2 else .49)
        keep[key(v)]=flag;flags.append(flag)
    trim(ob,40,flags)
for ob in plants.objects:
    if ob.active_material.name.endswith('ffca45'):
        verts=ob.data.vertices
        trim(ob,10,[keep.get(key(sum([verts[i+j].co for j in range(5)],O.copy())/5),False) for i in range(0,len(verts),10)])
print('blossoms',sum(keep.values()),len(keep))
sys.path.insert(0,str(Path(__file__).resolve().parent))
from portrait import calibrate
calibrate()
# Retain the original actions in the source copy. Use independent keys for 09A1.


A.animation_data.action=None
for d in A.animation_data.drivers:
    if d.data_path.startswith('pose.'):d.mute=True
for pb in P:pb.matrix_basis=Matrix.Identity(4)
for ob in s.objects:
    if ob.type=='MESH' and ('Coattail' in ob.name or 'Mantle' in ob.name):
        # Free the cushion by draping rear panels over the chair back.
        def drape(v):
            x,y,z=v.co/K
            w=smooth((1.051-z)/.24)
            if 'Coattail' in ob.name:
                v.co.y+=K*max(0,.277-y)*w
                v.co.z+=K*max(0,.545-z)*.84
        if ob.data.shape_keys:
            for kb in ob.data.shape_keys.key_blocks:
                for v in kb.data:drape(v)
        else:
            for v in ob.data.vertices:drape(v)

# The wig is bound to the head. Counter-rotate its trailing strands below the shoulders.
drapes=[]
for ob in list(s.objects):
    if ob.type!='MESH' or not ob.active_material or 'Fibre' not in ob.active_material.name:continue
    if min(v.co.z for v in ob.data.vertices)/K>1.48:continue
    if not ob.data.shape_keys:ob.shape_key_add(name='Basis',from_mix=False)
    key=ob.shape_key_add(name='09A1 · 垂发',from_mix=False)
    for v in key.data:
        a=v.co/K
        h=max(0,1.55-a.z)
        if h>0:
            v.co.y-=K*.29*h*smooth(h/.20)
            v.co.z+=K*.043*h*smooth(h/.20)
    drapes.append(key)
def camera(name,origin,focus,lens):
    data=b.data.cameras.new(name)
    ob=link(data,name,cams)
    ob.location=V(origin)*K
    ob.rotation_euler=(V(focus)-V(origin)).to_track_quat('-Z','Y').to_euler()
    data.lens=lens
    data.dof.use_dof=True;data.dof.aperture_fstop=9
    data.dof.focus_distance=(V(focus)-V(origin)).length*K
    return ob
views={
 'seat':camera('窗边 · 坐姿',(-.985,-3.23,1.365),(0,-.22,.67),36),
 'pen':camera('笔尖',(.57,.215,1.56),(.012,-.34,.86),49),
 'draw':camera('画侧',(-1.59,-1.18,1.35),(0,-.21,1.015),44),
 'front':camera('正面',(-.42,-1.85,1.19),(0,-.17,1.022),41),
 'room':b.data.objects['entry'],
 'lap':camera('执笔',(-.85,.03,1.39),(-.064,-.34,.878),60),
 'meet':b.data.objects['meet']}
# Stroke coordinates are metres in the paper plane. The brush lifts between marks.
paths=[
 (0,.98,(-.116,.052),(-.078,.074),(-.052,.056),(-.013,.033)),
 (1.20,2.02,(-.018,.036),(.003,.039),(.029,.071),(.068,.084)),
 (2.26,3.03,(.022,.013),(-.012,.019),(-.077,.012),(-.124,.016)),
 (3.39,4.18,(-.096,-.014),(-.068,-.011),(-.02,-.019),(.037,-.012)),
 (5.36,6.14,(.04,-.045),(.012,-.04),(-.037,-.037),(-.068,-.047))]
def stroke(seg,t):
    a,c,*points=seg
    u=smooth((t-a)/(c-a))
    return sum([V((x,y,0))*v for (x,y),v in zip(points,[(1-u)**3,3*u*(1-u)**2,3*u*u*(1-u),u**3])],O.copy())
def tip(t):
    last=paths[0]
    for seg in paths:
        if t<seg[0]:
            h=(t-last[1])/(seg[0]-last[1])
            return stroke(last,t).lerp(stroke(seg,t),smooth(h))-Z*sin(h*pi)**2*(.082 if seg[0]>5 else .027)
        if t<=seg[1]:return stroke(seg,t)
        last=seg
    return stroke(last,t)+V((-.02,-.012,-.055))*smooth((t-6.14)/.41)
def line(name,coords,material,radius):
    c=b.data.curves.new(name,'CURVE');c.dimensions='3D';c.bevel_depth=K*radius;c.bevel_resolution=2
    sp=c.splines.new('POLY');sp.points.add(len(coords)-1)
    for j,(p,v) in enumerate(zip(sp.points,coords)):
        p.co=(*(v*K),1)
        p.radius=.25+.76*sin(pi*j/(len(coords)-1))**.45
    c.materials.append(material)
    obj=link(c,name,strokes,board)
    obj.scale.z=.08
    obj.location.z=-.0011*K
    return obj
# Small landscape wash. The five animated outlines are keyed separately.
def patch(m,xy,layer):
    mesh('水彩', [V((x,y,-.0001-layer*.000035)) for x,y in xy],[tuple(reversed(range(len(xy))))],m,board)
def band(m,x0,x1,y0,y1,layer):
    patch(m,[(x0,y0),(x1,y0),(x1,y1),(x0,y1)],layer)
colors=[material('水彩颜料',h) for h in ['a1a7d6','babae6','d6c8e2','ebcdd5','f3daca','f6d0b6','c49eb2','9697c7','8184b7','626ca0','464887']]
rand=random.Random(605)
for i in range(11):
    band(colors[i],-.186,.186,.126-(i+1)*.0225,.126-i*.0225,i)
for j in range(150):
    i=rand.randrange(10)
    x=rand.uniform(-.186,.143)
    y=.126-(i+1)*.0225+rand.uniform(-.003,.004)
    band(colors[i+rand.choice([0,1])],x,min(.186,x+rand.uniform(.007,.084)),y-.002,y+.0015,11+j%2)
sun=material('落日','fff5cc')
patch(sun,[(.101+.017*cos(j*pi/24),.073+.017*sin(j*pi/24)) for j in range(48)],13)
for i in range(31):
    x=rand.uniform(.08,.111);y=.003-.00395*i
    band(sun,x,x+rand.uniform(.002,.023),y,y+.0013,14)
for i in (0,1):
    linepts=[stroke(paths[i],paths[i][1]*j/40+paths[i][0]*(1-j/40)) for j in range(41)]
    xy=[(v.x,v.y) for v in linepts]
    if i==0:xy=[(-.186,.064),(-.138,.039)]+xy
    else:xy=xy+[(.118,.043),(.14,.052),(.186,.015)]
    patch(colors[8-i],[(xy[0][0],.009),(xy[-1][0],.009)]+list(reversed(xy)),15+i)
patch(colors[10],[(-.186,.008),(-.031,.008),(-.12,.035),(-.139,.028),(-.186,.047)],17)
for i in range(14):
    x=rand.uniform(-.176,-.119)
    patch(colors[10],[(x-.005,.019),(x+.005,.019),(x,rand.uniform(.035,.065))],18+i%3)
FPS=18
COUNT=120
s.render.fps=FPS;s.frame_start=1;s.frame_end=COUNT
for i,seg in enumerate(paths):
    o=line('落笔 %02d'%i,[stroke(seg,seg[0]+j*(seg[1]-seg[0])/40)-Z*.0006 for j in range(41)],ink if i<3 else lilac,.0019)
    # Use actual arc distance along each cubic for the end of its ink trail.
    coords=[V(k.co[:3]) for k in o.data.splines[0].points]
    length=sum((a-c).length for a,c in zip(coords,coords[1:]))
    for f in range(1,COUNT+1):
        u=max(0,min(1,((f-1)/FPS-seg[0])/(seg[1]-seg[0])))
        k=int(u*40)
        amount=sum((coords[j+1]-coords[j]).length for j in range(k))
        if k<40:amount+=(u*40-k)*(coords[k+1]-coords[k]).length
        o.data.bevel_factor_end=min(1,amount/length);o.data.keyframe_insert('bevel_factor_end',frame=f)
# FK orientations expressed in world axes. Children inherit translations automatically.
bases={p.name:p.bone.matrix_local.to_quaternion() for p in P}
rest={pb.name:pb.bone.head_local/K for pb in P}
span={pb.name:(pb.bone.tail_local-pb.bone.head_local)/K for pb in P}
old={}
def rot(n,r):
    pb=P[n]
    parent=pb.parent
    par=rotations[parent.name] if parent else ident
    start[n]=start[parent.name]+par@(rest[n]-rest[parent.name]) if parent else rest[n]+shift
    rotations[n]=r
    local=bases[n].inverted()@par.inverted()@r@bases[n]
    if n in old and old[n].dot(local)<0:local.negate()
    old[n]=local.copy()
    pb.rotation_quaternion=local;pb.keyframe_insert('rotation_quaternion',frame=frame)
def align(n,d):rot(n,span[n].rotation_difference(d))
def frameAxes(forward,inward,sign):
    z=-forward.normalized()
    y=z.cross(inward*(-sign)).normalized()
    return Matrix((y.cross(z),y,z)).transposed().to_quaternion()
def driveHand(side,wrist,hand,penaxis,grip):
    sign=1 if side=='L' else -1
    top='UpperArm.'+side;lower='Forearm.'+side;h='Hand.'+side
    clav='Clavicle.'+side
    shoulder=start[clav]+rotations[clav]@(rest[top]-rest[clav])
    d=wrist-shoulder
    reach=d.length
    u=d.normalized()
    mid=(reach**2+span[top].length_squared-span[lower].length_squared)/(2*reach)
    pole=V((.75*sign,.61,-1))
    perp=(pole-u*pole.dot(u)).normalized()
    elbow=shoulder+u*mid+perp*sqrt(max(.00001,span[top].length_squared-mid**2))
    align(top,elbow-shoulder)
    fore=span[lower].rotation_difference(wrist-elbow)
    # Roll the sleeve partly toward the palm without changing the wrist position.
    axis=(wrist-elbow).normalized()
    v1=fore@X;v2=hand@X
    angle=math.atan2(axis.dot(v1.cross(v2)),v1.dot(v2)-axis.dot(v1)*axis.dot(v2))
    rot(lower,Q(axis,angle*.48)@fore)
    rot(h,hand)
    for j,digit in enumerate(['Index','Middle','Ring','Little','Thumb']):
        n=digit+'.01.'+side
        pt=start[h]+hand@(rest[n]-rest[h])
        for k in range(3):
            bone=digit+'.0'+str(k+1)+'.'+side
            if side=='R' and j in (0,4,1):
                # Tripod grip; the middle finger supports the ferrule underneath.
                target=grip+penaxis*([.001,-.008,0,0,.018][j])+[V((-.01,-.003,.008)),V((-.004,-.009,-.010)),O,O,V((.010,.007,.005))][j]
                if k==0:
                    v=(target-pt).normalized()+[V((-.54,-.36,.35)),V((-.26,-.22,-.32)),O,O,V((.32,.48,-.06))][j]
                elif k==1:v=target-pt+V((-.006 if j!=4 else .004,0,0))
                else:v=target-pt
            elif side=='L' and j==4:
                v=(center+br@V((.247 if k==0 else .229 if k==1 else .195,-.025,-.011))-pt)
            else:
                curl=([12,40,64] if side=='R' else [-8,-9,-1])[k]
                v=hand@q(Y,sign*curl)@span[bone]
            align(bone,v)
            pt=start[bone]+rotations[bone]@span[bone]
    return (wrist-start[h]).length
def place(ob,pos,r):
    ob.rotation_mode='QUATERNION'
    ob.location=pos*K;ob.rotation_quaternion=r
    ob.keyframe_insert('location',frame=frame);ob.keyframe_insert('rotation_quaternion',frame=frame)
shift=V((0,0,-.466))
P['Root'].location=bases['Root'].inverted()@(shift*K)
maxError=0
for frame in range(1,COUNT+1):
    t=(frame-1)/FPS
    pause=smooth((t-4.18)/.43)*(1-smooth((t-4.95)/.45))
    breath=sin(t*2*pi/4.8)
    center=V((.026,-.362,.846+.004*breath))
    br=q(Z,-2+1.5*breath)@q(X,124+3*pause+.8*breath)
    place(board,center,br)
    mark=tip(t)-Z*.0011
    point=center+br@mark
    penaxis=V((-.68+.08*sin(3*t),.53-.12*pause,.47+.18*pause)).normalized()
    place(brush,point,Z.rotation_difference(penaxis))
    grip=point+penaxis*.080
    start={};rotations={}
    rot('Root',ident);rot('Pelvis',ident)
    for side,sign in [('L',1),('R',-1)]:
        align('Thigh.'+side,V((sign*.069,-.454,-.013 if sign==1 else -.008)))
        align('Shin.'+side,V((sign*.011,-.074 if sign==1 else .037,-.42)))
        rot('Foot.'+side,q(Z,sign*9))
    lean=7.2+.7*breath-2.8*pause
    rot('Spine',q(X,lean*.44));rot('Chest',q(X,lean))
    pitch=27.5-16*pause-21*mark.y+.54*breath
    for fall in drapes:
        fall.value=min(1,(pitch-6)/22)
        fall.keyframe_insert('value',frame=frame)
    yaw=mark.x*48+pause*6
    rot('Neck',q(Z,yaw*.36)@q(X,lean+.38*(pitch-lean)))
    rot('Head',q(Z,yaw)@q(X,pitch)@q(Y,-3+2*breath))
    for side,sign in [('L',1),('R',-1)]:
        rot('Clavicle.'+side,q(Z,-sign*8)@q(X,lean))
    handL=frameAxes(br@V((-.88,.48,.025)),-(br@Z),1)
    left=center+br@V((.286,-.079,.035))
    handR=frameAxes(V((.62,-.77,.18+.22*pause)),V((.76,.56,-.52)),-1)
    right=grip-handR@V((.039,-.025,-.119))
    maxError=max(maxError,driveHand('L',left,handL,penaxis,grip),driveHand('R',right,handR,penaxis,grip))
    blink=max(1-smooth(abs(t-at)/.122) for at in (1.13,4.34,5.23))
    for key,value in {'LookDown':.96-.72*pause,'LidClose':blink,'Tender07':.16+.38*pause,'FloatB':.95,'Drape':.72,'StillEyes':.28*(1-blink)}.items():
        A[key]=value;A.keyframe_insert('["'+key+'"]',frame=frame)
print('Max wrist error',maxError,flush=True)
if 'verify' in args:
    for f in (1,15,34,59,86,110):
        s.frame_set(f)
        dg=b.context.evaluated_depsgraph_get()
        for side in 'LR':
            ob=b.data.objects['Glove | articulated.'+side].evaluated_get(dg)
            to_board=board.matrix_world.inverted()@ob.matrix_world
            to_brush=brush.matrix_world.inverted()@ob.matrix_world
            def distances():
                for v in ob.data.vertices:
                    p=to_board@v.co/K
                    q0=to_brush@v.co/K
                    yield p,q0
            samples=list(distances())
            if side=='L':
                pts=[p for p,_ in samples if abs(p.x)<.231 and abs(p.y)<.178]
                print('board',f,len(pts),sum(1 for u in pts if .002<u.z<.019),[(round(min([p.z for p in pts if a<p.z<c] or [0]),4),round(max([p.z for p in pts if a<p.z<c] or [0]),4)) for a,c in [(-1,.008),(.008,1)]])
            else:
                print('pen',f,round(min(math.hypot(u.x,u.y) for p,u in samples if .053<u.z<.119),4))
                print('paper',f,round(max([p.z for p,u in samples if abs(p.x)<.231 and abs(p.y)<.178] or [-1]),4))

s.frame_set(1)
s.render.use_persistent_data=True
s.render.image_settings.compression=30
s.cycles.max_bounces=3
s.cycles.diffuse_bounces=1
s.render.resolution_percentage=100
s.render.resolution_x=int(args[1]);s.render.resolution_y=int(args[1])*9//16
s.cycles.samples=int(args[2])
s.cycles.seed=8
s.cycles.use_light_tree=False
s.cycles.use_animated_seed=False
s.cycles.use_denoising=True
s.camera=views['draw']
if 'gpu' in args:
    prefs=b.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type='METAL'
    for dev in prefs.get_devices_for_type('METAL'):dev.use=dev.type=='METAL'
    s.cycles.device='GPU'
if 'movie' in args or 'save' in args:
    for f,name in [(1,'seat'),(22,'pen'),(59,'draw'),(78,'front'),(98,'pen')]:
        marker=s.timeline_markers.new(name,frame=f)
        marker.camera=views[name]
    s.camera=views['seat']
    s.frame_set(1)
if 'save' in args:
    s.render.filepath='//09A1-'
    b.ops.wm.save_as_mainfile(filepath=str(dst/'Painting.blend'),compress=True)
if 'movie' in args:
    s.render.filepath=str(dst/'frame-')
    s.render.use_overwrite=False
    b.ops.render.render(animation=True)
for arg in args[3:]:
    if arg in ['save','gpu','verify','movie']:continue
    name,seq=arg.split(':')
    s.camera=views[name]
    for f in map(int,seq.split(',')):
        s.frame_set(f)
        s.render.filepath=str(dst/(name+str(f)+'.png'))
        b.ops.render.render(write_still=True)

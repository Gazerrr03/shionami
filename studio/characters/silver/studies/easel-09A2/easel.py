"""09A2. Run on the separate 09A1 seated painting file in Blender 4.5."""
import bpy as b, sys, math, random
from mathutils import Vector as V, Matrix, Quaternion as Q
from math import cos, sin, pi, radians, sqrt
from pathlib import Path

args=sys.argv[sys.argv.index('--')+1:]
dst=Path.cwd()/args[0];dst.mkdir(exist_ok=True)
s=b.context.scene
s.frame_set(1)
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

# Remove the lap study only from the in-memory copy. Keep the original brush.
s.timeline_markers.clear()
brush=b.data.objects['右手 · 水彩笔']
brush.animation_data_clear()
for group in ('09A1 · 纸上笔触','09A1 · 写生板与笔'):
    for ob in list(b.data.collections[group].objects):
        if ob!=brush and ob.parent!=brush:b.data.objects.remove(ob,do_unlink=True)
A.animation_data.action=None
drapes=[]
for data in b.data.shape_keys:
    if '09A1 · 垂发' in data.key_blocks:
        drapes.append(data.key_blocks['09A1 · 垂发'])
        if data.animation_data:data.animation_data.action=None
tools=collection('09A2 · 调色盘')
strokes=collection('09A2 · 水中灯影')
cams=collection('09A2 · 机位')
def link(data,name,where,parent=None):
    ob=b.data.objects.new(name,data);where.objects.link(ob)
    ob.parent=parent
    return ob
def mesh(name,pts,faces,m,parent=None,bevel=0):
    data=b.data.meshes.new(name)
    data.from_pydata([tuple(v*K) for v in pts],[],faces);data.materials.append(m);data.update()
    ob=link(data,name,tools,parent)
    if bevel:
        mod=ob.modifiers.new('圆角','BEVEL');mod.width=K*bevel;mod.segments=3
    return ob
def rod(m,a,c,r,r2=None,parent=None,n=20):
    a=V(a);c=V(c)
    u=(c-a).orthogonal().normalized();v=(c-a).normalized().cross(u)
    rim=[u*cos(i*2*pi/n)+v*sin(i*2*pi/n) for i in range(n)]
    vs=[a+r*t for t in rim]+[c+(r if r2==None else r2)*t for t in rim]
    return mesh(m.name,vs,[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],m,parent)
def camera(name,origin,focus,lens):
    data=b.data.cameras.new(name)
    ob=link(data,name,cams)
    ob.location=V(origin)*K
    ob.rotation_euler=(V(focus)-V(origin)).to_track_quat('-Z','Y').to_euler()
    data.lens=lens
    data.dof.use_dof=True;data.dof.aperture_fstop=14 if name=='蘸色' else 9
    data.dof.focus_distance=(V(focus)-V(origin)).length*K
    return ob
FPS,COUNT=18,108
s.render.fps=FPS
s.frame_start=1;s.frame_end=COUNT
# Convert the 09A0 easel's embedded axes into a seated easel facing +Y.
scale=.81
turn=q(Z,180+math.degrees(.32))
anchor=V((-.091,-.693,.004))
for obj in b.data.collections['04 · 画架和未干的海'].objects:
    obj.rotation_mode='QUATERNION'
    obj.rotation_quaternion=turn
    obj.scale=(scale,)*3
    obj.location=(anchor-turn@V((-.98,.25,0))*scale)*K
canvas=link(None,'画布 · 近岸',strokes)
canvas.empty_display_size=.028
canvas.location=K*(anchor+V((0,.106*scale,0)))
canvas.rotation_euler=(pi/2,0,0)
paperOrigin=canvas.location/K
# Shape the oval palette around a real through-hole, with bevelled edges.
board=link(None,'左手 · 枫木调色盘',tools)
board.empty_display_size=.035
thumb=V((.118,.023,0))
maple=material('调色盘 / 蜂蜜色枫木','c78853')
edge=material('调色盘 / 金边','b97836',.56)
M=128
outer=[];inner=[]
for k in range(M):
    a=2*pi*k/M
    p=V((.179*cos(a),.116*sin(a),0))
    p.y+=.013*cos(2*a+.7)
    p.x-=.019*max(0,cos(a+.61))**24
    outer.append(p)
    inner.append(thumb+(p-thumb).normalized()*.0165)
rings=[outer,inner,inner,outer]
points=[p-Z*z for loop,z in zip(rings,[0,0,.011,.011]) for p in loop]
faces=[]
for j in range(4):
    for k in range(M):
        a=j*M+k;c=((j+1)%4)*M+k
        t=(k+1)%M-k
        faces.append((a,a+t,c+t,c))
mesh('调色盘 · 握孔',points,faces,maple,board,.0016)
def ribbon(name,coords,m,radius,parent):
    c=b.data.curves.new(name,'CURVE');c.dimensions='3D'
    c.bevel_depth=K*radius;c.bevel_resolution=2
    sp=c.splines.new('POLY');sp.points.add(len(coords)-1)
    for p,v in zip(sp.points,coords):p.co=(*(v*K),1)
    c.materials.append(m)
    return link(c,name,strokes if parent==canvas else tools,parent)
ribbon('嵌边',[v*.963+Z*.0002 for v in outer+[outer[0]]],edge,.001,board)
ribbon('握孔边线',[thumb+1.17*(v-thumb)+Z*.0002 for v in inner+[inner[0]]],edge,.001,board)
ochre=V((-.107,-.025,.009))
pigments=['ffcf83','fff4e5','d47a54','983e5a','724eb1','2e396e','4289aa','458479','b694e2']
positions=[ochre,(-.133,.018,0),(-.099,.055,0),(-.055,.076,0),(-.005,.079,0),(.051,.066,0),(.091,-.058,0),(.046,-.083,0),(-.014,-.086,0)]
random.seed(903)
for j,(color,pos) in enumerate(zip(pigments,positions)):
    p=V(pos);p.z=0
    m=material('颜料 / '+color,color)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.28
    pts=[];fs=[];n=24
    for level,(radius,z) in enumerate(((1,.00035),(.92,.003),(.57,.0075),(.14,.009))):
        for i in range(n):
            a=2*pi*i/n
            r=.017*radius*(1+.13*cos(3*a+j)+.06*sin(5*a))
            pts.append(p+V((1.18*r*cos(a)+z*.42,r*sin(a),z)))
            if level:
                k=(level-1)*n+i;d=(i+1)%n-i
                fs.append((k,k+d,k+d+n,k+n))
    fs.append(tuple(range(3*n,4*n)))
    daub=mesh('湿颜料',pts,fs,m,board)
    for f in daub.data.polygons:f.use_smooth=True
    if not j:gold=m
for j,c in enumerate(['e2ac79','f1ceae','f8d7b7','ae8795','d4b1bd']):
    coords=[V((-.07+.09*i/12,-.017+.006*j+.006*sin(i*.28+j*.3),.001+.00018*j)) for i in range(13)]
    ob=ribbon('试色',coords,material('混色 '+c,c),.004,board)
    ob.scale.z=.12
for ob in brush.children:
    if ob.active_material and ob.active_material.name.startswith('群青'):
        ob.data.materials[0]=gold
# Reflections in the narrow band of water below the lighthouse. Coordinates
# are world X and Z in metres; curve end factors use measured length.
glints=[(1.74,2.52,(-.295,.990),(-.271,.994),(-.228,.983),(-.178,.988)),
        (2.79,3.42,(-.189,.950),(-.211,.956),(-.255,.945),(-.278,.949)),
        (3.77,4.68,(-.292,.914),(-.241,.923),(-.204,.906),(-.150,.917))]
# The old specular dashes protrude 7–8 mm from the canvas. Flatten only
# the short dashes under these three strokes to leave room for fresh paint.
for ob in b.data.collections['04 · 画架和未干的海'].objects:
    for v in ob.data.vertices:
        pt=turn@(v.co/K-V((-.98,.25,0)))
        if abs(pt.x+.174)<.083 and .900<pt.z*scale+.004<1.01 and .112<pt.y<.116:
            v.co-=turn.inverted()@Y*(.0066*K)
gold.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value=rgb('ffe0ae')
gold.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=.53
offset=.00145
def at(seg,t):
    a,c,*pts=seg
    u=smooth((t-a)/(c-a))
    return sum((V((x,z,0))*v for (x,z),v in zip(pts,[(1-u)**3,3*u*(1-u)**2,3*u*u*(1-u),u**3])),O.copy())
def contact(seg,t):
    v=at(seg,t)
    return paperOrigin+V((v.x-paperOrigin.x,offset,v.y-paperOrigin.z))
for i,seg in enumerate(glints):
    pts=[at(seg,seg[0]+(seg[1]-seg[0])*j/48) for j in range(49)]
    for p in pts:p.x-=paperOrigin.x;p.y-=paperOrigin.z
    o=ribbon('灯影 · '+str(i+1),pts,gold,[.0030,.0025,.0033][i],canvas)
    o.scale.z=.1;o.location.z=-offset*K
    arc=[0]
    for j,pt in enumerate(o.data.splines[0].points):
        pt.radius=.12+.90*(sin(j*pi/48)**.48)*(.96+.16*sin(j*.74))
        if j:arc.append(arc[-1]+(pts[j]-pts[j-1]).length)
    for f in range(1,COUNT+1):
        v=min(48,max(0,48*((f-1)/FPS-seg[0])/(seg[1]-seg[0])))
        k=min(47,int(v))
        o.data.bevel_factor_end=(arc[k]+(arc[k+1]-arc[k])*(v-k))/arc[-1]
        o.data.keyframe_insert('bevel_factor_end',frame=f)
# Turn the conservatory around the rug for a clear aisle and entry sightline.
room=link(None,'温室朝向',cams)
for c in list(s.collection.children):
    if c.name[:4] in ('01 ·','02 ·','03 ·','05 ·','06 ·','07 ·','09 ·'):
        for ob in c.objects:
            if ob.parent is None:ob.parent=room
for ob in s.objects:
    if ob.type=='LIGHT' and not ob.parent:ob.parent=room
room.rotation_euler[2]=radians(-9)
# 09A0 frames the scene from the open side. Add a glazed rear screen so the
# new shoulder and profile camera angles do not look out onto a bare stage.
screen=collection('09A2 · 背窗')
for ob in list(b.data.collections['03 · 雪岭'].objects):
    if not ob.data or len(ob.data.vertices)<50:continue
    other=ob.copy()
    screen.objects.link(other)
    other.rotation_euler.z=pi
cream=material('背窗 · 象牙白','e7dece',.32)
sill=material('背窗 · 雾蓝','58668a')
for i in range(-4,5):
    x=i*.9
    rod(cream,(x,-5.997,0),(x,-5.997,2.85),.044,parent=room)
    if i<4:
        for h,r,m in [(.22,.23,sill),(.458,.037,cream),(2.77,.04,cream)]:
            rod(m,(x,-6,h),(x+.91,-6,h),r,parent=room)
        ribbon('窗拱',[V((x+.45+.45*cos(j*pi/24),-6,2.13+.58*sin(j*pi/24))) for j in range(25)],cream,.019,room)
glass=next(ob.active_material for ob in b.data.collections['02 · 白铜拱廊与玻璃'].objects if ob.display_type=='WIRE')
pane=mesh('背窗玻璃',[V((x,-6,z)) for x,z in [(-3.6,.42),(3.6,.42),(3.6,2.83),(-3.6,2.83)]],[(0,1,2,3)],glass,room)
pane.display_type='WIRE';pane.visible_shadow=False
# A modest bow in the backrest gives the long hair some clearance.
for ob in b.data.collections['09A1 · 胡桃木靠背椅'].objects:
    if ob.type!='MESH':continue
    for v in ob.data.vertices:
        x,y,z=v.co/K
        if y>.16 and z>.45:v.co.y+=K*.106*smooth((z-.45)/.36)

views={
 'wide':camera('窗边画架',(2.61,.48,1.48),(-.02,-.31,.762),29),
 'dip':camera('蘸色',(-.566,-.411,1.518),(.099,-.277,.828),48),
 'look':camera('提笔',(-1.81,-.88,1.311),(-.074,-.275,1.024),44),
 'paint':camera('肩后 · 灯影',(.77,.155,1.362),(-.166,-.507,1.032),42),
 'near':camera('调色盘',(1.67,-.458,1.525),(-.055,-.298,1.002),42),
 'detail':camera('落笔',(.41,.007,1.305),(-.168,-.574,1.008),47),
 'reverse':camera('右肩',(-1.23,.824,1.41),(-.072,-.274,.945),44),
 'side':camera('窗光',(-2.38,-.123,1.615),(-.08,-.29,.893),32),
 'hero':camera('斜后方',(1.624,.626,1.415),(-.105,-.262,1.025),39),
 'room':b.data.objects['entry']}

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
                v=(center+br@V(((.122,.032,-.022),(.118,.022,.014),(.098,.002,.009))[k])-pt)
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
def brush_tip(t,pickup):
    if t<.52:
        return pickup+V((-.083,.028,.082))*smooth(1-t/.52)
    if t<.79:
        return pickup+X*.004*sin((t-.52)*pi/.27)
    if t<glints[0][0]:
        u=smooth((t-.79)/(glints[0][0]-.79))
        return pickup.lerp(contact(glints[0],t),u)+V((-.056,.055,.087))*sin(pi*u)
    last=glints[0]
    for seg in glints:
        if t<seg[0]:
            u=smooth((t-last[1])/(seg[0]-last[1]))
            return contact(last,t).lerp(contact(seg,t),u)+Y*.035*sin(pi*u)
        if t<=seg[1]:return contact(seg,t)
        last=seg
    u=smooth((t-last[1])/.90)
    return contact(last,t)+V((-.051,.208,-.069))*u+Z*.046*sin(pi*u)
for frame in range(1,COUNT+1):
    t=(frame-1)/FPS
    breath=sin(t*pi/2.34)
    focus=smooth((t-.57)/.93)
    settle=smooth((t-4.71)/.86)
    lift=smooth((t-.8)/.85)
    center=V((.111+.038*lift,-.309+.02*lift,.824-.021*lift+.004*breath))
    br=q(Z,-5+2*breath)@q(X,-13-3*lift+breath)@q(Y,4-4*lift)
    place(board,center,br)
    point=brush_tip(t,center+br@ochre)
    penaxis=V((-.69+.265*lift-.12*settle,.36+.52*lift,.78-.571*lift+.27*settle+.03*breath)).normalized()
    place(brush,point,Z.rotation_difference(penaxis))
    grip=point+penaxis*.096
    start={};rotations={}
    rot('Root',ident);rot('Pelvis',ident)
    for side,sign in [('L',1),('R',-1)]:
        align('Thigh.'+side,V((sign*.048,-.454,-.010 if sign==1 else -.005)))
        align('Shin.'+side,V((sign*.011,.075 if sign==1 else -.026,-.42)))
        rot('Foot.'+side,q(Z,sign*9))
    lean=6.7+2.5*lift+.62*breath-6.1*settle
    twist=3.5-5*lift+1*settle
    rot('Spine',q(Z,twist*.4)@q(X,lean*.44))
    rot('Chest',q(Z,twist)@q(X,lean))
    pitch=32-17*focus-11*settle+max(0,1-point.z)*16*focus
    yaw=4*(1-focus)+focus*(point.x*51+settle*3)
    for fall in drapes:
        fall.value=min(1,max(0,(pitch-6)/22));fall.keyframe_insert('value',frame=frame)
    rot('Neck',q(Z,yaw*.39)@q(X,lean+.38*(pitch-lean)))
    rot('Head',q(Z,yaw)@q(X,pitch)@q(Y,-3+1.5*breath+6*settle))
    for side,sign in [('L',1),('R',-1)]:
        rot('Clavicle.'+side,q(Z,twist-sign*(9+4*lift))@q(X,lean))
    handL=frameAxes(br@V((-.54,-.84,.02)),br@Z,1)
    left=center+br@V((.152,.099,-.032))
    handR=frameAxes(V((.73-.43*lift,-.68-.27*lift,.104-.066*lift)),V((.68+.21*lift,.62-.46*lift,-.52)),-1)
    right=grip-handR@V((.039,-.025,-.119))
    for side,wrist,hand in [('L',left,handL),('R',right,handR)]:
        err=driveHand(side,wrist,hand,penaxis,grip)
        if err>.0001: print('Wrist',side,frame,err)
        maxError=max(maxError,err)
    blink=max(1-smooth(abs(t-at)/.13) for at in (.83,3.58,4.97))
    for key,value in {'LookDown':.94-.38*focus-.49*settle,'LookUp':0.,'LidClose':blink,
                      'Tender07':.10+.52*settle,'FloatB':.76,'Drape':.65,
                      'StillEyes':.32*(1-blink)*(1-settle)}.items():
        A[key]=value;A.keyframe_insert('["'+key+'"]',frame=frame)
print('Max wrist error',maxError,flush=True)
s.frame_set(1)
s.render.use_persistent_data=True
s.render.image_settings.compression=30
s.render.resolution_percentage=100
s.render.resolution_x=int(args[1]);s.render.resolution_y=int(args[1])*9//16
s.cycles.samples=int(args[2]);s.cycles.use_denoising=True
s.render.use_overwrite=True
if 'movie' in args or 'save' in args:
    assert maxError<.0001
    for f,name in [(1,'near'),(23,'wide'),(51,'paint'),(87,'look')]:
        marker=s.timeline_markers.new(name,frame=f)
        marker.camera=views[name]
    s.camera=views['near']
    s.frame_set(1)
if 'save' in args:
    s.render.filepath='//09A2-'
    b.ops.wm.save_as_mainfile(filepath=str(dst/'Easel.blend'),compress=True)
if 'movie' in args:
    s.render.filepath=str(dst/'frame-')
    s.render.use_overwrite=False
    b.ops.render.render(animation=True)
for arg in args[3:]:
    if arg in ['save','movie']:continue
    name,seq=arg.split(':')
    s.camera=views[name]
    for f in map(int,seq.split(',')):
        s.frame_set(f)
        s.render.filepath=str(dst/(name+str(f)+'.png'))
        b.ops.render.render(write_still=True)

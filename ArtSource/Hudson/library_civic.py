"""纽约公共图书馆试装。统一厘米建模，柱、拱和墙芯以模数分件，檐口和台基按连续转角闭合。"""
import math, bpy, bmesh
from pathlib import Path
from math import pi,sin,cos
from mathutils import Matrix,Vector
from hudson import Part,sides
from Tripo import portal as port
import facades as f
import storefronts as shop

SHOTS=[
    ('Library',(-28.8,-43.8,3.25),(.32,4.43,3.25),49.5,1320,2120,.054),
    ('LibraryDetail',(-8.25,-23.5,1.74),(.32,-.15,2.05),52,1360,1820,.142)]
# 正面三开间各 548。侧翼砖石净距为 498，侧身四开间各 300，后墙八开间各 330。
SPAN=548
WIDTH=1320
REAR=1403
H=798.7
def part(key,title,w,h):return Part('hd_lib_'+key,title,'civic',w,'prop',h)
def place(o,xyz,yaw=0):
    o.location=Vector(xyz)*.01
    o.rotation_euler.z=yaw*pi/180
    return o
def repeat(env,o,poses):
    for i,pose in enumerate(poses):
        x,y,z,yaw=pose
        place(o if i==0 else env['inst'](o,(x,y,z)),(x,y,z),yaw)
def capture(fn):
    pieces=[]
    fn(dict(make=lambda p:pieces.append(p),add=lambda *args:None))
    return pieces
def transfer(dst,source,fn):
    for mat,vs,fs,b,sm in source.shells:
        dst.mesh(mat,[fn(*v) for v in vs],fs,b,sm)
def archcore():
    # 沿用门廊下口、真拱券、阶梯式拱脚和锁石，按柱中线断开墙芯。
    shell,=capture(port.envelope)
    p=part('portal','正门及左右拱券',SPAN,H-80)
    for mat,verts,faces,b,sm in shell.shells:
        if mat=='stone' and min(abs(x) for x,_,_ in verts)<300:
            v=[(max(-274,min(274,x)),y,max(80,min(z,H))) for x,y,z in verts]
            p.mesh(mat,v,faces,b,sm)
        elif max(abs(x) for x,_,_ in verts)<255 and max(z for x,y,z in verts)<650:
            p.mesh(mat,[(x,y,max(z,80)) for x,y,z in verts],faces,b,sm)
    return p
def vestibule(env):
    core=env['make'](archcore())
    repeat(env,core,[(x,0,0,0) for x in (0,-SPAN,SPAN)])
    port.bronze(env)
    p=part('eaglet','鹰饰石座与铜门山花',440,675)
    port.ledge(p,'limestone',121,22,[(632,-8),(636,-7),(637,-5),(639,-5),(642,2),(644,2),(645,5),(651,5)],y=-24)
    for s in (-1,1):
        # 底部斜挑卷草托板和卷叶饰
        a=s*95
        p.extrude('limestone',[(0,602),(-5,602),(-8,604),(-9,617),(-19,626),(-29,628),(-32,633),(0,635)],a-10,a+10,.2,'X')
        # 入口青铜额坊，屋脊线在对称面相接。
        f.surface(p,'bronze', [[(x,y,z+u) for u,y in ((0,20),(0,3),(1,1),(3,-2),(4,-3),(4,-6),(6,-6),(6,-8),(9,-8),(9,20))] for x,z in ((0,379),(s*133,346))],bevel=.13)
    p.extrude('black',[(-132,346),(132,346),(0,379)],8,26,.28)
    shop.mould(p,'black',-132,132,330,[(24,0),(10,0),(10,4),(8,6),(5,8),(4,12),(2,12),(2,16),(24,16)],.18)
    for x in range(-120,121,10):
        p.extrude('bronze',[(11,334),(3,334),(2,336),(2,340),(11,340)],x-2.5,x+2.5,.1,'X')
    f.rosette(p,'bronze',0,8,362,14)
    env['make'](p)
    env['add']('Eagle',(0,-5.5,650.7))
    for x in (-5.48,0.,5.48):
        env['light']('Library | reading room','AREA',(x,.55,3.12),(x,1.4,2.76),113,(1.,.51,.21),2.15)
    env['light']('Library | eagle','AREA',(-.97,-3.9,6.8),(0,-.3,7.4),108,(1,.94,.84),3.3)

def reading_window():
    p=part('reading','阅览厅通高拱窗',SPAN,720)
    a=f.Opening(0,368,157,410,184,42)
    # 将框料退进洞侧。内弧铜框与拱券维持同心。
    glass=part('fan','扇窗铜内框',368,437)
    f.glass(glass,a,'black',6,(.2,.78),7,False,9)
    transfer(p,glass,lambda x,y,z:(x,y+24,z))
    for r in (112,167):
        port.arc(p,'black',[(r-1.8,26),(r+1.8,26),(r+1.8,33),(r-1.8,33)])
        port.arc(p,'bronze',[(r-.5,25),(r+.5,25),(r+.5,27),(r-.5,27)])
    p.extrude('wood',a.loop(-.9),139,144,.1)
    shop.rack(p,-181,181,103,144,6,4,13)
    for x in range(-175,176,35):
        p.extrude('black',[(x-2,128),(x+2,128),(x+4,139),(x-4,139)],308,410,.28,'Z')
    # 厚窗下墙和侧面扶壁均在统一台基标高收底。
    p.extrude('stone',[(-184,80),(184,80),(184,157),(-184,157)],-8,140,.25)
    shop.mould(p,'limestone',-189,189,139,[(36,0),(-11,0),(-14,1),(-14,3),(-19,6),(-20,11),(-22,12),(-22,17),(36,18)],.2)
    for x in (-124,0,124):shop.frame(p,'limestone',x-56,x+56,87,133,-8,5.5,3.2)
    for x in (-113,113):
        p.rod('bronze',(x,89,360),(x,89,550),1.4,12)
        p.lathe('glow',x,89,[(5,333),(11,336),(15,342),(15,362),(12,368),(6,370)],24)
        for z in (333,366):p.lathe('bronze',x,89,[(9,z),(13,z+1.5),(13,z+3.5),(8,z+5)],24)
    # 拱顶过梁与三联深窗。
    for i in range(-1,2):
        x=i*90
        shop.frame(p,'limestone',x-45,x+45,646,761,0,9,7)
        shop.field(p,'shadow',x-36,x+36,655,752,0,2)
        shop.frame(p,'bronze',x-36,x+36,655,752,-2,3.5,1.4)
        p.extrude('glass',[(x-32,659),(x+32,659),(x+32,748),(x-32,748)],-3.55,-3.3,.05)
        f.glazing_bar(p,'black',(x,657),(x,750),3,-3.2)
    shop.mould(p,'limestone',-143,143,634,[(.3,0),(-7,0),(-10,4),(-14,5),(-16,10),(-16,13),(.3,13)],.14)
    return p

def wing():
    p=part('wreath','山墙联锁石板与桂冠浮雕',498,H-80)
    p.extrude('stone',[(-200,80),(298,80),(298,H),(-200,H)],0,153,.25)
    for x in (-161,161):
        for j in range(8):
            z=80+j*(H-80)/8
            p.extrude('limestone',[(x-26,-10),(x-24,-12),(x+24,-12),(x+26,-10),(x+26,.3),(x-26,.3)],z+.09,z+(H-80)/8-.09,.38,'Z')
    shop.frame(p,'limestone',-128,128,121,742,0,12,7.8)
    shop.frame(p,'carved',-114,114,532,728,0,6,4)
    f.ring(p,'carved',0,629,[(59,.2),(59,-4),(62,-8),(66,-8),(68,-6),(71,-3),(78,-2),(78,.2)],64,.12)
    for j in range(44):
        ang=j*2*pi/44
        c,s=cos(ang),sin(ang)
        for sign in (-1,1):
            knots=[]
            for t,w,h in ((0,.38,1),(.26,4,3.4),(.68,4.9,4),(.95,1.4,1.8),(1,.37,1)):
                u=73+sign*7*t
                v=14*t
                knots.append([((u+du)*c-v*s,-4+dy,629+(u+du)*s+v*c) for du,dy in ((-w,0),(0,-h),(w,0),(0,1))])
            f.surface(p,'carved',knots)
    f.rosette(p,'limestone',0,0,629,43,13)
    # 双挑杆和两面带缝边的小幅织物。
    for z in (177,489):
        for x in (-91,91):
            p.rod('bronze',(x,0,z),(x,-32,z),2.25)
            p.rod('bronze',(x,.2,z),(x,-4,z),6.5,24)
        p.rod('bronze',(-99,-32,z),(99,-32,z),2.43)
    def cloth(x,t):return (x,-32+sin(t*pi)*(-6+2.8*sin(x/8.3)),177+312*t)
    loops=[]
    for j in range(17):
        path=[cloth(x,j/16) for x in range(-78,79,3)]
        loops.append(path+[(x,y+.38,z) for x,y,z in reversed(path)])
    f.surface(p,'black',loops)
    for x in (-74,74):shop.strap(p,'bronze',[cloth(x,i/16) for i in range(17)],1.1,.9,'Y')
    # 沿布面坐标缝制翻页书徽、日芒与转角包边。
    def thread(points,thickness=1.3):
        band=[]
        for a,b in zip(points,points[1:]):
            steps=max(1,math.ceil(math.hypot(b[0]-a[0],b[1]-a[1])/3))
            for i in range(steps):
                x,z=(a[j]+(b[j]-a[j])*i/steps for j in (0,1))
                x,y,z=cloth(x,(z-177)/312)
                band.append((x,y-.28,z))
        x,z=points[-1]
        x,y,z=cloth(x,(z-177)/312)
        shop.strap(p,'leafgold',band+[(x,y-.28,z)],.43,thickness,'Y')
    for sign in (-1,1):
        for h in (0,8):
            thread([(0,300+h),(sign*14,308+h),(sign*35,315+h),(sign*49,315+h),(sign*49,361+h),
                    (sign*29,359+h),(sign*14,354+h),(0,343+h)])
        thread([(0,314),(sign*9,330),(sign*31,340),(sign*37,340)])
        for z in (201,464):thread([(sign*56,z),(sign*63,z),(sign*63,z+(10 if z==201 else -10))])
    thread([(0,299),(0,351)],1.75)
    for i in range(-4,5):
        t=i*pi/13
        thread([(r*sin(t),335+r*cos(t)) for r in (48,67-(i%2)*9)],2)
    for z in (192,474):thread([(-72,z),(72,z)])
    return p
def arcade(span):
    # 沿侧立面建立四道双层窗，后立面用相同窗扇和更宽的柱距。
    p=part('arcade_'+str(span),'长廊拱窗及夹层高窗',span,496)
    mid=span/2
    a=f.Opening(mid,181,61,310,90.5,32)
    f.masonry(p,'stone',[a],0,50)
    f.arch_stones(p,a,15,17)
    f.sill(p,a,20,True)
    f.voussoir(p,a,w=29,rise=32)
    for sign in (-1,1):
        x=mid+sign*(a.r+7)
        shop.plinth(p,'limestone',x-7,x+7,61,[(0,-8,0),(13,-8,0),(14,-6,.5),(16,-6,.7),(17,-5,1),(234,-5,1),
                                                      (235,-7,.5),(237,-8,0),(244,-8,0),(246,-10,-1),(249,-10,-1)],.1)
        shop.plinth(p,'limestone',mid+sign*(mid-16)-16,mid+sign*(mid-16)+16,0,
                    [(0,-11,0),(12,-11,0),(15,-10,.4),(40,-10,.4),(44,-7,1),(46,-9,1),(48,-9,1),
                     (50,-7,2),(439,-7,2),(441,-9,1),(443,-9,1),(444,-10,.5),(452,-10,.5),
                     (455,-12,0),(470,-12,0),(478,-13,0)],.06)
    glass=part('aisle','内框',span,496)
    f.glass(glass,a,'black',4,(.26,.76),5,False,6)
    transfer(p,glass,lambda x,y,z:(x,y+12,z))
    p.extrude('wood',a.loop(-.7),74,78,0)
    for x in range(-72,73,36):p.rod('iron',(mid+x,71,70),(mid+x,71,306),2,8)
    shop.mould(p,'limestone',0,span,478,[(1,0),(-12,0),(-16,3),(-16,7),(-20,8),(-21,14),(-19,16),(1,18)],.21)
    return p

def high_window(span,height,clerestory):
    p=part(('attic_' if clerestory else 'study_')+str(span),'顶层采光窗与沉板',span,height)
    mid=span/2
    w=span*(.49 if clerestory else .54)
    a=f.Opening(mid,w,22,height-23)
    f.masonry(p,'stone',[a],0,50)
    f.sill(p,a,12,False)
    a.trim(p,'limestone',f.CASING)
    glass=part('light','玻璃',span,height)
    f.glass(glass,a,'black',3,(.78,),0)
    transfer(p,glass,lambda x,y,z:(x,y+16,z))
    p.extrude('wood',a.loop(-.34),55,60,0)
    for s in (-1,1):
        c=mid+s*(span/2+w/2+12)/2
        half=(span/2-w/2-12)/2-8
        shop.frame(p,'limestone',c-half,c+half,16,height-16,0,5.25,3.3)
        shop.field(p,'carved',c-half+6,c+half-6,22,height-22,0,1.8)
    return p

def elevations(env):
    for span,poses in [
        (300,[(-WIDTH,153+300*(i+1),80,-90) for i in range(4)]+[(WIDTH,153+300*i,80,90) for i in range(4)]),
        (330,[(WIDTH-330*i,REAR,80,180) for i in range(8)])]:
        repeat(env,env['make'](arcade(span)),poses)
        repeat(env,env['make'](high_window(span,H-576,False)),[(x,y,576,a) for x,y,z,a in poses])
    # 在墙厚方向错开两端的搭口。正背各八跨，侧面四跨。
    repeat(env,env['make'](high_window(320,174,True)),[(-1280+320*i,-68,950,0) for i in range(8)]
                     +[(1280-320*i,1352,950,180) for i in range(8)])
    repeat(env,env['make'](high_window(330,174,True)),[(-1280,-18+330*(i+1),950,-90) for i in range(4)]
                     +[(1280,-18+330*i,950,90) for i in range(4)])

def cornice(env):
    p=part('cornice','四面斜接檐口与退台铜屋面',2780,402)
    # 底层石板从柱头端面到后墙。中部檐带高度留给铭文。
    def border(mat,w,front,back,profile):
        port.ledge(p,mat,w,(back-front)/2,profile,y=(back+front)/2)
    border('limestone',1321,-158,1404,[(H,4),(804,5),(807,3),(815,3),(817,6),(827,6),(829,9),
          (831,9),(833,11),(836,12),(839,14),(841,14),(842,11)])
    border('limestone',1332,-169,1415,[(842,0),(890,0),(892,1),(896,4),(899,5)])
    border('limestone',1338,-175,1421,[(899,0),(901,2),(904,4),(916,4),(919,7),(920,19),
          (924,19),(925,16),(927,17),(928,22),(932,23),(934,26),(936,27)])
    border('bronze',1365,-202,1448,[(936,2),(937,3),(939,2),(940,-4)])
    border('limestone',1280,-68,1352,[(940,13),(944,13),(946,12),(948,8),(950,8)])
    border('limestone',1280,-68,1352,[(1124,3),(1134,3),(1137,5),(1140,8),(1143,9),(1144,17),
          (1148,18),(1150,19),(1152,22),(1158,22),(1160,24)])
    border('iron',1304,-92,1376,[(1160,0),(1163,1),(1166,0),(1168,-2)])
    border('bronze',1281,-69,1353,[(1168,0),(1176,-3),(1202,-61),(1204,-64),(1206,-66)])
    # 屋面玻璃天窗带立边咬口和压条。
    for y in (371,857):
        port.ledge(p,'iron',869,138,[(1206,8),(1212,8),(1216,5),(1221,5)],y=y)
        for i in range(22):
            x=-869+79*i
            p.extrude('black',[(y-138,1221),(y-138,1226),(y-3,1266),(y+3,1266),(y+138,1226),(y+138,1221)],x,x+79,.2,'X')
            for side in (-1,1):
                p.rod('bronze',(x,y,1266),(x,y+side*139,1226),1.7,10)
        p.rod('black',(-869,y,1266),(869,y,1266),4.6,16)
    env['make'](p)
    d=part('dentil','齿饰及曲线檐托',164,50)
    for x in (-60,-40,-20,0,20,40,60):
        shop.mould(d,'limestone',x-5.75,x+5.75,904,[(0,0),(-12,0),(-13,2),(-13,13),(-15,15),(0,15)],.22)
    shop.mould(d,'carved',71,89,887,[(9,0),(-3,0),(-4,2),(-5,4),(-5,14),(-9,16),(-14,16),
        (-18,18),(-19,22),(-21,23),(-21,27),(-22,29),(-22,32),(9,32)],.24)
    repeat(env,env['make'](d),[(160*i,-178,0,0) for i in range(-8,8)]
        +[(160*i,1424,0,180) for i in range(-7,9)]
        +[(x,(-98+160*i+(-10 if a>0 else 10)),0,a) for i in range(10) for x,a in [(-1341,-90),(1341,90)]])
    end=part('dentil_end','转角齿饰',140,16)
    for x in range(1220,1340,20):shop.mould(end,'limestone',x-5.75,x+5.75,904,[(0,0),(-12,0),(-13,2),(-13,13),(-15,15),(0,15)],.22)
    repeat(env,env['make'](end),[(0,-178,0,0),(0,1424,0,180)])
def nameplate(env):
    # 沿檐带中线压入铜制衬线字。先转网格，交付无需字体依赖。
    sc=env['sc']
    curve=bpy.data.curves.new('Library serif','FONT')
    path=Path('C:/Windows/Fonts/times.ttf')
    face=bpy.data.fonts.load(str(path)) if path.is_file() else None
    if face:curve.font=face
    curve.body='NEW YORK PUBLIC LIBRARY'
    curve.align_x='CENTER'
    curve.align_y='CENTER'
    curve.space_character=1.22
    curve.resolution_u=4
    curve.extrude=.016
    obj=bpy.data.objects.new('Hudson serif',curve)
    env['collection'].objects.link(obj)
    bpy.context.view_layer.update()
    mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.curves.remove(curve)
    if face:bpy.data.fonts.remove(face)
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.000015)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    v=[tuple(i.co) for i in mesh.vertices]
    lo,hi=min(y for _,y,_ in v),max(y for _,y,_ in v)
    scale=25/(hi-lo)
    p=part('inscription','檐额嵌铜铭文',720,25)
    p.mesh('black',[(x*scale,-169.46-z*scale,866+(y-(lo+hi)/2)*scale) for x,y,z in v],[tuple(f.vertices) for f in mesh.polygons])
    bpy.data.meshes.remove(mesh)
    env['make'](p)
def forecourt(env):
    p=part('stylobate','台基、庭院侧缘与分缝铺面',2970,94)
    port.ledge(p,'stone',1326,789, [(-12,6),(0,6),(4,8),(22,8),(25,4),(28,3),(69,3),
                   (70,6),(72,9),(73,12),(79,12),(80,11)],y=621)
    # 踏步宽度按狮座净距放样，栏杆从各自的踏步上起。
    stairs,pedestal=capture(port.steps)
    for idx,(mat,vs,fs,bevel,soft) in enumerate(stairs.shells):
        if idx==0:continue
        x0=vs[0][0]
        sign=1 if x0>=0 else -1
        if idx<=6:
            p.mesh(mat,[(x*478/207,y-15,z) for x,y,z in vs],fs,bevel,soft)
        else:
            for x in (159,415):
                p.mesh(mat,[(u+sign*(x-163),y-15,z) for u,y,z in vs],fs,bevel,soft)
    env['make'](p)
    pair=env['make'](pedestal)
    repeat(env,pair,[(s*548,-315,0,0) for s in (-1,1)])
    for s in (-1,1):
        lion=env['add']('Lion',(s*548,-315,118.95))
        if s==1:
            lion.data=lion.data.copy()
            lion.data.transform(Matrix.Diagonal((-1.,1.,1.,1.)))
            lion.data.flip_normals()
            lion.data.update()
            env['poses'][-1]['mirrorXApplied']=True
    paving=part('court','错缝花岗岩广场与圆角路缘',3040,18)
    for i in range(20):
        x=-1520+152*i
        for j in range(4):
            y=-180-111*j
            paving.extrude('limestone',[(x+.25,y-110.72),(x+151.75,y-110.72),(x+151.75,y-.28),(x+.25,y-.28)],-15,-.09,.38,'Z')
        paving.extrude('limestone',[(-624,-.19),(-645,-.19),(-648,-.82),(-650,-2.8),(-650,-18),(-624,-18)],
                        max(x+.25,-1511.75),min(x+151.75,1511.75),.33,'X')
    for s in (-1,1):
        for i in range(11):
            y=-180+153*i
            paving.extrude('limestone',[(s*1327,y+.25),(s*1519.75,y+.25),(s*1519.75,y+152.75),(s*1327,y+152.75)],-15,-.09,.38,'Z')
            paving.extrude('limestone',[(s*1520,-.19),(s*1541,-.19),(s*1544,-.82),(s*1546,-2.8),(s*1546,-18),(s*1520,-18)],
                          y+.25,y+152.75,.33)
    for s in (-1,1):
        edge=[(0,-.19),(21,-.19),(24,-.82),(26,-2.8),(26,-18),(0,-18)]
        f.surface(paving,'limestone',[[(s*(1520+d),-180.25,h) for d,h in edge],[(s*(1520+d),-624-d,h) for d,h in edge],[(s*1512,-624-d,h) for d,h in edge]],bevel=.12)
    paving.extrude('stone',[(-1327,1412),(1327,1412),(1327,1503),(-1327,1503)],-18,-.09,.23,'Z')
    paving.extrude('shadow',[(-1520,-624),(1520,-624),(1520,1503),(-1520,1503)],-18,-14,.1,'Z')
    env['make'](paving)
def build(env):
    vestibule(env)
    repeat(env,env['make'](reading_window()),[(s*SPAN,0,0,0) for s in (-1,1)])
    wings=wing()
    env['make'](wings).location.x=10.22
    west=part('wreath_w','西翼石板及浮雕',498,H-80)
    transfer(west,wings,lambda x,y,z:(-x,y,z))
    env['make'](west).location.x=-10.22
    shafts=port.column(env)
    axes=(-1224,-822,-274,274,822,1224)
    repeat(env,shafts,[(x,-88,80,0) for x in axes])
    for x in axes:env['add']('CivicCapital',(x,-88,680.8))
    forecourt(env)
    elevations(env)
    cornice(env)
    nameplate(env)

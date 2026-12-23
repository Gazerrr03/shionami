"""West 12th Street · 四开间转角咖啡馆。外墙、回檐、装配及店具均采用厘米。"""
from math import pi,cos,sin,sqrt
from pathlib import Path
import bpy
from mathutils import Vector
import facades as fa
import storefronts as shop
import ironworks as fire
import mouldings as mo
from hudson import Part,sides,TRIMS
SHOTS=[
 ('Cafe',(-15.1,-37.4,4.36),(8.7,3.6,4.36),60,1520,1840,.055),
 ('CafeDetail',(1.43,-12.85,1.68),(7.15,-.32,1.84),48,1140,1770,.036),
 ('CafeCorner',(-11,-15,6.24),(2.2,.8,6.24),53,1160,1650,-.1)]
ROLE='retail'

def member(key,name,width=400,h=360):
    return Part('cafe_'+key,name,ROLE,width,'mount',h)

def meet(p,q,offset=(0,0,0)):
    a,b,c=offset
    for mat,verts,faces,bevel,soft in q.shells:
        p.mesh(mat,[(x+a,y+b,z+c) for x,y,z in verts],faces,bevel,soft)

def window():
    p=member('lift','双轨黑钢提拉窗与三段楔石')
    a=fa.Opening(200,171,58,289)
    fa.masonry(p,'brick',[a])
    a.trim(p,'black',[(0,21),(0,5),(.7,4.2),(3.1,4.2),(4,5),(4,6.1),(5.6,6.1),(6,6.75),(6,11.6),(7,12.3),(7,21)],.076)
    # 两片各有独立分格及玻璃卡槽。前扇与后扇在锁扣处相叠。
    for z,Z,y in [(169.5,283.1,8.7),(63.8,178.7,14.6)]:
        shop.sash(p,120,280,z,Z,y,2,'black',6.15)
    fa.rail(p,'black',119,281,173,[(-5,0),(-4.1,.6),(-4.1,4.5),(-5,5),(-10,5),(-10,0)])
    for x in (165,235):
        p.rod('bronze',(x,5.1,175),(x,2.3,175),1.32,14)
        p.rod('bronze',(x,2.3,175),(x+6,2.3,176),.72,10)
    fa.sill(p,a,13,False)
    for s in (-1,1):
        x=200+s*101
        p.extrude('limestone',[(x,289),(200+s*19.35,289),(200+s*26.35,322),(x,322)],-4.8,1,.44)
    p.extrude('limestone',[(181,289),(219,289),(226,322),(174,322)],-6,1,.43)
    fa.rail(p,'iron',98,302,322,[(1,0),(6,0),(6,-1.35),(6.75,-1.35),(6.75,.5),(-.8,1.33),(-.8,0)])
    p.extrude('shadow',a.loop(0),65,67,.1)
    for s in (114.5,285.5):
        p.extrude('wood',[(s-.9,21),(s+.9,21),(s+.9,66),(s-.9,66)],58,289,.06,'Z')
    return p

def blind(i):
    p=member('shade_'+str(i),'百叶与棉帘内衬')
    if i==3:
        a=fa.Opening(200,161,64,281)
        q=member('drape','帘')
        fa.drapes(q,a,.31)
        # 逐褶封边，避免将起伏帘布的整条窄边作为单个多边面三角化。
        for mat,vs,faces,b,soft in q.shells:
            n=len(faces[0])
            caps=[(a+i,a+i+1,a+n-2-i,a+n-1-i) for i in range(n//2-1) for a in (0,len(vs)-n)]
            p.mesh(mat,[(x,y+12,z) for x,y,z in vs],faces[1:-1]+caps,b,soft)
    else:
        z=282
        fa.rail(p,'wood',120,280,z,[(-24,0),(-24,-6),(-33,-6),(-33,0)])
        for j in range((7,15,24)[i]):
            fa.rail(p,'limestone',121,279,z-6-5.3*j,[(-25,0),(-25.8,-.1),(-30.5,-4.1),(-30.3,-4.3),(-29.8,-4)],.03)
        for x in (146,254):
            p.rod('fabric',(x,24.9,z-3),(x,24.9,z-6-5.3*(7,15,24)[i]),.29,6,0)
    return p

def conditioner():
    p=member('fan','铆接百叶窗机',81,43)
    shop.plinth(p,'limestone',-39,39,0,[(0,-28,2),(1,-29,1),(40,-29,1),(41,-28,2)],back=8)
    shop.field(p,'shadow',-34,34,4,36,-29,1)
    shop.frame(p,'iron',-35,35,3,37,-29.2,1.7,1.1,.8,True)
    for i in range(14):
        fa.rail(p,'iron',-33.9,33.9,5+i*2.21,[(29.8,1),(30.2,1.52),(31.5,.24),(31.5,0),(31.2,-.08)])
    for x in (-30,-13,13,30):
        p.rod('black',(x,-31.56,4),(x,-31.56,36),.5,6)
    for x in (-27,27):
        shop.strap(p,'black',[(x,-27,.2),(x,-27,-2),(x,-.4,-27),(x,-.4,-10)],2,1.6)
    return p

def shopfront(door):
    p=member('door' if door else 'brasserie','铜把手内开门' if door else '拱街落地咖啡橱窗')
    shop.head(p,None)
    if door:
        for x,X,c in ((18,88,99),(312,382,301)):
            shop.cast_post(p,c,True)
            shop.riser(p,x,X,1)
            shop.sash(p,x,X,55,250,2.1)
        shop.fit_pair(p,8)
        shop.mould(p,'stone',88,312,0,[(-8,-1.5),(-8,.8),(-6,1.4),(24,1.4),(24,-1.5)],.24)
        apertures=[(18,88,1),(88,312,3),(312,382,1)]
    else:
        shop.riser(p,18,382,4)
        apertures=[(18,103,1),(103,297,2),(297,382,1)]
        for x in (103,297):shop.cast_post(p,x)
        for l,r,n in apertures:shop.sash(p,l,r,55,250,3,n)
    for l,r,n in apertures:
        shop.lintel(p,l,r,250)
        shop.sash(p,l,r,257,287,3,n,'black',3.6)
    return p

def awning():
    p=member('canopy','折臂雨篷与滚边檐布',706,106)
    # 纸样在前缘绕辊，帆布按可更换的七幅缝合。压边管和悬臂均止于角码。
    for i in range(7):
        rings=[]
        for j in range(13):
            u=j/12
            x=447+100.86*i+100.86*u
            sag=1.63*sin(pi*u)
            profile=[(-4,327),(-80,296.8-sag),(-167,263),(-171,260.6),(-172.4,258),
                     (-172.8,255),(-172.8,226.5-.58*sag),(-171.3,225.5-.58*sag),
                     (-170.1,226.6-.58*sag),(-170.65,255),(-169,258),(-166,260.4),
                     (-80,294.3-sag),(-4,324)]
            rings.append([(x,y,z) for y,z in profile])
        shop.loop_form(p,'black',rings)
        if i>0:shop.strap(p,'shadow',[(447+100.86*i,y,z) for y,z in profile[:7]],1.2,.84)
    for z in (228.7,256.5):
        p.rod('limestone',(447,-172.94,z),(1153,-172.94,z),.55,10,0)
    for y,z,r in [(-12,319,4.2),(-165,254,4.7)]:
        p.rod('iron',(447,y,z),(1153,y,z),r,24)
    for x in (454,800,1146):
        for z in (267,318):
            shop.plinth(p,'iron',x-4,x+4,z-7,[(0,-11,1),(1,-12,0),(13,-12,0),(14,-11,1)],back=3)
            shop.bolt(p,x,-12.2,z+4.3,1.08,'bronze')
        for y,z in ((-12,266),(-12,318)):
            p.rod('black',(x,y,z),(x,-165,254),2.1,12)
        p.rod('bronze',(x-4,-165,254),(x+4,-165,254),3.2,16)
    return p

def terrace():
    p=member('terrace','外摆长椅与扶手',179,81)
    for x in (-71,71):
        # 梨形锚脚，与靠背铸铁侧板共面
        for y,s in ((-10,-1),(25,1)):
            shop.strap(p,'black',[(x,y+s*6,2),(x,y+s*3,12),(x,y,30),(x,y-s*4,38)],5.2,4.1)
            p.lathe('iron',x,y+s*6,[(4.8,0),(4.8,1.4),(4.25,2),(3.2,2.6),(3.1,5.1)],12)
        shop.strap(p,'iron',[(x,-18,36),(x,-15,39),(x,20,39),(x,28,40),(x,32,45),(x,39,80)],4.7,3.8)
        shop.strap(p,'black',[(x,-4,40),(x,-8,55),(x,-4,59),(x,10,61),(x,33,61)],4.4,3.1)
        shop.ellipse(p,'black',x,7,48.5,7,7,2.6,1.9,'X')
    for i in range(6):
        y=i*7.65-17
        p.extrude('wood',[(y,41),(y,43.6),(y+.7,44.3),(y+6.5,44.3),(y+7,43.6),(y+7,41)],-89,89,.3,'X')
    for i in range(4):
        y=29+i*1.62;z=48+i*8.33
        p.extrude('wood',[(y-1,z),(y+.35,z+7.55),(y+3.8,z+7.55),(y+2.4,z)],-89,89,.29,'X')
        for x in (-71,71):shop.bolt(p,x,y-.6,z+4,.68,'iron')
    return p

def cafe_bar():
    p=member('buffet','咖啡吧台、铜脚踏与背柜')
    shop.plinth(p,'wood',0,400,0,[(0,134,0),(7,134,0),(11,136,.5),(12,140,0),
         (90,140,0),(93,138,0),(96,138,0),(99,129,0),(101,128,0),(106,128,0)],back=201)
    for x in range(0,400,80):
        shop.frame(p,'wood',x+6,x+74,20,88,140,4.7,2.3)
        shop.field(p,'wood',x+11,x+69,25,83,140)
        p.rod('bronze',(x+40,140,19),(x+40,116,19),1.38)
    p.rod('bronze',(0,116,19),(400,116,19),2.65,16)
    p.extrude('wood',[(0,310),(400,310),(400,323),(0,323)],0,342,.25,'Z')
    for x in (0,132,266,396):
        shop.stile(p,x,x+4,0,314,283,311,'wood',False)
    # 柜板起线，按节距交替放置釉陶罐和铜盖瓶
    for j in range(3):
        z=112+j*49
        shop.mould(p,'wood',0,400,z,[(310,0),(276,0),(275,2),(275,4),(276,5),(310,5)])
        for i in range(12):
            x=i*33+16
            h=20+(i*13+7*j)%17
            mat=('bronze','limestone','green','iron','copper')[(i*3+j)%5]
            p.lathe(mat,x,292,[(6,z+5),(6.5,z+6),(6.4,z+h-3),(6,z+h),(3,z+h+2),(2.4,z+h+6),
                  (3,z+h+6.2),(3,z+h+7.4),(2.3,z+h+7.8)],12)
    for x in (80,183,309):
        shop.hanging_lamp(p,x,142,114,344)
        p.lathe('limestone',x,153,[(8,106),(10,106.7),(10,107.1),(5,107.5),(6,115),(5,115),(4,109)],14)
        shop.ellipse(p,'limestone',x+6,153,111.5,2,2,1,.8)
        # 旋压黄铜高脚凳
        p.lathe('iron',x,81,[(17,0),(17,2),(15,4),(7,6),(4,12),(3,46),(3.4,49),(3.4,64),(5,67),(14,69)],20)
        p.lathe('wood',x,81,[(15,69),(18,69.6),(18,73),(16,74)],22)
    return p

def roof():
    # 母件仅负责檐托、齿饰和嵌板，通长型材沿整个闭合轮廓扫掠。
    p=mo.cornice()
    def keep(sh):
        xx,yy,zz=zip(*sh[1])
        if min(yy)>-19 or max(xx)-min(xx)>34:return True
        return min(abs((max(xx)+min(xx))*.5-x) for x in (18,139.3,260.7,382))>16
    q=member('crown','铜包压檐与四角斜接墙芯',1640,116)
    for mat,v,f,b,s in p.shells[:3]:
        sec=[(-y,max(0,z) if mat=='brick' else z) for x,y,z in v[:len(v)//2]]
        mo.loft(q,mat,[[((1620+d if i else -20-d),(1200+d if j else -d),z) for d,z in sec]
           for i,j in [(0,0),(1,0),(1,1),(0,1)]],True,min(b,.08))
    q.extrude('iron',[(0,20),(1600,20),(1600,1180),(0,1180)],-3,6,.2,'Z')
    for y in range(30,1180,62):
        shop.mould(q,'iron',0,1600,6,[(y,0),(y,1.4),(y+.8,1.7),(y+1.9,1.7),(y+1.9,0)])
    p.key='cafe_frieze'
    p.shells=[sh for sh in p.shells[3:] if keep(sh)]
    return p,q

def edge():
    p=member('corner','砖墙锁角和店头回折',49,1058)
    # 入角 x=0，外侧 x=-20。隅石长短边在相邻皮之间换向。
    for j in range(16):
        z=360+j*43.625
        a,b=(42,37) if j%2 else (23,58)
        plan=[(-20,0),(-20.5,b),(-24,b),(-24,-2.3),(-22.3,-4.3),(a,-4.3),(a,.2)]
        p.extrude('limestone',plan,z+.13,z+43.495,.47,'Z')
    for i in range(7):
        z=i*41
        p.extrude('limestone',[(-20,0),(-29,0),(-29,-9),(-27,-11),(0,-11),(0,0)],z+.05,z+40.95,.4,'Z')
    front=member('probe','挂楣接口')
    shop.head(front,None)
    for mat,v,f,b,s in front.shells:
        if max(t[0] for t in v)-min(t[0] for t in v)<399.99:continue
        sec=[(-y,z) for x,y,z in v[:len(v)//2]]
        # 角码的后口停在立面内缘，山墙店头从斜接回折的 Y=0 平面起步。
        sec=[(max(.3,d),z) for d,z in sec]
        mo.loft(p,mat,[[(0,-d,z) for d,z in sec],[(-20-d,-d,z) for d,z in sec],
                       [(-20-d,0,z) for d,z in sec]],bevel=.07)
    return p

def paving():
    p=member('sidewalk','街角双向铺地与圆角路缘石',2020,18)
    # 前、侧街道在同一个网格中咬合。
    for j in range(-3,13):
        for i in range(-2,17):
            if i>=0 and i<16 and j>=0 and j<12:continue
            x=i*100; y=j*100
            p.extrude('limestone',[(x+.24,y+.24),(x+99.76,y+.24),(x+99.76,y+99.76),(x+.24,y+99.76)],-12,-.21-(i*7+j*5)%5*.068,.44,'Z')
    p.extrude('shadow',[(-200,-300),(1700,-300),(1700,1300),(-200,1300)],-18,-11,.23,'Z')
    for i in range(-2,17):
        p.extrude('limestone',[(-300,-1),(-319,-1),(-321,-2),(-322,-4),(-322,-18),(-300,-18)],100*i+.22,100*i+99.78,.34,'X')
    for i in range(-3,13):
        p.extrude('limestone',[(-200,-1),(-219,-1),(-221,-2),(-222,-4),(-222,-18),(-200,-18)],100*i+.22,100*i+99.78,.34)
    mo.loft(p,'limestone',[[(-200-r*cos(i*pi/32),-300-r*sin(i*pi/32),h) for r,h in
              ((0.5,-1),(19,-1),(21,-2),(22,-4),(22,-18),(.5,-18))] for i in range(17)],bevel=.05)
    return p

def typepiece(env,text,xyz,width,height,side=False,material='limestone',angle=0):
    """铅字轮廓通过真实字体转网格。山墙字以同相位砖材质的磨损层采样。"""
    path=Path('C:/Windows/Fonts')/('timesbd.ttf' if side else 'times.ttf')
    face=bpy.data.fonts.load(str(path)) if path.exists() else None
    cu=bpy.data.curves.new('Cafe Lettering','FONT')
    cu.body=text
    if face:cu.font=face
    cu.resolution_u=5
    ob=bpy.data.objects.new('Cafe Letters',cu)
    env['sc'].collection.objects.link(ob)
    bpy.context.view_layer.update()
    m=bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob,do_unlink=True)
    bpy.data.curves.remove(cu)
    if face:bpy.data.fonts.remove(face)
    xy=[v.co[:] for v in m.vertices]
    l=min(t[0] for t in xy);w=max(t[0] for t in xy)-l
    bot=min(t[1] for t in xy);h=max(t[1] for t in xy)-bot
    x,y,z=xyz
    for v in m.vertices:
        u=(v.co.x-l)/w-.5
        dv=(v.co.y-bot)/h-.5
        v.co=Vector((x,y-u*width,z+dv*height) if side else
                    (x+u*width*cos(angle),y+u*width*sin(angle),z+dv*height))*.01
    if not len(m.uv_layers):m.uv_layers.new(name='UVMap')
    uv=m.uv_layers.active.data
    colors=m.color_attributes.new(name='Col',type='BYTE_COLOR',domain='CORNER')
    for k in m.loops:
        x,y,z=m.vertices[k.vertex_index].co
        uv[k.index].uv=(-y/4,z/3.6) if side else (x/4,1-(TRIMS.index(material)+.5)/16+(z-xyz[2]*.01)/8)
        colors.data[k.index].color=(0,0,.1,.16) if side else (1,0,.04,1)
    m.update()
    m.materials.append(env['mats'][0])
    label=bpy.data.objects.new('Cafe · '+text,m)
    label.visible_shadow=False
    env['collection'].objects.link(label)
    return label

EXPOSURE=.235

def build(env):
    masters={}
    def put(key,build,x=0,y=0,z=0,rot=0):
        loc=(x,y,z)
        if key in masters:o=env['inst'](masters[key],loc)
        else:
            p=build()
            o=masters[key]=env['make'](p)
            o.location=Vector(loc)*.01
        o.rotation_euler.z=rot
        return o
    def plain():
        p=member('party','红砖背墙段')
        p.extrude('brick',[(0,0),(400,0),(400,20),(0,20)],0,360,0,'Z')
        return p
    def rear():
        p=member('envelope','含暗槽的层板与屋面')
        for z in (0,360,720):
            p.extrude('wood' if not z else 'shadow',[(0,8),(1600,8),(1600,1192),(0,1192)],z-16,z,.12,'Z')
        return p
    put('rear',rear)
    put('pave',paving)
    # 四个主开间，消防梯内侧为两级落地提拉窗。
    for i in range(4):
        x=i*400
        put('entry' if i==1 else 'cafe',lambda:shopfront(i==1),x)
        put('party',plain,1600-x,1200,0,pi)
        if i==1:
            put('cabinet',cafe_bar,x,147)
            for side in (0,1):
                put('plant',herb,x+42+side*316,-62,-.34)
        else:put('cabinet',cafe_bar,x)
        for u in (80,183,309):
            env['light']('Cafe | Pendant','POINT',((x+u)*.01,1.39,2.05),None,36,(1.,.49,.205),.21)
        env['light']('Cafe | Bottle shelf','AREA',((x+200)*.01,1.87,2.39),((x+200)*.01,2.91,1.55),60,(1.,.535,.242),2.36)
        for tier in (1,2):
            z=tier*360
            put('lift',window,x,0,z)
            val=((1,0,3,2),(3,2,0,1))[tier-1][i]
            put('shade'+str(val),lambda:blind(val),x,0,z)
            put('lift',window,1600-x,1200,z,pi)
            put('shade1',lambda:blind(1),1600-x,1200,z,pi)
            if (tier,i) in [(1,0),(2,3)]:put('machine',conditioner,x+202,0,z+58)
    for side in (-1,1):
        x=-20 if side<0 else 1620
        for j in range(3):
            rot=side*pi/2
            y=(j+1)*400 if side<0 else 400*j
            if j==0:
                put('cafe',lambda:shopfront(False),x,y,0,rot)
            else:put('party',plain,x,y,0,rot)
            for z in (360,720):
                if not j or side>0:
                    put('lift',window,x,y,z,rot)
                    put('shade2',lambda:blind(2),x,y,z,rot)
                else:put('party',plain,x,y,z,rot)
        # 正面隅石跨过山墙与正墙的接缝，镜像直接烘焙到顶点。
        def corner():
            p=edge()
            if side>0:
                p.key+='_r'
                p.shells=[(mat,[(-a,b,c) for a,b,c in v],[tuple(reversed(f)) for f in faces],r,s)
                          for mat,v,faces,r,s in p.shells]
            return p
        put('quoin'+str(side),corner,0 if side<0 else 1600)
    for k,x,z in (('escape_landing_open_r_base',400,405),('escape_landing_open_l_base',800,405),
                  ('escape_landing_open_r',400,765),('escape_rise',800,405)):
        put(k,lambda:fire.escape(k.removesuffix('_base'),k.endswith('_base')),x,0,z)
    put('canopy',awning)
    strip,rim=roof()
    put('coping',lambda:rim,0,0,1080)
    for rot,x,y,count in ((0,0,0,4),(-pi/2,-20,1200,3),(pi/2,1620,0,3),(pi,1600,1200,4)):
        for j in range(count):
            a=x+400*j*cos(rot);b=y+400*j*sin(rot)
            put('strip',lambda:strip,a,b,1080,rot)
            for u in (18,139.3,260.7,382):
                env['add']('Corbel',(a+u*cos(rot)+9.95*sin(rot),b+u*sin(rot)-9.95*cos(rot),1095.9),round(rot*180/pi))
    for x,y in ((54,312),(1250,821)):
        put('chimney',stack,x,y,1086)
    put('drain',drain,-20,1140,0,-pi/2)
    put('drain',drain,1620,1100,0,pi/2)
    env['add']('LampBase',(1486,-244,-.93))
    put('lamp',lamp,1486,-244,-.93)
    typepiece(env,'W 12 St',(1555,-248.19,261.3),94,17.1)
    put('plant',herb,1144,-66,-.44)
    put('bench',terrace,216,-75,-.4)
    put('bench',terrace,1380,-75,-.4)
    env['add']('Hydrant',(-116,-219,-.94),-64)
    typepiece(env,'Corner Café',(622,-173.38,242.7),169,18.9)
    typepiece(env,'117',(1103,-173.38,242.7),37,14.5)
    typepiece(env,'COFFEE',(200,-5.23,318),133,18,material='leafgold')
    typepiece(env,'BAKERY',(1400,-5.23,318),133,18,material='leafgold')
    for label,z,w,h in [('MAISON',801,534,96),('COFFEE',662,460,92),('ROASTERS',524,535,90),('EST. 1917',408,326,46)]:
        typepiece(env,label,(-20.06,782,z),w,h,True)

def lamp():
    p=member('gooseneck','铸铁鹅颈灯、灯罩和路牌',186,515)
    p.lathe('black',0,0,[(6,84),(8,87.7),(9.3,89),(9.3,92),(8,94),(7.45,97),(6.7,99),
        (5.65,379),(7,380),(7.8,382),(7.8,387),(6.2,389),(6.2,397),(7.5,398.4),(8.7,401),
        (8.7,406),(7.2,408),(7.2,410),(5.6,413.2),(4,414.2),(5,416),(4.5,419),(.82,424)],32)
    for z in (96,383,405):
        p.lathe('bronze',0,0,[(7.3,z-1),(8.8,z-.7),(8.8,z+.7),(7.3,z+1)],24)
    path=[(3,0,387),(10,0,387),(15,0,393)]
    path+=[(81+66*cos(pi-i*pi/26),0,393+101*sin(pi-i*pi/26)) for i in range(1,27)]
    fire.pipe(p,'black',path,(0,1,0),3.25,16)
    fire.pipe(p,'black',[(3,0,407),(8,0,413),(21,0,436),(31.4,0,458)],(0,1,0),1.52,12)
    p.lathe('black',147,0,[(24,367),(24.7,368),(24.7,371),(21,372),(20.2,377),(16.6,383),
        (11,387),(10,390),(11.3,392),(11.3,395),(8,398),(7,407),(7.4,408),(7.4,411),(4.5,412)],36)
    p.lathe('glow',147,0,[(.3,348),(6.5,348.8),(10,350),(15,354),(18.4,360),(19,367),(19,369)],36)
    for z in (365,368,383):
        p.lathe('bronze',147,0,[(15,z-.6),(20,z-.32),(20,z+.32),(15,z+.6)],24)
    for z in (251,274):
        p.lathe('iron',0,0,[(6.4,z-2.1),(7.2,z-1.7),(7.2,z+1.7),(6.4,z+2.1)],24)
        p.rod('black',(5,0,z),(123,0,z),1.25)
    p.extrude('green',[(10,247),(11,246),(127,246),(128,247),(128,277),(127,278),(11,278),(10,277)],-4,-1,.28)
    shop.frame(p,'limestone',11,127,247,277,-4,.72,.19,.23,True)
    return p

def herb():
    p=member('herb','户外盆栽及锡衬铜皮花槽',93,104)
    def ring(w,d,z):
        return [(-w+2,-d,z),(w-2,-d,z),(w,-d+2,z),(w,d-2,z),(w-2,d,z),(-w+2,d,z),(-w,d-2,z),(-w,-d+2,z)]
    mo.loft(p,'black',[ring(*t) for t in [(38,24,0),(39,25,2),(39,25,7),(37,23,9),(42,26,49),
       (45,28,51),(46,29,57),(44,27,58),(40,24,58),(40,24,52),(39,23,49)]],bevel=.28)
    shop.frame(p,'bronze',-33,33,16,44,-25,1.5,.7,3,True)
    shop.field(p,'iron',-31,31,18,42,-25,.7)
    p.extrude('bark',[(-39,-23),(39,-23),(39,23),(-39,23)],48,53,.18,'Z')
    for i in range(40):
        theta=2.4*i
        u=cos(theta);v=sin(theta)
        x=(26+10*sin(i))*u;y=(14+5*cos(i))*v
        h=79+16*sin(i*2.8)+8*cos(i*1.73)
        p.rod('evergreen',(x*.73,y*.73,52),(x,y,h),.47,6,0)
        for j in range(8):
            k=2.32*(j+i*3)
            dx=cos(k);dy=sin(k)
            a=j/9
            z=h-(h-54)*a
            q=10+3*sin(k*16)
            rings=[]
            for t,r,dh in ((0,.1,0),(.26,2,6),(.56,2.76,9),(.8,1.99,10),(.99,.09,9.6)):
                X=x*(1-.27*a)+t*q*dx;Y=y*(1-.27*a)+t*q*dy
                rings.append([(X+w*dy*r,Y-w*dx*r,z+dh+d*r) for w,d in [(-1,0),(0,-.33),(1,0),(0,-.54)]])
            mo.loft(p,'evergreen' if (i+j)%3 else 'leaf',rings)
    return p

def stack():
    p=fa.chimney()
    p.shells=[(m,[(x,y,z+min(1,max(0,(z-28)/88))*126) for x,y,z in vs],f,r,b) for m,vs,f,r,b in p.shells]
    p.key='cafe_chimney'
    return p

def drain():
    p=member('rainpipe','山墙检修管与管卡',26,1058)
    y=-10
    p.lathe('black',0,y,[(7,2),(8,4),(8,18),(6.5,21),(5.1,22),(5.1,1029),(7,1031),(8,1038),
                          (10,1040),(10,1053),(12,1054),(12,1058)],24)
    for z in range(47,1050,157):
        p.lathe('iron',0,y,[(5,z),(6.2,z+1),(6.2,z+7),(5,z+8)],20)
        p.rod('black',(-8,y,4+z),(-8,0,4+z),1.2)
        p.rod('black',(8,y,4+z),(8,0,4+z),1.2)
        p.rod('iron',(-9,y,4+z),(9,y,4+z),2)
    return p

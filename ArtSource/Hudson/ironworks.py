"""纽约街区 · 双开间消防梯。局部坐标为厘米，临街面位于 −Y。
曲管按中性线放样。金属条按翼缘、圆角和腹板截面建模，接头独立封口。
"""
from math import cos, sin, pi, sqrt, acos, tan
from hudson import Part, unit, cross, sides


X, Y, Z = (1,0,0), (0,1,0), (0,0,1)
FE, CAST = 'iron', 'black'
NY = (0,-1,0)


def add(a, b, k=1.):
    return tuple(u+k*v for u,v in zip(a,b))


def radial(p, mat, origin, axis, profile, n=16, smooth=True, phase=0):
    """长轴可定向的回转面。剖面依次给出轴向位移与半径。"""
    w=unit(axis)
    u=unit(cross(w, Z if abs(w[2])<.94 else X))
    v=cross(w,u)
    verts=[]
    for d,r in profile:
        for j in range(n):
            ang=2*pi*j/n+phase
            verts.append(add(add(add(origin,w,d),u,r*cos(ang)),v,r*sin(ang)))
    p.mesh(mat,verts,sides(n,len(profile)),smooth=smooth)


def bolt(p, pt, axis, r=1.05, mat=FE, washer=True):
    if washer:
        radial(p,CAST,pt,axis,[(-.12*r,1.37*r),(.2*r,1.37*r),(.28*r,1.24*r)],10)
    radial(p,mat,pt,axis,[(.24*r if washer else -.08*r,r),(.84*r,r),(r,.8*r)],6,False,pi/6)


def sweep(p, mat, path, normal, section, closed=False, smooth=False):
    """截面沿平面路径输送。首末位置封闭时共享接缝顶点。"""
    w=unit(normal)
    pts=[]
    for i,a in enumerate(path):
        pre=path[i-1] if i or closed else a
        post=path[(i+1)%len(path)] if i<len(path)-1 or closed else a
        u=unit(cross(w,add(post,pre,-1)))
        pts.extend(add(add(a,u,x),w,y) for x,y in section)
    n=len(section)
    faces=sides(n,len(path))
    if closed:
        faces=faces[1:-1]+[(i-n+len(pts),(i+1)%n-n+len(pts),(i+1)%n,i) for i in range(n)]
    p.mesh(mat,pts,faces,smooth=smooth)


def pipe(p, mat, path, normal, radius, n=8, closed=False):
    sweep(p,mat,path,normal,[(radius*cos(t*2*pi/n),radius*sin(t*2*pi/n)) for t in range(n)],
          closed,True)


def roll(w,h,r):
    a,b=w/2,h/2
    return [(-a+r,-b),(a-r,-b),(a,-b+r),(a,b-r),(a-r,b),(-a+r,b),(-a,b-r),(-a,-b+r)]


def beam(p, mat, a, b, normal, width, depth, rad=.17):
    sweep(p,mat,[a,b],normal,roll(width,depth,rad))



def cold_bend(path, radius, n=5):
    """管中心线按两侧切线截短，在交点前后接入圆弧，支持立面和水平转角。"""
    result=[path[0]]
    for a,k,b in zip(path,path[1:],path[2:]):
        u,v=unit(add(a,k,-1)),unit(add(b,k,-1))
        angle=acos(max(-1,min(1,sum(x*y for x,y in zip(u,v)))))
        if angle<1e-4 or angle>pi-1e-4: raise ValueError((a,k,b))
        d=radius/tan(angle/2)
        center=add(k,unit(add(u,v)),radius/sin(angle/2))
        r0=unit(add(add(k,u,d),center,-1))
        for i in range(n+1):
            t=i*(pi-angle)/n
            result.append(add(add(center,r0,radius*cos(t)),u,-radius*sin(t)))
    return result+[path[-1]]


def section(p,mat,a,b,horizontal,vertical,profile):
    """两端按相同截面切断，允许斜梁以竖直切面抵靠端板。"""
    verts=[add(add(pt,horizontal,x),vertical,y) for pt in (a,b) for x,y in profile]
    p.mesh(mat,verts,sides(len(profile)))


def rivet(p,at,normal,r=.97,grip=0):
    """半圆头热铆钉，边缘压裙嵌入外侧连接板。"""
    radial(p,FE,at,normal,[(-.11*r-grip,r),(.2*r,r),(.5*r,.82*r),(.71*r,.42*r)],7)


def channel(h,w,t=.59):
    """轧制槽钢。剖面含翼缘内坡、内侧根部圆角和外缘斜切。"""
    d=h/2
    lower=[(0,-d+.17),(.17,-d),(w-.16,-d),(w,-d+.16),(w,-d+t*.76),
           (w-.16,-d+t),(t+.67,-d+t+.17),(t+.28,-d+t+.33),(t,-d+t+.82)]
    return lower+[(x,-z) for x,z in reversed(lower)]


def clip_angle(h,w,t=.53):
    return [(0,.12),(.12,0),(w,0),(w,t-.08),(w-.1,t),
            (t+.42,t),(t+.14,t+.14),(t,t+.42),(t,h-.09),(t-.12,h),(0,h)]


def wall_fixing(p,x,level,base):
    """10 cm 窄壁座避开窗台。店铺层的双垫块分别跨在标牌装饰线两侧。"""
    def z(a):return level+a
    shift=26 if base else 0
    lower=(-72,-102) if base else (-89,-133)
    for top,bottom in ((-3,-21),lower):
        inset=9 if top< -21 and base else 0
        face=-inset-1.75
        if inset:
            # 横向装饰线在 Z318，垫块中心分别在 Z310、326，后表面贴钢梁。
            for dz in (-95,-79):
                p.extrude(CAST,[(x+u,z(dz+v)) for u,v in roll(9.4,9.1,1.02)],-9.12,-5,.1)
        plate=roll(10,top-bottom,1.25)
        p.extrude(FE,[(x+u,z((top+bottom)/2+v)) for u,v in plate],face,-inset,.15)
        for i in (-1,1):
            for j in (top+(-2.2 if top==-3 else -2.8),bottom+(2.2 if top==-3 else 2.8)):
                bolt(p,(x+i*3.15,face,z(j)),NY,1.09)
        if top==-3:
            section(p,FE,(x,face+.1,z(-12)),(x,-34.1,z(-12)),X,Z,
                    [(-3.5,-5),(3.5,-5),(3.5,-4),(.51,-4),(.51,4),(3.5,4),
                     (3.5,5),(-3.5,5),(-3.5,4),(-.51,4),(-.51,-4),(-3.5,-4)])
        else:
            for i in (-1,1):
                ht=13 if base else 17.5
                section(p,FE,(x+3*i,face+.08,z(-119+shift)),(x+3*i,-34.1,z(-119+shift)),
                        (-i,0,0),Z,channel(ht,2.8,.65))
                # 锚板上缘与伸臂间的三角加劲肋。
                zu=-119+shift+ht/2-.1
                p.extrude(CAST,[(face+.03,z(top-4)),(face+.03,z(zu)),(-31,z(zu)),
                                (-28,z(zu+2)),(face-4,z(top-4))],x+1.7*i,x+2.7*i,.14,'X')
    section(p,CAST,(x,-34,z(-123+shift)),(x,-34,z(-11)),NY,X,channel(10,5.3,.72))
    # 下部支撑面与槽钢腹板留一层机械搭接，翼缘朝外。
    section(p,FE,(x,-33.5,z(-22)),(x,-164.8,z(-22)),X,Z,[
        (-4.7,-5),(4.7,-5),(4.7,-4.2),(1.3,-4.2),(.5,-3.7),(.5,3.7),(1.3,4.2),
        (4.7,4.2),(4.7,5),(-4.7,5),(-4.7,4.2),(-1.3,4.2),(-.5,3.7),(-.5,-3.7),
        (-1.3,-4.2),(-4.7,-4.2)])
    for i in (-1,1):
        # 斜肢一对背对背不等边角铁。铆钉锚于接口三角板。
        a=(x+i*.66,-40,z(-108+shift))
        b=(x+i*.66,-136,z(-27.1))
        incline=unit(cross(X,add(b,a,-1)))
        section(p,FE,a,b,(i,0,0),incline,clip_angle(6.2,3.8,.65))
    for poly,locations in [
        ([(-38,-122),(-38,-91),(-61,-82),(-68,-87),(-68,-103),(-46,-122)],
         [(-43,-112),(-43,-104),(-52,-103),(-60,-97)]),
        ([(-151,-26),(-151,-28),(-116,-56),(-109,-56),(-109,-27)],
         [(-138,-30),(-130,-35),(-123,-41),(-116,-47)]),
        ([(-35,-27),(-35,-49),(-40,-49),(-64,-31),(-64,-27)],
         [(-43,-32),(-43,-41),(-55,-30)])]:
        if base and poly[0][1]==-122:
            poly=[(y,zz+shift) for y,zz in poly]
            locations=[(y,zz+shift) for y,zz in locations]
        p.extrude(FE,[(y,z(zz)) for y,zz in poly],x-.68,x+.68,.1,'X')
        for y,zz in locations:
            for i in (-1,1):rivet(p,(x+1.19*i,y,z(zz)),(i,0,0),1.2,.58)
    for i in (-1,1):
        for y in (-37,-92,-162):
            bolt(p,(x+2.6*i,y,z(-27)),(0,0,-1),1.12)


def flooring(p,x0,x1,y0,y1,z):
    """承重扁钢穿过连续边带，交叉防滑压条位于上缘，格间完全镂空。"""
    count=round((x1-x0)/5.15)
    profile=[(-.39,-4.23),(.39,-4.23),(.39,-.28),(.22,-.11),(-.22,-.11),(-.39,-.28)]
    for j in range(count):
        x=x0+(j+.5)*(x1-x0)/count
        section(p,FE,(x,y0,z),(x,y1,z),X,Z,profile)
    for j in range(round((y1-y0)/11.4)):
        y=y0+(j+.5)*(y1-y0)/round((y1-y0)/11.4)
        section(p,FE,(x0,y,z),(x1,y,z),Y,Z,[(0,.05),(.42,-.35),(0,-.78),(-.42,-.35)])
    for y in (y0,y1):
        beam(p,CAST,(x0,y,z-2.15),(x1,y,z-2.15),Z,1.33,4.3,.13)
    for x in (x0,x1):
        beam(p,FE,(x,y0,z-2.12),(x,y1,z-2.12),X,4.25,1.18,.12)


def bearer(p,z,slot,base):
    """后走道、临街边梁和转身平台各自封边。洞口内禁穿连续横梁。"""
    x0,x1=.8,399.2
    for y,s in ((-31,-1),(-95,1),(-159.6,-1)):
        section(p,FE,(x0,y,z-10.6),(x1,y,z-10.6),(0,s,0),Z,channel(12.8,5.5,.75))
    for x,s in ((.85,1),(399.15,-1)):
        # 钢梯落脚端坐在窄槽钢上，洞口上方不再增加横梁。
        for a,b in ((-89.5,-36.5),(-159.6,-95)):
            section(p,FE,(x,a,z-10.6),(x,b,z-10.6),(s,0,0),Z,channel(12.8,4.9))
        for y in (-159.6,-95,-31):
            section(p,FE,(x,y,z-15.9),(x,y,z-5.3),(s,0,0),
                    (0,1 if y<-100 else -1,0),clip_angle(5,5,.7))
    # 成对拼接的侧梁由通长端部衬板搭接，拼缝控制在 0.02 cm。
    for x,s in ((.01,1),(399.99,-1)):
        for y in (-123.5,-61):
            p.extrude(CAST,[(y+u,z-10.6+v) for u,v in roll(49,11,1.4)],x,x+s*1.05,.11,'X')
            for off in (-18,18):bolt(p,(x+s*1.32,y+off,z-10.6),(s,0,0),1.38)
    if slot:
        section(p,FE,(315,-159.7,z-10.6),(315,-94.6,z-10.6),X,Z,channel(12.8,5.6))
    for x in (40,360):
        # 洞口左侧支架落在起步段上方，右侧支架藏于转向平台下。
        wall_fixing(p,x,z,base)
    for a,b in ((.8,132.5),(133.9,266.1),(267.5,399.2)):
        flooring(p,a,b,-94.45,-31.7,z)
    if slot:flooring(p,315.7,399.2,-164.6,-95.85,z)
    else:
        for a,b in ((.8,132.5),(133.9,266.1),(267.5,399.2)):
            flooring(p,a,b,-164.6,-95.85,z)
    # 前翼缘间的加劲腹板以及双排铆头。
    for x in (4.9,40,133.2,200,266.8,360,395.1):
        p.extrude(FE,[(x+u,z-10.6+v) for u,v in roll(9.5,10.9,1.3)],-164.75,-160.2,.17)
        for dz in (-7.8,-13.4):
            for dx in (-2.5,2.5):rivet(p,(x+dx,-164.75,z+dz),NY,1)


def iron_post(p,x,y,z):
    """栏杆锻造接头，压圈与立柱连成一体。"""
    radial(p,FE,(x,y,z),Z,[(-.8,2.68),(1,2.68),(1.6,2.28),(6.7,2.28),(7,2),
        (8.8,2),(9.35,1.68),(96,1.68),(96.5,2.1),(99.3,2.1),(100.6,1.78),
        (102.9,1.78)],10)


def infill(p,a,b,z,span=12):
    length=sqrt(sum(t*t for t in add(b,a,-1)))
    n=round(length/span)
    for dz,w,t in ((9,3.7,3.2),(93,2.55,1.8)):
        beam(p,FE,(*a,z+dz),(*b,z+dz),Z,w,t,.23)
    for j in range(1,n):
        x,y=add(a,add(b,a,-1),j/n)
        # 矩形锻杆短边向外，根部穿扁铁，顶端接触扶手底缘。
        section(p,FE,(x,y,z+8.1),(x,y,z+101),unit((*add(b,a,-1),0)),
                unit(cross((*add(b,a,-1),0),Z)),roll(1.27,1.72,.16))


def perimeter(p,z,slot,open_side):
    """外缘单根弯管，末端退回墙面接法兰。中跨的后半宽与前半宽同时可通行。"""
    x0=7.5 if open_side!='l' else 0
    x1=392.5 if open_side!='r' else 400
    y=-162.6
    path=[(x0,y,z+103),(x1,y,z+103)]
    for s in (-1,1):
        xa=x0 if s==-1 else x1
        if xa in (0,400):
            # 拼接套筒分为两个半节，两个平台共享一个对接口。
            radial(p,CAST,(xa,y,z+103),(-s,0,0),[(.02,2.56),(4.5,2.56),(5.3,2.05)],12)
            rivet(p,(xa-3.2*s,y-2.4,z+103),NY,.91)
            continue
        xfix=40 if s==-1 else 360
        back=[(xa,-34,z+103),(xfix,-34,z+103),(xfix,-1.3,z+103)]
        path=back[::-1]+path if s==-1 else path+back
        radial(p,FE,(xfix,0,z+103),NY,[(0,4.92),(1.2,4.92),(1.7,4.5),
               (1.9,2.93),(3.3,2.62),(7,2.4)],16)
        for dx,dz in ((3.67,0),(-3.67,0),(0,3.67),(0,-3.67)):
            bolt(p,(xfix+dx,-1.4,z+103+dz),NY,.83,FE,False)
        for yy in (-151,-93,-44):
            iron_post(p,xa,yy,z)
        for a,b in ((-162.6,-93),(-93,-34)):
            infill(p,(xa,a),(xa,b),z,11.8)
        xb=xfix+10*s
        infill(p,(xa,-34),(xb,-34),z,11.6)
        iron_post(p,xb,-34,z)
    pipe(p,FE,cold_bend(path,9.2),Z,2.07,12)
    # 立柱不在弯管起弧段落脚。
    xs=[18 if x0 else 9,108,200,292,382 if x1<400 else 391]
    for x in xs:
        iron_post(p,x,y,z)
        p.extrude(FE,[(x+u,z+v) for u,v in [(-5,-3.9),(5,-3.9),(5,-1),(3.4,2.1),
                         (-3.4,2.1),(-5,-1)]],-165.5,-159.8,.17)
        for dx in (-3.3,3.3):rivet(p,(x+dx,-165.5,z-1.8),NY,.84)
    for a,b in zip([x0]+xs,xs+[x1]):
        infill(p,(a,y),(b,y),z)
    if slot:
        # 洞口背街侧的直栏，与斜梯扶手并列，两者之间不跨设水平件。
        y=-92.8
        xs=[5,106,207,307]
        for a,b in zip(xs,xs[1:]):infill(p,(a,y),(b,y),z)
        for x in xs[1:3]:
            iron_post(p,x,y,z)
        pipe(p,FE,cold_bend([(5,y,z),(5,y,103+z),(307,y,103+z),(307,y,z)],6),Y,1.94)
        for x in (5,307):
            radial(p,FE,(x,y,z),Z,[(-.68,3.4),(.8,3.4),(2.3,2.5),(6,2.5)],10)


RUN=315.
RISE=360.
N=18
DX=RUN/(N-1)
DZ=RISE/N


def tread(p,i):
    """水平踏板的前鼻、垂直后唇、开槽防滑齿、横撑与端肋。"""
    x,z=DX*i+1.06,DZ*(i+1)
    # 替代整张平板的压弯鼻梁与竖向扁钢，可从下方看到真实透空。
    p.extrude(FE,[(x+u,z+v) for u,v in [(-1,-4.5),(-1,-.7),(-.78,-.22),(-.32,0),
               (2.3,0),(2.3,-.58),(-.06,-.58),(-.4,-.92),(-.4,-4.5)]],
               -155.1,-99.9,.06)
    for u in (.09,1.34):
        section(p,CAST,(x+u,-154,z),(x+u,-101,z),X,Z,[(-.31,-.1),(.31,-.1),(.18,.19),(-.18,.19)])
    for u in (4.4,7.65,10.9,14.15,17.4):
        section(p,FE,(x+u,-155.1,z),(x+u,-99.9,z),X,Z,
                [(-.5,-3.25),(.5,-3.25),(.5,-.17),(.34,0),(-.34,0),(-.5,-.17)])
    for y in (-111,-127.5,-144):
        section(p,FE,(x-.46,y,z),(x+18.2,y,z),Y,Z,
                [(-.34,-3.8),(.34,-3.8),(.34,-.75),(-.34,-.75)])
    for y,s in ((-100,-1),(-155,1)):
        # 两端三角托片沿斜梁顶缘，横向焊折边承受踏板下压。
        points=[(x+u,z+v) for u,v in [(-.55,-.56),(18.5,-.56),(18.5,-3.4),
                (4.7,-17.25),(.5,-17.25),(-.55,-15.7)]]
        p.extrude(FE,points,y,y+.61*s,.07)
        section(p,CAST,(x+.1,y,z-3.78),(x+18.2,y,z-3.78),(0,s,0),Z,
                [(0,0),(3.65,0),(3.65,.46),(.83,.46),(0,.8)])
        rivet(p,(x+4,y+.58*s,z-11.2),(0,s,0),1.19)


def flight(p):
    # 槽钢沿梯坡轧制。两头竖切，封板螺接到平台端梁。
    slope=DZ/DX
    factor=sqrt(1+slope*slope)
    for y,s in ((-100,1),(-155,-1)):
        # 底端落座角码。圆头铆钉将第一步封板、槽梁和横梁锁紧。
        section(p,FE,(1.5,y,0),(13.8,y,0),(0,-s,0),Z,clip_angle(8.5,7,.82))
        bolt(p,(4.2,y-4.5*s,.78),Z,1.23)
        # 上端水平折角与平台左侧端梁腹板贴合。
        section(p,FE,(315,y,343.5),(315,y,351),(-1,0,0),(0,-s,0),clip_angle(7,7,.68))
        bolt(p,(314.32,y-4.5*s,347.2),(-1,0,0),1.21)
        sec=[(u,v*factor) for u,v in channel(13.4,3.75,.68)]
        section(p,FE,(.25,y,4),(315,y,344),(0,s,0),Z,sec)
        for i in range(N-1):
            x=DX*i+4
            rivet(p,(x,y+s*.64,DZ*i+8.8),(0,s,0),1.19)
        for x,z in ((1,.8),(311,338)):
            # 切齐的鱼尾接头配上、下两道铆接与背面加强角片。
            sign=1 if x<2 else -1
            contour=[(x+u*sign,z+(w+u*slope)*sign) for u,w in
                     [(0,-5),(18,-5),(21,-2),(21,5),(3,5),(0,3)]]
            p.extrude(CAST,contour,y+s*.62,y+s*1.75,.13)
            for u in (5,15):
                rivet(p,(x+u*sign,y+s*1.69,z+u*slope*sign),(0,s,0),1.35)
        # 管扶手在入口及出口连续弯折，不横挡踏面。
        ypost=y+1.54*s
        path=[(3,ypost,3),(3,ypost,107),(316,ypost,445),(331,ypost,445),
              (331,ypost,360)]
        pipe(p,FE,cold_bend(path,8.4,6),Y,1.87,10)
        radial(p,FE,(331,ypost,360),Z,[(-.53,3.85),(1.12,3.85),(2.5,2.5),(7,2.5)],12)
        for i in (2,6,10,14):
            x=DX*i+4
            z=i*DZ+8.8
            # 扶手下缘在立柱处斜切并贴合圆管，避免平顶留缝或露出尖角。
            shape=roll(3.6,2.51,.32)
            pts=[(x+u,ypost+v,z) for u,v in shape]
            for u,v in shape:
                m=338/313
                contact=107+(x+u-3)*m-sqrt((1.87**2-v*v)*(1+m*m))
                pts.append((x+u,ypost+v,contact+.21))
            p.mesh(FE,pts,sides(len(shape)))
            radial(p,FE,(x,ypost,z+85.5),Z,[(0,2.23),(1,2.5),(5.25,2.5),(6.7,2.07)],8)
            bolt(p,(x,ypost+s*1.25,z),(0,s,0),1.27)
        beam(p,FE,(3,ypost,55),(316,ypost,393),Y,2.05,1.52,.18)
        beam(p,FE,(316,ypost,393),(331,ypost,393),Y,2.05,1.52,.18)
    for i in range(N-1):tread(p,i)


def escape(key,base=False):
    """底层双端均用 base=True；上层左端为平台，右端斜跑自带回廊。"""
    slot=key=='escape_rise'
    side='l' if slot or key.endswith('_l') else 'r'
    label={'escape_landing_open_r':'左翼接驳平台 · 右通',
           'escape_landing_open_l':'右翼起步平台 · 左通',
           'escape_rise':'斜跑与上层回廊 · 左通'}
    if base and slot: raise ValueError('铺面托座只用于底层平台')
    p=Part(key+('_base' if base else ''),'纽约消防梯 · '+label[key]+(' · 店梁托座' if base else ''),
           'balcony',400,'mount',360 if slot else 103)
    level=360 if slot else 0
    bearer(p,level,slot,base)
    perimeter(p,level,slot,side)
    if slot:flight(p)
    return p


def build():
    yield escape('escape_landing_open_r',base=True)
    yield escape('escape_landing_open_l',base=True)
    yield escape('escape_landing_open_r')
    yield escape('escape_landing_open_l')
    yield escape('escape_rise')

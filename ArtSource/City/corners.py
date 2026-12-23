"""商厦 R750 连续阳角与直墙。外侧包边 R750，玻璃 R742，内侧 R710。"""
from math import pi,sin,cos,hypot

PROFILES = {"shop":("首层玻璃店面",360), "upper":("标准层幕墙",340),
            "belt":("层间金属带",60), "cap":("屋顶压边",32)}
CORNERS={prefix+k:(title+label,(750,750,h) if prefix=="arc" else (400,40,h),
                    k in ("shop","upper"),"T03/T07")
         for prefix,title in [("arc","R750 弧形"),("flat","切线直段")]
         for k,(label,h) in PROFILES.items()}


def arc_sockets(key):
    h=CORNERS[key][1][2]
    sockets={"top":([0,0,h],[0,0,1]),"base":([0,0,0],[0,0,-1])}
    if key.startswith("arc"):
        sockets.update(side=([-355,375,0],[0,1,0]),front=([375,-355,0],[1,0,0]))
    else:
        sockets.update(left=([-200,0,0],[-1,0,0]),right=([200,0,0],[1,0,0]))
    return sockets


def repeat_corner(recipe,add):
    for key,label,n in [("curve","弧形门面与切线直段",1),("rotunda","圆角商业立面 · 四层",4)]:
        items=recipe(key,label)
        for story in range(n):
            for k,z in [(("shop" if story==0 else "upper"),story*400+(20 if story else 0)),("belt",story*400+360)]:
                prefix=f"s{story}/{k}"
                add(items,prefix+"/arc","arc"+k,-375,-375,z)
                for i in range(2):
                    add(items,prefix+f"/a{i}","flat"+k,200+i*400,-730,z)
                    add(items,prefix+f"/b{i}","flat"+k,-730,200+i*400,z,-90)
        add(items,"top/arc","arccap",-375,-375,n*400+20)
        for i in range(2):
            add(items,f"top/a{i}","flatcap",200+i*400,-730,n*400+20)
            add(items,f"top/b{i}","flatcap",-730,200+i*400,n*400+20,-90)


def _arc_trim_uv(u0,u1,width,band,glass,rotate=False):
    """用厘米展开门面和腰线。2048 像素对应 400 cm，U 连续平铺，V 保留槽边安全距。"""
    half=width*.5
    coords=((u0,-half),(u1,-half),(u1,half),(u0,half))
    if rotate:
        # 竖梃长边走 U，短边横跨压条。旋转保持原切线空间手性。
        coords=tuple((v,-u) for u,v in coords)
    vpx=max(abs(v) for u,v in coords)*2048/400
    if glass:
        # 常量玻璃使用独立材质，没有条带边界。
        row=1024
    elif band==7 and vpx<=51:
        row=1664  # T07 双道压条，安全范围 1613..1715
    else:
        # 梃侧与横档上下口宽 32..38 cm，转用同一张图的宽金属带。
        if vpx>114:
            raise ValueError("弧件截面超出 T03 金属带宽度")
        row=832   # T03 层间金属，安全范围 718..946
    return [(u/400,1-row/2048+v/400) for u,v in coords]


def sweep(key):
    arc=key.startswith("arc")
    physical_uv=key in ("arcshop","arcbelt")
    kind=key[3:] if arc else key[4:]
    run=750*pi/2 if arc else 400
    vertices,faces,uvs,slots,smooth=[],[],[],[],[]
    seam=set()
    def pt(t,r,z):
        if arc:
            theta=pi+t/750
            return ((375+r*cos(theta))/100,(375+r*sin(theta))/100,z/100)
        return ((t-200)/100,(730-r)/100,z/100)

    def segment(a,b,r1,r2,z1,z2,glass=0,band=3):
        count=max(1,round(72*(b-a)/run)) if arc else 1
        start=len(vertices)
        bounds=[(r1,z1),(r2,z1),(r2,z2),(r1,z2)]
        for i in range(count+1):
            t=a+(b-a)*i/count
            for r,z in bounds:
                vertices.append(pt(t,r,z))
                if abs(t)<1e-6 or abs(t-run)<1e-6:
                    seam.add((int(t>1),r,z))
        def face(ids,mapping,curve=False):
            faces.append(ids)
            slots.append(glass)
            uvs.append(mapping)
            smooth.append(curve)
        v0,v1=((1-946/2048,1-718/2048) if band==3 else (1-1715/2048,1-1613/2048))
        if physical_uv:
            # 径向面按中径连续展开，内外立面各用自身半径的弦长。
            # 以每段中心为相位原点，控制半精度 UV 的量化误差。
            chord=2*sin((b-a)/(2*750*count))
            radii=((r1+r2)*.5,r2,(r1+r2)*.5,r1)
            mullion=band==7 and b-a<=7.001
        for i in range(count):
            p=start+4*i
            u0=(a+(b-a)*i/count)/400
            u1=(a+(b-a)*(i+1)/count)/400
            for j in range(4):
                k=(j+1)%4
                if physical_uv:
                    step=chord*radii[j]
                    width=z2-z1 if j%2 else r2-r1
                    mapping=_arc_trim_uv((i-count*.5)*step,(i+1-count*.5)*step,
                                         width,band,glass,mullion)
                else:
                    mapping=[(u0,v0),(u1,v0),(u1,v1),(u0,v1)]
                face((p+j,p+4+j,p+4+k,p+k),mapping,arc and j%2==1)
        for j in (0,count):
            p=start+4*j
            seq=[0,1,2,3] if j==0 else [3,2,1,0]
            if physical_uv:
                half=(r2-r1)*.5
                mapping=_arc_trim_uv(-half,half,z2-z1,band,glass,z2-z1>r2-r1)
            else:
                mapping=[(0,v0),(.08,v0),(.08,v1),(0,v1)]
            face(tuple(p+i for i in seq),mapping)
    def wrap(r1,r2,z1,z2,glass=0,band=3):
        segment(0,run,r1,r2,z1,z2,glass,band)

    if kind in ("shop","upper"):
        foot=14 if kind=="shop" else 32
        cross=280 if kind=="shop" else 270
        top=337 if kind=="shop" else 309
        h=PROFILES[kind][1]
        door=arc and kind=="shop"
        half=run/2
        spans=[(0,half-120),(half+120,run)] if door else [(0,run)]
        for a,b in spans:
            segment(a,b,710,748,0,foot-4)
            segment(a,b,712,750,foot-4,foot)
        wrap(710,748,top,h-6)
        wrap(716,750,h-6,h)
        wrap(712,750,cross,cross+8,0,7)
        bays=(6 if kind=="shop" else 9) if arc else (2 if kind=="shop" else 3)
        for z1,z2 in [(foot,cross),(cross+8,top)]:
            centers=[j*run/bays for j in range(bays+1)]
            if door:
                centers=[0,run/5,half-123.5,half+123.5,run*.8,run]
            for j,center in enumerate(centers):
                segment(max(0,center-3.5),min(run,center+3.5),718,750,z1,z2,0,7)
                if j+1<len(centers) and not (door and z1==foot and j==2):
                    segment(center+3.5,centers[j+1]-3.5,740,742,z1,z2,1)
    elif kind=="belt":
        for radius,z1,z2 in [(747,0,5),(750,5,13),(743,13,16),(748,16,46),(743,46,50),
                             (750,50,55),(747,55,60)]:
            wrap(710,radius,z1,z2)
    else:
        for radius,z1,z2 in [(745,0,10),(742,10,13),(750,13,27),(747,27,32)]:
            wrap(710,radius,z1,z2)
    return vertices,faces,uvs,slots,smooth,seam

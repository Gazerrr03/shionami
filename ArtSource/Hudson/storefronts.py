"""Hudson · 首层店面及入口母件。尺寸均为完成面厘米，门洞预留到最终扣条内缘。

参考图二的旧城区铸铁店面。近距样段由一组可通行双扇门和一段书店橱窗组成。
基础网格 400 × 360，门和书架向建筑内侧延伸，几何采用连续轮廓与断面扫掠。
"""
from math import sin, cos, pi, sqrt
from hudson import Part, sides


def mould(p, mat, x, X, z, yz, bevel=.10):
    """通长压顶、承托或雨水断口。局部截面沿 X 拉伸。"""
    p.extrude(mat, [(y, z+h) for y, h in yz], x, X, bevel, 'X')


def loop_form(p, mat, rings, wrap=False, smooth=False):
    """同序断面的封闭形体。wrap 用于内外一体、不留斜接缝的框料。"""
    n = len(rings[0])
    faces = sides(n, len(rings))
    if wrap:
        faces = faces[1:-1]
        off = (len(rings)-1)*n
        faces += [(off+i, off+(i+1) % n, (i+1) % n, i) for i in range(n)]
    p.mesh(mat, [v for ring in rings for v in ring], faces, 0, smooth)


def frame(p, mat, x, X, z, Z, y, w, d, rebate=1.4, simple=False):
    """榫接整框。内档有压玻、胶缝唇，外档有鸠尾和转角高光。"""
    assert 2*w < min(X-x, Z-z)
    profile = [(0, -rebate), (0, .56), (.12, .87), (.32, 1), (.53, 1),
               (.66, .77), (.72, .4), (.91, .4), (1, .19), (1, -rebate)]
    if simple:
        profile = [(0, -rebate), (0, .52), (.20, 1), (.80, 1), (1, .5), (1, -rebate)]
    rings = []
    for a,b in profile:
        t = w*a
        v = y - d*b if b > 0 else y-b
        rings.append([(x+t, v, z+t), (X-t, v, z+t), (X-t, v, Z-t), (x+t, v, Z-t)])
    loop_form(p, mat, rings, True)


def field(p, mat, x, X, z, Z, y, d=2.4):
    """沉板边缘四坡起线，绘出面板入框、出芯与再退的分层。"""
    w = min((X-x)*.13, (Z-z)*.13, 3.0)
    rings = []
    for k, a in ((0,-.35), (0,.23), (.22,.27), (.74,.94), (.90,1), (1,.90)):
        t = k*w
        v = y-d*a
        rings.append([(x+t,v,z+t), (X-t,v,z+t), (X-t,v,Z-t), (x+t,v,Z-t)])
    loop_form(p, mat, rings)


def plinth(p, mat, x, X, z, course, back=20):
    """有前缘和端部倒角的叠涩石、金属座脚。"""
    rings = []
    for h, y, a in course:
        c = min(1.05, (X-x-2*a)*.1)
        rings.append([(u,v,z+h) for u,v in (
            (x+a+c,y), (X-a-c,y), (X-a,y+c), (X-a,back),
            (x+a,back), (x+a,y+c))])
    loop_form(p, mat, rings)


def rosette(p, x, y, z, r, mat='bronze', n=8):
    """压铸八叶饰钉。径向折面和起伏叶脉随半径联动。"""
    rings = []
    for radius, depth, flute in ((.84,-.13,0), (.98,.08,.12), (.88,.20,.15),
                                  (.46,.30,.14), (.28,.33,0), (.23,.41,0), (.15,.53,0)):
        ring = []
        for i in range(n*2):
            a = i*pi/n
            u = r*(radius - (i%2)*flute)
            ring.append((x+u*cos(a), y-r*(depth-(i%2)*flute*.6), z+u*sin(a)))
        rings.append(ring)
    loop_form(p, mat, rings)


def stile(p, x, X, z, Z, y, rear, mat='black', rich=True):
    """竖梃的多道阶梯槽、退台和正面半圆珠。"""
    w = X-x
    pts = [(x,rear),(x,y+1.2),(x+.06*w,y+.5),(x+.2*w,y+.5),
           (x+.24*w,y),(X-.24*w,y),(X-.2*w,y+.5),(X-.06*w,y+.5),
           (X,y+1.2),(X,rear)]
    p.extrude(mat, pts, z, Z, .08, 'Z')
    if rich:
        p.extrude('bronze', [(x+(X-x)*u,y-v) for u,v in
                  ((.39,-.2),(.39,.15),(.44,.48),(.56,.48),(.61,.15),(.61,-.2))],
                  z+.5, Z-.5, 0, 'Z')


def sash(p,x,X,z,Z,y=3,div=1,mat='black',w=5):
    """完整的玻璃槽和压边。玻璃内收进卡口，前表面没有叠片。"""
    frame(p,mat,x,X,z,Z,y,w,3.15,8.0)
    frame(p,'bronze',x+w-.4,X-w+.4,z+w-.4,Z-w+.4,y+1,1.35,1.16,2.05,True)
    p.box('glass',(x+w-.65,y+3,z+w-.65),(X-w+.65,y+3.84,Z-w+.65),0)
    for i in range(1,div):
        a = x+w+(X-x-2*w)*i/div
        stile(p,a-1.85,a+1.85,z+w-.32,Z-w+.32,y+.15,y+3.2,mat)


def strap(p,mat,path,w,d,axis='X',loop=False):
    """实体带钢的斜接扫掠，沿轴向取宽，转弯时沿连续中线偏置。"""
    rings=[]
    def tangent(a,b):
        u=b[0]-a[0]
        v=b[1]-a[1]
        l=sqrt(u*u+v*v)
        return -v/l,u/l
    axis='XYZ'.index(axis)
    coords=[point[:axis]+point[axis+1:] for point in path]
    for i,point in enumerate(path):
        v=coords[i]
        a=tangent(coords[i-1],v) if i or loop else tangent(v,coords[1])
        b=tangent(v,coords[(i+1)%len(path)]) if i+1<len(path) or loop else a
        den=1+a[0]*b[0]+a[1]*b[1]
        normal=((a[0]+b[0])/den,(a[1]+b[1])/den)
        ring=[]
        k=min(w,d)*.12
        for x,y in ((-w*.5+k,-d*.5),(w*.5-k,-d*.5),(w*.5,-d*.5+k),(w*.5,d*.5-k),
                    (w*.5-k,d*.5),(-w*.5+k,d*.5),(-w*.5,d*.5-k),(-w*.5,-d*.5+k)):
            out=[v[j]+normal[j]*y for j in (0,1)]
            out.insert(axis,point[axis]+x)
            ring.append(tuple(out))
        rings.append(ring)
    loop_form(p,mat,rings,wrap=loop)


def ellipse(p,mat,x,y,z,rx,rz,w,d,axis='Y',n=24):
    """弯制嵌线。"""
    path=[]
    for i in range(n):
        t=2*pi*i/n
        h=rx*cos(t)
        path.append((x+h,y,z+rz*sin(t)) if axis=='Y' else (x,y+h,z+rz*sin(t)))
    strap(p,mat,path,w,d,axis,True)



def letters(p,label,mat,center,y,z,h):
    """以压铸衬线字为基准绘制，店名和橱窗字均保留内轮廓与字脚。"""
    scale=h/10
    widths={'A':9,'R':8.2,'C':8.25,'&':9,'Q':9,'U':8.8,'I':4,'L':7.4,' ':4,
            'B':7.9,'O':8.9,'K':8.9,'S':7.8}
    def stroke(path,w=.85):
        nonlocal layer
        layer+=.009
        strap(p,mat,[(x+u*scale,y-layer,z+v*scale) for u,v in path],scale*.31,scale*w,'Y')
    def serif(a,b,v):
        stroke([(a,v),(b,v)],.35)
    def stem():
        stroke([(1.3,.21),(1.3,9.79)],1.06)
        serif(0,2.6,.18)
        serif(0,2.6,9.82)
    def arc(cx,cz,rx,rz,lo,hi,count):
        return [(cx+rx*cos(t),cz+rz*sin(t))
                for t in (pi*(lo+(hi-lo)*i/count) for i in range(count+1))]
    track=1.6
    x=center-.5*scale*(sum(widths[k] for k in label)+track*(len(label)-1))
    for k in label:
        layer=.0
        if k in ('O','Q'):
            ellipse(p,mat,x+4.45*scale,y,z+5*scale,3.94*scale,4.79*scale,.31*scale,.91*scale)
            if k=='Q':
                stroke([(4,1.02),(5.45,.74),(7,-.53),(8.16,-1.21),(9.44,-1.44)],.66)
        if k in ('B','R'):
            stem()
            for j in ((0,1) if k=='B' else (1,)):
                c=2.62+4.78*j
                stroke([(1.3,c-2.39)]+arc(4.21,c,2.98-.21*j,2.39,-.5,.5,10)+[(1.3,c+2.39)],.69)
            if k=='R':
                stroke([(3.63,5.06),(7.10,.25),(8.09,.13)],.86)
        if k=='K':
            stem()
            stroke([(1.3,4.21),(7.03,9.78)],.57)
            stroke([(3.12,5.88),(7.35,.23)],1.04)
            serif(5.45,8.5,.18)
            serif(5.5,8.5,9.82)
        if k=='S':
            stroke([(7.04,7.32),(6.67,8.74),(5.66,9.55),(4.16,9.81),(2.67,9.57),
                    (1.46,8.94),(1.02,7.88),(1.13,6.94),(1.81,6.2),(2.94,5.63),
                    (5,4.7),(6.27,4.04),(7.04,3.23),(7.32,2.28),(6.97,1.37),
                    (6.24,.59),(4.94,.14),(3.21,.15),(1.68,.78),(.99,1.69),(.61,3.13)],.83)
        if k=='C':
            stroke(arc(4.61,5,3.88,4.77,.214,1.786,19),.79)
            stroke([(7.66,9.81),(7.66,7.26)],.43)
        if k=='A':
            stroke([(.69,.21),(4.38,9.79)],.54)
            stroke([(4.13,9.82),(7.98,.21)],1.02)
            stroke([(2.04,3.66),(6.34,3.66)],.51)
            serif(-.39,1.83,.18)
            serif(6.3,9.02,.18)
        if k=='&':
            stroke([(9.03,.18),(7.48,.21),(5.66,1.65),(3.26,4.67),(1.61,7.26),
                    (1.6,8.71),(2.19,9.51),(3.15,9.84),(4.21,9.76),(4.97,9.09),
                    (5.11,8.09),(4.66,7.2),(3.61,6.35),(1.6,5),(.67,3.76),(.46,2.54),
                    (.93,1.21),(2.21,.46),(3.78,.32),(5.52,1.1),(6.71,2.68),(7.99,5.25)],.76)
            serif(6.98,9.1,5.35)
        if k=='U':
            stroke([(1.19,9.76),(1.19,3.51)],1.06)
            stroke(arc(4.44,3.51,3.25,3.2,1,2,12)+[(7.69,9.76)],.68)
            for u in (1.19,7.69):
                serif(u-1.18,u+1.18,9.82)
        if k=='I':
            stroke([(2,.19),(2,9.81)],1)
            serif(.4,3.6,.18)
            serif(.4,3.6,9.82)
        if k=='L':
            stem()
            stroke([(1,.33),(6.39,.33),(7.04,2.06)],.54)
        x+=scale*(widths[k]+track)


def acanthus(p,cx,cy,z,angle,r,h,breadth,mat='iron'):
    """莨苕叶，茎弯入卷尖，叶缘分裂、中心折脊及回卷的背面由同一曲面构成。"""
    u,v=cos(angle),sin(angle)
    profile=((0,.4,.9),(.19,.72,1.29),(.29,.99,1.52),(.34,.63,1.66),
             (.49,1.12,1.82),(.54,.75,1.96),(.69,.97,2.26),(.72,.54,2.34),
             (.84,.79,2.73),(.96,.49,3.56),(1,.36,4.44),(.94,.25,5.08),(.87,.1,5.28))
    rings=[]
    for i,(t,w,bend) in enumerate(profile):
        # 分段调整叶背厚度方向，末端折返时将法面转至下方。
        a=max(0,(i-8))*pi/4
        ring=[]
        for lateral,camber in ((-1,0),(-.76,.44),(-.28,.39),(0,1),
                               (.28,.39),(.76,.44),(1,0),(0,-.27)):
            protrusion=(camber-.15)*min(1.12,breadth*.19)*w
            rad=r+.65*(bend-1)+protrusion*cos(a)
            q=lateral*breadth*.5*w
            ring.append((cx+rad*u-q*v,cy+rad*v+q*u,z+t*h-protrusion*sin(a)))
        rings.append(ring)
    loop_form(p,mat,rings)


def volute(p,x,y,z,sign,r=3.3,mat='iron'):
    """檐口卷涡采用变半径锻带，嵌铆花心。"""
    path=[(x-sign*r*1.05,y,z-1.6*r),(x-sign*.96*r,y,z-.6*r)]
    for i in range(26):
        a=pi*i/15
        radius=r*(1-i*.031)
        path.append((x-sign*radius*cos(a),y,z+radius*sin(a)))
    strap(p,mat,path,2.1,1.05,'Y')
    p.rod('bronze',(x,y-1.43,z),(x,y+1.83,z),.68,10,.04)


def bolt(p,x,y,z,r=.62,mat='bronze'):
    """斜槽平头钉，六边法兰与凸肩。"""
    p.rod(mat,(x,y+.09,z),(x,y-.30,z),r,8,0)
    p.rod(mat,(x,y-.27,z),(x,y-.48,z),r*.75,6,0)


def shaft(p,c,y,z,top,r,flutes):
    """分度切槽投影及上下圆止口。端部收缩处的凹槽平滑变浅。"""
    rings=[]
    for h,taper,cut in ((z,1.03,0),(z+2,1,0),(z+3,1,.77),(z+4.8,1,1),
                         (top-4.8,.918,1),(top-3,.918,.77),(top-2,.918,0),(top,.96,0)):
        ring=[]
        for i in range(4*flutes):
            a=i*pi/(flutes*2)
            d=r*(taper-cut*(0,.048,.078,.048)[i%4])
            ring.append((c+d*cos(a),y+d*sin(a),h))
        rings.append(ring)
    loop_form(p,'black',rings)


def end_pier(p,x):
    """边柱石础、凹槽柱心、铸花和榫接端缝。单件宽18，拼合即为双联柱。"""
    X=x+18
    plinth(p,'limestone',x,X,0,[(0,-14,0),(3.3,-14,0),(4.2,-13.3,.2),
           (24,-13.3,.2),(24.8,-12.3,.7),(25,-11.9,.9)])
    plinth(p,'black',x,X,25,[(0,-12.1,.3),(1.4,-12.1,.3),(1.9,-11.7,.5),(2.2,-10,.7),
           (3.9,-9.6,.85),(24,-9.6,.85),(25,-10.8,.5),(26.7,-11,.3),(27.1,-10,.75),
           (28.1,-10,.75),(29.4,-11.7,.2),(30.6,-11.7,.2),(32.6,-9.6,.9),
           (33.2,-8.5,1),(198,-8.5,1),(201,-9,1),(204,-10.5,.8),(207,-10.5,.8),
           (208,-9.2,.9),(210,-9.2,.9),(215,-11,.35),(219,-11,.35),(220,-9.8,.6),
           (222,-9.8,.6),(224,-13,.1),(225,-14,0),(226,-14,0),(227,-12,.4),
           (248,-11,.55),(250,-13,.35),(251,-14.2,.3),(252,-16,0),(256,-16,0),
           (257,-15,.25),(259,-15,.25),(260,-17,0),(262,-17,0)])
    frame(p,'iron',x+2,X-2,30,47,-9.6,1.72,1.07,.38,True)
    field(p,'black',x+3.77,X-3.77,31.78,45.2,-9.61,.8)
    # 窄凹槽在脚线处弧收口，压线与槽芯的投影分开。
    frame(p,'black',x+2,X-2,61,220,-8.5,1.63,1.5,.6)
    for dx in (5.25,9,12.75):
        xx=x+dx
        path=[(xx+1.11*cos(i*pi/8),-9.12,216+1.11*sin(i*pi/8)) for i in range(9)]
        path+=[(xx+1.11*cos(i*pi/8),-9.12,65+1.11*sin(i*pi/8)) for i in range(8,17)]
        strap(p,'iron',path,1.31,.62,'Y',True)
    for i in range(3):
        acanthus(p,x+4+i*5,-9.4,252,-pi*.5,1.8,16.2,4.72)
    for i in range(2):
        acanthus(p,x+6.6+i*4.8,-10.8,251.7,-pi*.5,1.7,10.5,4.46,'black')
    for s in (-1,1):
        volute(p,x+9+s*4.56,-13.66,271,s,3.17)
    rosette(p,x+9,-11.34,270,3.16,'black',7)
    for z in (40,243):
        for dx in (2.45,15.55):
            bolt(p,x+dx,-10.58 if z<200 else -11,z,.49,'iron')


def cast_post(p,c,door=False):
    """窗柱与门柱共用铸件节点，门柱从石础做起，窗柱落在柜台上。"""
    half=11 if door else 7.5
    r=6.22 if door else 4.75
    y=-6.4
    z=27 if door else 55
    if door:
        plinth(p,'limestone',c-half,c+half,0,[(0,-15.1,0),(1.8,-15.1,0),(2.3,-14.7,.2),
                                               (25.9,-14.7,.2),(27,-13.8,.65)])
        stile(p,c-half,c+half,27,250,-1.1,20,'black',False)
    else:
        stile(p,c-4,c+4,55,242,-2.1,14,'black',False)
    top=250 if door else 239
    plinth(p,'black',c-half,c+half,z,
            [(0,y-half*.91,.3),(1.9,y-half*.91,.3),(2.7,y-half*.86,.7),
             (6,y-half*.86,.7),(7,y-half*.75,1.8)],7)
    p.lathe('black',c,y,[(r*1.22,z+7),(r*1.24,z+8),(r*1.43,z+9),(r*1.43,z+10),
             (r*1.32,z+11),(r*1.03,z+12.7),(r*1.01,z+14.5),(r*1.17,z+15.4),
             (r*1.22,z+16.3),(r*1.14,z+17.2),(r,z+17.62),(r,z+18.4)],16)
    shaft(p,c,y,z+18,top-27,r,12)
    p.lathe('iron',c,y,[(r*.96,top-28),(r*1.03,top-27),(r*1.11,top-26),(r*1.11,top-25.4),
             (r,top-24),(r,top-22),(r*1.12,top-21),(r*1.12,top-18.8),
             (r*1.03,top-18.1),(r*1.08,top-13),(r*1.21,top-9),
             (r*1.38,top-7),(r*1.39,top-5),(r*1.22,top-4)],16)
    for i in range(5):
        a=-pi/2+(i-2)*pi/5
        acanthus(p,c,y,top-18.6,a,r*1.06,12.7,4.2)
    for i in range(4):
        a=-pi/2+(i-1.5)*pi/5
        acanthus(p,c,y,top-19,a,r*1.16,8.5,4,'black')
    plinth(p,'black',c-half,c+half,top-5,[(0,y-r*1.39,1.58),(1,y-r*1.43,1.1),
           (1.5,y-r*1.6,.4),(2.7,y-r*1.6,.4),(3.2,y-r*1.49,.5),
           (4,y-r*1.69,0),(5,y-r*1.69,0)],20 if door else 14)
    for level in (z+12.9,top-24.1):
        p.lathe('bronze',c,y,[(r*1.016,level),(r*1.052,level+.22),
                               (r*1.056,level+.52),(r*1.015,level+.75)],16)


def head(p,name):
    """檐冠、雨披回钩、逐段留缝的檐下齿板与铸铜字牌。"""
    for x in (0,382):
        end_pier(p,x)
    mould(p,'black',0,400,287,[(20,0),(-16,0),(-17,1),(-17,3),(-12,4),(-10.68,6),
        (-10,8),(-8,9),(-8,11),(-5,12),(-5,50),(-9,51),(-9,53),(-11,53.5),
        (-11,55),(-13,55.5),(-13,56.8),(-10.5,58),(-11,59),(-14,61),(-20,62),
        (-25,63),(-25,66),(-22.5,67),(-22.5,69),(-25,70),(-25,71),(20,71)],.10)
    mould(p,'iron',0,400,358,[(20,0),(-24,0),(-25,-1),(-26,-3),(-27,-3),(-27,.55),(-25,2),(20,2)],.12)
    mould(p,'bronze',0,400,296,[(-7.9,-.12),(-10,-.12),(-10.25,.52),(-10.1,.89),(-7.9,1.1)],.06)
    frame(p,'iron',26,374,299,337,-5,2.9,1.56,.16)
    frame(p,'black',31,369,303,333,-5,.72,.68,.28,True)
    for x in (19,381):
        # 承挑短牛腿，铸铁基座与卷叶同一轴线。
        p.extrude('black',[(-5,300),(-11,300),(-12,302),(-12,306),(-10,307),(-10,310),
                      (-12,313),(-15,316),(-16,320),(-18,330),(-23,337),(-24,345),
                      (-22,349),(-5,350)],x-6.3,x+6.3,.22,'X')
        for i in (-1,1):
            strap(p,'iron',[(x+4.14*i,y,z) for y,z in ((-12,304),(-11,310),(-14.9,316),
                  (-16,320),(-18.2,330),(-23,337),(-24,341))],1.51,1.2)
        rosette(p,x,-23.5,341,4.31,'iron')
        for i in (-1,1):
            acanthus(p,x+i*2.84,-7.6,311,-pi/2,5.96,13.11,4.94)
    for i in range(27):
        x=31+i*13
        mould(p,'iron',x-3.85,x+3.85,344,[(-10,0),(-14,0),(-16.6,1.2),
            (-17,3.12),(-17.6,4),(-17.6,5.4),(-10,5.4)],.08)
    if name:
        letters(p,name,'bronze',200,-5.25,309,18.6)
        for x in (63,337):
            rosette(p,x,-5.11,318,4.27,'iron')
            for a,b in ((x-23,x-7),(x+7,x+23)):
                p.rod('bronze',(a,-5.23,318),(b,-5.23,318),.33,8,0)


def riser(p,x,X,n):
    """石座、包板、起坡裙腰、铸铜挡水。框内芯在槽口内回退。"""
    plinth(p,'limestone',x,X,0,[(0,-7.5,0),(2.8,-7.5,0),(3.32,-7.2,0),
                                 (11.12,-7.2,0),(12,-6.1,.1)])
    mould(p,'black',x,X,12,[(20,0),(-6,0),(-6,2),(-5,2.7),(-4,4),(-3,4.3),
          (-3,34),(-4.5,35),(-5,36.3),(-7,37),(-8.1,38),(-8.1,41),(-6,42),(20,42)],.1)
    mould(p,'iron',x,X,54,[(20,-.33),(-6.4,-.33),(-8.7,-1.5),(-9.4,-1.5),
               (-9.4,-.5),(-8.2,.5),(2,1),(20,1)],.09)
    pitch=(X-x)/n
    for i in range(n):
        a=x+pitch*i+2.18
        b=a+pitch-4.36
        frame(p,'black',a,b,17.85,44.8,-3,3.29,2.99,.63)
        field(p,'iron',a+3.3,b-3.3,21.17,41.46,-3,1.11)
        if i:
            stile(p,a-3.44,a-.95,17.16,45.23,-4.22,-2.68,'black',False)


def lattice(p,x,X,z,n):
    """可见实厚的高窗、实木竖档及压铜斜格。"""
    sash(p,x,X,z,287,3,n,'black',3.82)
    width=(X-x-7.64)/n
    for i in range(n):
        a=x+3.82+i*width
        center=a+width*.5
        mid=(z+287)*.5
        pts=[(a+.9,4.01,mid),(center,4.01,z+4.36),
             (a+width-.9,4.01,mid),(center,4.01,282.6)]
        strap(p,'bronze',pts,.96,.78,'Y',True)
        if i:
            bolt(p,a,2.74,mid,.84)


def lintel(p,x,X,z):
    mould(p,'black',x,X,z,[(20,0),(-7,0),(-8,.9),(-8,2.3),
          (-5.6,3.1),(-5.6,4.4),(-3,5.3),(-3,7),(20,7)],.09)
    mould(p,'bronze',x+.55,X-.55,z+2,[(-6,-.31),(-8.15,-.1),(-8.34,.3),(-8.18,.7),(-6,.7)],.04)


def hanging_lamp(p,x,y,drop,top=271):
    """升降吊灯。天花盖、可调杆、旋压黄铜反光罩和乳白玻璃球。"""
    z=top-drop
    p.lathe('bronze',x,y,[(1.33,z+4),(1.57,z+6),(.57,z+7),(.57,top-7),
             (.96,top-6),(1.69,top-5),(2.29,top-3),(5.73,top-1.5),(5.73,top+.3)],12)
    p.lathe('iron',x,y,[(2.3,z+2),(2.6,z+3),(2.6,z+4),(1.4,z+4.7),(1.4,z+8),
                           (1.85,z+8.5),(1.85,z+9.6),(1.03,z+10.34)],12)
    p.lathe('bronze',x,y,[(13.94,z-8.56),(14.62,z-8.35),(14.97,z-7.8),(14.68,z-7.19),
          (13.4,z-7.06),(11.28,z-5.66),(8.96,z-3.39),(7.61,z-1.45),(6.63,z+.22),
          (4.62,z+1.82),(3.35,z+2.44),(2.79,z+2.57)],18)
    p.lathe('glow',x,y,[(0,z-19.94),(2.52,z-19.56),(4.91,z-18.47),(6.76,z-16.82),
          (8.14,z-14.73),(8.85,z-12.49),(8.95,z-11.06),(8.73,z-9.62),(8.23,z-8.36)],24)


def casing(p,x,X,bottom,deep=115):
    """独立柜体的内衬用半墙高模板分隔，与店面玻璃留出完整陈列空间。"""
    p.box('shadow',(x,deep-2,bottom),(X,deep,287),0)
    p.box('wood',(x,9,271),(X,deep-2,287),.12)
    p.box('wood',(x,10,bottom),(X,deep-2,bottom+4),.13)
    for a in (x,X-2.5):
        p.box('wood',(a,10,bottom+4),(a+2.5,deep-2,271),.07)
        for y in (18,deep-26):
            p.extrude('iron',[(a,y),(a+3,y),(a+3.4,y+2),(a+2.9,y+6),(a,y+6)],
                      bottom+4,271,.11,'Z')
    mould(p,'wood',x+2.5,X-2.5,257,[(deep-2,0),(deep-12,0),(deep-17,2),
                (deep-21,9),(deep-24,11),(deep-24,14),(deep-2,14)],.07)


BINDINGS=('black','wood','red','iron','green','wood','fabric','black','green','fabric','iron','wood','yellow','fabric','wood','black','green','fabric','wood')


def row(p,x,X,z,y,n,seed):
    """手工精装书。书背弧、起筋、烫金书签或色块随机选用，书架本身跨过分隔格。"""
    widths=[3.5+((i*17+seed*7)%12)*.43 for i in range(n)]
    scale=(X-x)/sum(widths)
    for i,w in enumerate(widths):
        d=(i*11+seed*17)%17 if seed%3 else (i+seed)%3+6
        u=x+.09
        x+=w*scale
        v=x-.09
        t=(v-u)
        back=y+(i*43+seed*7)%5
        h=z+21+.74*d
        profile=[(u,y+28),(u,back+.75),(u+t*.12,back+.32),(u+t*.49,back),
                 (v-t*.12,back+.32),(v,back+.75),(v,y+28)]
        p.extrude(BINDINGS[(i*17+seed*7)%len(BINDINGS)],profile,z,h,0,'Z')
        if (i+seed)%3:
            for l in (h-3.65,h-9.4):
                p.extrude('bronze',[(u+.18,back+.74),(u+.28,back+.15),(u+t*.49,back-.16),
                      (v-.28,back+.15),(v-.18,back+.74)],l,l+.42,0,'Z')
        if (i*7+seed)%4==1:
            # 烫金的压印书签沿脊面弧度作轻微凸起。
            p.extrude('iron' if d%2 else 'wood',
                      [(u+t*.09,back+.57),(u+t*.13,back+.21),(u+t*.48,back-.19),
                       (v-.15*t,back+.21),(v-.1*t,back+.57)],h-8.66,h-4.24,0,'Z')
            for j in range(2):
                r=t*(.27-.07*j)
                p.box('bronze',((u+v)*.5-r,back-.26,h-6.08-j*.91),
                       ((u+v)*.5+r,back+.11,h-5.75-j*.91),0)
        if (d+seed)%5==1:
            p.extrude('limestone',[(u+t*.22,back+.49),(u+t*.2,back-.08),
                      (v-t*.2,back-.08),(v-t*.22,back+.49)],z+2,z+4.15,0,'Z')


def stack(p,x,y,z,n,seed):
    """横置的一摞。封面、封底与书脊为连续 U 形皮壳，书页芯嵌入壳内。"""
    for i in range(n):
        a=x-14.5+sin(i*3+seed)*1.6
        b=x+14.5+cos(i*2+seed)*1.38
        v=y+sin(i*7+seed)*1.62
        H=4.12+((i+seed*3)%4)*.91
        p.extrude(BINDINGS[(i*5+seed)%len(BINDINGS)],
                 [(a,z),(b-.4,z),(b,z+.5),(b+.31,z+H*.43),(b,z+H-.4),(b-.4,z+H),
                  (a,z+H),(a,z+H-.36),(b-.72,z+H-.36),(b-.72,z+.36),(a,z+.36)],
                 v,v+21,0)
        p.box('limestone',(a+.39,v+.58,z+.35),(b-.68,v+20.42,z+H-.35),0)
        z+=H+.03
    return z


def folio(p,c,y,z,h,j):
    """斜置展示本。用相同坡度放样封壳、页芯和烫金图框。"""
    w=h*.356
    x,X=c-w,c+w
    def slope(mat,x,X,z,Z,v,V):
        loop_form(p,mat,[[(u,y+b+off*.19,z0+off)
                for u,b in ((x,v),(X,v),(X,V),(x,V))] for off in (z,Z)])
    z0=z
    m=BINDINGS[j%len(BINDINGS)]
    slope('limestone',x+.4,X-.4,.44,h-.5,.63,4.4)
    slope(m,x,X,0,h,0,.65)
    slope(m,x,X,0,h,4.32,4.9)
    slope(m,x-.29,x+.63,0,h,.36,4.58)
    for a,b in ((x+1.36,x+1.67),(X-1.67,X-1.36)):
        slope('bronze',a,b,1.45,h-1.45,-.15,.12)
    for t in (1.45,h-1.76):
        slope('bronze',x+1.42,X-1.42,t,t+.31,-.18,.12)
    for i,t in enumerate((h*.72,h*.64,h*.23)):
        d=w*(.59,.43,.31)[i]
        slope('bronze',c-d,c+d,t,t+.67-i*.12,-.12,.12)
    slope('wood',x+2,X-2,0,h*.43,4.84,10.44)


def rack(p,x,X,y,z,count,rows,seed):
    """真实进深层板。书背错落、横向合订本分组和正面陈列相间。"""
    pitch=(X-x-3)/count
    H=z+rows*40
    for k in range(count+1):
        a=x+k*pitch
        stile(p,a,a+3,z,H,y-1.42,y+34.2,'wood',False)
    for j in range(rows+1):
        base=z+40*j
        mould(p,'wood',x,X,base,[(y+33,-.2),(y-.4,-.2),(y-1.92,.52),
              (y-2.18,1.66),(y-1.38,2.94),(y+33,2.94)],.08)
        if j:
            p.box('glow',(x+1,y+.58,base-.63),(X-1,y+1.78,base-.11),0)
        if j==rows:
            continue
        for i in range(count):
            a=x+pitch*i+3.59
            b=a+pitch-4.21
            k=seed+7*i+j*13
            if k%5==2 and b-a>53:
                stack(p,a+17,y+4,base+3,4,k)
                a+=34
            if k%7==1 and b-a>54:
                folio(p,b-13,y+2,base+3,29,k)
                b-=27
            row(p,a,b,base+3,y+4,max(3,int((b-a)/5.9)),k)
    mould(p,'wood',x-.62,X+.62,H+3,[(y+34,0),(y-2,0),(y-3,1),(y-3,3),
            (y-1.3,4),(y-3,6),(y-5,7),(y-5,8),(y+34,8)],.09)



def atlas(p,x,y,z):
    """展示用摊开的图册。两翼书页随书脊拱起，书托前钩承重。"""
    for s in (-1,1):
        strap(p,'bronze',[(x+8*s,y+b,z+a) for b,a in
                  ((21,0),(19,0),(11,14),(5,0),(0,0),(-1.2,1.3),(-1.2,3.5))],1.54,.87)
        def wing(mat,curve,l,h):
            rings=[]
            for a,b,t in curve:
                rings.append([(x+s*a,y+b+d*.36+offset,z+d) for d,offset in
                        ((l,0),(h,0),(h,t),(l,t))])
            loop_form(p,mat,rings)
        wing('fabric',[(.04,3.25,1.1),(1,3.63,1.12),(17,1.37,.81)],.35,22.25)
        wing('limestone',[(.07,2.8,1.2),(1.2,1.21,2.68),(4,.32,3.42),
               (7,.1,3.12),(11,.29,2.31),(16.63,.101,1.47)],.85,21.6)
        # 压印标题、页边与分栏。
        wing('wood',[(4,.241,.12),(7,.035,.12),(11,.21,.12),(13,.1,.12)],17.58,18.08)
        for i in range(8):
            off=15.62-1.41*i
            end=13.8 if i%4!=3 else 10
            wing('fabric',[(3.81,.25,.13),(7,.016,.13),(end,.161,.14)],off,off+.149)


def make_leaf():
    """铰轴位于局部原点。双面压条、实厚玻璃、背面锁板和带弯管的铜拉手。"""
    d=Part('retail_door_leaf','店门活动扇','retail',93.76,'leaf',249.4)
    frame(d,'black',.14,89.8,.62,249.4,-2.42,9.46,.75,5.71)
    frame(d,'wood',9.31,80.57,60,240.1,-1.13,4.55,2.07,4.12)
    frame(d,'bronze',13.47,76.41,64.21,235.83,-.48,1.14,1.36,1.1,True)
    d.box('glass',(13.11,.42,64.15),(76.61,1.12,236),0)
    d.box('black',(9.4,-2.04,9.75),(80.45,2.84,60.18),.12)
    frame(d,'iron',12,78,13.03,55,-2.08,3.76,1.69,.5)
    field(d,'black',15.78,74.22,16.81,51.22,-2.11,1.37)
    field(d,'bronze',1.22,88.62,1.44,9.41,-3.11,.44)
    for x in (3.08,31.4,58.44,86.73):
        bolt(d,x,-3.59,5.37,.57,'iron')
    for s in (-1,1):
        x=84.23
        y=-3.07*s
        d.extrude('bronze',[(x-2.98,90),(x,87.68),(x+2.98,90),(x+2.98,135),
                    (x,137.32),(x-2.98,135)],y+s*.5,y-s*.43,.13)
        for z in (94,131):
            d.rod('bronze',(x,y,z),(x,y-3.21*s,z),2.11,12,.1)
        strap(d,'bronze',[(x,y+s*v,z) for v,z in ((-3,94),(-4.63,94.08),(-5.93,94.91),
               (-6.58,96.18),(-6.71,98),(-6.71,127),(-6.58,128.8),
               (-5.93,130.19),(-4.63,131),(-3,131))],2.5,2.5)
        d.rod('black',(x,y-.4*s,108),(x,y-.63*s,108),.89,10,0)
    d.shells=[(m,[(x*94/90,y,z) for x,y,z in vs],fs,b,s) for m,vs,fs,b,s in d.shells]
    return d


def fit_pair(p,swing):
    """装配角从闭门时的 0° 增加至 108°。插销与铰链可独立调用。"""
    d=make_leaf()
    a=swing*pi/180
    for c,s in ((106,1),(294,-1)):
        for z in (25,125,224):
            p.lathe('bronze',c,22,[(.75,z),(1.11,z+.43),(1.11,z+2.22),(.94,z+2.5),
                  (.94,z+7.5),(1.11,z+7.78),(1.11,z+10),(.75,z+10.4)],10)
            p.box('iron',(c-1.42,19.88,z+.71),(c+1.42,21.89,z+9.49),.12)
        for mat,vs,fs,b,soft in d.shells:
            p.mesh(mat,[(c+s*(x*cos(a)-y*sin(a)),22+x*sin(a)+y*cos(a),z)
                       for x,y,z in vs],fs,b,soft)


def shop_portal(name='ARC & QUILL',swing=108):
    """开间 400，净空 180 × 250，门楣字标及门扇均可取消。"""
    p=Part('shop_portal','书店内开双扇门与双侧弧背书橱','retail',400,opening=[110,290,250])
    head(p,name)
    for i in range(2):
        x,X,c=(18,88,99) if not i else (312,382,301)
        cast_post(p,c,True)
        riser(p,x,X,1)
        sash(p,x,X,55,250,2.1)
        # 门侧展示柜为窄柜，柜背退至门扇摆动区外。
        a,b=(x,71.5) if not i else (328.5,X)
        casing(p,a,b,55,85)
        # 侧橱窗后收角斜柜，闭合退让的门扇扫掠空隙。
        skirt=[(71.4,10),(87.95,10),(87.95,12.3),(71.4,39)]
        p.extrude('wood',[(400-u if i else u,v) for u,v in skirt],55,250,.09,'Z')
        hanging_lamp(p,(a+b)*.5,31,58+6*i)
        rack(p,a+3,b-3,48,59,1,3,17+i*11)
        folio(p,(a+b)*.5,19,59,32,6+i)
    for a,b,n in ((18,88,2),(88,312,6),(312,382,2)):
        lintel(p,a,b,250)
        lattice(p,a,b,257,n)
    # 石门内侧格顶保留独立安装面。
    mould(p,'wood',88,312,250,[(20,0),(117,0),(120,3),(120,20),(20,20)],.1)
    for a in (89,200):
        p.box('black',(a,22,250),(a+4.16,116,251.1),.11)
    if swing is not None:
        fit_pair(p,swing)
    return p


def shop_books(variant=0,lettering=True):
    p=Part('shop_books','弧背精装书与旋压灯橱窗','retail',400)
    head(p,None)
    riser(p,18,382,5)
    casing(p,18,382,55)
    for c in (95,305):
        cast_post(p,c)
    for a,b,n in ((18,95,2),(95,305,5),(305,382,2)):
        sash(p,a,b,55,239,2.1)
        lintel(p,a,b,239)
        lattice(p,a,b,246,n)
    if lettering:
        letters(p,'BOOKS','iron',200.53,4.84,150.49,18)
        letters(p,'BOOKS','bronze',200,4.44,151,18)
    q=variant%3
    rack(p,21,379,78,59,5,4,6+11*q)
    for i,x in enumerate((54,136,206,278,345)):
        hanging_lamp(p,x+sin(i*3+q)*6,37+cos(i*3+q)*7,65+(i*7+q*4)%16)
    for i in range(8):
        x=45+i*44+sin(i*11+q)*4.31
        y=21+(i+q)%3*5
        if i==3+q:
            atlas(p,x,y+1,59)
        elif (i+q)%3:
            h=stack(p,x,y,59,1+(i+q)%2,7+i+q)
            folio(p,x,y+1,h,24+(i*3+q)%8,i+q+3)
        else:
            stack(p,x,y,59,4+(i+q)%2,i+q)
    return p


def build():
    yield shop_portal()
    yield shop_books()


"""哈德逊上层立面。墙芯用带洞口的连续拓扑，线脚、拱券、铁窗和雕饰沿实尺寸截面成型。"""
from math import asin, atan2, cos, pi, sin, sqrt, hypot
from hudson import Part, sides

RES = 'residential'
CIV = 'office'


def surface(p, mat, rings, closed=False, bevel=0, smooth=False):
    """沿线放样封闭剖面。closed 表示首尾也对接。"""
    m, n = len(rings), len(rings[0])
    assert m > 1 and n >= 3 and all(len(r) == n for r in rings)
    faces = sides(n, m)
    if closed:
        last = (m - 1) * n
        faces = faces[1:-1] + [(last+i, last+(i+1)%n, (i+1)%n, i) for i in range(n)]
    p.mesh(mat, [v for r in rings for v in r], faces, bevel, smooth)


def rail(p, mat, x0, x1, z, profile, bevel=.12):
    """横向压条的剖面采用外挑、相对标高。"""
    p.extrude(mat, [(-a, z+b) for a, b in profile], x0, x1, bevel, 'X')


class Opening:
    """圆弧的拱高与净口宽度共同决定圆心，内外翻边保持同心。"""
    def __init__(self, x, width, sill, spring, rise=0, steps=20):
        self.x, self.r, self.sill, self.z = x, width*.5, sill, spring
        self.rise, self.n = rise, steps
        assert self.r >= rise and width > 0 and 0 <= sill < spring
        self.radius = (self.r**2 + rise**2) / (2*rise) if rise else 0
        self.cz = spring + rise - self.radius

    def top(self, d=0):
        if not self.rise:
            return [(self.x+self.r-d, self.z-d), (self.x-self.r+d, self.z-d)]
        R = self.radius-d
        a = asin(min(1, (self.r-d)/R))
        return [(self.x+R*sin(t), self.cz+R*cos(t)) for t in
                (a*(1-2*i/self.n) for i in range(self.n+1))]

    def loop(self, d=0):
        return [(self.x-self.r+d, self.sill+d), (self.x+self.r-d, self.sill+d)] + self.top(d)

    def ceiling(self, x, d=0):
        if not self.rise:
            return self.z-d
        return self.cz + sqrt(max(0, (self.radius-d)**2-(x-self.x)**2))

    def trim(self, p, mat, profile, bevel=0, head=False, portal=False):
        """d 沿窗洞向内，y 为立面绝对深度。"""
        contours = [self.top(d) if head else self.loop(d) for d, _ in profile]
        rings = [[(x, y, 0 if portal and i < 2 else z)
                  for (x, z), (_, y) in zip(pts, profile)]
                 for i, pts in enumerate(zip(*contours))]
        if portal:
            rings = rings[1:] + rings[:1]
        surface(p, mat, rings, closed=not (head or portal), bevel=bevel)


def masonry(p, mat, windows, y0=0, y1=20):
    """窗下墙、窗间墙和拱上填充共用顶点，沿边界生成洞侧与外周翻边。"""
    refs, vertices, faces, rim = {}, [], [], {}
    def index(x, z):
        point = (round(x, 6), round(z, 6))
        if point not in refs:
            refs[point] = len(vertices)
            vertices.append(point)
        return refs[point]
    def panel(a, z, b, h, za=None, hb=None):
        if b-a < 1e-6 or h-z < 1e-6:
            return
        q = (index(a, z), index(b, z if za is None else za),
             index(b, h if hb is None else hb), index(a, h))
        faces.append(q)
        for i, j in zip(q, q[1:]+q[:1]):
            if (j, i) in rim:
                del rim[j, i]
            else:
                rim[i, j] = True
    edge = 0
    for hole in windows:
        l, r = hole.x-hole.r, hole.x+hole.r
        assert l > edge and r < p.width
        sill, spring, H = hole.sill, hole.z, p.height
        assert (sill, spring) == (windows[0].sill, windows[0].z)
        panel(edge, 0, l, sill)
        panel(edge, sill, l, spring)
        panel(edge, spring, l, H)
        panel(l, 0, r, sill)
        top = hole.top()[::-1]
        for (a, z), (b, h) in zip(top, top[1:]):
            panel(a, z, b, H, h)
        edge = r
    panel(edge, 0, p.width, sill)
    panel(edge, sill, p.width, spring)
    panel(edge, spring, p.width, H)
    n = len(vertices)
    back = [tuple(i+n for i in reversed(face)) for face in faces]
    p.mesh(mat, [(x, y, z) for y in (y0, y1) for x, z in vertices],
           faces + back + [(j, i, i+n, j+n) for i, j in rim])


def glazing_bar(p, mat, a, b, width=3.6, y=9.8):
    """玻璃压边的榫口、压舌和倒角在同一个截面内。"""
    x, z = a
    X, Z = b
    length = hypot(X-x, Z-z)
    assert length > .1
    u, v = (z-Z)/length, (X-x)/length
    profile = [(-.5, 0),(-.5,-.31),(-.38,-.44),(-.24,-.44),(-.24,-.79),
               (-.16,-.89),(.16,-.89),(.24,-.79),(.24,-.44),(.38,-.44),(.5,-.31),(.5,0)]
    surface(p, mat, [[(x+u*s*width, y+t*width, z+v*s*width) for s,t in profile]
                     for x,z in (a,b)], bevel=.065)


def glass(p, hole, mat='black', columns=2, offsets=(.51,), fan=0, warm=False, d=7):
    """双层槽、止水条和玻璃嵌入洞内，玻璃后可独立挂接室内。"""
    hole.trim(p, mat, [(0, 14), (0, 1.4), (.5,.65), (2.3,.65), (3.1,1.6), (3.1,2.6),
                       (d-1.6,2.6), (d-.7,3.6), (d-.7,5.2), (d,6), (d,14)])
    hole.trim(p, 'bronze', [(d-1,4.6), (d-.75,4.35), (d+.52,5.3), (d+.52,6), (d,6)])
    p.extrude('glass',hole.loop(d-.08), 10, 10.75, .06)
    l,r = hole.x-hole.r+d, hole.x+hole.r-d
    lo = hole.sill + d
    hi = hole.top(d)[0][1]
    if warm:
        p.extrude('glow',hole.loop(d), 17.8,18.3,0)
    if fan:
        glazing_bar(p,mat,(l,hi),(r,hi),5.5)
        R = hole.radius-d
        for i in range(1,fan+1):
            t=asin((r-hole.x)/R)*(1-2*i/(fan+1))
            x=hole.x+R*sin(t)
            z=hole.cz+R*cos(t)
            start=hole.x+(r-hole.x)*(1-2*i/(fan+1))*.16
            glazing_bar(p,mat,(start,hi+2),(x,z),2.6)
    for j in range(1, columns):
        x=l+(r-l)*j/columns
        z=hi-2 if fan else hole.ceiling(x,d)
        glazing_bar(p,mat,(x,lo),(x,z),5.7 if columns%2==0 and 2*j==columns else 3.6)
    for v in offsets:
        h=lo+v*(hi-lo)
        for j in range(columns):
            a=l+(r-l)*j/columns
            b=l+(r-l)*(j+1)/columns
            glazing_bar(p,mat,(a+(1.35 if j else 0),h),(b-(1.35 if j+1<columns else 0),h),
                        5.8 if len(offsets)==1 else 3.25,9.48)


# 天然石材分层轮廓，背边埋入墙面 0.32 cm。
CASING = [(-14,.32),(-14,-5),(-13.35,-6.1),(-11,-6.1),(-10.7,-5.2),(-10.3,-4.5),
          (-9.55,-3.75),(-8.4,-3.5),(-8.4,-2.5),(-3.5,-2.5),(-3.5,-4.4),
          (-1.2,-4.4),(.2,-3.1),(.2,.32)]
SILL = [(-.45,0),(20,0),(21.6,-.8),(21.6,-4.5),(20.5,-5.5),(18.8,-5.5),
        (18.8,-6.45),(17.8,-6.45),(17.8,-5.6),(15.6,-5.6),(15.6,-7.6),
        (14.9,-8.4),(12.4,-8.4),(9.4,-10),(8.4,-12),(8.4,-14),(-.45,-14)]


def sill(p, hole, extent=21, corbels=True):
    x, r, z = hole.x,hole.r,hole.sill
    rail(p,'limestone', x-r-extent, x+r+extent, z+.05, SILL, .24)
    if not corbels:
        return
    for a in (x-r+4,x+r-4):
        rail(p,'carved',a-7,a+7,z-14,
             [(-.3,.4),(13.5,.4),(14,-1.6),(13.6,-3.4),(10.8,-6),(9,-9),
              (8,-13),(7.9,-17),(7,-18),(3,-18),(3,-20),(-.3,-20)], .26)


def voussoir(p, hole, z0=None, w=22, rise=26):
    x,z=hole.x,hole.z+hole.rise if z0 is None else z0
    a=w/2
    bands=[(0,a*.69,-7.8),(.9,a*.74,-8.8),(rise-6,a,-9.8),
           (rise-5.4,a+.8,-11.3),(rise-1.4,a+.8,-11.3),(rise,a,-10.3)]
    surface(p,'carved',[[(x-r,y,z+t),(x+r,y,z+t),(x+r,.22,z+t),(x-r,.22,z+t)]
                        for t,r,y in bands],bevel=.25)
    p.extrude('limestone',[(x-3,z+2),(x+3,z+2),(x+5,z+rise-7),(x-5,z+rise-7)],-11.8,-8,.31)


def arch_stones(p, hole, count=11, width=17):
    """石拱券各楔块保留 4 mm 的灰缝，内圈整根压线作收边。"""
    a=asin(hole.r/hole.radius)
    for i in range(count):
        left=-a+2*a*i/count+.19/hole.radius
        right=-a+2*a*(i+1)/count-.19/hole.radius
        seq=[]
        for j in range(4):
            ang=left+(right-left)*j/3
            seq.append([(hole.x+(hole.radius+u)*sin(ang),y,hole.cz+(hole.radius+u)*cos(ang))
                        for u,y in ((-.1,.3),(-.1,-2.7),(.85,-3.8),(width-1,-3.8),(width,-3),(width,.3))])
        surface(p,'limestone',seq)
    hole.trim(p,'carved',[(0,-3),(0,-7),(-.78,-7.8),(-3,-7.8),(-4.4,-6),
                           (-4.4,-4.6),(-5.4,-4.6),(-5.4,-3)],head=True)


def drapes(p, hole, reach=.24, folds=8):
    """下摆略外翻，连续折线织物贴合窗后空间。"""
    w=hole.r*2*reach
    for s in (-1,1):
        start=hole.x+s*(hole.r-6)
        rings=[]
        for z,t in [(hole.sill+6,1),(hole.sill+10,.98),(.62*hole.sill+.38*hole.z,.68),
                    (hole.z-12,.95),(hole.z-9,.95)]:
            front=[(start-s*w*t*i/(4*folds),16.2+1.2*cos(i*pi*.5),z) for i in range(4*folds+1)]
            rings.append(front+[(x,y+.32,z) for x,y,z in reversed(front)])
        surface(p,'fabric',rings)


def blind_slats(p, hole, fraction=.36):
    l,r=hole.x-hole.r+5,hole.x+hole.r-5
    h=hole.z-4
    rail(p,'iron',l,r,h,[(-14,0),(-18,0),(-18,-4),(-15,-4),(-14,-3)])
    for i in range(int((hole.z-hole.sill)*fraction/5)):
        rail(p,'fabric',l,r,h-4-i*5,[(-15,0),(-15.4,0),(-17.7,-4.3),(-17.6,-5.1),(-17.25,-5)],0)


def ring(p, mat, x, z, profile, n=32, bevel=0):
    """环形截面 (半径, Y)，用于圆窗、铸件与涡卷。"""
    surface(p,mat,[[(x+r*cos(t),y,z+r*sin(t)) for r,y in profile]
                   for t in (i*2*pi/n for i in range(n))],True,bevel)


def rosette(p, mat, x, y, z, r, n=8):
    """铸饰花瓣有脊线和凹颈。"""
    ring(p,mat,x,z,[(.75*r,y+.4),(.75*r,y-1),(.94*r,y-1.35),(r,y-.8),(r,y+.4)],n*3)
    for i in range(n):
        t=i*2*pi/n
        c,s=cos(t),sin(t)
        seq=[]
        for d,h,w in [(.09,.11,.038),(.58,.24,1.33/n),(.78,.13,1./n),(.85,.06,.32/n)]:
            seq.append([(x+r*(d*c-v*s),y-r*a,z+r*(d*s+v*c))
                        for v,a in [(-w,.04),(0,h),(w,.04),(0,-.08)]])
        surface(p,mat,seq)
    p.rod(mat,(x,y+.6,z),(x,y-r*.27,z),r*.23,10,.15)


def stone_lintel(p,a,rise=22,extra=13):
    """斜缝锁石窗楣。"""
    x,z=a.x,a.z
    for s in (-1,1):
        end=x+(a.r+extra)*s
        p.extrude('limestone',[(x+10*s,z),(end,z),(end,z+rise),(x+15*s,z+rise)],-6,.4,.36)
    voussoir(p,a,w=30,rise=rise+1)


def sash():
    p=Part('hud_sash','红砖公寓 · 提拉窗与分缝石楣',RES,400)
    a=Opening(200,154,78,291)
    masonry(p,'brick',[a])
    glass(p,a,'wood',2,(.48,),warm=True)
    blind_slats(p,a,.32)
    stone_lintel(p,a,24)
    sill(p,a,14,False)
    z=a.sill+7+.48*(a.z-a.sill-14)
    rail(p,'black',124,276,z, [(-2,0),(-3,-2),(-7,-2),(-7,3),(-3,3),(-2,2)])
    p.rod('bronze',(200,2,z+1),(200,-2,z+1),1.3)
    return p


def arch():
    p=Part('hud_arch','灰岩长窗 · 半圆拱与辐射窗棂',RES,400)
    a=Opening(200,184,54,205,92,28)
    masonry(p,'stone',[a])
    glass(p,a,fan=7)
    drapes(p,a,.2)
    a.trim(p,'limestone',CASING)
    a.trim(p,'carved',[(-15,.25),(-15,-3),(-17,-4.6),(-19,-4.6),(-19.8,-3),(-19.8,.25)],head=True)
    sill(p,a,23,False)
    for x in [101,299]:
        rail(p,'limestone',x-15,x+15,a.z,[(-.2,2),(9,2),(10,1),(10,-3),(8,-3),(7,-5),(7,-8),(-.2,-8)])
    voussoir(p,a,w=28,rise=31)
    rosette(p,'carved',a.x,-11.5,311,6)
    return p


def pair():
    p=Part('hud_pair','并联卧室窗 · 细柱与共用滴水线',RES,400)
    lights=[Opening(x,103,84,285) for x in (133,267)]
    masonry(p,'brick',lights)
    for i,a in enumerate(lights):
        glass(p,a,'wood',2,(.35,.68))
        a.trim(p,'limestone',CASING)
        if i:
            drapes(p,a,.32,6)
        else:
            blind_slats(p,a,.43)
    sill(p,Opening(200,238,84,285),22)
    rail(p,'limestone',54,346,298,[(-.32,0),(8,0),(9,1),(9,4),(13,5),(15,7),(15,8),
                                     (18,8),(18,12),(17,13),(-.32,13)])
    p.lathe('carved',200,-8,[(8,84),(8,91),(9,92),(9,95),(7,98),(6,101),(5.5,267),
                               (6,269),(6,271),(8,274),(10,278),(10,284)],18)
    return p


def escape():
    p=Part('hud_escape','逃生梯出口 · 低窗台滑动扇',RES,400)
    a=Opening(200,148,36,284)
    masonry(p,'brick',[a])
    glass(p,a,'black',2,(.52,))
    # 低位滑轨和手扣保留梯口竖向净距。
    rail(p,'iron',118,282,36,[(-.25,0),(10,0),(11,-1),(11,-5),(8,-5),(8,-8),(-.25,-8)])
    for x in (160,240):
        surface(p,'bronze',[[(X+u*t,Y+v*t,a.sill+15+h) for t,h in ((0,-1),(-1,0),(0,1),(1,0))]
                            for X,Y,u,v in ((x-6,9,-1,0),(x-6,3,-1,-.42),(x-5,2,-.42,-1),
                                            (x+5,2,.42,-1),(x+6,3,1,-.42),(x+6,9,1,0))])
    rail(p,'iron',109,291,284,[(-.3,0),(9,0),(10,1),(10,3),(6,3),(6,15),(10,15),(10,18),(-.3,18)])
    for x in (118,128,272,282):
        p.rod('bronze',(x,-5,293),(x,-7,293),1.8,8)
    return p


def pediment():
    p=Part('hud_pediment','灰岩华窗 · 三角山花与雕花托石',RES,400)
    a=Opening(200,168,68,262)
    masonry(p,'stone',[a])
    glass(p,a,'wood',2,(.6,),warm=True)
    drapes(p,a)
    a.trim(p,'limestone',CASING)
    sill(p,a)
    for x in [106,294]:
        rail(p,'carved',x-9,x+9,278,
             [(-.2,0),(19,0),(19,-5),(17,-8),(14,-10),(13,-13),
              (12,-18),(11,-23),(10,-25),(3,-26),(-.2,-26)])
        rosette(p,'carved',x,-17.6,273,5)
    rail(p,'limestone',77,323,278,[(-.3,0),(18,0),(21,3),(22,4),(22,8),(21,9),(-.3,9)])
    p.extrude('carved',[(84,286),(316,286),(200,324)],-8,.4,.35)
    profile=[(8,-1),(12,-1),(13.5,0),(14,3),(17,4),(18,6),(20,7),(20,11),(19,12),(-.3,12),(-.3,-1)]
    surface(p,'limestone',[[(x,y*-1,z+h) for y,h in profile] for x,z in ((80,286),(200,324),(320,286))],
            bevel=.25)
    rosette(p,'limestone',200,-8,301,12,10)
    return p


def fanlight():
    p=Part('hud_fan','双扇客厅窗 · 浅拱扇形亮子',RES,400)
    a=Opening(200,258,86,243,53,30)
    masonry(p,'brick',[a])
    glass(p,a,'wood',4,(.57,),fan=7,warm=True)
    drapes(p,a,.21,10)
    arch_stones(p,a,17,20)
    sill(p,a,17)
    for x in (65,335):
        rail(p,'carved',x-11,x+11,243,[(-.28,-10),(10,-10),(10,-7),(13,-6),(13,-3),(14,-2),(14,1),(-.28,1)])
        rosette(p,'limestone',x,-3,227,7)
        p.extrude('carved',[(x-7,231),(x+7,231),(x+4,199),(x-4,199)],-4,.18,.35)
    return p


def oriel():
    p=Part('hud_oriel','转折飘窗 · 三面折扇与折边铜顶',RES,400)
    a=Opening(200,248,65,272)
    masonry(p,'brick',[a])
    nodes=[(76,1),(128,-58),(272,-58),(324,1)]
    def cap(mat,levels):
        seq=[]
        for d,z in levels:
            seq.append([(76-d,1,z),(128-.43*d,-58-d,z),(272+.43*d,-58-d,z),(324+d,1,z)])
        surface(p,mat,seq,bevel=.23)
    cap('carved',[(0,29),(0,34),(2,36),(4,37),(6,50),(10,52),(12,54),(12,58),(14,59),(14,64),(12,65)])
    for x in (126,274):
        rail(p,'limestone',x-11,x+11,30,[(-.5,0),(56,0),(57,-4),(54,-7),(44,-8),(37,-10),
                                            (25,-14),(15,-20),(10,-26),(5,-26),(-.5,-25)],.4)
    # 三块实际窗扇独立放样，沿各自局部切线折向外墙。
    for j,((x,y),(u,v)) in enumerate(zip(nodes,nodes[1:])):
        w=hypot(u-x,v-y)
        light=Opening(w*.5,w,65,272)
        tmp=Part('light','折扇',RES,w)
        glass(tmp,light,'wood',2 if j==1 else 1,(.37,.78))
        if j!=1:
            blind_slats(tmp,light,.32)
        c,s=(u-x)/w,(v-y)/w
        for mat,verts,faces,bevel,smooth in tmp.shells:
            p.mesh(mat,[(x+c*i-s*k,y+s*i+c*k,z) for i,k,z in verts],faces,bevel,smooth)
    for x,y in nodes:
        p.lathe('copper',x,y,[(6,65),(6,71),(5,73),(4,75),(4,259),(5,260),(5,262),(6,263),(6,272)],12)
    cap('iron',[(5,272),(5,278),(7,279),(7,282),(10,284),(12,285),(12,289)])
    cap('copper',[(15,289),(15,292),(9,293),(7,295),(-39,310),(-45,315),(-45,318)])
    for x in (135,166,200,234,265):
        p.rod('copper',(x,-67,293),(x,-14,314),1.1,8)
    return p


def oculus():
    p=Part('hud_oculus','楼梯间圆窗 · 放射铁棂与环列石券',RES,400)
    x,z=200,184
    R,n=91,48
    def radial(i):
        # 四条外边各十二段，内圈射线与外矩形角点对齐。
        t=(i%12)/12
        a,b=[(200,360*t),(200-400*t,360),(-200,360*(1-t)),(-200+400*t,0)][i//12]
        return x+a,b
    angles=[atan2(radial(i)[1]-z,radial(i)[0]-x) for i in range(n)]
    inner=[(x+R*cos(t),z+R*sin(t)) for t in angles]
    surface(p,'brick',[[(a,0,b),(u,0,v),(u,20,v),(a,20,b)]
                        for (a,b),(u,v) in zip(map(radial,range(n)),inner)],True)
    ring(p,'limestone',x,z,[(R-1,1),(R-1,-6),(R,-7),(R+5,-7),(R+6,-5),(R+7,-3),
                             (R+19,-3),(R+21,-6),(R+24,-6),(R+25,-5),(R+25,.4)],n)
    ring(p,'black',x,z,[(84,13),(84,4),(86,1),(91,1),(91,13)],n)
    ring(p,'bronze',x,z,[(28,10),(28,5),(29,4),(32,4),(32,10)],n)
    p.extrude('glass',[(x+85*cos(t),z+85*sin(t)) for t in angles],10,11)
    for i in range(12):
        t=2*pi*i/12
        glazing_bar(p,'black',(x+31*cos(t),z+31*sin(t)),(x+85*cos(t),z+85*sin(t)),4)
        def stone(r,d):
            return x+r*cos(t+d),z+r*sin(t+d)
        p.extrude('carved',[stone(90,-.074),stone(115,-.088),stone(115,.088),stone(90,.074)],-8,-3,.28)
    return p


def blind():
    p=Part('hud_blind','封拱墙龛 · 放射贝壳与内退砖面',RES,400)
    a=Opening(200,163,71,218,81.5,24)
    masonry(p,'stone',[a])
    a.trim(p,'limestone',CASING)
    sill(p,a)
    voussoir(p,a)
    p.extrude('brick',a.loop(-.12),14,19.95,.09)
    rail(p,'carved',111,289,a.z,[(-15,-6),(4,-6),(5,-5),(5,-3),(8,-2),(8,2),(-15,2)])
    for i in range(13):
        q=pi/13
        # 纵向收分与凸脊组成半圆贝壳石雕。
        seq=[]
        for r,depth in ((7,4),(27,2),(56,8),(75,10),(81,7)):
            seq.append([(a.x+r*cos(t),d,a.z+r*sin(t))
                        for t,d in ((q*i,depth),(q*(i+.5),depth-4.3),(q*(i+1),depth),(q*(i+.5),15))])
        surface(p,'carved',seq)
    rosette(p,'limestone',200,-5,225,10)
    return p


def party():
    p=Part('hud_party','侧墙通风窗 · 锚板和百叶气口',RES,400)
    a=Opening(92,72,113,260,16,14)
    masonry(p,'brick',[a])
    arch_stones(p,a,7,13)
    sill(p,a,10,False)
    glass(p,a,'iron',1,(.72,))
    for z in range(122,217,10):
        rail(p,'iron',62,122,z,[(-6,6),(3,-2),(3,-5),(2,-5),(1,-3),(-7,5)])
    for x,z in [(214,289),(354,289),(354,57)]:
        for i in range(5):
            t=i*2*pi/5
            c,s=cos(t),sin(t)
            p.extrude('iron',[(x+u*c-v*s,z+u*s+v*c) for u,v in
                             [(-2,1),(0,13),(2,14),(3.5,9),(2,1)]],-2.6,.3,.25)
        p.rod('black',(x,-5,z),(x,1,z),4,8)
    return p


def chimney():
    p=Part('hud_stack','山墙烟囱 · 收分烟道与中空陶帽',RES,160,'crown',199)
    # 烟道四角退台，帽口保持真实内壁。
    surface(p,'brick',[[(u,v,z) for u,v in [(d,-29+d),(160-d,-29+d),(160-d,48-d),(d,48-d)]]
                      for d,z in ((0,0),(0,13),(3,19),(9,27),(9,53),(10,68),(10,121),(7,128),(6,133))])
    rail(p,'limestone',0,160,133,[(35,-1),(35,4),(37,5),(37,10),(36,11),(-55,11),
                                    (-56,10),(-56,5),(-54,4),(-54,-1)])
    for x in (45,115):
        profile=[(21,144),(21,151),(19,154),(18,157),(16,181),(17,185),
                 (21,188),(22,192),(22,197),(20,199),(15,199),(14,197),(13,181),(15,144)]
        surface(p,'brick',[[(x+r*cos(t),10+r*sin(t),z) for r,z in profile]
                            for t in (2*pi*i/20 for i in range(20))],True)
        p.lathe('shadow',x,10,[(15,143),(15,145)],20)
    return p


def corner(civic=False):
    if civic:
        p=Part('hud_quoin','石砌直角 · 通层凹缝与转折水线',CIV,100,'corner')
    else:
        p=Part('hud_corner','红砖阳角 · 长短交错锁角石',RES,100,'corner')
    outline=[(0,0),(99,0),(100,1),(100,100),(80,100),(80,20),(0,20)]
    p.extrude('stone' if civic else 'brick',outline,0,360,0,'Z')
    n=8 if civic else 10
    for i in range(n):
        x=14 if civic else (36 if i%2 else 68)
        y=86 if civic else (32 if i%2 else 64)
        d=9 if civic else 6
        z=i*360/n
        seq=[]
        for h,b in ((.22,2.35),(2.6,0),(360/n-2.6,0),(360/n-.22,2.35)):
            seq.append([(x+b,.35,z+h),(x+b,b-d,z+h),(100+d-b-1,b-d,z+h),
                        (100+d-b,1+b-d,z+h),(100+d-b,y-b,z+h),(99.65,y-b,z+h),(99.65,.35,z+h)])
        surface(p,'limestone',seq)
    if civic:
        for z in (0,328):
            seq=[]
            for h,d in ((0,10),(4,12),(7,14),(9,14),(11,10),(22,10),(27,14),(32,14)):
                seq.append([(0,.8,z+h),(0,-d,z+h),(100+d,-d,z+h),
                            (100+d,100,z+h),(99.2,100,z+h),(99.2,.8,z+h)])
            surface(p,'carved',seq)
    return p


def pilaster():
    p=Part('hud_pilaster','层间壁柱 · 定制槽身与花冠',RES,60,'mount')
    # 端部内收，预留相邻楼层的腰线。
    for z,profile in [
        (19,[(29,12,0),(29,12,12),(27,12,14),(27,10,18),(26,9,21),(24,9,23),(24,9,28)]),
        (289,[(22,8,0),(24,10,1),(24,10,5),(23,10,6),(22,10,9),(25,12,20),
              (28,14,26),(28,14,30),(26,12,31),(27,13,33),(30,15,39),(30,15,49)])]:
        surface(p,'carved',[[(30-r,.25,z+h),(30-r,-d,z+h),(30+r,-d,z+h),(30+r,.25,z+h)]
                            for r,d,h in profile],bevel=.29)
    pts=[(9,.3),(9,-9),(12,-9),(12,-7)]
    for j in range(6):
        pts.extend([(15+j*6+2.4*sin(t),-7+1.55*cos(t)) for t in (-pi/2,-pi/4,0,pi/4,pi/2)])
    pts.extend([(48,-7),(48,-9),(51,-9),(51,.3)])
    p.extrude('limestone',pts,46.5,289.2,.21,'Z')
    for x in [12,48]:
        rosette(p,'carved',x,-12.8,308,9)
    rosette(p,'limestone',30,-13.1,306,10)
    return p


def belt():
    p=Part('hud_belt','层间腰线 · 连续反弧与双滴水线',RES,400,'mount',42)
    rail(p,'limestone',0,400,0,[(-.24,0),(4,0),(6,1.8),(6,4),(7,4.5),(7,7),(5,7),(5,11),
                                  (7,12),(8,14),(9,16),(10,17),(13,18),(14,20),(14,24),(12,24),
                                  (12,26),(13,27),(15,28),(20,28),(20,29),(21,29),(21,28),
                                  (23,28),(24,29),(24,35),(23,36),(18,36),(10,38),(9,40),(9,42),(-.24,42)])
    rail(p,'carved',0,400,21,[(13.5,0),(15,0),(15.6,.7),(15.6,1.5),(15,2),(13.5,2)])
    return p


def console(p,mat,x,z,w,depth):
    """带回钩的双肋檐托，底面和悬臂在侧剖面里连续成型。"""
    prof=[(0,0),(1,0),(1,-4),(.976,-6),(.92,-8),(.85,-9),(.78,-9),
          (.68,-12),(.62,-16),(.58,-21),(.54,-27),(.50,-31),(.44,-34),
          (.37,-36),(.29,-36),(.25,-35),(.22,-32),(.18,-31),(.13,-33),(.13,-38),(0,-38)]
    rail(p,mat,x-w,x+w,z,[(a*depth,b) for a,b in prof],.34)
    for s in [-1,1]:
        c=x+s*w*.72
        rail(p,mat,c-1.5,c+1.5,z-.16,[(a*(depth+2),b) for a,b in prof],.23)
    rosette(p,mat,x,-depth,z-4,w*.52,6)


def cornice():
    p=Part('hud_cornice','铸铁大檐 · 双肋曲托与方框饰板',RES,400,'crown',96)
    rail(p,'brick',0,400,0,[(-20,0),(0,0),(0,96),(-20,96)],0)
    rail(p,'iron',0,400,0,[(-.3,0),(10,0),(10,3),(12,4),(13,6),(13,9),(8,9),(7,14),
                             (16,15),(17,16),(17,19),(8,19),(8,57),(13,57),(13,62),(32,62),
                             (38,64),(38,68),(40,68),(40,71),(42,72),(45,76),(46,80),(48,82),
                             (51,82),(52,83),(52,88),(50,89),(44,89),(44,94),(-.3,94)])
    rail(p,'copper',0,400,96,[(-20,-2),(43,-2),(48,-5),(48,-2),(46,0),(-20,0)])
    for x in (40,200,360):
        console(p,'black',x,62,15,37)
    for x in (120,280):
        a=Opening(x,106,23,54)
        a.trim(p,'iron',[(0,-7),(0,-11.5),(1,-12),(3,-12),(5,-10),(5,-7)])
        rosette(p,'bronze',x,-8,38.5,11,10)
        for s in (-1,1):
            p.extrude('iron',[(x+s*v,38.5+h) for v,h in ((13,0),(24,4),(44,0),(24,-4))],-11,-7.5,.4)
    return p


def parapet():
    p=Part('hud_parapet','实墙女儿墙 · 折边泛水和分缝压顶',RES,400,'crown',66)
    rail(p,'brick',0,400,0,[(-20,0),(0,0),(0,51),(-20,51)],0)
    rail(p,'copper',0,400,45,[(-22,-6),(-22,5),(3,5),(3,2),(2,1),(0,1),(0,4),(-20,4),(-20,-6)])
    for i in range(4):
        rail(p,'limestone',100*i+.14,100*i+99.86,50,
             [(-27,0),(6,0),(6,1.2),(7.6,1.2),(7.6,0),(9,0),(10,1),(10,14),(9,15),
              (4,16),(-28,13),(-29,12),(-29,2),(-28,1)],.27)
    return p


def shutters():
    p=Part('hud_shutters','单扇外百叶 · 榫边与轴铰链',RES,69,'mount',213)
    a=Opening(34,66,0,213)
    a.trim(p,'wood',[(0,.05),(0,-7),(.6,-8),(4,-8),(5,-7),(5,-6.4),(7,-6.4),(7,.05)])
    for low in [7,111]:
        for i in range(14):
            rail(p,'wood',7.8,60.2,low+i*6.8,
                 [(1.3,5.8),(1.3,7),(2,7.4),(6.3,1.5),(6.3,.6),(5,.45)],.12)
    rail(p,'wood',7.8,60.2,102,[(0,0),(6,0),(8,2),(8,8),(5,10),(0,10)])
    for z in (21,187):
        p.extrude('iron',[(2,z),(23,z),(30,z+3),(23,z+6),(2,z+6)],-9.3,-7.8,.2)
        p.lathe('iron',2,-7,[(2,z-3),(2,z+2),(1.65,z+2.5),(2,z+3),(2,z+8),(1.1,z+10)],12)
        for x in [9,20]:
            p.rod('black',(x,-9,z+3),(x,-10,z+3),1.1,8)
    return p


def drain():
    p=Part('hud_drain','铸铁落水管 · 翻口集水斗与壁箍',RES,32,'mount',360)
    p.lathe('iron',16,-9,[(6,0),(6,5),(6.5,6),(7.3,7),(7.3,10),(6,12),(6,307),
                           (7,309),(7,314),(9,316),(10,320)],22)
    levels=[(9,317),(9,322),(12,325),(13,332),(13,346),(15,348),(15,351),
            (13,353),(13,357),(15,358),(15,360),(11,360),(11,351),(9,330),(7,324),(7,317)]
    surface(p,'copper',[[(16+r*cos(t),-11+.71*r*sin(t),z) for r,z in levels]
                        for t in (i*pi/6+pi/12 for i in range(12))],True)
    rosette(p,'bronze',16,-20,337,7,6)
    for z in (45,247):
        p.lathe('iron',16,-9,[(6,z-3),(7,z-3),(8,z-2),(8,z+2),(7,z+3),(6,z+3)],20)
        p.extrude('black',[(4,-.25),(4,-6),(8,-6),(9,-7),(23,-7),(24,-6),(28,-6),
                            (28,.15),(4,.15)],z-2,z+2,.12,'Z')
        for x in (6,26):
            p.rod('bronze',(x,-7,z),(x,0,z),1.24,8)
    return p


def vent():
    p=Part('hud_vent','基座气窗 · 下沉采光井封栅',RES,400)
    frames=[Opening(x,124,46,137,21,16) for x in (118,282)]
    masonry(p,'brick',frames)
    for a in frames:
        arch_stones(p,a,7,12)
        glass(p,a,'black',3,(.53,))
        sill(p,a,9,False)
        for i in range(-4,5):
            x=a.x+i*13
            z=a.ceiling(x)
            p.lathe('iron',x,-5,[(1.6,46),(1.6,54),(2.1,55),(1.2,58),(1.2,z-8),
                                  (2,z-5),(1.6,z-4),(1.6,z+4)],8)
        for z in [64,122]:
            rail(p,'iron',a.x-67,a.x+67,z,[(.1,-2),(5,-2),(5,2),(-.33,2),(-.33,-1.2)])
            for x in [a.x-64,a.x+64]:
                p.rod('bronze',(x,-7,z),(x,-4,z),1.4,8)
    return p


def unreleased_studies():
    """旧方案只供离线对照，不编译和发布。"""
    yield corner()
    yield pilaster()
    yield belt()
    yield cornice()
    yield parapet()
    yield shutters()
    yield drain()
    yield vent()
    yield sash()
    yield arch()
    yield pair()
    yield escape()
    yield pediment()
    yield fanlight()
    yield oriel()
    yield oculus()
    yield blind()
    yield party()
    yield chimney()


class BasketArch(Opening):
    """三圆心扁拱。小弧贴合竖框，不同进深的窗框共用两个相切点。"""
    def __init__(self, x=200, width=220, sill=50, spring=251, rise=46, shoulder=26):
        super().__init__(x,width,sill,spring,rise)
        self.s=shoulder
        self.a=self.r-shoulder
        self.radius=(self.a**2+rise**2-shoulder**2)/(2*(rise-shoulder))
        self.cz=self.z+rise-self.radius
        self.t=asin(self.a/(self.radius-shoulder))
        self.arc=self.t*self.radius
        self.length=self.arc+(pi/2-self.t)*self.s

    def sample(self, distance, d=0):
        # distance 为沿内弧的实长，以拱顶中点为零，d 为垂直于内弧的偏移。
        if abs(distance)<=self.arc:
            t=distance/self.radius
            return self.x+(self.radius-d)*sin(t), self.cz+(self.radius-d)*cos(t)
        side=1 if distance>0 else -1
        t=self.t+(abs(distance)-self.arc)/self.s
        return self.x+side*(self.a+(self.s-d)*sin(t)), self.z+(self.s-d)*cos(t)

    def top(self,d=0):
        marks=[self.arc*i/10 for i in range(11)]
        marks.extend(self.arc+(self.length-self.arc)*i/7 for i in range(1,8))
        return [self.sample(s,d) for s in marks[:0:-1]+[-m for m in marks]]

    def ceiling(self,x,d=0):
        u=abs(x-self.x)
        if u<=(self.radius-d)*sin(self.t):
            return self.cz+sqrt((self.radius-d)**2-u*u)
        return self.z+sqrt((self.s-d)**2-(u-self.a)**2)


def dressed_arch(p,a):
    """外层整石逐块切券，内圈线脚按同一拱径放样，接缝藏在锁石和起拱台下。"""
    # 细榫、深凹圆线、双圆珠、斜鼻及外反弧构成真正起伏的拱套。
    prof=[(4.3,11),(4.3,4.6),(5.6,3.5),(5.6,.4),(4.8,-1),(4,-1),(4,-2.8),(3,-3.8),
          (.5,-3.8),(-1.1,-2.6),(-1.1,-1.7),(-5,-1.7),(-5.4,-2.4),(-6.2,-2.9),
          (-7,-3),(-7.7,-2.7),(-8.1,-2.1),(-8.1,-1.1),(-9.1,-1.1),
          (-9.8,-3.1),(-10.3,-4.3),(-11.7,-5.8),(-13,-6.3),(-14.8,-6.3),
          (-14.8,-8.7),(-15.5,-9.4),(-16.9,-9.4),(-17.5,-8.8),(-17.5,-7.8),
          (-19.5,-7.8),(-20,-8.6),(-20,-9.6),(-20.8,-10.5),(-21.8,-11),
          (-23.5,-11.1),(-24.2,-10.5),(-24.6,-9.5),(-24.6,.25),
          (-.25,.25),(-.25,11)]
    # 线脚上的灰缝与外券切缝同轴，倒棱到后口逐渐消失。
    marks1=[0,10,20,31,43,51,58.66,58.95,59.08,59.35,69,79,a.arc-.35,
            a.arc-.07,a.arc+.07,a.arc+.35]
    marks1.extend(a.arc+(a.length-a.arc)*j/8 for j in range(1,9))
    seq=[]
    for t in marks1[:0:-1]+[-d for d in marks1]:
        flank=min(abs(abs(t)-a.arc),abs(abs(t)-59))
        wear=.31*max(0,1-(flank-.06)/.26) if flank<.33 else 0
        row=[]
        for j,(d,y) in enumerate(prof):
            x,z=a.sample(t,d)
            row.append((x,y+wear*(1 if 4<=j<len(prof)-3 else 0),z))
        seq.append(row)
    surface(p,'limestone',seq)
    a.trim(p,'carved',[(-24.5,.21),(-24.5,-1.5),(-34,-1.5),(-34,.21)],head=True)
    marks=[9,32.5,59,81,a.arc,a.arc+(a.length-a.arc)/2,a.length]
    for side in (-1,1):
        for j,(start,end) in enumerate(zip(marks,marks[1:])):
            n=5 if j>=4 else 3
            seq=[]
            for k in range(n+1):
                s=(start+.13)+(end-start-.26)*k/n
                chip=.32 if (j,k,side) in {(1,1,1),(4,3,-1),(5,1,1),(2,2,-1)} else 0
                depth=.11*sin(j*5+side*2) + (.32 if k in (0,n) else 0)
                section=[(24.6,-1.4),(24.6,-4.8),(25.35,-5.42+depth),(29,-5.42+depth),
                         (29,-6.6),(30.15,-7.65+depth),(32.4-chip,-7.65+depth+chip),
                         (33.85,-6.6+chip),(33.85,-1.4)]
                seq.append([(x,y,z) for d,y in section for x,z in [a.sample(side*s,-d)]])
            surface(p,'limestone',seq)


def pier_profile(p,x,z,profile,material='limestone',back=.32):
    """方柱柱头退进截面 (高、半宽、凸度、倒角)，每层四角的折边相接。"""
    surface(p,material,[[(x-w,back,z+h),(x-w,-d+c,z+h),(x-w+c,-d,z+h),
                         (x+w-c,-d,z+h),(x+w,-d+c,z+h),(x+w,back,z+h)]
                        for h,w,d,c in profile])


def engaged_jamb(p,a,side):
    """倒角石方柱与退台窗侧壁。横缝止于压边，柱头落在实体承托上。"""
    x=a.x+side*(a.r+17)
    # 槽内包边压住砖芯，框架落在槽底。
    line=[(-1.1,.65),(-1.1,-2.6),(.5,-3.8),(3,-3.8),(4,-2.8),(4,-1),
          (4.8,-1),(5.6,.4),(5.6,3.5),(4.3,4.6),(4.3,10.9),(-.45,10.9),(-.45,.65)]
    p.extrude('limestone',[(a.x+side*(a.r-d),y) for d,y in line],49.6,a.z,0,'Z')
    pier_profile(p,x,49,[(0,21,16,.8),(4,21,16,.8),(5,20,15,.8),(13,20,15,.8),
                         (13.7,19,14.2,.9),(14.5,17,12,.9),(15,17,11.8,.9),(16,18,13,.9),
                         (18,18,13,.9),(19,17,12,.9),(20,16,10,.9)])
    prof=[(-16,.22),(-16,-9),(-15.1,-10),(-13.6,-10),(-13.15,-9.5),(-13.15,-8.5),
          (-11.5,-8.5),(-10.8,-7.75),(-10.8,-6.95),(10.8,-6.95),(10.8,-7.75),
          (11.5,-8.5),(13.15,-8.5),(13.15,-9.5),(13.6,-10),(15.1,-10),(16,-9),(16,.22)]
    start=69
    for i,h in enumerate([38,41,40,41]):
        depth=.17*sin(1.1+side+i*5)
        seq=[]
        for dz,taper in ((.14,.36),(.8,0),(h-.8,0),(h-.14,.36)):
            seq.append([(x+u*(1-taper*.05),y+(depth+taper if y<0 else 0),start+dz) for u,y in prof])
        surface(p,'limestone',seq)
        start+=h
    # 印花缎带与凹凸转折在承台下相接。
    pier_profile(p,x,229,[(0,16,10,.6),(1,17.2,11,.7),(2.6,17.2,11,.7),
                          (3.5,17,10.5,.7),(4,16,10,.7),(6,16,10,.7),
                          (9,17,11,.8),(11,19,14,.8),(13,19,15,.8),(14,20,16,.8),
                          (15.4,20,16,.8),(16,18,14,.8),(17,18,14,.8),(18,22,18,.8),
                          (21,22,18,.8),(22,21,17,.8)])
    pier_profile(p,x,232.2,[(0,16.7,11,.8),(3,17,11.5,.8),(6,18,13.1,.8),(7,18,13.3,.8)],'carved')
    # 柱帽两端从横卷进入收紧的离子涡卷，卷心连续压底。
    for s in [-1,1]:
        seq=[]
        for j in range(31):
            t=pi*2.56*j/30
            r=5.6-4.8*(j/30)**.86
            seq.append([(x+s*(12.1+(r+d)*sin(t)),y,236.9+(r+d)*cos(t))
                        for d,y in [(-.73,-10.5),(-.73,-14.7),(-.45,-15.5),
                                    (.25,-15.8),(.82,-15.2),(.82,-10.5)]])
        surface(p,'limestone',seq)
        p.rod('limestone',(x+s*12.1,-15.6,236.9),(x+s*12.1,-10,236.9),1.1,12)
        acanthus(p,x+s*.3,-10.4,231.1,s*6.4,8.6,2.4,-s*3)
    acanthus(p,x,-10.25,230.4,0,10.8,2.6)


def drip_sill(p):
    """向外排水的窗台，槽口底边下开，前缘沿折角缺损，端部设回折。"""
    prof=[(-11,50),(1,50),(10,49.4),(22,48.2),(24,47.7),(25.5,46.6),
          (25.5,42.2),(24.8,41.4),(23,41.4),(23,42.7),(21.7,42.7),(21.7,41.4),
          (19,41.4),(19,39.6),(18.5,38.9),(17.4,38.35),(16.5,38.15),(15.75,37.5),
          (15.45,36.7),(15.45,35),(14.65,34.4),(11.6,34.4),(11.6,32.5),(10.8,31.8),(-.2,31.8),(-.2,47.7),(-11,47.7)]
    seq=[]
    for x,w in [(46,.54),(46.8,0),(72,0),(74.7,1.1),(76.1,.32),(77,0),(138,0),(139.6,.5),
                (143.1,0),(253,0),(254.6,.75),(257.4,.58),(260,0),(338,0),(340,.43),(342,0),(353.2,0),(354,.4)]:
        seq.append([(x,-d+(w if i in (5,6) else 0),z+(-w*.54 if i in (4,5) else w*.43 if i==6 else 0))
                    for i,(d,z) in enumerate(prof)])
    surface(p,'limestone',seq)
    for x in (73,327):
        pier_profile(p,x,19,[(0,13,7,.8),(.45,13.6,7.6,.8),(1.45,13.6,7.6,.8),
                             (2.,12,5,.8),(2.9,13,6,.8),(5.5,13,6,.8),(6,14,7,.8),(8,15,9,.8),
                             (9.5,16,12,.8),(10.5,17,14,.8),(12.8,17,14,.8)])


def acanthus(p,x,y,z,dx,dz,wide,turn=0):
    """莨苕叶的中脊、凹道、分瓣和末端翻卷都保留体积。"""
    scale=hypot(dx,dz)
    u,v=dz/scale,-dx/scale
    seq=[]
    for s,w,h in [(0,.19,0),(.21,.48,.4),(.34,.86,.65),(.39,.51,.7),(.53,1,.92),
                  (.57,.67,.97),(.72,1.07,1.02),(.78,.62,1.18),(.84,.8,2.1),
                  (.91,.83,2.8),(.97,.58,2.6),(1,.19,.6)]:
        X=x+s*dx+turn*s*(1-s)
        Z=z+s*dz
        Y=y-s*4.25-h
        seq.append([(X+wide*w*f*u,Y-dep*wide*w,Z+wide*w*f*v) for f,dep in [
            (-1,0),(-.8,.22),(-.38,.07),(0,.5),(.38,.07),(.8,.22),(1,0),(0,-.68)]])
    surface(p,'limestone',seq)


def lockstone(p,a):
    z=a.z+a.rise
    # 拱心上宽下窄，冠部向上阶梯退台，侧边压在两道券脸上。
    levels=[(-8,7.4,14,.8),(-7,8.6,15,1),(-3,8.6,15,1),(-2,7.9,14,1),
            (0,8,13,1),(17,10.2,14.5,1),(26,13,17.3,1.5),
            (29,14,18.8,1.2),(30,16,20.8,1),(32,17,21.8,.8),(34,17,21.8,.8),
            (35,15,19.5,.8),(38,15,19.5,.8),(39.6,13.4,18,.8)]
    pier_profile(p,a.x,z,levels,back=-.28)
    # 石钥中央埋入拱券的楔形芯材。
    p.extrude('limestone',[(188.7,z-1),(211.3,z-1),(213,z+36),(187,z+36)],-2.3,.3,.14)
    for side in (-1,1):
        acanthus(p,200+side*1.7,-14,z-1,side*7.8,27,3.4,side*5)
        acanthus(p,200+side*3,-14,z-2,side*6.8,17,3.4,side*3)
    acanthus(p,200,-14.8,z-5,0,32.5,6.8)
    # 卷尾悬挑和雕刻环。
    rail(p,'carved',195,205,z-5,[(13,0),(13,-4),(10,-6),(8,-6),(6,-4),(6,-1),(8,1),(8,4),(13,4)],.15)
    rail(p,'limestone',193,207,z,[(11,-3),(16,-4),(17,-5),(16.7,-7),(15.5,-8),(14,-9),
                                    (12,-9.7),(10,-10.7),(9,-11.5),(7,-11.5),(5,-10),(5,-7),(11,-7)],.11)


def meeting_sash(p,a):
    """提拉扇分前后两轨，两片玻璃及各自的压条随扇框独立收口。"""
    a.trim(p,'black',[(0,21),(.15,9.9),(1,9),(4,9),(4.8,9.8),(4.8,10.7),(5.5,10.7),
                       (5.8,11.1),(5.8,16.9),(6.6,16.9),(6.6,17.6),(5.7,17.6),(5.7,21)])
    a.trim(p,'bronze',[(5.66,13),(6.1,13),(6.25,13.2),(6.25,16.3),(5.66,16.3)])
    upper=BasketArch(sill=161.4)
    lower=Opening(200,220,50,178.6)
    for panel,y in [(upper,11.1),(lower,17.8)]:
        panel.trim(p,'black',[(5.75,y+5),(5.75,y+.48),(6.45,y),(9.55,y),(10,y+.46),
                               (10,y+1.15),(10.8,y+1.15),(11.23,y+1.56),(11.23,y+2.1),
                               (12.55,y+2.9),(12.55,y+5)])
        panel.trim(p,'iron',[(11.15,y+2),(11.5,y+1.85),(12.55,y+2.62),(12.95,y+3.62),
                              (12.95,y+3.85),(12.48,y+3.85),(12.42,y+2.95)])
        # 按玻璃净口切片，左右各自落入中挺企口。
        for s in [-1,1]:
            contour=[(panel.x+s*1.8,panel.sill+12.45),(panel.x+s*(panel.r-12.45),panel.sill+12.45)]
            contour.extend((xx,zz) for xx,zz in (panel.top(12.45) if s==1 else panel.top(12.45)[::-1])
                           if s*(xx-panel.x)>1.8)
            contour.append((panel.x+s*1.8,panel.ceiling(panel.x+s*1.8,12.45)))
            p.extrude('glass',contour,y+3.86,y+4.4,0)
        lo,hi=panel.sill+11.25,panel.ceiling(panel.x,11.2)
        stile=[(-2.7,5),(-2.7,3.6),(-2,2.6),(-1.8,.42),(-1.25,-.1),
               (1.25,-.1),(1.8,.42),(2,2.6),(2.7,3.6),(2.7,5)]
        p.extrude('black',[(200+dx,y+t) for dx,t in stile],lo,hi,.1,'Z')
    rail(p,'black',96,304,168,[(-11,0),(-13,0),(-13,4.5),(-11,5.3),(-8.2,5.3),
                                  (-7.5,4.8),(-7.5,2.8),(-9,2.8),(-9,1),(-10,0)])
    rail(p,'bronze',97,303,169.7,[(-7.3,.1),(-7.6,0),(-8,.1),(-8,.8),(-7.55,.85),(-7.3,.72)],.03)
    # 锁扣和短曲柄。
    p.extrude('bronze',[(195.3,165),(204.7,165),(206,166.2),(206,170.4),
                          (204.7,172),(195.3,172),(194,170.4),(194,166.2)],7,11.2,.14)
    for x in (196,204):
        p.rod('iron',(x,6.4,168.5),(x,7.3,168.5),.52,8,.07)
    p.rod('bronze',(200,4.1,168.7),(200,7.3,168.7),1.7,14,.1)
    p.extrude('bronze',[(198.5,168),(200,170.3),(207,166.6),(211,166.5),
                        (212,165),(211,164),(205.7,164.3)],3.5,5.2,.16)
    # 斜面泛水；后沿压入下轨。
    rail(p,'copper',95,305,50,[(-17,.2),(-17,4),(-13,4),(1,1.4),(3,1.4),(3,-.8),
                                (2.4,-.8),(2.4,.7),(1,.7),(-13,3.3),(-16,3.3),(-16,.2)],.07)


def curtain(p,a,side,width,gather):
    """纱帘沿上沿随拱形裁切，褶皱到束带处集中，底边有高低差。"""
    start=a.x+side*(a.r-3)
    rings=[]
    for f,w in [(0,.87),(.018,.88),(.12,.79),(gather-.025,.45),(gather,.41),
                (gather+.035,.44),(.54,.68),(.72,.88),(.94,1),(1,1)]:
        seq=[]
        for j in range(37):
            u=j/36
            phase=(u*6.5+.1*sin(7*u+side)+.17*sin(8*f+u*5+side))*pi*2
            x=start-side*width*w*u
            y=26.8+2.2*cos(phase)*(.7+.34*w)+.65*sin(5*f+4*u)
            top=a.ceiling(x,1.1)+.1
            hem=58.5+1.25*sin(j*.8+side)
            seq.append((x,y,hem+(top-hem)*f))
        rings.append(seq)
    # 褶面扭曲处，正反面必须使用一致的三角边，避免束帘内层翻穿外面。
    m,n=len(rings),len(rings[0])
    offset=m*n
    verts=[(x,y+t,z) for t in (0,.28) for row in rings for x,y,z in row]
    faces=[]
    for i in range(m-1):
        for j in range(n-1):
            k=i*n+j
            faces.extend(((k,k+1,k+n),(k+n,k+1,k+n+1)))
    faces.extend(tuple(index+offset for index in reversed(face)) for face in list(faces))
    boundary=list(range(n))+[i*n+n-1 for i in range(1,m)]+list(range(offset-2,offset-n-1,-1))
    boundary.extend(i*n for i in range(m-2,0,-1))
    faces.extend((q,r,r+offset,q+offset) for q,r in zip(boundary,boundary[1:]+boundary[:1]))
    p.mesh('fabric',verts,faces)
    z=58.5+gather*(a.z+a.rise-66)
    low,high=sorted((start-side*width*.53,start))
    rail(p,'bronze',low,high,z, [(-24,-2),(-23.5,-1.45),(-23.5,1.4),(-24,2),(-25,2),(-25,-2)],.08)


def reading_lamp(p):
    # 椭圆灯罩顺应窗台进深，车制铜脚、滚边与自发光乳色玻璃分别建模。
    x,y=242,31.3
    p.lathe('bronze',x,y,[(6.4,59),(6.8,59.5),(6.8,60.8),(6,61),(6,62),(4,63.1),
              (3.1,63.5),(2.8,64),(1.9,64.8),(1.6,66.8),(1.6,83.4),
              (2.4,84),(2.4,85),(2,85.4),(2,87),(3.3,90),(3.3,93.5)],18)
    for mat,prof in [('glow',[(16,90),(11.9,100),(9.9,110),(9.2,112)]),
                     ('bronze',[(16,89.2),(16.3,89.8),(16.1,90.7)]),
                     ('bronze',[(9.6,111.4),(9.7,112),(9.3,112.6)])]:
        rings=[]
        for r,z in prof:
            rings.append([(x+r*cos(t),y+.425*r*sin(t),z) for t in (2*pi*i/32 for i in range(32))])
        surface(p,mat,rings)
    p.lathe('bronze',x,y,[(1,111),(1,114),(1.7,115),(1.5,116.5),(.65,117)],12)
    for i in [-1,1]:
        p.rod('bronze',(x+i*15.9,y-.6,90.6),(x+i*9.3,y-.6,112),.38,7,0)


def dressing(p,a,interior):
    a.trim(p,'shadow',[(0,19.85),(0,40),(1,40),(1,19.85)])
    p.extrude('shadow',a.loop(.55),39,39.8,0)
    rail(p,'wood',91,309,59,[(-23,-8),(-39,-8),(-39,0),(-23,0),(-22,-1),(-22,-4),(-23,-4)])
    if interior==2:
        for z in range(174,287,6):
            r=min(a.r-3,sqrt(max(0,(a.radius-5)**2-(z+4-a.cz)**2)))
            rail(p,'wood',200-r,200+r,z,[(-25,-2.6),(-25.6,-3),(-29,2.6),(-28.4,3)],.08)
        for x in [119,281]:
            p.rod('fabric',(x,25,171),(x,25,273),.4,8,0)
        rail(p,'iron',95,305,170,[(-24,0),(-24,2),(-30,2),(-30,-.5),(-25,-.5)])
    else:
        curtain(p,a,-1,55 if interior==1 else 88,.33)
        curtain(p,a,1,41 if interior==1 else 68,.36)
        if interior==1:
            reading_lamp(p)


def segment(interior=1):
    p=Part('hud_segment','纽约砖楼 · 三心石拱与双轨提拉窗',RES,400)
    a=BasketArch()
    masonry(p,'brick',[a])
    dressed_arch(p,a)
    for side in (-1,1):
        engaged_jamb(p,a,side)
    drip_sill(p)
    lockstone(p,a)
    meeting_sash(p,a)
    if interior is not None:
        dressing(p,a,interior)
    return p


def lining(interior):
    """独立内衬与 segment(None) 共用同一原点。"""
    p=Part('hud_lining_'+str(interior),('低垂褶帘','束帘台灯','木百叶')[interior],RES,400,'mount')
    dressing(p,BasketArch(),interior)
    return p


def build():
    yield segment()

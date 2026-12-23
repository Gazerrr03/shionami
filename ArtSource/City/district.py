"""商业路口和背街。标牌和雨棚单独走透明图集，RGB 为表面色，A 为自发光权重。"""
from math import cos,sin,pi,tau

EXTRA = {
    "ribbon": ("连续幕墙", (400,40,400), True, "T02/T07"),
    "round": ("四分圆幕墙", (400,400,400), True, "T02/T04"),
    "gold": ("金色横窗", (400,40,400), True, "T02/T03"),
    "retail": ("商业橱窗", (400,40,400), True, "T01/T07"),
    "shutter": ("卷帘铺面", (400,40,400), True, "T07/T08"),
    "marquee": ("横向灯箱", (380,24,80), False, "RGBA"),
    "blade": ("竖向灯箱", (100,32,560), False, "RGBA"),
    "poster": ("跨层广告屏", (400,40,800), False, "RGBA"),
    "ac": ("空调外机", (96,44,70), False, "T07"),
    "pole": ("巷道电杆", (120,40,800), True, "T07"),
    "wire": ("下垂线束", (800,40,100), False, "-"),
    "rail": ("双横杆护栏", (200,16,90), True, "T07"),
    "light": ("悬臂信号灯", (360,48,570), True, "T08"),
    "road": ("道路面板", (400,400,16), True, "-"),
    "cross": ("斑马线", (400,400,1), False, "-"),
    "lane": ("车道虚线", (12,200,1), False, "-"),
    "tactile": ("导向铺装", (400,40,2), False, "T08"),
    "tree": ("行道树与树池", (320,320,640), True, "T02"),
    "bush": ("花池灌木", (112,112,84), False, "-"),
    "marker": ("立式导向灯牌", (86,36,440), False, "RGBA"),
    "lantern": ("巷口三联灯笼", (48,48,230), False, "T08"),
    "far": ("远景楼体分段", (1200,1200,1200), True, "T02"),
}
# 线性颜色。与同一张中灰色图相乘。
STEEL=(.095,.15,.23,0)
INK=(.027,.046,.085,0)
GLASS=(.052,.17,.32,.045)
ICE=(.23,.49,.69,.08)
LIT=(.99,.73,.42,.42)
LIGHT=(.91,.98,1,.86)
RED=(.94,.038,.069,.34)
MINT=(.04,.71,.74,.46)
NAVY=(.027,.058,.17,.08)
GOLD=(1,.55,.075,.16)
BASE=(.95,.94,.91,0)
COLORS = {"band": STEEL, "window": INK, "fin":STEEL, "post":STEEL, "portal":STEEL,
          "coping": STEEL,"hood":INK,"sign":MINT,"sill":STEEL,"seat":(.74,.47,.25,0),
          "kerb":(.65,.69,.75,0),"walk":(.61,.66,.72,0),"pot":STEEL,"corner":STEEL}

def sculpt(k,m):
    def box(col,*args):
        m.tint=col
        m.box(*args)

    def circle(axis,a,b,x,y,r,c,n=16):
        m.tint=c
        m.prism(axis,a,b,[(x+r*cos(tau*i/n),y+r*sin(tau*i/n)) for i in range(n)])

    if k in ("gold","retail","ribbon","shutter"):
        gold=k=="gold"
        shop=k=="retail"
        paint=(.98,.55,.14,0) if gold else INK if shop else STEEL
        box(INK,0,15,0,400,10,400)
        bottom,top=(100,302) if gold else (14,306) if shop else (36,350)
        box(paint,0,-5,0,400,30,bottom)
        box(paint,0,-5,top,400,30,400-top)
        if k=="shutter":
            for i in range(24):
                box((.24,.31,.42,0),0,-2,bottom+i*(top-bottom)/24,364,24,(top-bottom)/24-1)
            for x in (-191,191):
                box(INK,x,-5,bottom,18,30,top-bottom)
        else:
            n=4 if not gold else 3
            for i in range(n):
                mid=-200+(i+.5)*400/n
                shade = [LIT, (.76,.51,.29,.34), LIT, (.87,.7,.48,.36)][i] if shop else [GLASS,ICE,GLASS,GLASS][i]
                box(shade,mid,4,bottom,400/n-10,12,top-bottom)
                for j in (-1,1):
                    box(paint if gold else STEEL,mid+j*(200/n-2.5),-4,bottom,5,28,top-bottom)
                for z in ([68,248] if shop else [top-46]):
                    box(INK,mid,-6,z,400/n-10,8,6)
                if not shop:
                    m.tint=(.19,.34,.55,.065)
                    x=mid-400/n/2+6
                    m.prism(1,-3,-2,[(x,bottom+20),(x+30,bottom+20),(x+78,top-52),(x+48,top-52)])
    elif k=="round":
        def arc(inner,outer,z,h,col,first=0,last=12):
            m.tint=col
            coords=[]
            for r,steps in ((outer,range(first,last+1)),(inner,range(last,first-1,-1))):
                for i in steps:
                    a=pi+i*pi/24
                    coords.append((200+r*cos(a),200+r*sin(a)))
            m.prism(2,z,z+h,coords)
        arc(360,400,0,36,STEEL)
        arc(360,400,350,50,STEEL)
        for i in range(12):
            arc(365,389,36,314,[GLASS,GLASS,ICE,GLASS][i%4],i,i+1)
            a=pi+(i+.5)*pi/24
            circle(2,36,350,200+393*cos(a),200+393*sin(a),6,STEEL,8)
        arc(390,398,304,6,STEEL)
    elif k=="ac":
        box((.62,.66,.74,0),0,3,0,96,38,70)
        circle(1,-18,-16,-13,35,28,INK,24)
        circle(1,-19,-18,-13,35,9,STEEL)
        for i in range(-5,6):
            box((.52,.58,.64,0),-13,-20.5,34+i*5,56,3,1.4)
        for i in range(9):
            box(STEEL,33,-17,12+i*5,20,2,2)
    elif k=="pole":
        circle(2,0,800,0,0,16,STEEL)
        for z in (650,742):
            box(INK,0,0,z,120,40,12)
        for i in range(5):
            circle(2,20+i*24,32+i*24,0,0,17,GOLD)
    elif k=="wire":
        for y in (-18,18):
            for i in range(16):
                def p(j):
                    return -400+j*50,96-96*sin(pi*j/16)
                x,z=p(i)
                a,b=p(i+1)
                m.tint=INK
                m.prism(1,y-2,y+2,[(x,z),(a,b),(a,b+4),(x,z+4)])
    elif k=="rail":
        for x in (-92,92):
            circle(2,0,90,x,0,8,BASE)
        for z in (35,74):
            circle(0,-100,100,0,z,4,BASE)
    elif k=="light":
        circle(2,0,570,-156,0,12,INK)
        circle(2,0,65,-156,0,24,STEEL)
        box(STEEL,0,0,512,360,16,15)
        box(INK,108,0,432,144,32,70)
        for i,c in enumerate((RED,(.21,.12,.04,0),(.02,.17,.16,0))):
            circle(1,-24,-16,64+i*44,467,18,c)
        box(STEEL,-156,-16,200,32,16,65)
        box(MINT,-156,-22,208,22,4,25)
    elif k=="road":
        box((.105,.136,.19,0),0,0,0,400,400,16)
    elif k=="lane":
        box(BASE,0,0,0,12,200,1)
    elif k=="cross":
        for x in (-176,-88,0,88,176):
            box(BASE,x,0,0,48,400,1)
    elif k=="tactile":
        box(GOLD,0,0,0,400,40,1)
        for y in (-14,-5,5,14):
            box(GOLD,0,y,1,399,4,1)
    elif k=="lantern":
        for j in range(3):
            z=80*j
            circle(2,z,z+70,0,0,12,INK)
            m.tint=RED
            m.loft(2,[(z+a,[(r*cos(tau*i/20),r*sin(tau*i/20)) for i in range(20)])
                      for a,r in [(6,13),(14,21),(26,24),(44,24),(56,21),(64,13)]])
            for h in (18,50):
                circle(2,z+h,z+h+2,0,0,23,GOLD)
    elif k=="far":
        box((.23,.30,.41,0),0,0,0,1160,1160,1200)
        for f in range(3):
            for i in range(8):
                u=-525+150*i
                for s in (-1,1):
                    c = (.58,.71,.85,.26) if (i*3+f*5+s)%7 in (0,2) else GLASS
                    box(c,u,s*590,f*400+74,126,20,228)
                    box(c,s*590,u,f*400+74,20,126,228)
    elif k=="bush":
        for j in range(6):
            x,y=[(0,0),(22,0),(-22,0),(0,-22),(0,22),(0,0)][j]
            m.tint=[(.12,.41,.16,0),(.055,.28,.12,0),(.22,.56,.18,0)][j%3]
            z=34 if j<5 else 54
            m.loft(2,[(z+a,[(x+b*cos(tau*i/12),y+b*sin(tau*i/12)) for i in range(12)])
                      for a,b in [(-34,12),(-6,34),(17,30),(30,12)]])
    elif k=="tree":
        box(STEEL,0,0,0,152,152,22)
        circle(2,22,382,0,0,17,(.19,.12,.09,0))
        for i,(x,y,z,r) in enumerate([(0,0,443,160),(-42,-38,516,112),(46,35,532,108),
                                      (28,-52,410,96),(-58,30,389,94)]):
            m.tint=[(.038,.27,.15,0),(.09,.42,.19,0),(.19,.52,.21,0),(.04,.33,.18,0),(.04,.22,.135,0)][i]
            m.loft(2,[(z+a*r,[(x+b*r*cos(tau*j/12), y+b*r*sin(tau*j/12)) for j in range(12)])
                       for a,b in [(-1,.22),(-.65,.8),(-.1,1),(.48,.92),(.85,.57),(1,.16)]])
    else:
        raise KeyError(k)

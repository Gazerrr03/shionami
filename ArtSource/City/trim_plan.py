"""按 1:2 绘制带注释的分区设计图。仅需 Pillow 和 Windows 字体。"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[2]
rows = [
    (384,"预制墙板与基座","检修盖、对拉孔、压边与板缝"),
    (320,"横窗与幕墙裙板","蓝灰背板、压条、下缘阴影缝"),
    (256,"楼层腰线与压顶","三段退台，挑出下口做暗缝"),
    (256,"转角与洞口包边","中央折线对齐阳角，双侧留返边"),
    (192,"滴水窗台","外沿亮边，下侧留滴水槽"),
    (192,"路缘与街具","磨圆口沿、花池基座、长凳边线"),
    (128,"窗梃与窄框","百叶、竖梃、栏杆，沿长度展开"),
    (128,"分缝与防滑槽","铺装分隔、踏步前沿与导向带"),
    (192,"端盖与色板","阳角、门套、窗台、圆盖及两翼色板"),
]
assert sum(r[0] for r in rows) == 2048
s = 2
im = Image.new("RGB",(1920*s,1424*s),"#101925")
d = ImageDraw.Draw(im)
def box(x,y,w,h,c):
    d.rectangle((x*s,y*s,(x+w)*s-1,(y+h)*s-1),fill=c)
def line(p,c,w=1):
    d.line([(int(x*s),int(y*s)) for x,y in p],fill=c,width=w*s)
def text(x,y,t,size,c="#f1f6f9",f="msyhbd.ttc",a="lm"):
    d.text((x*s,y*s),t,font=ImageFont.truetype("C:/Windows/Fonts/"+f,size*s),fill=c,anchor=a)
mint = "#58e6d9"
muted = "#a4b7cd"
gold = "#ffc46a"
mono = "consolab.ttf"
text(76,64,"CITY   /   MATERIAL STUDY                                      02    —    STRIP LAYOUT",22,mint,mono)
text(72,138,"商业街区   /   Trim Sheet 分区规划",54)
text(1844,67,"2048 × 2048 px     •     512 px/m",24,muted,mono,"rm")
text(1844,139,"规划图    /    非材质贴图",26,gold,"msyhbd.ttc","rm")
x0,y0 = 115,251
text(115,213,"U   →     4 m 循环",21,mint)
text(627,213,"1024",19,muted,mono,"mm")
text(1137,213,"2048 px",19,muted,mono,"rm")
text(1193,213,"编号",20,muted)
text(1270,213,"用途与截面",20,muted)
text(1844,213,"像素行  /  名义宽度",20,muted,"msyhbd.ttc","rm")
start = 0
for i,(height,title,info) in enumerate(rows,1):
    y = y0+start//2
    h = height//2
    box(115,y,1024,h,"#273746")
    box(115,y+4,1024,h-8,"#485b70")
    def strip(a,b,c):
        box(115,y+4+(h-8)*a,1024,(h-8)*(b-a),c)
    if i==1:
        for a,b,c in [(0,.07,"#8ca6ba"),(.09,.91,"#162e45"),(.12,.88,"#c4d2da"),(.15,.85,"#738796"),(.19,.81,"#9eafba"),(.93,1,"#abcad4")]:
            strip(a,b,c)
        for j in range(4):
            box(115+j*256,y+32,3,h-64,"#122f41")
            for x in (128+j*256,356+j*256):
                for z in (y+41,y+h-41):
                    d.ellipse(((x-4)*s,(z-4)*s,(x+4)*s,(z+4)*s),fill="#465766")
    elif i==2:
        strip(0,.94,"#314965")
        for j in range(8):
            x=115+128*j
            box(x,y+16,124,h-42,"#456080" if j%2 else "#4e6987")
            box(x,y+16,3,h-42,"#7593ac")
            line([(x+8,y+h-35),(x+46,y+24)],"#587798",4)
        strip(.88,.92,"#152332")
        strip(.94,1,"#8497ac")
    elif i==3:
        for a,b,c in [(0,.4,"#bcccd3"),(.4,.47,"#687e95"),(.47,.71,"#8ea3b3"),(.71,.88,"#223448"),(.92,1,"#748494")]:
            strip(a,b,c)
    elif i==4:
        strip(0,.46,"#b7c6d1")
        strip(.46,.5,"#f1f9ff")
        strip(.5,.97,"#7287a0")
        for j in range(32):
            box(115+32*j,y+h/2,20,2,"#ffce79")
    elif i==5:
        for a,b,c in [(0,.54,"#b0bfcb"),(.54,.63,"#dfeaf0"),(.63,.72,"#768b9b"),(.72,.85,"#223145"),(.85,1,"#839aa9")]:
            strip(a,b,c)
    elif i==6:
        strip(.06,.94,"#8d9ca7")
        strip(.06,.23,"#becdd4")
        strip(.23,.32,"#aabac3")
        for j in range(4):
            box(115+j*256,y+4,5,h-8,"#304155")
    elif i==7:
        strip(.08,.92,"#253854")
        strip(.15,.41,"#657c91")
        strip(.49,.76,"#8195a9")
        strip(.76,.84,"#b1c8d2")
    elif i==8:
        strip(0,1,"#657888")
        strip(.19,.82,"#1e2c3d")
        strip(.33,.58,"#ff974d")
        strip(.4,.52,"#ffe4b1")
    else:
        for j in range(4):
            x=115+256*j
            box(x+6,y+6,244,h-12,"#32465b")
            if j==3:
                sample=Image.open(root/"ArtSource/City/T_City_Trim_Color.png").convert("RGB")
                for n in range(30):
                    px=1562+360*(n//20)+36*(n%4)
                    py=1880+36*((n%20)//4)
                    box(x+(px-1536)//2-7,y+(py-1856)//2-7,14,14,sample.getpixel((px,py)))
            for k in range(3):
                if j==3:
                    r=31-k*8
                    d.ellipse(((x+128-r)*s,(y+48-r)*s,(x+128+r)*s,(y+48+r)*s),outline="#a3bacb",width=4*s)
                else:
                    pts=[[(95,74),(95,20),(163,20)],[(95,20),(163,20),(163,74)],[(83,24),(168,24),(168,64),(83,64),(83,24)]][j]
                    line([(x+a+(k*9 if j==0 else -k*9),y+b+k*8) for a,b in pts],"#b0c4d1",4)
    text(93,y+1,str(start),18,muted,mono,"rm")
    line([(1189,y),(1844,y)],"#344558")
    mid=y+h/2
    text(1193,mid,"T%02d"%i,24,gold if i==9 else mint,mono)
    text(1270,mid-13,title,23)
    text(1270,mid+15,info,18,muted,"msyh.ttc")
    text(1844,mid-13,f"{start}–{start+height-1}",21,"#e7eef2",mono,"rm")
    text(1844,mid+15,f"{height/5.12:g} cm",19,muted,mono,"rm")
    start += height
text(93,y0+1024,"2048",18,muted,mono,"rm")
text(76,1330,"采样规则",22,mint)
text(217,1330,"T01–T08 沿 U 连续循环，上下各延展 8 px。T09 四格独立，每格 512 × 192 px，四周延展 12 px。",22,"#d8e4ed","msyh.ttc")
text(76,1379,"材质约定",22,gold)
text(217,1379,"大面采样四方连续底图，收边在同一材质内切换条带。招牌与雨棚共用独立 RGBA 图集。",22,"#d8e4ed","msyh.ttc")
im.resize((1920,1424), Image.Resampling.LANCZOS).save(root/"Docs/Validation/CityTrimPlan.png")

# 用相同坐标并列展示真实的 Blender 输出和两张数据图。
board=Image.new("RGB",(2000,824),"#101925")
pen=ImageDraw.Draw(board)
def label(x,y,t,n,color,font="msyhbd.ttc"):
    pen.text((x,y),t,fill=color,font=ImageFont.truetype("C:/Windows/Fonts/"+font,n))
label(46,24,"商业街区   /   Trim Sheet 烘焙对照",36,"#eff5ff")
label(1490,38,"CYCLES    /    2048 × 2048    /    4 m",21,mint,mono)
for j,(path,title) in enumerate([("high","01    高模 · 斜视"),("Trim_Normal_DX","02    切线空间法线 · DirectX"),("Trim_AO","03    环境遮蔽 · AO")]):
    x=46+644*j
    label(x,99,title,23,mint)
    src=Image.open(root/("ArtSource/City/"+path+".png")).convert("RGB")
    board.paste(src.resize((620,620),Image.Resampling.LANCZOS),(x,146))
label(46,780,"T01–T08 沿 U 循环。T09 端盖区的左右色板位于圆盖两翼，烘焙前保留平面，避免金属色块采到倒角法线。",19,"#b7c8dc","msyh.ttc")
board.save(root/"Docs/Validation/CityBake.png")

"""招牌与雨棚的独立 RGBA 图集坐标。左上为像素原点，像素范围含首不含尾。"""
from pathlib import Path

ATLAS = {
    "poster": (24,24,800,1576),
    "blade": (832,24,1104,1548),
    "marker": (1136,24,1416,1456),
    "sign": (24,1608,800,1800),
    "marquee": (832,1592,2024,1844),
    "hood": (1450,24,2024,1300),
    "valance": (24,1876,2024,2026),
}
SPLIT = set(ATLAS)-{"valance"}


def paint():
    from PIL import Image,ImageDraw,ImageFont
    atlas=Image.new("RGBA",(2048,2048),(0,0,0,0))
    d=ImageDraw.Draw(atlas)
    night="#0c1b39"
    red="#f53148"
    teal="#038c9c"
    aqua="#43e3d0"
    sun="#ffb44b"
    white="#fff9e7"

    def label(x,y,txt,size,c=white,cn=False):
        face="msyhbd.ttc" if cn else "bahnschrift.ttf"
        d.text((x,y),txt,c,font=ImageFont.truetype("C:/Windows/Fonts/"+face,size),anchor="mm")
    def band(x,y,w,h,c):
        d.rectangle((x,y,x+w-1,y+h-1),c)
    def panel(k,r,c):
        x,y,a,b=ATLAS[k]
        d.rounded_rectangle((x,y,a-1,b-1),r,c)
    panel("poster",42,night)
    label(408,135,"N A M I    /    0 8",66)
    band(83,222,654,5,aqua)
    d.ellipse((95,307,727,939),red)
    for i in range(6):
        band(98,785+i*30,628,5+i*2,night)
    d.polygon([(58,986),(272,546),(425,779),(542,679),(759,986)],sun)
    d.polygon([(58,995),(246,789),(337,877),(548,591),(761,995)],teal)
    d.polygon([(387,810),(548,591),(605,700),(552,673),(525,727),(508,698)],white)
    for i in range(5):
        band(56,960+20*i,710,6+i,night)
    label(412,1140,"潮    汐",146,white,True)
    label(412,1302,"SOUND   FESTIVAL",68,aqua)
    band(92,1410,640,96,red)
    label(412,1458,"BAY     /     08     +     LIVE",46)
    panel("blade",45,red)
    d.rounded_rectangle((848,40,1087,1531),31,outline=white,width=6)
    for i,char in enumerate("星海映画"):
        label(968,307+i*263,char,175,white,True)
    label(968,131,"H O S H I",42)
    label(968,1370,"8 F",76)
    band(891,1449,154,9,sun)
    panel("marker",32,night)
    band(1150,92,252,212,aqua)
    label(1276,194,"24",136,night)
    for i,char in enumerate("東通商店"):
        label(1276,460+i*229,char,164,aqua,True)
    label(1276,1337,"EAST",70)
    panel("marquee",44,teal)
    for i in range(3):
        d.polygon([(895+i*48,1784),(946+i*48,1650),(979+i*48,1650),(928+i*48,1784)],aqua)
    label(1360,1719,"M O R I",149)
    label(1821,1718,"森  町",111,white,True)
    panel("sign",35,"#e36332")
    label(412,1701,"K    I    S    S    A",98)
    for i in range(16):
        c=white if i%2 else red
        band(1450,24+i*80,574,80,c)
        x=24+125*i
        band(x,1876,125,82,c)
        d.pieslice((x,1896,x+124,2022),0,180,c)
    band(1450,1304,574,16,night)
    band(1474,1370,510,140,night)
    atlas.save(Path(__file__).with_name("T_City_Signs.png"))


def patch(n,x,y,half):
    """纯色岛复用同一块安全区，三角和四边面都具有可量化的 UV 面积。"""
    assert n in (3,4)
    return [((x+i*half)/2048,1-(y-j*half)/2048)
            for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))[:n]]


def face_uv(k,verts,normal,w,d,h):
    # 以整面定区，防止薄边在两个图集区域之间跳跃。
    if k=="hood" and abs(normal.z)>.8 and min(p.z for p in verts)>.24:
        region="hood"
        coords=[(p.y*100/d+.5,p.x*100/w+.5) for p in verts]
    elif k=="hood" and abs(normal.y)>.8 and max(p.y for p in verts)<-.701:
        region="valance"
        coords=[(p.x*100/w+.5,(46-p.z*100)/24) for p in verts]
    elif k!="hood" and abs(normal.y)>.8:
        region=k
        coords=[(.5+(-1 if normal.y>0 else 1)*p.x*100/w,1-p.z*100/h) for p in verts]
    else:
        return patch(len(verts),1728,1440,40)
    left,top,right,bottom=ATLAS[region]
    return [((left+1+a*(right-left-2))/2048,1-(top+1+b*(bottom-top-2))/2048) for a,b in coords]


if __name__=="__main__":
    paint()

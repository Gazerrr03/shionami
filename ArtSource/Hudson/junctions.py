"""哈德逊书店分层收口。开间 400，端墙厚 30，同一剖面连续扫过承台、45 度斜接及山墙。"""
from hudson import Part
from math import hypot
from mouldings import loft, dado, fascia
import mouldings,storefronts

END=30
BAY=400
WALL=800
# 34 cm 半宽的雕花柱头，板座再向外放 1 cm。斜肩于消防梯锚件前收回。
STATIONS=[(0,1),(35,1),(35.6,.95),(38.4,.05),(39,0),
          (361,0),(361.6,.05),(364.4,.95),(365,1),(400,1)]
def section(sh):
    # 原型均由 X 向挤出生成。把前端的半圈转成 (外挑, 标高) 断面。
    mat,v,_,r,_=sh
    n=len(v)//2
    assert all(abs(x-v[0][0])<1e-5 for x,y,z in v[:n])
    return mat,[(-y,z) for x,y,z in v[:n]],r
def project(role,d,z):
    if role=='course':
        t=8.45 if z<=-8 else (1.7+6.75*(-z/8) if z<0 else 1.7+3.6*max(0,(z-8)/11))
    elif role=='apron':
        t=3.6*min(1,max(0,z/8))
    elif role=='roof':
        t=7.6*min(1,max(0,(1-z)/16))
    else:t=0
    return t*max(0,min(1,d/15))

def finished_section(prof,role,k,r):
    """先对二维断面做圆角，再扫掠。避免 Blender 受整件最短边限制，分别夹小两边的角半径。"""
    raw=[(d+k*project(role,d,z),z) for d,z in prof]
    pts=[]
    for j,(d,z) in enumerate(raw):
        a,b=raw[j-1]
        c,e=raw[(j+1)%len(raw)]
        left,right=hypot(a-d,b-z),hypot(c-d,e-z)
        d0,z0=prof[j]
        a0,b0=prof[j-1]
        c0,e0=prof[(j+1)%len(raw)]
        dot=(a0-d0)*(c0-d0)+(b0-z0)*(e0-z0)
        # 三点共线时再检查抬高后的轮廓。去掉冗余中点，斜切端面不会三角化出零面积 UV。
        if dot<0 and abs((a0-d0)*(e0-z0)-(c0-d0)*(b0-z0))<1e-8:
            ha,hb,hc=[project(role,q,h) for q,h in [(a0,b0),(d0,z0),(c0,e0)]]
            if abs((ha-hb)*(e0-z0)-(hc-hb)*(b0-z0))<1e-8:continue
        if dot < -.87*hypot(a0-d0,b0-z0)*hypot(c0-d0,e0-z0) or not r:
            pts.append((d,z))
            continue
        rad=min(.12,r,.29*left,.29*right)
        for t in (0.,.5,1.):
            u,v=(1.-t)**2*rad/left,t*t*rad/right
            pts.append((d+(a-d)*u+(c-d)*v,z+(b-z)*u+(e-z)*v))
    return pts

def front(p,sh,role):
    mat,prof,r=section(sh)
    rings=[[(x,-d,z) for d,z in finished_section(prof,role,k,r)] for x,k in STATIONS]
    loft(p,mat,rings)

def turn(p,sh,role,z0,sign,depth=WALL):
    """以墙角为折点。外轮廓按各自挑出量延长，在斜切线上共用一圈顶点。"""
    mat,prof,r=section(sh)
    if role!='shop':
        prof=finished_section(prof,role,1,r)
        r=0
    prof=[(d,z+z0) for d,z in prof]
    # 承托净深延伸到转角。楼层泛水沿侧墙缩进，保持相同标高和逐段坡向。
    rings=[[(0,-d,z) for d,z in prof],
           [(sign*(END+d),-d,z) for d,z in prof]]
    if role=='shop':
        # 店面铁梁只回到第一道分缝。背面伸入砌体的部分也保留 45 度接缝。
        for y,k in ((33,1),(39,1),(45,.85),(54,.14),(55,.03)):
            rings.append([(sign*(END+k*d),y,z) for d,z in prof])
    else:
        scale={'apron':.48,'course':.46,'roof':.29}[role]
        for y,k in ((32,1),(42,1),(45,.976),(50,(1+scale)*.5),(55,scale+.024),(58,scale),(depth,scale)):
            rings.append([(sign*(END+k*d),y,z) for d,z in prof])
    loft(p,mat,rings,bevel=min(r,.066))

def members(roof):
    course=mouldings.course()
    apron=mouldings.apron()
    # 以同一截面计算正立面和侧向收边。段间留出柱上整石承托。
    originals=course.shells[:2],apron.shells[:2],roof.shells[1:3]
    course.shells=[]
    apron.shells=[]
    roof.shells=roof.shells[:1]+roof.shells[3:]
    for p,role,sections in zip((course,apron,roof),('course','apron','roof'),originals):
        for sh in sections:front(p,sh,role)
    for i in range(12):
        x=50+i*25
        fascia(course,'carved',x+1.6,x+23.4,[(-17,16.75),(-17,21.64),(-16.6,22.22),
            (-9.3,22.22),(-8.4,21.32),(-8,16.75)],.16)
    return course,apron,roof,originals

def bearing():
    p=Part('hd_impost','壁柱轴线的整石承托','residential',72,'mount',10)
    # 仅占有石腰线中间的浅浮雕带，上下床面保留完整线脚。
    fascia(p,'limestone',-34.9,34.9,[(-17.4,25.15),(-17.4,29.21),(-16.9,29.9),
            (-16.2,30.1),(-10.3,30.1),(-9.2,29.66),(-8.35,28.1),(-8.35,25.1)],.16)
    return p

def capital_seat():
    p=mouldings.pier()
    p.shells=[sh for sh in p.shells if max(v[2] for v in sh[1])<=286.001]
    # 顶部承肩按切平后的柱头下口放出。底座深 20 cm，落在加宽至 23 cm 的承台内。
    dado(p,'limestone',0,[(286,24,12,.61),(287.7,26.3,14,.8),(288.9,26.3,14,.8),
       (289.5,25.4,13.4,.8),(290.1,25.4,13.4,.8),(291.4,26,15,.85),(292.1,27.3,18.2,.9),
       (292.8,28.2,20.3,1),(293.1,29.9,22.5,1),(293.6,30.15,23.5,1),
       (294.63,30.15,23.5,1),(295,29.88,23.2,1)],.08)
    return p

def return_part(sign,originals,tiers=3,depth=WALL,shop=True):
    roof_z=360*(tiers+1)
    floors=range(720,roof_z,360)
    p=Part('hd_return_'+('l' if sign<0 else 'r'),'端墙整层回折及店头抱角','residential',30,'mount',roof_z+112)
    # 同样从店头件读取三道原剖面，取消旧山墙中居中的短直条。
    if shop:
        head=Part('hd_probe','店头截面','residential',BAY)
        storefronts.head(head,None)
        beam=[sh for sh in head.shells if max(v[0] for v in sh[1])-min(v[0] for v in sh[1])>399.98]
        assert len(beam)==3,len(beam)
        for sh in beam:turn(p,sh,'shop',0,sign)
    for sh in originals[1]:turn(p,sh,'apron',360,sign,depth)
    for z in floors:
        for sh in originals[0]:turn(p,sh,'course',z,sign,depth)
    for sh in originals[2]:turn(p,sh,'roof',roof_z,sign,depth)
    # 端部隅石有交替长短的侧向搭口。最后一皮平接店头梁底。
    for j in range(7 if shop else 0):
        z=j*41
        length=44 if j%2==0 else 33
        plan=[(0,-13.7),(sign*34.1,-13.7),(sign*35.65,-12.15),(sign*35.65,length-1),
              (sign*34.65,length),(sign*29.94,length),(sign*29.94,0),(0,0)]
        p.extrude('limestone',plan,z+.07 if j else 0,z+40.93 if j<6 else 287,.38,'Z')
    for z in floors:
        # 装饰带在角上留一块整石，端部绕至侧面。与正立面承托齐平。
        profile=[(25.15,-17.4),(29.21,-17.4),(29.9,-16.9),(30.1,-16.2),(30.1,-10.3),
                 (29.66,-9.2),(28.1,-8.35),(25.1,-8.35)]
        loft(p,'limestone',[[(sign*34.9,-d,z+t) for d,t in profile],
             [(sign*(END+d),-d,z+t) for d,t in profile],
             [(sign*(END+d),23,z+t) for d,t in profile]],bevel=.13)
    # 端角与山墙的檐下齿饰在最外齿后转向。只沿全深段布置。
    teeth=[(roof_z+65,18),(roof_z+65,27),(roof_z+66.8,28.5),(roof_z+68.2,28.5),(roof_z+68.2,18)]
    for j in range(4):
        x=sign*(6.25+12.5*j)
        fascia(p,'iron',x-4.25,x+4.25,teeth,.12)
        y=36-12.5*j
        p.extrude('iron',[(sign*(END+d),h) for h,d in teeth],y-4.25,y+4.25,.12)
    return p
def back_corner(sign,sections,tiers=3,depth=WALL):
    """侧墙和后墙沿同一剖面的斜接缝拼装。"""
    p=return_part(sign,sections,tiers=tiers,depth=depth)
    for i,(mat,v,faces,b,s) in enumerate(p.shells):
        p.shells[i]=(mat,[(x,depth+sign*x-END if abs(y-depth)<.001 else y,z) for x,y,z in v],faces,b,s)
    return p

def back_course(sections,tiers=3,depth=WALL):
    p=Part('hd_back_course','背墙层间承托与压顶','residential',1660,'mount',360*(tiers+1)+112)
    for mat,vs,_,b,_ in back_corner(1,sections,tiers,depth).shells:
        face=[(x-END,z) for x,y,z in vs if abs(y-(depth+x-END))<.001]
        if not face:continue
        loft(p,mat,[[(x+s*d,-d,z) for d,z in face] for x,s in ((-END,-1),(BAY*4+END,1))],bevel=b)
    return p

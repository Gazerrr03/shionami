"""石灰岩老楼 · 斯普林街 482 号。沿街 -Y，厘米制开间，独立门厅和双层陈列橱窗。"""
from math import cos,sin,pi
from hudson import Part
import facades as fa
import storefronts as st
import ironworks as iw
import junctions as joint
import mouldings as mo
import stage

SHOTS=[
    ('Limestone',(-4.4,-42.5,5.6),(8.20,.82,5.6),64,1860,1690,.15),
    ('LimestoneDetail',(-1.55,-8.8,6.3),(4.03,-.07,7.17),45,1248,1720,.146),
    ('LimestoneStore',(10.77,-13.7,1.67),(6.1,0,1.68),46,1056,1712,.018),
    ('LimestoneRear',(30,32,29),(8,4,8),42,1320,1480,-.012)]
HEIGHT=1800
FRONTS=(0,400,800,1200)
LEVELS=(360,720,1080,1440)

def perfume(p,x,y,z,j):
    """旋压黄铜瓶盖坐在带肩的棱面瓶身上，浅色标签套在瓶身外圈。"""
    r,h,n=((3.1,12.6,12),(4.35,10.6,8),(2.65,14,14),(3.6,12,10))[j%4]
    mat=('wood','black','copper','evergreen')[j%4]
    p.lathe(mat,x,y,[(r*.83,z),(r*.97,z+.47),(r,z+1),(r,z+h-3.8),
            (r*.96,z+h-2.98),(r*.49,z+h-1.43),(r*.43,z+h),(r*.38,z+h+.45)],n)
    p.lathe('limestone',x,y,[(r+.046,z+2.34),(r+.046,z+h-4.38)],n)
    p.lathe('bronze',x,y,[(1.59,z+h),(1.8,z+h+.38),(1.84,z+h+1.26),(1.6,z+h+1.5)],12)
    p.lathe('black',x,y,[(r*.59,z+h+1.49),(r*.64,z+h+1.8),(r*.64,z+h+4.7),(r*.46,z+h+5.1)],n)

def vitrine(p,x,y,z,j):
    """陈列台含踢脚、包口、斜边石台面和内凹黄铜底座。"""
    r=29-j*2
    p.lathe('bronze',x,y,[(r*.9,z),(r*.92,z+1.2),(r*.92,z+2.9),(r*.85,z+3.5)],32)
    p.lathe('wood',x,y,[(r*.85,z+3.5),(r*.85,z+6),(r*.82,z+6.5),(r*.82,z+34),
            (r*.85,z+34.55),(r*.85,z+37.5)],32)
    p.lathe('limestone',x,y,[(r*.9,z+37.5),(r,z+38.1),(r,z+42),(r*.96,z+43)],32)
    for k,(dx,dy) in enumerate(((-10,-7),(0,-7),(10,-7),(-5,5),(5,5))):
        perfume(p,x+dx,y+dy,z+43,k+j)

def window():
    p=Part('spring_window','香氛店 · 弧角展示台与黄铜搁板','retail',400)
    st.head(p,None)
    st.riser(p,18,382,4)
    st.casing(p,18,382,55,176)
    st.sash(p,18,382,55,246,3,2,w=7)
    st.lintel(p,18,382,246)
    st.sash(p,18,382,253,287,2.25,4,w=4.8)
    st.letters(p,'IRIS','leafgold',200,5.91,165,17.5)
    for i,x in enumerate((94,200,306)):
        st.hanging_lamp(p,x,59,58+(13 if i%2 else 0))
        st.frame(p,'bronze',x-48,x+48,72,235,170,1.71,.86,5)
        st.field(p,'wood',x-46.2,x+46.2,73.84,233.19,171,1.5)
        vitrine(p,x,55,59,i)
        for u in (x-43,x+43):
            p.rod('bronze',(u,129,59),(u,129,271),1.02,10)
        for k,z in enumerate((90,128,166)):
            st.mould(p,'bronze',x-46,x+46,z,[(170,0),(129,0),(127,1.3),(127,3.44),(128,4),(170,4)],.09)
            p.box('glow',(x-42,131,z-.32),(x+42,132,z),.06)
            for t in range(5):
                if t!=3 or (i+k)%2:perfume(p,x+(t-2)*13,139.5,z+4,i+t+2*k)
    return p

def address(p):
    """嵌于门楣玻璃的铜制门牌数字。"""
    for x,paths in [(174,[[(12,0),(12,20),(1,7),(16,7)]]),
        (194,[]),(213,[[(1,17),(4,20),(11,20),(14,17),(14,14),(1,.5),(15,.5)]])]:
        for path in paths:st.strap(p,'leafgold',[(x+u,4.72,263+v*.89) for u,v in path],.67,1.7,'Y')
    for h,w,r in ((276.72,5.5,4.49),(267.26,6.48,5.05)):
        st.ellipse(p,'leafgold',200,4.72,h,w,r,.72,1.52,n=20)

def portal(shop):
    p=Part('spring_atelier' if shop else 'spring_hall','香氛店双开门' if shop else '482 号公寓门厅','retail',400)
    st.head(p,'IRIS' if shop else None)
    for i,(x,X,c) in enumerate(((18,88,99),(312,382,301))):
        st.cast_post(p,c,True)
        if shop:
            st.riser(p,x,X,1)
            st.sash(p,x,X,55,250,1.5)
            st.casing(p,x,X,55,99)
            st.hanging_lamp(p,(x+X)/2,52,64)
            vitrine(p,(x+X)/2,47,59,i+1)
        else:
            st.plinth(p,'limestone',x,X,0,[(0,-11.3,0),(3,-11.3,0),(5,-10,0),(30,-10,0),(32,-9,0)])
            st.plinth(p,'black',x,X,32,[(0,-9,0),(3,-9,0),(4,-6,0),(209,-6,0),(211,-8,0),(218,-8,0)])
            for a,b in ((37,77),(82,236)):
                st.frame(p,'iron',x+4,X-4,a,b,-6,6,3.5,1)
                st.field(p,'black',x+10,X-10,a+6,b-6,-5.97,2.6)
            for z in (57,213):st.rosette(p,(x+X)/2,-8.4,z,7,'bronze')
    st.lintel(p,18,382,250)
    st.sash(p,18,382,257,287,2,4 if shop else 1,w=4)
    if not shop:address(p)
    st.fit_pair(p,93 if shop else 0)
    # 门斗后半段有实体顶棚、两级天花线、侧向护墙板和照明。
    floor='stone' if shop else 'wood'
    p.box(floor,(88,17,-4),(312,298,.08),.1)
    p.box('wood',(88,18,250),(312,298,261),.1)
    for x in (95,305):
        st.stile(p,x-6.6,x+6.6,0,250,30,298,'wood',False)
    p.box('wood',(88,278,.08),(312,294,250),.2)
    for x in (120,200,280):
        st.frame(p,'bronze',x-24,x+24,43,215,277,3,1.2,1.4)
        st.field(p,'wood',x-21,x+21,46,212,277,2.4)
    for y in (84,208):st.hanging_lamp(p,200,y,22,250)
    if shop:
        st.letters(p,'IRIS','leafgold',200,274.51,141,18)
        st.mould(p,'wood',118,282,0,[(193,0),(243,0),(243,102),(191,102),(190,98),(193,95)],.16)
        st.mould(p,'limestone',114,286,102,[(188,0),(187,1),(187,6),(243,6),(243,0)],.32)
        for j in range(6):perfume(p,140+12*j,205,108,j)
    else:
        for j in (0,1):
            for k in range(6):
                st.field(p,'bronze',29+j*24,49+j*24,112+k*7,118+k*7,-8.4,1.36)
    return p


def pediment(p):
    """连体三角山花，山墙轮廓、斜向齿饰和中央莨苕叶浮雕。"""
    fa.rail(p,'limestone',44,356,272,[(0,0),(10,0),(12,1.3),(12,4),(17,5),(17,6.75),
             (14,7.5),(14,9),(19,10.9),(21,11.6),(22.65,13),(22.65,16),(20.6,17),(0,17)],.12)
    p.extrude('carved',[(51,289),(200,327),(349,289)],-6.8,.1,.32)
    # 中心线三点截面顺坡相交，斜脊上部以整石收尖。
    ridge=[(7,-.2),(11,0),(12,1),(12,3),(14,4),(18.8,5),(19.4,6.3),(19.4,8),
           (21,8.6),(21,10),(22.3,11.1),(22.3,13),(21,14),(0,14),(0,0)]
    mo.loft(p,'limestone',[[(x,-d,z+t) for d,t in ridge] for x,z in ((44,284.5),(200,324),(356,284.5))],bevel=.11)
    for s in (-1,1):
        for j in range(11):
            x=200+(15+11.3*j)*s
            z=324-abs(x-200)*39.5/156
            p.extrude('limestone',[(x+s*u,z+v-u*39.5/156) for u,v in ((-3.4,-4.25),(3.4,-4.25),(3.4,.48),(-3.4,.48))],
                      -10.1,-6.6,.18)
        for j,(dx,dz,w) in enumerate(((31,15,4.7),(54,10,5.4),(73,4,4))):
            fa.acanthus(p,200+s*(13+j*11),-9,295-j*.71,dx*s,dz,w,1.4)
    fa.rosette(p,'limestone',200,-7.2,304,12.7)

def level_z(z,kind):
    # 扇框、砌体洞口及窗帘统一按洞口标高映射，窗台和楼层节点不动。
    if kind=='temple':
        if z<=175:return z
        if z<=338:return 175+(z-175)*.603
        return 175+163*.603+(z-338)*(360-175-163*.603)/22
    if kind=='tall' and 175<z<297:
        return 175+(z-175)*.764 if z<=251 else 297-(297-z)*(122-76*.764)/46
    return z

def upper(kind,lining=None):
    p=Part('spring_'+kind+('' if lining is None else '_lining'+str(lining)),
           ('三角楣' if kind=='temple' else '石灰岩拱券')+('内衬' if lining is not None else '提拉窗'),
           'residential',400,'mount' if lining is not None else 'bay')
    a=fa.BasketArch()
    if lining is not None:
        fa.dressing(p,a,lining)
    else:
        fa.masonry(p,'stone',[a])
        fa.dressed_arch(p,a)
        for s in (-1,1):fa.engaged_jamb(p,a,s)
        fa.drip_sill(p)
        fa.meeting_sash(p,a)
        if kind=='temple':fa.lockstone(p,a)
    p.shells=[(m,[(x,y,level_z(z,kind)) for x,y,z in v],f,r,l) for m,v,f,r,l in p.shells]
    if kind=='temple' and lining is None:pediment(p)
    return p

def round_order():
    """半圆式附柱的三段收分鼓节，连续槽线转接上下方形束带。"""
    p=joint.capital_seat()
    p.key='spring_drum'
    p.title='石灰岩半圆附柱'
    p.shells=[sh for sh in p.shells if max(v[2] for v in sh[1])<=48.001 or min(v[2] for v in sh[1])>=285.99]
    for a,b in ((48,128),(128,208),(208,286)):
        rings=[]
        for z,cut in ((a,.46),(a+.46,0),((a+b)*.5,0),(b-.46,0),(b,.46)):
            f=(z-48)/238
            width=23.95-.91*sin(f*pi)-cut
            depth=11.74+6.56*min(1,(z-48)/9,(286-z)/8)-cut
            row=[(-width,.022),(-width,-3.4)]
            for i in range(89):
                t=pi*(i+1)/90
                rr=1-.049*sin(11*t)**2
                row.append((-width*rr*cos(t),-3.4-(depth-3.4)*rr*sin(t),z))
            rings.append([(*pt,z) for pt in row[:2]]+row[2:]+[(width,-3.4,z),(width,.022,z)])
        mo.loft(p,'limestone',rings)
    return p

def secondary(side,ground):
    """侧墙或背墙单元的洞口、压条、后退玻璃和室内遮挡。"""
    p=Part('spring_'+('flank' if side else 'rear')+('_base' if ground else '_upper'),
           '石砌侧墙实窗' if side else '内院墙窗','residential',400)
    a=fa.Opening(200,130,95 if ground else 68,254)
    fa.masonry(p,'stone',[a],0,30)
    fa.glass(p,a,columns=2,offsets=(.5,))
    fa.sill(p,a,extent=18)
    fa.stone_lintel(p,a,20,16)
    for s in (-1,1):
        x=200+s*65
        p.extrude('limestone',[(x+s*u,y) for u,y in ((0,.3),(0,-3),(1,-3.8),(2,-3.8),
                     (3,-2.1),(8,-2.1),(11,-4.5),(13,-4.5),(13,.3))],a.sill,254,.11,'Z')
    fa.blind_slats(p,a,.37 if side else .52)
    p.extrude('shadow',a.loop(-.05),30,31,.08)
    if ground:
        fa.rail(p,'limestone',0,400,0,[(0,0),(6,0),(6,3),(5,4),(5,33),(6,34),(6,37),(0,37)],.17)
        for i in range(12):
            x=140+11*i
            p.rod('iron',(x,-6,95),(x,-6,254),.8,8,.08)
        for z in (103,193,246):
            fa.rail(p,'black',131,269,z,[(0,-1.6),(7,-1.6),(7,1.6),(0,1.6)])
    return p

def drainage():
    p=Part('spring_rwp','屋檐落水头、抱箍与承插支管','residential',50,'mount',1900)
    p.lathe('black',0,-23,[(7,0),(7,9),(7.4,11),(7.4,17),(6.1,18),(5.8,29),(5.55,31),(5.55,1846)],18,.07)
    for z in range(61,1815,146):
        p.lathe('iron',0,-23,[(5.45,z),(6.2,z+.52),(6.7,z+1),(6.7,z+2),(6.15,z+2.32),
                (6.15,z+5.56),(6.7,z+6),(6.7,z+7),(5.53,z+7.54)],16)
        p.rod('black',(0,-23,z+4),(0,.14,z+4),1.67,10)
        p.rod('iron',(0,-1,z+4),(0,0,z+4),5.02,12)
    p.lathe('iron',0,-23,[(5.51,1845),(7,1846),(7,1849),(6,1850),(6,1854),(14,1863),
                        (14,1873),(15.5,1873.4),(15.5,1876),(14,1877)],24)
    return p

def roof_pan():
    p=Part('spring_flatroof','锌板屋顶与屋背女儿墙','residential',1660,'crown',134)
    # 平屋顶内侧板面与背侧压顶都有实体收口。
    p.extrude('stone',[(0,0),(1600,0),(1600,20),(0,20)],-22,109,.08,'Z')
    p.extrude('stone',[(0,770),(1600,770),(1600,800),(0,800)],0,109,.08,'Z')
    for j in range(2):
        x=-30 if not j else 1600
        p.extrude('stone',[(x,0),(x+30,0),(x+30,800),(x,800)],0,109,.08,'Z')
    for j in range(16):
        x=j*100
        p.extrude('iron',[(x,75),(x+100,75),(x+100,85),(x+99,87),(x+99,89),
                            (x+98,89),(x+97,85),(x+1.2,85),(x+1.2,89),(x,89)],20,770,.09)
    for j in range(2):
        x=-30 if not j else 1600
        p.extrude('copper',[(x-2,108.8),(x-2,111.5),(x+32,111.5),(x+32,109)],20,800,.11)
    return p


def build(env):
    make,inst,add,light=map(env.get,('make','inst','add','light'))
    cache={}
    def place(key,builder,x=0,y=0,z=0,angle=0):
        if key not in cache:
            obj=cache[key]=make(builder())
            obj.location=(x*.01,y*.01,z*.01)
        else:
            obj=inst(cache[key],(x,y,z))
        obj.rotation_euler.z=angle
        return obj
    place('walk',stage.street)
    place('hall',lambda:portal(False))
    place('door',lambda:portal(True),800)
    for x in (400,1200):
        place('display',window,x)
        for t in (.94,2,3.06):
            light('IRIS vitrine','AREA',(x*.01+t,.56,2.29),(x*.01+t,1.10,.97),20,(1,.595,.31),.73)
    for x in (2,10):
        light('Vestibule','AREA',(x,.49,2.34),(x,2.07,.86),18 if x<5 else 59,(1,.61,.31),1.24)
    light('Counter','POINT',(10,1.77,1.99),None,48,(1,.56,.24),.33)
    roof=mo.cornice()
    brackets=(18,139.3,260.7,382)
    def keep(sh):
        xx,yy,_=zip(*sh[1])
        if min(yy)>-19 or max(xx)-min(xx)>34:return True
        return min(abs((max(xx)+min(xx))*.5-x) for x in brackets)>16
    roof.shells=[sh for sh in roof.shells if keep(sh)]
    course,apron,roof,sections=joint.members(roof)
    roof.shells=[sh for sh in roof.shells if sh[0]!='brick']
    for x in FRONTS:
        place('base',lambda:apron,x,0,360)
        place('cornice',lambda:roof,x,0,HEIGHT)
        for d in brackets:add('Corbel',(x+d,-9.95,HEIGHT+15.9))
    for s,x in ((-1,0),(1,1600)):
        place('return'+str(s),lambda:joint.back_corner(s,sections,tiers=4),x)
    for i,z in enumerate(LEVELS):
        kind=('tall','temple','arch','tall')[i]
        for j,x in enumerate(FRONTS):
            if i:place('course',lambda:course,x,0,z)
            place(kind,lambda:upper(kind),x,0,z)
            interior=((1,0,2,2),(2,1,0,2),(0,2,2,1),(1,2,0,0))[i][j]
            place((kind,interior),lambda:upper(kind,interior),x,0,z)
            if interior==1:
                light('Drawing room','POINT',(x*.01+2.42,.208,z*.01+.96),None,3.8,(1,.64,.38),.12)
            if kind!='temple':add('Keystone',(x+200,-5.5,z+289))
        for x in (*FRONTS,1600):
            if i:place('abacus',joint.bearing,x,0,z)
            if i in (0,3):place('round',round_order,x,0,z)
            else:place('pier',joint.capital_seat,x,0,z)
            add('Capital',(x,0,z+295))
    for z in (0,)+LEVELS:
        for x in FRONTS:
            place(('rear',z==0),lambda:secondary(False,z==0),x+400,800,z,pi)
        for i in (0,1):
            place(('side',z==0),lambda:secondary(True,z==0),-30,800-400*i,z,-pi/2)
            place(('side',z==0),lambda:secondary(True,z==0),1630,400*i,z,pi/2)
    for d in (88,712):
        place('drain',drainage,-30,d,0,-pi/2)
        place('drain',drainage,1630,d,0,pi/2)
    place('rearcap',lambda:joint.back_course(sections,tiers=4),1600,800,0,pi)
    place('roof',roof_pan,0,0,HEIGHT)
    for i,z in enumerate(LEVELS):
        place(('left',i==0),lambda:iw.escape('escape_landing_open_r',base=i==0),800,0,z+45)
        if not i:place('right',lambda:iw.escape('escape_landing_open_l',base=True),1200,0,z+45)
        if i<3:place('rise',lambda:iw.escape('escape_rise'),1200,0,z+45)

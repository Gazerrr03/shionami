"""样段的隔离摄影环境。侧向山墙、门内陈列、地面不登记为母件。"""
from mouldings import *
import storefronts as shop
def street():
    p=Part('set_pavement','石板铺装与缘石','stage',1600,'prop')
    for i in range(16):
        x=-160+i*120
        for j in range(3):
            y=-105*(j+1)
            # 沿路缘扇面收口，石板底口内退形成泄水缝。
            k=(i*29+j*11)%13*.047
            pts=[(x+.29,y+.32),(x+119.68,y+.32),(x+119.68,y+104.71),(x+.29,y+104.71)]
            p.extrude('limestone',pts,-13,(-.17-k-.42*j),.42,'Z')
        p.extrude('stone',[(x+.25,.25),(x+119.75,.25),(x+119.75,825),(x+.25,825)],-13,-.25,.24,'Z')
        p.extrude('limestone',[(-315.2,-1.17),(-333,-1.17),(-335,-1.68),(-336.5,-3.1),
                        (-336.5,-8.4),(-337.5,-12),(-337.5,-18),(-315.2,-18)],x+.31,x+119.69,.4,'X')
    p.box('shadow',(-159.5,-334,-17),(1759.5,825,-10),.3)
    return p
def backdrop():
    """有结构进深的展示架和通道。用同一套店铺家具和灯罩。"""
    p=Part('set_stacks','入口后区陈列','stage',400,'prop')
    for j in range(13):
        x=-8+32*j
        p.extrude('wood',[(x+.18,-1),(x+31.82,-1),(x+31.82,465),(x+.18,465)],-1.58,0,.14,'Z')
    shop.rack(p,15,385,389,16,6,6,13)
    p.extrude('black',[(0,423),(400,423),(400,437),(0,437)],0,278,.35,'Z')
    for i in (-1,1):
        q=Part('set_rack','侧架','stage',240)
        shop.rack(q,0,248,0,12,4,6,37+i)
        ox,oy=(98,368) if i<0 else (302,120)
        for mat,vs,fs,r,s in q.shells:
            p.mesh(mat,[(ox+i*y,oy+i*x,z) for x,y,z in vs],fs,r,s)
        xx=53 if i<0 else 341
        p.extrude('wood',[(xx,82),(xx+6,82),(xx+6,423),(xx,423)],0,280,.12,'Z')
        a=58 if i<0 else 301
        p.extrude('black',[(a,119),(a+42,119),(a+42,369),(a,369)],0,12,.22,'Z')
        for y in (119,368):
            shop.stile(p,ox-4,ox+4,0,275,y-2.9,y+3.1,'wood',True)
    for y in (160,284,380):shop.hanging_lamp(p,200,y,33,280)
    p.extrude('black',[(0,20),(400,20),(400,465),(0,465)],280,293,0,'Z')
    return p

def shell(joined=False):
    p=Part('set_envelope','山墙与屋面收口','stage',1660,'prop')
    # 两侧竖向墙芯连续收进檐口，所有外墙从同一标高采样。
    for x in (-30,1600):
        p.extrude('brick',[(x,0),(x+30,0),(x+30,800),(x,800)],0,1549,.24,'Z')
        if not joined:
            for z in range(0,360,45):
                w=34 if z%90==0 else 33
                p.extrude('limestone',[(x-2,-6),(x+w,-6),(x+w,0),(x+30,0),(x+30,36),(x-2,36)],z+.15,z+44.85,.59,'Z')
            for z in (350,714,1074,1434):
                a=x-12 if x<0 else x
                p.extrude('limestone',[(a,-20),(a+42,-20),(a+42,0),(a+42,799),(a,799)],z,z+8.6,.41,'Z')
            x0=x-10 if x<0 else x+10
            p.extrude('iron',[(x0,-2),(x0+30,-2),(x0+30,802),(x0,802)],1538,1550,.65,'Z')
        for y in (94,714):
            gap=24 if joined else 7
            cx=x-gap if x<0 else x+30+gap
            if joined:
                p.lathe('iron',cx,y,[(5.4,1521),(6.25,1522),(6.25,1526),(7,1527),(8,1536),(8.7,1537),(8.7,1539.5),(7,1540)],20,.14)
                p.rod('iron',(cx,y,1534),(x+15,y,1534),5.46,20,.15)
            p.lathe('iron',cx,y,[(6,2),(7.3,4),(7.3,13),(6.3,17),(5.4,17),(5.4,1543)],18,.15)
            for z in range(47,1540,150):
                p.lathe('black',cx,y,[(5.4,z),(6.6,z+.65),(6.6,z+2),(6.1,z+3),
                               (6.1,z+6),(6.8,z+6.25),(6.8,z+7.7),(5.4,z+8.1)],16)
                p.rod('iron',(cx,y,z+4),(x+15,y,z+4),2,10,.2)
        for y in (255,554):
            sign=-1 if x<0 else 1
            a=x if x<0 else x+30
            for z in ([323,675,1035,1395] if joined else [356,718,1078,1438]):
                # 墙拉结星形锚片及螺栓。
                pts=[(y+(18 if i%2==0 else 7)*sin(i*pi/5),z+(18 if i%2==0 else 7)*cos(i*pi/5)) for i in range(10)]
                p.extrude('iron',pts,a,a+sign*2.2,.35,'X')
                p.rod('black',(a+sign*2,y,z),(a+sign*6,y,z),4.15,6,.3)
    if joined:
        p.extrude('brick',[(0,770),(1600,770),(1600,800),(0,800)],1440,1549,.1,'Z')
        for x in range(0,1600,80):
            # 锌板屋面纵向立边双折咬合。压顶内侧收口向屋面内排水。
            p.extrude('iron',[(x,1499),(x+80,1499),(x+80,1509),(x+79,1509),(x+79,1512),
                      (x+78,1512),(x+78,1509),(x+1,1509),(x+1,1512),(x,1512)],20,770,.09)
        for x in (-30,1600):
            p.extrude('copper',[(x,1548.9),(x,1551.4),(x+30,1551.4),(x+30,1548.9)],20,800,.115)
        p.extrude('copper',[(0,769),(1600,769),(1600,799.5),(0,799.5)],1549,1551.5,.12,'Z')
    else:
        p.extrude('brick',[(0,780),(1600,780),(1600,800),(0,800)],0,1549,.13,'Z')
        p.extrude('iron',[(0,20),(1600,20),(1600,780),(0,780)],1499,1509,.47,'Z')
    for z in (351,711,1071):
        p.extrude('shadow',[(0,120),(1600,120),(1600,779),(0,779)],z,z+8,0,'Z')
    return p
def fixtures():
    yield street();yield shell();yield backdrop()

def ghost_sign(col,mat):
    """临时摄影布景用的旧书店山墙字。沿用山墙底层砖的切线、相位和磨损遮罩。"""
    import bpy,numpy as np
    from pathlib import Path
    font_path=Path('C:/Windows/Fonts/timesbd.ttf')
    font=bpy.data.fonts.load(str(font_path)) if font_path.exists() else None
    for label,z,width,height in [('ARC & QUILL',12.97,5.2,.98),('BOOKS',11.7,4.39,1.07),('RARE  EDITIONS',9.23,5.02,.83),('EST.  1897',8.12,3.32,.71)]:
        curve=bpy.data.curves.new('Lettering','FONT')
        if font:curve.font=font
        curve.body=label;curve.resolution_u=5
        c=bpy.data.objects.new(label,curve);col.objects.link(c)
        bpy.context.view_layer.update()
        m=bpy.data.meshes.new_from_object(c.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(c,do_unlink=True);bpy.data.curves.remove(curve)
        panel=bpy.data.objects.new('Paint | '+label,m)
        col.objects.link(panel)
        xy=np.array([tuple(pt.co)[:2] for pt in m.vertices])
        xy=(xy-xy.min(0))/np.ptp(xy,axis=0)-.5
        for v,(a,b) in zip(m.vertices,xy):v.co=(-.30045,4-a*width,z+b*height)
        m.update()
        if len(m.uv_layers)==0:m.uv_layers.new(name='UVMap')
        uv=m.uv_layers[0].data
        for li in m.loops:
            x,y,v=m.vertices[li.vertex_index].co
            uv[li.index].uv=(-y/4,v/3.6)
        color=m.color_attributes.new(name='Col',type='BYTE_COLOR',domain='CORNER')
        for c in color.data:c.color=(0,0,.07,0)
        m.materials.append(mat)
        panel.visible_shadow=False
    if font:bpy.data.fonts.remove(font)

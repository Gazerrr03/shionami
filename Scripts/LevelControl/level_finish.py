"""保留白盒实体与稳定 ID。根据原墙洞、楼梯和楼板的实际分段生成可重算的无碰撞饰面。"""
import math
from functools import lru_cache

import live_layout as ll

# 只复用项目已经装配过的内置母件。每套为墙面、墙带、水平面。
STYLES = {
    'facility': ('city/shutter', 'city/band', 'city/walk'),
    'ruins': ('garden/w10_upperbrickwall', 'garden/w11_brickplinthcourses', 'wuchang/pave_chisel'),
    'garden': ('garden/w08_leftbrickjamb', 'garden/w12_blindarcadefrieze', 'garden/g01_slabmat_1_1'),
    'gothic-church': ('modules/low-lancet-wall', 'garden/w11_brickplinthcourses', 'modules/floor-inlay-2'),
    'city': ('city/flatupper', 'city/flatbelt', 'city/walk'),
    'wuchang': ('wuchang/wall_kiln', 'wuchang/plinth_300', 'wuchang/pave_setts'),
    'aurelle': ('aurelle/ashlar', 'aurelle/rustica', 'aurelle/floor'),
}
KINDS = {'wall','door_wall','window_wall','low_wall','box','floor','platform','pillar','stairs','arc_wall','ramp'}
LIMIT = 1600


@lru_cache(maxsize=32)
def source(key):
    import unified_layout
    template, = unified_layout.library_design(key, [0,0,0], 'finish')['components']
    if (template.get('kind') != 'asset_mesh' or template.get('kit') !=
            {'package':'builtin','version':'1.0.0','entry':key}):
        raise ValueError('装配需要的内置构件版本不匹配 '+key)
    return template


def meshes(host, base=None):
    kind = host.get('kind')
    params = host['levelFinish']
    style = params.get('style') if isinstance(params, dict) else None
    if (kind not in KINDS or not isinstance(style,str) or style not in STYLES
            or params != {'style':style,'version':1} or host.get('generatedBy')
            or host.get('kit') or host.get('refinement') or host.get('planFootprintsCm')):
        raise ValueError('请选择可独立编辑的白盒和有效的场景风格。')
    wall, band, tile = STYLES[style]
    pieces = []
    if base is None or host.get('moduleCm'):
        base = ll._expand_core(host, tile_modules=False)
    for b in base:
        x,y,z = [b['position'][k] for k in 'xyz']
        l,w,h = [b['scale'][k]*100 for k in 'xyz']
        yaw = b['rotation']['yaw']
        angle = math.radians(yaw)
        cos, sin = math.cos(angle), math.sin(angle)

        def add(key, dx, dy, dz, length, width, height, rotation):
            if len(pieces) >= LIMIT:
                raise ValueError('单个白盒饰面过多，请拆分大白盒。')
            item = dict(source(key), id=host['id']+'/finish/'+str(len(pieces)), collision=False,
                        positionCm=[x+dx*cos-dy*sin,y+dx*sin+dy*cos,z+dz],
                        sizeCm=[length,width,height], yawDegrees=(yaw+rotation)%360)
            item['levelHost'] = host['id']
            pieces.append(item)

        if kind=='ramp':
            pitch = b['rotation']['pitch']
            a = math.radians(pitch)
            # 按真实斜长分块，沿坡面法向上移，使饰面只高于原碰撞 2 mm。
            nx = max(1,round(l/350))
            ny = max(1,round(w/300))
            normal = h/2-1.3
            for i in range(nx):
                along = (i+.5)*l/nx-l/2
                for j in range(ny):
                    add(tile, along*math.cos(a)-normal*math.sin(a), (j+.5)*w/ny-w/2,
                        along*math.sin(a)+normal*math.cos(a)-1.5,l/nx,w/ny,3,0)
                    pieces[-1]['finishPitch'] = pitch
            continue
        if kind in ('platform','floor','box','stairs'):
            row = source(tile)['sourceSizeCm']
            nx = max(1,round(l/max(200,row[0])))
            ny = max(1,round(w/max(160,row[1])))
            # 同平面只上浮 2 mm，保持台阶高差和落脚面的连续性。
            for i in range(nx):
                for j in range(ny):
                    add(tile, (i+.5)*l/nx-l/2, (j+.5)*w/ny-w/2, h/2-2.8, l/nx, w/ny, 3, 0)
        if kind in ('stairs','floor') or h < 3:
            continue
        # 每个墙垛、窗下、过梁分别贴面。外表面最多出挑 2 cm，饰面侧端不越过墙洞分界。
        faces = 4 if kind in ('box','platform','pillar') else 2
        for side in range(faces):
            span,depth = (l,w) if side < 2 else (w,l)
            sign = -1 if side%2==0 else 1
            if span < 2:
                continue
            n = max(1,round(span/min(500,max(200,source(wall)['sourceSizeCm'][0]))))
            split = h >= 100
            cap = min(32,round(h*.1)) if split else 0
            for i in range(n):
                u,v = (i+.5)*span/n-span/2, sign*(depth/2+.5)
                dx,dy,rot = (u,v,side*180) if side < 2 else (v,u,270 if sign<0 else 90)
                add(wall if h>=90 else band,dx,dy,-h/2,span/n,3,h-cap,rot)
                if split:
                    add(band,dx,dy,h/2-cap,span/n,3,cap,rot)
    return pieces


def render_request(data):
    items = data.get('items', [])
    if not isinstance(items,list) or len(items)>128:
        raise ValueError('单次最多查看 128 个白盒。')
    result,missing = [],[]
    for host in items:
        try:
            result.extend(meshes(host))
        except (KeyError,FileNotFoundError,ValueError) as exc:
            missing.append([host.get('id',''),str(exc)[:150]])
        if len(result)>5000:
            raise ValueError('区域过大，请分区深化。')
    return {'items':result,'missing':missing}


def tilt(item, part):
    """把资产枢轴到包围盒中心的偏移一并旋转，兼容边角枢轴的石板。"""
    if 'finishPitch' not in item:
        return
    a = math.radians(item['finishPitch'])
    yaw = math.radians(item['yawDegrees'])
    pos = part['position']
    x,_,z = [v*part['scale'][k] for v,k in zip(item['sourceOriginCm'],'xyz')]
    dx = x*(1-math.cos(a))+z*math.sin(a)
    pos['x'] += dx*math.cos(yaw)
    pos['y'] += dx*math.sin(yaw)
    pos['z'] += z*(1-math.cos(a))-x*math.sin(a)
    part['rotation']['pitch'] = item['finishPitch']

"""外部体块按标高取截面。只在本机模型解析子进程加载几何库，所有运算使用厘米。"""
import math

import numpy as np
from shapely import LineString, Polygon, MultiPolygon, GeometryCollection
from shapely.geometry.polygon import orient
from shapely.ops import polygonize_full, unary_union

MAX_RINGS=128
MAX_TRIANGLES=150_000
MAX_INTERVALS=64
TOL=.01


def parts(shape):
    if isinstance(shape,Polygon):
        if not shape.is_empty and shape.area>.0001:
            yield shape
    elif isinstance(shape,(MultiPolygon,GeometryCollection)):
        for poly in shape.geoms:
            yield from parts(poly)


def ring_points(ring):
    return [[round(x,5),round(y,5)] for x,y in list(ring.coords)[:-1]]


def outlines(shape):
    p=orient(shape,sign=1.)
    return [ring_points(r) for r in (p.exterior,*p.interiors)]


def poly_band(shape,bottom,top):
    return dict(baseCm=round(float(bottom),5),topCm=round(float(top),5),ringsCm=outlines(shape))


def _filled(segments):
    # 中截面上的外边界与庭院孔可能产生嵌套多边形。以封闭环的嵌套次数决定填充。
    faces,joins,dangles,bad=polygonize_full(segments)
    if any(not lines.is_empty for lines in (joins,dangles,bad)) or faces.is_empty:
        raise ValueError('体块截面未闭合或边界发生交叉，请焊接重合顶点并检查重复面')
    if len(faces.geoms)>MAX_RINGS:
        raise ValueError('同一高度的体块或孔洞过多，请在建模软件中合并细碎对象')
    shell=[Polygon(p.exterior) for p in faces.geoms]
    solids=[]
    for poly in faces.geoms:
        q=poly.representative_point()
        if sum(r.contains(q) for r in shell)%2:
            solids.append(poly)
    merged=unary_union(solids)
    if not merged.is_valid or merged.is_empty:
        raise ValueError('体块截面自交，无法保留原始轮廓')
    return merged.simplify(.001,preserve_topology=True)


def _slice(walls,z):
    # 从相邻两条跨过中截面的边求交点。顶点落在截面上时，半开区间避免重复计数。
    a=walls.reshape((-1,3))
    b=np.roll(walls,-1,axis=1).reshape((-1,3))
    active=(a[:,2]<=z)!=(b[:,2]<=z)
    if not np.any(active):
        return None
    a,b=a[active],b[active]
    t=(z-a[:,2])/(b[:,2]-a[:,2])
    xy=a[:,:2]+t[:,None]*(b[:,:2]-a[:,:2])
    xy=np.round(xy.reshape((-1,2,2)),5)
    xy=xy[np.max(np.abs(xy[:,0]-xy[:,1]),axis=1)>1.e-5]
    if not len(xy):
        return None
    if len(xy)>24000:
        raise ValueError('单个体块的横截面过密，请简化立面边界')
    return _filled([LineString(pair) for pair in xy])


def slice_triangles(vertices_cm,faces):
    """从闭合的挤出网格识别多标高轮廓。底、顶、内孔、斜边和退台均来自实际网格。"""
    v=np.asarray(vertices_cm,dtype=np.float64)
    f=np.asarray(faces)
    if (v.ndim!=2 or v.shape[1]!=3 or not 4<=len(v)<=500000 or not np.isfinite(v).all()
            or np.abs(v).max()>1.e8):
        raise ValueError('体块顶点缺失、过多或坐标超出范围')
    if (f.ndim!=2 or f.shape[1]!=3 or not 4<=len(f)<=MAX_TRIANGLES or f.dtype.kind not in 'iu'
            or int(f.min())<0 or int(f.max())>=len(v)):
        raise ValueError('需要带三角面索引的封闭实体，每个对象不超过 15 万个三角面')
    # OBJ、GLB 和 STL 常常按法线拆顶点。按空间位置焊接，不依赖原文件的编号。
    unique,reindex=np.unique(np.round(v,4),axis=0,return_inverse=True)
    f=reindex.reshape((-1,))[f]
    f=f[(f[:,0]!=f[:,1])&(f[:,0]!=f[:,2])&(f[:,2]!=f[:,1])]
    if not f.size:
        raise ValueError('体块没有有效三角面')
    points=unique[f]
    normal=np.cross(points[:,1]-points[:,0],points[:,2]-points[:,0])
    length=np.linalg.norm(normal,axis=1)
    if np.any(length<1.e-8):
        raise ValueError('网格存在零面积三角面，请在建模软件中清理')
    edges=np.stack([f,np.roll(f,-1,axis=1)],axis=-1).reshape((-1,2))
    edges.sort(axis=1)
    _,counts=np.unique(edges,axis=0,return_counts=True)
    if np.any(counts%2):
        raise ValueError('网格未闭合，请补齐顶面、底面和侧壁，再导出实体体块')
    if np.any(counts>2):
        raise ValueError('存在共面重复面或非流形边，请将相接的体块分为独立实体或先做布尔并集')
    horizontal=np.ptp(points[:,:,2],axis=1)<=TOL
    if not np.any(horizontal):
        raise ValueError('没有水平顶底面，请检查模型的朝上轴与建模方式')
    if np.any(np.abs(normal[~horizontal,2])>length[~horizontal]*.0001):
        raise ValueError('检测到斜屋面或倾斜墙面，本次支持水平退台和竖向拉伸体块。请将其分层后导入')
    levels=[]
    for z in sorted(np.mean(points[horizontal,:,2],axis=1)):
        if not levels or z-levels[-1]>TOL:
            levels.append(float(z))
    if len(levels)<2 or len(levels)>MAX_INTERVALS+1:
        raise ValueError('体块缺少有效高度或水平分段超过 64 段')
    walls=points[~horizontal]
    if len(walls)*len(levels)>3_000_000:
        raise ValueError('模型细节过多，请先合并同高体量和共面墙片')
    result=[]
    for low,high in zip(levels,levels[1:]):
        shape=_slice(walls,(low+high)/2)
        if shape is None:
            continue
        for section in parts(shape):
            result.append(poly_band(section,low,high))
    if not result:
        raise ValueError('模型中没有能用于组装建筑的闭合实体')
    return result

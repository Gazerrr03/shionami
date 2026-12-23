"""UV0 以 +U 沿构件长边。顶点色 A=1 标记收边，其余面保留平铺和独立发光权重。"""
from bake_trim import BANDS


def strip(key, normal, verts):
    """按面覆盖范围挑选条带，保留角度复杂的小倒角原投影。"""
    axis = max(range(3),key=lambda i:abs(normal[i]))
    if abs(normal[axis])<.995:
        return None
    a,b = [i for i in range(3) if i!=axis]
    lo = [min(p[i] for p in verts) for i in range(3)]
    hi = [max(p[i] for p in verts) for i in range(3)]
    span = [h-l for h,l in zip(hi,lo)]
    if min(span[a],span[b])<.018:
        return None
    cap = None
    if key in ("gold","shutter") and axis==1 and normal.y<0 and span[2]>.5:
        band=1
    elif key in ("ribbon","retail") and axis==1 and normal.y<0 and span[0]>3.9:
        band=2
    elif key in ("band","coping") and axis!=0:
        band=3
    elif key in ("portal","corner"):
        band=4
        if axis==2 and key=="corner":
            band,cap=9,0
        elif axis==2 and key=="portal":
            band,cap=9,1
    elif key=="sill":
        band=5
        if axis==0:
            band,cap=9,2
    elif key=="post" and axis==2 and lo[2]>.81:
        band,cap=9,3
    elif key in ("seat","pot","kerb") and axis!=2:
        band=6
    elif key in ("window","fin","rail","ac") and max(span)>.45:
        band=7
    elif key=="stair" and axis==2 and normal.z>.99:
        band=8
    else:
        return None
    if span[b]>span[a]:
        a,b=b,a
    top,bottom=BANDS[band-1:band+1]
    pad=14 if cap is not None else 10
    out=[]
    for p in verts:
        u=(p[a]-lo[a])/4
        if cap is not None:
            u=(cap*512+pad+(512-2*pad)*(p[a]-lo[a])/span[a])/2048
            if cap==3:
                u=.875+(u-.875)*.39
        v=1-(top+pad+(bottom-top-2*pad)*(hi[b]-p[b])/span[b])/2048
        out.append((u,v))
    return band,out

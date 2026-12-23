"""P1 用地交换。网页只传几何、文件字节和版本号，不能指定服务器上的路径。"""
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import threading

import mass_plan

HERE=Path(__file__).resolve().parent
PROJECT=HERE.parents[1]
MAX_FILE=32*1024*1024
MAX_REQUEST=46*1024*1024
_SLOT=threading.BoundedSemaphore(2)


def num(n,limit=1.e7):
    if type(n) not in (int,float) or not math.isfinite(n) or abs(n)>limit:
        raise ValueError('用地的坐标或尺寸无效')
    return n


def vector(v,n):
    if not isinstance(v,list) or len(v)!=n:
        raise ValueError('用地缺少有效的几何数据')
    return [num(x) for x in v]


def ring(value):
    if not isinstance(value,list) or not 3<=len(value)<=512:
        raise ValueError('用地边界的顶点数量无效')
    pts=[vector(q,2) for q in value]
    return pts[:-1] if pts[0]==pts[-1] else pts


def site_for(lot,anchor,label='',setback=100,ref=None,fallback=None):
    """用地中心和临街方向决定 3DM 的坐标系。台地只改变落地标高，不改变平面识别标记。"""
    inferred=lot is None
    if inferred:
        if not isinstance(fallback,dict):
            raise ValueError('请选中现有地块或提供原楼外轮廓')
        origin=vector(fallback.get('originCm'),3)
        yaw=num(fallback.get('yawDegrees',0),360)
        boundary=ring(fallback.get('boundaryCm'))
        sid='building/'+anchor
        front=None
        setback=0
    else:
        sid=lot['id']
        origin=vector(lot['positionCm'],3)
        yaw=num(lot.get('yawDegrees',0),360)
        angle=math.radians(yaw)
        c,s=math.cos(angle),math.sin(angle)
        def local(q):
            x,y=q[0]-origin[0],q[1]-origin[1]
            return [round(c*x+s*y,5),round(c*y-s*x,5)]
        boundary=[local(q) for q in ring(lot['polygonCm'])]
        indices=lot.get('frontageIndices')
        front=[boundary[i] for i in indices] if indices and len(indices)>=2 else None
    if not front:
        a,b=max(zip(boundary,boundary[1:]+boundary[:1]),key=lambda ab:
                abs(ab[1][0]-ab[0][0])-.55*(ab[0][1]+ab[1][1]))
        front=[a,b]
    if not isinstance(sid,str) or not 1<=len(sid)<=144 or not isinstance(label,str):
        raise ValueError('无效的用地编号或标签')
    if num(setback,5000)<0:
        raise ValueError('参考退距不能为负数')
    label=' '.join(label.split())[:70] or 'P1'
    # 保留真实用地几何精度。原楼模式没有地籍信息，参照范围与原点来自先前保存的建筑。
    stamp=mass_plan.digest(dict(id=sid,origin=origin[:2],yaw=yaw,boundary=boundary))
    if not isinstance(ref or [],list) or len(ref or [])>256:
        raise ValueError('参考轮廓数量超限')
    references=[]
    for idx,r in enumerate(ref or []):
        if not isinstance(r,dict):
            raise ValueError('无效的参照体块')
        references.append(dict(name='Reference '+str(idx+1),ringCm=ring(r.get('ringCm')),
                               baseCm=num(r.get('baseCm')),topCm=num(r.get('topCm'))))
    return dict(id=sid,label=label,originCm=origin,yawDegrees=yaw,boundaryCm=boundary,frontageCm=front,
                stamp=stamp,setbackCm=setback,inferred=inferred,reference=references)


def request_for(draft,data):
    if draft['draftId']!=data.get('draftId') or draft['revision']!=data.get('revision'):
        raise ValueError('地块或草案版本已变化，请关闭详情并重新选择建筑')
    if data.get('priority')!='P1':
        raise ValueError('体块交换仅用于 P1 重点建筑')
    lotid=data.get('lotId')
    lot=next((l for l in (draft.get('streetReview') or {}).get('lots',[]) if l['id']==lotid),None)
    if lotid and not lot:
        raise ValueError('地块已变化，请重新选取当前用地')
    anchor=data.get('anchorId')
    if not isinstance(anchor,str) or not 1<=len(anchor)<=96:
        raise ValueError('请选择一栋建筑')
    previous=draft.get('objects',{}).get(anchor,{})
    if previous.get('cityLotId') and previous['cityLotId']!=lotid:
        raise ValueError('当前建筑与所选用地不一致')
    site=site_for(lot,anchor,data.get('label',''),data.get('setbackCm',100),
                  data.get('reference'),data.get('fallback'))
    fmt=data.get('format')
    if data.get('action') not in ('export','read') or fmt not in ('3dm','obj','glb','stl'):
        raise ValueError('请选择有效的导出或导入格式')
    if data['action']=='export' and fmt not in ('3dm','obj'):
        raise ValueError('可将用地导出为 3DM 或 OBJ')
    binary=data.get('data','')
    if not isinstance(binary,str) or len(binary)>4*((MAX_FILE+2)//3) or not isinstance(data.get('options',{}),dict):
        raise ValueError('文件过大或模型参数无效，请控制在 32 MiB 内')
    return dict(action=data['action'],site=site,format=fmt,data=binary,options=data.get('options',{}))


def run_worker(request):
    tmp=PROJECT/'Saved'/'Temp'
    tmp.mkdir(exist_ok=True,parents=True)
    if not _SLOT.acquire(timeout=1):
        raise ValueError('有体块正在解析，请稍后再试')
    try:
        # 仅运行固定解析程序。禁用用户站点包，独立进程故障不会中断正在编辑的草案。
        raw=json.dumps(request,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
        if len(raw)>MAX_REQUEST:
            raise ValueError('体块文件或请求过大')
        proc=subprocess.run([sys.executable,'-I','-B','-X','utf8',str(HERE/'mass_worker.py')],
                            cwd=PROJECT,input=raw,stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                            env=dict(os.environ,TEMP=str(tmp),TMP=str(tmp),TMPDIR=str(tmp)),timeout=28,
                            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        if proc.returncode or not proc.stdout:
            raise ValueError('本地模型解析中断，原楼已保留。请检查模型是否损坏或过于复杂')
        result=json.loads(proc.stdout.decode('utf-8'))
        if 'error' in result:
            raise ValueError(result['error'])
        return result
    except subprocess.TimeoutExpired:
        raise ValueError('解析超过 28 秒，请合并细碎面并减少模型细节') from None
    finally:
        _SLOT.release()

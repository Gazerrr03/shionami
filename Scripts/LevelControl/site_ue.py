"""仅向本项目 NewMap 的编辑器发送一次性 Landscape 操作。绝不通过网页传入路径。"""
import threading
import time
import uuid

import live_layout as ll
import site_terrain

_gate=threading.Lock()


def command(action,launch=None,grid=None,verify=None,timeout=90):
    if ll.ROOT.resolve()!=(ll.PROJECT/"Saved/LiveLayout/NewMap").resolve():
        raise ValueError("地形同步只能使用本工程 NewMap")
    if action not in ("read","apply","clear"):
        raise ValueError("地形指令无效")
    if not _gate.acquire(False):
        raise ValueError("正在同步地形，请稍后重试")
    request=ll.ROOT/"landscape-command.json"
    reply=ll.ROOT/"landscape-result.json"
    key=uuid.uuid4().hex
    try:
        prior=ll.read_json(request,{})
        if prior.get('expires',0)>time.time() and ll.read_json(reply,{}).get('id')!=prior.get('id'):
            raise ValueError("已有地形命令执行中，请等待完成")
        job=dict(id=key,action=action,expires=time.time()+min(115,timeout))
        if action=="apply":
            job["terrain"]=grid
        if verify:
            verify()
        ll.atomic(request,job)
        expires=time.monotonic()+timeout
        next_check=time.monotonic()+1.5
        proc=launch() if launch else None
        while time.monotonic()<expires:
            result=ll.read_json(reply,{})
            if result.get("id")==key:
                if not result.get("ok"):
                    raise ValueError(result.get("error") or "Landscape 请求失败")
                if action=="read" and result.get("present"):
                    data=ll.read_json(ll.ROOT/"landscape-source.json",{})
                    if data.get("id")!=result.get("terrainId"):
                        raise ValueError("地形源版本已变化，请重新读取")
                    result["terrain"]=site_terrain.normalize(data)
                return result
            if proc and proc.poll() not in (None,0):
                raise RuntimeError("UE 5.9 启动失败，请查看 Saved/Logs/ExportUE-launcher.log")
            if verify and time.monotonic()>=next_check:
                verify()
                next_check=time.monotonic()+1.5
            time.sleep(.09)
        raise TimeoutError("等待 Landscape 回执超时，请确认本工程 NewMap 已加载到最新版本")
    finally:
        try:
            if ll.read_json(request,{}).get("id")==key:
                request.unlink(missing_ok=True)
        finally:
            _gate.release()


def matches(grid,actual):
    if not actual or any(grid[k]!=actual[k] for k in ('rows','cols')):
        return False
    if abs(grid['stepCm']-actual['stepCm'])>.001 or max(abs(x-y) for x,y in zip(grid["originCm"],actual["originCm"]))>.02:
        return False
    h=grid['heightsCm']
    tolerance=.02+(max(h)-min(h))/65534 if grid['source']=='design' else .02
    return len(h)==len(actual['heightsCm']) and all(abs(x-y)<=tolerance for x,y in zip(h,actual['heightsCm']))


def ensure(terrain,launch,verify,old=None):
    """有工作台地形才参与交付。手工地形只读校核，写入前再校验草案版本。"""
    if not terrain and not old:
        return
    info=command('read',launch,verify=verify)
    actual=info.get('terrain')
    if not terrain:
        if info.get('managed'):
            command('clear',verify=verify)
        return
    grid=site_terrain.baked(terrain)
    if grid["source"]=="ue":
        if not actual or actual["id"]!=grid["id"] or not matches(grid,actual):
            raise ValueError("UE 手工地形已变化，请在地形处理中重新读取并确认贴地预览")
        return
    if actual and not info.get('managed'):
        raise ValueError("地图包含手工 Landscape，已保护原地形。请读取 UE 地形后再导出")
    if actual and matches(grid,actual):
        return
    command('apply',grid=grid,verify=verify)
    confirmed=command('read',verify=verify)
    if not confirmed.get('managed') or not matches(grid,confirmed.get("terrain")):
        raise RuntimeError("地形落地后高程复核不符，未提交街区")

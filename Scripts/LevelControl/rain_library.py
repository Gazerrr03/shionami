"""霁川十字街注册库。查询和变更只返回数据，不读写活动草案。"""
from copy import deepcopy
from functools import lru_cache
import json
import os
from pathlib import Path
import subprocess


HERE = Path(__file__).resolve().parent
LIBRARY = HERE.parents[1] / "library/kits/rain_city"
INDEX = LIBRARY / "index.json"


@lru_cache(maxsize=1)
def _data():
    value = json.loads(INDEX.read_bytes())
    if value.get("id") != "rain_city" or value.get("version") != 1:
        raise ValueError("霁川原件库版本错误")
    return value


def index():
    return deepcopy(_data())


def catalog(query=""):
    """检索楼名、组别、网格、材质槽、灯片编号、交通类别及原始 ID。"""
    data = _data()
    tokens = query.casefold().split()
    rows = []
    for e in data["entries"]:
        parts = [e.get(k) or "" for k in ("key","name","group","kind","tag","assetPath","hostId","buildingId")]
        parts.extend(data["assets"].get(e.get("assetPath"),{}).get("slots",[]))
        text = " ".join(parts).casefold()
        if all(t in text for t in tokens):
            rows.append(e)
    return deepcopy(dict(count=len(rows),entries=rows,stats=data["stats"]))


def asset(path):
    return deepcopy(_data()["assets"].get(path))


def sources(component_id):
    return json.loads((LIBRARY/"sources.json").read_bytes()).get(component_id,[])


def markings():
    return deepcopy(_data()["markings"])


def _solve(method, *args):
    """位姿和原件替换由网页同一份实现计算。仅传 JSON 数据。"""
    from city_mcp import _node
    if method not in {"place","signs","split","sync"}:
        raise ValueError("未知原件库操作")
    script = """const r=require('./Web/rain_library.js');
    try{
      const [method,args]=JSON.parse(require('fs').readFileSync(0,'utf8'));
      process.stdout.write(JSON.stringify(r[method](...args)));
    }catch(err){process.stderr.write(String(err.message));process.exitCode=1;}"""
    env = {k:v for k,v in os.environ.items() if not k.upper().startswith("NODE_")}
    raw = json.dumps([method,args],allow_nan=False,separators=(",",":"),ensure_ascii=False).encode("utf8")
    result = subprocess.run([str(_node()),"-e",script],cwd=HERE,input=raw,env=env,timeout=15,
                            capture_output=True,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
    if result.returncode:
        raise ValueError(result.stderr.decode("utf8",errors="replace")[:400])
    return json.loads(result.stdout)


def place(key, origin_cm=None, instance=None):
    """origin_cm 采用原组世界 XY 包围盒中心和底标高。不传坐标时保留原始位置。"""
    return _solve("place", key, origin_cm, instance)


def signs(building_id=None, components=None):
    return _solve("signs", building_id, components)


def split(components, building_id, edits):
    """edits 为空对象时全拆，None 完整复原。返回草案补丁，仍需走版本检查。"""
    return _solve("split", components, building_id, edits)


def sync(components):
    return _solve("sync", components)


def reconcile(before, after, touched, *, transformed=False):
    """把楼上的灯箱及自定义广告作为业主楼的派生件，跟单笔修改一起撤销。"""
    def linked(c):
        return any(k in c for k in ("rainSplit","rainBoard","rainSign","cityBoards"))
    if not transformed and not any(linked(t.get(i,{})) for i in touched for t in (before,after)):
        return {}
    rows=[]
    hosts=set()
    for key,c in after.items():
        if not linked(c):
            continue
        if c.get("rainBoard") or c.get("rainSign"):
            rows.append(c)
            continue
        if c.get("cityBoards") and len(c["cityBoards"])>64:
            raise ValueError("单栋最多附加 64 块广告")
        hosts.add(key)
        rows.append({k:v for k,v in c.items() if k not in ("citySource","cityModules","cityMassing","planFootprintsCm")})
    if not rows and not any(linked(before.get(i,{})) for i in touched):
        return {}
    # 只许通过楼体设置修改灯箱，防止直接拖动子件留下与宿主矛盾的坐标或丢失它。
    for key in touched:
        c=before.get(key,{})
        relation=c.get("rainBoard") or c.get("rainSign")
        if relation and relation["hostId"] not in touched and before[key]!=after.get(key) and not transformed:
            raise ValueError("请选择所属楼栋，在建筑详情的广告页调整灯箱")
        incoming=after.get(key,{})
        for field in ("rainBoard","rainSign"):
            if field not in incoming:
                continue
            rel=incoming[field]
            if not isinstance(rel,dict) or not isinstance(rel.get("hostId"),str) or rel["hostId"] not in hosts:
                raise ValueError("广告必须关联场内可编辑的所属建筑")
            if rel["hostId"] not in touched and incoming!=c and not transformed:
                raise ValueError("请在所属建筑的广告页添加灯箱")
    changes=sync(rows) if rows else {"put":[],"remove":[]}
    result={c["id"]:c for c in changes["put"]}
    result.update(dict.fromkeys(changes["remove"]))
    for key,value in result.items():
        prior=after.get(key)
        if prior and not (prior.get("rainBoard") or prior.get("rainSign")):
            raise ValueError("广告编号与其他构件冲突 "+key)
        if (prior or {}).get("locked") or before.get(key,{}).get("locked"):
            raise ValueError("受影响的广告已锁定 "+key)
    return result

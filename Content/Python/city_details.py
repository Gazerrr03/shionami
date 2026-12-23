"""在现有建筑 ISM 的生命周期内复核 P1 精模，失败由调用方统一清理。"""
from collections import Counter
import json

import unreal as u

import city_detail


def prepare(spec):
    """命令内只有短名和局部位姿。核对当前工程的模型、FBX 和 UE 导入回执。"""
    if "cityDetail" in spec:
        return city_detail.verify(spec)
    if "detail:" in spec["modules"]:
        raise RuntimeError("P1 精模缺少来源和导入回执")
    return None


def inspect(batches,anchor,spec,receipt):
    """检查实际创建的 ISM 数量、材质槽、影子碰撞与试装碰撞隔离。"""
    n=spec["cityDetail"]["count"]
    rows=json.loads(spec["modules"])[-n:]
    expected=Counter()
    for r in rows:
        expected[("SM_P1D_"+r[2][7:],r[1]=="detail",bool(anchor is not None and spec["collision"] and r[11]))]+=1
    found=Counter()
    for comp in batches:
        if not comp.component_has_tag("LiveLayoutCityDetail") or comp.get_attach_parent()!=anchor:
            continue
        mesh=comp.get_editor_property("static_mesh")
        uid=mesh.get_name()
        b=receipt["assets"].get(uid)
        if not b or mesh.get_path_name()!=b["assetPath"]:
            raise RuntimeError("P1 精模资产与清单不符 "+uid)
        materials=comp.get_materials()
        if [m.get_path_name() if m else None for m in materials]!=b["materials"]:
            raise RuntimeError("P1 精模材质槽与导入结果不符 "+uid)
        profile=str(comp.get_collision_profile_name())
        if profile not in ("BlockAllDynamic","NoCollision"):
            raise RuntimeError("P1 精模碰撞配置错误 "+uid+" "+profile)
        found[(uid,comp.is_visible(),profile=="BlockAllDynamic")]+=comp.get_instance_count()
    if expected!=found:
        raise RuntimeError("P1 精模实例、可见性或碰撞回读不符 "+str(list((expected-found).items())[:4]))
    u.log("LIVE_LAYOUT_P1_DETAIL %s %d instances %d meshes" % (receipt["digest"],n,len(receipt["assets"])))

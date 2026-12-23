"""单个构件携带的 NewMap 场景环境。校验可用于草案、预览和正式编译。"""
import json
import re


COLORS = {"ambient": "#829ABC", "moon": "#96BDFF", "fog": "#284762"}
# 默认值、最小值、最大值
SCALARS = {
    "ambientIntensity": (.45, 0, 100),
    "moonIntensity": (.5, 0, 100000),
    "fogDensity": (.008, 0, 1),
    "fogFalloff": (.10, .001, 2),
    "fogStartCm": (1400, 0, 1000000),
    "bloom": (.40, 0, 8),
    "exposure": (0, -15, 15),
    "ssr": (90, 0, 100),
    "ssrQuality": (100, 0, 100),
}


def previously_active(root):
    """已回放环境即使遇到空白白盒也要撤下。旧材质回执不带这个字段。"""
    result = root / "asset-material-result.json"
    try:
        data = json.loads(result.read_text(encoding="utf-8-sig"))
        if isinstance(data, dict):
            return data.get("liveEnvironment") is True
    except (FileNotFoundError, ValueError):
        pass
    # 回执缺失时允许从已保存环境恢复，普通场景不依赖旧回执可读。
    if (root / "material-source.json").exists():
        try:
            scene = json.loads((root / "scene.json").read_text(encoding="utf-8-sig"))
            return any("liveEnvironment" in c for c in scene["components"])
        except (FileNotFoundError, ValueError, KeyError, TypeError):
            pass
    return False


def _rectangles(rects, number, limit):
    if not isinstance(rects, list) or not 1 <= len(rects) <= limit:
        raise ValueError(f"rectsCm 须包含 1–{limit} 个反射矩形")
    for i, rect in enumerate(rects):
        if not isinstance(rect, list) or len(rect) != 4:
            raise ValueError("rectsCm 每项须包含中心 XY 和 XY 长度")
        for j, v in enumerate(rect):
            number(v, "rectsCm", 1 if j >= 2 else -1e6, 1e6)
        for other in rects[:i]:
            if all(2*abs(other[j]-rect[j]) < rect[j+2]+other[j+2] for j in (0, 1)):
                raise ValueError("反射矩形不可重叠")
    return rects


def _walkway_for(raw, number):
    """步道只接受配方显式给出的室外区域，不从主路范围推断。"""
    allowed = {"enabled", "planeZCm", "liftCm", "strength", "ripple", "rectsCm"}
    if not isinstance(raw, dict) or raw.keys() - allowed or type(raw.get("enabled", False)) is not bool:
        raise ValueError("walkwayFilm 须为受支持的步道参数对象，enabled 须为布尔值")
    out = {"enabled": raw.get("enabled", False)}
    for key, low, high, default in (("planeZCm", -1e6, 1e6, 15), ("liftCm", .01, .4, .12),
                                    ("strength", 0, 1, .16), ("ripple", 0, 1, 1)):
        out[key] = number(raw.get(key, default), "walkwayFilm." + key, low, high)
    if out["liftCm"] >= .4:
        raise ValueError("步道薄片须低于表面上方 0.4 cm")
    if out["enabled"] or "rectsCm" in raw:
        out["rectsCm"] = _rectangles(raw.get("rectsCm"), number, 256)
    return out


def planar_for(raw, number):
    """水平湿地反射。启用后默认覆盖雨夜十字街的三片不重叠路面。"""
    allowed = {"enabled", "planeZCm", "liftCm", "rectsCm", "excludePrefixes", "width", "height",
               "strength", "maxDistanceCm", "maxHz", "ripple", "walkwayFilm"}
    if not isinstance(raw, dict) or raw.keys() - allowed or type(raw.get("enabled", False)) is not bool:
        raise ValueError("planarReflection 须为受支持的反射参数对象，enabled 须为布尔值")
    out = {"enabled": raw.get("enabled", False)}
    for key, low, high, default in (("planeZCm", -1e6, 1e6, 0), ("liftCm", .01, 5, .12), ("strength", 0, 1, .26),
                                    ("maxDistanceCm", 0, 1e6, 0), ("maxHz", 1, 60, 24), ("ripple", 0, 1, 1)):
        out[key] = number(raw.get(key, default), "planarReflection." + key, low, high)
    w, h = raw.get("width", 768), raw.get("height", 432)
    if type(w) is not int or type(h) is not int or (w, h) not in ((512, 288), (768, 432), (1024, 576)):
        raise ValueError("反射分辨率须为 512×288、768×432 或 1024×576")
    rects = raw.get("rectsCm", [[9600, 0, 52800, 1920], [0, 18480, 2640, 35040], [0, -8880, 2640, 15840]])
    _rectangles(rects, number, 16)
    if "walkwayFilm" in raw:
        out["walkwayFilm"] = _walkway_for(raw["walkwayFilm"], number)
    street = ("road", "cross", "paint", "asphalt", "line", "cover", "walk", "gutter", "tactile", "seam")
    prefixes = raw.get("excludePrefixes", [f"rain/street/{k}/" for k in street] +
                       ["rain/architecture/site/", "rain/weather/rain/"])
    if not isinstance(prefixes, list) or len(prefixes) > 64 or any(
            not isinstance(k, str) or not 1 <= len(k) <= 96 or not k.strip() for k in prefixes):
        raise ValueError("排除前缀须为最多 64 个非空字符串")
    out.update(width=w, height=h, rectsCm=rects, excludePrefixes=prefixes)
    return out


def environment_for(scene, components, number, vector):
    """严格验证 v1，不修改草案。局部灯光仍由旧协议输出到载荷根级。"""
    if "liveEnvironment" in scene:
        raise ValueError("liveEnvironment 须附在单个实体构件上")
    hosts = [c for c in components if "liveEnvironment" in c]
    if not hosts:
        return None, scene.get("localLights", [])
    if len(hosts) != 1:
        raise ValueError("每个场景只允许一个 liveEnvironment 宿主")
    if scene.get("localLights", []) != []:
        raise ValueError("liveEnvironment 与根级 localLights 不能同时指定，请合并到宿主")
    raw = hosts[0]["liveEnvironment"]
    if not isinstance(raw, dict) or type(raw.get("version")) is not int or raw["version"] != 1:
        raise ValueError("liveEnvironment 须为 version=1 的对象")
    unknown = raw.keys() - {*COLORS, *SCALARS, "version", "hideTemplate", "moonRotation", "localLights", "planarReflection"}
    if unknown:
        raise ValueError(f"未知 liveEnvironment 字段 {unknown}")
    out = dict(version=1, hideTemplate=raw.get("hideTemplate", True))
    if type(out["hideTemplate"]) is not bool:
        raise ValueError("liveEnvironment.hideTemplate 须为布尔值")
    for key, default in COLORS.items():
        color = raw.get(key, default)
        if not isinstance(color, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
            raise ValueError(f"liveEnvironment.{key} 须为 #RRGGBB")
        out[key] = color
    for key, (default, low, high) in SCALARS.items():
        out[key] = number(raw.get(key, default), "liveEnvironment." + key, low, high)
    out["moonRotation"] = vector(raw.get("moonRotation", [-45, 35, 0]), "月光旋转", -360, 360)
    lights = raw.get("localLights", [])
    if not isinstance(lights, list) or len(lights) > 64:
        raise ValueError("liveEnvironment.localLights 须为最多64项的数组")
    ids = set()
    for light in lights:
        if not isinstance(light, dict) or light.keys() - {"id", "positionCm", "color", "radiusCm", "intensity"}:
            raise ValueError("liveEnvironment.localLights 灯光对象或字段无效")
        key = light.get("id")
        # UE Actor Tag 使用 FName，大小写不同的 ID 也会指向同一个名字。
        if (not isinstance(key, str) or not key or len(key) > 96 or not key.isprintable()
                or key.strip() != key or key.casefold() in ids):
            raise ValueError("灯光 id 须为 1–96 个可见字符，忽略大小写后也须唯一")
        ids.add(key.casefold())
    if "planarReflection" in raw:
        out["planarReflection"] = planar_for(raw["planarReflection"], number)
    return out, lights

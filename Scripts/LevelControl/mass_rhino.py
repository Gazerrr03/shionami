"""Rhino 7/8 地块交换。局部厘米与文件米制只在本模块边界转换，不解析外部链接。"""
from __future__ import annotations

import math

import rhino3dm as rh
import shapely as sh
from shapely.geometry import Polygon, Point


_SITE = "LL59.siteId"
_STAMP = "LL59.stamp"
_REF = "LL59.reference"
_MAX_BYTES = 32 * 1024 * 1024
_MAX_OBJECTS = 4096
_MAX_MASSES = 256
_MAX_VERTICES = 120000
_EPS = .005  # cm
_UNITS = {
    "Meters": 100., "Centimeters": 1., "Millimeters": .1, "Decimeters": 10.,
    "Kilometers": 100000., "Hectometers": 10000., "Dekameters": 1000.,
    "Inches": 2.54, "Feet": 30.48, "Yards": 91.44, "Miles": 160934.4,
    "Microns": .0001, "Mils": .00254, "PrinterPoints": 2.54 / 72, "PrinterPicas": 2.54 / 6,
}


def _number(v):
    v = float(v)
    if not math.isfinite(v) or abs(v) > 10000000:
        raise ValueError("地块局部坐标无效或超出范围")
    return v


def _points(values, closed=True):
    if not isinstance(values, (tuple, list)) or len(values) > 4096:
        raise ValueError("参考线顶点数量无效")
    pts = [(_number(x), _number(y)) for x, y in values]
    if closed and pts and pts[0] == pts[-1]:
        pts.pop()
    if len(pts) < (3 if closed else 2):
        raise ValueError("参考线顶点不足")
    if closed:
        poly = Polygon(pts)
        if not poly.is_valid or poly.area <= .01:
            raise ValueError("地块轮廓必须为非自交的闭合多边形")
    return pts


def export_site(site: dict) -> bytes:
    """在地块局部坐标系建立可直接建模的米制 3DM，台面为 Z=0。"""
    boundary = _points(site["boundaryCm"])
    poly = Polygon(boundary)
    model = rh.File3dm()
    model.ApplicationName = "LiveLayout59"
    model.Settings.ModelUnitSystem = rh.UnitSystem.Meters
    model.Settings.ModelAbsoluteTolerance = .0001
    model.Settings.ModelDistanceDisplayPrecision = 3
    for key, value in ((_SITE, site["id"]), (_STAMP, site["stamp"]), ("LL59.label", site["label"]),
                       ("LL59.originCm", ",".join(str(_number(n)) for n in site["originCm"])),
                       ("LL59.yawDegrees", _number(site["yawDegrees"])),
                       ("LL59.setbackCm", _number(site["setbackCm"]))):
        model.Strings.SetString(key, str(value))
    layers = {}
    for name, color in (
        ("MASS", (60, 65, 70)), ("LL59_BOUNDARY", (222, 139, 24)),
        ("LL59_SETBACK", (25, 157, 108)), ("LL59_FRONTAGE", (190, 66, 29)),
        ("LL59_PLATFORM", (184, 195, 202)), ("LL59_ORIGIN", (33, 114, 159)),
        ("LL59_BUILDINGS", (111, 115, 129)),
    ):
        layer = rh.Layer()
        layer.Name, layer.Color, layer.IsLocked = name, (*color, 255), name != "MASS"
        model.Layers.Add(layer)
        layers[name] = len(model.Layers) - 1
    model.Settings.CurrentLayerId = model.Layers[layers["MASS"]].Id

    def attr(layer, name):
        a = rh.ObjectAttributes()
        a.LayerIndex = layers["LL59_" + layer]
        a.Name = str(name)[:180]
        a.Mode = rh.ObjectMode.Locked
        a.SetUserString(_REF, "1")
        return a

    def pt(xy, z=0.):
        return rh.Point3d(xy[0] / 100, xy[1] / 100, z / 100)

    def line(layer, name, xy, z=0., closed=False):
        pts = [pt(q, z) for q in xy]
        if closed:
            pts.append(pts[0])
        model.Objects.AddPolyline(pts, attr(layer, name))

    line("BOUNDARY", "Parcel", boundary, closed=True)
    for i, ring in enumerate(site.get("setbacksCm") or []):
        line("SETBACK", f"Setback {i+1}", _points(ring), closed=True)

    # 约束三角化保留凹口和斜边。面朝上，精确线框与面共用同一组输入点。
    mesh = rh.Mesh()
    indices = {}
    for triangle in sh.constrained_delaunay_triangles(poly).geoms:
        vertices = []
        for xy in sh.orient_polygons(triangle).exterior.coords[:-1]:
            if xy not in indices:
                indices[xy] = mesh.Vertices.Add(pt(xy))
            vertices.append(indices[xy])
        mesh.Faces.AddFace(*vertices)
    mesh.Normals.ComputeNormals()
    if not mesh.IsValid:
        raise ValueError("地块台面三角化失败")
    model.Objects.AddMesh(mesh, attr("PLATFORM", "Platform Z=0 m"))

    span = min(210., max(25., math.sqrt(poly.area) * .085))
    for label, ends in (("X", [(-span, 0), (span, 0)]), ("Y", [(0, -span), (0, span)])):
        line("ORIGIN", "Origin " + label, ends)
    model.Objects.AddTextDot(str(site["label"])[:80] + "  |  Z=0 m", pt((0, 0)), attr("ORIGIN", "Site"))
    if site.get("frontageCm"):
        front = _points(site["frontageCm"], False)
        line("FRONTAGE", "Street edge", front)
        a, b = max(zip(front, front[1:]), key=lambda pair: math.dist(*pair))
        length = math.dist(a, b)
        if length < .001:
            raise ValueError("临街线不能退化为单点")
        x, y = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        dx, dy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
        nx, ny = dy, -dx
        if poly.contains(Point(x + nx * .1, y + ny * .1)):
            nx, ny = -nx, -ny
        tip = x + nx * span, y + ny * span
        wings = [(x + nx * span * .65 + dx * span * f, y + ny * span * .65 + dy * span * f)
                 for f in (-.21, .21)]
        line("FRONTAGE", "Street arrow", [(x, y), tip])
        line("FRONTAGE", "Street arrow head", [wings[0], tip, wings[1]])

    refs = site.get("reference") or []
    if len(refs) > 256:
        raise ValueError("参考建筑过多")
    for i, ref in enumerate(refs):
        name = str(ref.get("name") or f"Building {i+1}")
        ring = _points(ref["ringCm"])
        z0, z1 = _number(ref["baseCm"]), _number(ref["topCm"])
        if len(model.Objects) + 2 + (len(ring) if z1 > z0 else 0) > _MAX_OBJECTS:
            raise ValueError("参考楼体棱边过多，请缩小参考范围")
        line("BUILDINGS", name + " base", ring, z0, True)
        line("BUILDINGS", name + " roof", ring, z1, True)
        if z1 > z0:
            for v in ring:
                model.Objects.AddLine(pt(v, z0), pt(v, z1), attr("BUILDINGS", name + " edge"))
    options = rh.File3dmWriteOptions()
    options.Version, options.SaveUserData = 7, True
    payload = model.ToByteArray(options)
    if not payload or len(payload) > _MAX_BYTES:
        raise ValueError("无法写入 Rhino 7 文件")
    return payload


def _xyz(p, scale):
    return tuple(round(_number(v * scale), 6) for v in (p.X, p.Y, p.Z))


def _curve_points(curve, scale, warnings, depth=0):
    """优先保留直线端点；圆弧按角度等分，完整圆保留 64 个方向。"""
    if not curve or depth > 12 or curve.SpanCount > 2048:
        raise ValueError("体块轮廓过于复杂，请合并圆弧或简化控制点")
    ok, line = curve.TryGetPolyline()
    if ok:
        if len(line) > 2049:
            raise ValueError("单条体块折线超过 2048 段")
        return [_xyz(p, scale) for p in line]
    if isinstance(curve, rh.PolyCurve):
        if curve.SegmentCount > 512:
            raise ValueError("组合曲线分段过多")
        points = []
        for i in range(curve.SegmentCount):
            pts = _curve_points(curve.SegmentCurve(i), scale, warnings, depth + 1)
            if points and math.dist(points[-1], pts[0]) > _EPS:
                raise ValueError("组合曲线的相邻段没有闭合")
            points.extend(pts[1:] if points else pts)
            if len(points) > 4096:
                raise ValueError("组合曲线过于复杂")
        return points
    ok, arc = curve.TryGetArc()
    if ok:
        angle = arc.EndAngle - arc.StartAngle
        n = min(64, max(12, math.ceil(abs(angle) * 64 / math.tau - 1e-8)))
        warnings.add("圆弧已按角度离散，整圆使用 64 段。")
        return [_xyz(arc.PointAt(arc.StartAngle + angle * i / n), scale) for i in range(n + 1)]
    # 非均匀缩放后的圆以及自由曲线按原曲线参数采样，保留所有跨距端点。
    breaks = curve.SpanVector()
    if not 2 <= len(breaks) <= 129:
        raise ValueError("自由曲线跨距过多，请减少控制点")
    warnings.add("自由曲线已沿原始曲线采样，请复核弧面轮廓。")
    k = max(1, 64 // (len(breaks) - 1))
    samples = [_xyz(curve.PointAt(a+(b-a)*i/k), scale)
               for a, b in zip(breaks, breaks[1:]) for i in range(k)]
    return samples + [_xyz(curve.PointAtEnd, scale)]


def _face_kind(face):
    """仅接受水平面和竖向柱面，不能把圆锥、斜顶或扭转面当作等截面。"""
    u, v = face.Domain(0), face.Domain(1)
    planar = face.IsPlanar()
    us = [0.5] if planar else [.09, .31, .54, .77, .93]
    vs = [0.5] if planar else [.12, .5, .88]
    for t in us:
        for s in vs:
            n = face.NormalAt(u.T0 + t * (u.T1-u.T0), v.T0 + s * (v.T1-v.T0))
            if not math.isfinite(n.Z) or n.X*n.X + n.Y*n.Y + n.Z*n.Z < .95:
                raise ValueError("实体存在退化曲面，请修复后重新导入")
            if planar and abs(abs(n.Z) - 1.) < 1e-10:
                return "cap"
            if abs(n.Z) > 1e-6:
                raise ValueError("当前支持水平退台和竖向墙面，斜屋面、倾斜或变截面请分层后导入")
    return "side"


def _cap(face, scale, warnings):
    outer, holes, z = None, [], None
    if len(face.Loops) > 129:
        raise ValueError("单个水平面的内环数量超过上限")
    for loop in face.Loops:
        pts = _curve_points(loop.To3dCurve(), scale, warnings)
        if len(pts) < 4 or math.dist(pts[0], pts[-1]) > _EPS:
            raise ValueError("实体水平面存在开放边界，请检查裸边")
        if z is None:
            z = pts[0][2]
        if any(abs(p[2]-z) > _EPS for p in pts):
            raise ValueError("顶面或底面不水平，请按实际楼层拆分")
        ring = [p[:2] for p in pts[:-1]]
        if loop.LoopType == rh.BrepLoopType.Outer and outer is None:
            outer = ring
        elif loop.LoopType == rh.BrepLoopType.Inner:
            holes.append(ring)
        else:
            raise ValueError("水平面包含不支持的退化边界，请清理裁剪曲面")
    if not outer:
        raise ValueError("实体缺少有效顶底面外环")
    poly = Polygon(outer, holes)
    if not poly.is_valid or poly.area < .001:
        raise ValueError("水平面存在自交、孔洞冲突或零面积轮廓")
    return z, poly


def _native(geometry, xf, scale, warnings):
    """Brep 裁剪环是原始边界，不依赖 Rhino 是否保存了显示网格。"""
    from mass_sections import parts, poly_band
    if isinstance(geometry, rh.Extrusion):
        if geometry.ProfileCount > 129 or not geometry.IsSolid:
            raise ValueError("拉伸对象需要封闭轮廓及顶底盖，内环数量不超过 128")
        brep = geometry.ToBrep(True)
    else:
        brep = geometry if xf is None else geometry.DuplicateBrep()
    if not brep or len(brep.Faces) > 2048 or len(brep.Trims) > 24000:
        raise ValueError("实体曲面过多或无法生成封闭实体")
    if xf is not None and not brep.Transform(xf):
        raise ValueError("无法应用块实例的空间变换")
    if not brep.IsSolid or not brep.IsManifold or not brep.IsValid:
        raise ValueError("必须是闭合且有效的 Brep 实体，请检查裸边与非流形边")
    caps = []
    n = 0
    for face in brep.Faces:
        if _face_kind(face) == "cap":
            z, poly = _cap(face, scale, warnings)
            n += sh.get_num_coordinates(poly)
            if n > 32000:
                raise ValueError("水平面裁剪环总顶点数过多")
            caps.append((z, poly))
    levels = {}
    for h, poly in sorted(caps, key=lambda item: item[0]):
        if not levels or h - current > _EPS:
            current = h
            levels[current] = []
        levels[current].append(poly)
    if not 2 <= len(levels) <= 65:
        raise ValueError("实体缺少水平顶底面或高度分段超过 64 层")
    # 垂直棱柱体的截面仅在水平边界处变化。对同高面做并集，再逐层翻转区域，
    # 能保留庭院、平台退台、悬挑和同层分离的多个完整外环。
    active, bands, previous = Polygon(), [], None
    for z, planes in levels.items():
        if previous is not None:
            for poly in parts(active):
                bands.append(poly_band(poly.simplify(.0001, preserve_topology=True), previous, z))
        if len(bands) > 256:
            raise ValueError("实体拆分后的独立截面数量过多")
        surface = sh.union_all(planes, grid_size=.0001)
        if abs(sum(p.area for p in planes)-surface.area) > .001 + surface.length * .001:
            raise ValueError("同一标高存在重叠面，请先在 Rhino 中做布尔并集")
        if z == next(reversed(levels)):
            if not active.is_valid or not surface.is_valid or active.is_empty or (
                active.symmetric_difference(surface).area > .001 + (active.length+surface.length)*.0025
            ):
                raise ValueError("上下裁剪轮廓不匹配，请检查非竖向墙面或曲面精度")
            break
        active = sh.symmetric_difference(active, surface, grid_size=.0001)
        previous = z
    return bands


def _mesh(geometry, xf, scale):
    from mass_sections import slice_triangles
    if len(geometry.Vertices) > _MAX_VERTICES or len(geometry.Faces) > 150000:
        raise ValueError("网格过于密集，请简化后再导入")
    if not geometry.IsValid or not geometry.IsClosed:
        raise ValueError("网格未闭合或无效，请补齐顶底面和侧壁")
    verts, faces = [], []
    vertices = geometry.Vertices
    for i in range(len(vertices)):
        pt = vertices.Point3dAt(i)
        if xf is not None:
            pt.Transform(xf)
        verts.append(_xyz(pt, scale))
    for f in geometry.Faces:
        faces.append((f.A, f.B, f.C))
        if f.IsQuad:
            faces.append((f.A, f.C, f.D))
    return slice_triangles(verts, faces)


def read_masses(data: bytes) -> dict:
    """只遍历文件中嵌入的建模对象。引用图层由对象元数据区分，不按名字丢弃新实体。"""
    if not isinstance(data, bytes) or not 96 <= len(data) <= _MAX_BYTES:
        raise ValueError("请导入完整的 3DM 文件，大小不超过 32 MiB")
    if not data.startswith(b"3D Geometry File Format ") or not data[24:32].strip().isdigit():
        raise ValueError("文件头不是有效的 3DM")
    try:
        model = rh.File3dm.FromByteArray(data)
    except Exception as exc:
        raise ValueError("无法解析 3DM 文件，请从 Rhino 另存为 7 或 8 版本") from exc
    if model is None:
        raise ValueError("3DM 文件损坏或版本不支持")
    unit = model.Settings.ModelUnitSystem.name
    if unit not in _UNITS:
        raise ValueError("请在 Rhino 中设置标准长度单位，无法换算无单位或自定义单位文件")
    scale = _UNITS[unit]
    if len(model.Objects) > _MAX_OBJECTS or len(model.Layers) > _MAX_OBJECTS:
        raise ValueError("文件对象或图层超过 4096，请仅导出建筑体块和地块参考")
    defs = {d.Id: d for d in model.InstanceDefinitions}
    layers = {layer.Index: layer.FullPath for layer in model.Layers}
    all_objects = {o.Attributes.ObjectId: o for o in model.Objects}
    warnings, masses = set(), []
    visited, total = 0, 0

    def visit(obj, xf=None, chain=(), prefix=""):
        nonlocal visited, total
        visited += 1
        if visited > _MAX_OBJECTS or len(chain) > 8:
            raise ValueError("嵌套块过深或展开后的对象过多，请简化后再导入")
        attr = obj.Attributes
        geo = obj.Geometry
        # Rhino 拉伸参考线或复制属性后，新实体也可能携带参考标记。
        # 只有本工具生成的线、标签与非闭合平台可略过，实际体量一律检查。
        if attr.GetUserString(_REF) == "1" and (
            isinstance(geo, (rh.Curve, rh.TextDot)) or (isinstance(geo, rh.Mesh) and not geo.IsClosed)
        ):
            return
        layer = layers.get(attr.LayerIndex, "")
        name = (prefix + (attr.Name or layer or f"体块 {len(masses)+1}"))[:128]
        if layer.startswith("LL59_"):
            warnings.add("参考图层上有新增对象，已按普通建模对象处理。建议移到 MASS 层。")
        if isinstance(geo, rh.InstanceReferenceGeometry):
            key = geo.ParentIdefId
            d = defs.get(key)
            if d is None or key in chain or d.UpdateType not in (
                rh.InstanceDefinitionUpdateType.Static, rh.InstanceDefinitionUpdateType.Embedded
            ):
                raise ValueError(f"{name} 的块定义缺失、循环或链接外部文件，请先在 Rhino 内嵌或炸开")
            tx = geo.Xform if xf is None else rh.Transform.Multiply(xf, geo.Xform)
            if not tx.IsValid or not tx.IsAffine or not abs(tx.Determinant) > 1e-12:
                raise ValueError(f"{name} 的块变换无效")
            for oid in d.GetObjectIds():
                if oid not in all_objects:
                    raise ValueError(f"{name} 的块定义包含缺失对象")
                visit(all_objects[oid], tx, chain + (key,), prefix + (attr.Name or d.Name or "块") + "/")
            return
        try:
            if isinstance(geo, (rh.Brep, rh.Extrusion)):
                bands = _native(geo, xf, scale, warnings)
            elif isinstance(geo, rh.Mesh):
                bands = _mesh(geo, xf, scale)
            elif isinstance(geo, (rh.Curve, rh.Point, rh.AnnotationBase, rh.TextDot)):
                warnings.add("已略过辅助曲线、点或标注，体块须为闭合实体。")
                return
            else:
                raise ValueError(f"暂不支持 {type(geo).__name__}，请转成闭合多重曲面或封闭网格")
        except ValueError as exc:
            raise ValueError(f"{name} · {exc}") from exc
        if not bands or len(bands) > 256:
            raise ValueError(f"{name} 缺少有效截面或超过 256 个截面")
        for band in bands:
            rings = band["ringsCm"]
            if not rings or len(rings) > 129 or any(not 3 <= len(r) <= 128 for r in rings):
                raise ValueError(f"{name} 水平截面过于复杂，每环应为 3 至 128 点，内环最多 128 个")
            total += sum(map(len, rings))
        if total > _MAX_VERTICES or len(masses) >= _MAX_MASSES:
            raise ValueError("请简化模型，体块最多 256 个，总轮廓点数最多 12 万")
        masses.append(dict(name=name, bands=bands))

    for obj in all_objects.values():
        if not obj.Attributes.IsInstanceDefinitionObject:
            visit(obj)
    if not masses:
        warnings.add("未找到闭合体块。请在 MASS 层创建带顶底盖的实体后再导入。")
    return dict(siteId=model.Strings.GetValue(_SITE) or None,
                stamp=model.Strings.GetValue(_STAMP) or None, unit=unit,
                objects=masses, warnings=sorted(warnings))


"""把本次正式建筑装配中的开放站表交给 UE。试装不创建可交互设备。"""
import math
import unreal as u


def clear(actor):
    walk = getattr(u, 'CityLiftWalkComponent', None)
    if walk is not None:
        walk.clear_walking(actor)
    cls = getattr(u, 'CityLiftComponent', None)
    return cls.clear_lifts(actor) if cls is not None else 0


def _number(v):
    if type(v) not in (int, float) or not math.isfinite(v):
        raise ValueError('电梯坐标和标高必须是有限数值')
    return float(v)


def install(actor, anchors, buildings, palette):
    count = stations = 0
    for key, anchor in anchors:
        spec = buildings.get(key)
        if not spec or not spec.get('lifts') or not spec.get('collision'):
            continue
        if not hasattr(u, 'CityLiftComponent'):
            raise RuntimeError('当前编辑器模块未包含电梯，请重新编译并重开工程')
        seen = set()
        heading = _number(spec['yaw'])
        angle = math.radians(heading)
        c, s = math.cos(angle), math.sin(angle)
        base_x, base_y, base_z = spec['origin']
        finishes = {role: palette.material(role, spec['style'])
                    for role in ('frame', 'door', 'trim', 'floor', 'light')}
        for lift in spec['lifts']:
            ident = lift['id']
            if not isinstance(ident, str) or not ident or ident in seen:
                raise ValueError('电梯编号缺失或重复')
            seen.add(ident)
            x, y = _number(lift['xCm']), _number(lift['yCm'])
            origin = u.Vector(base_x+c*x-s*y, base_y+s*x+c*y, base_z)
            yaw = heading + _number(lift['yawDegrees'])
            floors = [stop['floor'] for stop in lift['stops']]
            levels = [_number(stop['zCm']) for stop in lift['stops']]
            if not all(type(n) is int for n in floors):
                raise ValueError('电梯停站楼层须为整数')
            device = u.CityLiftComponent.install_lift(anchor, origin, yaw, floors, levels, finishes)
            if device is None:
                raise RuntimeError('电梯 %s 安装失败，请检查楼层顺序、层高及运行环境' % ident)
            count += 1
            stations += len(floors)
    needs_walk = count > 0 or any(spec.get("cityAccessEnabled") and spec.get("collision")
                                  for spec in buildings.values())
    enabled = bool(needs_walk and hasattr(u, 'CityLiftWalkComponent')
                   and u.CityLiftWalkComponent.enable_walking(actor))
    return dict(cityLifts=count, cityLiftStops=stations, cityWalkEnabled=enabled)


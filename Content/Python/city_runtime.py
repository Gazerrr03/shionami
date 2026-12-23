"""在唯一的 NewMap 执行器上装配建筑。试装只在 PIE 中改可见性和材质，离开即撤下。"""
import json
import time

import unreal as u

from city_finishes import CityPalette
from city_live import TTL, stamp, state_stamp
import live_layout as ll

_built = None
_live = None
_next_poll = 0.
_last_write = 0
_last_ticket = None
_pending_street = None


def _batches(actor, trial=False):
    name = 'LiveLayoutCityTrial' if trial else 'LiveLayoutCityBuilt'
    return [comp for comp in actor.get_components_by_class(u.InstancedStaticMeshComponent)
            if comp.component_has_tag(name)]


def _assemble(actor, anchor, spec, palette):
    import city_details
    receipt = city_details.prepare(spec)
    def finish(key):
        if key=='room' and spec.get('openings'):
            from gray_finishes import opening_material
            return opening_material(palette,spec['openings'])
        if key.startswith('env_'):
            from gray_finishes import envelope_material
            return envelope_material(palette,key)
        if key.startswith('zone_'):
            from gray_finishes import material as gray_material
            return gray_material(palette,key)
        if key.startswith('ip_'):
            from interior_finishes import material as interior_material
            return interior_material(palette,key)
        return palette.material(key,spec['style'])
    finishes = {key: finish(key) for key in spec['roles']}
    modules = palette.bind_profiles(spec['modules'],finishes,spec['style'])
    count = u.CityBuildingLibrary.assemble_building(actor, anchor, u.Vector(*spec['origin']),
                 float(spec['yaw']), modules, finishes, spec['collision'] and anchor is not None)
    if count != spec['count']:
        raise RuntimeError('建筑装配失败，预计 %d 件，返回 %s' % (spec['count'], count))
    if receipt:
        city_details.inspect(_batches(actor,anchor is None),anchor,spec,receipt)
    return count


def install(world, actor, payload, parts, components, road_finishes=None):
    """在蓝图完成定位后一次性装配所有实例，任何局部失败均交回标准提交回滚。"""
    global _built, _pending_street
    stop()
    # 蓝图在材质提交之后启用实体碰撞。只登记本批可通行铺装，下一次实体提交自动替换旧引用。
    paving = []
    for part, component in zip(parts,components):
        key = part.get('componentId','')
        if (key.startswith('street/') and part.get('collidable') and
                any(token in key for token in ('/road/','/walk/','/surface/','/floor/','/cap/'))):
            paving.append(component)
    _pending_street = (actor,paving,0) if paving else None
    _built = actor, [(p.get('componentId', p['id']), c) for p, c in zip(parts, components)]
    buildings = payload.get('cityBuildings', {})
    streets = payload.get('streetAssemblies', {})
    paint = payload.get('cityPaint', {})
    if not (buildings or paint or streets or payload.get('clearCityBuildings')):
        return {}
    palette = CityPalette(world)
    lib = u.CityBuildingLibrary
    if ll.DISTRICT:
        import district_lod
        district_lod.clear()
    import city_lifts
    city_lifts.clear(actor)
    lib.clear_buildings(actor, False)
    surfaces=u.StreetSurfaceLibrary
    surfaces.clear_surfaces(actor)
    grid=payload.get('surfaceGrid')
    draped=0
    slots = instances = road_count = 0
    found = set()
    try:
        for key, comp in _built[1]:
            if key in buildings:
                instances += _assemble(actor, comp, buildings[key], palette)
                found.add(key)
            elif key in streets:
                spec = streets[key]
                count = lib.assemble_building(actor, comp, u.Vector(*spec['origin']), 0.,
                                              spec['modules'], road_finishes, True) if spec['count'] else 0
                if count != spec['count']:
                    raise RuntimeError('道路装配失败，预计 %d 件，返回 %s' % (spec['count'], count))
                if spec.get('surfaceCount'):
                    n=surfaces.drape_surfaces(actor,comp,u.Vector(*spec['origin']),spec['surfaceModules'],
                        road_finishes,u.Vector(*grid['originCm'],0.),grid['stepCm'],grid['cols'],grid['rows'],grid['heightsCm'])
                    if n!=spec['surfaceCount']:
                        raise RuntimeError('坡面铺装装配失败，预计 %d 件，返回 %s' % (spec['surfaceCount'],n))
                    draped+=n
                road_count += count
                found.add(key)
            elif key in paint:
                slots += palette.paint(comp, paint[key])
                found.add(key)
        batches = _batches(actor)
        street_meshes = [m for m in batches if m.component_has_tag('LiveLayoutStreetBuilt')]
        if (found != (buildings.keys() | paint.keys() | streets.keys()) or instances != payload.get('cityInstances', 0)
                or draped!=payload.get('surfaceCount',0) or surfaces.count_surfaces(actor)!=draped
                or road_count+draped != payload.get('streetMeshCount', 0)
                or sum(m.get_instance_count() for m in street_meshes) != road_count
                or lib.count_building_instances(actor, False) != instances+road_count):
            raise RuntimeError('道路或建筑定位、材质或实例数不符')
        surface_batches = [m for m in street_meshes if m.component_has_tag('LiveLayoutStreetPaving')]
        if surface_batches:
            paving.extend(surface_batches)
            _pending_street = (actor,paving,0)
        mesh_count=sum(c.component_has_tag('LiveLayoutStreetDraped') for c in
                       actor.get_components_by_class(u.DynamicMeshComponent)) if draped else 0
        lift_report = city_lifts.install(actor, _built[1], buildings, palette)
        if ll.DISTRICT:
            lift_report.update(district_lod.install(actor,_built[1],buildings,palette,batches))
        details = [b['cityDetail'] for b in buildings.values() if 'cityDetail' in b]
        if details:
            lift_report.update(cityDetailBuildings=len(details),cityDetailInstances=sum(d['count'] for d in details),
                               cityDetailBatches=sum(m.component_has_tag('LiveLayoutCityDetail') for m in batches))
        return dict(**lift_report, cityBuildings=len(buildings), cityInstances=instances, cityPaintSlots=slots,
                    cityRoofParts=sum(s.get('roofParts',0) for s in buildings.values()),
                    cityKitParts=sum(s.get('kitParts',0) for s in buildings.values()),
                    cityRoofGroups=sum(s.get('sharedRoof',False) for s in buildings.values()),
                    cityBatches=len(batches)-len(street_meshes), streetMeshCount=road_count+draped,
                    streetAnchors=len(streets), streetBatches=len(street_meshes)+mesh_count,
                    surfaceCount=draped,surfaceBatches=mesh_count)
    except Exception:
        city_lifts.clear(actor)
        lib.clear_buildings(actor, False)
        surfaces.clear_surfaces(actor)
        raise


def _valid(obj):
    if obj is None:
        return False
    try:
        return u.SystemLibrary.is_valid(obj)
    except (TypeError, ReferenceError, RuntimeError):
        # PIE 回收后的 Python 包装仍可能存在，空 ObjectInstance 不能传给 IsValid。
        return False


def stop():
    global _live
    trial, _live = _live, None
    if not trial or not _valid(trial['actor']):
        return
    u.CityBuildingLibrary.clear_buildings(trial['actor'], True)
    for comp, shown in trial['shown']:
        if _valid(comp):
            comp.set_visibility(shown, False)
    for comp, originals in trial['paints']:
        if _valid(comp):
            for slot, mat in enumerate(originals):
                if _valid(mat) and comp.get_material(slot) != mat:
                    comp.set_material(slot, mat)


def _members(actor, ids):
    if _built and _valid(_built[0]) and _built[0] == actor and all(_valid(c) for _, c in _built[1]):
        return [c for key, c in _built[1] if key in ids]
    # 纯白盒不触发材质回放。命令若已切换到线框，改从正式回执解析 ID。
    record = ll.read_json(ll.COMMAND, {})
    if record.get('preview'):
        record = ll.read_json(ll.ROOT/'solid-receipt.json', {})
    parts = record.get('parts', [])
    comps = actor.get_editor_property('SolidBuilt')
    if len(comps) != len(parts):
        raise RuntimeError('实体正在切换，请稍后再试')
    return [c for p, c in zip(parts, comps) if p.get('componentId', p['id']) in ids
            or ('componentId' not in p and any(p['id'].startswith(k+'/') for k in ids))]


def _ad_batches(actor, items, palette, style):
    """按正式网格的材质排列试装。广告和内窗着色器没有 ISM 变体，不将它们替换为默认材质。"""
    import rain_trial
    meshes = {}
    painted = 0
    for item in items:
        part = rain_trial.expand(item)
        path = part['meshPath']
        if path not in meshes:
            mesh = u.load_asset(path)
            if not isinstance(mesh, u.StaticMesh) or not mesh.get_material(0):
                raise ValueError('未找到已入库的广告或外壳 ' + path)
            meshes[path] = mesh
        mesh = meshes[path]
        comp = u.CityBuildingLibrary.preview_facade(actor, mesh,
            u.Vector(*part['position'].values()), float(part['rotation']['yaw']),
            u.Vector(*part['scale'].values()))
        if not comp or comp.get_editor_property('static_mesh') != mesh:
            raise RuntimeError('临时广告网格核验失败 ' + path)
        if item['kind'] != 'board' and style:
            painted += palette.paint(comp, style)
    return len(meshes), painted


def _hide(components):
    for comp in components:
        _live['shown'].append((comp, comp.is_visible()))
        comp.set_visibility(False, False)


def _show(world, msg):
    global _live
    cls = u.load_class(None, '/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C')
    actors = u.GameplayStatics.get_all_actors_of_class(world, cls)
    if len(actors) != 1 or state_stamp() != msg['state']:
        raise RuntimeError('场景已变化，试装已停止')
    actor = actors[0]
    stop()
    members = _members(actor, set(msg['ids']))
    _live = dict(actor=actor, state=msg['state'], shown=[], paints=[])
    palette = CityPalette(world)
    report = {}
    covered = set()
    painted = 0
    if 'ads' in msg:
        covered = set(_members(actor, set(msg['adHide']))) if msg['adHide'] else set()
        ads = msg['ads']
        batches, painted = _ad_batches(actor, ads, palette, msg.get('paint'))
        boards = sum(item['kind'] == 'board' for item in ads)
        report.update(adInstances=boards, adHosts=len(ads)-boards, adBatches=batches, adHidden=len(covered))
    if 'assembly' in msg:
        count = _assemble(actor, None, msg['assembly'], palette)
        children = [m for m in _batches(actor) if m.get_attach_parent() in members]
        _hide(set(members+children) | covered)
        return dict(instances=count, hidden=len(members), batches=len(_batches(actor, True)), **report)
    if not members:
        raise ValueError('当前已提交场景中没有这栋原楼，请先应用草案')
    _hide(covered)
    for comp in members:
        if comp in covered:
            continue
        _live['paints'].append((comp, list(comp.get_materials())))
        painted += palette.paint(comp, msg['paint'])
    return dict(painted=painted, members=len(members), **report)


def tick(editor, is_new_map):
    """按需检查最新请求。写入合并，重建只发生在目标楼体，超时或切图恢复旧楼。"""
    global _next_poll, _last_write, _last_ticket, _built, _live, _pending_street
    if _pending_street:
        owner, surfaces, frames = _pending_street
        _pending_street = None
        if _valid(owner) and _built and _built[0] == owner and editor.get_game_world():
            if frames < 2:
                _pending_street = (owner,surfaces,frames+1)
            elif all(_valid(c) for c in surfaces):
                sealed = u.CityBuildingLibrary.seal_street_seams(owner,surfaces)
                expected = sum(c.get_instance_count() if isinstance(c,u.InstancedStaticMeshComponent) else 1 for c in surfaces)
                if sealed < expected and frames < 12:
                    _pending_street = (owner,surfaces,frames+1)
                else:
                    u.log('LIVE_LAYOUT_STREET_SEAMS %d/%d frame=%d' % (sealed,expected,frames))
    now = time.monotonic()
    if ll.DISTRICT and _built and _valid(_built[0]) and not _live:
        import district_lod
        district_lod.tick(editor.get_game_world(),_assemble)
    if now < _next_poll:
        return
    _next_poll = now + .04
    if _built or _live:
        world = editor.get_game_world()
        if not world:
            # 在世界已销毁的帧放弃旧引用，禁止跨播放会话继续触碰子组件。
            _built = _live = None
            _last_write = stamp(ll.ROOT/'city-live.json')
            return
        if _built and not _valid(_built[0]):
            _built = None
    path = ll.ROOT/'city-live.json'
    write = stamp(path)
    if not _live and write == _last_write:
        return
    ticket = None
    try:
        world = editor.get_game_world()
        if not is_new_map(world) or abs(time.time() - write/1.e9) > TTL:
            _last_write = write
            stop()
            return
        if _live and (_live['state'] != state_stamp() or not _valid(_live['actor'])):
            stop()
        if write == _last_write:
            return
        _last_write = write
        msg = ll.read_json(path, {})
        if msg.get('action') != 'show':
            stop()
            return
        ticket = msg['ticket']
        if ticket == _last_ticket:
            return
        _last_ticket = ticket
        start = time.perf_counter()
        result = _show(world, msg)
        ll.atomic(ll.ROOT/'city-live-result.json', dict(ok=True, ticket=ticket, **result,
                  buildMs=round((time.perf_counter()-start)*1000, 2)))
    except Exception as err:
        stop()
        u.log_warning('CITY_BUILDING_TRIAL '+str(err))
        if ticket:
            ll.atomic(ll.ROOT/'city-live-result.json', dict(ok=False, ticket=ticket, error=str(err)))

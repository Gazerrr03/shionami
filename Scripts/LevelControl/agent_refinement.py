"""AI 深化试算。调用既有草案编译器，不接受任意操作、删除列表、文件路径或执行命令。"""


def verify(draft, req):
    import draft_workspace
    op = req['refinement']
    put = req.get('put', [])
    before = draft['objects']
    if not isinstance(put, list) or len(put) > (512 if op == 'preview_library' else 32):
        raise ValueError('单次最多新建 32 个白盒构件。')
    extra = {}
    if op == 'preview_library':
        import unified_layout
        entry = req['library']
        design = unified_layout.library_design(entry['key'],entry['originCm'],entry['instance'])
        exact = unified_layout.merge_design({'components':[]}, design)[1]
        if put != exact or any(c['id'] in before for c in put):
            raise ValueError('构件版本变化或实例已存在，请重新读取。')
    elif op == 'preview_road_network' and not put:
        old = draft.get('street') or {}
        street = req['street']
        roads = street['roads']
        n = len(old.get('roads', []))
        if (len(roads)-n not in (6, 9, 12) or roads[:n] != old.get('roads', [])
                or any(k != 'roads' and v != street.get(k) for k,v in old.items())
                or set(street)-set(old)-{'version','seed','network','radiusCm','roads','planting','overrides','exclusions'}
                or any(set(r)-{'id','a','b','widthCm','bikeCm','walkCm','depthCm','frontCm'} for r in roads[n:])):
            raise ValueError('只能按预设追加完整的社区路网。')
        extra['street'] = street
    elif op == 'preview_terrain' and not put and not draft.get('terrain'):
        terrain = req['terrain']
        if terrain['source'] != 'design' or terrain['cols'] != 64 or terrain['rows'] != 64:
            raise ValueError('只支持新建 64 × 64 的设计高度场。')
        extra['terrain'] = terrain
    elif op=='preview_region_finish' and put:
        import level_finish
        for item in put:
            old=before[item['id']]
            if any(old.get(k) for k in ('generatedBy','locked','editorHidden','kit','refinement','excludedPartIds','blockHouse')):
                raise ValueError('目标白盒受保护。')
            if not item.get('levelFinish') or item!=dict(old,levelFinish=item['levelFinish']):
                raise ValueError('深化只能附加饰面参数。')
            level_finish.meshes(item)
    elif op == 'preview_level_parts' and put:
        for c in put:
            if (c.get('kind') not in ('floor','platform','wall','box','ramp','stairs','pillar','low_wall')
                    or set(c)-{'id','kind','sizeCm','positionCm','yawDegrees','level','editorLabel','stepCount','openings'}
                    or c['id'] in before or c.get('openings')):
                raise ValueError('只能新增独立白盒几何。')
    elif len(put) == 1 and op in ('preview_opening','preview_building','preview_room_layout','preview_kit'):
        new = put[0]
        old = before.get(new['id'])
        if old and (old.get('locked') or old.get('generatedBy') or old.get('editorHidden')):
            raise ValueError('目标构件不可编辑。')
        if op == 'preview_opening':
            if not old or old.get('kind') not in ('wall','low_wall','door_wall','window_wall') or new != dict(old, openings=new.get('openings')):
                raise ValueError('只能调整直墙洞口。')
        elif op == 'preview_kit':
            if old or new.get('kind') != 'city_kit':
                raise ValueError('装配须使用独立 ID。')
        else:
            if new.get('kind') != 'city_building' or (old and old.get('kind') != new['kind']) or (not old and op=='preview_room_layout'):
                raise ValueError('需要参数建筑。')
            if old:
                allowed={'cityModules','cityShapeKey','cityPlan'}
                if op=='preview_building':
                    allowed.update({'cityForm','cityStyle','sizeCm','planFootprintsCm','positionCm','yawDegrees',
                                    'editorLabel','cityEntranceCm','elevationCm'})
                if any(old.get(k) != new.get(k) for k in (old.keys() | new.keys()) - allowed):
                    raise ValueError('试算不能改动建筑的来源、锁定或其他专用数据。')
        if not old and any(k in new for k in ('generatedBy','locked','editorHidden','assetPath','meshPath','blockHouse','cityDetail')):
            raise ValueError('包含未开放的参数。')
    else:
        raise ValueError('不支持该深化请求。')
    result = draft_workspace.edit(draft, dict(action='patch', opId=req['opId'], versions=req['versions'],
                                               revision=req['revision'], put=put, remove=[], **extra))
    return dict(draftId=req['draftId'], revision=req['revision'], put=result['put'], remove=result['remove'])

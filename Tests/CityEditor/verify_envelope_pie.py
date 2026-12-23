"""仅用于无人值守的隔离副本。按建筑局部坐标复核 PIE 实体、材质、通道与截图。"""
import json,math,os,sys,traceback
from collections import Counter,defaultdict
from pathlib import Path

import unreal as u

root=Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
review=Path(os.environ['SP4_OUT']).resolve()
assert root==Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213') and review.is_relative_to(root/'Saved/StreetQA/StreetReview')
assert os.environ.get('LL59_EXPORT_TEST')==str(root) and '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
import live_layout as ll
import city_building,city_envelope,city_finishes,city_runtime
import unified_layout_editor as editor
sys.path.insert(0,str(root/'ArtSource/RainCrossing'))
from view_ue import set_view,at_view,gs


def world_point(house,point):
    ox,oy,oz=house['positionCm']
    a=math.radians(house.get('yawDegrees',0))
    c,s=math.cos(a),math.sin(a)
    x,y,z=point
    return [ox+x*c-y*s,oy+x*s+y*c,house.get('elevationCm',oz)+z]


def surface(mat,roles,report,errors):
    """核对运行时材质和实际采样参数，避免只检查导出 JSON。"""
    parent=mat.get_base_material().get_path_name()
    report.update(parent=parent,roles=sorted(roles),material=mat.get_name())
    for role in roles:
        if role in ('light','glass'):
            if mat.get_base_material().get_name()!=city_finishes._FILMS[role][0]:
                errors.append('film/'+role)
            continue
        if parent!=city_finishes._PARENT:
            errors.append('parent/'+role)
            continue
        if not role.startswith('env_'):continue
        kind,tint=city_envelope.ROLE.fullmatch(role).groups()
        if kind=='oak':
            expected=['T_IP_Oak_'+suffix for suffix in ('BC','N','ORM')]
            period,ref=180.,'#A17E57'
        else:
            finish=city_finishes._FINISHES[kind]
            expected=[path.rsplit('/',1)[-1] for path in (finish.color_map,finish.normal_map,finish.orm_map)]
            period,ref=finish.period_cm,finish.reference
        textures=[mat.get_texture_parameter_value(k+' A') for k in ('Albedo Color','Normal','MaskORM')]
        names=[obj.get_name() if obj else None for obj in textures]
        scale=mat.get_scalar_parameter_value('Size A')
        color=mat.get_vector_parameter_value('Albedo Tint A')
        rgb=[color.r,color.g,color.b]
        wanted=[v/r for v,r in zip(city_finishes._linear('#'+tint),city_finishes._linear(ref))]
        report.update(textures=names,periodCm=round(100/scale,3) if scale else None,
                      tint=[round(v,6) for v in rgb])
        if names!=expected or abs(scale-100/period)>.0001 or math.dist(rgb,wanted)>.0001:
            errors.append('projected/'+role)


def inspect_openings(batches,house,report):
    """按原窗片顺序核对五列实例数据，确认未选楼层仍走旧视差路径。"""
    setting=house.get('cityEnvelope',{}).get('openings')
    if not setting:return
    p=house['cityForm']
    ground=not house.get('cityAccess') and p['priority']=='P1' and p.get('interior') in ('shop','lobby')
    table,rooms=city_building.night_windows(house['cityModules'],house['id'],p['use'],house.get('cityNight',52),ground)
    expected=[r for r in json.loads(table) if r[1]=='room']
    values=dict(MaskWidth=setting['widthPct']/100,MaskHeight=setting['heightPct']/100,
                MaskX=setting['offsetX']/100,MaskY=setting['offsetY']/100,
                MaskStyle=['single','double','transom'].index(setting['style']))
    errors=report['errors']
    info=report['openings']=dict(rooms=rooms,masked=0,fromFloor=setting['fromFloor'])
    index=0
    for batch in batches:
        mat=batch.get_material(0)
        if not mat or not mat.get_base_material() or mat.get_base_material().get_name()!='M_CE_OpeningInterior':
            continue
        info.update(material=mat.get_name(),params={key:round(mat.get_scalar_parameter_value(key),5) for key in values})
        if info['params']!=values:errors.append('openings/parameters')
        stride=batch.get_editor_property('num_custom_data_floats')
        data=list(batch.get_editor_property('per_instance_sm_custom_data'))
        if stride!=5 or len(data)!=batch.get_instance_count()*5 or not batch.is_visible():
            errors.append('openings/stride')
            continue
        for i in range(batch.get_instance_count()):
            if index>=rooms:
                errors.append('openings/unexpected')
                break
            row=expected[index]
            masked=row[10]>=setting['fromFloor']
            x,y,kind,brightness,phase=data[5*i:5*i+5]
            if bool(brightness>=1.1)!=masked or abs(brightness-row[13]-int(masked))>.0001 or (
                    abs(x-row[6])>.01 or abs(y-row[8])>.01 or kind!=row[12] or abs(phase-row[14])>.0001):
                errors.append('openings/'+row[0])
            info['masked']+=int(brightness>=1.1)
            index+=1
    if index!=rooms:errors.append('openings/count')
    report['counts'].update(rooms=rooms,masked=info['masked'])


def inspect_batches(actor,house,report):
    """用中心点索引查找同楼的 ISM。再核对网格、缩放、转角和碰撞，允许同色既有墙体合批。"""
    errors=report['errors']
    anchors=city_runtime._members(actor,{house['id']})
    if len(anchors)!=1:errors.append('anchor/'+house['id'])
    categories=Counter()
    lookup=defaultdict(list)
    # 入口灯箱按 UE 阅读方向镜像排字，核对导出后的每一笔位置。
    rows=json.loads(city_building.unreal_lettering(house['cityModules']))
    catalog=city_envelope._catalog(house,house['cityForm'])
    settings=house.get('cityEnvelope',{'faces':[]})
    pieces={piece['uid']:dict(name=piece['name'],kind=piece['kind'],enabled=piece['enabled'],
               levels=[],expected=0,instances=0) for piece in settings.get('pieces',[])}
    if pieces:report['pieces']=pieces
    owners={}
    prefixes=set()
    for f in settings['faces']+[p for p in settings.get('pieces',[]) if p['enabled']]:
        owner='annex' if f['id'].startswith('annex_') else 'main'
        for level in range(f['fromFloor'],f['toFloor']+1):
            for name in catalog[f['id'],level]:
                prefixes.add((owner,'f%d'%level,name))
    for row in rows:
        key=row[0]
        part=city_envelope.PART.match(key)
        piece=city_envelope.PIECE.match(key)
        if not house.get('cityEnvelope') or report.get('complete') and not piece and not part and not row[1].startswith('env_'):
            category='parametric'
        elif piece:
            uid=key[piece.end():].split('/')[0].removeprefix('u-')
            info=pieces[uid]
            info['expected']+=1
            if row[10] not in info['levels']:info['levels'].append(row[10])
            owners[key]=uid
            category='parts'
        elif part:category='roof' if part.group(2)=='crown' else 'features'
        elif row[1].startswith('env_'):category='painted'
        else:
            fields=key.split('/')
            if len(fields)<4:continue
            face=fields[3] if fields[2] in ('real','finish') else fields[2]
            if (fields[0],fields[1],face) not in prefixes:continue
            category='facade'
        categories[category]+=1
        # 四舍五入到整厘米用于索引，边界项另查相邻桶。
        lookup[tuple(round(t) for t in row[3:6])].append(row)
    batches=[]
    instances=0
    attached=[batch for batch in city_runtime._batches(actor) if batch.get_attach_parent() in anchors]
    for batch in attached:
        mesh=batch.get_editor_property('static_mesh')
        if not mesh:continue
        path=mesh.get_path_name()
        if path not in city_building.UNITS.values():continue
        ids=[]
        roles=set()
        collision=batch.get_collision_enabled()!=u.CollisionEnabled.NO_COLLISION
        for i in range(batch.get_instance_count()):
            t=batch.get_instance_transform(i,False)
            xyz=t.translation.to_tuple()
            buckets=[tuple(round(v) for v in xyz)]
            for axis,v in enumerate(xyz):
                if abs(v-round(v))>.49:
                    buckets+=[k[:axis]+(round(v)+(-1 if v<round(v) else 1),)+k[axis+1:] for k in buckets]
            candidates=[r for k in buckets for r in lookup.get(k,()) if math.dist(xyz,r[3:6])<.05]
            if not candidates:continue
            lengths=[100*v for v in t.scale3d.to_tuple()]
            yaw=t.rotation.rotator().yaw
            row=next((r for r in candidates if path==city_building.UNITS[r[2]]
                      and math.dist(lengths,r[6:9])<.05 and abs(math.remainder(yaw-r[9],360))<.01),None)
            if not row:continue
            lookup[tuple(round(v) for v in row[3:6])].remove(row)
            if (row[11] and house.get('collision',True))!=collision:errors.append('collision/'+row[0])
            if row[0] in owners:pieces[owners[row[0]]]['instances']+=1
            ids.append(row[0])
            roles.add(row[1])
        if ids:
            if not batch.is_visible():errors.append('hidden/'+ids[0])
            instances+=len(ids)
            info=dict(mesh=mesh.get_name(),count=len(ids),total=batch.get_instance_count(),
                      collision=collision,sampleIds=ids[:3])
            surface(batch.get_material(0),roles,info,errors)
            batches.append(info)
    for uid,info in pieces.items():
        if info['enabled']!=bool(info['instances']) or info['expected']!=info['instances']:
            errors.append('parts/'+uid)
    if not instances and not settings.get('openings') and not pieces:errors.append('empty/'+house['id'])
    errors.extend('missing/'+r[0] for candidates in lookup.values() for r in candidates)
    report.update(batches=batches,counts={**categories,'checked':instances,'batches':len(batches)})
    inspect_openings(attached,house,report)
    return rows


def inspect_paths(world,house,rows,custom,report):
    pawn=gs.get_player_pawn(world,0)
    def trace(label,a,b,blocked):
        start,end=[u.Vector(*world_point(house,point)) for point in (a,b)]
        hit=u.SystemLibrary.capsule_trace_single_by_profile(
            world,start,end,34,88,'Pawn',False,[pawn],u.DrawDebugTrace.NONE,True)
        ok=blocked==bool(hit)
        report['capsules'].append(dict(id=label,blocked=bool(hit),expected=blocked,ok=ok))
        if not ok:report['errors'].append('path/'+label)
    if house.get('collision',True):
        # 每种构件实例按 UID 取一处实际装配进行胶囊扫掠，不重复探测跨层复制项。
        checked=set()
        kinds={'u-'+p['uid']:p['kind'] for p in house.get('cityEnvelope',{}).get('pieces',[]) if p['enabled']}
        for key,role,shape,x,y,z,w,d,h,yaw,n,hit in rows:
            piece=city_envelope.PIECE.match(key)
            if piece:
                uid=key[piece.end():].split('/')[0]
                if uid in checked:continue
                a=math.radians(yaw)
                # 正局部 y 指向室内，正局部 x 沿立面。
                def point(delta,height):
                    return [x-delta*math.sin(a),y+delta*math.cos(a),height]
                if key.endswith('/project/deck'):
                    top=z+h/2
                    trace(key,point(0,top+115),point(0,top+42),True)
                    trace(key+'/guard',point(0,top+94),point(-d/2-35,top+94),True)
                    checked.add(uid)
                elif kinds.get(uid)=='bay' and key.endswith('/glass') and hit:
                    trace(key,point(-80,z),point(-2,z),True)
                    checked.add(uid)
                continue
            if not city_envelope.PART.match(key) or '/crown/' not in key:continue
            if key.endswith('/walk'):
                a=math.radians(yaw)
                dx,dy=(w/2-55)*math.cos(a),(w/2-55)*math.sin(a)
                trace(key,[x-dx,y-dy,z+94],[x+dx,y+dy,z+94],False)
            if key.endswith(('/unit1/body','/bed1/body')):
                trace(key,[x,y,z+h/2+115],[x,y,z+h/2+42],True)
    for item in custom:
        trace(item['id'],item['a'],item['b'],item['blocked'])


class EnvelopeCheck:
    frame=0
    layout=ll.read_json(review/'PlanCheck.json',{})

    def run(self,dt):
        file=review/'Capture.json'
        if not file.is_file():return
        try:
            world=editor.menu.editor.get_game_world()
            if not world or '/UEDPIE_' not in world.get_path_name():return
            pc=gs.get_player_controller(world,0)
            if not pc:return
            name=ll.read_json(file,{})['name']
            assert name in self.layout['poses'] and Path(name).name==name
            target=review/(name+'.png')
            if self.frame==0:
                u.SystemLibrary.execute_console_command(world,'DisableAllScreenMessages',pc)
                u.SystemLibrary.execute_console_command(world,'t.MaxFPS 35',pc)
                scene=ll.read_json(ll.ROOT/'scene.json',{})
                owner=self.layout.get('owners',{}).get(name,self.layout.get('id'))
                self.house=next(c for c in scene['components'] if c.get('cityForm') and
                                (c['id']==owner if owner else c.get('cityEnvelope')))
                pose=self.layout['poses'][name]
                self.pose=world_point(self.house,pose[:3])+[pose[3],pose[4]+self.house.get('yawDegrees',0),pose[5]]
                set_view(world,pc,self.pose)
            self.frame+=1
            if self.frame==20 and not at_view(world,self.pose):set_view(world,pc,self.pose)
            if self.frame==60:
                assert at_view(world,self.pose),self.pose
                actor,=gs.get_all_actors_of_class(world,u.load_class(None,'/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C'))
                self.info=dict(capsules=[],errors=[],camera=self.pose,executor=actor.get_name(),id=self.house['id'],
                               complete=self.layout.get("complete",False))
                rows=inspect_batches(actor,self.house,self.info)
                traces=self.layout.get('traces',{}).get(self.house['id'],[])
                inspect_paths(world,self.house,rows,traces,self.info)
                u.SystemLibrary.execute_console_command(world,'HighResShot 1 filename="'+target.as_posix()+'"',pc)
            if self.frame>380:raise TimeoutError(name)
            if self.frame>=62 and target.exists() and target.read_bytes()[-8:]==bytes.fromhex('49454e44ae426082'):
                file.unlink()
                ll.atomic(review/(name+'.json'),self.info)
                self.frame=0
        except Exception:
            file.unlink(missing_ok=True)
            (review/'Error.txt').write_text(traceback.format_exc(),encoding='utf8')
            self.frame=0


envelope_probe=EnvelopeCheck()
envelope_probe.handle=u.register_slate_post_tick_callback(envelope_probe.run)

# 仅隔离测试，操作该副本的默认相机和 Pawn 碰撞查询。
import sys,traceback,math,json
from pathlib import Path
review=Path(os.environ['SP4_OUT']).resolve()
assert root==Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213') and review.is_relative_to(root/'Saved/StreetQA/StreetReview')
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
import live_layout as ll
import unified_layout_editor as editor
sys.path.insert(0,str(root/'ArtSource/RainCrossing'))
from view_ue import set_view,at_view,gs

class IndoorCheck:
    frame=0
    layout=ll.read_json(review/'PlanCheck.json',{})
    poses={'Window':[-1644,-457,533,-2,-90,88],'Facade':[-1550,-2190,198,12,58,78],
        'Materials':[981,-252,162,1,88,82],'Oak':[42,-148,165,-3,92,79],
        'Walnut':[-2060,-248,491,4,-85,87],'Trim':[-515,120,40,-6,40,73],
        'Closeup':[15,138,140,0,63,64],'Landing':[-2030,730,151,-6,-140,78],
        'Office':[-690,-88,532,-2,-150,82],'Door':[-90,-80,147,-3,60,83],
        'Stair':[-1290,418,156,-1,178,77],'Prism':[-1780,-680,185,14,29,75]}

    def gray_batches(self,actor):
        """从已挂在本楼定位件上的 ISM 读回实体。按局部坐标核对每一张铺面，避免同材质外墙混入。"""
        import city_runtime
        catalog={'zone_stone':('T_Rain_Sidewalk_',240.),'zone_wood':('T_IP_Oak_',180.),
                 'zone_soft':('T_IP_Plaster_',160.)}
        pending={r[0]:r for r in json.loads(self.house['cityModules']) if r[1] in catalog}
        result=[]
        if not pending:return result
        anchors=city_runtime._members(actor,{self.house['id']})
        for batch in city_runtime._batches(actor):
            if batch.get_attach_parent() not in anchors:continue
            mesh=batch.get_editor_property('static_mesh')
            if not mesh or mesh.get_path_name()!='/Engine/BasicShapes/Cube.Cube':continue
            keys=[]
            role=None
            for i in range(batch.get_instance_count()):
                t=batch.get_instance_transform(i,False)
                size=[v*100 for v in t.scale3d.to_tuple()]
                if abs(size[2]-.3)>.005:continue
                key=next((k for k,row in pending.items() if math.dist(row[3:6],t.translation.to_tuple())<.1),None)
                if key is None:continue
                row=pending.pop(key)
                if (math.dist(row[6:9],size)>.1 or abs(math.remainder(t.rotation.rotator().yaw-row[9],360.))>.01
                        or role and role!=row[1]):
                    self.info['errors'].append('gray/geometry/'+key)
                role=row[1]
                keys.append(key)
            if not keys:continue
            mat=batch.get_material(0)
            parent=mat.get_base_material().get_path_name()
            tex=[mat.get_texture_parameter_value(k+' A').get_name() for k in ('Albedo Color','Normal','MaskORM')]
            family,period=catalog[role]
            scale=mat.get_scalar_parameter_value('Size A')
            clear=batch.get_collision_enabled()==u.CollisionEnabled.NO_COLLISION
            count=batch.get_instance_count()
            if (not clear or not batch.is_visible() or len(keys)!=count or abs(scale-100./period)>.0001
                    or parent!='/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster'
                    or tex!=[family+s for s in ('BC','N','ORM')]):
                self.info['errors'].append('gray/surface/'+role)
            result.append(dict(role=role,count=count,ids=keys,parent=parent,textures=tex,mesh=mesh.get_name(),
                               collision=str(batch.get_collision_enabled()),noCollision=clear,
                               periodCm=round(100./scale,3) if scale else None,visible=batch.is_visible()))
        self.info['errors'].extend('gray/missing/'+k for k in pending)
        return result

    def inspect(self,world,pc):
        house=self.house
        report={'capsules':[],'errors':[]}
        pawn=gs.get_player_pawn(world,0)
        def trace(label,x,y,z,nx,ny,solid,reach=47):
            px,py,pz=house['positionCm']
            a=u.Vector(px+x+reach*nx,py+y+reach*ny,pz+z+92)
            b=u.Vector(px+x-reach*nx,py+y-reach*ny,pz+z+92)
            h=u.SystemLibrary.capsule_trace_single_by_profile(world,a,b,34,88,'Pawn',False,[pawn],u.DrawDebugTrace.NONE,True)
            ok=bool(h)==solid
            report['capsules'].append(dict(id=label,blocked=bool(h),ok=ok))
            if not ok:report['errors'].append(label)
        for level in house['cityPlan']['levels']:
            n=level['floor']
            z=house['cityMassing']['levelsCm'][n-1]+(3 if n==1 else 18)
            for wall in level['walls']:
                x,y=wall['a']
                dx,dy=wall['b'][0]-x,wall['b'][1]-y
                size=math.hypot(dx,dy)
                for door in wall['doors']:
                    t=door['offsetCm']/size
                    trace('f%d/%s/%s'%(n,wall['id'],door['id']),x+t*dx,y+t*dy,z,-dy/size,dx/size,False)
        if self.layout:
            for level in self.layout['levels']:
                n=level['floor']
                z=house['cityMassing']['levelsCm'][n-1]+(3 if n==1 else 18)
                seen=set()
                for line in level['lines']:
                    for (x,y),(u1,v) in zip(line,line[1:]):
                        if (x,y,u1,v) in seen:continue
                        seen.add((x,y,u1,v))
                        size=math.hypot(u1-x,v-y)
                        if size>0:
                            trace('f%d/path/%d'%(n,len(seen)),(x+u1)/2,(y+v)/2,z,(u1-x)/size,(v-y)/size,False,size/2)
            trace('exteriorGlass',-1644,-870,385,0,1,True)
            return report
        trace('wall',-150,250,3,0,1,True)
        modules={p[0]:p for p in json.loads(house['cityModules'])}
        for label,key in [('vestibule','vestlintel'),('stairs','lintel')]:
            item=modules['main/f1/access/stairs1/'+key]
            dx,dy=(1,0) if item[6]<item[7] else (0,1)
            yaw=math.radians(item[9])
            trace(label,item[3],item[4],3,dx*math.cos(yaw)-dy*math.sin(yaw),dx*math.sin(yaw)+dy*math.cos(yaw),False)
        trace('exteriorGlass',-1644,-870,385,0,1,True)
        return report

    def run(self,dt):
        file=review/'Capture.json'
        if not file.is_file():return
        try:
            world=editor.menu.editor.get_game_world()
            if not world or '/UEDPIE_' not in world.get_path_name():return
            pc=gs.get_player_controller(world,0)
            if not pc:return
            name=ll.read_json(file,{})['name']
            assert name in self.poses
            target=review/(name+'.png')
            if self.frame==0:
                u.SystemLibrary.execute_console_command(world,'DisableAllScreenMessages',pc)
                u.SystemLibrary.execute_console_command(world,'t.MaxFPS 35',pc)
                scene=ll.read_json(ll.ROOT/'scene.json',{})
                self.house=next(c for c in scene['components'] if c.get('cityPlan'))
                house=next(c for c in scene['components'] if c.get('editorLabel')=='棱镜百货') if name=='Prism' else self.house
                self.pose=list(self.layout.get('poses',self.poses)[name])
                for i in range(3):self.pose[i]+=house['positionCm'][i]
                set_view(world,pc,self.pose)
            self.frame+=1
            if self.frame==20 and not at_view(world,self.pose):
                set_view(world,pc,self.pose)
            if self.frame==54 and name in ('Door','Closeup','Materials','Oak'):
                u.SystemLibrary.execute_console_command(world,'ListTextures -CSV',pc)
            if self.frame==60:
                manager=gs.get_player_camera_manager(world,0)
                assert at_view(world,self.pose),(self.pose,list(manager.get_camera_location().to_tuple()),str(manager.get_camera_rotation()),manager.get_fov_angle())
                actor,=gs.get_all_actors_of_class(world,u.load_class(None,'/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C'))
                self.info=self.inspect(world,pc)
                self.info.update(camera=self.pose,executor=actor.get_name())
                batches=[]
                for batch in actor.get_components_by_class(u.InstancedStaticMeshComponent):
                    mesh=batch.get_editor_property('static_mesh')
                    if not mesh or '/CityEditor/InteriorPanel/' not in mesh.get_path_name():continue
                    mat=batch.get_material(0)
                    textures=[mat.get_texture_parameter_value(t+' A').get_name() for t in ('Albedo Color','Normal','MaskORM')]
                    item=dict(mesh=mesh.get_name(),material=mat.get_name(),textures=textures,
                              count=batch.get_instance_count(),collision=str(batch.get_collision_enabled()))
                    try:item['floats']=batch.get_editor_property('num_custom_data_floats')
                    except Exception:pass
                    batches.append(item)
                self.info['panelBatches']=batches
                self.info['grayBatches']=self.gray_batches(actor)
                need_trim=any(not w.get('glazed') for l in self.house['cityPlan']['levels'] for w in l['walls'])
                if need_trim and not any('T_IP_Trim_BC' in b['textures'] for b in batches):self.info['errors'].append('Trim')
                u.SystemLibrary.execute_console_command(world,'HighResShot 1 filename="'+target.as_posix()+'"',pc)
            if self.frame>380:raise TimeoutError(name)
            if self.frame>=62 and target.exists() and target.read_bytes()[-8:]==bytes.fromhex("49454e44ae426082"):
                file.unlink()
                ll.atomic(review/(name+'.json'),self.info)
                self.frame=0
        except Exception:
            file.unlink(missing_ok=True)
            (review/'Error.txt').write_text(traceback.format_exc(),encoding='utf8')
            self.frame=0

indoor_probe=IndoorCheck()
indoor_probe.handle=u.register_slate_post_tick_callback(indoor_probe.run)

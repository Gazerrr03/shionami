import json
from pathlib import Path
import unreal as u
root=Path(__file__).resolve().parents[2]/'Saved/LiveLayout/NewMap'
payload=json.loads((root/'material-source.json').read_text(encoding='utf-8-sig'))
if payload.get('preview'):raise RuntimeError('材料恢复需要最近一次实体提交')
world=u.get_editor_subsystem(u.UnrealEditorSubsystem).get_game_world()
environment=payload.get('liveEnvironment')
switch_environment=bool(environment or payload.get('clearLiveEnvironment'))
switch_floor=bool(payload.get('terrainFloor') or payload.get('clearTerrainFloor'))
if switch_environment or switch_floor:
 from live_layout_environment import apply_environment, apply_terrain_floor, require_new_map
 require_new_map(world)
 command=json.loads((root/'command.json').read_text(encoding='utf-8-sig'))
 if command.get('preview') or command.get('requestId')!=payload['requestId']:
  raise RuntimeError('环境回放请求已被替换')
cls=u.load_class(None,'/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C')
actors=u.GameplayStatics.get_all_actors_of_class(world,cls)
if len(actors)!=1:raise RuntimeError('未找到唯一的 NewMap 执行器')
components=actors[0].get_editor_property('SolidBuilt');parts=payload['parts']
if len(components)!=len(parts):raise RuntimeError('实体组件与参数快照不一致')
selected=[]
overrides={}
remaps=payload.get('materialRemaps',{})
remapped_slots=0
street_palette=None
street_projected=0

def material_for(path):
 short=path.split('.',1)[0]
 resolved=remaps.get(path,remaps.get(short,path))
 if resolved not in overrides:
  material=u.load_asset(resolved)
  if not isinstance(material,u.MaterialInterface):raise RuntimeError('无效的构件材质 '+resolved)
  overrides[resolved]=material
 return overrides[resolved],resolved!=path

def street_finish(path, count=1):
 global street_palette,street_projected
 if path not in remaps and path.split('.',1)[0] not in remaps:
  if street_palette is None:
   from city_finishes import CityPalette
   street_palette=CityPalette(world)
  projected=street_palette.street(path)
  if projected is not None:
   street_projected+=count
   return projected,False
 return material_for(path)

road_finishes={}
road_slots=0
for role,entry in payload.get('streetMaterials',{}).items():
 material,changed=street_finish(entry['path'],entry['count'])
 road_finishes[role]=material
 road_slots+=entry['count']
 remapped_slots+=entry['count']*int(changed)
if road_slots!=payload.get('streetMeshCount',0):
 raise RuntimeError('道路材质表与实例数量不一致')

ground_palette=None
for part,component in zip(parts,components):
 path=part.get('meshPath','')
 override=part.get('materialPath')
 if override:
  if part.get('componentId','').startswith('wc/underlay/') and override.startswith('/Game/AI_layout/CityEditor/MI_CE_Surface.') and (root.parents[2]/'Wuchang.level').is_file():
   if ground_palette is None:
    from city_finishes import CityPalette
    ground_palette=CityPalette(world)
   material,changed=ground_palette._surface('site','#999B8F'),False
  else:
   material,changed=street_finish(override) if part.get('componentId','').startswith('street/') else material_for(override)
  component.set_material(0,material)
  remapped_slots+=changed
  continue
 if not path.startswith('/Game/AI_layout/'):continue
 mesh=component.get_editor_property('static_mesh')
 if not mesh or mesh.get_path_name()!=path:raise RuntimeError('网格顺序不匹配 '+part['id'])
 selected.append((component,mesh))
for component,mesh in selected:
 for slot in range(len(mesh.get_editor_property('static_materials'))):
  material=mesh.get_material(slot)
  if material:
   path=material.get_path_name()
   if path in remaps or path.split('.',1)[0] in remaps:
    material,changed=material_for(path)
    remapped_slots+=changed
   component.set_material(slot,material)

def apply_lights(specs):
 """沿用原点光单位与颜色。只复用或清理本 PIE 世界的 LiveLayout 灯。"""
 light_tag='LiveLayoutLight:'
 lights={}
 for lamp in u.GameplayStatics.get_all_actors_of_class(world,u.PointLight):
  for tag in lamp.get_editor_property('tags'):
   if str(tag).startswith(light_tag):
    key=str(tag)[len(light_tag):]
    if environment:
     key=key.casefold()
     if key in lights:
      lamp.destroy_actor()
      break
    lights[key]=lamp
    break
 for spec in specs:
  lamp=lights.pop(spec['id'].casefold() if environment else spec['id'],None)
  if lamp is None:
   before=set(u.GameplayStatics.get_all_actors_of_class(world,u.PointLight))
   u.SystemLibrary.execute_console_command(world,'summon /Script/Engine.PointLight',u.GameplayStatics.get_player_controller(world,0))
   lamp=next(item for item in u.GameplayStatics.get_all_actors_of_class(world,u.PointLight) if item not in before)
   lamp.set_editor_property('tags',[u.Name(light_tag+spec['id'])])
  light=lamp.get_component_by_class(u.PointLightComponent)
  light.set_mobility(u.ComponentMobility.MOVABLE)
  lamp.set_actor_location(u.Vector(*spec['positionCm']),False,True)
  light.set_intensity(spec['intensity'])
  light.set_attenuation_radius(spec['radiusCm'])
  light.set_cast_shadows(False)
  light.set_light_color(u.LinearColor(*spec['color'],1),False)
 for lamp in lights.values():
  lamp.destroy_actor()

# 只注册可复用的编辑器预览交互。自定义玩法可在这里订阅 interactionStations。
from live_layout_lifts import start_lifts
from live_layout_shortcuts import start_shortcuts
import city_runtime

specs=payload.get('localLights',[])
try:
 apply_lights(specs)
 lift_count=start_lifts(world,parts,components,payload.get("movingPlatforms",[]))
 shortcut_count=start_shortcuts(world,parts,components,payload.get("shortcutDoors",[]))
 report={'requestId':payload['requestId'],'assigned':len(selected)+sum(bool(part.get('materialPath')) for part in parts),'lights':len(specs),'lifts':lift_count,'shortcuts':shortcut_count,'remappedSlots':remapped_slots}
 if street_palette is not None:
  report.update(streetProjected=street_projected,streetInstances=len(street_palette.instances))
 report['assigned']+=road_slots
 report.update(city_runtime.install(world,actors[0],payload,parts,components,road_finishes))
 if switch_environment:
  from live_layout import atomic
  import live_layout_reflection
  apply_environment(world,environment)
  reflected=live_layout_reflection.apply(world,(environment or {}).get('planarReflection'),parts,components)
  if reflected:
   report['planarReflection']=reflected
  report['liveEnvironment']=bool(environment)
 if switch_floor:
  hide=bool(payload.get('terrainFloor') or (environment or {}).get('hideTemplate'))
  report['templateFloorHidden']=apply_terrain_floor(world,hide)
  report['terrainFloor']=bool(payload.get('terrainFloor'))
 if switch_environment or switch_floor:
  from live_layout import atomic
  atomic(root/'asset-material-result.json',report)
 else:
  (root/'asset-material-result.json').write_text(json.dumps(report),encoding='utf-8')
except Exception:
 if switch_environment:
  import live_layout_reflection
  live_layout_reflection.clear(world)
  apply_lights([])
  apply_environment(world,None)
 if switch_floor:
  apply_terrain_floor(world,False)
 raise
print('AI_LAYOUT_MATERIALS_APPLIED '+json.dumps(report))


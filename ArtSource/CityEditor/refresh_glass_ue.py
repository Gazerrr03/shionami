"""UE 5.9 隔离副本内重建建筑玻璃。LL_GLASS_ACTION 默认为 check，build 仅保存指定的资产包。"""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import json
import os
import traceback

import unreal as u
import architectural_glass


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
WRITE = os.environ.get('LL_GLASS_ACTION', 'check') == 'build'
OUT = ROOT/'Saved/Temp/Glass'


def load(folder, script='import_ue'):
    spec = spec_from_file_location(folder+'_'+script, HERE.parent/folder/(script+'.py'))
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def signature(mesh, static):
    """允许替换指定材质引用，核对槽序、包围盒、各 LOD、UV 通道和碰撞。"""
    box = mesh.get_bounding_box()
    body = mesh.get_editor_property('body_setup')
    return dict(slots=[str(s.get_editor_property('imported_material_slot_name'))
                       for s in mesh.get_editor_property('static_materials')],
                bounds=list(box.min.to_tuple()+box.max.to_tuple()),
                lod=[[mesh.get_num_triangles(i), static.get_num_uv_channels(mesh, i)]
                     for i in range(static.get_lod_count(mesh))],
                collision=[str(body.get_editor_property('collision_trace_flag')),
                           static.get_simple_collision_count(mesh),static.get_convex_collision_count(mesh)])


def run(report):
    audit = load('CityEditor', 'check_pbr_ue')
    audit.guard()
    need = audit.require
    need(audit.PROJECT == ROOT and ROOT.parent.name == 'QA', ROOT)
    need(os.environ.get('LL_GLASS_ACTION','check') in ('build','check'), '请指定 build 或 check')
    need(report['engine'].startswith('5.9.'), report['engine'])
    u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
    gw = load('GardenWuchang')
    au = load('Aurelle')
    need(not (gw.WRITE or au.MATERIALS), '勿与整库导入同时运行')
    pending = []
    for path in audit.GLASS + [audit.CE+'M_CE_Glass']:
        mat = audit.asset(path)
        if WRITE:
            pending.append(architectural_glass.build(mat))
        report['parents'][path] = audit.verify_glass(mat)

    # 星仪使用不透明的室内投影，不能换成透明窗片。
    au.STAGE = 'windows' if WRITE else 'check'
    images = {key:audit.asset(au.DEST+'/Textures/T_AU_Glass_'+key) for key in ('BC','N','ORM')}
    window = au.window_material(report, images)
    need(len(au.dirty)==int(WRITE) and window.get_editor_property('blend_mode')==u.BlendMode.BLEND_OPAQUE,window)
    pending.extend(au.dirty)

    data = gw.read(gw.SRC/'manifest.json')
    gw.WRITE = WRITE
    glass = {k:gw.glass(k,v) for k,v in data['materials'].items() if v['type']=='glass'}
    need(len(glass)==5,len(glass))
    pending.extend(gw.dirty)
    report['instances'] = {k:ob.get_path_name() for k,ob in glass.items()}
    static = u.get_editor_subsystem(u.StaticMeshEditorSubsystem)
    prior = audit.asset(audit.RAIN+'M_Rain_Glazing')
    for key,row in data['parts'].items():
        if not glass.keys() & set(row.get('slots',[])):
            continue
        mesh = audit.asset(row['assetPath'].split('.')[0])
        state = signature(mesh,static)
        need(sorted(state['slots'])==sorted(row['slots']),key)
        names = [mesh.get_material(i).get_path_name() for i in range(len(state['slots']))]
        for i,label in enumerate(state['slots']):
            if label in glass:
                target = glass[label]
                if WRITE:
                    need(mesh.get_material(i) in (prior,target),(key,label,'非预期材质，保留手工版本'))
                    mesh.set_material(i,target)
                names[i] = target.get_path_name()
        need(state==signature(mesh,static),key)
        need(names==[mesh.get_material(i).get_path_name() for i in range(len(names))],key)
        report['meshes'][key] = dict(state,materials=names)
        if WRITE:
            pending.append(mesh)
    need(len(report['meshes'])==23,'请核对花园与武昌透光槽范围')
    if WRITE:
        paths = [o.get_path_name().split('.')[0] for o in pending]
        need(len(set(paths))==len(paths)==33,paths)
        need(u.EditorLoadingAndSavingUtils.save_packages([o.get_outer() for o in pending],False),'玻璃包保存失败')
    else:
        baseline = json.loads((OUT/'build.json').read_text(encoding='utf-8'))
        paths = list(baseline['hashes'])
        need(baseline['ok'] and baseline['meshes']==report['meshes'],'重开后网格数据变化')
        need(baseline['materials']==report['materials'],'星仪贴图引用变化')
    report['hashes'] = {p:audit.sha(p) for p in paths}
    need(all(report['hashes'].values()),'资产缺失')
    if not WRITE:
        need(report['hashes']==baseline['hashes'],'磁盘摘要变化')
    report['ok'] = True


if __name__ == '__main__':
    result = dict(ok=False,engine=u.SystemLibrary.get_engine_version(),parents={},materials={},meshes={})
    try:
        run(result)
    except Exception:
        result['error'] = traceback.format_exc()
        raise
    finally:
        OUT.mkdir(parents=True,exist_ok=True)
        file = OUT/('build.json' if WRITE else 'check.json')
        file.write_text(json.dumps(result,ensure_ascii=False,indent=2), encoding='utf-8')
        u.log('GLASS '+file.name+' '+str(result['ok']))

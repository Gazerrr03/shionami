"""UE 5.9 导入两件转角原型。启用 ProceduralMeshComponent 时，同时核对轴向和每个三角面的实际 UV。"""
from pathlib import Path
import hashlib
import json
import math
import os
import traceback
import unreal as u


PROJECT = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
SOURCE = Path(__file__).resolve().parent/'FBX'
DEST = '/Game/AI_layout/CityEditor'
WALL = '/Game/AI_layout/RainCrossing/Materials/MI_Rain_Wall'
PARENT = '/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster'
REPORT = PROJECT/'Saved/CityEditor/Finishes/UnitImport.json'
NAMES = ['SM_CityEditor_Wedge','SM_CityEditor_Quarter']
VERIFY = os.getenv('CITY_EDITOR_VERIFY_ONLY')=='1'


def require(condition, reason):
    if not condition:
        raise RuntimeError(str(reason))


def task(name):
    file = SOURCE/(name+'.fbx')
    require(file.is_file(),file)
    job = u.AssetImportTask()
    job.filename = str(file)
    job.destination_path = DEST
    job.automated = True
    job.save = False
    job.replace_existing = True
    job.replace_existing_settings = True
    opts = u.FbxImportUI()
    opts.import_as_skeletal = False
    opts.import_materials = False
    opts.import_textures = False
    data = opts.static_mesh_import_data
    data.combine_meshes = True
    # 5.9 Interchange 将此字段同时映射到 MeshPipeline.bCollision。
    # 关闭时 FBX 自带的 UCX 也被跳过。后面另外验证使用了自定义凸包。
    data.auto_generate_collision = True
    data.normal_import_method = u.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS
    for field in dir(data):
        if field.startswith('one_convex_hull_per_'):
            data.set_editor_property(field, True)
        elif field.startswith('generate_lightmap_'):
            data.set_editor_property(field, False)
    job.options = opts
    return job


def geometry(mesh, name):
    library = getattr(u,'ProceduralMeshLibrary',None)
    if not library:
        return dict(renderDataChecked=False)
    vertices, indices, normals, texcoords, _ = library.get_section_from_static_mesh(mesh,0,0)
    wedge = name.endswith('Wedge')
    count = 1 if wedge else 16
    ring = [(-50.,-50.)]+[(100*math.cos(i*math.pi/(2*count))-50,
                           100*math.sin(i*math.pi/(2*count))-50) for i in range(count+1)]
    reference = [(x,y,z) for x,y in ring for z in [-50.,50.]]
    points = [(v.x,v.y,v.z) for v in vertices]
    error = max(min(math.dist(p,q) for q in dst)
                for src,dst in ((reference,points),(points,reference)) for p in src)
    require(len(indices)==(8 if wedge else 68)*3 and error<.005, (name,len(indices),error))
    require(len(vertices)==len(normals)==len(texcoords),name)
    peak = 1.
    for i in range(0,len(indices),3):
        a,b,c = [indices[i+j] for j in range(3)]
        e, f = vertices[b]-vertices[a], vertices[c]-vertices[a]
        du,dv = texcoords[b]-texcoords[a],texcoords[c]-texcoords[a]
        area = e.cross(f).length()
        require(area>1e-6 and e.length()>0,(name,'geometry',i))
        x = (du.x/e.length(),du.y/e.length())
        dot = e.x*f.x+e.y*f.y+e.z*f.z
        y = ((dv.x*e.length()-dot*x[0])/area,(dv.y*e.length()-dot*x[1])/area)
        trace = sum(k*k for k in x+y)
        determinant = abs(x[0]*y[1]-x[1]*y[0])
        require(determinant>1e-12, (name,'uv',i))
        hi2 = (trace+math.sqrt(max(0.,trace*trace-4*determinant*determinant)))/2
        ratio = hi2/determinant
        require(abs(math.sqrt(hi2)*400-1)<.0001 and ratio<1.0001, (name,'density',i,ratio))
        peak = max(peak,ratio)
    return dict(renderDataChecked=True, triangles=len(indices)//3,vertices=len(vertices),
                maxErrorCm=error,maxUVRatio=peak)


def prepare(name,wall,sub):
    mesh = u.load_asset(DEST+'/'+name)
    require(isinstance(mesh,u.StaticMesh),name)
    require(len(mesh.get_editor_property('static_materials'))==1,(name,'slots'))
    if not VERIFY:
        mesh.set_material(0,wall)
    require(mesh.get_material(0)==wall,(name,'wall'))
    build=sub.get_lod_build_settings(mesh,0)
    attr=next(n for n in dir(build) if 'precision' in n and n.endswith(('uvs','u_vs')))
    if not VERIFY and not build.get_editor_property(attr):
        build.set_editor_property(attr,True)
        sub.set_lod_build_settings(mesh,0,build)
    require(sub.get_lod_build_settings(mesh,0).get_editor_property(attr),(name,'precision'))
    bounds=mesh.get_bounding_box()
    size=(bounds.max-bounds.min).to_tuple()
    pivot=((bounds.min+bounds.max)/2).to_tuple()
    require(max(abs(d-100) for d in size)<.005 and max(abs(d) for d in pivot)<.005,(name,size,pivot))
    convex=sub.get_convex_collision_count(mesh)
    custom=mesh.get_editor_property('customized_collision')
    require(convex==1 and custom,(name,'预计 1 个 UCX 凸包',convex,custom))
    trace = str(mesh.get_editor_property('body_setup').get_editor_property('collision_trace_flag'))
    data=dict(assetPath=mesh.get_path_name(),sourceSizeCm=size,sourceOriginCm=pivot,
              convexCount=convex,customCollision=custom,trace=trace,material=wall.get_path_name(),fullUV=True)
    data.update(geometry(mesh,name))
    if not VERIFY:
        data['sourceHash']=hashlib.sha256((SOURCE/(name+'.fbx')).read_bytes()).hexdigest()
    return mesh,data


def run(report):
    u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
    sub=u.get_editor_subsystem(u.StaticMeshEditorSubsystem)
    require(sub,'需要完整编辑器执行 -ExecutePythonScript')
    wall=u.load_asset(WALL)
    require(wall and wall.get_editor_property('parent').get_path_name()==PARENT,'MI_Rain_Wall 父材质')
    if not VERIFY:
        tasks=[task(name) for name in NAMES]
        u.AssetToolsHelpers.get_asset_tools().import_asset_tasks(tasks)
        for name,job in zip(NAMES,tasks):
            imported=list(job.get_editor_property('imported_object_paths'))
            require(imported==[DEST+'/'+name+'.'+name],(name,'imported',imported))
    items=[]
    for name in NAMES:
        mesh,report['assets'][name]=prepare(name,wall,sub)
        items.append(mesh)
    if not VERIFY:
        saved=u.EditorLoadingAndSavingUtils.save_packages([m.get_outer() for m in items],False)
        require(saved,'保存转角资产失败')
    for name in NAMES:
        pkg=PROJECT/'Content/AI_layout/CityEditor'/(name+'.uasset')
        report['assets'][name]['packageHash']=hashlib.sha256(pkg.read_bytes()).hexdigest()
    report['ok']=True


if __name__=='__main__':
    require(PROJECT.drive.upper()=='E:' and (PROJECT/'LiveLayout59.uproject').is_file(),PROJECT)
    require(SOURCE.drive.upper()=='E:',SOURCE)
    REPORT.parent.mkdir(parents=True,exist_ok=True)
    report=dict(ok=False, verifyOnly=VERIFY, engine=u.SystemLibrary.get_engine_version(), assets={})
    try:
        run(report)
    except Exception:
        report['error']=traceback.format_exc()
        raise
    finally:
        REPORT.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
        u.log('CITY_UNIT_IMPORT '+json.dumps(report,ensure_ascii=False))

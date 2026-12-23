"""UE 5.9 Hudson。仅写本项目独立材质与静态网格目录，不打开、修改或保存地图。"""
import os,json,hashlib,traceback,re
from pathlib import Path
import unreal as u
ROOT=Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
SRC=Path(__file__).resolve().parent
DEST='/Game/AI_layout/Hudson'
STAGE=os.environ.get('HD_STAGE','check')
ONLY={k.strip() for k in os.environ.get('HD_ONLY','').split(',') if k.strip()}
WRITE=STAGE=='install'
# 二次改造网格时可沿用已导入的材质，仍逐项校验绑定、通道与压缩。
WRITE_SURFACES=WRITE and os.environ.get('HD_REUSE_MATERIALS')!='1'
WORK=ROOT/'Saved/Temp/Hudson'
PUBLISH=SRC/'Publish'
MAPS=SRC/'UETextures'
TINT={'Corbel':(.19,.202,.224),'LampBase':(.46,.5,.53),'Capital':(.64,.695,.77),
      'Keystone':(.7,.73,.8),'CivicCapital':(.64,.69,.74),'Lion':(.71,.77,.81),'Eagle':(.66,.7,.75)}
COMPRESS={'N':'TC_NORMALMAP','ORM':'TC_MASKS','BC':'TC_BC7'}
GLASS='M_HD_CylinderGlass'
GLOW='M_HD_Opal'
EA=u.EditorAssetLibrary
ME=u.MaterialEditingLibrary
TOOLS=u.AssetToolsHelpers.get_asset_tools()
SHARED='/Game/SenseiMaterials/Materials/M_BlendMaster'
read=lambda path:json.loads(path.read_bytes())
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
dirty=[]


def need(ok,note):
    if not ok:raise ValueError(str(note))


def create(cls,factory,name):
    path=DEST+'/Materials/'+name
    ob=TOOLS.create_asset(name,DEST+'/Materials',cls,factory()) if WRITE_SURFACES and not EA.does_asset_exist(path) else u.load_asset(path)
    need(isinstance(ob,cls),path)
    if WRITE_SURFACES:dirty.append(ob)
    return ob


def job(path,folder):
    j=u.AssetImportTask()
    j.set_editor_properties(dict(filename=str(path),destination_path=DEST+'/'+folder,automated=True,
                               replace_existing=True,replace_existing_settings=True,save=False))
    return j


def brick(key,images,t):
    ob=create(u.MaterialInstanceConstant,u.MaterialInstanceConstantFactoryNew,key)
    parent=u.load_asset(SHARED)
    if WRITE_SURFACES:
        ME.clear_all_material_instance_parameters(ob)
        ME.set_material_instance_parent(ob,parent)
    need(ob.get_editor_property('parent')==parent,key)
    channels={'Albedo Color A':images['BC'],'Normal A':images['N'],'MaskORM A':images['ORM']}
    params=dict(static_switch={'UseMarsoUV1':False,'UseInteriorPanelUV':False,'UseOldVertexBlending?':True,
        'Second Material Layer?':False,'Third Material Layer?':False,'Triplanar? A':False,'Use Height Texture? A':False,
        'Puddle Layer?':False,'Use Mask? A':True,'Use Metallic? A':True,'Use AO? A':True,'Use Specular? A':True,
        'Use Character Hair Card Alpha':False,'CH01 Brick FourWay Mode':False,
        'Extra Size & Offset Options? A':False,'Rotation? A':False},
        texture=channels,vector={'Tiling A':u.LinearColor(1,1,0,0),'Albedo Tint A':u.LinearColor(*t['tint'])},
        scalar={'Normal Strength A':float(t['normalGain']),'AO Intensity A':1.,'AO Power A':1.,'Roughness Strength A':1.,'Specular Strength A':.5})
    if WRITE_SURFACES:
        for kind,values in params.items():
            func=getattr(ME,'set_material_instance_'+kind+'_parameter_value')
            args=(u.MaterialParameterAssociation.GLOBAL_PARAMETER,False) if kind=='static_switch' else ()
            for k,v in values.items():need(func(ob,k,v,*args),(key,k))
        ME.update_material_instance(ob)
    for kind,values in params.items():
        func=getattr(ME,'get_material_instance_'+kind+'_parameter_value')
        for k,v in values.items():need(abs(func(ob,k)-v)<1.e-5 if kind=='scalar' else func(ob,k)==v,(key,k))
    return ob


def fbx(key,row):
    path=PUBLISH/'FBX'/(row['master']+'.fbx')
    need(sha(path)==row['sha256'],path)
    task=job(path,'Meshes')
    opts=u.FbxImportUI()
    opts.import_as_skeletal=False;opts.import_materials=False;opts.import_textures=False;opts.import_animations=False
    data=opts.static_mesh_import_data
    data.combine_meshes=True
    data.auto_generate_collision=bool(row['ucx'])
    data.vertex_color_import_option=u.VertexColorImportOption.REPLACE
    data.normal_import_method=u.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS
    for prop in dir(data):
        if prop.startswith(('one_convex_hull_per_','reorder_material_to_fbx')):data.set_editor_property(prop,True)
        elif prop.startswith('generate_lightmap_') or prop=='build_nanite':data.set_editor_property(prop,False)
    task.options=opts
    return task


def flush():
    if not dirty:return
    need(WRITE and all(o.get_path_name().startswith(DEST+'/') for o in dirty),'限定独立目录')
    need(u.EditorLoadingAndSavingUtils.save_packages([o.get_outer() for o in dirty],False),'无法保存')
    dirty.clear()


def glass(key, spec):
    """一组源玻璃一个实例。双面输出按两次穿过分摊线性吸收，保留源粗糙度。"""
    parent=u.load_asset('/Game/AI_layout/RainCrossing/Materials/M_Rain_Glazing')
    need(parent and parent.get_editor_property('shading_model')==u.MaterialShadingModel.MSM_THIN_TRANSLUCENT,key)
    ob=create(u.MaterialInstanceConstant,u.MaterialInstanceConstantFactoryNew,key)
    channels=[max(.001,min(1.,c))**.5 for c in spec['tint'][:3]]
    tint=u.LinearColor(*channels,1.)
    params={'GlassRoughness':spec['roughValue'],'Transparency':1.-spec['transmit']}
    if WRITE_SURFACES:
        ME.set_material_instance_parent(ob,parent)
        need(ME.set_material_instance_vector_parameter_value(ob,'GlassTransmission',tint),key)
        for k,v in params.items():
            need(ME.set_material_instance_scalar_parameter_value(ob,k,v),(key,k))
        ME.update_material_instance(ob)
    need(ob.get_editor_property('parent')==parent,key)
    need(ME.get_material_instance_vector_parameter_value(ob,'GlassTransmission')==tint,key)
    for k,v in params.items():
        need(abs(ME.get_material_instance_scalar_parameter_value(ob,k)-v)<1.e-5,(key,k))
    return ob



def package(ob):return ob.get_path_name().split('.')[0]

def opal():
    m=create(u.Material,u.MaterialFactoryNew,GLOW)
    pins={'BASE_COLOR':(.85,.59,.27,1.),'ROUGHNESS':.27,'EMISSIVE_COLOR':(3.70,1.813,.574,1.)}
    if WRITE_SURFACES:
        ME.delete_all_material_expressions(m)
        m.set_editor_properties(dict(used_with_instanced_static_meshes=True,two_sided=False,
            blend_mode=u.BlendMode.BLEND_OPAQUE,shading_model=u.MaterialShadingModel.MSM_DEFAULT_LIT))
        for i,(label,value) in enumerate(pins.items()):
            cls=u.MaterialExpressionConstant if isinstance(value,float) else u.MaterialExpressionConstant3Vector
            node=ME.create_material_expression(m,cls,-390,220*i)
            if isinstance(value,float):node.set_editor_property('r',value)
            else:node.set_editor_property('constant',u.LinearColor(*value))
            need(ME.connect_material_property(node,'',getattr(u.MaterialProperty,'MP_'+label)),label)
        ME.recompile_material(m)
    for label in pins:need(ME.get_material_property_input_node(m,getattr(u.MaterialProperty,'MP_'+label)),label)
    return m


def textures(labels,report):
    pack=read(MAPS/'channels.json')
    names=sorted({'T_'+s[3:]+'_'+k for s in labels if s.startswith('MI_HD_') for k in COMPRESS})
    table={}
    tasks=[]
    for name in names:
        info=pack[name]
        path=MAPS/(name+'.png')
        need(ROOT/info['source']==path and sha(path)==info['sha256'],name)
        if WRITE_SURFACES:tasks.append(job(path,'Textures'))
    for i in range(0,len(tasks),6):TOOLS.import_asset_tasks(tasks[i:i+6])
    for name in names:
        info=pack[name]
        path=DEST+'/Textures/'+name
        ob=u.load_asset(path)
        need(isinstance(ob,u.Texture2D) and package(ob)==path,path)
        tag=info['role']
        tc=COMPRESS[tag]
        fields=dict(srgb=tag=='BC',virtual_texture_streaming=False,flip_green_channel=False,
                    never_stream=False,compression_settings=getattr(u.TextureCompressionSettings,tc))
        if WRITE_SURFACES:
            ob.set_editor_properties(fields)
            dirty.append(ob)
        need(all(ob.get_editor_property(a)==b for a,b in fields.items()),path)
        dims=[ob.blueprint_get_size_x(),ob.blueprint_get_size_y()]
        need(dims==info['size'],(path,dims))
        report['textures'][path]=dict(info,size=dims,compression=tc,srgb=ob.get_editor_property('srgb'))
        table[name]=ob
    flush()
    return table


def surfaces(labels,report):
    images=textures(labels,report)
    linked={}
    for label in sorted(labels):
        refs=[]
        if label==GLASS:
            typ='glass'
            mat=glass(label,dict(tint=[.96,.99,1.],roughValue=.089,transmit=.89))
        elif label==GLOW:
            typ='glow'
            mat=opal()
        else:
            typ='pbr'
            family=label[6:]
            layer={k:images['T_HD_'+family+'_'+k] for k in COMPRESS}
            spec=dict(normalGain=1. if family in ('Brick','Stone','Trim') else .82,
                      tint=(*TINT.get(family,(1.,1.,1.)),1.))
            mat=brick(label,layer,spec)
            # NullRHI 无着色器时仍逐项回读父材质、纹理及静态参数。
            refs=sorted(package(ME.get_material_instance_texture_parameter_value(mat,k)) for k in
                        ('Albedo Color A','Normal A','MaskORM A'))
            need(refs==sorted(package(tex) for tex in layer.values()),label)
        linked[label]=mat
        report['materials'][package(mat)]=dict(type=typ,textures=refs,
            parent=package(mat.get_editor_property('parent')) if typ!='glow' else None)
    flush()
    return linked


def verify_mesh(key,row,static,links):
    path=row['assetPath'].split('.')[0]
    ob=u.load_asset(path)
    need(isinstance(ob,u.StaticMesh) and package(ob)==path,path)
    slots=[str(m.get_editor_property('imported_material_slot_name')) for m in ob.get_editor_property('static_materials')]
    need(sorted(slots)==sorted(row['slots']),(key,slots,row['slots']))
    for i,label in enumerate(slots):
        if WRITE:ob.set_material(i,links[label])
        need(ob.get_material(i)==links[label],(key,label))
    settings=static.get_lod_build_settings(ob,0)
    full=next(k for k in dir(settings) if k.replace('_','').lower()=='usefullprecisionuvs')
    if WRITE:
        if not settings.get_editor_property(full):
            settings.set_editor_property(full,True)
            static.set_lod_build_settings(ob,0,settings)
        dirty.append(ob)
    need(static.get_lod_build_settings(ob,0).get_editor_property(full),key)
    box=ob.get_bounding_box()
    size=list((box.max-box.min).to_tuple())
    center=list(((box.min+box.max)/2).to_tuple())
    err=max(abs(a-b) for a,b in zip(size+center,row['sourceSizeCm']+row['sourceOriginCm']))
    need(err<.1,(key,'尺寸与原点',size,center,err))
    ucx=static.get_convex_collision_count(ob)
    need(ucx==row['ucx'] and static.get_simple_collision_count(ob)==0,(key,'碰撞',ucx,row['ucx']))
    if ucx:need(ob.get_editor_property('customized_collision'),key+' UCX')
    flag=ob.get_editor_property('body_setup').get_editor_property('collision_trace_flag')
    need('COMPLEX_AS_SIMPLE' not in str(flag).upper(),key)
    tris=[ob.get_num_triangles(i) for i in range(static.get_lod_count(ob))]
    need(tris and min(tris)>0 and abs(tris[0]-row['triangles'])<=max(2,row['triangles']*.01),
         (key,'三角形数',tris,row['triangles']))
    need(static.get_num_uv_channels(ob,0)>0,key+' UV0')
    return dict(assetPath=path,sourceOriginCm=center,sourceSizeCm=size,errorCm=err,
                triangles=tris,vertices=static.get_number_verts(ob,0),ucx=ucx,uv0=True,fullUV=True,
                slots=slots,materials=[package(ob.get_material(i)) for i in range(len(slots))],
                sha256=row['sha256'])


def export_report(path,data):
    path.parent.mkdir(exist_ok=True,parents=True)
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
    tmp.replace(path)


def run():
    need(ROOT==SRC.parents[1]==Path('E:/AAA_UE/LiveLayout59').resolve(),ROOT)
    need(SRC==ROOT/'ArtSource/Hudson' and STAGE in ('install','check'),STAGE)
    need(Path(u.Paths.convert_relative_path_to_full(u.Paths.get_project_file_path())).resolve()==ROOT/'LiveLayout59.uproject',ROOT)
    report=dict(ok=False,stage=STAGE,engine=u.SystemLibrary.get_engine_version(),meshes={},materials={},textures={},files={})
    try:
        need(report['engine'].startswith('5.9.'),report['engine'])
        u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
        parts=read(PUBLISH/'parts.json')['parts']
        need(parts and ONLY<=set(parts),ONLY-set(parts))
        rows={k:v for k,v in parts.items() if not ONLY or k in ONLY}
        labels=set()
        for k,r in rows.items():
            master=r['master']
            path=DEST+'/Meshes/'+master
            need(re.fullmatch(r'SM_HD_[A-Za-z0-9_]+',master) and r['assetPath'] in (path,path+'.'+master),k)
            digest=sha(PUBLISH/'FBX'/(master+'.fbx'))
            need(r.get('sha256',digest)==digest,k)
            r['sha256']=digest
            need(r['slots'] and all(s in (GLASS,GLOW) or re.fullmatch(r'MI_HD_[A-Za-z0-9_]+',s) for s in r['slots']),k)
            labels.update(r['slots'])
        static=u.get_editor_subsystem(u.StaticMeshEditorSubsystem) or u.get_default_object(u.StaticMeshEditorSubsystem)
        need(static,'StaticMeshEditorSubsystem')
        links=surfaces(labels,report)
        for i in range(0,len(rows),10):
            batch=list(rows.items())[i:i+10]
            if WRITE:
                tasks=[fbx(k,r) for k,r in batch]
                TOOLS.import_asset_tasks(tasks)
                for task,(k,r) in zip(tasks,batch):
                    targets=[str(s).split('.')[0] for s in task.get_editor_property('imported_object_paths')]
                    need(targets==[r['assetPath'].split('.')[0]],(k,targets))
            for key,row in batch:report['meshes'][key]=verify_mesh(key,row,static,links)
            flush()
            u.log('HUDSON_VERIFIED '+str(len(report['meshes'])))
        for path in list(report['materials'])+list(report['textures'])+[d['assetPath'] for d in report['meshes'].values()]:
            file=ROOT/'Content'/(path[6:]+'.uasset')
            need(path.startswith(DEST+'/') and file.is_file(),file)
            report['files'][file.relative_to(ROOT).as_posix()]=sha(file)
        report['ok']=True
        if not WRITE and not ONLY:
            export_report(ROOT/'library/kits/hudson/ue_check.json',report)
        u.log('HUDSON_PASS '+STAGE+' '+str(len(rows)))
    except Exception:
        report['ok']=False
        report['error']=traceback.format_exc()
        u.log_error(report['error'])
        raise
    finally:
        export_report(WORK/('UE_'+STAGE+'.json'),report)


if __name__=='__main__':run()
